import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
try{
 const {sumoFixture,runCityJunction}=await server.ssrLoadModule('/src/sumoExperiment.ts');
 const fixture=sumoFixture(),out='docs/experiments/sumo';await mkdir(out,{recursive:true});
 await writeFile(`${out}/fixture.json`,JSON.stringify(fixture,null,2)+'\n');
 const rows=[];for(const seed of fixture.settings.seeds)for(const model of ['baseline','idm','idm-plus'])rows.push(runCityJunction(seed,model));
 await writeFile(`${out}/cityverse-results.json`,JSON.stringify(rows,null,2)+'\n');
 console.log(JSON.stringify({fixture:`${out}/fixture.json`,runs:rows.length,rows}));
}finally{await server.close();}
