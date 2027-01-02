// Fixed-seed CPU baseline through the same LongForm.flexible entry as rank-worker.js.
// node train/scene_baseline.cjs [--scenes 100] [--seeds 2027,42,17] [--batch file.json ...]
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
const root=path.join(__dirname,'..');process.chdir(root);
let count=100,numbers=[2027,42,17],files=[],startSet="published";
for(let i=2;i<process.argv.length;i++){
  const arg=process.argv[i],v=process.argv[++i];
  if(arg==='--scenes')count=Number(v);else if(arg==='--seeds')numbers=v.split(',').map(Number);else if(arg==='--batch')files.push(v);else if(arg==='--starts')startSet=v;else throw Error('Unknown option '+arg);
}
assert.ok(Number.isInteger(count)&&count>=1&&count<=1000,'1–1000 scenes/run');
assert.ok(numbers.length>=1&&numbers.length<=10&&numbers.every(n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff),'1–10 uint32 seeds');
assert.ok(['published','candidate','all'].includes(startSet),'--starts published|candidate|all');
const start=performance.now(),pipeline=require('./scene_pipeline.cjs');
const batches=files.map(pipeline.loadBatch);if(batches.length)pipeline.install(batches);
const source=fs.readFileSync('rank/long.js','utf8');
function hook(s,from,to){assert.equal(s.split(from).length,2,'Instrumentation hook changed');return s.replace(from,to)}
// Observation only: preserve the selected pair's object identity and memory cue.
let observed=hook(source,'lastUsed.set(pair,position);','first.discovery=pair;lastUsed.set(pair,position);');
observed=hook(observed,'return {topic:last.id,','return {discovery:last.discovery,topic:last.id,');
const instrumented=new Function('module','require',observed+'\nreturn module.exports;')({},require('node:module').createRequire(path.resolve('rank/long.js')));
const runtime=require('../rank/long.js');
global.self=global;require('../bunsetsu-data.js');
const dict=require('../rank/packed.js')(self.kanaPhrases),{random}=require('../rank/plan.js');
const room=fs.readFileSync('index.html','utf8');
const publishedStarts=JSON.parse(room.match(/const openings=(\[[\s\S]*?\]);/)[1].replace(/'/g,'"'));
const candidateStarts=batches.flatMap(b=>b.scenes.map(s=>s.seed));
const starts=startSet==='published'?publishedStarts:startSet==='candidate'?candidateStarts:[...publishedStarts,...candidateStarts];
assert.ok(starts.length,'No starting prompts');
const metrics={runs:0,scenes:0,sentences:0,kanaCharacters:0,quotedSentences:0,duplicateSentences:0,revisitedScenes:0,samePairAsPreviousVisit:0,previouslyUsedPairs:0,sameExitAsPreviousVisit:0,memoryScenes:0};
const topics=new Map(),lengths=[],duplicates=[],examples=[],memories=[],hash=createHash('sha256');
for(const seed of starts)for(const number of numbers){
  const next=instrumented.flexible(dict,seed,random(number));
  // All measured output is checked against the unmodified production generator.
  const plain=runtime.flexible(dict,seed,random(number));
  const scenes=[];let sentences=0;
  while(scenes.length<=count){
    const text=(sentences===0?seed:'')+next(),reference=(sentences===0?seed:'')+plain();
    assert.equal(text,reference,'Instrumentation changed output');sentences++;
    const info=next.describe(text),normal=plain.describe(reference);
    assert.equal(info.display(text),normal.display(reference));
    assert.match(text,/^[ぁ-ゖー、]+。$/u);assert.equal(info.parts.join(''),text);
    assert.doesNotMatch(info.display(text),/[()\[\]|]/u);
    if(scenes.at(-1)?.topic!==info.topic){assert.ok(info.discovery,'Missing pair observation');scenes.push({topic:info.topic,subject:info.subject,pair:info.discovery,lines:[],display:[]})}
    if(scenes.length>count)break;
    scenes.at(-1).lines.push(text);scenes.at(-1).display.push(info.display(text));
    assert.ok(sentences<=count*5+1,'Scene did not finish');
  }
  const spoken=new Set(),used=new Set(),last=new Map();metrics.runs++;
  const kept=scenes.slice(0,count);
  for(let i=0;i<kept.length;i++){
    const s=kept[i],exit=scenes[i+1].topic;
    assert.ok([4,5].includes(s.lines.length),'Incomplete scene');metrics.scenes++;
    topics.set(s.topic,(topics.get(s.topic)||0)+1);
    if(typeof s.pair[0]==='string'){
      metrics.memoryScenes++;
      const before=kept.slice(Math.max(0,i-5),i-1).find(x=>x.topic===s.pair[0]||x.subject===s.pair[0]);
      assert.ok(before,'Memory refers outside 2–5-scene window');
      if(memories.length<5)memories.push({seed,number,scene:i+1,cue:s.pair[0],antecedent:before.display,current:s.display});
    }
    if(used.has(s.pair))metrics.previouslyUsedPairs++;used.add(s.pair);
    if(last.has(s.topic)){metrics.revisitedScenes++;if(last.get(s.topic).pair===s.pair)metrics.samePairAsPreviousVisit++;if(last.get(s.topic).exit===exit)metrics.sameExitAsPreviousVisit++}
    last.set(s.topic,{pair:s.pair,exit});
    for(let j=0;j<s.lines.length;j++){
      const text=s.lines[j],n=[...text.replace(/[^ぁ-ゖー]/gu,'')].length;
      lengths.push(n);metrics.kanaCharacters+=n;metrics.sentences++;
      if(s.display[j].includes('「'))metrics.quotedSentences++;
      if(spoken.has(text)){metrics.duplicateSentences++;if(duplicates.length<10)duplicates.push({seed,number,scene:i+1,text:s.display[j]})}spoken.add(text);
      hash.update(JSON.stringify([seed,number,i,j,text,s.display[j]])+'\n');
    }
  }
  if(examples.length<3)examples.push({seed,number,scenes:kept.slice(0,4).map(s=>({topic:s.topic,lines:s.display}))});
}
lengths.sort((a,b)=>a-b);
const round=n=>+n.toFixed(4),pct=(n,d)=>d?round(100*n/d):null;
const report={version:1,revision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),node:process.version,cpu:require('node:os').cpus()[0]?.model,
  seconds:round((performance.now()-start)/1000),settings:{mode:'F',startSet,starts:starts.length,numbers,scenesPerRun:count,selectionAcrossReplays:false,audio:false},
  candidateBatches:files.map((f,i)=>({file:path.basename(f),sha256:createHash('sha256').update(fs.readFileSync(f)).digest('hex'),scenes:batches[i].scenes.length})),
  generatorSha256:createHash('sha256').update(source).digest('hex'),outputSha256:hash.digest('hex'),metrics:{...metrics,meanKanaLength:round(metrics.kanaCharacters/metrics.sentences),medianKanaLength:lengths[Math.floor(lengths.length/2)],quotedSentencePct:pct(metrics.quotedSentences,metrics.sentences),duplicateSentencePct:pct(metrics.duplicateSentences,metrics.sentences),repeatedPairPct:pct(metrics.previouslyUsedPairs,metrics.scenes)},
  topicCounts:Object.fromEntries([...topics].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'ja'))),unvisited:[...require('../rank/paths.js').links.keys()].filter(id=>!topics.has(id)),examples,memories,duplicates};
console.log(JSON.stringify(report,null,2));
