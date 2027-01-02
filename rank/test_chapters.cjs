// Exhaust all choices in the additional reading-room chapters, without TTS.
'use strict';
const assert=require('node:assert/strict');
const {links,byId,bySeed}=require('./paths.js');
const original=new Set('空 雨 鳥 風 花 道 坂 猫 川 夜 本 駅 海 手紙 雪 二人'.split(' '));
const chapters=['garden','town','home','journey'].flatMap(name=>require('./'+name+'.js'));
assert.equal(chapters.length,84); // Preserve the original chapters.
const production=require('./production.js');
assert.equal(production.scenes.length,340);
assert.equal(production.entries.length,340);
// Lock the order and text that passed the independent review.
assert.equal(require('node:crypto').createHash('sha256').update(JSON.stringify(production)).digest('hex'),'6bb708bbcdfdbd6ed292bb3aec71cb88a3af26c7f937a46c44096ec3c65b8a19');
chapters.push(...production.scenes);
assert.equal(byId.size,chapters.length);
assert.equal(bySeed.size,chapters.length);
assert.equal(links.size,440);

const language=require('./phrasing.js');
const stats=require('./phrasing-data.js');
for(const rows of Object.values(stats.phrases)){
  for(const [phrase,hits,works,authors] of rows){
    assert.match(phrase,/^[ぁ-ゖー]+$/u);
    assert.ok(hits>=works&&works>=4&&authors>=3,phrase);
  }
}
const speak=language.narrator(()=>.5);
const ask='「どこ？」とあににきいた';
const line=speak(ask,ask,'',0);
assert.ok(line.form.startsWith('「どこ？」とあにに'));
assert.equal(speak(ask,ask,'',1),undefined);
assert.equal(speak(ask,ask,'',8),undefined);
assert.notEqual(speak(ask,ask,'',9).phrase,line.phrase);
assert.equal(speak(ask,ask,'',55).phrase,line.phrase);

// Do not stack a second gloss on a line that already opens with one.
for(const first of ['きがつけば、','よくみれば、','きがつくと、']){
  const kana=first+'みせのおくにねこがねていた',bare=language.narrator(()=>.5);
  assert.ok(!bare(kana,kana,'',0)?.form.endsWith('、'+kana),first);
}
assert.ok(language.narrator(()=>.5)('みせのおくにねこがいた','みせのおくにねこがねていた','',0));

// Check explicit readings before long.js can supply a missing one from its dictionary.
const ruby=/([一-龯々ァ-ヺ][一-龯々ァ-ヺー]*)\(([ぁ-ゖー]+)\)/gu;
const lengths=[];
let templates=0;
function readings(pattern,where){
  assert.equal(typeof pattern,'string',where);
  templates++;
  let variants=[''];
  for(const token of pattern.split(/(\[[^\[\]]+\])/u)){
    const choice=token.startsWith('[')&&token.endsWith(']');
    const options=choice?token.slice(1,-1).split('|'):[token];
    if(choice)assert.ok(options.length>=2&&options.every(Boolean),where+' '+pattern);
    for(const option of options)assert.doesNotMatch(option,/[\[\]|]/u,where+' '+pattern);
    variants=variants.flatMap(prefix=>options.map(s=>prefix+s));
  }
  const spoken=variants.map(form=>{
    const kana=form.replace(ruby,'$2');
    const label=where+' '+form+' → '+kana;
    // Quotes need a spoken continuation. Only the very end of a quote can be a question.
    assert.match(kana,/^(?:[ぁ-ゖー、]*「[ぁ-ゖー、]+？?」)?[ぁ-ゖー、]+$/u,label);
    assert.doesNotMatch(kana,/「、|、[？」]/u,label);
    const text=kana.replace(/[「」？]/gu,'');
    assert.doesNotMatch(text,/^、|、、|、$/u,label);
    const length=text.length+1; // sentence() adds the final 。 before the 106-character check.
    assert.ok(length<=106,label+' ('+length+')');
    lengths.push(length);
    return text;
  });
  assert.equal(new Set(spoken).size,variants.length,where+' duplicate reading in '+pattern);
  return spoken;
}

let exits=0,pairs=0,stories=0;
const entryPoints=new Set(),exitCounts=new Map();
for(const [id,out] of links){
  const targets=Object.keys(out);
  if(original.has(id)){
    assert.ok(targets.length,id);
    for(const to of targets){
      assert.ok(byId.has(to),id+' → '+to);
      entryPoints.add(to);
    }
  }else{
    assert.ok(byId.has(id),id);
    assert.equal(targets.length,3,id);
    assert.equal(targets.filter(t=>original.has(t)).length,1,id);
  }
  exits+=targets.length;
  let count=0;
  for(const to of targets){
    assert.ok(to!==id&&links.has(to),id+' → '+to);
    count+=readings(out[to],id+' → '+to).length;
  }
  exitCounts.set(id,count);
}
assert.deepEqual(entryPoints,new Set(byId.keys()),'Missing entry from an original scene');
// Even without old-to-old exits, every starting point must reach the entire graph.
for(const start of links.keys()){
  const reached=new Set([start]);
  for(const id of reached)for(const to of Object.keys(links.get(id)))reached.add(to);
  assert.deepEqual(reached,new Set(links.keys()),'Reachability from '+start);
}
for(const {id,seed,open,extra,pairs:branches,out} of chapters){
  assert.ok(id&&!original.has(id),id);
  assert.match(seed,/^[ぁ-ゖー]{3,8}$/u,id);
  assert.equal(bySeed.get(seed),byId.get(id),id);
  assert.deepEqual(links.get(id),out,id);
  const starts=readings(open,id+' open');
  for(const text of starts)assert.ok(text.startsWith(seed),id+' '+seed+' → '+text);
  const extras=readings(extra,id+' extra');
  assert.equal(branches.length,3,id);
  const combinations=new Set();
  for(const [i,pair] of branches.entries()){
    const where=id+' pair '+(i+1);
    assert.equal(pair.length,2,where);
    const [first,second]=pair.map((s,n)=>readings(s,where+'.'+(n+1)));
    for(const a of first)for(const b of second){
      const key=a+'。'+b;
      assert.ok(!combinations.has(key),where+' '+key);
      combinations.add(key);
    }
  }
  assert.ok(combinations.size>=12,id+' only '+combinations.size+' variants');
  pairs+=combinations.size;
  stories+=starts.length*(1+extras.length)*combinations.size*exitCounts.get(id);
}
console.log(links.size+' scenes, '+exits+' additional exits, '+templates+' templates, '+
  lengths.length+' readings ('+Math.min(...lengths)+'–'+Math.max(...lengths)+' characters), '+
  pairs+' expanded pairs, '+stories+' four/five-sentence combinations');
