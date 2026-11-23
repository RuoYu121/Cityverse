import {describe,it,expect} from 'vitest';
import historical from '../docs/experiments/multi-junction/results.json';
import {fairVariants,runFairnessCase} from './turnFairnessResearch';
describe('fairness evidence collection',()=>{
 it('keeps disabled-policy results identical to the previous paired experiment',()=>{
  const row=runFairnessCase('turns',2026,'adaptive',fairVariants[1]),old=historical.rows.find(r=>r.scenario==='turns'&&r.seed===2026&&r.group==='combined'&&r.signal==='adaptive')!;
  expect(row.completed).toBe(old.completed);expect(row.totalWait).toBeCloseTo(old.totalWait,8);
  expect(row.servedTurnMovements).toBe(row.enteredTurningMovements);expect(row.servedStraightMovements).toBe(row.enteredStraightMovements);
 });
 it('repeats on a new validation seed and keeps served and unserved movement samples separate',()=>{
  const a=runFairnessCase('turns',2029,'adaptive',fairVariants[2]),b=runFairnessCase('turns',2029,'adaptive',fairVariants[2]);expect(a).toEqual(b);
  expect(a.generated).toBe(a.completed+a.unfinished);expect(a.servedTurnMovements).toBe(a.enteredTurningMovements);expect(a.unservedNearLineTurns).toBeGreaterThanOrEqual(0);
  expect(a.p95ServedTurnNearLineWait).not.toBe(null);expect(a.maxServedTurnNearLineWait!).toBeGreaterThanOrEqual(a.p95ServedTurnNearLineWait!);
  expect(a.gapViolationFrames+a.conflictFrames+a.conservationErrors+a.clearanceErrors).toBe(0);
 },20000);
});
