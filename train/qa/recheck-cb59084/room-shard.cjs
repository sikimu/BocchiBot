// test_room.cjs を「新しい書き出しの音声合成」だけ分けて走らせる。node room-shard.cjs 番号 分割数（番号0だけが他の全検査も行う）。
// 合わせると元の試験と同じ範囲になる。
const fs=require('fs'),path=require('path');process.chdir(path.resolve(__dirname,'../../..'));
const [k,n]=process.argv.slice(2).map(Number),file=path.resolve('rank/test_room.cjs');let t=fs.readFileSync(file,'utf8');
const swap=(a,b)=>{if(t.split(a).length!==2)throw Error(a);t=t.replace(a,()=>b)};
swap("of require('./production.js').scenes){",`of require('./production.js').scenes.filter((_,i)=>i%${n}===${k})){`);
if(k){swap('  await testOfflineCache();\n','');swap('  testTopics(dict);\n  testLottery(dict);\n','');}
const m=new (require('module'))(file,module);m.filename=file;m.paths=module.paths;m._compile(t,file);
