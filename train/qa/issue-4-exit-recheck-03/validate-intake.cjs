// Reconstruct the previous 109-scene validation base without changing runtime state.
'use strict';
const path=require('node:path'),pipe=require('../../scene_pipeline.cjs'),current=require('../../../rank/paths.js');
const batch=pipe.loadBatch(process.argv[2]||path.join(__dirname,'accepted-new.json')),ids=new Set(batch.scenes.map(r=>r.id));
const base={byId:new Map([...current.byId].filter(([id])=>!ids.has(id))),bySeed:new Map([...current.bySeed].filter(([,r])=>!ids.has(r.id))),links:new Map([...current.links].filter(([id])=>!ids.has(id)).map(([id,out])=>[id,Object.fromEntries(Object.entries(out).filter(([to])=>!ids.has(to)))]))};
const fs=require('node:fs'),read=fs.readFileSync,roomPath=path.resolve(__dirname,'../../../index.html'),room=read(roomPath,'utf8');
const match=room.match(/const openings=(\[[\s\S]*?\]);/),newSeeds=new Set(batch.scenes.map(r=>r.seed));
const starts=JSON.parse(match[1].replace(/'/g,'\"')).filter(s=>!newSeeds.has(s));
require('node:assert/strict').equal(starts.length,125);
fs.readFileSync=function(file,...args){return file===roomPath?room.replace(match[0],'const openings='+JSON.stringify(starts)+';'):read.call(this,file,...args)};
try{console.log(JSON.stringify(pipe.validate([batch],base),null,2))}finally{fs.readFileSync=read}
