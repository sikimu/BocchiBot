'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
process.chdir(path.resolve(__dirname,'../../..'));
const pipe=require('../../scene_pipeline.cjs');pipe.install([11,12,13,14,15].map(n=>pipe.loadBatch(path.join(__dirname,`input/${n}.json`))));
global.self=global;require('../../../bunsetsu-data.js');const dict=require('../../../rank/packed.js')(self.kanaPhrases),long=require('../../../rank/long.js'),{random}=require('../../../rank/plan.js'),paths=require('../../../rank/paths.js');
const cases=[['植木市',s=>s.includes('自転車')&&(s.includes('車内')||s.includes('向かいの席'))],['停電',s=>s.includes('明かりが戻る')&&s.includes('町の灯が消え')],['押し入れ',s=>s.includes('鬼の数える声がまだ')]];
const results=[];
for(const [id,match] of cases){
 const seed=paths.byId.get(id).seed;let found=false;
 for(let number=1;number<=1000&&!found;number++){
  const next=long.flexible(dict,seed,random(number)),lines=[];let topic=id,done=false;
  for(let i=0;i<10&&!done;i++){
   const text=(i===0?seed:'')+next(),info=next.describe(text);lines.push({topic:info.topic,text:info.display(text)});
   if(info.topic!==id)done=true;
  }
  if(match(lines.map(x=>x.text).join(''))){results.push({id,seed,number,lines});found=true}
 }
 assert.ok(found,id+' diagnostic seed not found');
}
fs.writeFileSync(path.join(__dirname,'reports/contradiction-examples.json'),JSON.stringify(results,null,2)+'\n');console.log(results.map(({id,seed,number})=>({id,seed,number})));
