'use strict';
importScripts('./rank/rank.js','./voice/voice.js?v=room2','./rank/prosody.js');
let draw,timing,ratio,calm,guided,carry='';
self.onmessage=async({data})=>{
  try{
    let number;
    if(data){
      const {seed,mode}=data;
      guided=['flex','long'].includes(mode);
      calm=data.delivery==='calm';
      timing=calm?calmTiming:data.delivery==='gentle'?gentleTiming:
        data.delivery==='story'?storyTiming:undefined;
      ratio=guided&&data.tone==='warm' ? .89 : guided&&data.tone==='deep' ? .84 : null;
      if(ratio)timing=registerTiming(timing,ratio);
      importScripts('./bunsetsu-data.js','./rank/packed.js','./rank/plan.js','./rank/flow.js','./rank/topic-data.js','./rank/scene.js');
      if(mode==='flex')importScripts('./rank/garden.js','./rank/town.js','./rank/home.js','./rank/journey.js','./rank/production.js', './rank/paths.js',
        './rank/phrasing-data.js','./rank/phrasing.js');
      importScripts('./rank/long.js');
      const dict=packedDictionary(self.kanaPhrases);
      self.kanaPhrases=null;
      number=mode==='flex'?LongForm.chooseNumber(dict,seed,data.number,data):data.number;
      const rng=Narration.random(number);
      draw=mode==='flex'?LongForm.flexible(dict,seed,rng):
        mode==='long'?LongForm.generator(dict,seed,rng):
        mode==='scene'?Scene.generator(dict,seed,rng):
        mode==='flow'?Flow.generator(dict,seed,rng):
        mode==='base'?Rank.engine(dict).generator(seed,null,rng):
        Narration.planner(dict).generator(seed,mode==='plan'?3:1,rng);
      // Speak the short prompt in the same breath as its continuation.
      carry=seed;
      await self.prepareVoice();
    }
    if(!carry||((guided||carry.length<64)&&!carry.endsWith('。'))){
      for(let i=0;i<128;i++){
        carry+=draw();
        if(carry.endsWith('。')){
          if(/[ぁ-ゖ]/.test(carry))break;
          carry='';
        }
      }
    }
    const detail=draw.describe?.(carry);
    const cue=calm?detail?.cue:null;
    const voice=voiceWithPhones(detail?.reading??carry,cue?dialogueTiming(timing,cue):timing,detail?.guide);
    // Remember the selected cadence for the next automatically drawn sentence.
    const part=calm||ratio?storyCadence(voice,ratio,calm,cue):
      timing===storyTiming&&!detail?.guide?storyCadence(voice):voice;
    // Kana substitutions preserve character offsets even for split audio.
    if(data?.mode==='flex')part.number=number;
    if(detail?.subject)part.subject=detail.subject;
    if(detail?.shop)part.shop=detail.shop;
    if(detail){
      part.reading=detail.guide?.(part.text)??part.text;
      let length=part.text.length;
      part.units=[];
      for(const word of detail.parts){
        if(length<=0)break;
        part.units.push(word.slice(0,length));
        length-=word.length;
      }
    }
    part.text=carry.slice(0,part.text.length);
    if(detail?.kanaDisplay)part.kanaDisplay=detail.kanaDisplay(part.text);
    if(detail?.display)part.display=detail.display(part.text);
    carry=carry.slice(part.text.length);
    self.postMessage(part,[part.wave.buffer]);
  }catch(e){self.postMessage({error:e.message})}
};
