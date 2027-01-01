'use strict';
// Leave the break to the silence token. The voice already lengthens the
// vowel before a comma or full stop. Keep short vowels and long-vowel
// pairs intact, gently compressing only the excess at the very end.
function finalVowel(symbols,i){
  return /^[aeiou]$/.test(symbols[i])&&
    (symbols[i+1]==='_'||symbols[i+1]==='<eos>');
}
// Modify the model's phone durations before synthesis. Keep zero-length
// separators silent and retain the original consonants and pitch accents.
function storyTiming(sentence,symbols,frames,frameMs){
  const out=frames.slice();
  const ms=value=>Math.round(value/frameMs);
  const end=sentence.endsWith('。');
  let start=0;
  for(let i=0;i<symbols.length;i++){
    const symbol=symbols[i];
    if(symbol!=='_'&&symbol!=='<eos>')continue;
    const last=symbol==='<eos>'||symbols[i+1]==='<eos>';
    const vowels=[];
    for(let j=start;j<i;j++)if(/^(?:[aeiou]|N)$/.test(symbols[j])&&frames[j])vowels.push(j);
    const n=vowels.length;
    // Carry rounding error across a breath.
    let remainder=0;
    for(let k=0;k<n;k++){
      const j=vowels[k],distance=n-1-k;
      if(finalVowel(symbols,j)){
        const duration=frames[j]*frameMs;
        if(duration>140)out[j]=ms(Math.min(190,140+.3*(duration-140)));
        continue;
      }
      const stretch=distance<3&&last&&end ? [.06,.08,.06][distance] :
        distance===0 ? .1 : k<2 ? .09 : n>14 ? .035 : .055;
      const fractional=frames[j]*stretch+remainder;
      const extra=Math.round(fractional);
      out[j]+=extra;
      remainder=fractional-extra;
    }
    if(symbol==='<eos>'&&end){
      // The next utterance already has around 130 ms of lead-in.
      out[i]=Math.max(out[i],ms(sentence.length>32?540:sentence.length<17?405:480));
    }else if(!last&&frames[i]){
      const target=ms(n<7?260:n>14?390:325);
      out[i]=Math.round(.35*frames[i]+.65*target);
    }
    start=i+1;
  }
  return out;
}
// Slow the articulation before synthesis. Keep the model's pitch, the
// reader's breaths and the sample rate. A frame is about 11 ms, so adding
// even one to a very brief stop can double its duration.
function gentleTiming(sentence,symbols,frames,frameMs){
  return pacedTiming(sentence,symbols,frames,frameMs,.135);
}
function pacedTiming(sentence,symbols,frames,frameMs,stretch){
  const out=storyTiming(sentence,symbols,frames,frameMs);
  let remainder=0;
  for(let i=0;i<out.length;i++){
    if(out[i]<4||finalVowel(symbols,i)||['<bos>','<eos>','<sp>','_','?','!'].includes(symbols[i]))continue;
    const extra=out[i]*stretch+remainder;
    const rounded=Math.round(extra);
    out[i]+=rounded;
    remainder=extra-rounded;
  }
  return out;
}
// A weak phrase boundary (<sp>) can have both a drawn-out vowel and a
// long pause. Ease them separately, leaving zero-duration boundaries alone.
function calmTiming(sentence,symbols,frames,frameMs){
  const out=pacedTiming(sentence,symbols,frames,frameMs,.085);
  const ms=value=>Math.round(value/frameMs);
  for(let i=0;i<out.length;i++){
    const p=symbols[i],duration=out[i]*frameMs;
    if(!out[i])continue;
    if(p==='<sp>'&&duration>110){
      out[i]=ms(Math.min(155,110+.28*(duration-110)));
    }else if(p==='_'&&symbols[i+1]!=='<eos>'&&duration>280){
      out[i]=ms(Math.min(365,280+.35*(duration-280)));
    }else if(p==='<eos>'&&sentence.endsWith('。')){
      // Space between statements includes the next voice's short lead-in.
      out[i]=Math.max(out[i],ms(sentence.length>32?700:sentence.length<17?500:600));
    }else if(/^[aeiou]$/.test(p)&&!finalVowel(symbols,i)){
      // A long vowel such as おお has two beats. Keep both phone slots
      // and give each more headroom than a single vowel.
      const pair=p===symbols[i-1]||p===symbols[i+1];
      const knee=pair?170:135;
      if(duration>knee)out[i]=ms(Math.min(knee+40,knee+.3*(duration-knee)));
    }
  }
  return out;
}
// Shorten the model's frame sequence by exactly the amount restored by
// resampling below. This keeps breaths, mora lengths and the listener's
// selected pace independent of the voice register.
function registerTiming(timing,ratio){
  return (sentence,symbols,frames,ms)=>{
    const src=timing?timing(sentence,symbols,frames,ms):frames;
    let remainder=0;
    return src.map(n=>{
      if(n===0)return 0;
      const target=n*ratio+remainder;
      const actual=Math.max(1,Math.round(target));
      remainder=target-actual;
      return actual;
    });
  };
}
// Read back the synthesizer's actual phone durations after the speed and
// register adjustments, including its pauses and split utterances.
function voiceWithPhones(input,timing,guide){
  const durations=[];
  const part=self.voicePart(input,(sentence,symbols,frames,ms)=>{
    const out=timing?timing(sentence,symbols,frames,ms):frames;
    for(let i=0;i<out.length;i++)if(out[i])durations.push([symbols[i],out[i]*ms/1000]);
    return out;
  },guide);
  // voicePart can retry with a shorter prefix. Only the final successful
  // calls contribute samples, so count back from the end of the buffer.
  let remaining=part.wave.length/part.rate;
  const phones=[];
  for(let i=durations.length-1;i>=0&&remaining>.5/part.rate;i--){
    const [symbol,seconds]=durations[i];
    remaining-=seconds;
    phones.push([symbol,Math.max(0,remaining)]);
  }
  part.phones=phones.reverse();
  return part;
}
// Ease the loudest syllables by at most 2.5 dB. Follow energy, not sample
// peaks, and release slowly so that soft speech and pauses never get boosted.
function softenLoudSyllables(wave,rate){
  const block=Math.max(1,Math.round(.01*rate));
  let gain=1;
  for(let i=0;i<wave.length;i+=block){
    const end=Math.min(wave.length,i+block);
    let sum=0;
    for(let j=i;j<end;j++)sum+=wave[j]*wave[j];
    const rms=Math.sqrt(sum/(end-i));
    const target=rms>.18?Math.max(.75,(.18/rms)**.45):1;
    const step=(target-gain)*(target<gain ? .45 : .07)/(end-i);
    for(let j=i;j<end;j++){
      gain+=step;
      wave[j]*=gain;
    }
  }
}
// Keep a reply close to its question. Let a delayed sound take an extra
// beat. Work on the silence token so the lips finish before the pause.
function dialogueTiming(timing,cue){
  return (sentence,symbols,frames,ms)=>{
    const out=timing(sentence,symbols,frames,ms);
    const end=symbols.lastIndexOf('<eos>');
    if(cue.question){
      let pauses=0;
      for(let i=0;i<end;i++){
        if(symbols[i]!=='_'||pauses++!==cue.pauseIndex)continue;
        out[i]=Math.min(out[i],Math.round(205/ms));
        // In 「…？」と、 avoid a second long pause a single mora later.
        if(symbols[i+1]==='t'&&symbols[i+2]==='o'&&symbols[i+3]==='_'){
          out[i+3]=Math.min(out[i+3],Math.round(110/ms));
        }
        break;
      }
    }
    if(end>=0&&sentence.endsWith('。')){
      if(cue.wait)out[end]+=Math.round(160/ms);
      else if(cue.reply)out[end]=Math.max(Math.round(310/ms),out[end]-Math.round(165/ms));
    }
    return out;
  };
}
// Let a statement settle over its final three morae. Keep questions open.
// Retain 24 kHz and remap both reading and mouth timestamps.
function storyCadence(part,ratio=null,calm=false,cue=null){
  const {wave,rate,marks,text}=part;
  if(!marks?.length||wave.length<4)return part;
  const falling=(calm||ratio==null)&&text.endsWith('。')&&!/(?:です|ます|ません|ました|でしょう|なの|だろう)か。$/.test(text);
  const last=marks.at(-1)[1]*rate;
  const start=Math.max(0,marks[Math.max(0,marks.length-3)][1]*rate,last-.40*rate);
  const span=Math.max(1,last+.15*rate-start);
  const minRate=calm?(ratio??1)*.982:(ratio??.94);
  const output=new Float32Array(Math.ceil(wave.length/minRate)+1);
  const aligned=[],phones=[];
  const cues=part.phones??[];
  const onset=cue?.from==null?Infinity:(marks.find(([i])=>i>=cue.from)?.[1]??Infinity)*rate;
  let release=Number.isFinite(onset)?(marks.find(([i])=>i>=cue.to)?.[1]??wave.length/rate)*rate:0;
  if(cue?.question){
    const breath=cues.filter(([s])=>s==='_')[cue.pauseIndex];
    if(breath&&breath[1]*rate>onset)release=Math.min(release,breath[1]*rate);
  }
  let pos=0,n=0;
  while(pos<wave.length){
    while(aligned.length<marks.length&&marks[aligned.length][1]*rate<=pos){
      aligned.push([marks[aligned.length][0],n/rate]);
    }
    while(phones.length<cues.length&&cues[phones.length][1]*rate<=pos){
      phones.push([cues[phones.length][0],n/rate]);
    }
    const t=falling?Math.min(1,Math.max(0,(pos-start)/span)):0;
    const ease=t*t*(3-2*t);
    // Cubic interpolation between samples, with a continuous rate change.
    const i=Math.floor(pos),f=pos-i;
    const b=wave[i],a=wave[i-1]??b,c=wave[i+1]??b,d=wave[i+2]??c;
    const y=b+.5*f*((c-a)+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)));
    output[n++]=Math.max(-1,Math.min(1,y*(1-.13*ease)));
    let speed=calm ? (ratio??1)*(1-.018*ease) : ratio??(.976-.033*ease);
    if(pos>onset&&pos<release){
      const left=(pos-onset)/rate,right=(release-pos)/rate;
      const blend=Math.min(1,left/.085,right/.075);
      const lift=cue.question ? .06*Math.max(0,1-right/.32) : 0;
      speed*=1+blend*(.018+lift);
    }
    pos+=speed;
  }
  while(aligned.length<marks.length)aligned.push([marks[aligned.length][0],n/rate]);
  const rendered=output.subarray(0,n);
  if(calm)softenLoudSyllables(rendered,rate);
  return {...part,wave:rendered,marks:aligned,phones};
}
if(typeof module!=='undefined')module.exports={storyTiming,gentleTiming,calmTiming,registerTiming,storyCadence,voiceWithPhones};
