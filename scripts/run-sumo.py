"""Run the exported shared-demand junction using an installed SUMO. Stdlib only."""
import argparse
import csv
import json
import os
from pathlib import Path
import shutil
import statistics
import subprocess
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs/experiments/sumo'

def binary(name, sumo_home):
    suffix = '.exe' if os.name == 'nt' else ''
    if sumo_home:
        candidate = Path(sumo_home) / 'bin' / (name + suffix)
        if candidate.is_file():
            return str(candidate)
    found = shutil.which(name)
    if found:
        return found
    candidate = ROOT / '.local/sumo-runtime/sumo/bin' / (name + suffix)
    if candidate.is_file():
        return str(candidate)
    raise SystemExit('SUMO not installed. Set SUMO_HOME or install eclipse-sumo locally. No results were fabricated.')

def xml_file(name, root):
    ET.indent(root)
    ET.ElementTree(root).write(OUT / name, encoding='utf-8', xml_declaration=True)

def run(command, log):
    # Generated inputs use stdlib XML; avoid SUMO's schema path lookup in Unicode workspaces.
    result = subprocess.run([*command,'--xml-validation','never'], cwd=OUT, capture_output=True, text=True, encoding='utf-8', errors='replace')
    (OUT / log).write_text(result.stdout + result.stderr, encoding='utf-8')
    if result.returncode:
        raise RuntimeError('Command failed; see ' + str(OUT / log))
    return result.stdout

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--sumo-home', default=os.environ.get('SUMO_HOME'))
    args = parser.parse_args()
    sumo, netconvert = binary('sumo', args.sumo_home), binary('netconvert', args.sumo_home)
    fixture = json.loads((OUT / 'fixture.json').read_text(encoding='utf-8'))
    cfg, paths = fixture['settings'], fixture['paths']
    nodes = ET.Element('nodes')
    for n in fixture['nodes']:
        attributes = dict(id=str(n['id']), x=str(n['x']), y=str(-n['z']), type='traffic_light' if n['id'] == 12 else 'unregulated')
        if n['id'] == 12:
            attributes['shape'] = '-6,-6 6,-6 6,6 -6,6'
        ET.SubElement(nodes, 'node', attributes)
    xml_file('junction.nod.xml', nodes)
    edges = ET.Element('edges')
    for e in fixture['edges']:
        ET.SubElement(edges, 'edge', {'id':e['key'], 'from':str(e['from']), 'to':str(e['to']), 'numLanes':'1', 'speed':str(cfg['roadSpeed']), 'width':'3.6'})
    xml_file('junction.edg.xml', edges)
    connections = ET.Element('connections')
    for i, p in enumerate(paths):
        ET.SubElement(connections, 'connection', {'from':f'{p[0]}-12', 'to':f'12-{p[2]}', 'fromLane':'0', 'toLane':'0', 'speed':str(cfg['crossingSpeed'])})
    xml_file('junction.con.xml', connections)
    programs = ET.Element('tlLogics')
    program = ET.SubElement(programs, 'tlLogic', {'id':'12', 'type':'static', 'programID':'shared-fixed', 'offset':'0'})
    for seconds, state in [(cfg['green'],'GGrr'),(cfg['yellow'],'yyrr'),(cfg['allRed'],'rrrr'),(cfg['green'],'rrGG'),(cfg['yellow'],'rryy'),(cfg['allRed'],'rrrr')]:
        ET.SubElement(program, 'phase', {'duration':str(seconds), 'state':state})
    for i,p in enumerate(paths):
        ET.SubElement(programs,'connection',{'from':f'{p[0]}-12','to':f'12-{p[2]}','fromLane':'0','toLane':'0','tl':'12','linkIndex':str(i)})
    xml_file('junction.tll.xml', programs)
    run([netconvert, '--node-files','junction.nod.xml','--edge-files','junction.edg.xml','--connection-files','junction.con.xml','--tllogic-files','junction.tll.xml','--no-turnarounds','true','--output-file','junction.net.xml'], 'netconvert.log')
    network = ET.parse(OUT / 'junction.net.xml').getroot()
    actual = {(c.get('from'),c.get('to')):int(c.get('linkIndex')) for c in network.iter('connection') if c.get('tl') == '12'}
    expected = {(f'{p[0]}-12',f'12-{p[2]}'):i for i,p in enumerate(paths)}
    assert actual == expected, 'Generated SUMO signal links do not match the shared phase groups'
    rows = []
    for scenario in fixture['demands']:
        seed = scenario['seed']
        routes = ET.Element('routes')
        ET.SubElement(routes, 'vType', {'id':'shared-idm', 'carFollowModel':'IDM','length':str(cfg['length']),'minGap':str(cfg['minGap']),'tau':str(cfg['headway']),'accel':str(cfg['acceleration']),'decel':str(cfg['comfortableBrake']),'emergencyDecel':str(cfg['emergencyBrake']),'delta':str(cfg['exponent']),'stepping':str(cfg['step']),'maxSpeed':str(cfg['roadSpeed']),'speedFactor':'1','speedDev':'0'})
        for i,p in enumerate(paths):
            ET.SubElement(routes, 'route', {'id':str(i),'edges':f'{p[0]}-12 12-{p[2]}'})
        for d in scenario['demands']:
            index = next(i for i,p in enumerate(paths) if p[0] == d['start'])
            edge = next(e for e in fixture['edges'] if e['from'] == d['start'] and e['to'] == 12)
            ET.SubElement(routes,'vehicle',{'id':str(d['id']),'type':'shared-idm','route':str(index),'depart':str(d['at']),'departLane':'0','departPos':str(edge['entryPosition']+cfg['length']/2),'departSpeed':'0'})
        xml_file(f'demand-{seed}.rou.xml',routes)
        run([sumo,'--net-file','junction.net.xml','--route-files',f'demand-{seed}.rou.xml','--step-length',str(cfg['step']),'--step-method.ballistic','true','--seed',str(seed),'--end',str(cfg['demandSeconds']+cfg['drainSeconds']),'--time-to-teleport','-1','--collision.action','warn','--collision.check-junctions','true','--collision-output',f'collisions-{seed}.xml','--tripinfo-output',f'tripinfo-{seed}.xml','--tripinfo-output.write-unfinished','true','--summary-output',f'summary-{seed}.xml','--no-step-log','true','--duration-log.disable','true'], f'sumo-{seed}.log')
        trips = list(ET.parse(OUT / f'tripinfo-{seed}.xml').getroot().iter('tripinfo'))
        finished = [t for t in trips if float(t.get('arrival','-1')) >= 0]
        collisions = len(list(ET.parse(OUT / f'collisions-{seed}.xml').getroot().iter('collision')))
        final = list(ET.parse(OUT / f'summary-{seed}.xml').getroot().iter('step'))[-1]
        generated, completed = len(scenario['demands']), len(finished)
        unfinished = generated-completed
        assert int(final.get('ended')) == completed
        assert int(final.get('running')) + int(final.get('waiting')) == unfinished
        if collisions:
            raise RuntimeError(f'Collisions found in SUMO seed {seed}; inspect raw output before interpreting results.')
        emergency_brakes = (OUT / f'sumo-{seed}.log').read_text(encoding='utf-8').count('performs emergency braking')
        rows.append({'engine':'sumo','model':'SUMO-IDM','seed':seed,'generated':generated,'completed':completed,'unfinished':unfinished,'meanPlannedTrip':statistics.mean(float(t.get('duration'))+float(t.get('departDelay')) for t in finished) if finished else None,'sumoStoppedWaitCompleted':sum(float(t.get('waitingTime'))+float(t.get('departDelay')) for t in finished),'collisions':collisions,'emergencyBrakes':emergency_brakes})
    version = subprocess.run([sumo,'--version'],capture_output=True,text=True).stdout.splitlines()[0]
    result = {'sumoVersion':version,'settings':cfg,'rows':rows,'limitations':['Shared OD/departures, IDM parameters, road speeds and nominal 18/2/2 signal timing; junction dynamics differ.','CITYVERSE keeps all-red until its junction is clear and caps crossing speed at 4 m/s; SUMO uses its own clearance and right-of-way.','SUMO waitingTime uses <=0.1 m/s, CITYVERSE low-speed waiting uses <1 m/s; these columns must not be subtracted.','Completed trip times include insertion delay in both engines; start/end vehicle-reference positions and junction trajectories differ.','Three synthetic seeds at one junction are a cross-check, not real-world calibration.']}
    (OUT / 'sumo-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    city = json.loads((OUT / 'cityverse-results.json').read_text(encoding='utf-8'))
    fields=['engine','model','seed','generated','completed','unfinished','meanPlannedTrip','cityLowSpeedWait','maxQueue','sumoStoppedWaitCompleted','collisions','emergencyBrakes']
    with (OUT / 'comparison.csv').open('w',encoding='utf-8-sig',newline='') as file:
        writer=csv.DictWriter(file,fieldnames=fields);writer.writeheader();writer.writerows(city+rows)
    print(json.dumps({'sumoVersion':version,'rows':rows,'comparison':str(OUT / 'comparison.csv')},ensure_ascii=False))

if __name__ == '__main__':
    main()
