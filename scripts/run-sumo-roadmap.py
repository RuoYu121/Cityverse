"""Run and compare the isolated CV-17 network with a local Eclipse SUMO runtime."""
import argparse
from contextlib import chdir
import csv
from hashlib import sha256
import importlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import statistics
import subprocess
import sys
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / '.local/roadmap/sumo'
LOCAL_SUMO = ROOT / '.local/sumo-runtime/sumo'


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def executable(name, home):
    filename = name + ('.exe' if os.name == 'nt' else '')
    candidates = [Path(home) / 'bin' / filename] if home else []
    on_path = shutil.which(name)
    if on_path:
        candidates.append(Path(on_path))
    candidates.append(LOCAL_SUMO / 'bin' / filename)
    return next((path.resolve() for path in candidates if path.is_file()), None)


def load_traci(sumo):
    tools = sumo.parent.parent / 'tools'
    if (tools / 'traci').is_dir():
        sys.path.insert(0, str(tools))
    return importlib.import_module('traci')


def write_xml(path, root):
    ET.indent(root)
    ET.ElementTree(root).write(path, encoding='utf-8', xml_declaration=True)


def programs(case, settings, release_clearance=0):
    by_node = {}
    for connection in case['connections']:
        by_node.setdefault(connection['node'], []).append(connection)
    signals = {signal['node']: signal for signal in case['signals']}
    for node, connections in sorted(by_node.items()):
        # This order is written to the link mapping and checked against netconvert output.
        links = sorted(connections, key=lambda c: (c['from'], c['to']))
        signal = signals[node]
        initial = signal['initialAxis']

        def state(axis, kind):
            return ''.join('r' if link['axis'] != axis else
                           'y' if kind == 'yellow' else
                           'G' if link['turn'] == 'straight' else 'g' for link in links)

        red = 'r' * len(links)
        phases = []
        hold = case['hold']
        if signal['cyclic']:
            timing = settings['phases']
            for axis in (initial, 1 - initial):
                phases.extend([(timing['green'], state(axis, 'green')),
                               (timing['yellow'], state(axis, 'yellow')),
                               (timing['allRed'], red)])
        elif hold and node == hold['node']:
            green = state(initial, 'green')
            change_at = hold['end'] + release_clearance
            phases = [(hold['start'], green), (change_at - hold['start'], red),
                      (settings['endSeconds'] + 1 - change_at, green)]
        else:
            phases = [(settings['endSeconds'] + 1, state(initial, 'green'))]
        yield str(node), links, phases


