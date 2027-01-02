'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
process.chdir(path.resolve(__dirname,'../../..'));
global.self=global;global.location=new URL('http://localhost/rank-worker.js');
global.importScripts=(...files)=>files.forEach(f=>vm.runInThisContext(fs.readFileSync(f.split('?')[0],'utf8'),{filename:f}));
global.fetch=async f=>new Response(fs.readFileSync(f.split('?')[0]));
let packet;global.postMessage=p=>{packet=p};importScripts('./rank-worker.js');
(async()=>{
 const chunks=[],sentences=[];let rate;
 await self.onmessage({data:{mode:'flex',delivery:'calm',tone:'warm',seed:'こうじげんばの',number:2027}});
 const batch=JSON.parse(fs.readFileSync(path.join(__dirname,'accepted-combined.json'),'utf8')); const transitions=[['雛人形','桜並木'],['縄跳び','紙飛行機'],['どんぐり','森']];
 for(let i=0;i<transitions.length;i++){
  const [from,to]=transitions[i],source=batch.scenes.find(r=>r.id===from).out[to],kana=source.replace(/([一-龯々ァ-ヺ][一-龯々ァ-ヺー]*)\(([ぁ-ゖー]+)\)/gu,'$2')+'。';
 packet=storyCadence(voiceWithPhones(kana,registerTiming(calmTiming,.89),()=>source.replace(/\([^()]*\)/g,'')+'。'),.89,true);packet.display=source.replace(/\([^()]*\)/g,'')+'。';
 for(const times of [packet.marks,packet.phones])assert.ok(times.every(([,t],j)=>t>=0&&t<=packet.wave.length/packet.rate&&(!j||t>=times[j-1][1])));
 const {lipKeys,lipPose}=require('../../../rank/lips.js'); assert.equal(lipPose(lipKeys(packet),packet,packet.wave.length/packet.rate)[0],0);
  assert.ok(packet&&!packet.error,packet?.error);assert.ok(packet.wave.every(Number.isFinite));rate??=packet.rate;assert.equal(packet.rate,rate);
  chunks.push(packet.wave);sentences.push({text:packet.display,reading:packet.text,seconds:packet.wave.length/rate,marks:packet.marks,phones:packet.phones});
 }
 const samples=chunks.reduce((n,x)=>n+x.length,0),wav=Buffer.alloc(44+samples*2);
 wav.write('RIFF',0);wav.writeUInt32LE(36+samples*2,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(samples*2,40);
 let offset=44,peak=0,power=0;for(const chunk of chunks)for(const x of chunk){peak=Math.max(peak,Math.abs(x));power+=x*x;wav.writeInt16LE(Math.round(Math.max(-1,Math.min(1,x))*32767),offset);offset+=2}
 const out=path.join(__dirname,'reports');fs.writeFileSync(path.join(out,'changed-exits.wav'),wav);
 const report={sourceRevision:'a25945c JSON, PR9 trusted runtime with 106 approved candidates',seed:'three changed exit sentences',number:2027,rate,samples,seconds:samples/rate,peak,rms:Math.sqrt(power/samples),sentences,listeningEvaluation:false};fs.writeFileSync(path.join(out,'sample-audio.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({rate,samples,seconds:report.seconds,peak,bytes:wav.length}));
})().catch(e=>{console.error(e);process.exitCode=1});
