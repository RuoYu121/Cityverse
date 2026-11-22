import {create} from 'zustand';
import {Simulation, type Mode, type Scenario} from './simulation';
type State={sim:Simulation;running:boolean;rate:number;revision:number;selected:number;selectedRoad:string;route:number[];reset:(scenario:Scenario)=>void;setMode:(mode:Mode)=>void;tick:()=>void;};
export const useCity=create<State>((set,get)=>({sim:new Simulation(),running:true,rate:1,revision:0,selected:12,selectedRoad:'12-13',route:[],reset:scenario=>{const old=get().sim;const sim=new Simulation(scenario,old.mode,2026,old.routing);sim.junctionMode=old.junctionMode;sim.adaptiveRule=old.adaptiveRule;sim.followingModel=old.followingModel;set({sim,route:[],revision:0});},setMode:mode=>{get().sim.mode=mode;set(s=>({revision:s.revision+1}));},tick:()=>set(s=>({revision:s.revision+1}))}));
