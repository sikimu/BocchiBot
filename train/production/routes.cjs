// 各場面を固定番号1..512から実生成し、全3対×3出口×補足有無（18通り）が実際に出るかを数え、表示文を保存する。
// node train/production/routes.cjs 出力の接頭辞 [--only 場面,場面] batch.json ...   → 接頭辞.json（集計と再現番号）、接頭辞.txt（全文）
'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'../..'),a=process.argv.slice(2),out=path.resolve(a.shift());
const only=a[0]==='--only'?(a.shift(),new Set(a.shift().split(','))):null,files=a.map(f=>path.resolve(f));process.chdir(root);
const P=require('../scene_pipeline.cjs'),batches=files.map(P.loadBatch);P.validate(batches);P.install(batches);
// 配信用の生成器は変えず、最初に選ばれた対だけを外から読めるようにした写しを使う
let source=fs.readFileSync('rank/long.js','utf8');const put=(x,y)=>{if(source.split(x).length!==2)throw Error('long.jsの形が変わった: '+x);source=source.replace(x,y)};
put('lastUsed.set(pair,position);','first.discovery=pair;lastUsed.set(pair,position);');put('return {topic:last.id,','return {discovery:last.discovery,topic:last.id,');
const runtime=new Function('module','require',source+'\nreturn module.exports;')({},require('node:module').createRequire(path.resolve('rank/long.js')));
global.self=global;require('../../bunsetsu-data.js');const dict=require('../../rank/packed.js')(self.kanaPhrases),{random}=require('../../rank/plan.js');
const rows=batches.flatMap(b=>b.scenes).filter(r=>!only||only.has(r.id)),result=[],text=[];let draws=0;
for(const row of rows){const hit=new Map();
  for(let number=1;number<=512&&hit.size<18;number++){draws++;const next=runtime.flexible(dict,row.seed,random(number)),lines=[];let pair=0,target;
    for(let i=0;i<8;i++){const t=(i?'':row.seed)+next(),info=next.describe(t);if(!i)pair=row.pairs.findIndex(p=>p[0]===info.discovery[1]&&p[1]===info.discovery[2])+1;
      lines.push(info.display(t));if(info.topic!==row.id){target=info.topic;break}}
    if(!pair||!Object.hasOwn(row.out,target))throw Error(`${row.id}: 対${pair} 行き先${target}`);
    const key=[pair,target,lines.length>5?'補足あり':'補足なし'].join('|');if(!hit.has(key))hit.set(key,{number,lines})}
  result.push({id:row.id,covered:hit.size,numbers:Object.fromEntries([...hit].map(([k,v])=>[k,v.number])),sha256:createHash('sha256').update(JSON.stringify([...hit])).digest('hex')});
  text.push(`■${row.id}`,...[...hit].sort((x,y)=>x[0].localeCompare(y[0],'ja')).map(([k,v])=>`[${k} #${v.number}] `+v.lines.join('')));}
const report={node:process.version,generatorSha256:createHash('sha256').update(fs.readFileSync('rank/long.js')).digest('hex'),scenes:rows.length,expected:rows.length*18,covered:result.reduce((n,r)=>n+r.covered,0),draws,missing:result.filter(r=>r.covered<18).map(r=>r.id),result};
fs.writeFileSync(out+'.json',JSON.stringify(report,null,1));fs.writeFileSync(out+'.txt',text.join('\n')+'\n');
console.log({...report,result:undefined});
