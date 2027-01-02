// 直した4件の発話、長電話対1→ラジオ対2（分岐を固定）、季節の反例、本体側2件を番号つきで生成する。出力 reports/examples.json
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
find('急須 冒頭',at('急須'),/^きゅうすの.*いってき/,{spoken:true,count:4});
find('急須 補足',at('急須'),/そのいってき/,{spoken:true,count:4});
find('桶屋 対1',at('桶屋'),/いってきももれず/,{spoken:true,count:4});
find('植木鉢 候補も増えて',at('植木鉢'),/こうほもふえて.*いっしゅうかんつづいた/,{spoken:true,count:4});
find('植木鉢 意見が割れて',at('植木鉢'),/いけんがわれて.*いっしゅうかんつづいた/,{spoken:true,count:4});
// 長電話の対とラジオの対を固定して、入口2本×3対×3対をすべて実際の生成器で作る
for(const [from,seed,cue] of [['雨','あめが','雨で出かけられなくなった姉'],['伝言',at('伝言'),'言づけより早いから']])for(let a=0;a<3;a++)for(let b=0;b<3;b++){
 const gen=make(src.replace(hook,`if(id==='長電話')pair=options[${a}];if(id==='ラジオ')pair=options[${b}];`+hook));
 find(`固定 ${from}→長電話 対${a+1}→ラジオ 対${b+1}`,seed,new RegExp(cue+'[^/]*(/[^/]*){3,4}/次の日は空が晴れて[^/]*/ラジオのつまみ'),{max:4000,count:15,gen});
}
find('季節の反例 あくび→昼寝→蝉',at('あくび'),/春の日が差す.*庭の木の声.*蝉の声/,{max:5000,count:12});
find('本体側 浮き輪→夕立',at('浮き輪'),/気がつくと、気がつけば/);
find('本体側 お地蔵さん→道',at('お地蔵さん'),/手を合わせてからは.*夕方の買いもの.*お昼にしよう/);
fs.writeFileSync(path.join(__dirname,'reports/examples.json'),JSON.stringify(out,null,1)+'\n');
for(const s of out)console.log('■',s.kind,s.seed,s.number||'見つからず',(s.ids||[]).join('→')+'\n ',(s.lines||[]).join('｜'));
