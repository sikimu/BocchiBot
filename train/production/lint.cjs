// 候補の構造検査に加えて、読み・重複・表現の偏りを調べる。CPUだけで動き、候補も既存データも書き換えない。
// node train/production/lint.cjs batches/01.json ... [--readings] [--text]
'use strict';
const fs=require('node:fs'),path=require('node:path');
const P=require('../scene_pipeline.cjs'),base=require('../../rank/paths.js');
const files=process.argv.slice(2).filter(a=>!a.startsWith('--')),flag=f=>process.argv.includes('--'+f);
const batches=files.map(P.loadBatch);
for(const [i,b] of batches.entries()){try{const r=P.validate([b]);console.log(path.basename(files[i]),'単独合格',r.scenes,'重複読み',r.duplicateReadings)}catch(e){console.log(path.basename(files[i]),'単独不合格:',e.message)}}
try{const r=P.validate(batches);console.log('一括合格',JSON.stringify({...r,warnings:r.warnings.length}))}catch(e){console.log('一括不合格:',e.message)}
const plain=s=>s.replace(/\([ぁ-ゖー]+\)/g,'');
const rows=[];
function add(id,where,s,old){for(const k of P.readings(s,id+where).slice(0,1))rows.push({id,where,s,k,old})}
for(const c of base.byId.values()){for(const s of [c.open,c.extra,...c.pairs.flat(),...Object.values(c.out)])add(c.id,'',s,true)}
for(const b of batches){for(const c of b.scenes){add(c.id,'導入',c.open);add(c.id,'補足',c.extra);c.pairs.forEach((p,i)=>p.forEach((s,j)=>add(c.id,`対${i+1}-${j+1}`,s)));for(const [to,s] of Object.entries(c.out))add(c.id,'→'+to,s)}for(const e of b.entries)add(e.to,'←'+e.from,e.text)}
// 近い文: かなの4文字連続の重なり
const grams=s=>{const g=new Set();for(let i=0;i+4<=s.length;i++)g.add(s.slice(i,i+4));return g};
for(const r of rows)r.g=grams(r.k);
for(let i=0;i<rows.length;i++){if(rows[i].old)continue;for(let j=0;j<i;j++){let n=0;for(const g of rows[i].g)if(rows[j].g.has(g))n++;const d=n/Math.min(rows[i].g.size,rows[j].g.size);if(d>.42)console.log('近似',d.toFixed(2),rows[i].id+rows[i].where,plain(rows[i].s),'≒',rows[j].id+rows[j].where,plain(rows[j].s))}}
const mine=rows.filter(r=>!r.old),count=(a,f)=>{const m=new Map();for(const x of a)for(const k of [].concat(f(x)))m.set(k,(m.get(k)||0)+1);return [...m].sort((a,b)=>b[1]-a[1])};
console.log('文末',count(mine,r=>r.k.slice(-4)).slice(0,24).map(x=>x.join(':')).join(' '));
console.log('癖',count(mine,r=>['まるで','ようだ','ように','ようで','いつのまにか','ちゃんと','とうとう','なぜか','少し','小さな','しばらく','ひとつ','思い出','そっと','らしい'].filter(w=>plain(r.s).includes(w))).map(x=>x.join(':')).join(' '));
const len=mine.map(r=>r.k.length).sort((a,b)=>a-b);console.log('文数',mine.length,'平均かな長',(len.reduce((a,b)=>a+b)/len.length).toFixed(1),'中央',len[len.length>>1],'最短',len[0],'最長',len.at(-1),'会話文',mine.filter(r=>r.s.includes('「')).length);
if(flag('readings')){
  const use=new Map();for(const r of mine)for(const m of r.s.matchAll(/([一-龯々ァ-ヺ][一-龯々ァ-ヺー]*)\(([ぁ-ゖー]+)\)/g)){const k=m[1];if(!use.has(k))use.set(k,new Map());const v=use.get(k);if(!v.has(m[2]))v.set(m[2],[]);const q=plain(r.s.slice(0,m.index)).slice(-3),t=plain(r.s.slice(m.index+m[0].length)).slice(0,4);v.get(m[2]).push(q+'_'+t)}
  for(const [k,v] of use)if(v.size>1)console.log(k,[...v].map(([r,c])=>r+'〈'+c.join('/')+'〉').join(' '));
}
if(flag('text'))for(const b of batches)for(const c of b.scenes){console.log(`■${c.id}|${c.seed}\n${plain(c.open)}\n+${plain(c.extra)}`);c.pairs.forEach(p=>console.log('-'+p.map(plain).join(' // ')));for(const k in c.out)console.log(`>${k}: ${plain(c.out[k])}`)}
