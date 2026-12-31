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

function narrator({chars,ids,predict},seed){
  const tokens=[...seed].map(ch=>ids.get(ch));
  let carry='',input=seed;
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
    if(input){
      const part=self.voicePart(input);
      input=input.slice(part.text.length);
      return {...part,seed:true};
    }
    // Already drawn carry is in tokens. Never feed it a second time.
    while(!carry.endsWith('。')){
      if(carry.length>=224&&carry.length%32===0&&!self.fitsVoice(carry))break;
      carry+=draw(!carry);
      if(carry.length>=1000)break; // fail-safe for unreadable sequences
    }
    const part=self.voicePart(carry);
    carry=carry.slice(part.text.length);
    return part;
  };
}

if(typeof document==='undefined'){
  importScripts('./transformer.js','./voice/voice.js?v=10.1');
  let next;
  self.onmessage=async({data})=>{
    try{
      if(data){
        await self.prepareVoice();
        next=narrator(readModel(data.buffer),data.seed);
      }
      const part=next();
      self.postMessage(part,[part.wave.buffer]);
    }catch(error){self.postMessage({error:error.message})}
  };
}
