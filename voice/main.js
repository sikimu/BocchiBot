// chibi-runtime 0.6.0 and chibi-runtime-lexibit 0.1.1, Apache-2.0
import { Speaker,layer1 } from 'chibi-runtime/tts';
import { place,relaxed } from '../node_modules/chibi-runtime/js/load.mjs';
import * as normal from '../node_modules/chibi-runtime/dist/tts/web/simd/chibi_tts.js';
import * as fast from '../node_modules/chibi-runtime/dist/tts/web/relaxed/chibi_tts.js';
import {createYomi} from '../node_modules/chibi-runtime-lexibit/runtime/lexibit.mjs';
import {lexibitToLayer1} from '../node_modules/chibi-runtime-lexibit/runtime/bridge.mjs';
let engine;
self.prepareVoice=async files=>{
  if(engine)return;
  async function bytes(name){
    if(files)return new Uint8Array(await files[name].arrayBuffer());
    const response=await fetch('./voice/'+name+(['dictionary.lyx','lexibit-yomi-standard.lbq'].includes(name)?'?v=10.1':''));
    if(!response.ok)throw Error(name);
    return new Uint8Array(await response.arrayBuffer());
  }
  async function start(module,name){
    await module.default({module_or_path:await bytes(name)});
    return module;
  }
  const [tts,weights,wasm,dictionary,model]=await Promise.all([
    relaxed?start(fast,'relaxed.wasm').catch(()=>start(normal,'tts.wasm')):start(normal,'tts.wasm'),
    bytes('tts.gguf'),bytes('lexibit.wasm'),bytes('dictionary.lyx'),bytes('lexibit-yomi-standard.lbq')
  ]);
  place(tts,weights);
  const yomi=await createYomi({wasm,dictionary,model});
  const reader={read_layer1(sentence){
    const reading=yomi.read(sentence);
    // In a longer sentence the reader often stresses カ in 読みかけの本.
    // Keep the modifier level and let 本 carry its own accent.
    if(sentence.includes('読みかけの本')){
      for(const phrase of reading.phrases){
        if(phrase.reading==='ヨミカケノ'&&sentence.startsWith('読みかけの本',phrase.start))phrase.accent=0;
      }
    }
    const {symbols,pitch}=lexibitToLayer1(reading,sentence,layer1);
    return symbols?.length?{symbols,pitch}:{symbols:[],pitch:[]};
  }};
  engine=new Speaker(tts.Synthesizer.from_reserved(),reader);
  if(!engine.voices.includes('mio'))throw Error('mio');
};

// Guide only the reader. The speaker keeps the kana sentence for splitting,
// duration callbacks and mark offsets. Never mutate another call's reader.
function guided(sentence,guide){
  if(!guide)return sentence;
  // Keep the initial や from joining the preceding phrase (店の前にや…).
  return (guide(sentence)??sentence).replace(/やきたてのぱん/g,'焼きたてのパン')
    .replace(/よみかけのほん/g,'読みかけの本');
}
function synthesize(text,timing,guide){
  if(!/[ぁ-ゖ]/.test(text))throw Error('silent');
  let offset=0,elapsed=0;
  const marks=[];
  const speaker=guide?new Speaker(engine.synthesizer,{
    read_layer1:s=>engine.reader.read_layer1(guided(s,guide))
  }):engine;
  const {audio:wave,sampleRate:rate}=speaker.speak(text,{
    voice:'mio',
    durations({sentence,symbols,frames}){
      if(timing)frames=timing(sentence,symbols,frames,engine.frameMs);
      // Time each mora from its first phone, including the pauses before it.
      const starts=[];
      let start=null;
      for(let i=0;i<symbols.length;i++){
        const s=symbols[i];
        if(!['<bos>','<eos>','<sp>','_','?','!'].includes(s)){
          start??=elapsed;
          if(/^(?:[aeiouAEIOU]|N|cl)$/.test(s)){
            starts.push(start);
            start=null;
          }
        }
        elapsed+=frames[i]*engine.frameMs/1000;
      }
      const kana=[...sentence.matchAll(/[ぁ-ゖー][ゃゅょぁぃぅぇぉ]?/gu)];
      // Yomi can normalize a spelling, so match positions within each utterance.
      for(let i=0;i<kana.length&&starts.length;i++){
        marks.push([offset+kana[i].index,starts[Math.floor(i*starts.length/kana.length)]]);
      }
      offset+=sentence.length;
      return frames;
    }
  });
  return {wave,rate,marks};
};

// The pinned GGUF allows 512 tokens (runtime reserves 12) and 3000 frames.
// Inspect the unsplit phoneme stream. Cache the most recent reading across
// generation and playback checks. Avoid the runtime's recursive auto-split.
let checked='',size=0;
function tokenCount(text,guide){
  const s=text.replace(/ゎ/g,'わ');
  const input=guided(/[。、]$/.test(s)?s:s+'。',guide);
  if(input===checked)return size;
  let layer=engine.reader.read_layer1(input);
  if(typeof layer==='string')layer=JSON.parse(layer);
  checked=input;
  size=layer.too_long?Infinity:layer.symbols.length;
  return size;
}
self.fitsVoice=(text,guide)=>tokenCount(text,guide)<=engine.maxTokens-12;
self.voicePart=(text,timing,guide)=>{
  let end=text.length;
  while(end>0){
    // In this kana-only input each character gives at most a few symbols.
    // For longer inputs, estimate a fitting prefix, then verify before speaking.
    if(end>=128){
      const count=tokenCount(text.slice(0,end),guide);
      if(count>engine.maxTokens-12){
        end=Number.isFinite(count)?Math.floor(end*(engine.maxTokens-12)/count):Math.floor(end/2);
        const comma=text.lastIndexOf('、',end-1);
        if(comma>0)end=comma+1;
        continue;
      }
    }
    if(end<text.length){
      const comma=text.lastIndexOf('、',end-1);
      if(comma>0)end=comma+1;
      while(end>1&&/[ゃゅょっーゎ。、]/.test(text[end]))end--;
    }
    const part=text.slice(0,end);
    try{
      const result=synthesize(part.replace(/ゎ/g,'わ'),timing,guide);
      if(!result.wave.some(x=>Math.abs(x)>.001))throw Error('silent');
      return {...result,text:part};
    }catch(e){
      if(end<=1||!/max_frames|too long|split the text/i.test(e.message))throw e;
      // Duration is predicted from the actual reading, not character count.
      const comma=text.lastIndexOf('、',end-2);
      end=comma>0?comma+1:Math.floor(end*.85);
    }
  }
  throw Error('silent');
};
