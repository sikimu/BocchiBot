'use strict';
// v13's packed dictionary. Keep the edges in their original 3-byte form.
// Decode the best 32 continuations only when a context is first visited.
function packedDictionary([alpha,base64,extra64]){
  const decode=s=>Uint8Array.fromBase64?Uint8Array.fromBase64(s):Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const pairs=decode(base64),extra=decode(extra64);
  const words=[],ids=new Map(),starts=[],offset=new Uint32Array(65535);
  const counts=Float64Array.from({length:256},(_,i)=>2**(i/12));
  const u16=(a,i)=>a[i]+256*a[i+1];
  const order=(a,b)=>b[1]-a[1]||a[0]-b[0];
  let i=0;
  while(i<pairs.length){
    let text='',c;
    do{
      c=pairs[i++];
      if(c===undefined||(c&127)>=alpha.length||text.length>=13)throw Error('Bad reading');
      text+=alpha[c&127];
    }while(c<128);
    const id=words.length;
    if(id>=offset.length||i+3>pairs.length||!/^[ぁ-ゖー]{1,12}[。、]?$/.test(text))throw Error('Bad dictionary');
    words.push(text);
    ids.set(text,id);
    if(extra[id]&&counts[extra[id]-1]>=3)starts.push([id,counts[extra[id]-1]]);
    offset[id]=++i;
    i+=2+3*u16(pairs,i);
  }
  if(i!==pairs.length||!starts.length)throw Error('Truncated pairs');
  starts.sort(order);
  const triples=new Map();
  i=words.length;
  while(i<extra.length){
    triples.set(u16(extra,i+2)*65536+u16(extra,i),i+4);
    i+=6+3*u16(extra,i+4);
  }
  if(i!==extra.length)throw Error('Truncated triples');
  const cache=new Map();
  function following(last,before){
    if(last==null||!words[last]||words[last].endsWith('。'))return [];
    const pos=triples.get(before*65536+last);
    const key=pos??(-1-last);
    if(cache.has(key))return cache.get(key);
    const at=offset[last],end=at+2+3*u16(pairs,at);
    if(end===at+2&&words[last].endsWith('、'))return following(ids.get(words[last].slice(0,-1)));
    const pool=[],boost=new Map();
    let evidence=0,total=0;
    if(pos){
      const limit=pos+2+3*u16(extra,pos);
      for(let j=pos+2;j<limit;j+=3){
        const n=counts[extra[j+2]];
        evidence+=n;boost.set(u16(extra,j),n);
      }
    }
    for(let j=at+2;j<end;j+=3){
      const id=u16(pairs,j),n=counts[pairs[j+2]];
      if(id>=words.length)throw Error('Bad edge');
      total+=n;pool.push([id,n]);
    }
    if(evidence){
      const scale=2*total/(12+evidence);
      for(const item of pool)item[1]+=Math.min(24*item[1],(boost.get(item[0])||0)*scale);
    }
    pool.sort(order);
    const list=pool.slice(0,32);
    if(cache.size>=4096)cache.delete(cache.keys().next().value);
    cache.set(key,list);
    return list;
  }
  function hasNext(id){
    if(!words[id]||words[id].endsWith('。'))return false;
    if(u16(pairs,offset[id]))return true;
    return words[id].endsWith('、')&&hasNext(ids.get(words[id].slice(0,-1)));
  }
  // Keep the original top 32 for A/B. C can also start with less frequent
  // words, but only if they actually occurred at a sentence boundary.
  const startCount=id=>extra[id]?counts[extra[id]-1]:0;
  const frequency=id=>counts[pairs[offset[id]-1]];
  function triple(a,b,c){
    const pos=triples.get(a*65536+b);
    if(!pos)return 0;
    const limit=pos+2+3*u16(extra,pos);
    for(let j=pos+2;j<limit;j+=3)if(u16(extra,j)===c)return counts[extra[j+2]];
    return 0;
  }
  const hasContext=(a,b)=>triples.has(a*65536+b);
  // Index attested sentence openings in reverse only when C asks for them.
  // Store offsets into pairs, not another decoded copy of the edges.
  let reverse;
  function preceding(id){
    if(!reverse){
      reverse=[];
      for(const [a] of starts){
        const at=offset[a],end=at+2+3*u16(pairs,at);
        for(let j=at+2;j<end;j+=3){
          if(counts[pairs[j+2]]<4)continue;
          (reverse[u16(pairs,j)]??=[]).push([a,j+2]);
        }
      }
    }
    return (reverse[id]||[]).map(([a,j])=>[a,counts[pairs[j]]]);
  }
  return {words,ids,starts:starts.slice(0,32),following,hasNext,startCount,frequency,triple,hasContext,preceding};
}
if(typeof module!=='undefined')module.exports=packedDictionary;
