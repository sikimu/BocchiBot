// 候補の書き出しから生成器を通した朗読文を読む。node train/production/preview.cjs 場面数 抽選番号 batch.json ...
'use strict';
const P=require('../scene_pipeline.cjs'),fs=require('node:fs'),path=require('node:path');
process.chdir(path.join(__dirname,'../..'));
const [n,seed,...files]=process.argv.slice(2),batches=files.map(f=>P.loadBatch(f));P.install(batches);
global.self=global;require('../../bunsetsu-data.js');
const dict=require('../../rank/packed.js')(self.kanaPhrases),{random}=require('../../rank/plan.js'),L=require('../../rank/long.js');
for(const c of batches.flatMap(b=>b.scenes)){const next=L.flexible(dict,c.seed,random(+seed));let t,topic,seen=0,out='';for(let i=0;;i++){t=(i?'':c.seed)+next();const d=next.describe(t);if(d.topic!==topic){topic=d.topic;if(++seen>+n){out+='【'+topic+'】'+d.display(t).replace(/<[^>]+>/g,'');break}}out+=d.display(t).replace(/<[^>]+>/g,'')}console.log(out)}
