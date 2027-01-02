const {base}=require('./runtime.cjs').load(),assert=require('assert/strict');
global.self=global;require('../../../bunsetsu-data.js');
const dict=require('../../../rank/packed.js')(self.kanaPhrases),{random}=require('../../../rank/plan.js'),long=require('../../../rank/long.js');
for(const [key,[number,...lines]] of Object.entries(require('./reports/counterexamples.json'))){
 const id=key.split('-')[0],seed=base.byId.get(id)?.seed||({川:'かわの',雨:'あめが'})[id];
 const next=long.flexible(dict,seed,random(number));
 for(const [i,line] of lines.entries()){
  const s=(i?'':seed)+next();
  assert.equal(next.describe(s).display(s),line,key);
 }
 console.log(key,number,'ok');
}
