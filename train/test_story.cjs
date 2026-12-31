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
async function smoke(){
  const file=process.argv[2]||'transformer.bin';
  const buffer=Uint8Array.from(fs.readFileSync(file)).buffer;
  const model=readModel(buffer);
  const guide=readBunsetsu(self.kanaPhrases);
  assert.equal(guide({chars:['あ']},'あ'),null);
  // A word boundary in the seed should use observed pairs. The scores here
  // deliberately prefer a character absent from the observed successors.
  const scores=new Float64Array(model.end+1);
  scores[model.ids.get('ぴ')]=100;
  const after=guide(model,'ねこはまどのそとを');
  assert.notEqual(model.chars[after(scores)],'ぴ');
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
  const input='ふたりのわかいしんし';
  for(let i=0;i<4;i++){
    packet=null;
    await self.onmessage({data:i?null:{buffer,seed:input}});
    assert.ok(packet&&!packet.error,packet?.error);
    assert.equal(packet.rate,24000);
    assert.ok(packet.wave.length&&packet.wave.every(Number.isFinite)&&packet.wave.some(v=>v!==0));
    if(!i)assert.equal(packet.text,input);
    else assert.match(packet.text,/^[ぁ-ゖー。、]+$/u);
    console.log(packet.text,packet.wave.length);
  }
}
smoke().catch(error=>{console.error(error);process.exitCode=1});
