'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
process.chdir(path.resolve(__dirname,'../../..'));
const p=require('../../../rank/paths.js'),pipe=require('../../scene_pipeline.cjs'),all=pipe.loadBatch(path.join(__dirname,'expected-24.json'));
const scenes=all.scenes.filter(r=>!p.byId.has(r.id)),ids=new Set(scenes.map(r=>r.id));pipe.install([{version:1,scenes,entries:all.entries.filter(e=>ids.has(e.to))}]);
global.self=global;require('../../../bunsetsu-data.js');const dict=require('../../../rank/packed.js')(self.kanaPhrases),long=require('../../../rank/long.js'),{random}=require('../../../rank/plan.js');
const cases=[['雛人形',s=>s.includes('ほんのり色づいて')&&s.includes('花びらが地面')],['縄跳び',s=>s.includes('座った足元')&&s.includes('二階の窓から')],['工事現場',s=>s.includes('階段をのぼりきった')&&s.includes('屋上の扉')],['糸電話',s=>s.includes('裁縫箱へ返し')&&s.includes('裁縫箱を開ける')]];
const results=[];
for(const [id,test] of cases){const seed=p.byId.get(id).seed;let found=false;for(let number=1;number<=1000&&!found;number++){const next=long.flexible(dict,seed,random(number)),lines=[];for(let i=0;i<10;i++){const text=(i===0?seed:'')+next(),info=next.describe(text);lines.push({topic:info.topic,text:info.display(text)});if(info.topic!==id)break}if(test(lines.map(x=>x.text).join(''))){results.push({id,seed,number,lines});found=true}}assert.ok(found,id)}
fs.writeFileSync(path.join(__dirname,'reports/generation-examples.json'),JSON.stringify(results,null,2)+'\n');console.log(results.map(({id,seed,number})=>({id,seed,number})));
