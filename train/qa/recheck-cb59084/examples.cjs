// 反例・別件・変更例・対照例を、最終F生成器で番号つきで再生する。入力は固定350場面。出力 reports/examples.json
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const {base}=require('./runtime.cjs').load();
const src=fs.readFileSync('rank/long.js','utf8');
const make=t=>new Function('module','require',t+'\nreturn module.exports;')({},require('module').createRequire(path.resolve('rank/long.js')));
const hook='lastUsed.set(pair,position);';assert.equal(src.split(hook).length,2);
const l=make(src),forced=make(src.replace(hook,"if(subject==='りんご')pair=options[0];"+hook));
global.self=global;require('../../../bunsetsu-data.js');
const dict=require('../../../rank/packed.js')(self.kanaPhrases),{random}=require('../../../rank/plan.js');
function sample(seed,number,gen=l,count=14){
 const next=gen.flexible(dict,seed,random(number)),lines=[],ids=[],spoken=[];
 for(let i=0;i<count;i++){const s=(i?'':seed)+next(),r=next.describe(s);if(ids.at(-1)!==r.topic)ids.push(r.topic);lines.push(r.display(s));spoken.push(s)}
 return {seed,number,ids,lines,spoken};
}
const out=[];
function find(kind,seed,re,{max=3000,spoken=false,count=14}={}){
 for(let n=1;n<=max;n++){const s=sample(seed,n,l,count);if(re.test((spoken?s.spoken:s.lines).join(''))){out.push({kind,...s});return}}
 out.push({kind,seed,notFoundWithin:max});
}
const at=id=>base.byId.get(id).seed;
find('反例 植木鉢の読み',at('植木鉢'),/いちしゅうかん/,{spoken:true});
find('反例 雨→長電話→ラジオ','あめが',/出かけられなくなった姉.*歌番組.*(青空|お日さま)を、少し分けて/,{max:40000,count:15});
find('別件 急須の読み',at('急須'),/いちてき/,{spoken:true});
find('別件 桶屋の読み',at('桶屋'),/いちてき/,{spoken:true});
find('変更例 鴎→出口',at('鴎'),new RegExp('しぼんだ輪'),{count:9});
find('対照例 金木犀の一週間',at('金木犀'),/いっしゅうかん/,{spoken:true});
find('本体側 浮き輪→夕立',at('浮き輪'),/気がつくと、気がつけば/);
find('本体側 お地蔵さん→道',at('お地蔵さん'),/手を合わせてからは.*夕方の買いもの.*(昼|ひる)/);
for(const a of ['歯医者','お地蔵さん','口癖']){
 const c=require('./reports/boundaries.json').find(x=>x.a===a&&x.b==='道'&&x.pi===6);
 const s=sample(c.seed,c.number,forced,10);assert.match(s.lines.join(''),/店の人に聞いた/);out.push({kind:'固定診断 '+a+'→道（展開5を固定）',forced:true,...s});
}
fs.writeFileSync(path.join(__dirname,'reports/examples.json'),JSON.stringify(out,null,1)+'\n');
for(const s of out)console.log('■',s.kind,s.seed,s.number||'見つからず',(s.ids||[]).join('→')+'\n ',(s.lines||[]).join('｜'));
