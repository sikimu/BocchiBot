'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
process.chdir(path.resolve(__dirname,'../../../..'));
global.self=global;global.location=new URL('http://localhost/rank-worker.js');
global.importScripts=(...files)=>files.forEach(f=>vm.runInThisContext(fs.readFileSync(f.split('?')[0],'utf8'),{filename:f}));
global.fetch=async f=>new Response(fs.readFileSync(f.split('?')[0]));
let packet;global.postMessage=p=>{packet=p};importScripts('./rank-worker.js');
(async()=>{
 const chunks=[],sentences=[];let rate; await self.onmessage({data:{mode:'flex',delivery:'calm',tone:'warm',seed:'どんぐりの',number:2027}}); const entry=RoomPaths.links.get('風')['どんぐり']; assert.ok(entry.includes('通(とお)った')); const kana=entry.replace(/([一-龯々ァ-ヺ][一-龯々ァ-ヺー]*)\(([ぁ-ゖー]+)\)/gu,'$2')+'。';
 for(let i=0;i<1;i++){
  packet=voicePart(kana,null,()=>entry.replace(/\([^()]*\)/g,'')+'。'); packet.display=entry;
  assert.ok(packet&&!packet.error,packet?.error);assert.ok(packet.wave.every(Number.isFinite));rate??=packet.rate;assert.equal(packet.rate,rate);
  chunks.push(packet.wave);sentences.push({text:packet.display,reading:packet.text,seconds:packet.wave.length/rate,marks:packet.marks,phones:packet.phones});
 }
 const samples=chunks.reduce((n,x)=>n+x.length,0),wav=Buffer.alloc(44+samples*2);
 wav.write('RIFF',0);wav.writeUInt32LE(36+samples*2,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(samples*2,40);
 let offset=44,peak=0,power=0;for(const chunk of chunks)for(const x of chunk){peak=Math.max(peak,Math.abs(x));power+=x*x;wav.writeInt16LE(Math.round(Math.max(-1,Math.min(1,x))*32767),offset);offset+=2}
 const out=__dirname;fs.writeFileSync(path.join(out,'prior-nine-sample.wav'),wav);
 const report={sourceRevision:'reading-only correction to 7b041aa',seed:'風→どんぐり',number:2027,rate,samples,seconds:samples/rate,peak,rms:Math.sqrt(power/samples),sentences,listeningEvaluation:false};fs.writeFileSync(path.join(out,'sample-audio.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({rate,samples,seconds:report.seconds,peak,bytes:wav.length}));
})().catch(e=>{console.error(e);process.exitCode=1});
