const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const {base}=require('./runtime.cjs').load();
const src=fs.readFileSync('rank/long.js','utf8').replace('return {generator,','return {kana,memories,developments,shops,generator,');
function make(source){return new Function('module','require',source+'\nreturn module.exports;')({},require('module').createRequire(path.resolve('rank/long.js')))}
const l=make(src),forced=make(src.replace('lastUsed.set(pair,position);',"if(subject==='りんご')pair=options[0];lastUsed.set(pair,position);"));
global.self=global;require('../../../bunsetsu-data.js');
const dict=require('../../../rank/packed.js')(self.kanaPhrases),{random}=require('../../../rank/plan.js');
const out={},examples=[];
function sample(seed,number,gen=l,count=14){
 const next=gen.flexible(dict,seed,random(number)),lines=[],ids=[];
 for(let i=0;i<count;i++){const s=(i?'':seed)+next(),r=next.describe(s);if(ids.at(-1)!==r.topic)ids.push(r.topic);lines.push(r.display(s))}
 return {seed,number,ids,lines};
}
for(const [a,b] of require('./reports/delta.json').map(([,x,y])=>[x,y])){assert.equal(l.kana(a).replace('きにはい','きにい'),l.kana(b));out[a]=[l.kana(a),l.kana(b)]}
for(const a of ['もぐら','竿竹売り','目玉焼き']){
 const {seed,number}=require('./reports/boundaries.json').find(x=>x.a===a&&x.b==='道'&&x.pi===6);
 const s=sample(seed,number,forced,10);assert.match(s.lines.join(''),/店の人に聞いた/);examples.push({forced:true,...s});
}
for(const [a,re] of Object.entries({'しずかなよるに':/眠れないまま.*朝焼け.*早く起きた/,'てがみを':/小刀.*研ぎ屋.*包丁/,'梅雨':/また暗くなった。雨が屋根/,'うどん':/空が暗くなっていた。雨が屋根/,'台風':/鉢が/,'ジャム':/木べら.*夏の日/,'腕時計':/三分ずつ/,'りす':/地図を手にした二人.*取り出した地図/,'白鳥':/会いたくなった。鯨.*船/,'扇風機':/次の日の昼.*朝の散歩/,'雨蛙':/同じ垣根.*道の真ん中/,'鉛筆削り':/引退した。とがった/,'大晦日':/朝になって.*元日は/,'ろくろ':/茶碗のはず.*湯飲み/,'団子':/浮かんでくる.*粉の量/,'竹とんぼ':/飛ばずに.*庭の草/,'啄木鳥':/飛び去った。音を追って/,'ミシン':/裏返した。口まで/,'湯たんぽ':/朝のぬるく.*朝を迎え/})){
 const seed=base.byId.get(a)?.seed||a;
 for(let n=1;n<=1200;n++){const s=sample(seed,n);if(re.test(s.lines.join(''))){examples.push(s);break}if(n===1200)console.log('missing',a)}
}
const write=(n,v)=>fs.writeFileSync(path.join(__dirname,'reports',n+'.json'),JSON.stringify(v,null,1)+'\n');
write('examples',examples);write('readings',out);write('legacy',Object.fromEntries(Object.keys(l.developments).map(k=>[k,[...l.developments[k],...(l.memories[k]||[])].map(([c,...pair])=>[String(c),...pair])])));
