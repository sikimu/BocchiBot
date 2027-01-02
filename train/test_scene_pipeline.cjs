'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process'),p=require('./scene_pipeline.cjs');
const base=require('../rank/paths.js');
const baseCount=base.links.size;
const row=structuredClone(base.byId.get('池'));delete row.developments;row.id='試験池';row.seed='しけんいけの';row.open='試験池(しけんいけ)のほとりにうきがあった';
const batch={version:1,scenes:[row],entries:[{from:'川',to:row.id,text:'川(かわ)の先(さき)に池(いけ)があった'}]};
assert.equal(p.validate([batch]).totalScenes,baseCount+1);assert.equal(base.links.size,baseCount);
// 90 small batches add 900 synthetic structural fixtures to the current graph (at least 1,000 total).
const alphabet=[...'あいうえおかきくけこ'];
const scale=Array.from({length:90},(_,b)=>({version:1,scenes:Array.from({length:10},(_,j)=>{
 const n=b*10+j,suffix=alphabet[Math.floor(n/100)]+alphabet[Math.floor(n/10)%10]+alphabet[n%10];
 return {...structuredClone(row),id:'試験'+suffix,seed:'しけん'+suffix,open:'しけん'+suffix+'のほとりにうきがあった'};
}),entries:[]}));
for(const b of scale)b.entries=b.scenes.map(r=>({from:'川',to:r.id,text:'川(かわ)の先(さき)に池(いけ)があった'}));
const large=p.validate(scale);assert.equal(large.totalScenes,baseCount+900);assert.equal(large.editorialApproval,false);assert.ok(large.warningsTruncated);assert.equal(base.links.size,baseCount);

function bad(edit,pattern){const b=structuredClone(batch);edit(b);assert.throws(()=>p.validate([b]),pattern)}
bad(b=>b.scenes[0].open='試験池のほとり',/reading/);
bad(b=>b.scenes[0].open='[しけんいけの|ほかの]ほとり',/seed/);
bad(b=>b.scenes[0].pairs.pop(),/3 pairs/);
bad(b=>b.scenes[0].pairs[1]=b.scenes[0].pairs[0],/repeated pair/);
bad(b=>b.scenes[0].out.川='あ'.repeat(107),/106/);
bad(b=>{b.scenes[0].out.不明=b.scenes[0].out.森;delete b.scenes[0].out.森},/destination/);
bad(b=>b.entries=[],/Missing/);
bad(b=>b.scenes.push(b.scenes[0]),/Duplicate/);
bad(b=>b.scenes[0].extra='[あ|あ]',/duplicate/);
bad(b=>b.scenes[0].extra='[あ|い]'.repeat(9),/256/);
bad(b=>b.scenes[0].surprise='no',/fields/);
bad(b=>b.scenes[0].seed='そらを',/Published/);
assert.throws(()=>p.readings('「こんにちは」','test'),/reading/);
assert.throws(()=>p.readings('あ[い|]','test'),/choices/);
assert.throws(()=>p.readings('あ[い|う','test'),/brackets/);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scene-pipeline-'));
try{
 const file=path.join(dir,'batch.json');fs.writeFileSync(file,JSON.stringify(batch));
 assert.deepEqual(p.loadBatch(file),batch);
 const result=spawnSync(process.execPath,[path.join(__dirname,'scene_pipeline.cjs'),file],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);assert.equal(JSON.parse(result.stdout).scenes,1);
 const preview=spawnSync(process.execPath,[path.join(__dirname,'scene_baseline.cjs'),'--batch',file,'--starts','candidate','--scenes','5','--seeds','2027'],{encoding:'utf8'});
 assert.equal(preview.status,0,preview.stderr);const report=JSON.parse(preview.stdout);assert.equal(report.settings.starts,1);assert.equal(report.metrics.scenes,5);assert.ok(report.topicCounts['試験池']);
 fs.writeFileSync(file,'{"version":1,"version":2}');assert.throws(()=>p.loadBatch(file),/Duplicate JSON/);
 fs.writeFileSync(file,'{"__proto__":{}}');assert.throws(()=>p.loadBatch(file),/Unsafe/);
 fs.writeFileSync(file,'globalThis.executed=true');assert.throws(()=>p.loadBatch(file),/Invalid/);assert.equal(globalThis.executed,undefined);
 fs.writeFileSync(file,'['.repeat(35)+'0'+']'.repeat(35));assert.throws(()=>p.loadBatch(file),/nesting/);
 fs.writeFileSync(file,' '.repeat(2_000_001));assert.throws(()=>p.loadBatch(file),/2 MB/);
}finally{fs.rmSync(dir,{recursive:true,force:true})}
console.log('Candidate CLI, duplicate keys, readings, limits, seeds, pairs, graph guards and 1,000-plus-scene structural fixture passed.');
