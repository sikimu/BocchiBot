'use strict';
function readModel(buffer){
  let chars,end,ids,predict;
  const view=new DataView(buffer),decode=(pos,len)=>new TextDecoder().decode(new Uint8Array(buffer,pos,len));
  if(decode(0,4)!=='TRF2')throw Error();
  const n=view.getUint32(4,true),meta=JSON.parse(decode(8,n));
  chars=[...meta.chars];const H=meta.h,layers=meta.layers===undefined?1:meta.layers;end=chars.length;
  ids=new Map(chars.map((ch,i)=>[ch,i]));
  let offset=8+n;
  if(![192,256].includes(H)||![1,2].includes(layers)||meta.context!==256||!end||!/^[ぁ-ゖー。、]+$/u.test(meta.chars)||ids.size!==end||
    offset+4*(2*(end+1)*H+layers*12*H*H)!==buffer.byteLength)throw Error();
  function take(size){
    return Float32Array.from({length:size},()=>{
      const x=view.getFloat32(offset,true);offset+=4;
      if(!Number.isFinite(x))throw Error();
      return x;
    });
  }
  predict=transformer(H,end,take,meta.context,layers);
  // Avoid recomputing the entire second-layer cache on every new character.
  function append(tokens,id){
    tokens.push(id);
    if(tokens.length>meta.context)tokens.splice(0,layers===2?64:1);
  }
  return {chars,ids,predict,end,append,layers};
}

function narrator(model,seed,guide){
  const {chars,ids,predict,append}=model;
  const select=guide?.(model,seed);
  const tokens=[...seed].map(ch=>ids.get(ch));
  let carry='',input=seed;
  function draw(){
    const scores=predict(tokens);
    if(select){
      const id=select(scores);
      append(tokens,id);
      return chars[id];
    }
    const start=chars[tokens[tokens.length-1]]==='。';
    let best=-Infinity,id=0;
    for(let i=0;i<chars.length;i++){
      if(start&&!/[あ-ちつ-もやゆよら-ろわん]/u.test(chars[i]))continue;
      const score=scores[i]-0.72*Math.log(-Math.log(Math.random()));
      if(score>best){best=score;id=i}
    }
    append(tokens,id);
    return chars[id];
  }
  return ()=>{
    if(input){
      const part=self.voicePart(input);
      input=input.slice(part.text.length);
      return {...part,seed:true};
    }
    // Already drawn carry is in tokens. Never feed it a second time.
    // A complete prompt may need only a full stop. Keep that stop in
    // the model history and continue to the next speakable sentence.
    for(let remaining=1000-carry.length;remaining>0&&!carry.endsWith('。');remaining--){
      if(carry.length>=224&&carry.length%32===0&&!self.fitsVoice(carry))break;
      carry+=draw();
      if(carry.endsWith('。')&&!/[ぁ-ゖ]/.test(carry))carry='';
    }
    const part=self.voicePart(carry);
    carry=carry.slice(part.text.length);
    return part;
  };
}

if(typeof document==='undefined'){
  importScripts('./transformer.js','./voice/voice.js?v=10.1','./bunsetsu.js','./bunsetsu-data.js');
  const guide=readBunsetsu(self.kanaPhrases);
  let next;
  self.onmessage=async({data})=>{
    try{
      if(data){
        await self.prepareVoice();
        next=narrator(readModel(data.buffer),data.seed,guide);
      }
      const part=next();
      self.postMessage(part,[part.wave.buffer]);
    }catch(error){self.postMessage({error:error.message})}
  };
}
