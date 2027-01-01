// node train/study_replay.cjs [same]   Compare successive plays of F.
'use strict';
const vm=require('node:vm'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const snapshot=file=>execFileSync('git',['show','e25cbd3:'+file],{cwd:__dirname+'/..',encoding:'utf8'});
global.self=global;
require('../bunsetsu-data.js');
const dict=require('../rank/packed.js')(self.kanaPhrases);
const load=new Function('module','require',snapshot('rank/long.js')+'\nreturn module.exports;');
const {preview,chooseNumber}=load({},require('node:module').createRequire(require.resolve('../rank/long.js')));
const html=snapshot('index.html');
const starts=vm.runInNewContext(html.match(/const openings=(\[[\s\S]*?\]);/)[1]);
let state=20270101;
function draw(){
  state^=state<<13;state^=state>>>17;state^=state<<5;
  return state>>>0;
}
const same=process.argv[2]==='same',pairs=[];
for(const a of starts){
  if(same){
    for(let i=0;i<3;i++)pairs.push([a,a,draw(),draw()]);
  }else for(const b of starts)if(a!==b)pairs.push([a,b,draw(),draw()]);
}
// The same prompts and raw numbers are fed to all four variants.
const caps=[1,4,8,16],stats=caps.map(limit=>({limit,clean:0,hits:0,ms:[]}));
for(const [a,b,previous,number] of pairs){
  const {subjects:recentTopics,shops:recentShops}=preview(dict,a,previous);
  assert.equal(recentTopics.length,3);
  let last=Infinity;
  for(const row of stats){
    const start=performance.now();
    const n=chooseNumber(dict,b,number,{recentTopics,recentShops},row.limit);
    row.ms.push(performance.now()-start);
    const {subjects}=preview(dict,b,n);
    assert.equal(subjects.length,3);
    const hits=subjects.filter(id=>recentTopics.includes(id)).length;
    assert.ok(hits<=last);
    last=hits;
    row.hits+=hits;
    if(!hits)row.clean++;
  }
}
console.log({same,pairs:pairs.length});
for(const {limit,clean,hits,ms} of stats){
  const n=ms.length;
  ms.sort((a,b)=>a-b);
  console.log({limit,clean,hits,avgMs:+(ms.reduce((s,x)=>s+x,0)/n).toFixed(2),p95Ms:+ms[Math.ceil(n*.95)-1].toFixed(2)});
}
