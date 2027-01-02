// CPU-only, offline candidate intake. Never require/eval candidate files.
'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const originals=new Set('空 雨 鳥 風 花 道 坂 猫 川 夜 本 駅 海 手紙 雪 二人'.split(' '));
const ruby=/([一-龯々ァ-ヺ][一-龯々ァ-ヺー]*)\(([ぁ-ゖー]+)\)/gu;
const own=(v,k)=>Object.prototype.hasOwnProperty.call(v,k);
function keys(value,expected,where){
  assert.ok(value&&typeof value==='object'&&!Array.isArray(value),where+' must be an object');
  assert.deepEqual(Object.keys(value).sort(),[...expected].sort(),where+' fields');
}
function readings(pattern,where){
  assert.ok(typeof pattern==='string'&&pattern.length>0&&pattern.length<=2048,where+' string length');
  let forms=[''];
  for(const token of pattern.split(/(\[[^\[\]]+\])/u)){
    const choice=token.startsWith('[')&&token.endsWith(']');
    const options=choice?token.slice(1,-1).split('|'):[token];
    if(choice)assert.ok(options.length>=2&&options.every(Boolean),where+' choices');
    for(const option of options)assert.doesNotMatch(option,/[\[\]|]/u,where+' brackets');
    assert.ok(forms.length*options.length<=256,where+' exceeds 256 expansions');
    forms=forms.flatMap(prefix=>options.map(s=>prefix+s));
  }
  const kana=forms.map(form=>{
    const s=form.replace(ruby,'$2');
    assert.match(s,/^(?:[ぁ-ゖー、]*「[ぁ-ゖー、]+？?」)?[ぁ-ゖー、]+$/u,where+' missing reading or invalid dialogue: '+form);
    assert.doesNotMatch(s,/「、|、[？」]/u,where+' punctuation');
    const spoken=s.replace(/[「」？]/gu,'');
    assert.doesNotMatch(spoken,/^、|、、|、$/u,where+' commas');
    assert.ok(spoken.length+1<=106,where+' exceeds 106 spoken characters');
    return spoken;
  });
  assert.equal(new Set(kana).size,kana.length,where+' duplicate option reading');
  return kana;
}
function loadBatch(file){
  assert.ok(fs.statSync(file).size<=2_000_000,'Batch exceeds 2 MB: '+file);
  // A duplicate JSON property is rejected rather than silently overwriting a value.
  const text=fs.readFileSync(file,'utf8');
  let i=0;
  function ws(){while(/\s/.test(text[i]??'')&&i<text.length)i++}
  function string(){const start=i++;while(i<text.length){if(text[i++]==='"')return JSON.parse(text.slice(start,i));if(text[i-1]==='\\')i++}throw Error('Unclosed JSON string')}
  function value(depth=0){
    assert.ok(depth<32,'JSON nesting exceeds 31');ws();
    if(text[i]==='"'){string();return}
    if(text[i]==='{'){
      i++;ws();const properties=new Set();if(text[i]==='}'){i++;return}
      for(;;){ws();assert.equal(text[i],'"','JSON property');const k=string();assert.ok(!properties.has(k),'Duplicate JSON property: '+k);assert.ok(!['__proto__','constructor','prototype'].includes(k),'Unsafe JSON property: '+k);properties.add(k);ws();assert.equal(text[i++],':');value(depth+1);ws();const end=text[i++];if(end==='}')return;assert.equal(end,',')}
    }
    if(text[i]==='['){i++;ws();if(text[i]===']'){i++;return}for(;;){value(depth+1);ws();const end=text[i++];if(end===']')return;assert.equal(end,',')}}
    const m=text.slice(i).match(/^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/);assert.ok(m,'Invalid JSON value');i+=m[0].length;
  }
  value();ws();assert.equal(i,text.length,'Trailing JSON content');
  return JSON.parse(text);
}
function validate(batches,base=require('../rank/paths.js')){
  assert.ok(Array.isArray(batches)&&batches.length<=100,'At most 100 batches');
  const rows=[],entries=[],ids=new Set(base.links.keys()),seeds=new Set(base.bySeed.keys());
  const graph=new Map([...base.links].map(([id,out])=>[id,{...out}]));
  const warnings=[],lines=new Map();let templates=0,expanded=0,duplicateReadings=0;
  function check(pattern,where){const all=readings(pattern,where);templates++;expanded+=all.length;return all}
  // Existing expanded lines are a duplicate index, not candidate-controlled code.
  for(const row of base.byId.values())for(const s of [row.open,row.extra,...row.pairs.flat(),...Object.values(row.out)])for(const k of readings(s,row.id))if(!lines.has(k))lines.set(k,row.id);
  for(const [n,batch] of batches.entries()){
    keys(batch,['version','scenes','entries'],'batch '+n);assert.equal(batch.version,1,'version');
    assert.ok(Array.isArray(batch.scenes)&&batch.scenes.length>=1&&batch.scenes.length<=50,'1–50 scenes per batch');
    assert.ok(Array.isArray(batch.entries)&&batch.entries.length<=150,'entries array, at most 150');
    for(const row of batch.scenes){
      keys(row,['id','seed','open','extra','pairs','out'],'scene');
      assert.ok(typeof row.id==='string'&&/^[一-龯々ぁ-ゖァ-ヺー]{1,24}$/u.test(row.id),'Invalid id');
      assert.ok(!ids.has(row.id),'Duplicate/existing scene id: '+row.id);ids.add(row.id);
      assert.match(row.seed,/^[ぁ-ゖー]{3,8}$/u,row.id+' seed');assert.ok(!seeds.has(row.seed),'Duplicate seed: '+row.seed);seeds.add(row.seed);
      assert.ok(rows.length<1000,'At most 1000 candidate scenes');rows.push(row);graph.set(row.id,row.out);
    }
    entries.push(...batch.entries);
  }
  // Include all 116 published prompts, not only the 84 added chapter prompts.
  const room=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
  const published=JSON.parse(room.match(/const openings=(\[[\s\S]*?\]);/)[1].replace(/'/g,'"'));
  for(const row of rows)assert.ok(!published.includes(row.seed),'Published opening collision: '+row.seed);
  for(const row of rows){
    const where=row.id;
    const starts=check(row.open,where+' open');assert.ok(starts.every(s=>s.startsWith(row.seed)),where+' seed must prefix every opening');
    check(row.extra,where+' extra');
    assert.ok(Array.isArray(row.pairs)&&row.pairs.length===3,where+' needs 3 pairs');
    const pairs=new Set();
    for(const [n,pair] of row.pairs.entries()){
      assert.ok(Array.isArray(pair)&&pair.length===2,where+' pair '+n);
      const a=check(pair[0],where+' pair '+n+'.0'),b=check(pair[1],where+' pair '+n+'.1');
      assert.ok(a.length*b.length<=4096,where+' pair expansion limit');
      for(const x of a)for(const y of b){const key=x+'。'+y;assert.ok(!pairs.has(key),where+' repeated pair');pairs.add(key)}
    }
    assert.ok(pairs.size>=12,where+' requires >=12 expanded pairs');
    assert.ok(row.out&&typeof row.out==='object'&&!Array.isArray(row.out),where+' out');
    const targets=Object.keys(row.out);assert.equal(targets.length,3,where+' requires 3 exits');
    assert.equal(targets.filter(t=>originals.has(t)).length,1,where+' needs exactly 1 original exit');
    for(const to of targets){assert.ok(ids.has(to)&&to!==row.id,where+' invalid destination '+to);check(row.out[to],where+' → '+to)}
    for(const s of [row.open,row.extra,...row.pairs.flat(),...Object.values(row.out)])for(const k of readings(s,where)){
      if(lines.has(k)){duplicateReadings++;if(warnings.length<100)warnings.push({kind:'exact-reading',scene:where,previous:lines.get(k),reading:k})}
      else lines.set(k,where);
    }
  }
  const incoming=new Set();
  for(const entry of entries){
    keys(entry,['from','to','text'],'entry');assert.ok(originals.has(entry.from),'Entry source must be an original scene');
    assert.ok(rows.some(r=>r.id===entry.to),'Entry target must be in these batches');
    assert.ok(!own(graph.get(entry.from),entry.to),'Duplicate/existing entry');
    check(entry.text,entry.from+' → '+entry.to);graph.get(entry.from)[entry.to]=entry.text;incoming.add(entry.to);
  }
  for(const row of rows)assert.ok(incoming.has(row.id),'Missing original-scene entry: '+row.id);
  // Two traversals suffice for strong connectivity; scales to 1,000 scenes.
  function reachable(g){const visited=new Set([g.keys().next().value]);for(const id of visited)for(const to of Object.keys(g.get(id)))visited.add(to);return visited.size}
  const reverse=new Map([...graph.keys()].map(id=>[id,{}]));
  for(const [id,out] of graph)for(const to of Object.keys(out)){assert.ok(reverse.has(to),'Unknown graph node '+to);reverse.get(to)[id]=''}
  assert.equal(reachable(graph),graph.size,'Forward reachability');assert.equal(reachable(reverse),graph.size,'Reverse reachability');
  return {version:1,structuralPass:true,editorialApproval:false,scenes:rows.length,totalScenes:graph.size,batches:batches.length,templates,expandedReadings:expanded,duplicateReadings,warnings,warningsTruncated:duplicateReadings>warnings.length};
}
function install(batches){
  validate(batches);const base=require('../rank/paths.js');
  for(const batch of batches)for(const row of batch.scenes){const c={...row,developments:row.pairs.map(p=>[null,...p])};base.byId.set(c.id,c);base.bySeed.set(c.seed,c);base.links.set(c.id,c.out)}
  for(const batch of batches)for(const e of batch.entries)base.links.get(e.from)[e.to]=e.text;
}
module.exports={readings,loadBatch,validate,install};
if(require.main===module){try{assert.ok(process.argv.length>2,'Usage: node train/scene_pipeline.cjs batch.json [...]');console.log(JSON.stringify(validate(process.argv.slice(2).map(loadBatch)),null,2))}catch(e){console.error(e.message);process.exitCode=1}}
