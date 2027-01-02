// 本体側2件（前置きの重なり、夕方の買い物と昼食）を、同じ番号の範囲で数える。node engine-fix.cjs 調べるフォルダ
const root=require('path').resolve(process.argv[2]);process.chdir(root);global.self=global;require(root+'/bunsetsu-data.js');
const d=require(root+'/rank/packed.js')(self.kanaPhrases),{random}=require(root+'/rank/plan.js'),L=require(root+'/rank/long.js'),{byId,links}=require(root+'/rank/paths.js');
const r={'夕立などの前置き対象行':0,'前置きの重なり':0,'夕方の買い物':0,'夕方に昼食':0,例:[]};
function run(id,max,count){for(let n=1;n<=max;n++){const g=L.flexible(d,byId.get(id).seed,random(n));for(let i=0;i<count;i++){const s=g();
 if(/(?:^|、)(?:きがつけば|よくみれば、)/.test(s)){r['夕立などの前置き対象行']++;if(/、(?:きがつけば|よくみれば、)/.test(s)){r['前置きの重なり']++;if(r.例.length<6)r.例.push([id,n,s])}}
 if(s.includes('ゆうがたのかいもの')){r['夕方の買い物']++;if(s.includes('おひるにしよう')){r['夕方に昼食']++;if(r.例.length<9)r.例.push([id,n,s])}}}}}
for(const id of ['夕立','アルバム','落書き','浮き輪'])if(byId.has(id))run(id,1500,8);
for(const [id,o]of links)if(o['道']&&byId.has(id))run(id,1100,6);
console.log(JSON.stringify(r,null,1));
