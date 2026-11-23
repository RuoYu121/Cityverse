import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
try{
 const {runCase,experimentCsv}=await server.ssrLoadModule('/src/experiments.ts');
 const {nodes,edges,searchRoute,NETWORK_VERSION}=await server.ssrLoadModule('/src/network.ts');
 const out='docs/experiments';await mkdir(out,{recursive:true});
 const following=[];
 for(const model of ['baseline','idm','idm-plus'])for(const scenario of ['normal','peak','incident']){
  const config={networkVersion:NETWORK_VERSION,scenario,seeds:[2026,2027,2028],demandSeconds:90,drainSeconds:60,followingModel:model,junctionMode:'parallel',adaptiveRule:'capacity'};
  const rows=config.seeds.map(seed=>runCase(config,seed,'adaptive','distance'));
  following.push({config,rows});
 }
 const csv=following.map((result,i)=>experimentCsv(result).split('\n').slice(i?1:0).join('\n')).join('\n');
 await writeFile(`${out}/following-organic-v1.csv`,csv+'\n');
 const snapshots=[{name:'distance',weights:{}},{name:'congestion',weights:Object.fromEntries(edges.map((e,i)=>[e.key,1+(i%9)*.65]))},{name:'closures',weights:Object.fromEntries(edges.map((e,i)=>[e.key,i%7===0?Infinity:1+(i%5)]))}];
 const routing=[];
 for(const snapshot of snapshots)for(const n of nodes){const end=(n.id*17+7)%nodes.length;for(const algorithm of ['astar','dijkstra'])routing.push({snapshot:snapshot.name,start:n.id,end,...searchRoute(n.id,end,snapshot.weights,algorithm)});}
 const header='network_version,snapshot,start,end,algorithm,cost,expanded_nodes,relaxations,path';
 await writeFile(`${out}/routing-organic-v1.csv`,header+'\n'+routing.map(r=>[NETWORK_VERSION,r.snapshot,r.start,r.end,r.algorithm,Number.isFinite(r.cost)?r.cost:'',r.expanded,r.relaxed,r.path.join('>')].join(',')).join('\n')+'\n');
 const summary={networkVersion:NETWORK_VERSION,following:following.map(({config,rows})=>({scenario:config.scenario,model:config.followingModel,completed:rows.reduce((n,r)=>n+r.completed,0)/rows.length,unfinished:rows.reduce((n,r)=>n+r.unfinished,0)/rows.length,totalWait:rows.reduce((n,r)=>n+r.totalWait,0)/rows.length})),routing:{queries:routing.length/2,equalCost:routing.every((r,i)=>i%2===1||r.cost===routing[i+1].cost||Math.abs(r.cost-routing[i+1].cost)<1e-8),astarExpanded:routing.filter(r=>r.algorithm==='astar').reduce((n,r)=>n+r.expanded,0),dijkstraExpanded:routing.filter(r=>r.algorithm==='dijkstra').reduce((n,r)=>n+r.expanded,0)}};
 await writeFile(`${out}/research-summary.json`,JSON.stringify(summary,null,2)+'\n');
 console.log(JSON.stringify(summary));
}finally{await server.close();}
