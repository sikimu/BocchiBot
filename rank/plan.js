'use strict';
const Narration=(()=>{
  // A private random stream makes replay independent of audio buffering.
  function random(seed){
    let state=seed>>>0;
    return ()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  }
  function register(text){
    if(/(?:です|ます|でした|ました|ません|でしょう|ございます)(?:か|ね|よ)?。$/.test(text))return 1;
    if(/(?:だった|である|なのだ|だろう|だ|た|ない|いる|ある|する|なる|れる|くる|ゆく|いう)。$/.test(text))return -1;
    return 0;
  }
  const question=/(?:です|ます|でした|ました|でしょう)か$/;
  function describe(text){
    const stem=text.replace(/[。、]$/,'');
    const particle=stem.length>1&&'はがをにへ'.includes(stem.at(-1))?stem.at(-1):'';
    const topic=particle&&stem.length>=4&&!/^(?:わたし|じぶん|かれら|あなた|それら)/.test(stem)?
      stem.slice(0,-1):'';
    return {text,stem,topic,particle,style:register(text),end:text.endsWith('。'),comma:text.endsWith('、')};
  }
  function planner(dict,{prune=true}={}){
    const {words,ids,starts,following}=dict;
    const tags=[];
    const tag=id=>tags[id]??=describe(words[id]);
    function generator(seed,depth,rng){
      const previous=seed.slice(0,seed.lastIndexOf('。')+1);
      let style=register(previous),turn=0;
      const topics=new Map(),openings=[],endings=[],lengths=[];
      function begin(text=''){
        const target=lengths.at(-1)>23?15:lengths.at(-1)<15?25:20;
        return {text,h:[],clause:text.slice(text.lastIndexOf('、')+1),target,particles:''};
      }
      let state=begin(seed.slice(previous.length));
      for(let i=state.text.length;i&&state.h.length<12;){
        let start=Math.max(0,i-13);
        while(start<i&&!ids.has(state.text.slice(start,i)))start++;
        if(start===i)break;
        state.h.unshift(ids.get(state.text.slice(start,i)));
        i=start;
      }
      for(const id of state.h){
        const t=tag(id);
        state.particles=t.comma?'':state.particles+t.particle;
      }
      function finish(text){
        style=style||register(text);
        lengths.push(text.length-1);if(lengths.length>2)lengths.shift();
        endings.push(text.slice(-4));if(endings.length>4)endings.shift();
        ++turn;
        for(const [topic,seen] of topics)if(turn-seen>3)topics.delete(topic);
        state=begin();
      }
      function advance(s,id){
        const t=tag(id);
        return {text:s.text+t.text,h:s.h.concat(id).slice(-12),target:s.target,
          clause:t.comma?'':s.clause+t.stem,particles:t.comma?'':s.particles+t.particle};
      }
      function shape(s,id){
        const t=tag(id),h=s.h,n=s.text.length+t.stem.length;
        if(h.at(-1)===id||h.at(-2)===id&&h.at(-1)===h.at(-3))return -Infinity;
        let v=0;
        if(!s.text){
          if(t.stem==='と')v-=4;
          if(openings.includes(t.stem))v-=2.4;
        }
        if(h.includes(id)||t.stem.length>=3&&s.text.includes(t.stem))v-=2.8;
        if(t.particle&&s.particles.includes(t.particle))v-=t.particle==='に'?1.1:2.6;
        if(t.topic&&topics.has(t.topic)){
          const age=turn-topics.get(t.topic);
          v+=age===0?-2:age===1?-.4:.65;
        }
        if(t.end){
          if(n<8)v-=3;
          else v+=Math.min(3.6,(n-s.target)*.19+.8);
          if(t.style&&style)v+=style===t.style ? .8 : -4;
          if(t.style===1&&s.text.endsWith('と'))v-=.8;
          if(endings.includes((s.text+t.text).slice(-4)))v-=1.5;
          if(/[をはへ]$/.test(t.stem))v-=3;
        }else{
          if(n>=52)return -Infinity;
          if(style===-1&&/(?:ます|です|でした|ました)と、?$/.test(t.text))v-=2.4;
          if(n>s.target)v-=Math.min(3,(n-s.target)*.16);
          if(t.comma){
            const span=s.clause.length+t.stem.length;
            v+=span<6?-2.2:Math.min(1.5,(span-10)*.15);
          }else if(s.clause.length>17)v-=.65;
        }
        return v;
      }
      function choices(s,width){
        const h=s.h;
        let list=s.text?following(h.at(-1),h.at(-2)):starts;
        if(question.test(s.text)&&list.length<2)return [];
        if(!list.length&&s.text.endsWith('、'))list=starts;
        if(!list.length)return [];
        const best=list[0][1],ranked=[];
        for(const [id,n] of list){
          const score=.85*Math.log(n/best)+shape(s,id);
          if(Number.isFinite(score))ranked.push({id,score});
        }
        ranked.sort((a,b)=>b.score-a.score||a.id-b.id);
        return ranked.slice(0,width);
      }
      // Evaluate two more units, without sampling or changing committed
      // memory. Replan after every draw; sentence boundaries stop the search.
      function value(s,id,remaining){
        const t=tag(id);
        if(t.end)return 0;
        if(!remaining){
          if(dict.hasNext?dict.hasNext(id):following(id,s.h.at(-1)).length)return 0;
          return question.test(s.text+t.text)?0:-3;
        }
        const next=advance(s,id);
        const pool=choices(next,remaining===2?4:3);
        if(!pool.length)return question.test(next.text)?0:-5;
        let best=-Infinity;
        for(const item of pool){
          // Sorted local scores and the clipped future give an exact bound.
          if(prune&&item.score+.74*.9<=best)break;
          const score=item.score+.74*value(next,item.id,remaining-1);
          best=Math.max(best,score);
        }
        return Math.min(.9,best);
      }
      return ()=>{
        let pool=choices(state,12);
        if(!pool.length&&state.text.endsWith('、')){state=begin();pool=choices(state,12)}
        if(!pool.length){
          finish(state.text+'。');return '。';
        }
        let chosen=pool[0].id;
        if(pool.length>1){
          let best=-Infinity;
          // Draw once in the same order for both depths. Evaluate the most
          // promising roots first and skip paths that cannot win.
          for(const item of pool)item.score-=.83*Math.log(-Math.log(Math.max(1e-12,rng())));
          pool.sort((a,b)=>b.score-a.score);
          for(const {id,score} of pool){
            if(prune&&score+.84*.9<=best)break;
            const total=score+(depth>1 ? .84*value(state,id,depth-1) : 0);
            if(total>best){best=total;chosen=id}
          }
        }
        const t=tag(chosen);
        if(!state.text){
          openings.push(t.stem);if(openings.length>4)openings.shift();
        }
        if(t.topic)topics.set(t.topic,turn);
        state=advance(state,chosen);
        if(t.end)finish(state.text);
        return t.text;
      };
    }
    return {generator};
  }
  return {random,planner,register};
})();
if(typeof module!=='undefined')module.exports=Narration;
