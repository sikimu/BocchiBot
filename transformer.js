'use strict';
// TRF2: one causal attention head. Only the last query needs an output.
function transformer(d,vocab,take,limit){
  const E=take((vocab+1)*d),QKV=take(d*3*d),O=take(d*d);
  const A=take(d*4*d),B=take(4*d*d),U=take(d*(vocab+1));
  function linear(x,w){
    const y=new Float64Array(w.length/x.length);
    for(let i=0;i<x.length;i++)
      for(let j=0;j<y.length;j++)y[j]+=x[i]*w[i*y.length+j];
    return y;
  }
  function norm(x){
    const rms=Math.sqrt(x.reduce((s,a)=>s+a*a,0)/d+1e-5);
    return x.map(a=>a/rms);
  }
  const add=(x,y)=>x.map((a,i)=>a+y[i]);
  // Linear projection distributes over token + position. Reuse both terms
  // even when the window slides and the same token changes position.
  const embedding=Array.from({length:vocab},(_,i)=>E.subarray(i*d,(i+1)*d));
  const pos=Array.from({length:limit},(_,t)=>Float64Array.from({length:d},(_,j)=>{
    const angle=t/10000**(2*Math.floor(j/2)/d);
    return j%2?Math.cos(angle):Math.sin(angle);
  }));
  const tokenProj=embedding.map(x=>linear(x,QKV));
  const posProj=pos.map(x=>linear(x,QKV));
  const inv=embedding.map(x=>Float64Array.from(pos,p=>{
    let sum=0;
    for(let i=0;i<d;i++)sum+=(x[i]+p[i])**2;
    return 1/Math.sqrt(sum/d+1e-5);
  }));
  return tokens=>{
    const ids=tokens.slice(-limit),last=ids.length-1,id=ids[last];
    let h=add(pos[last],embedding[id]);
    const q=posProj[last].slice(0,d);
    for(let i=0;i<d;i++)q[i]=(q[i]+tokenProj[id][i])*inv[id][last];
    const scores=new Float64Array(ids.length);
    let max=-Infinity;
    for(let t=0;t<ids.length;t++){
      const k=tokenProj[ids[t]],p=posProj[t];
      let sum=0;
      for(let i=0;i<d;i++)sum+=q[i]*(k[d+i]+p[d+i]);
      scores[t]=sum*inv[ids[t]][t]/Math.sqrt(d);
      max=Math.max(max,scores[t]);
    }
    const mix=new Float64Array(d);
    let total=0;
    for(let t=0;t<ids.length;t++){
      const v=tokenProj[ids[t]],p=posProj[t],a=Math.exp(scores[t]-max);
      total+=a;
      const scale=a*inv[ids[t]][t];
      for(let i=0;i<d;i++)mix[i]+=scale*(v[2*d+i]+p[2*d+i]);
    }
    for(let i=0;i<d;i++)mix[i]/=total;
    h=add(h,linear(mix,O));
    const ff=linear(norm(h),A).map(x=>Math.max(0,x));
    return linear(norm(add(h,linear(ff,B))),U);
  };
}
