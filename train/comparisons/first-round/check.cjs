// Same static checks for all three frozen submissions; no candidate code execution.
'use strict';
const fs=require('node:fs'),path=require('node:path');
const p=require('../../scene_pipeline.cjs'),base=require('../../../rank/paths.js');
const data=JSON.parse(fs.readFileSync(path.join(__dirname,'normalized.json')));
const allLuna=JSON.parse(fs.readFileSync(path.join(__dirname,'sources/luna-50.json'))).chapters;
const original=new Set('空 雨 鳥 風 花 道 坂 猫 川 夜 本 駅 海 手紙 雪 二人'.split(' '));
const ruby=/([一-龯々ァ-ヺ][一-龯々ァ-ヺー]*)\(([ぁ-ゖー]+)\)/gu;
function expand(s){let values=[''];for(const token of s.split(/(\[[^\[\]]+\])/u)){const options=token.startsWith('[')?token.slice(1,-1).split('|'):[token];values=values.flatMap(v=>options.map(o=>v+o))}return values}
const result={schema:1,method:'No repairs; metadata/container adaptation only',models:{}};
for(const [model,batch] of Object.entries(data)){
 const ids=new Set([...base.links.keys(),...batch.scenes.map(r=>r.id),...(model==='Luna'?allLuna.map(r=>r.id):[])]);
 let intake;try{intake=p.validate([batch])}catch(e){intake={structuralPass:false,firstError:e.message}}
 const rows=batch.scenes.map(row=>{
  const body=[row.open,row.extra,...row.pairs.flat()],lines=[...body,...Object.values(row.out)],issues=[];
  lines.forEach((s,i)=>{try{p.readings(s,row.id+'/'+i)}catch(e){issues.push({line:i,pattern:s,error:e.message})}});
  const pairs=row.pairs.reduce((n,[a,b])=>n+expand(a).length*expand(b).length,0);
  const prefix=expand(row.open).every(s=>s.replace(ruby,'$2').startsWith(row.seed));
  const unknown=Object.keys(row.out).filter(id=>!ids.has(id));
  const copied=Object.entries(row.out).filter(([,text])=>body.includes(text)).map(([to])=>to);
  const lengths=body.map(s=>expand(s)[0].replace(ruby,'$2').replace(/[^ぁ-ゖー]/gu,'').length);
  return {id:row.id,seedPrefixPass:prefix,expandedPairCount:pairs,min12PairVariantsPass:pairs>=12,threePairsPass:row.pairs.length===3&&row.pairs.every(a=>a.length===2),threeExitsPass:Object.keys(row.out).length===3,old16ExitCount:Object.keys(row.out).filter(id=>original.has(id)).length,unknownTargets:unknown,missingEntry:!batch.entries.some(e=>e.to===row.id),exitCopiesOfBody:copied,readingGrammarPass:issues.length===0,readingGrammarIssues:issues,dialoguePairCount:row.pairs.filter(pair=>pair.some(s=>s.includes('「'))).length,authoredBodyQuotedTemplates:body.filter(s=>s.includes('「')).length,bodyTemplates:body.length,firstAlternativeKanaMean:+(lengths.reduce((a,b)=>a+b,0)/lengths.length).toFixed(3),lengthMetricCaveat:'First alternative; strips unknown unannotated characters; compare only after reading passes'};
 });
 result.models[model]={intake,rows,summary:{scenes:rows.length,seedPrefixPass:rows.filter(r=>r.seedPrefixPass).length,min12PairVariantsPass:rows.filter(r=>r.min12PairVariantsPass).length,readingGrammarPass:rows.filter(r=>r.readingGrammarPass).length,readingGrammarFailedTemplates:rows.reduce((s,r)=>s+r.readingGrammarIssues.length,0),unknownTargets:rows.reduce((s,r)=>s+r.unknownTargets.length,0),missingEntries:rows.filter(r=>r.missingEntry).length,exitCopiesOfBody:rows.reduce((s,r)=>s+r.exitCopiesOfBody.length,0),dialoguePairs:rows.reduce((s,r)=>s+r.dialoguePairCount,0),authoredBodyQuotedTemplates:rows.reduce((s,r)=>s+r.authoredBodyQuotedTemplates,0),bodyTemplates:40}};
}
result.lunaFull50Preservation={count:allLuna.length,scenesWithAllExitsCopied:allLuna.filter(r=>Object.values(r.out).every(s=>[r.open,r.extra,...r.pairs.flat()].includes(s))).length,scenesWithOnlyThreeExpandedPairs:allLuna.filter(r=>r.pairs.reduce((n,[a,b])=>n+expand(a).length*expand(b).length,0)===3).length,editorialApprovalFromPriorSolReview:0,note:'0/50 means no scene approved in first review, not zero literary merit or a model capability score.'};
console.log(JSON.stringify(result,null,2));
