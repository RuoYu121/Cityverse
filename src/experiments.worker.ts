import {groups,runCase,validateConfig,type ExperimentConfig,type ExperimentRow} from './experiments';
self.onmessage=(event:MessageEvent<ExperimentConfig>)=>{
 try{const config=event.data;validateConfig(config);const rows:ExperimentRow[]=[];for(const seed of config.seeds)for(const g of groups){rows.push(runCase(config,seed,g.mode,g.routing));self.postMessage({type:'progress',done:rows.length,total:config.seeds.length*4});}self.postMessage({type:'done',result:{config,rows}});}
 catch(error){self.postMessage({type:'error',message:error instanceof Error?error.message:'实验运行失败'});}
};
