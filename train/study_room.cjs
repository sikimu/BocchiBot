// node train/study_room.cjs [2027 42 17 ...]    (Node 24, no audio/network)
// Reproduce the comparison in rank/REPETITION.md, including its original prompts.
'use strict';
const path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
process.chdir(path.join(__dirname,'..'));
global.self=global;
require('../bunsetsu-data.js');
const dict=require('../rank/packed.js')(self.kanaPhrases);
const {random}=require('../rank/plan.js');
const snapshot=file=>execFileSync('git',['show','e25cbd3:'+file],{encoding:'utf8'});
const starts=vm.runInNewContext(snapshot('index.html').match(/const openings=(\[[\s\S]*?\]);/)[1]);
const seeds=process.argv.length>2?process.argv.slice(2).map(Number):[2027,42,17];
const source=snapshot('rank/long.js');
const published=execFileSync('git',['show','63773b9:rank/long.js'],{encoding:'utf8'});
function change(src,a,b){
  assert.equal(src.split(a).length,2,'Check the study hook: '+a);
  return src.replace(a,b);
}
// Use the identity of the underlying two-sentence development, before
// variations in wording, as a proxy for telling the same anecdote again.
function instrument(src){
  src=change(src,'lastUsed.set(pair,position);','first.discovery=pair;lastUsed.set(pair,position);');
  src=change(src,'return {topic:last.id,','return {discovery:last.discovery,topic:last.id,');
  const load=new Function('module','require',src+'\nreturn module.exports;');
  return load({},require('node:module').createRequire(path.resolve('rank/long.js')));
}
function study(model){
  const m={runs:0,scenes:0,sentences:0,duplicateSentences:0,usedDiscovery:0,
    revisits:0,sameDiscovery:0,sameExit:0,distinctTopics:0,specific:0,bread3:0,freshBread3:0};
  for(const seed of starts)for(const n of seeds){
    const next=model.flexible(dict,seed,random(n)),scenes=[],spoken=new Set();
    while(scenes.length<21){
      const text=(scenes.length?'':seed)+next();
      const {topic,discovery,parts}=next.describe(text);
      assert.match(text,/^[ぁ-ゖー、]+。$/u);
      assert.equal(parts.join(''),text);
      if(scenes.at(-1)?.topic!==topic){
        assert.ok(discovery,seed+' / '+n);
        scenes.push({topic,discovery,lines:[]});
      }
      assert.ok(scenes.at(-1).lines.length<5);
      scenes.at(-1).lines.push(text);
    }
    m.runs++;
    const early=scenes.slice(0,3).flatMap(s=>s.lines).join('');
    if(early.includes('ぱん'))m.bread3++;
    if(early.includes('やきたてのぱん'))m.freshBread3++;
    const last=new Map(),used=new Set();
    for(let i=0;i<20;i++){
      const {topic,discovery,lines}=scenes[i],exit=scenes[i+1].topic;
      assert.ok(lines.length===4||lines.length===5);
      for(const line of lines){
        m.sentences++;
        if(spoken.has(line))m.duplicateSentences++;
        spoken.add(line);
      }
      m.scenes++;
      if(discovery[0])m.specific++;
      if(used.has(discovery))m.usedDiscovery++;
      used.add(discovery);
      if(last.has(topic)){
        m.revisits++;
        if(last.get(topic).discovery===discovery)m.sameDiscovery++;
        if(last.get(topic).exit===exit)m.sameExit++;
      }
      last.set(topic,{discovery,exit});
    }
    m.distinctTopics+=last.size;
  }
  return m;
}
const detailOnly=change(source,'if(lastExit.get(last?.id)===id)score-=3;','');
const shopsOnly=change(detailOnly,'-reuse-(repeated?6:0)','-(age<50?3:0)');
for(const [name,variant] of Object.entries({published,shopsOnly,detailOnly,local:source})){
  console.log(name,JSON.stringify(study(instrument(variant))));
}
