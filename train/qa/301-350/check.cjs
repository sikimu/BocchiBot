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
for(const a of ['足音','お地蔵さん','口癖']){
 const {seed,number}=require('./reports/boundaries.json').find(x=>x.a===a&&x.b==='道'&&x.pi===6);
 const s=sample(seed,number,forced,10);assert.match(s.lines.join(''),/店の人に聞いた/);examples.push({forced:true,...s});
}
for(const [a,re] of Object.entries(Object.fromEntries(Object.entries({"鈴":"三歩目","鏡":"ひげの手入れを半分","しずかなよるに":"つけず匂いた","耳かき":"母が.*膝を貸した祖母","囲炉裏":"夜が更けて.*昼すぎ","お地蔵さん":"誰かが傘.*その子が","火の見やぐら":"三段で.*高い所から","貝殻":"帰りの電車.*貝を拾いに行った浜","漁師":"やめておこう.*漁の終わった","かわの":"黒い輪.*沖へ","干物":"市の立つ","人魚":"瓶に入れて.*切手","いちご":"指の染み.*犬の前","筍":"二日で","とうもろこし":"一本を半分.*四人とも","大根":"日ごとに.*抜いた手","えきの":"赤い実.*箱の籾殻","葡萄":"種を出す.*一滴","早起き":"市の立つ","あくび":"床につく","昼寝":"妹が毛布.*掛け物なし","くしゃみ":"額の中","探し物":"冷蔵庫.*店に置いて","駅":"話し方が.*映って","口癖":"屋根の穴.*ぴったりの蓋","花束":"自分の家に飾る.*花を渡した"}).map(([a,r])=>[a,new RegExp(r)])))){
 const seed=a==="駅"?"えきの":base.byId.get(a)?.seed||a;
 for(let n=1;n<=1200;n++){const s=sample(seed,n);if(re.test(s.lines.join(''))){examples.push(s);break}if(n===1200)throw Error(a)}
}
const write=(n,v)=>fs.writeFileSync(path.join(__dirname,'reports',n+'.json'),JSON.stringify(v,null,1)+'\n');
write('examples',examples);write('legacy',Object.fromEntries(Object.keys(l.developments).map(k=>[k,[...l.developments[k],...(l.memories[k]||[])].map(([c,...pair])=>[String(c),...pair])])));
