'use strict';
// Words are the space-delimited reading units in the NDL annotations.
// The character model still scores each next character.
function readBunsetsu([alphabet,encoded]){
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
    const word={text,count,offset:at,size};
    at+=3*size;
    if(at>bytes.length)throw Error('Invalid word pair');
    lookup.set(text,word);
    words.push(word);
    if(!byFirst.has(text[0]))byFirst.set(text[0],[]);
    byFirst.get(text[0]).push(word);
  }
  function following(word){
    if(!word?.size)return [];
    const pool=[];
    for(let i=word.offset;i<word.offset+3*word.size;i+=3){
      const id=bytes.charCodeAt(i)+256*bytes.charCodeAt(i+1);
      pool.push({text:words[id].text,count:2**(bytes.charCodeAt(i+2)/12)});
    }
    return pool;
  }
  const starts=[];
  for(const [c,list] of byFirst)starts.push({text:c,count:list.reduce((s,w)=>s+w.count,0)});
  return function guide(model,seed){
    if(model.chars.join('')!==alphabet)return null;
    let prefix='',pool=[],previous=null;
    const recent=[];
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
        const pairs=following(suffix(seed.slice(0,-n))).filter(w=>w.text.startsWith(tail));
        prefix=tail;
        pool=pairs.length?pairs:options;
        if(lookup.has(tail)){
          if(/[。、をはがにへでとのも]$/.test(tail)||options.length===1){
            previous=lookup.get(tail);
            prefix='';
          }
        }
        break;
      }
    }
    return scores=>{
      if(prefix){
        const end=pool.find(w=>w.text===prefix);
        if(end&&(pool.length===1||Math.random()*pool.reduce((s,w)=>s+w.count,0)<end.count)){
          previous=lookup.get(prefix);
          recent.push(prefix);
          if(recent.length>10)recent.shift();
          prefix='';
        }
      }
      if(!prefix){
        let followers=following(previous);
        if(followers.length<2&&previous?.text.endsWith('、')){
          followers=following(lookup.get(previous.text.slice(0,-1)));
        }
        const pairs=followers.filter(w=>!recent.includes(w.text));
        // A single rare successor can force a memorised chain. Back off to
        // the full vocabulary when the evidence is weak.
        pool=pairs.length>=2?pairs:starts;
      }
      const mass=new Map();
      for(const {text,count} of pool){
        const c=text[prefix.length];
        if(!c)continue;
        const weight=count*(recent.includes(text) ? .04 : 1)*(text.endsWith('。') ? 1.8 : 1);
        mass.set(c,(mass.get(c)||0)+weight);
      }
      let best=-Infinity,pick;
      for(const [c,count] of mass){
        const id=model.ids.get(c);
        const score=(pool===starts ? .8 : .45)*scores[id]+.68*Math.log(count)-.69*Math.log(-Math.log(Math.random()));
        if(score>best){best=score;pick=c}
      }
      prefix+=pick;
      pool=pool===starts?byFirst.get(pick):pool.filter(w=>w.text.startsWith(prefix));
      return model.ids.get(pick);
    };
  };
}
