'use strict';
// Words are the space-delimited reading units in the NDL annotations.
// The character model still scores each next character.
function readBunsetsu([alphabet,encoded,context]){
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
  return function guide(model,seed){
    if(model.chars.join('')!==alphabet)return null;
    let prefix='',pool=[],previous=null,before=null;
    let sentence=seed.slice(seed.lastIndexOf('。')+1);
    const recent=[],endings=[],recentStarts=[],particles=new Set();
    // The seed can end inside a word. Prefer a continuation attested after
    // the preceding unit when both sides can be identified.
    function suffix(s){
      for(let i=Math.min(s.length,13);i>=2;i--){
        const word=lookup.get(s.slice(-i));
        if(word)return word;
      }
    }
    if(!seed.endsWith('。')){
      for(let n=Math.min(13,seed.length);n>=1;n--){
        const tail=seed.slice(-n),group=byFirst.get(tail[0]);
        if(!group)continue;
        const options=group.filter(w=>w.text.startsWith(tail));
        if(!options.length)continue;
        previous=suffix(seed.slice(0,-n));
        const pairs=following(previous).filter(w=>w.text.startsWith(tail));
        prefix=tail;
        pool=pairs.length?pairs:options;
        if(lookup.has(tail)){
          if(/[。、をはがにへでとのも]$/.test(tail)||options.length===1){
            before=previous;
            previous=lookup.get(tail);
            prefix='';
          }
        }
        break;
      }
    }
    function trackParticle(text){
      if(/[。、]$/.test(text))particles.clear();
      else if(/[をは]$/.test(text))particles.add(text.slice(-1));
    }
    if(previous)trackParticle(previous.text);
    // Score the whole unit once. The same weights must decide both which
    // character to emit and whether e.g. "いた" should continue to "いた。".
    function weigh(list){
      const left=sentence.slice(0,sentence.length-prefix.length);
      const clause=left.slice(left.lastIndexOf('、')+1);
      return list.map(({text,count})=>{
        const stem=text.replace(/[。、]$/,'');
        const length=left.length+stem.length;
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
    if(prefix)pool=weigh(pool);
    return scores=>{
      if(prefix){
        const end=pool.find(w=>w.text===prefix);
        if(end&&(pool.length===1||Math.random()*pool.reduce((s,w)=>s+w.count,0)<end.count)){
          before=previous;
          previous=lookup.get(prefix);
          trackParticle(prefix);
          recent.push(prefix.replace(/[。、]$/,''));
          if(recent.length>10)recent.shift();
          prefix='';
        }
      }
      if(!prefix){
        let followers=following(previous,before);
        if(followers.length<2&&previous?.text.endsWith('、')){
          followers=following(lookup.get(previous.text.slice(0,-1)));
        }
        // If a question ends without punctuation in the annotations, don't
        // splice an unrelated word onto it when the pair table runs out.
        if(!sentence&&sentenceStarts.length)pool=sentenceStarts;
        else if(followers.length>=2)pool=weigh(followers);
        else if(/(?:です|ます|でした|ました|でしょう)か$/.test(sentence))pool=[{text:'。',count:1}];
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
        endings.push(sentence.slice(-4,-1));
        if(endings.length>4)endings.shift();
        sentence='';
      }
      if(pool===starts||pool===sentenceStarts){
        pool=weigh((pool===starts?byFirst:openers).get(pick));
      }else pool=pool.filter(w=>w.text.startsWith(prefix));
      return model.ids.get(pick);
    };
  };
}
