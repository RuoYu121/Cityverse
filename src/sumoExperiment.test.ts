import {describe,it,expect} from 'vitest';
import {sharedDemand,sumoFixture,runCityJunction} from './sumoExperiment';
describe('small SUMO cross-experiment inputs',()=>{
 it('uses the real directed roads and reproducible departure schedules',()=>{
  const fixture=sumoFixture();expect(fixture.nodes).toHaveLength(5);expect(new Set(fixture.edges.map(e=>e.key)).size).toBe(8);
  expect(sharedDemand(2026)).toEqual(sharedDemand(2026));expect(sharedDemand(2026)).not.toEqual(sharedDemand(2027));
  expect(sharedDemand(2026)).toHaveLength(60);
 });
 it('conserves all supplied demand in the city engine',()=>{
  const a=runCityJunction(2026,'idm-plus'),b=runCityJunction(2026,'idm-plus');expect(a).toEqual(b);
  expect(a.generated).toBe(60);expect(a.completed+a.unfinished).toBe(60);expect(a.completed).toBeGreaterThan(0);
 });
});
