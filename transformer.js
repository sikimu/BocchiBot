'use strict';
// TRF1: one causal attention head. Only the last query needs an output.
function transformer(d,vocab,take){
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
  return tokens=>{
    const context=[vocab,...tokens.slice(-31)];
    let h;
    const rows=context.map((id,t)=>{
      h=Float64Array.from({length:d},(_,j)=>{
        const angle=t/10000**(2*Math.floor(j/2)/d);
        return E[id*d+j]+(j%2?Math.cos(angle):Math.sin(angle));
      });
      return linear(norm(h),QKV);
    });
    const q=rows[rows.length-1].subarray(0,d);
    const scores=rows.map(row=>q.reduce((s,a,i)=>s+a*row[d+i],0)/Math.sqrt(d));
    const max=Math.max(...scores);
    const weights=scores.map(s=>Math.exp(s-max));
    const total=weights.reduce((a,b)=>a+b,0);
    const mix=new Float64Array(d);
    rows.forEach((row,t)=>{
      for(let i=0;i<d;i++)mix[i]+=weights[t]/total*row[2*d+i];
    });
    h=add(h,linear(mix,O));
    const ff=linear(norm(h),A).map(x=>Math.max(0,x));
    return linear(norm(add(h,linear(ff,B))),U);
  };
}
