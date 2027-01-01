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

function narrator(model,seed,guide,{candidates=2}={}){
  const {chars,ids,predict,append}=model;
  let select=guide?.(model,seed);
  let tokens=[...seed].map(ch=>ids.get(ch));
  let carry='',input=seed;
  function unguided(scores,last){
    const start=chars[last]==='。';
    let best=-Infinity,id=0;
    for(let i=0;i<chars.length;i++){
      if(start&&!/[あ-ちつ-もやゆよら-ろわん]/u.test(chars[i]))continue;
      const score=scores[i]-0.72*Math.log(-Math.log(Math.random()));
      if(score>best){best=score;id=i}
    }
    return id;
  }
  function draft(choose){
    const history=tokens.slice();
    let text=carry,logProb=0,n=0;
    for(let remaining=1000-text.length;remaining>0&&!text.endsWith('。');remaining--){
      if(text.length>=224&&text.length%32===0&&!self.fitsVoice(text))break;
      const scores=predict(history);
      const id=choose?choose(scores):unguided(scores,history.at(-1));
      if(choose?.quality){
        let max=-Infinity,sum=0;
        for(let i=0;i<chars.length;i++)max=Math.max(max,scores[i]);
        for(let i=0;i<chars.length;i++)sum+=Math.exp(scores[i]-max);
        logProb+=scores[id]-max-Math.log(sum);
      }
      n++;
      append(history,id);
      text+=chars[id];
      // A completed prompt may only need punctuation. Keep that stop in
      // the history, then generate the first speakable sentence.
      if(text.endsWith('。')&&!/[ぁ-ゖ]/.test(text))text='';
    }
    return {history,choose,text,score:logProb/Math.max(1,n)+(choose?.quality?.()??0)};
  }
  let budget=Infinity;
  return ()=>{
    const start=performance.now();
    if(!input&&!carry.endsWith('。')){
      // A fork owns its word history, topics and Transformer tokens. Only
      // synthesize the winner. Avoid extra work if playback may catch up.
      const count=select?.fork&&!carry?candidates:1;
      let best;
      for(let i=0;i<count;i++){
        const candidate=draft(count>1?select.fork():select);
        if(!best||candidate.score>best.score)best=candidate;
        if(!candidate.text.endsWith('。')||performance.now()-start>budget/(i+2)*(i+1))break;
      }
      tokens=best.history;
      select=best.choose;
      carry=best.text;
    }
    const ready=performance.now();
    const part=self.voicePart(input||carry);
    part.generationMs=ready-start;
    part.synthesisMs=performance.now()-ready;
    if(part.wave)budget=Math.max(0,part.wave.length/part.rate*900-part.synthesisMs);
    if(input){
      part.seed=true;
      input=input.slice(part.text.length);
    }else carry=carry.slice(part.text.length);
    return part;
  };
}

if(typeof document==='undefined'){
  importScripts('./transformer.js','./voice/voice.js?v=room1','./bunsetsu.js','./bunsetsu-data.js');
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
