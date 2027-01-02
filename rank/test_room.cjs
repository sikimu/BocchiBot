// Exercise the actual worker from the public reading room without a network.
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const assert=require('node:assert/strict');
process.chdir(path.join(__dirname,'..'));
const read=file=>fs.readFileSync(file,'utf8');
const room=read('index.html');
const manifest=JSON.parse(read('manifest.webmanifest'));
assert.equal(manifest.name,'木もれびの朗読室');
assert.match(room,/id="reader" src="\.\/rank\/reader.png"/);
assert.match(room,/new Worker\('\.\/rank-worker.js'\)/);
const files=vm.runInNewContext(read('sw.js')+'\nfiles',{self:{registration:{scope:'/'},addEventListener(){}}});
for(const src of files)assert.ok(fs.existsSync(src.split('?')[0]),src);
for(const [,src] of room.matchAll(/src="(\.\/[^"]+)"/g))assert.ok(files.includes(src),src);
const openings=vm.runInNewContext(room.match(/const openings=(\[[\s\S]*?\]);/)[1]);
assert.equal(openings.length,new Set(openings).size);

global.self=global;
global.location=new URL('http://localhost/BocchiBot/rank-worker.js');
global.importScripts=(...paths)=>{
  for(const file of paths){
    assert.ok(files.includes(file),file);
    vm.runInThisContext(read(file.split('?')[0]),{filename:file});
  }
};
global.fetch=async file=>{
  assert.ok(files.includes(file),file);
  return new Response(fs.readFileSync(file.split('?')[0]));
};
let packet;
global.postMessage=data=>{packet=data};
importScripts('./rank-worker.js');
function testPronunciation(){
  // The kana and written versions must reach the same voice reader without
  // changing the positions used by the subtitle and mouth animation.
  for(const [text,guide,phrase,spelling] of [
    ['あさのしずかなじかんによみかけのほんをひらくと。','朝のしずかな時間によみかけのほんをひらくと。','よみかけのほん','読みかけの本'],
    ['いつものみせのまえにやきたてのぱんがならんでいた。','いつもの店の前にやきたてのぱんが並んでいた。','やきたてのぱん','焼きたてのパン']
  ]){
    const kana=voicePart(text,null,()=>guide);
    const written=voicePart(text,null,()=>guide.replace(phrase,spelling));
    assert.equal(kana.text,text);
    assert.equal(kana.marks.length,text.length-1);
    assert.deepEqual(kana.marks,written.marks);
    assert.ok(kana.wave.length===written.wave.length&&kana.wave.every((x,i)=>x===written.wave[i]),spelling);
  }
}
function testTopics(dict){
  assert.equal(openings.length,466);
  for(const seed of RoomPaths.bySeed.keys())assert.ok(openings.includes(seed),seed);
  const completed=[],sentences=20;
  let quotes=0,questions=0;
  for(const seed of openings){
    const draw=LongForm.flexible(dict,seed,Narration.random(2027));
    const seen=new Set();
    let previous,length=0;
    for(let i=0;i<sentences;i++){
      const text=(i===0?seed:'')+draw();
      const label=seed+' / sentence '+(i+1);
      assert.match(text,/^[ぁ-ゖー、]+。$/u,label);
      assert.ok(!seen.has(text),label+' repeated: '+text);
      seen.add(text);
      const {topic,parts,display,kanaDisplay,guide,cue}=draw.describe(text);
      assert.ok(typeof topic==='string'&&topic.trim(),label+' missing topic');
      assert.ok(Array.isArray(parts)&&parts.every(p=>typeof p==='string'&&p.length),label+' invalid parts');
      assert.equal(parts.join(''),text,label+' incorrect word boundaries');
      assert.equal(typeof display,'function',label+' missing subtitles');
      assert.match(display(text),/^[^。]+。$/u,label+' invalid subtitles');
      assert.doesNotMatch(display(text),/[()\[\]|]|ふ時が|言われて見|考えて見/u,label);
      assert.doesNotMatch(guide(text),/[()\[\]|]/u,label);
      if(display(text).includes('「')){
        quotes++;
        if(cue.question)questions++;
        assert.match(kanaDisplay(text),/「[^」]+」/u);
        assert.equal(kanaDisplay(text).replace(/[「」？]/g,''),text,label);
        assert.equal(display(text).split('、').length,text.split('、').length,label);
        assert.doesNotMatch(guide(text),/[「」？]/);
        assert.ok(cue.from>=0&&cue.to>cue.from&&cue.to<=text.length);
      }
      // The final run may continue beyond our sample. Only a change within
      // this story confirms that the previous scene has ended.
      if(length&&topic!==previous){
        completed.push(length);
        length=0;
      }
      previous=topic;
      length++;
    }
    assert.ok(length<=5,seed+' stayed on one topic too long');
  }
  const mean=completed.reduce((sum,n)=>sum+n,0)/completed.length;
  console.log(completed.length+' complete scenes, mean '+mean.toFixed(2)+' sentences.');
  assert.deepEqual([...new Set(completed)].sort(),[4,5],'Expected four- and five-sentence scenes');
  assert.ok(quotes>questions&&questions>0,'Expected both statements and questions');
}
function testLottery(dict){
  const seed='みちを',seen=new Set();
  let recentTopics=[],recentShops=[];
  for(let number=1;number<=24;number++){
    const chosen=LongForm.chooseNumber(dict,seed,number,{recentTopics,recentShops});
    assert.equal(LongForm.chooseNumber(dict,seed,chosen,{}),chosen);
    const first=LongForm.preview(dict,seed,chosen);
    const replay=LongForm.flexible(dict,seed,Narration.random(chosen));
    const subjects=[];
    for(let i=0;i<11&&subjects.length<3;i++){
      const text=(i?'':seed)+replay();
      const {subject}=replay.describe(text);
      if(subject)subjects.push(subject);
    }
    assert.deepEqual(subjects,first.subjects);
    const shop=subjects[0];
    assert.ok(!recentShops.includes(shop),shop);
    seen.add(shop);
    recentShops=[...recentShops,shop].slice(-2);
    recentTopics=subjects;
  }
  assert.equal(seen.size,5);
}
async function testOfflineCache(){
  const scope='http://localhost/BocchiBot/',prefix='BocchiBot-'+scope+'-';
  const stores=new Map([[prefix+'room-5',new Map()],[prefix+'room-6',new Map()],[prefix+'room-7',new Map()],[prefix+'room-8',new Map()],[prefix+'room-9',new Map()],[prefix+'room-10',new Map()],['another-app-cache',new Map()]]),handlers={};
  let claimed=false;
  const caches={
    async open(key){
      if(!stores.has(key))stores.set(key,new Map());
      const items=stores.get(key);
      return {
        async addAll(requests){for(const req of requests){assert.equal(req.cache,'reload');const rel=new URL(req.url).pathname.slice('/BocchiBot/'.length);const file=rel||'index.html';assert.ok(fs.existsSync(file),file);items.set(req.url,file)}},
        async match(req){const file=items.get(req.url);return file?new Response(fs.readFileSync(file)):undefined}
      };
    },
    async keys(){return [...stores.keys()]},
    async delete(key){return stores.delete(key)}
  };
  vm.runInNewContext(read('sw.js'),{self:{registration:{scope},clients:{async claim(){claimed=true}},addEventListener(name,fn){handlers[name]=fn}},caches,URL,Request:class extends Request{constructor(url,options){super(new URL(url,scope),options)}},fetch(){throw Error('network unavailable')}});
  let pending;
  handlers.install({waitUntil(p){pending=p}});await pending;
  handlers.activate({waitUntil(p){pending=p}});await pending;
  assert.ok(claimed&&!stores.has(prefix+'room-5')&&!stores.has(prefix+'room-6')&&!stores.has(prefix+'room-7')&&!stores.has(prefix+'room-8')&&!stores.has(prefix+'room-9')&&!stores.has(prefix+'room-10')&&stores.has('another-app-cache'));
  for(const file of ['index.html','rank-worker.js','rank/production.js','v14.html']){
    handlers.fetch({request:new Request(scope+file),respondWith(p){pending=p}});
    assert.equal(await (await pending).text(),read(file),file+' offline cache');
  }
  console.log('Service-worker install, scoped cache upgrade and offline room/worker/production/legacy responses passed (simulated cache API).');
}
async function test(){
  await testOfflineCache();
  const {lipKeys,lipPose}=require('./lips.js');
  for(let i=0;i<5;i++){
    packet=null;
    await self.onmessage({data:i?null:{mode:'flex',delivery:'calm',tone:'warm',seed:'そらを',number:2027}});
    assert.ok(packet&&!packet.error,packet?.error);
    assert.ok(packet.display&&packet.marks.length&&packet.phones.length);
    if(!i)assert.match(packet.display,/^空をぼんやりと眺めているうちに/);
    const keys=lipKeys(packet);
    assert.ok(keys.some(([t])=>lipPose(keys,packet,t)[0]>.1));
    assert.equal(lipPose(keys,packet,packet.wave.length/packet.rate)[0],0);
    console.log(packet.display);
  }
  testPronunciation();
  // Public openings must all be understood by the default F generator.
  const dict=packedDictionary(requireDictionary());
  testTopics(dict);
  testLottery(dict);
  // These walks used to stop for lunch on the way home from evening shopping.
  for(const [id,number] of [['桜並木',1060],['犬の散歩',554],['犬の散歩',861],['鍵束',756]]){
    const draw=LongForm.flexible(dict,RoomPaths.byId.get(id).seed,Narration.random(number)),walk=[];
    for(let i=0;i<7;i++)walk.push(draw());
    assert.ok(!walk.some(s=>s.includes('ゆうがたのかいもの')&&s.includes('おひるにしよう')),id+' '+number);
  }
  // Check the actual calm reader, not just the written template.
  for(const [number,pattern] of [[24,/時計屋.*「もう鳴り.*「ほら、もうひとり」/],[2,/金魚.*「この子の名前は？」.*「まだ」/]]){
    const shop=LongForm.flexible(dict,'みちを',Narration.random(number));
    const sample=[];
    for(let i=0;i<5;i++){
      const text=(i?'':'みちを')+shop();
      const detail=shop.describe(text);
      sample.push(detail.display(text));
      if(!detail.cue)continue;
      const timing=dialogueTiming(registerTiming(calmTiming,.89),detail.cue);
      const part=storyCadence(voiceWithPhones(text,timing,detail.guide),.89,true,detail.cue);
      assert.equal(part.text,text);
      assert.ok(part.wave.every(Number.isFinite));
      if(detail.cue.question)assert.match(detail.guide(text),/名前は、と/);
      for(const times of [part.marks,part.phones]){
        assert.ok(times.every(([,t],i)=>t>=0&&t<=part.wave.length/part.rate&&(!i||t>=times[i-1][1])));
      }
    }
    assert.match(sample.join(''),pattern);
  }
  // Synthesize each newly published opening through the same local voice and cadence.
  let productionUtterances=0;
  for(const row of require('./production.js').scenes){
    const story=LongForm.flexible(dict,row.seed,Narration.random(2027));
    for(let i=0;i<5;i++){
      const text=(i?'':row.seed)+story(),detail=story.describe(text);
      const timing=detail.cue?dialogueTiming(registerTiming(calmTiming,.89),detail.cue):registerTiming(calmTiming,.89);
      const part=storyCadence(voiceWithPhones(text,timing,detail.guide),.89,true,detail.cue);
      assert.equal(part.text,text);
      assert.ok(part.wave.length&&part.wave.every(Number.isFinite),row.id);
      for(const times of [part.marks,part.phones])assert.ok(times.every(([,t],j)=>t>=0&&t<=part.wave.length/part.rate&&(!j||t>=times[j-1][1])),row.id);
      assert.equal(lipPose(lipKeys(part),part,part.wave.length/part.rate)[0],0,row.id);
      productionUtterances++;
    }
  }
  console.log(productionUtterances+' new-opening utterances synthesized locally; timings and final mouth closure passed.');
  console.log(openings.length+' openings, subtitles, speech, lip sync and offline files passed.');
}
function requireDictionary(){
  require('../bunsetsu-data.js');
  return self.kanaPhrases;
}
test().catch(error=>{console.error(error);process.exitCode=1});
