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
  assert.ok(openings.length>=32,'Expected at least 32 public openings');
  const completed=[],sentences=20;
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
      const {topic,parts,display}=draw.describe(text);
      assert.ok(typeof topic==='string'&&topic.trim(),label+' missing topic');
      assert.ok(Array.isArray(parts)&&parts.every(p=>typeof p==='string'&&p.length),label+' invalid parts');
      assert.equal(parts.join(''),text,label+' incorrect word boundaries');
      assert.equal(typeof display,'function',label+' missing subtitles');
      assert.match(display(text),/^[^。]+。$/u,label+' invalid subtitles');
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
}
async function test(){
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
  testTopics(packedDictionary(requireDictionary()));
  console.log(openings.length+' openings, subtitles, speech, lip sync and offline files passed.');
}
function requireDictionary(){
  require('../bunsetsu-data.js');
  return self.kanaPhrases;
}
test().catch(error=>{console.error(error);process.exitCode=1});
