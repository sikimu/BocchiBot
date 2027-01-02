// Diagnose only the submitted JSON. The trusted generator exposes the chosen pair.
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const {base}=require('./runtime.cjs').load();
const focus=new Set(require('./targets.json').targets.split(' '));
const source=fs.readFileSync('rank/long.js','utf8')
.replace('lastUsed.set(pair,position);','first.discovery=pair;lastUsed.set(pair,position);')
.replace('return {topic:last.id,','return {discovery:last.discovery,topic:last.id,')
.replace('return {generator,','return {scenes,developments,memories,brief,kana,shops,generator,');
const long=new Function('module','require',source+'\nreturn module.exports;')({},require('module').createRequire(path.resolve('rank/long.js')));
const {random}=require('../../../rank/plan.js');
global.self=global;require('../../../bunsetsu-data.js');
const dict=require('../../../rank/packed.js')(self.kanaPhrases);
const starts=Object.fromEntries('空 雨 鳥 風 花 道 坂 猫 川 夜 本 駅 海 手紙 雪 二人'.split(' ').map((n,i)=>[n,'そらを あめが きのえだの かぜが さくらが みちを さかを ねこが かわの しずかなよるに ほんを えきの うみの てがみを ゆきが ふたりのわかいしんし'.split(' ')[i]]));
const optionsFor=b=>b==='道'?Object.keys(long.shops).flatMap(k=>long.developments[k]):base.byId.get(b)?.developments||long.developments[b];
const edges=[];
for(const [a,out]of base.links)for(const b in out)if(focus.has(a)||focus.has(b))edges.push([a,b]);
const samples=[],byKey=new Map(),summary=[];
for(const a of new Set(edges.map(e=>e[0]))){
 const seed=base.byId.get(a)?.seed||starts[a],targets=edges.filter(e=>e[0]===a).map(e=>e[1]);
 const tests=new Map(targets.map(b=>[b,new Set()]));
 for(let number=1;number<=(a==='玄関'?5000:900);number++){
  const next=long.flexible(dict,seed,random(number)),lines=[],spoken=[];
  let b,pi;
  for(let i=0;i<10;i++){
   const text=(i?'':seed)+next(),info=next.describe(text);
   if(info.topic!==a&&!b){
    b=info.topic;if(!tests.has(b))break;
    const options=optionsFor(b);
    pi=options.indexOf(info.discovery)+1;
    if(!pi||tests.get(b).has(pi))break;
    tests.get(b).add(pi);
   }
   if(b&&info.topic!==b)break;
   lines.push(info.display(text));spoken.push(text);
  }
  if(pi&&lines.length>=8)samples.push({a,b,seed,number,pi,lines,spoken});
  if([...tests].every(([b,m])=>m.size===(optionsFor(b)).length))break;
 }
 for(const [b,h]of tests)summary.push({a,b,seen:[...h],expected:(optionsFor(b)).length});
}
const write=(name,v)=>fs.writeFileSync(path.join(__dirname,'reports',name+'.json'),JSON.stringify(v,null,1)+'\n');
write('boundary-seeds',summary);write('boundaries',samples);
console.log(edges.length,samples.length,summary.filter(e=>e.expected!==e.seen.length));
