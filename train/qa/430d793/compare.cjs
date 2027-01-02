// Compare both submissions with the same number from each revised opening.
const fs=require('fs'),path=require('path'),{base}=require('./runtime.cjs').load();
global.self=global;require('../../../bunsetsu-data.js');
const dict=require('../../../rank/packed.js')(self.kanaPhrases),long=require('../../../rank/long.js'),{random}=require('../../../rank/plan.js');
const old=process.argv[2]==='old',rows=[];
for(const [key,before,after] of require('./reports/delta.json')){
 const [,id,kind,target]=key.split('/'),seed=base.byId.get(id).seed;
 for(let number=1;number<=256;number++){
  const next=long.flexible(dict,seed,random(number)),lines=[];
  let dest;
  for(let i=0;i<10;i++){
   const s=(i?'':seed)+next(),r=next.describe(s);
   if(r.topic!==id)dest??=r.topic;
   if(dest&&r.topic!==dest)break;
   lines.push(r.display(s));
  }
  if(kind==='out'?dest===target:lines.join('').includes('三十分')){
   rows.push({key,seed,number,lines});break;
  }
 }
}
require('assert/strict').equal(rows.length,17);
fs.writeFileSync(path.join(__dirname,'reports',old?'before.json':'after.json'),JSON.stringify(rows,null,1)+'\n');
