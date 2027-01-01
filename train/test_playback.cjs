// Run the page's player with a deterministic audio clock and delayed worker.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'..','v14.html'),'utf8');
const ui=Object.fromEntries([...html.matchAll(/ id="(\w+)"/g)].map(([,id])=>[id,{clientWidth:300}]));
let worker,audio,src,tick,copied;
const popups=[];
Object.assign(ui.history,{selectionStart:0,selectionEnd:0});
ui.excerpt.focus=ui.clip.focus=()=>{};
const context={
  URLSearchParams,open:(...args)=>popups.push(args),
  document:{getElementById:id=>ui[id]},location:{protocol:'https:'},
  navigator:{clipboard:{writeText:text=>{copied=text}}},
  addEventListener(){},getComputedStyle:()=>({fontSize:'20px'}),
  setInterval:f=>{tick=f},clearInterval:()=>{tick=null},
  clearTimeout(){},cancelAnimationFrame(){},requestAnimationFrame(){},
  fetch:async()=>({ok:true,arrayBuffer:()=>new ArrayBuffer(0)}),
  readModel:()=>({ids:new Set('ねこ')}),
  AudioContext:class{
    constructor(){audio=this;this.currentTime=0}
    async resume(){this.running=true}
    async suspend(){this.running=false}
    createBuffer(channels,n,rate){return {duration:n/rate,copyToChannel(){}}}
    createBufferSource(){return src={connect(){},start(){},stop(){},disconnect(){}}}
  },
  Worker:class{
    constructor(){worker=this}
    postMessage(){}
    terminate(){this.terminated=true}
    deliver(text,seed=false){
      this.onmessage({data:{text,seed,rate:24000,wave:{length:24000},marks:[],generationMs:5,synthesisMs:11}});
    }
  }
};
context.window=context;
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','sharing.js'),'utf8'),context);
vm.runInNewContext(html.match(/<script>([\s\S]+?)<\/script>/)[1],context);

async function test(){
  // Storage is unavailable during the initial load. With storage enabled,
  // even a repeated random draw must choose a different suggestion.
  const openings=vm.runInContext('openings',context);
  assert.ok(openings.includes(ui.seed.value));
  assert.equal(new Set(openings).size,openings.length);
  let saved;
  context.sessionStorage={getItem:()=>saved,setItem:(key,value)=>{saved=value}};
  context.Math=Object.assign(Object.create(Math),{random:()=>0});
  const firstSuggestion=context.randomOpening();
  assert.notEqual(context.randomOpening(),firstSuggestion);
  ui.seed.value='ねこ';
  await ui.play.onclick();
  worker.deliver('ねこ',true);
  const first=src;
  await ui.play.onclick();
  worker.deliver('がいた。');
  assert.equal(audio.running,false);
  assert.equal(ui.history.value,'ねこ');
  await ui.play.onclick();
  assert.equal(audio.running,true);
  assert.equal(ui.seed.value,'ねこ');
  assert.equal(src,first);
  audio.currentTime=1;
  src.onended();
  assert.equal(ui.history.value,'ねこがいた。');
  assert.match(ui.stats.textContent,/生成 5ミリ秒　音声合成 11ミリ秒/);
  audio.currentTime=2;
  src.onended();
  // Pause in a gap. The next part may arrive while the clock is frozen.
  audio.currentTime=3;
  await ui.play.onclick();
  worker.deliver('あるいた。');
  assert.equal(ui.history.value,'ねこがいた。');
  await ui.play.onclick();
  assert.equal(ui.history.value,'ねこがいた。\nあるいた。');
  assert.match(ui.stats.textContent,/再生 2\.0秒　続きの待ち時間 1\.00秒/);
  ui.historyPanel.open=true;
  ui.historyPanel.ontoggle();
  ui.clip.onclick();
  assert.equal(ui.excerpt.value,'あるいた。');
  assert.equal(ui.shareBox.hidden,false);
  ui.history.selectionStart=3;
  ui.history.selectionEnd=9;
  const snapshot=ui.history.value;
  audio.currentTime=4;
  src.onended();
  audio.currentTime=301;
  tick();
  assert.match(ui.stats.textContent,/最初の5分間の待ち時間 297\.00秒/);
  for(let i=0;i<11;i++){
    worker.deliver(i+'。');
    audio.currentTime++;
    src.onended();
  }
  tick();
  assert.match(ui.stats.textContent,/最初の5分間の待ち時間 297\.00秒/);
  assert.equal(ui.history.value,snapshot);
  assert.equal(ui.refreshHistory.hidden,false);
  ui.clip.onclick();
  assert.equal(ui.excerpt.value,'いた。\nある');
  ui.excerpt.value='  ';
  ui.excerpt.oninput();
  assert.ok(ui.tweet.disabled);
  ui.tweet.onclick();
  ui.excerpt.value='あ'.repeat(141);
  ui.excerpt.oninput();
  assert.match(ui.length.textContent,/282 \/ 280/);
  assert.equal(ui.excerpt.value.length,141);
  const draft='いた。\nある & #好き + 100% ?url=abc';
  ui.excerpt.value=draft;
  ui.excerpt.oninput();
  ui.refreshHistory.onclick();
  assert.equal(ui.excerpt.value,draft);
  assert.equal(ui.tweet.disabled,false);
  await ui.copyExcerpt.onclick();
  assert.equal(copied,draft);
  assert.equal(popups.length,0);
  ui.tweet.onclick();
  assert.equal(popups.length,1);
  const [address,target,features]=popups[0],url=new URL(address);
  assert.equal(url.origin+url.pathname,'https://x.com/intent/tweet');
  assert.deepEqual([...url.searchParams],[['text',draft]]);
  assert.equal(target,'_blank');
  assert.equal(features,'noopener,noreferrer');
  ui.dismiss.onclick();
  assert.ok(ui.shareBox.hidden);
  assert.equal(ui.excerpt.value,'');
  assert.equal(ui.history.value,Array.from({length:10},(_,i)=>(i+1)+'。').join('\n'));
  await ui.copy.onclick();
  assert.equal(copied,ui.history.value);
  await ui.play.onclick();
  ui.stop.onclick();
  const old=worker;
  assert.ok(old.terminated);
  assert.equal(tick,null);
  assert.equal(ui.history.value,copied);
  ui.clip.onclick();
  await ui.play.onclick();
  assert.ok(ui.shareBox.hidden);
  assert.equal(ui.excerpt.value,'');
  old.deliver('まえのつづき。');
  assert.equal(ui.history.value,'');
  worker.deliver('ねこ',true);
  assert.equal(ui.history.value,'ねこ');
  assert.ok(audio.running);
  ui.stop.onclick();
  console.log('Playback, pause, history, X draft and timing checks passed.');
}
setImmediate(()=>test().catch(error=>{console.error(error);process.exitCode=1}));
