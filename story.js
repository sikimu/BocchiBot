'use strict';
function readModel(buffer){
  let chars,end,ids,predict;
  const view=new DataView(buffer),decode=(pos,len)=>new TextDecoder().decode(new Uint8Array(buffer,pos,len));
  if(decode(0,4)!=='TRF2')throw Error();
  const n=view.getUint32(4,true),meta=JSON.parse(decode(8,n));
  chars=[...meta.chars];const H=meta.h;end=chars.length;
  ids=new Map(chars.map((ch,i)=>[ch,i]));
  let offset=8+n;
  if(!Number.isInteger(H)||H!==256||meta.context!==256||!end||!/^[ぁ-ゖー。、]+$/u.test(meta.chars)||ids.size!==end||
    offset+4*(2*(end+1)*H+12*H*H)!==buffer.byteLength)throw Error();
  function take(size){
    return Float32Array.from({length:size},()=>{
      const x=view.getFloat32(offset,true);offset+=4;
      if(!Number.isFinite(x))throw Error();
      return x;
    });
  }
  predict=transformer(H,end,take,meta.context);
  return {chars,ids,predict,end};
}

// carry was already generated. It is already represented in the 256-character context.
function sentence(carry,draw){
  let text=carry;
  while(text.length<1000&&!text.endsWith('。'))text+=draw(!text);
  if(text.endsWith('。'))return [text,''];
  const cut=text.lastIndexOf('、')+1||1000;
  return [text.slice(0,cut),text.slice(cut)];
}
function narrator({chars,ids,predict},seed){
  const tokens=[...seed].map(ch=>ids.get(ch));
  let carry='',first=true;
  function draw(start){
    const scores=predict(tokens);
    let best=-Infinity,id=0;
    for(let i=0;i<chars.length;i++){
      if(start&&!/[あ-ちつ-もやゆよら-ろわん]/u.test(chars[i]))continue;
      const score=scores[i]-0.72*Math.log(-Math.log(Math.random()));
      if(score>best){best=score;id=i}
    }
    tokens.push(id);
    if(tokens.length>256)tokens.shift();
    return chars[id];
  }
  return ()=>{
    let text=seed;
    if(!first)[text,carry]=sentence(carry,draw);
    first=false;
    const reading=text.replace(/ゎ/g,'わ');
    const {wave,rate,plan}=self.kanaWave(reading);
    if(!wave.some(x=>Math.abs(x)>.001))throw Error('silent');
    // Match the synthesizer's mora timing to the original spelling.
    const marks=[];
    let i=0;
    for(const {k,t0} of plan.moras){
      while(i<text.length&&!reading.startsWith(k,i)&&
        !(k==='わ'&&text[i]==='は')&&!(k==='え'&&text[i]==='へ'))i++;
      if(i>=text.length)break;
      marks.push([i,t0]);
      i+=k.length;
    }
    return {text,wave,rate,marks};
  };
}

if(typeof document==='undefined'){
  self.window=self;
  importScripts('./transformer.js','./voice/voice.js?v=4');
  let next;
  self.onmessage=({data})=>{
    try{
      if(data)next=narrator(readModel(data.buffer),data.seed);
      const part=next();
      self.postMessage(part,[part.wave.buffer]);
    }catch(error){self.postMessage({error:error.message})}
  };
}
