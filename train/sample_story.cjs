// Compare fixed prompts, or measure continuous narration with local speech synthesis.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {parseArgs}=require('node:util');
const {quality,playback,timing}=require('./story_metrics.cjs');
const local=name=>path.join(__dirname,'..',name);
const {values:args}=parseArgs({options:{
  guide:{type:'string',default:local('bunsetsu.js')},
  data:{type:'string',default:local('bunsetsu-data.js')},
  model:{type:'string',default:local('transformer.bin')},
  seed:{type:'string',default:'42'},count:{type:'string'},
  candidates:{type:'string',default:'2'},audio:{type:'boolean'},
  all:{type:'boolean'},help:{type:'boolean'}
}});
if(args.help){
  console.log('node train/sample_story.cjs [--guide JS] [--data JS] [--model BIN] [--seed 42] [--candidates 1|2|3] [--count 20 | --audio] [--all]');
  console.log('8入力について各20文を生成し、最初の2文ずつを表示します。--all で全文を表示します。');
  console.log('--audio は最初の入力で音声が5分に達するまで合成し、1件先読み時の待ちを推定します。音は再生しません。');
  process.exit(0);
}
let seed=Number(args.seed);
const count=Number(args.count??20),candidates=Number(args.candidates);
if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw Error('--seed は 0〜4294967295 の整数です');
if(!Number.isSafeInteger(count)||count<1)throw Error('--count は正の整数です');
if(![1,2,3].includes(candidates))throw Error('--candidates は 1、2、3 のいずれかです');
if(args.audio&&args.count!==undefined)throw Error('--audio は --count と同時に指定できません');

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

