'use strict';
const Rank=(()=>{
  const D=64,SLOTS=2048,WIDTH=15;
  const particles='はがをにでとのもへ';
  const endings=['です','ます','でした','ました','ない','か','た'];
  // At most 12 kana + end marker + suffix + punctuation. Shared by the
  // dense test reference and the sparse runtime. Keep in sync with train.py.
  function encode(text,counts,ids,values,at){
    const last=text.at(-1),punct=last==='。'||last==='、';
    const stem=punct?text.slice(0,-1):text;
    let prev=0,n=0,norm=0;
    function add(i){
      const old=counts[i]++;
      if(!old)ids[at+n++]=i;
      norm+=2*old+1;
    }
    for(let j=0;j<=stem.length;j++){
      const c=j<stem.length?stem.charCodeAt(j):0;
      add((Math.imul((prev<<16)|c,0x9e3779b1)>>>16)%46);
      prev=c;
    }
    const p=particles.indexOf(stem.at(-1));
    if(p>=0)add(46+p);
    else for(let k=0;k<endings.length;k++){
      if(stem.endsWith(endings[k])){add(55+k);break}
    }
    if(punct)add(last==='。'?62:63);
    norm=Math.sqrt(norm);
    for(let j=at;j<at+n;j++){
      const b=ids[j];
      values[j]=counts[b]/norm;
      counts[b]=0;
    }
    return n;
  }
  function features(text){
    const x=new Float32Array(D),ids=new Uint8Array(WIDTH),values=new Float32Array(WIDTH);
    const n=encode(text,new Uint8Array(D),ids,values,0);
    for(let i=0;i<n;i++)x[ids[i]]=values[i];
    return x;
  }
  function decode(buffer){
    const view=new DataView(buffer), n=view.getUint32(4,true);
    if(view.getUint32(0)!==0x42524b32||![2,8,9,10,11,12].includes(n)||
       buffer.byteLength!==8+4*n*D*D)throw Error('Invalid BRK2');
    const w=Float32Array.from({length:n*D*D},(_,i)=>view.getFloat32(8+i*4,true));
    if(!w.every(Number.isFinite))throw Error('Invalid weights');
    return {n,w};
  }

  // Reduce the neural correction when one observed continuation dominates.
  function mix(list){
    let total=0,best=0;
    for(let j=0;j<list.length;j++){
      const n=list[j][1];total+=n;best=Math.max(best,n);
    }
    return 1-.5*best/total;
  }
  function scorer(words){
    // One cache per dictionary. Direct mapping bounds typed storage at 160 KiB.
    const key=new Int32Array(SLOTS).fill(-1),size=new Uint8Array(SLOTS);
    const ids=new Uint8Array(SLOTS*WIDTH),values=new Float32Array(SLOTS*WIDTH);
    const counts=new Uint8Array(D),q=new Float64Array(D);
    function slot(id){
      const s=id&(SLOTS-1);
      if(key[s]!==id){
        size[s]=encode(words[id],counts,ids,values,s*WIDTH);
        key[s]=id;
      }
      return s;
    }
    return (h,list,model)=>{
      const out=list.map(([,count])=>Math.log(count));
      if(!model||list.length<2||!h.length)return out;
      q.fill(0);
      for(let t=0;t<Math.min(h.length,model.n);t++){
        const s=slot(h[h.length-1-t]),end=s*WIDTH+size[s];
        for(let k=s*WIDTH;k<end;k++){
          const off=(t*D+ids[k])*D,v=values[k];
          for(let j=0;j<D;j++)q[j]+=v*model.w[off+j];
        }
      }
      const scale=mix(list);
      for(let j=0;j<D;j++)q[j]=Math.tanh(q[j])*scale;
      for(let i=0;i<list.length;i++){
        const s=slot(list[i][0]),end=s*WIDTH+size[s];
        for(let k=s*WIDTH;k<end;k++)out[i]+=values[k]*q[ids[k]];
      }
      return out;
    };
  }
  const cached=new WeakMap();
  function scores(words,h,list,model){
    if(!cached.has(words))cached.set(words,scorer(words));
    return cached.get(words)(h,list,model);
  }
  function choose(logits,rng=Math.random){
    if(!logits.length)return -1;
    if(logits.length===1)return 0;
    const max=Math.max(...logits),p=logits.map(x=>Math.exp(x-max));
    let r=rng()*p.reduce((a,b)=>a+b);
    for(let i=0;i<p.length;i++)if((r-=p[i])<0)return i;
    return p.length-1;
  }

  // Reject a second turn through the same short loop, including a forced pair.
  function repeats(h,id){
    for(let period=1;period<=4&&period*2-1<=h.length;period++){
      if(h[h.length-period]!==id)continue;
      let same=true;
      for(let j=1;j<period;j++)if(h[h.length-j]!==h[h.length-j-period]){same=false;break}
      if(same)return true;
    }
    return false;
  }
  function engine({words,pairs,triples,starts,backoff={},following,ids:lookup},score=scorer(words)){
    const ids=lookup||new Map(words.map((s,i)=>[s,i]));
    if(!words.length||words.length>65535||words.some(s=>!/^[ぁ-ゖー]{1,12}[。、]?$/.test(s)))throw Error('Invalid dictionary');
    function candidates(h){
      const last=h.at(-1),word=words[last];
      if(!word||word.endsWith('。'))return [];
      if(following)return following(last,h.at(-2));
      const base=pairs[last]||[];
      const boosts=h.length>1&&triples[h.at(-2)*65536+last];
      if(boosts){
        const pool=new Map(base);
        for(const [id,count] of boosts)pool.set(id,count);
        return [...pool].sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,32);
      }
      if(base.length)return base;
      const stem=word.endsWith('、')?word.slice(0,-1):word;
      return (word!==stem&&pairs[ids.get(stem)])||backoff[stem.at(-1)]||[];
    }
    function generator(seed,model,rng=Math.random){
      let sentence=seed.slice(seed.lastIndexOf('。')+1),h=[];
      const recentStarts=[],recentEnds=[];
      // Recover only an unbroken known suffix of an unsegmented prompt.
      for(let end=sentence.length;end&&h.length<12;){
        let start=Math.max(0,end-13);
        while(start<end&&!ids.has(sentence.slice(start,end)))start++;
        if(start===end)break;
        h.unshift(ids.get(sentence.slice(start,end)));
        end=start;
      }

      function finish(){
        if(sentence)recentEnds.push(sentence.slice(-3));
        if(recentEnds.length>4)recentEnds.shift();
        sentence='';h=[];
      }
      return ()=>{
        let list=candidates(h);
        const comma=sentence.endsWith('、');
        const question=/(です|ます|でした|ました|でしょう)か$/.test(sentence);
        if(sentence&&((sentence.length>=80&&!comma)||(question&&list.length<2))){
          finish();return '。';
        }
        if(list.length&&h.length)list=list.filter(([id])=>!repeats(h,id));
        if(!list.length&&sentence&&!comma){finish();return '。'}
        const opening=!list.length;
        if(opening){h=[];list=starts.length?starts:[[0,1]]}
        let selected=0;
        if(list.length>1){
          const logits=score(h,list,model);
          // Same prosody rules in all listening modes. Held-out ranking uses
          // the original candidate pool and unmodified statistical priors.
          for(let j=0;j<list.length;j++){
            const id=list[j][0],word=words[id],len=sentence.length+word.length-1;
            if(opening&&recentStarts.includes(id))logits[j]-=1.5;
            if(h.includes(id))logits[j]-=1.8;
            if(word.endsWith('。')){
              logits[j]+=len<7?-1.4:Math.min(3,Math.max(0,len-17)*.14);
              if(recentEnds.includes((sentence+word.slice(0,-1)).slice(-3)))logits[j]-=1;
            }else if(word.endsWith('、')){
              const span=len-sentence.lastIndexOf('、')-1;
              logits[j]+=span<6?-1.5:Math.min(1.5,Math.max(0,span-14)*.12);
            }
          }
          selected=choose(logits,rng);
        }
        const id=list[selected][0];
        if(opening){recentStarts.push(id);if(recentStarts.length>3)recentStarts.shift()}
        h.push(id);
        if(h.length>12)h.shift();
        let word=words[id];
        if(sentence.length+word.length>=80&&word.endsWith('、'))word=word.slice(0,-1)+'。';
        if(word.endsWith('。')){sentence+=word.slice(0,-1);finish()}
        else sentence+=word;
        return word;
      };
    }
    return {candidates,generator};
  }
  return {features,decode,scores,scorer,choose,engine,mix};
})();
if(typeof module!=='undefined')module.exports=Rank;
