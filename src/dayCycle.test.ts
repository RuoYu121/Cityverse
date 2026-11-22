import {afterEach,describe,it,expect} from 'vitest';
import {DAY_CYCLE_SECONDS,advanceDayClock,dayState,formatDayTime} from './dayCycle';
import {useCity} from './store';
const at=(hour:number)=>((hour-8+24)%24)*DAY_CYCLE_SECONDS/24;
const original=useCity.getState();afterEach(()=>useCity.setState(original,true));
describe('five-minute visual day',()=>{
 it('starts at 08:00 and completes exactly one day in 300 seconds',()=>{
  expect(dayState(0).time).toBe('08:00');expect(dayState(125).time).toBe('18:00');expect(dayState(275).time).toBe('06:00');expect(dayState(300)).toEqual(dayState(0));expect(dayState(600)).toEqual(dayState(0));
 });
 it('switches streetlights off at 06:00 and on at 18:00',()=>{
  expect(dayState(at(6)-.001).lampsOn).toBe(true);expect(dayState(at(6)).lampsOn).toBe(false);expect(dayState(at(6)+.001).lampsOn).toBe(false);
  expect(dayState(at(18)-.001).lampsOn).toBe(false);expect(dayState(at(18)).lampsOn).toBe(true);expect(dayState(at(18)+.001).lampsOn).toBe(true);
 });
 it('varies daylight continuously through dawn, dusk and midnight',()=>{
  expect(dayState(at(12)).daylight).toBe(1);expect(dayState(at(0)).daylight).toBe(0);
  expect(dayState(at(5)).daylight).toBeLessThan(dayState(at(6)).daylight);expect(dayState(at(6)).daylight).toBeLessThan(dayState(at(8)).daylight);
  for(const hour of [0,6,18])expect(Math.abs(dayState(at(hour)-.001).daylight-dayState(at(hour)+.001).daylight)).toBeLessThan(.001);
  expect(dayState(at(6)).twilight).toBe(1);expect(dayState(at(18)).twilight).toBe(1);
 });
 it('keeps time bounded and independent of tick frequency',()=>{
  let elapsed=0;for(let i=0;i<1000;i++)elapsed=advanceDayClock(elapsed,.1);expect(elapsed).toBeCloseTo(advanceDayClock(0,100),8);
  expect(advanceDayClock(299,2)).toBe(1);for(const dt of [NaN,Infinity,-1,0])expect(advanceDayClock(20,dt)).toBe(20);
  expect(formatDayTime(24)).toBe('00:00');expect(formatDayTime(6)).toBe('06:00');
 });
 it('previews day and night without changing the underlying automatic clock',()=>{
  expect(dayState(100,'day')).toMatchObject({hour:12,daylight:1,lampsOn:false});expect(dayState(100,'night')).toMatchObject({hour:0,daylight:0,lampsOn:true});expect(dayState(100,'day').clockHour).toBe(dayState(100).clockHour);
 });
 it('ignores traffic speed and freezes visual time while paused',()=>{
  useCity.setState({dayElapsed:0,running:true,rate:4});useCity.getState().advanceDay(125);expect(dayState(useCity.getState().dayElapsed).time).toBe('18:00');
  useCity.setState({running:false});useCity.getState().advanceDay(60);expect(useCity.getState().dayElapsed).toBe(125);
 });
 it('resets the scene to automatic 08:00 while preserving traffic settings',()=>{
  useCity.setState({dayElapsed:125,daylightMode:'night'});useCity.getState().reset('peak');expect(useCity.getState()).toMatchObject({dayElapsed:0,daylightMode:'auto'});expect(useCity.getState().sim.scenario).toBe('peak');
 });
});
