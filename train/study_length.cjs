// node train/study_length.cjs [2027 42 17 ...]   Node 24, no audio or network.
'use strict';
const path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
process.chdir(path.join(__dirname,'..'));
const numbers=process.argv.length>2?process.argv.slice(2).map(Number):[2027,42,17];
assert.ok(numbers.every(n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff),'Use uint32 lottery numbers');
const count=30;
const read=(rev,file)=>execFileSync('git',['show',rev+':'+file],{encoding:'utf8',maxBuffer:10_000_000});
const original=vm.runInNewContext(read('63773b9','index.html').match(/const openings=(\[[\s\S]*?\]);/)[1]);
const extra=[...require('../rank/paths.js').bySeed.keys()];
assert.equal(original.length,32);
assert.equal(extra.length,84);
assert.equal(new Set([...original,...extra]).size,116);

// Load each historical generator and its own dictionary as browser scripts,
// without checking out that revision or overwriting the current files.
function historicalGenerator(rev){
  const files=['rank/rank.js','bunsetsu-data.js','rank/packed.js','rank/plan.js',
    'rank/flow.js','rank/topic-data.js','rank/scene.js','rank/long.js'];
  const source=files.map(file=>read(rev,file)).join('\n');
  return new Function('self','module',source+`
    const dict=packedDictionary(self.kanaPhrases);
    return (seed,n)=>LongForm.flexible(dict,seed,Narration.random(n));
  `)({},undefined);
}
function localGenerator(){
  global.self=global;
  require('../bunsetsu-data.js');
  const dict=require('../rank/packed.js')(self.kanaPhrases);
  const {flexible}=require('../rank/long.js'),{random}=require('../rank/plan.js');
  return (seed,n)=>flexible(dict,seed,random(n));
}
const rounded=x=>+x.toFixed(2);
const mean=values=>values.length?rounded(values.reduce((a,b)=>a+b,0)/values.length):null;
const kana=s=>s.replace(/[^ぁ-ゖー]/gu,'');
function measure(rev,draw,starts){
  const sizes=[],noDialogue=[],narration=[];
  for(const seed of starts)for(const n of numbers){
    const next=draw(seed,n);
    for(let i=0;i<count;i++){
      const text=(i===0?seed:'')+next();
      assert.match(text,/^[ぁ-ゖー、]+。$/u,seed+' / '+n+' / '+text);
      const detail=next.describe(text);
      const marked=detail.kanaDisplay?.(text)??text;
      const size=kana(text).length;
      assert.equal(kana(marked),kana(text));
      sizes.push(size);
      // Keep two denominators: sentences containing no dialogue, and all
      // sentences after stripping just the dialogue from quoted ones.
      if(!marked.includes('「'))noDialogue.push(size);
      narration.push(kana(marked.replace(/「[^」]*」/gu,'')).length);
    }
  }
  sizes.sort((a,b)=>a-b);
  const n=sizes.length,quotes=n-noDialogue.length;
  console.log(JSON.stringify({rev,starts:starts.length,sentences:n,mean:mean(sizes),
    median:(sizes[Math.floor((n-1)/2)]+sizes[Math.floor(n/2)])/2,
    sentencesWithoutQuotesMean:mean(noDialogue),afterRemovingQuotedWordsMean:mean(narration),
    sentencesWithQuotes:quotes,quotedSentencePct:rounded(100*quotes/n)}));
}
console.log(JSON.stringify({numbers,sentencesPerRun:count}));
for(const rev of ['63773b9','e25cbd3'])measure(rev,historicalGenerator(rev),original);
const current=localGenerator();
measure('local',current,original);
measure('local',current,extra);