def build_network(netconvert, case, settings, directory, release_clearance=0):
    nodes, edges, lane_connections, logic = map(ET.Element, ('nodes', 'edges', 'connections', 'tlLogics'))
    programs_by_node = list(programs(case, settings, release_clearance))
    regulated = {node for node, _, _ in programs_by_node}
    for node in case['nodes']:
        node_id = str(node['id'])
        ET.SubElement(nodes, 'node', id=node_id, x=str(node['x']), y=str(-node['z']),
                      type='traffic_light' if node_id in regulated else 'unregulated')
    for edge in case['edges']:
        ET.SubElement(edges, 'edge', {'id': edge['id'], 'from': str(edge['from']), 'to': str(edge['to']),
                      'numLanes': '1', 'speed': str(settings['roadSpeed']), 'width': str(settings['laneWidth']),
                      'length': str(edge['sumoLength'])})
    wanted_links = {}
    for node, links, phases in programs_by_node:
        program = ET.SubElement(logic, 'tlLogic', id=node, type='static', programID='shared', offset='0')
        for seconds, state in phases:
            ET.SubElement(program, 'phase', duration=str(seconds), state=state)
        for index, link in enumerate(links):
            attrs = {'from': link['from'], 'to': link['to'], 'fromLane': '0', 'toLane': '0'}
            ET.SubElement(lane_connections, 'connection', attrs, speed=str(settings['crossingSpeed']))
            ET.SubElement(logic, 'connection', attrs, tl=node, linkIndex=str(index))
            wanted_links[(link['from'], link['to'])] = (node, str(index))
    for name, xml in [('nodes', nodes), ('edges', edges), ('connections', lane_connections), ('signals', logic)]:
        write_xml(directory / f'{name}.xml', xml)
    command = [str(netconvert), '--node-files', 'nodes.xml', '--edge-files', 'edges.xml',
               '--connection-files', 'connections.xml', '--tllogic-files', 'signals.xml',
               '--no-turnarounds', 'true', '--xml-validation', 'never', '--output-file', 'network.net.xml']
    result = subprocess.run(command, cwd=directory, capture_output=True, encoding='utf-8', errors='replace')
    (directory / 'netconvert.log').write_text(result.stdout + result.stderr, encoding='utf-8')
    result.check_returncode()
    net = ET.parse(directory / 'network.net.xml').getroot()
    links = [link for link in net.findall('connection') if not link.get('from').startswith(':')
             and not link.get('to').startswith(':')]
    actual_links = {(link.get('from'), link.get('to')): (link.get('tl'), link.get('linkIndex')) for link in links}
    if actual_links != wanted_links or any(link.get('fromLane') != '0' or link.get('toLane') != '0' for link in links):
        raise ValueError(f'Converted connections or signal link indices differ in {case["id"]}')
    actual_programs = {p.get('id'): [(float(phase.get('duration')), phase.get('state')) for phase in p.findall('phase')]
                       for p in net.findall('tlLogic')}
    if actual_programs != {node: phases for node, _, phases in programs_by_node}:
        raise ValueError(f'Converted phase durations or states differ in {case["id"]}')
    lanes = {lane.get('id'): lane for lane in net.iter('lane')}
    for edge in case['edges']:
        lane = lanes[edge['id'] + '_0']
        if abs(float(lane.get('length')) - edge['sumoLength']) > .011 or float(lane.get('speed')) != settings['roadSpeed']:
            raise ValueError(f'Converted lane length or speed differs for {edge["id"]}')
    if any(abs(float(lanes[link.get('via')].get('speed')) - settings['crossingSpeed']) > .011 for link in links):
        raise ValueError(f'Converted connector speed differs in {case["id"]}')


def write_routes(path, run, settings):
    routes = ET.Element('routes')
    idm = settings['idm']
    ET.SubElement(routes, 'vType', id='shared-idm', carFollowModel='IDM', length=str(idm['length']),
                  minGap=str(idm['minGap']), tau=str(idm['headway']), accel=str(idm['acceleration']),
                  decel=str(idm['comfortableBrake']), emergencyDecel=str(idm['emergencyBrake']),
                  delta=str(idm['exponent']), stepping=str(settings['step']), maxSpeed=str(settings['roadSpeed']),
                  speedFactor='1', speedDev='0')
    for departure in run['demands']:
        path_nodes = departure['path']
        edges = [f'{a}-{b}' for a, b in zip(path_nodes, path_nodes[1:])]
        vehicle = ET.SubElement(routes, 'vehicle', id=str(departure['id']), type='shared-idm',
                                depart=str(departure['at']), departLane='0',
                                departPos=str(idm['length'] / 2), departSpeed='0')
        ET.SubElement(vehicle, 'route', edges=' '.join(edges))
    write_xml(path, routes)


