// 本体の phrasing.js が補足文・出来事・応答に足しうる言い回しを洗い出す。node train/production/narration.cjs batch.json ...
'use strict';
const P=require('../scene_pipeline.cjs'),stats=require('../../rank/phrasing-data.js'),{narrator}=require('../../rank/phrasing.js');
const family=new Map();for(const [f,rows] of Object.entries(stats.phrases))for(const [p] of rows)family.set(p,(family.get(p)||[]).concat(f));
const first=s=>s.replace(/\[([^|\]]+)[^\]]*\]/g,'$1'),plain=s=>s.replace(/\([ぁ-ゖー]+\)/g,''),kana=s=>s.replace(/[一-龯々ァ-ヺー]+\(([ぁ-ゖー]+)\)/g,'$1');
let seed=7;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
for(const f of process.argv.slice(2))for(const c of P.loadBatch(f).scenes){
  const o=first(c.open),chains=[[o,c.extra,'補足'],...c.pairs.flatMap(([a,b],i)=>[[o,a,`対${i+1}-1`],[first(a),b,`対${i+1}-2`]])];
  for(const [before,s,where] of chains){const form=first(s),hits=new Map();
    for(let i=0;i<120;i++){const r=narrator(random)(form,kana(form),kana(before),100);if(r)for(const x of family.get(r.phrase)){if(!hits.has(x))hits.set(x,new Set());hits.get(x).add(r.phrase)}}
    if(hits.size)console.log(c.id,where,plain(form),'←',[...hits].map(([k,v])=>k+':'+[...v].slice(0,4).join('/')).join(' '));}
}
