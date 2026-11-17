export const nodes = Array.from({length:25},(_,id)=>({id,x:(id%5-2)*40,z:(Math.floor(id/5)-2)*40}));
export const edges = nodes.flatMap(n=>nodes.filter(m=>Math.abs(n.x-m.x)+Math.abs(n.z-m.z)===40).map(m=>({from:n.id,to:m.id,key:`${n.id}-${m.id}`})));
export const names = ['西北入口','北部商务区','科技大道北','公共服务北','东北入口','西部商务区','商业中心','创新路口','市民广场','东部服务区','西城入口','中央西路','城市中枢','中央东路','东城入口','西部产业区','智造园区','生态大道','滨水公园','东部生态区','西南入口','产业大道南','南城入口','绿地南路','东南入口'];
export function astar(start:number,end:number,weights:Record<string,number>={}) {
  if(!nodes[start] || !nodes[end]) return [];
  const open=new Set([start]),g=new Map([[start,0]]),prev=new Map<number,number>();
  const h=(i:number)=>(Math.abs(nodes[i].x-nodes[end].x)+Math.abs(nodes[i].z-nodes[end].z))/40;
  while(open.size){
    const u=[...open].sort((a,b)=>(g.get(a)!+h(a))-(g.get(b)!+h(b)))[0];
    if(u===end){const path=[u];while(prev.has(path[0]))path.unshift(prev.get(path[0])!);return path;}
    open.delete(u);
    for(const e of edges.filter(e=>e.from===u)){
      const cost=weights[e.key]??1;
      if(!Number.isFinite(cost))continue;
      const tentative=g.get(u)!+Math.max(1,cost);
      if(tentative<(g.get(e.to)??Infinity)){g.set(e.to,tentative);prev.set(e.to,u);open.add(e.to);}
    }
  }return [];
}