def run_sumo(traci, sumo, run, settings, directory):
    write_routes(directory / 'routes.xml', run, settings)
    command = [str(sumo), '--net-file', 'network.net.xml', '--route-files', 'routes.xml',
               '--begin', '0', '--end', str(settings['endSeconds']), '--step-length', str(settings['step']),
               '--step-method.ballistic', 'true', '--seed', str(run['seed']), '--time-to-teleport', '-1',
               '--collision.action', 'warn', '--collision.check-junctions', 'true', '--collision.mingap-factor', '0',
               '--collision-output', 'collisions.xml', '--tripinfo-output', 'trips.xml',
               '--tripinfo-output.write-unfinished', 'true', '--summary-output', 'summary.xml',
               '--duration-log.disable', 'true', '--no-step-log', 'true', '--xml-validation', 'never',
               '--error-log', 'warnings.log']
    tc = traci.constants
    vehicle_vars = (tc.VAR_ROAD_ID, tc.VAR_SPEED, tc.VAR_LANEPOSITION)
    sim_vars = (tc.VAR_DEPARTED_VEHICLES_IDS, tc.VAR_ARRIVED_VEHICLES_IDS, tc.VAR_TIME)
    with chdir(directory), open('sumo.log', 'w', encoding='utf-8') as log, open('sumo-frames.jsonl', 'w', encoding='utf-8') as frames:
        traci.start(command, stdout=log, numRetries=3)
        try:
            traci.simulation.subscribe(sim_vars)
            for node in traci.trafficlight.getIDList():
                traci.trafficlight.subscribe(node, (tc.TL_RED_YELLOW_GREEN_STATE,))
            for tick in range(1, round(settings['endSeconds'] / settings['step']) + 1):
                traci.simulationStep()
                sim = traci.simulation.getSubscriptionResults()
                if abs(sim[tc.VAR_TIME] - tick * settings['step']) > 1e-6:
                    raise ValueError(f'SUMO clock differs from the manifest at tick {tick}')
                arrived_ids = set(sim[tc.VAR_ARRIVED_VEHICLES_IDS])
                for vehicle_id in sim[tc.VAR_DEPARTED_VEHICLES_IDS]:
                    if vehicle_id not in arrived_ids:
                        traci.vehicle.subscribe(vehicle_id, vehicle_vars)
                vehicles = []
                for vehicle_id, sample in traci.vehicle.getAllSubscriptionResults().items():
                    if vehicle_id in arrived_ids:
                        continue
                    edge = sample[tc.VAR_ROAD_ID]
                    is_internal = edge.startswith(':')
                    vehicles.append({'id': int(vehicle_id), 'edge': None if is_internal else edge,
                                     'position': None if is_internal else sample[tc.VAR_LANEPOSITION] - settings['idm']['length'] / 2,
                                     'speed': sample[tc.VAR_SPEED]})
                signals = {node: sample[tc.TL_RED_YELLOW_GREEN_STATE] for node, sample in
                           traci.trafficlight.getAllSubscriptionResults().items()}
                frames.write(json.dumps({'tick': tick, 'vehicles': vehicles, 'arrived': sorted(map(int, arrived_ids)),
                                         'signals': signals}, separators=(',', ':')) + '\n')
        finally:
            traci.close()


