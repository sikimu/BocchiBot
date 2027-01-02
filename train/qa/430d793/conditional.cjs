// Force the remaining apple-shop pair only after normal selection reaches this shop.
const fs=require('fs'),path=require('path'),{base}=require('./runtime.cjs').load();
const src=fs.readFileSync('rank/long.js','utf8').replace('lastUsed.set(pair,position);',"if(subject==='りんご')pair=options[0];lastUsed.set(pair,position);");
const l=new Function('module','require',src+'\nreturn module.exports;')({},require('module').createRequire(path.resolve('rank/long.js')));
global.self=global;require('../../../bunsetsu-data.js');
const dict=require('../../../rank/packed.js')(self.kanaPhrases),{random}=require('../../../rank/plan.js');
const seed=base.byId.get('玄関').seed,number=require('./reports/boundaries.json').find(x=>x.a==='玄関'&&x.b==='道'&&x.pi===6).number;
const next=l.flexible(dict,seed,random(number)),lines=[];
for(let i=0;i<10;i++){const s=(i?'':seed)+next(),r=next.describe(s);if(!['玄関','道'].includes(r.topic))break;lines.push(r.display(s))}
console.log(JSON.stringify({forced:true,seed,number,lines},null,2));
