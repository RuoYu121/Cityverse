import {create} from 'zustand';
import {Simulation, type Mode, type Scenario} from './simulation';
type State={sim:Simulation;running:boolean;rate:number;revision:number;selected:number;route:number[];reset:(scenario:Scenario)=>void;setMode:(mode:Mode)=>void;tick:()=>void;};
export const useCity=create<State>((set,get)=>({sim:new Simulation(),running:true,rate:1,revision:0,selected:12,route:[],reset:scenario=>set({sim:new Simulation(scenario,get().sim.mode,2026,get().sim.routing),route:[],revision:0}),setMode:mode=>{get().sim.mode=mode;set(s=>({revision:s.revision+1}));},tick:()=>set(s=>({revision:s.revision+1}))}));
