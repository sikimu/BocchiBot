'use strict';
// Words are the space-delimited reading units in the NDL annotations.
// The character model still scores each next character.
function readBunsetsu([alphabet,encoded,context,links={}]){
  const bytes=atob(encoded),words=[],lookup=new Map(),byFirst=new Map();
  let at=0;
  function byte(){
    if(at>=bytes.length)throw Error('Truncated reading data');
    return bytes.charCodeAt(at++);
  }
  while(at<bytes.length){
    let text='',c;
    do{
      c=byte();
      if((c&127)>=alphabet.length)throw Error('Invalid reading');
      text+=alphabet[c&127];
    }while(c<128);
    const count=2**(byte()/12),size=byte()+256*byte();
    const word={id:words.length,text,count,offset:at,size};
    at+=3*size;
    if(at>bytes.length)throw Error('Invalid word pair');
    lookup.set(text,word);
    words.push(word);
    if(!byFirst.has(text[0]))byFirst.set(text[0],[]);
    byFirst.get(text[0]).push(word);
  }
  // The optional extension stores sentence-initial counts, then sparse
  // (previous two word IDs -> following words) records. Decode on demand.
  const extra=context?atob(context):'',contexts=new Map();
  const short=i=>extra.charCodeAt(i)+256*extra.charCodeAt(i+1);
  if(context){
    let i=words.length;
    while(i<extra.length){
      const key=short(i+2)*65536+short(i);
      contexts.set(key,i+4);
      i+=6+3*short(i+4);
    }
    if(i!==extra.length)throw Error('Invalid reading context');
  }
  function following(word,before){
    if(!word?.size)return [];
    const pool=[],offset=before&&contexts.get(before.id*65536+word.id);
    const triples=new Map();
    let total=0,evidence=0;
    if(offset){
      const end=offset+2+3*short(offset);
      for(let i=offset+2;i<end;i+=3){
        const count=2**(extra.charCodeAt(i+2)/12);
        triples.set(short(i),count);
        evidence+=count;
      }
    }
    for(let i=word.offset;i<word.offset+3*word.size;i+=3){
      const id=bytes.charCodeAt(i)+256*bytes.charCodeAt(i+1);
      const count=2**(bytes.charCodeAt(i+2)/12);
      total+=count;
      pool.push({id,text:words[id].text,count});
    }
    // Interpolate with pairs instead of forcing a single known continuation.
    if(evidence){
      for(const item of pool){
        const bonus=(triples.get(item.id)||0)*total*2/(evidence+12);
        item.count+=Math.min(bonus,24*item.count);
      }
    }
    return pool;
  }
  const openers=new Map();
  for(const word of words){
    const initial=extra.charCodeAt(word.id);
    if(!initial)continue;
    const count=2**((initial-1)/12);
    if(count<3)continue;
    const c=word.text[0];
    if(!openers.has(c))openers.set(c,[]);
    openers.get(c).push({text:word.text,count});
  }
  function initials(groups){
    return Array.from(groups,([text,list])=>({text,count:list.reduce((s,w)=>s+w.count,0)}));
  }
  const starts=initials(byFirst),sentenceStarts=initials(openers);
  function paired(prev,id){
    if(!prev?.size||id===undefined)return false;
    for(let i=prev.offset;i<prev.offset+3*prev.size;i+=3){
      if(bytes.charCodeAt(i)+256*bytes.charCodeAt(i+1)===id)return true;
    }
    return false;
  }
  // Keep the best path to each final word. A split with an attested pair
  // can beat a longer but unrelated suffix (おなかが / すいた / ので、).
  function split(text,partial=false){
    const paths=Array.from({length:text.length+1},()=>[]);
    paths[0].push({score:0});
    for(let end=1;end<=text.length;end++){
      for(let start=Math.max(0,end-13);start<end;start++){
        const unit=text.slice(start,end);
        let word=lookup.get(unit);
        if(!word&&unit.endsWith('、')&&lookup.has(unit.slice(0,-1))){
          word={text:unit,count:lookup.get(unit.slice(0,-1)).count*.5};
        }
        // A prompt may omit punctuation or end partway through a word.
        if(!word&&partial&&end===text.length&&!/[。、]/.test(unit)&&
          byFirst.get(unit[0])?.some(w=>w.text.startsWith(unit))){
          const complete=lookup.get(unit+'。');
          word={text:unit,count:complete?.count??8,id:complete?.id,partial:true};
        }
        if(!word&&end-start>1)continue;
        word??={text:unit,count:0};
        let score=-Infinity,parent;
        for(const path of paths[start]){
          const value=path.score+(paired(path.word,word.id)?4:0);
          if(value>score){score=value;parent=path}
        }
        score+=word.count ? .6*Math.log(word.count)-11-(unit.length===1?5:0) : -15;
        paths[end].push({score,parent,word});
      }
    }
    const result=[];
    let path=paths.at(-1).reduce((a,b)=>a.score>b.score?a:b);
    for(;path.word;path=path.parent)result.push(path.word);
    return result.reverse();
  }
  function isTopic(key){
    return key!=='さん'&&key!=='くん'&&Object.hasOwn(links,key);
  }
  function topic(unit){
    const key=unit.replace(/(?:から|には|では|[はがをのにもへ])、?$/,'');
    return isTopic(key)?key:null;
  }
  function mentions(text){
    return split(text).map(w=>topic(w.text)).filter(Boolean);
  }
  function topicWords(text){
    return [...new Set(mentions(text))];
  }
  // Keep a subject for two more sentences, never refreshing its lifetime
  // just because it appeared again. A related word can bridge the transition.
  function advance(memory,used){
    if(memory.left>0){
      // Once per topic, let a new detail from the last sentence carry
      // over into the next. Don't chain associations indefinitely.
      if(memory.left===1&&!memory.bridge){
        const keys=used.filter(k=>!memory.used.includes(k)).slice(-1);
        if(keys.length)return {keys,left:1,used:memory.used.concat(used),bridge:true};
      }
      return {...memory,left:memory.left-1,used:memory.used.concat(used)};
    }
    const keys=used.filter(k=>!memory.used.includes(k)).slice(0,3);
    return {keys,left:keys.length?2:0,used};
  }
  function interests(memory,relatedOnly=false){
    const weights=new Map();
    if(memory.left)for(const key of memory.keys){
      if(!relatedOnly&&memory.used.indexOf(key)===memory.used.lastIndexOf(key))weights.set(key,1);
      for(const [index,other] of links[key].slice(0,3).entries()){
        if(!memory.used.includes(other)&&!key.includes(other)&&isTopic(other)){
          weights.set(other,Math.max(weights.get(other)||0,.8/(1+index)));
        }
      }
    }
    return weights;
  }
  function topicalPool(weights,particles){
    const pool=[];
    for(const [key,weight] of weights){
      for(const particle of particles){
        const word=lookup.get(key+particle);
        if(!word||word.size<2)continue;
        pool.push({text:word.text,count:weight**2*Math.sqrt(word.count)});
      }
    }
    return pool;
  }
  function guide(model,seed,state){
    if(model.chars.join('')!==alphabet)return null;
    let {prefix='',pool=[],previous=null,before=null,sentence='',recent=[],endings=[],
      recentStarts=[],particles=new Set(),memory={keys:[],left:0,used:[]}}=state||{};
    let quality=0;
    function trackParticle(text){
      if(/[。、]$/.test(text))particles.clear();
      else if(/[をは]$/.test(text))particles.add(text.slice(-1));
    }
    if(!state){
      const sentences=seed.split('。');
      sentence=sentences.pop();
      for(const line of sentences.slice(-3))memory=advance(memory,topicWords(line+'。'));
      const units=split(sentence,true);
      const tail=units.at(-1);
      if(tail&&(tail.partial||!/[。、をはがにへでとのも]$/.test(tail.text))){
        const options=byFirst.get(tail.text[0])?.filter(w=>w.text.startsWith(tail.text));
        if(options?.length&&(tail.partial||options.length>1)){
          prefix=units.pop().text;
          const pairs=following(units.at(-1),units.at(-2)).filter(w=>w.text.startsWith(prefix));
          pool=pairs.length?pairs:options;
        }
      }
      previous=units.at(-1);
      before=units.at(-2);
      for(const word of units)trackParticle(word.text);
    }
    let focus=interests(memory);
    // Score the whole unit once. The same weights must decide both which
    // character to emit and whether e.g. "いた" should continue to "いた。".
    function weigh(list){
      const left=sentence.slice(0,sentence.length-prefix.length);
      const clause=left.slice(left.lastIndexOf('、')+1);
      return list.map(({text,count})=>{
        const stem=text.replace(/[。、]$/,'');
        const length=left.length+stem.length;
        if(focus.size){
          const key=topic(text);
          if(key)count*=left.includes(key) ? .1 : 1+6*(focus.get(key)||0);
        }
        if(recent.includes(stem))count*=.06;
        if(stem.length>=4&&left.includes(stem))count*=.08;
        if(particles.has(stem.slice(-1)))count*=stem.endsWith('を') ? .06 : .18;
        if(text.endsWith('。')){
          count*=length<8 ? .16 : Math.min(48,1.75*1.2**Math.max(0,length-17));
          if(/(です|ます|でした|ました|ません|でしょう|かな|よ|ね|かしら)。$/.test(text))count*=1.7;
          if(endings.includes((left+stem).slice(-3)))count*=.3;
        }else if(text.endsWith('、')){
          const span=clause.length+stem.length;
          count*=span<6 ? .15 : span<14 ? .8 : Math.min(4,1.15**(span-13));
        }
        return {text,count};
      });
    }
    if(prefix&&!state)pool=weigh(pool);
    function select(scores){
      if(prefix){
        const end=pool.find(w=>w.text===prefix);
        if(end&&(pool.length===1||Math.random()*pool.reduce((s,w)=>s+w.count,0)<end.count)){
          before=previous;
          previous=lookup.get(prefix);
          const particle=prefix.replace(/[。、]$/,'').slice(-1);
          if(particles.has(particle))quality-=particle==='を'?2:1;
          trackParticle(prefix);
          recent.push(prefix.replace(/[。、]$/,''));
          if(recent.length>10)recent.shift();
          prefix='';
        }
      }
      if(!prefix){
        let followers=following(previous,before);
        if(followers.length<2&&previous?.text.endsWith('、')&&previous.id!==undefined){
          followers=following(lookup.get(previous.text.slice(0,-1)));
        }
        // If a question ends without punctuation in the annotations, don't
        // splice an unrelated word onto it when the pair table runs out.
        if(!sentence&&sentenceStarts.length){
          const choices=focus.size&&Math.random()<(memory.left===2 ? .65 : .38)
            ?topicalPool(focus,['は','が','の','は、']):[];
          pool=choices.length?weigh(choices):sentenceStarts;
        }
        else if(followers.length>=2)pool=weigh(followers);
        else if(/(?:です|ます|でした|ました|でしょう)か$/.test(sentence))pool=[{text:'。',count:1}];
        else if(/(?:ので|から|けれど|けど)、$/.test(sentence)){
          const keys=topicWords(sentence);
          const related=interests({keys,used:keys,left:1},true);
          const choices=topicalPool(related,['を','に','が']);
          pool=choices.length?weigh(choices):starts;
        }
        else pool=starts;
      }
      const mass=new Map();
      for(const {text,count} of pool){
        const c=text[prefix.length];
        if(!c)continue;
        mass.set(c,(mass.get(c)||0)+count);
      }
      const opening=pool===sentenceStarts;
      const modelWeight=pool===starts||opening ? .8 : .49;
      let best=-Infinity,pick;
      for(const [c,count] of mass){
        const id=model.ids.get(c);
        // The model and the opening table both favour common initials.
        // Soften that double preference to avoid strings of "それ…" starts.
        const prior=opening ? .33*Math.log(count)-(recentStarts.includes(c)?1.5:0) : .68*Math.log(count);
        const score=modelWeight*scores[id]+prior-.69*Math.log(-Math.log(Math.random()));
        if(pick===undefined||score>best){best=score;pick=c}
      }
      if(opening){
        recentStarts.push(pick);
        if(recentStarts.length>3)recentStarts.shift();
      }
      prefix+=pick;
      sentence+=pick;
      if(pick==='。'){
        if(/(.{4}).*\1/u.test(sentence))quality-=2;
        if(sentence.length<8||sentence.length>55)quality-=1;
        const terms=mentions(sentence),used=[...new Set(terms)];
        if(used.length<terms.length)quality-=1;
        quality+=Math.max(0,...used.map(key=>focus.get(key)||0))*.85;
        memory=advance(memory,used);
        focus=interests(memory);
        endings.push(sentence.slice(-4,-1));
        if(endings.length>4)endings.shift();
        sentence='';
      }
      if(pool===starts||pool===sentenceStarts){
        pool=weigh((pool===starts?byFirst:openers).get(pick));
      }else pool=pool.filter(w=>w.text.startsWith(prefix));
      return model.ids.get(pick);
    }
    select.fork=()=>guide(model,seed,{prefix,pool,previous,before,sentence,memory,
      recent:recent.slice(),endings:endings.slice(),recentStarts:recentStarts.slice(),particles:new Set(particles)});
    select.quality=()=>quality;
    return select;
  }
  guide.segment=text=>split(text,true).map(w=>w.text);
  guide.topicWords=topicWords;
  return guide;
}
