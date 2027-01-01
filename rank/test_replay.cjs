// Exercise index.html's actual playback controls without a browser, network or TTS.
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const html=read('index.html');
function room(storage=new Map()){
  let audio,src,worker,frame,number=1000;
  function node(){
    const classes=new Set();
    return {dataset:{},children:[],addEventListener(){},setAttribute(){},focus(){},
      classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c),
        toggle:(c,on)=>on?classes.add(c):classes.delete(c)},
      get valueAsNumber(){return Number(this.value)},checkValidity(){return true},
      add(option){this.value??=option.value},replaceChildren(...children){this.children=children},
      querySelector(selector){return selector==='.speaking'?this.children.find(c=>c.classList.contains('speaking')):node()},
      append(){},prepend(){},
      getBoundingClientRect:()=>({top:0,bottom:20})};
  }
  const ui=Object.fromEntries([...html.matchAll(/ id="(\w+)"/g)].map(([,id])=>[id,node()]));
  ui.shuffle.checked=true;
  ui.number.value='2027';
  const context={
    document:{getElementById:id=>ui[id],createElement:node,
      querySelectorAll(selector){assert.equal(selector,'[data-kana]');return [ui.welcome,...ui.now.children]}},
    location:{protocol:'https:'},navigator:{},
    Option:class{constructor(_,value){this.value=value}},addEventListener(){},
    localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)},
    crypto:{getRandomValues:a=>a.fill(number++)},
    createPageTurn:()=>({play(){},stop(){}}),createLipSync:()=>({play(){},stop(){},pause(){}}),
    requestAnimationFrame(fn){frame=fn;return fn},
    cancelAnimationFrame(fn){if(frame===fn)frame=null},
    AudioContext:class{
      constructor(){audio=this;this.currentTime=0}
      async resume(){this.running=true}
      async suspend(){this.running=false}
      createBuffer(_,n,r){return {duration:n/r,copyToChannel(){}}}
      createBufferSource(){return src={connect(){},start(time){this.startTime=time},stop(){}}}
    },
    Worker:class{
      constructor(){worker=this;this.sent=[]}
      postMessage(data){this.sent.push(structuredClone(data))}
      terminate(){this.terminated=true}
      deliver(text,extra={}){
        const marks=Array.from(text,(_,i)=>[i,i/text.length]);
        this.onmessage({data:{text,marks,rate:24000,wave:{length:24000},...extra}});
      }
    }
  };
  const tab=new Map();
  context.sessionStorage={getItem:k=>tab.get(k)??null,setItem:(k,v)=>tab.set(k,String(v))};
  context.window=context;
  vm.runInNewContext(read('sharing.js'),context);
  vm.runInNewContext(html.match(/<script>([\s\S]+?)<\/script>/)[1],context);
  return {ui,storage,get worker(){return worker},
    async start(){const old=worker;await ui.play.onclick();assert.notEqual(worker,old,ui.phase.textContent);return worker.sent[0]},
    advance(elapsed){assert.ok(audio.running);audio.currentTime=src.startTime+elapsed;frame?.()},
    finish(){assert.ok(audio.running);audio.currentTime=src.startTime+src.buffer.duration;src.onended()},
    stop(){ui.stop.onclick();assert.ok(worker.terminated)}
  };
}
module.exports=room;
async function testOpening(){
  const r=room();
  const first=await r.start();
  r.worker.deliver('あめがふった。',{number:7});
  r.stop();
  const second=await r.start();
  assert.notEqual(first.seed,second.seed);
  r.worker.deliver('そらはあおい。',{number:8});
  r.stop();
  r.ui.shuffle.checked=false;
  const fixed=await r.start();
  assert.equal(fixed.number,8);
  assert.equal(fixed.seed,second.seed);
  r.stop();
  r.ui.shuffle.checked=true;
  r.ui.seed.oninput();
  assert.equal((await r.start()).seed,second.seed);
  r.stop();
}
async function testDialogue(){
  const r=room(),{ui}=r;
  const text='なんてよべばいいのと、こねこにそっときいてみた。';
  const written=['「なんてよべばいいの？」と、','子猫にそっと聞いてみた。'];
  const kana=['「なんてよべばいいの？」と、','こねこにそっときいてみた。'];
  const subtitles=()=>ui.now.children.map(span=>span.textContent);
  const active=()=>ui.now.children.findIndex(span=>span.classList.contains('speaking'));
  const toggle=checked=>{ui.kanaOnly.checked=checked;ui.kanaOnly.onchange()};
  const topics=()=>JSON.parse(r.storage.get('komorebi.topics'));
  await r.start();
  r.worker.deliver(text,{kanaDisplay:kana.join(''),display:written.join(''),subject:'猫',number:718});
  assert.deepEqual(subtitles(),written);
  assert.equal(ui.history.value,written.join(''));
  assert.equal(active(),0);
  // The prefetched part is not visible or heard until this audio ends.
  const next='とりのこえがして、そらをみあげた。';
  const display='鳥の声がして、空を見上げた。';
  r.worker.deliver(next,{display,subject:'鳥'});
  assert.deepEqual(topics(),['猫']);
  toggle(true);
  assert.deepEqual(subtitles(),kana);
  assert.equal(ui.history.value,kana.join(''));
  ui.clip.onclick();
  assert.equal(ui.excerpt.value,kana.join(''));
  // Speech marks use raw kana offsets, not the three extra display marks.
  const boundary=(text.indexOf('、')+1)/text.length;
  r.advance(boundary-.001);
  assert.equal(active(),0);
  r.advance(boundary);
  assert.equal(active(),1);
  toggle(false);
  assert.equal(active(),1);
  assert.deepEqual(subtitles(),written);
  assert.equal(ui.history.value,written.join(''));
  assert.equal(ui.number.valueAsNumber,718);
  r.finish();
  assert.deepEqual(topics(),['猫','鳥']);
  assert.equal(ui.history.value,written.join('')+'\n'+display);
  toggle(true);
  assert.equal(subtitles().join(''),next);
  assert.equal(ui.history.value,kana.join('')+'\n'+next);
  assert.equal(ui.excerpt.value,kana.join(''));
  assert.equal(ui.number.valueAsNumber,718);
  r.stop();
  assert.deepEqual((await r.start()).recentTopics,['猫','鳥']);
  r.stop();
}
async function test(){
  const r=room(),{ui}=r;
  const shops=()=>JSON.parse(r.storage.get('komorebi.shops')||'[]');
  const initial=await r.start();
  assert.deepEqual(initial.recentShops??[],[]);
  r.worker.deliver('みちをあるいた。',{number:415});
  assert.equal(r.worker.sent.at(-1),null);
  r.worker.deliver('やきたてのぱんをかった。',{shop:'パン',subject:'パン'});
  assert.equal(ui.history.value,'みちをあるいた。');
  const old=r.worker;
  r.stop();
  assert.deepEqual(shops(),[],'Discarded prefetch was recorded');
  assert.ok(!r.storage.has('komorebi.topics'));
  assert.equal(ui.number.valueAsNumber,415,'Adopted draw number not shown');
  assert.deepEqual((await r.start()).recentShops??[],[]);
  old.deliver('ぱんをかった。',{shop:'パン',subject:'パン'});
  assert.equal(ui.history.value,'');
  assert.deepEqual(shops(),[]);
  r.worker.deliver('とけいがなった。',{shop:'時計',subject:'時計',number:720});
  assert.deepEqual(shops(),['時計']);
  r.worker.deliver('きんぎょがいた。',{shop:'金魚',subject:'金魚'});
  await ui.pause.onclick();
  await ui.pause.onclick();
  assert.deepEqual(shops(),['時計']);
  r.finish();
  assert.deepEqual(shops(),['時計','金魚']);
  r.stop();
  assert.deepEqual((await r.start()).recentShops,['時計','金魚']);
  r.worker.deliver('かざぐるまがまわった。',{shop:'風車',subject:'風車'});
  assert.deepEqual(shops(),['金魚','風車']);
  r.stop();
  ui.number.value='2027';
  ui.number.oninput();
  const fixed=await r.start();
  assert.equal(fixed.number,2027);
  assert.equal(fixed.recentShops,undefined);
  assert.equal(fixed.recentTopics,undefined);
  r.stop();
  ui.next.onclick();
  const next=await r.start();
  assert.equal(next.number,2028);
  assert.equal(next.recentShops,undefined);
  r.stop();
  ui.mode.value='long';
  ui.mode.onchange();
  ui.shuffle.checked=true;
  assert.equal((await r.start()).recentShops,undefined);
  r.stop();
  const restored=room(r.storage);
  const request=await restored.start();
  assert.deepEqual(request.recentShops,['金魚','風車']);
  assert.deepEqual(request.recentTopics,['時計','金魚','風車']);
  restored.stop();
  await testOpening();
  await testDialogue();
  console.log('Room draw, playback, discarded prefetch, storage and replay checked.');
}
if(require.main===module)test().catch(e=>{console.error(e);process.exitCode=1});