def summarize(frame_path, case, run, settings, watch):
    step = settings['step']
    demands = {departure['id']: departure for departure in run['demands']}
    inserted, arrived, last_vehicles = {}, {}, {}
    edges = [edge['id'] for edge in case['edges']]
    total_entries = dict.fromkeys(edges, 0)
    peak_queue = dict.fromkeys(edges, 0)
    low_speed_samples = hard_brake_samples = gap_frames = conflict_frames = 0
    cleared_at = None
    watch_queue_peak = upstream_queue_peak = spillback_samples = 0
    first_discharge_at = release_queue = last_queued_at = None
    release_completions = 0
    total_ticks = round(settings['endSeconds'] / step)
    if watch:
        incoming = {c['from'] for c in case['connections'] if c['to'] == watch['edge']}
        discharged_edges = {c['to'] for c in case['connections'] if c['from'] == watch['edge']}
    with frame_path.open(encoding='utf-8') as raw, frame_path.with_name(frame_path.name.replace('-frames.jsonl', '-edges.csv')).open('w', encoding='utf-8', newline='') as edge_file:
        out = csv.writer(edge_file)
        out.writerow(['time', 'edge', 'vehicles', 'queue', 'entries'])
        tick = 0
        for line in raw:
            frame = json.loads(line)
            tick += 1
            if frame['tick'] != tick:
                raise ValueError(f'Unexpected tick in {frame_path}')
            time = round(tick * step, 8)
            volumes, queues, entries = (dict.fromkeys(edges, 0) for _ in range(3))
            vehicles = {vehicle['id']: vehicle for vehicle in frame['vehicles']}
            slow_at_outlet_entry = False
            for vehicle_id, vehicle in vehicles.items():
                if vehicle_id not in demands or vehicle_id in arrived:
                    raise ValueError(f'Unknown or previously arrived vehicle {vehicle_id} in {frame_path}')
                inserted.setdefault(vehicle_id, time)
                previous = last_vehicles.get(vehicle_id)
                slow = vehicle['speed'] < settings['queueSpeed']
                if previous and previous['speed'] - vehicle['speed'] >= settings['idm']['emergencyBrake'] * step - 1e-6:
                    hard_brake_samples += 1
                edge = vehicle['edge']
                if edge is None:
                    continue
                volumes[edge] += 1
                queues[edge] += int(slow)
                low_speed_samples += int(slow)
                entries[edge] += int(previous is None or previous['edge'] != edge)
                if watch and edge == watch['edge'] and slow and vehicle['position'] is not None:
                    slow_at_outlet_entry |= vehicle['position'] <= settings['idm']['length'] + settings['idm']['minGap']
            for vehicle_id in frame['arrived']:
                if vehicle_id not in last_vehicles or vehicle_id in arrived or vehicle_id in vehicles:
                    raise ValueError(f'Unexpected arrival of {vehicle_id} in {frame_path}')
                arrived[vehicle_id] = time
            if set(last_vehicles) - set(vehicles) != set(frame['arrived']):
                raise ValueError(f'Vehicle disappeared without a completion in {frame_path} at {time}s')
            last_vehicles = vehicles
            if cleared_at is None and len(arrived) == len(demands):
                cleared_at = time
            gap_frames += int(frame.get('belowMinimumGap', False))
            conflict_frames += int(frame.get('conflictPairs', 0) > 0)
            for edge in edges:
                out.writerow([time, edge, volumes[edge], queues[edge], entries[edge]])
                total_entries[edge] += entries[edge]
                peak_queue[edge] = max(peak_queue[edge], queues[edge])
            if watch:
                q = queues[watch['edge']]
                if watch['start'] < time <= watch['end']:
                    upstream = sum(queues[edge] for edge in incoming)
                    watch_queue_peak = max(watch_queue_peak, q)
                    upstream_queue_peak = max(upstream_queue_peak, upstream)
                    spillback_samples += int(slow_at_outlet_entry and upstream > 0)
                if time == watch['end']:
                    release_queue, release_completions = q, len(arrived)
                if time >= watch['end'] and q > 0:
                    last_queued_at = time
                if time > watch['end'] and first_discharge_at is None and any(entries[edge] for edge in discharged_edges):
                    first_discharge_at = time
        if tick != total_ticks:
            raise ValueError(f'Incomplete frame window in {frame_path}')

    trip_times = []
    trip_path = frame_path.with_name(frame_path.name.replace('-frames.jsonl', '-trips.csv'))
    with trip_path.open('w', encoding='utf-8', newline='') as trip_file:
        out = csv.writer(trip_file)
        out.writerow(['id', 'plannedAt', 'insertedAt', 'completedAt', 'entryDelay', 'plannedTrip', 'state'])
        entry_delay = 0
        for vehicle_id, demand in demands.items():
            planned = demand['at']
            delay = round(inserted.get(vehicle_id, settings['endSeconds']) - planned, 8)
            entry_delay += delay
            trip = round(arrived[vehicle_id] - planned, 8) if vehicle_id in arrived else None
            if trip is not None:
                trip_times.append(trip)
            state = 'completed' if trip is not None else 'active' if vehicle_id in inserted else 'pending'
            out.writerow([vehicle_id, planned, inserted.get(vehicle_id), arrived.get(vehicle_id), delay, trip, state])
    trip_times.sort()
    city = frame_path.name.startswith('cityverse')
    recovery = {} if not watch else {
        'watchQueuePeak': watch_queue_peak, 'watchUpstreamQueuePeak': upstream_queue_peak,
        'spillbackEvidenceSeconds': round(spillback_samples * step, 8), 'outletQueueAtRelease': release_queue,
        'firstDischargeAfterReleaseAt': first_discharge_at, 'completedAfterRelease': len(arrived) - release_completions,
        'outletQueueClearsAt': round(last_queued_at + step, 8) if release_queue and last_queued_at < settings['endSeconds'] else None,
    }
    return {'engine': 'cityverse' if city else 'sumo', 'model': 'idm-plus' if city else 'SUMO-IDM',
            'scenario': case['id'], 'seed': run['seed'], 'generated': len(demands), 'completed': len(arrived),
            'active': len(last_vehicles), 'pending': len(demands) - len(inserted), 'unfinished': len(demands) - len(arrived),
            'meanPlannedTrip': statistics.mean(trip_times) if trip_times else None,
            'p95PlannedTrip': trip_times[math.ceil(len(trip_times) * .95) - 1] if trip_times else None,
            'entryDelayVehicleSeconds': round(entry_delay, 8), 'roadLowSpeedVehicleSeconds': round(low_speed_samples * step, 8),
            'peakQueue': max(peak_queue.values()), 'edgeEntries': total_entries, 'edgePeakQueues': peak_queue,
            'clearedAt': cleared_at, 'hardBrakeSamples': hard_brake_samples,
            'collisionEvents': None, 'nativeEmergencyBrakeWarnings': None,
            'cityGapViolationFrames': gap_frames if city else None, 'cityConflictFrames': conflict_frames if city else None,
            **recovery}, arrived


