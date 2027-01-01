// Offline end-to-end check for the scripts and assets delivered by Pages.
const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const path=require('node:path');
process.chdir(path.join(__dirname,'..'));
global.self=global;
global.location=new URL('http://localhost/story.js');
global.importScripts=(...files)=>{
  for(const file of files){
    const name=file.split('?')[0];
    vm.runInThisContext(fs.readFileSync(name,'utf8'),{filename:name});
  }
};
global.fetch=async url=>new Response(fs.readFileSync(url.split('?')[0]));
let packet,seed=42;
Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)+.5)/4294967296;
global.postMessage=data=>{packet=data};
importScripts('./story.js');
function checkContext(){
  const chars=[...'、。あいうえ'],ids=new Map(chars.map((c,i)=>[c,i]));
  const model={chars,ids},scores=new Float64Array(chars.length);
  const encode=bytes=>Buffer.from(bytes).toString('base64');
  // "いい" has two equally frequent successors. Only "え。" is also
  // attested after "ああ いい". "ああ" is the only attested opener.
  const words=encode([2,130,48,0,0, 3,131,48,2,0, 2,0,48,3,0,48,
                      4,129,48,0,0, 5,129,48,0,0]);
  const context=encode([49,0,0,0, 1,0,0,0, 1,0, 3,0,48]);
  const guide=readBunsetsu([chars.join(''),words,context]);
  const pairs=readBunsetsu([chars.join(''),words]);
  const random=Math.random;
  try{
    Math.random=()=>.5;
    assert.equal(chars[pairs(model,'ああいい')(scores)],'う');
    const select=guide(model,'ああいい');
    assert.equal(chars[select(scores)],'え');
    assert.equal(chars[select(scores)],'。');
    assert.equal(chars[select(scores)],'あ');
    assert.equal(chars[guide(model,'う。')(scores)],'あ');
    assert.throws(()=>readBunsetsu([chars.join(''),words,encode([0,0])]),/context/);
  }finally{Math.random=random}
}
function checkTopics(guide,model){
  assert.deepEqual(guide.segment('おなかがすいたので、'),['おなかが','すいた','ので、']);
  assert.deepEqual(guide.segment('いいてんきです'),['いい','てんき','です']);
  assert.deepEqual(guide.topicWords('ねこはまどのそとをみた。'),['ねこ','まど','そと']);
  assert.ok(self.kanaPhrases[3]['ねこ'].includes('ねずみ'));
  const random=Math.random;
  try{
    // Force a topical opening when eligible. After two sentences a
    // completely unrelated opener must be available again.
    Math.random=()=>.1;
    const scores=new Float64Array(model.end+1);
    scores[model.ids.get('そ')]=100;
    const initial=seed=>model.chars[guide(model,seed)(scores)];
    assert.equal(initial('ねこはいた。'),'ね');
    assert.equal(initial('ねこはいた。あ。'),'ね');
    assert.equal(initial('ねこはいた。あ。あ。'),'そ');
    assert.equal(initial('ねこはいた。あ。いぬがいた。'),'い');
    const original=guide(model,'ねこはまどのそ');
    const clone=original.fork();
    for(let i=0;i<80;i++)assert.equal(original(scores),clone(scores));
  }finally{Math.random=random}
}
function checkDrafts(){
  const chars=[...'あいう。'],ids=new Map(chars.map((ch,i)=>[ch,i]));
  let attempts=0;
  const seen=[],spoken=[],speak=self.voicePart;
  const model={chars,ids,append:(tokens,id)=>tokens.push(id),predict(tokens){
    seen.push(tokens.join(''));
    return [0,0,0,0];
  }};
  // First choose the second draft, then the first. Neither rejected draft
  // must enter the next sentence's history or reach the synthesizer.
  function branch(){
    const index=attempts++,preferred=index===1||index===2;
    let pos=0;
    const select=()=>pos++?3:preferred?2:1;
    select.quality=()=>Number(preferred);
    select.fork=branch;
    return select;
  }
  try{
    self.voicePart=text=>{spoken.push(text);return {text}};
    const next=narrator(model,'あ',()=>({fork:branch}));
    assert.ok(next().seed);
    assert.equal(next().text,'う。');
    assert.equal(next().text,'う。');
    assert.deepEqual(seen,['0','01','0','02','023','0232','023','0231']);
    assert.deepEqual(spoken,['あ','う。','う。']);
  }finally{self.voicePart=speak}
}
async function smoke(){
  checkContext();
  checkDrafts();
  const file=process.argv[2]||'transformer.bin';
  const buffer=Uint8Array.from(fs.readFileSync(file)).buffer;
  const model=readModel(buffer);
  const guide=readBunsetsu(self.kanaPhrases);
  checkTopics(guide,model);
  const html=fs.readFileSync('index.html','utf8');
  const openings=vm.runInNewContext(html.match(/const openings=(\[[\s\S]*?\]);/)[1]);
  for(const text of openings){
    assert.ok(text.length<=256&&[...text].every(c=>model.ids.has(c)),text);
    assert.ok(guide.segment(text).join('')===text);
  }
  assert.equal(guide({chars:['あ']},'あ'),null);
  // A word boundary in the seed should use observed pairs. The scores here
  // deliberately prefer a character absent from the observed successors.
  const scores=new Float64Array(model.end+1);
  scores[model.ids.get('ぴ')]=100;
  const after=guide(model,'ねこはまどのそとを');
  assert.notEqual(model.chars[after(scores)],'ぴ');
  const question=guide(model,'どうしたんですか');
  assert.equal(model.chars[question(scores)],'。');
  assert.notEqual(model.chars[question(scores)],'。');
  const forced={...model,predict:tokens=>{
    const values=new Float64Array(model.end+1);
    values[model.ids.get(tokens.at(-1)===model.ids.get('ん')?'を':'。')]=100;
    return values;
  }};
  const draw=narrator(forced,'ほん');
  const speak=self.voicePart;
  self.voicePart=text=>({text});
  assert.equal(draw().text,'ほん');
  assert.equal(draw().text,'を。');
  self.voicePart=speak;
  for(const input of ['ふたりのわかいしんし','ねこはまどのそとを','おじいさんはやまへ','おなかがすいたので、','なにを','あ。','あ','っ','ー','あ'.repeat(256)]){
    const select=guide(model,input);
    assert.ok(select);
    for(let i=0;i<180;i++){
      const id=select(new Float64Array(model.end+1));
      assert.ok(Number.isInteger(id)&&id>=0&&id<model.end);
    }
  }
  for(const input of ['ふたりのわかいしんし','どうしたんですか','いいてんきです']){
    for(let i=0;i<4;i++){
      packet=null;
      await self.onmessage({data:i?null:{buffer,seed:input}});
      assert.ok(packet&&!packet.error,packet?.error);
      assert.ok(packet.generationMs>=0&&packet.synthesisMs>=0);
      assert.equal(packet.rate,24000);
      assert.ok(packet.wave.length&&packet.wave.every(Number.isFinite)&&packet.wave.some(v=>v!==0));
      if(!i)assert.equal(packet.text,input);
      else assert.match(packet.text,/^[ぁ-ゖー、]*[ぁ-ゖ][ぁ-ゖー。、]*$/u);
      console.log(packet.text,packet.wave.length);
    }
  }
  for(const text of openings){
    const part=self.voicePart(text);
    assert.equal(part.text,text);
    assert.ok(part.wave.length>0);
  }
}
smoke().catch(error=>{console.error(error);process.exitCode=1});
