// あくび・昼寝と季節の関わる経路を、番号つきで生成する。出力 reports/examples.json
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const {base}=require('./runtime.cjs').load();
const src=fs.readFileSync('rank/long.js','utf8');
const make=t=>new Function('module','require',t+'\nreturn module.exports;')({},require('module').createRequire(path.resolve('rank/long.js')));
const hook='lastUsed.set(pair,position);';assert.equal(src.split(hook).length,2);
const l=make(src);
global.self=global;require('../../../bunsetsu-data.js');
const dict=require('../../../rank/packed.js')(self.kanaPhrases),{random}=require('../../../rank/plan.js');
function sample(seed,number,gen=l,count=14){
 const next=gen.flexible(dict,seed,random(number)),lines=[],ids=[],spoken=[];
 for(let i=0;i<count;i++){const s=(i?'':seed)+next(),r=next.describe(s);if(ids.at(-1)!==r.topic)ids.push(r.topic);lines.push(r.display(s));spoken.push(s)}
 return {seed,number,ids,lines,spoken};
}
const out=[];
function find(kind,seed,re,{max=3000,spoken=false,count=14,gen=l}={}){
 for(let n=1;n<=max;n++){const s=sample(seed,n,gen,count);if(re.test((spoken?s.spoken:s.lines).join('/'))){out.push({kind,...s});return s}}
 out.push({kind,seed,notFoundWithin:max});
}
const at=id=>base.byId.get(id).seed;
// 対を固定して、季節の関わる経路をすべて実際の生成器で作る。選択肢と補足の有無も正規表現で指定する
const fix=o=>make(src.replace(hook,Object.entries(o).map(([k,v])=>`if(id==='${k}')pair=options[${v}];`).join('')+hook));
const nap=[[0,'靴をはいた'],[1,'並んで寝ていた'],[2,'おやつがなくなっていた'],[2,'せんべいがなくなっていた']];
for(const extra of [0,1])for(let a=0;a<3;a++)for(const [b,mark] of nap)
 find(`固定 あくび対${a+1}${extra?'補足あり':'補足なし'}→昼寝対${b+1}(${mark})→蝉`,at('あくび'),new RegExp(`^あくびがひとつ[^/]*/${extra?'大きく開いた口の奥まで、窓の日ざしが届く。/':'(?!大きく開いた)'}.*座布団を並べた[^/]*/昼寝のあとは.*${mark}?.*庭の木の声[^/]*/蝉の声`),{max:12000,count:13,gen:fix({あくび:a,昼寝:b})});
for(const [b,mark] of nap)for(let c=0;c<3;c++)
 find(`固定 昼寝対${b+1}(${mark})→くしゃみ対${c+1}→花`,at('昼寝'),new RegExp(`^昼寝のあとは.*${mark}.*鼻の奥がむずむず[^/]*/くしゃみ[^/]*/.*外の景色[^/]*/`),{max:12000,count:12,gen:fix({昼寝:b,くしゃみ:c})});
for(const to of ['蝉','本','くしゃみ'])for(const w of ['おやつ','せんべい'])find(`通常 昼寝(${w})→${to}`,at('昼寝'),new RegExp(`${w}がなくなっていた.*`+({蝉:'蝉の声が',本:'棚に手をつけた',くしゃみ:'鼻の奥'})[to]),{max:6000,count:8});
fs.writeFileSync(path.join(__dirname,'reports/examples.json'),JSON.stringify(out,null,1)+'\n');
for(const s of out)console.log('■',s.kind,s.seed,s.number||'見つからず',(s.ids||[]).join('→')+'\n ',(s.lines||[]).join('｜'));
