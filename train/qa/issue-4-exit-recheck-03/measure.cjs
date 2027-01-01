// Measure the unchanged production generator on explicitly recorded start sets.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
process.chdir(path.resolve(__dirname,'../../..'));
const kind=process.argv[2],read=fs.readFileSync;
const newSeeds=JSON.parse(read(path.join(__dirname,'accepted-new.json'),'utf8')).scenes.map(r=>r.seed);
const current=read('index.html','utf8'),match=current.match(/const openings=(\[[\s\S]*?\]);/);
const all=JSON.parse(match[1].replace(/'/g,'"'));
const selected=kind==='prior'?all.filter(s=>!newSeeds.includes(s)):kind==='new'?newSeeds:null;
assert.ok(selected);assert.equal(selected.length,kind==='prior'?125:16);
fs.readFileSync=function(file,...args){if(file==='index.html'){fs.readFileSync=read;return current.replace(match[0],'const openings='+JSON.stringify(selected)+';')}return read.call(this,file,...args)};
process.argv=['node','scene_baseline.cjs','--scenes','100','--seeds','2027,42,17'];
require('../../scene_baseline.cjs');
