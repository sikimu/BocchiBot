'use strict';
// TRF2: one causal attention head per block.
function transformer(d,vocab,take,limit,layers=1){
  const E=take((vocab+1)*d),QKV=take(d*3*d),O=take(d*d);
  const A=take(d*4*d),B=take(4*d*d);
  const second=layers===2?{
    qkv:take(d*3*d),o:take(d*d),a:take(d*4*d),b:take(4*d*d)
  }:null;
  const U=take(d*(vocab+1));
  function linear(x,w){
    const n=w.length/x.length,y=new Float64Array(n);
    // All input widths are multiples of four. Preserve left-to-right sums.
    for(let i=0;i<x.length;i+=4){
      const a=x[i],b=x[i+1],c=x[i+2],d0=x[i+3],r=i*n;
      for(let j=0;j<n;j++){
        const k=r+j;
        y[j]=y[j]+a*w[k]+b*w[k+n]+c*w[k+2*n]+d0*w[k+3*n];
      }
    }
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
  function finish(h,mix,o,a,b){
    h=add(h,linear(mix,o));
    const ff=linear(norm(h),a).map(x=>Math.max(0,x));
    return add(h,linear(ff,b));
  }
  function first(ids,last){
    const id=ids[last];
    let h=add(pos[last],embedding[id]);
    const q=posProj[last].slice(0,d);
    for(let i=0;i<d;i++)q[i]=(q[i]+tokenProj[id][i])*inv[id][last];
    const scores=new Float64Array(last+1);
    let max=-Infinity;
    for(let t=0;t<=last;t++){
      const k=tokenProj[ids[t]],p=posProj[t];
      let sum=0;
      for(let i=0;i<d;i++)sum+=q[i]*(k[d+i]+p[d+i]);
      scores[t]=sum*inv[ids[t]][t]/Math.sqrt(d);
      max=Math.max(max,scores[t]);
    }
    const mix=new Float64Array(d);
    let total=0;
    for(let t=0;t<=last;t++){
      const v=tokenProj[ids[t]],p=posProj[t],a=Math.exp(scores[t]-max);
      total+=a;
      const scale=a*inv[ids[t]][t];
      for(let i=0;i<d;i++)mix[i]+=scale*(v[2*d+i]+p[2*d+i]);
    }
    for(let i=0;i<d;i++)mix[i]/=total;
    return finish(h,mix,O,A,B);
  }
  // Causal states are reusable only while both the prefix and positions match.
  const cache=[];
  return tokens=>{
    const ids=tokens.slice(-limit),last=ids.length-1;
    if(!second)return linear(norm(first(ids,last)),U);
    let start=0;
    while(start<=last&&cache[start]?.id===ids[start])start++;
    cache.length=start;
    for(let t=start;t<=last;t++){
      const h=first(ids,t);
      cache.push({id:ids[t],h,qkv:linear(norm(h),second.qkv)});
    }
    const {h,qkv:q}=cache[last];
    const scores=new Float64Array(ids.length),mix=new Float64Array(d);
    let max=-Infinity,total=0;
    for(let t=0;t<=last;t++){
      const k=cache[t].qkv;
      let sum=0;
      for(let i=0;i<d;i++)sum+=q[i]*k[d+i];
      scores[t]=sum/Math.sqrt(d);
      max=Math.max(max,scores[t]);
    }
    for(let t=0;t<=last;t++){
      const v=cache[t].qkv,a=Math.exp(scores[t]-max);
      total+=a;
      for(let i=0;i<d;i++)mix[i]+=a*v[2*d+i];
    }
    for(let i=0;i<d;i++)mix[i]/=total;
    return linear(norm(finish(h,mix,second.o,second.a,second.b)),U);
  };
}
