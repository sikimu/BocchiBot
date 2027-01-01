'use strict';

function quality(stories,{topicWords,segment,links={}}){
  let continued=0,related=0,transitions=0,objectRepeats=0,topicRepeats=0;
  const endings=new Map();
  const runs=[];
  for(const story of stories){
    const recent=[];
    let run=1;
    for(const sentence of story){
      const words=new Set(topicWords(sentence));
      const matches=word=>words.has(word)||links[word]?.some(other=>words.has(other));
      if(recent.length){
        transitions++;
        const previous=recent.flat();
        if(previous.some(word=>words.has(word)))continued++;
        else if(previous.some(matches))related++;
        // A run needs a link at every adjacent boundary, including a
        // transition where the shared word changes from one pair to the next.
        if(recent.at(-1).some(matches))run++;
        else{
          if(run>1)runs.push(run);
          run=1;
        }
      }
      recent.push([...words]);
      if(recent.length>3)recent.shift();
      if(/を[^。、]*を/.test(sentence))objectRepeats++;
      // Avoid counting every は in e.g. はなし or はじめて as a particle.
      if(sentence.split(/[。、]/).some(clause=>/は.*は/.test(clause)&&
        segment(clause).filter(word=>word.endsWith('は')).length>=2))topicRepeats++;
      if(sentence.endsWith('。')){
        const tail=sentence.slice(-4,-1);
        endings.set(tail,(endings.get(tail)||0)+1);
      }
    }
    if(run>1)runs.push(run);
  }
  const top=[...endings].sort((a,b)=>b[1]-a[1]).slice(0,5);
  return {continued,related,transitions,runs,objectRepeats,topicRepeats,top,endings:endings.size};
}

// The browser requests the following part when playback of this one begins.
// Completing it early cannot earn time towards any subsequent part.
function playback(parts,windowMs=300000){
  let duration=0,wait=0,stalls=0;
  for(let i=0;i<parts.length;i++){
    const remaining=windowMs-duration-wait;
    if(i&&remaining>0&&parts[i].elapsed>parts[i-1].length){
      wait+=Math.min(remaining,parts[i].elapsed-parts[i-1].length);
      stalls++;
    }
    duration+=parts[i].length;
  }
  return {duration,stalls,wait};
}

function timing(values){
  const sorted=values.slice().sort((a,b)=>a-b);
  const mean=sorted.reduce((sum,value)=>sum+value,0)/sorted.length;
  const p95=sorted[Math.ceil(.95*sorted.length)-1];
  return '平均'+mean.toFixed(1)+'ms、95パーセンタイル'+p95.toFixed(1)+'ms';
}

module.exports={quality,playback,timing};
