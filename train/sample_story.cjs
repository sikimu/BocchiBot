// Compare the browser generator on fixed prompts without loading the speech engine.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {parseArgs}=require('node:util');
const local=name=>path.join(__dirname,'..',name);
const {values:args}=parseArgs({options:{
  guide:{type:'string',default:local('bunsetsu.js')},
  data:{type:'string',default:local('bunsetsu-data.js')},
  model:{type:'string',default:local('transformer.bin')},
  seed:{type:'string',default:'42'},count:{type:'string',default:'20'},
  all:{type:'boolean'},help:{type:'boolean'}
}});
if(args.help){
  console.log('node train/sample_story.cjs [--guide JS] [--data JS] [--model BIN] [--seed 42] [--count 20] [--all]');
  console.log('8入力について各20文を生成し、最初の2文ずつを表示します。--all で全文を表示します。');
  process.exit(0);
}
let seed=Number(args.seed);
const count=Number(args.count);
if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw Error('--seed は 0〜4294967295 の整数です');
if(!Number.isSafeInteger(count)||count<1)throw Error('--count は正の整数です');

global.self=global;
global.document={}; // Skip worker startup in story.js.
global.voicePart=text=>({text});
global.fitsVoice=()=>true;
for(const filename of [local('story.js'),local('transformer.js'),args.guide,args.data]){
  vm.runInThisContext(fs.readFileSync(filename,'utf8'),{filename});
}
const model=readModel(Uint8Array.from(fs.readFileSync(args.model)).buffer);
const guide=readBunsetsu(self.kanaPhrases);
if(model.chars.join('')!==self.kanaPhrases[0])console.warn('文字集合が異なるため文字予測のみを使います。');

// Use a single stream across all prompts. Keep the order stable across versions.
Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)+.5)/4294967296;
const prompts=['ふたりのわかいしんし','ねこはまどのそとを','おじいさんはやまへ','おなかがすいたので、',
  'きょうは','むかしむかし、あるところに','そこにはだれもいません。','ゆうべからずっと、'];
const texts=[];
for(const prompt of prompts){
  if([...prompt].some(c=>!model.ids.has(c)))throw Error('モデルの辞書にない文字を含む入力 '+prompt);
  const next=narrator(model,prompt,guide);
  // Include an unfinished prompt in the first sentence, even if the narrator
  // returns the prompt and its continuation as separate audio parts.
  let text=next().text.slice(prompt.lastIndexOf('。')+1);
  console.log('【'+prompt+'】');
  for(let i=0;i<count;i++){
    while(!text.endsWith('。')&&text.length<1000)text+=next().text;
    texts.push(text);
    if(args.all||i<2)console.log(text);
    text='';
  }
}

const lengths=texts.map(t=>t.length).sort((a,b)=>a-b);
const n=texts.length,average=lengths.reduce((a,b)=>a+b)/n;
const endings=new Map();
for(const text of texts){
  if(!text.endsWith('。'))continue;
  const tail=text.slice(-4,-1);
  endings.set(tail,(endings.get(tail)||0)+1);
}
const top=[...endings].sort((a,b)=>b[1]-a[1]).slice(0,5);
console.log('\n乱数シード %s　%d入力 × %d文 ＝ %d文',args.seed,prompts.length,count,n);
console.log('句読点込みで平均 %s字、中央値 %s字、最長 %d字',average.toFixed(2),
  (lengths[n/2-1]+lengths[n/2])/2,lengths.at(-1));
console.log('8字未満 %d文、55字超 %d文、読点で区切ると32字超の部分を含むもの %d文',
  lengths.filter(l=>l<8).length,lengths.filter(l=>l>55).length,
  texts.filter(t=>t.split('、').some(part=>part.length>32)).length);
const incomplete=texts.filter(t=>!t.endsWith('。')).length;
if(incomplete)console.log('上限に達して句点で終わらなかったもの %d文',incomplete);
console.log('同文の再出現 %d回、文中で同じ4字以上が再登場 %d文',
  n-new Set(texts).size,texts.filter(t=>/(.{4}).*\1/u.test(t)).length);
console.log('丁寧な語尾 %d文、句点を除く末尾3字は %d種類',
  texts.filter(t=>/(です|ます|でした|ました|ません|でしょう)。$/.test(t)).length,endings.size);
console.log('多い語尾　'+top.map(([tail,num])=>tail+'。 '+num+'文').join('　'));
