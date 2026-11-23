import {describe,it,expect} from 'vitest';
import {nodes,edges,ROAD_LENGTH,astar,dijkstra,searchRoute,routeCost} from './network';

describe('A* and Dijkstra on identical directed cost snapshots',()=>{
 for(const scenario of ['distance','congestion','closure'] as const)it(`matches an independent Floyd–Warshall reference for every OD (${scenario})`,()=>{
  const weights=Object.fromEntries(edges.map((e,i)=>[e.key,scenario==='distance'?1:scenario==='closure'&&i%7===0?Infinity:1+(i%9)*.65]));
  const dist=nodes.map((_,i)=>nodes.map((_,j)=>i===j?0:Infinity));
  for(const e of edges)dist[e.from][e.to]=e.length/ROAD_LENGTH*weights[e.key];
  for(let k=0;k<nodes.length;k++)for(let i=0;i<nodes.length;i++)for(let j=0;j<nodes.length;j++)dist[i][j]=Math.min(dist[i][j],dist[i][k]+dist[k][j]);
  const snapshot=JSON.stringify(weights);
  for(const a of nodes)for(const b of nodes){
   const expected=dist[a.id][b.id];
   for(const algorithm of ['astar','dijkstra'] as const){
    const r=searchRoute(a.id,b.id,weights,algorithm);
    if(Number.isFinite(expected)){expect(r.cost).toBeCloseTo(expected,8);expect(r.path[0]).toBe(a.id);expect(r.path.at(-1)).toBe(b.id);expect(routeCost(r.path,weights)).toBeCloseTo(expected,8);}
    else{expect(r.cost).toBe(Infinity);expect(r.path).toEqual([]);}
    expect(r.expanded).toBeGreaterThan(0);expect(r.expanded).toBeLessThanOrEqual(nodes.length);
   }
  }
  expect(JSON.stringify(weights)).toBe(snapshot);
 });
 it('handles invalid IDs, the same endpoint and completely disconnected roads',()=>{
  expect(searchRoute(-1,4).expanded).toBe(0);expect(dijkstra(12,12)).toEqual([12]);
  const weights=Object.fromEntries(edges.map(e=>[e.key,Infinity]));
  for(const algorithm of ['astar','dijkstra'] as const){const r=searchRoute(0,48,weights,algorithm);expect(r.path).toEqual([]);expect(r.expanded).toBe(1);}
  expect(routeCost(astar(25,48))).toBeCloseTo(routeCost(dijkstra(25,48)),8);
 });
});
