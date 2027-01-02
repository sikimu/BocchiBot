const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const {base}=require('./runtime.cjs').load();
const src=fs.readFileSync('rank/long.js','utf8').replace('return {generator,','return {kana,memories,developments,shops,generator,');
function make(source){return new Function('module','require',source+'\nreturn module.exports;')({},require('module').createRequire(path.resolve('rank/long.js')))}
const l=make(src),forced=make(src.replace('lastUsed.set(pair,position);',"if(subject==='りんご')pair=options[0];lastUsed.set(pair,position);"));
global.self=global;require('../../../bunsetsu-data.js');
const dict=require('../../../rank/packed.js')(self.kanaPhrases),{random}=require('../../../rank/plan.js');
const out={},examples=[];
function sample(seed,number,gen=l,count=14){
 const next=gen.flexible(dict,seed,random(number)),lines=[],ids=[],spoken=[];
 for(let i=0;i<count;i++){const s=(i?'':seed)+next(),r=next.describe(s);if(ids.at(-1)!==r.topic)ids.push(r.topic);lines.push(r.display(s));spoken.push(s)}
 return {seed,number,ids,lines,spoken};
}
for(const a of ['歯医者','のれん','じゃんけん']){
 const {seed,number}=require('./reports/boundaries.json').find(x=>x.a===a&&x.b==='道'&&x.pi===6);
 const s=sample(seed,number,forced,10);assert.match(s.lines.join(''),/店の人に聞いた/);examples.push({forced:true,...s});
}
for(const [a,re] of Object.entries(Object.fromEntries(Object.entries({"歯医者":"その晩.*出た足","修理屋":"家に帰ると.*木の箱を持って帰り","寿司屋":"寿司屋.*泳ぐのか.*お昼を食べ","日直":"一滴","かわの":"魚の群れ.*題が決まらない","プール":"庭で体.*庭に出た","鉄棒":"だけが先に.*回れるよう","ゆきが":"雪で校庭.*葉っぱの山.*乾いた音","雪":"雪の中から戻った.*寒い季節が来る","縁側":"次の日の昼.*朝の散歩","障子":"紙がなかなか乾かず.*目が覚め","お風呂":"新しい石けん.*角がとれて","植木鉢":"欠けた鉢","ふたりのわかいしんし":"その晩、山のふもと.*三人とも","焚き火":"次の朝に.*火に当たりながら","一番星":"一晩過ごし","似顔絵":"線だけ.*白い紙","にらめっこ":"負かされた.*勝負がつかない","内緒話":"犬の耳にだけ.*昼の秘密","しずかなよるに":"床についた","子守歌":"注文した本人が寝息.*眠らない子","昔話":"西瓜.*光る竹|南瓜.*光る竹"}).map(([a,r])=>[a,new RegExp(r)])))){
 const seed=a==="雪"?"ゆきが":base.byId.get(a)?.seed||a;
 for(let n=1;n<=1200;n++){const s=sample(seed,n);if(re.test(s.lines.join(''))){examples.push(s);break}if(n===1200)throw Error(a)}
}
const write=(n,v)=>fs.writeFileSync(path.join(__dirname,'reports',n+'.json'),JSON.stringify(v,null,1)+'\n');
write('examples',examples);write('legacy',Object.fromEntries(Object.keys(l.developments).map(k=>[k,[...l.developments[k],...(l.memories[k]||[])].map(([c,...pair])=>[String(c),...pair])])));
