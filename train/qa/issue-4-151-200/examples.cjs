'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
process.chdir(path.resolve(__dirname,'../../..'));
const pipe=require('../../scene_pipeline.cjs');pipe.install([16,17,18,19,20].map(n=>pipe.loadBatch(path.join(__dirname,`input/${n}.json`))));
global.self=global;require('../../../bunsetsu-data.js');const dict=require('../../../rank/packed.js')(self.kanaPhrases),long=require('../../../rank/long.js'),{random}=require('../../../rank/plan.js'),paths=require('../../../rank/paths.js');
const cases=[['気球',s=>s.includes('降りた畑')&&s.includes('籠は最後に')],['餅',s=>s.includes('見えているだった')],['おにぎり',s=>s.includes('早すぎる')&&s.includes('直前')&&s.includes('譲らない')],['日めくり',s=>s.includes('昼になった')&&s.includes('朝の支度')]];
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
