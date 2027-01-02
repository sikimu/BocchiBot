const {base}=require('./runtime.cjs').load(),assert=require('assert/strict');
global.self=global;require('../../../bunsetsu-data.js');
const dict=require('../../../rank/packed.js')(self.kanaPhrases),{random}=require('../../../rank/plan.js'),long=require('../../../rank/long.js');
const cases=[];
for(const [id,target,patterns]of [['虫の声','風',[/朝の散歩/,/昼すぎの散歩|昼過ぎの散歩/,/日の光/]],['玄関','道',[/朝の買/,/夕方の買/,/駅から家/]]]){
 const seed=base.byId.get(id).seed;
 for(let number=1;number<=1000&&patterns.length;number++){
  const next=long.flexible(dict,seed,random(number)),lines=[];
  for(let i=0;i<10;i++){
   const s=(i?'':seed)+next(),r=next.describe(s);
   if(![id,target].includes(r.topic))break;
   lines.push(r.display(s));
  }
  const i=patterns.findIndex(p=>p.test(lines.join('')));
  if(i>=0)cases.push({seed,number,check:String(patterns.splice(i,1)[0]),lines});
 }
}
console.log(JSON.stringify(cases,null,1));