// Compare all guides with the same keyword extractor and dictionary.
function topicExtractor(){
  if(path.resolve(args.guide)===local('bunsetsu.js')&&path.resolve(args.data)===local('bunsetsu-data.js')){
    return {topicWords:guide.topicWords,segment:guide.segment,links:self.kanaPhrases[3]};
  }
  const context=vm.createContext({self:{},atob});
  for(const file of ['bunsetsu.js','bunsetsu-data.js']){
    vm.runInContext(fs.readFileSync(local(file),'utf8'),context,{filename:file});
  }
  const data=context.self.kanaPhrases;
  const reference=context.readBunsetsu(data);
  return {topicWords:reference.topicWords,segment:reference.segment,links:data[3]};
}
async function main(){
  const extractor=topicExtractor();
  if(args.audio){
    global.location=new URL('http://localhost/story.js');
    global.fetch=async url=>new Response(fs.readFileSync(local(url.split('?')[0])));
    vm.runInThisContext(fs.readFileSync(local('voice/voice.js'),'utf8'),{filename:'voice/voice.js'});
    await self.prepareVoice();
  }
  sample(extractor);
}
function sample(extractor){
  // Use a single stream across all prompts. Keep the order stable across versions.
  Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)+.5)/4294967296;
  const prompts=['ふたりのわかいしんし','ねこはまどのそとを','おじいさんはやまへ','おなかがすいたので、',
    'きょうは','むかしむかし、あるところに','そこにはだれもいません。','ゆうべからずっと、'];
  const stories=[],generation=[],synthesis=[],parts=[];
  for(const prompt of args.audio?prompts.slice(0,1):prompts){
    if([...prompt].some(c=>!model.ids.has(c)))throw Error('モデルの辞書にない文字を含む入力 '+prompt);
    const next=narrator(model,prompt,guide,{candidates});
    const sentences=[];
    stories.push(sentences);
    let duration=0;
    function take(){
      const start=performance.now(),part=next();
      if(args.audio){
        const length=1000*part.wave.length/part.rate;
        parts.push({length,elapsed:performance.now()-start});
        duration+=length;
      }
      return part;
    }
    // Include an unfinished prompt in the first sentence, even if the narrator
    // returns the prompt and its continuation as separate audio parts.
    let text=take().text.slice(prompt.lastIndexOf('。')+1);
    console.log('【'+prompt+'】');
    for(let i=0;args.audio?duration<300000:i<count;i++){
      let gen=0,synth=0;
      while(!text.endsWith('。')&&text.length<1000){
        const part=take();
        text+=part.text;
        gen+=part.generationMs;
        synth+=part.synthesisMs;
      }
      generation.push(gen);
      if(args.audio)synthesis.push(synth);
      sentences.push(text);
      if(args.all||i<2)console.log(text);
      text='';
    }
  }
  report(stories,generation,synthesis,parts,extractor);
}
function report(stories,generation,synthesis,parts,extractor){
  const texts=stories.flat();
  const lengths=texts.map(t=>t.length).sort((a,b)=>a-b);
  const n=texts.length,average=lengths.reduce((a,b)=>a+b)/n;
  const {top,endings,continued,related,transitions,runs,objectRepeats,topicRepeats}=quality(stories,extractor);
  console.log('\n乱数シード %s　%d入力 × %d文 ＝ %d文　候補数の上限 %d',args.seed,stories.length,stories[0].length,n,candidates);
  console.log('句読点込みで平均 %s字、中央値 %s字、最長 %d字',average.toFixed(2),
    (lengths[Math.floor((n-1)/2)]+lengths[Math.floor(n/2)])/2,lengths.at(-1));
  console.log('8字未満 %d文、55字超 %d文、読点で区切ると32字超の部分を含むもの %d文',
    lengths.filter(l=>l<8).length,lengths.filter(l=>l>55).length,
    texts.filter(t=>t.split('、').some(part=>part.length>32)).length);
  const incomplete=texts.filter(t=>!t.endsWith('。')).length;
  if(incomplete)console.log('上限に達して句点で終わらなかったもの %d文',incomplete);
  console.log('同文の再出現 %d回、文中で同じ4字以上が再登場 %d文',
    n-new Set(texts).size,texts.filter(t=>/(.{4}).*\1/u.test(t)).length);
  console.log('丁寧な語尾 %d文、句点を除く末尾3字は %d種類',
    texts.filter(t=>/(です|ます|でした|ました|ません|でしょう)。$/.test(t)).length,endings);
  console.log('多い語尾　'+top.map(([tail,num])=>tail+'。 '+num+'文').join('　'));
  const percent=(hits,total)=>total?(100*hits/total).toFixed(1)+'%':'対象なし';
  console.log('句点で終わった文に占める最多語尾 %s、上位5種類 %s',
    percent(top[0]?.[1]||0,n-incomplete),percent(top.reduce((s,[,num])=>s+num,0),n-incomplete));
  console.log('直近3文と話題語が一致 %d/%d文（%s）、関連語も含むと %d/%d文（%s）。意味のつながりは判定しません。',
    continued,transitions,percent(continued,transitions),continued+related,transitions,percent(continued+related,transitions));
  if(runs.length)console.log('隣の文と話題語か関連語でつながる区間 %d件、平均%s文、最長%d文',
    runs.length,(runs.reduce((a,b)=>a+b,0)/runs.length).toFixed(2),Math.max(...runs));
  console.log('同じ節で助詞が重なる要確認候補　「を」%d文（%s）、「は」%d文（%s）。自然な用例も含みます。',
    objectRepeats,percent(objectRepeats,n),topicRepeats,percent(topicRepeats,n));
  console.log('入力の読み上げを除く1文あたりの生成 %s',timing(generation));
  if(args.audio){
    const {duration,stalls,wait}=playback(parts);
    console.log('入力の読み上げを除く1文あたりの音声合成 %s',timing(synthesis));
    console.log('入力を含む音声 %s秒、合成開始から最初の音声まで %s秒', (duration/1000).toFixed(2),(parts[0].elapsed/1000).toFixed(3));
    console.log('最初の5分間の推定待ち %d回、合計 %s秒（Node.jsで1件先読み、初期化や端末の再生処理を除く）',stalls,(wait/1000).toFixed(3));
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