def write_comparison(rows):
    fields = list(dict.fromkeys(key for row in rows for key in row if key not in ('edgeEntries', 'edgePeakQueues')))
    with (OUTPUT / 'comparison.csv').open('w', encoding='utf-8-sig', newline='') as file:
        out = csv.DictWriter(file, fieldnames=fields, extrasaction='ignore')
        out.writeheader()
        out.writerows(rows)


def main():
    global OUTPUT
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sumo-home', default=os.environ.get('SUMO_HOME'))
    parser.add_argument('--output-dir', type=Path)
    parser.add_argument('--release-clearance', type=float, default=0)
    args = parser.parse_args()
    if not 0 <= args.release_clearance <= 10:
        parser.error('--release-clearance must be between 0 and 10 seconds')
    if args.output_dir is not None:
        OUTPUT = args.output_dir.resolve()
        if not (OUTPUT / 'fixture.json').is_file():
            parser.error('Create the run fixture with export-sumo-roadmap.mjs --output-dir first')
        if (OUTPUT / 'comparison.json').exists():
            parser.error('Use a fresh experiment directory for another comparison')
    OUTPUT.mkdir(parents=True, exist_ok=True)
    status = OUTPUT / 'execution.json'
    write_json(status, {'status': 'checking_runtime'})
    sumo = executable('sumo', args.sumo_home)
    netconvert = executable('netconvert', args.sumo_home)
    try:
        if not sumo or not netconvert:
            raise ImportError('sumo or netconvert executable is missing')
        traci = load_traci(sumo)
    except ImportError as error:
        message = f'{error}. Set SUMO_HOME to a distribution with bin/ and tools/traci, or install eclipse-sumo==1.28.0 into .local/sumo-runtime.'
        write_json(status, {'status': 'blocked', 'message': message})
        raise SystemExit(message) from error

    try:
        manifest_bytes = (OUTPUT / 'fixture.json').read_bytes()
        fixture = json.loads(manifest_bytes)
        index = json.loads((OUTPUT / 'cityverse-index.json').read_text(encoding='utf-8'))
        if fixture['schema'] != 'sumo-roadmap-v1' or sha256(manifest_bytes).hexdigest() != index['fixtureSha256']:
            raise ValueError('The fixture and CITYVERSE index differ. Run node scripts/export-sumo-roadmap.mjs again.')
        settings = fixture['settings']
        city_index = {(row['scenario'], row['seed']): row for row in index['rows']}
        versions = {binary.stem: subprocess.check_output([str(binary), '--version'], encoding='utf-8').splitlines()[0]
                    for binary in (sumo, netconvert)}
        write_json(status, {'status': 'running', 'versions': versions})
        rows = []
        watch = next(case['hold'] for case in fixture['cases'] if case['id'] == 'spillback')
        for case in fixture['cases']:
            network_dir = OUTPUT / case['id']
            network_dir.mkdir(exist_ok=True)
            build_network(netconvert, case, settings, network_dir, args.release_clearance)
            for run in case['runs']:
                directory = OUTPUT / f'{case["id"]}-{run["seed"]}'
                shutil.copyfile(network_dir / 'network.net.xml', directory / 'network.net.xml')
                release_window = watch if case['id'] in ('outlet', 'spillback') else None
                city_row, _ = summarize(directory / 'cityverse-frames.jsonl', case, run, settings, release_window)
                recorded = city_index[(case['id'], run['seed'])]
                if any(city_row[key] != value for key, value in recorded.items()):
                    raise ValueError(f'CITYVERSE frames disagree with simulation counts in {directory.name}')
                run_sumo(traci, sumo, run, settings, directory)
                sumo_row, arrivals = summarize(directory / 'sumo-frames.jsonl', case, run, settings, release_window)
                trips = ET.parse(directory / 'trips.xml').getroot().findall('tripinfo')
                finished = {int(trip.get('id')) for trip in trips if float(trip.get('arrival')) >= 0}
                if finished != set(arrivals):
                    raise ValueError(f'SUMO trip XML disagrees with frame arrivals in {directory.name}')
                planned = {d['id']: d['at'] for d in run['demands']}
                if any(abs(float(trip.get('depart')) - float(trip.get('departDelay')) - planned[int(trip.get('id'))]) > .011
                       for trip in trips if float(trip.get('depart')) >= 0):
                    raise ValueError(f'SUMO planned departures differ from the fixture in {directory.name}')
                last = ET.parse(directory / 'summary.xml').getroot().findall('step')[-1]
                if any(int(last.get(attribute)) != sumo_row[field] for attribute, field in
                       [('ended', 'completed'), ('running', 'active'), ('waiting', 'pending')]):
                    raise ValueError(f'SUMO summary counts disagree with frame counts in {directory.name}')
                sumo_row['collisionEvents'] = len(ET.parse(directory / 'collisions.xml').getroot().findall('collision'))
                warnings = (directory / 'warnings.log').read_text(encoding='utf-8', errors='replace')
                sumo_row['nativeEmergencyBrakeWarnings'] = len(re.findall(r'performs emergency braking', warnings))
                rows.extend([city_row, sumo_row])
                print(f'{directory.name}: CITYVERSE {city_row["completed"]}/{city_row["generated"]}, '
                      f'SUMO {sumo_row["completed"]}/{sumo_row["generated"]}', flush=True)
        result = {'schema': 'sumo-roadmap-results-v1', 'fixtureSha256': index['fixtureSha256'], 'versions': versions,
                  'sumoReleaseClearance': args.release_clearance,
                  'settings': settings, 'performedRuns': len(rows), 'rows': rows}
        write_json(OUTPUT / 'comparison.json', result)
        write_comparison(rows)
    except Exception as error:
        write_json(status, {'status': 'failed', 'message': str(error)})
        raise
    write_json(status, {'status': 'complete', 'performedRuns': len(rows), 'versions': versions,
                        'fixtureSha256': index['fixtureSha256'], 'sumoReleaseClearance': args.release_clearance})


if __name__ == '__main__':
    main()
