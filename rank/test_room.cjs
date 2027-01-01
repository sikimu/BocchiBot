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
async function test(){
  const {lipKeys,lipPose}=require('./lips.js');
  for(let i=0;i<3;i++){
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
  // Public openings must all be understood by the default F generator.
  const dict=packedDictionary(requireDictionary());
  for(const seed of openings){
    const draw=LongForm.flexible(dict,seed,Narration.random(2027));
    const text=seed+draw();
    assert.ok(text.endsWith('。')&&draw.describe(text).display?.(text),seed);
  }
  console.log(openings.length+' openings, subtitles, speech, lip sync and offline files passed.');
}
function requireDictionary(){
  require('../bunsetsu-data.js');
  return self.kanaPhrases;
}
test().catch(error=>{console.error(error);process.exitCode=1});
