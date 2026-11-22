export const ROAD_LENGTH=40;
export const NETWORK_VERSION='grid7-v1' as const;
export const CITY_HALF_EXTENT=143;
export const GRID_RADIUS=3;
export const streetCoordinates=Array.from({length:GRID_RADIUS*2+1},(_,i)=>(i-GRID_RADIUS)*ROAD_LENGTH);
// Preserve all 25 original IDs and coordinates so existing road events retain
// their locations; append the new ring rather than renumbering the city core.
export const nodes = Array.from({length:25},(_,id)=>({id,x:(id%5-2)*ROAD_LENGTH,z:(Math.floor(id/5)-2)*ROAD_LENGTH}));
export const names = ['西北入口','北部商务区','科技大道北','公共服务北','东北入口','西部商务区','商业中心','创新路口','市民广场','东部服务区','西城入口','中央西路','城市中枢','中央东路','东城入口','西部产业区','智造园区','生态大道','滨水公园','东部生态区','西南入口','产业大道南','南城入口','绿地南路','东南入口'];
const north=['西北外环','北城商务西','北城商务路','北城门户','北城服务路','北城服务东','东北外环'];
const south=['西南外环','南城产业西','南城产业路','南城门户','南城生态路','南城公园东','东南外环'];
const west=['西部商务北','西部商住路','西城门户','西部产业路','西部产业南'];
const east=['东部服务北','东部文化路','东城门户','东部生态路','东部公园南'];
for(const z of streetCoordinates)for(const x of streetCoordinates){
 if(Math.abs(x)!==120&&Math.abs(z)!==120)continue;
 nodes.push({id:nodes.length,x,z});
 names.push(z===-120?north[(x+120)/ROAD_LENGTH]:z===120?south[(x+120)/ROAD_LENGTH]:(x===-120?west:east)[(z+80)/ROAD_LENGTH]);
}
export const edges = nodes.flatMap(n=>nodes.filter(m=>Math.abs(n.x-m.x)+Math.abs(n.z-m.z)===ROAD_LENGTH).map(m=>({from:n.id,to:m.id,key:`${n.id}-${m.id}`})));
const outgoing=nodes.map(n=>edges.filter(e=>e.from===n.id));
export function astar(start:number,end:number,weights:Record<string,number>={}) {
  if(!nodes[start] || !nodes[end]) return [];
  const open=new Set([start]),g=new Map([[start,0]]),prev=new Map<number,number>();
  const h=(i:number)=>(Math.abs(nodes[i].x-nodes[end].x)+Math.abs(nodes[i].z-nodes[end].z))/ROAD_LENGTH;
  while(open.size){
    const u=[...open].sort((a,b)=>(g.get(a)!+h(a))-(g.get(b)!+h(b)))[0];
    if(u===end){const path=[u];while(prev.has(path[0]))path.unshift(prev.get(path[0])!);return path;}
    open.delete(u);
    for(const e of outgoing[u]){
      const cost=weights[e.key]??1;
      if(!Number.isFinite(cost))continue;
      const tentative=g.get(u)!+Math.max(1,cost);
      if(tentative<(g.get(e.to)??Infinity)){g.set(e.to,tentative);prev.set(e.to,u);open.add(e.to);}
    }
  }return [];
}

