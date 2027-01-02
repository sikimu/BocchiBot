// Enumerate forms at the actual narrator's eligibility step, before history exclusions.
const fs=require('fs'),path=require('path'),{base}=require('./runtime.cjs').load();
function inspect(file,from,to){
 const name=path.resolve('rank/'+file+'.js'),s=fs.readFileSync(name,'utf8');
 if(!s.includes(from))throw Error(file);
 return new Function('module','require',s.replace(from,to)+'\nreturn module.exports;')({},require('module').createRequire(name));
}
const l=inspect('long','return {generator,','return {developments,memories,shops,kana,generator,');
const choices=inspect('phrasing','if(!options.length||random()>.78)return;',`return options.flatMap(({family,apply})=>(stats.phrases[family]||[]).filter(([p])=>!kana.includes(p)&&!before.includes(p)).map(([p])=>[family,apply(written(p,family))]));`).narrator(()=>0);
function forms(x){const m=x.match(/\[([^\]]+)\]/);return m?m[1].split('|').flatMap(v=>forms(x.replace(m[0],v))):[x]}
const ids=new Set(require('./reports/boundary-seeds.json').flatMap(r=>[r.a,r.b]));
const rows=new Set(),families={};
function scan(id,x,before){
 for(const form of forms(x))for(const [family,out] of choices(form,l.kana(form),l.kana(before),10)){
  if(l.kana(out).length+1<=106)rows.add([id,family,form,out].join('\t'));
 }
}
for(const id of ids){
 const r=base.byId.get(id);
 if(r)for(const open of forms(r.open))scan(id,r.extra,open);
 for(const subject of id==='道'?Object.keys(l.shops):[id]){
  for(const [,a,b] of [...(r?.developments||l.developments[subject]),...(l.memories[subject]||[])]){
   for(const before of r?[...forms(r.open),...forms(r.extra)]:['','音が'])scan(id,a,before);
   for(const before of forms(a))scan(id,b,before);
  }
 }
}
for(const row of rows){const f=row.split('\t')[1];families[f]=(families[f]||0)+1}
const hash=require('crypto').createHash('sha256').update([...rows].join('\n')).digest('hex');
console.log(JSON.stringify({topics:ids.size,variants:rows.size,families,hash},null,2));
fs.writeFileSync('eval/prefix.tsv',[...rows].join('\n'));
