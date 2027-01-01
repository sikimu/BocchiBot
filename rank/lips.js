'use strict';
// The closed smile and five vowels are drawn in the plane of the face.
// Values are jaw opening, half-width in illustration pixels and lip rounding.
const restingSmile=[0,19,0];
const vowelPoses={
  a:[1,21,.08], i:[.34,22,0], u:[.42,12,.82],
  e:[.72,21,.12], o:[.88,14,1]
};
function lipKeys(part){
  const keys=[];
  const phones=part.phones??[];
  const end=part.wave.length/part.rate;
  for(let i=0;i<phones.length;i++){
    const [phone,start]=phones[i];
    const stop=phones[i+1]?.[1]??end;
    const shut=/^(?:[mpb]y?|N|cl|<.*>|_|[?!])$/.test(phone);
    const pose=shut?restingSmile:vowelPoses[phone.toLowerCase()]??[.22,17,.12];
    // Keep even a two-frame /m/, /p/ or /b/ visible. Anticipate the next
    // sound with a smooth transition and hold the middle of longer vowels.
    const middle=(start+stop)*.5;
    const blend=shut ? Math.min(.025,(stop-start)*.16) : .057;
    keys.push([Math.min(middle,start+blend),pose]);
    if(stop-start>2*blend)keys.push([stop-blend,pose]);
  }
  return keys;
}
function lipPose(keys,part,seconds){
  if(!keys.length||seconds<0||seconds>=part.wave.length/part.rate)return restingSmile;
  let lo=0,hi=keys.length-1;
  const t=seconds+.018;
  while(hi-lo>1){
    const mid=(lo+hi)>>1;
    if(keys[mid][0]<=t)lo=mid;else hi=mid;
  }
  const [a,from]=keys[lo],[b,to]=keys[hi];
  const f=Math.max(0,Math.min(1,(t-a)/(b-a||1)));
  const mix=f*f*(3-2*f);
  const pose=from.map((v,i)=>v+(to[i]-v)*mix);
  if(pose[0]<.015)return restingSmile;

  // Use the final PCM to soften quiet syllables and close during silence.
  const left=Math.max(0,Math.floor((seconds-.033)*part.rate));
  const right=Math.min(part.wave.length,Math.ceil((seconds+.038)*part.rate));
  let power=0;
  for(let i=left;i<right;i+=3)power+=part.wave[i]**2;
  const rms=Math.sqrt(power/Math.ceil((right-left)/3));
  if(rms<.002)return restingSmile;
  pose[0]*=Math.min(1,.48+Math.sqrt(rms*3.9))*Math.min(1,(rms-.002)*105);
  return pose;
}

function createLipSync(canvas){
  const ctx=canvas.getContext('2d');
  const quiet=matchMedia('(prefers-reduced-motion: reduce)');
  // Local coordinates within an 80 x 64 patch in the 1672 x 941 illustration.
  ctx.setTransform(3,0,0,3,120,78);
  ctx.rotate(-.318);
  ctx.lineCap='round';
  ctx.lineJoin='round';
  function path(d,fill,stroke,width){
    const p=new Path2D(d);
    if(fill){ctx.fillStyle=fill;ctx.fill(p)}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke(p)}
    return p;
  }
  function draw([open,w,round]){
    ctx.clearRect(-70,-70,140,140);
    ctx.save();
    ctx.translate(0,7);
    ctx.scale(1,.665);
    const skin=ctx.createRadialGradient(0,0,0,0,0,33);
    skin.addColorStop(0,'#ffcea7');
    skin.addColorStop(.81,'#fccca5');
    skin.addColorStop(1,'#fccca500');
    ctx.fillStyle=skin;
    ctx.fillRect(-33,-33,66,66);
    ctx.restore();

    // The upper lip barely rises. Most of the motion is in the lower lip.
    ctx.save();
    ctx.translate(-2*round,1.6*(1-open)+round*4);
    const h=3+open*14;
    const smile=3-2.2*open-4.1*round;
    const top='M'+(-w)+' 0 Q-3 '+(smile*2)+' '+w+' -.6';
    const bottom=' C'+(w*(.54+.6*round))+' '+(h*1.27)+' '+(-w*(.55+.45*round))+' '+(h*1.36)+' '+(-w)+' 0Z';
    ctx.save();
    ctx.translate(0,h);
    ctx.scale(1,.46);
    const lip=ctx.createRadialGradient(0,1,0,0,1,w*.78);
    lip.addColorStop(0,'#ea82549a');lip.addColorStop(1,'#f0956600');
    ctx.fillStyle=lip;
    ctx.fillRect(-w,-w,w*2,w*2);
    ctx.restore();
    if(open>.028){
      const shade=ctx.createLinearGradient(-w*.5,-2,3,h);
      shade.addColorStop(0,'#642b19');shade.addColorStop(.62,'#ac4b30');shade.addColorStop(1,'#d5764e');
      const mouth=path(top+bottom,shade);
      ctx.save();
      ctx.clip(mouth);
      path('M'+(-w*.72)+' '+h+' Q-3 '+(-.06*h)+' '+(w*1.04)+' '+(.38*h)+' V24 H-16Z','#f18a60bc');
      // Taper the teeth and the edge of the tongue into the corners.
      const teeth=Math.min(3.35,open*8)*(1-.92*round);
      path('M'+(-w*.72)+' -2 V'+smile+' Q-2 '+(smile+2*teeth)+' '+(w*.7)+' 0 V-3Z','#fff2da');
      ctx.restore();
      path(top+bottom,null,'#923e24',1.1);
    }
    path(top,null,'#73321ee6',1.48);
    path('M'+(-w)+' 0 l1.5 .9 M'+w+' -.6 l-1 .9',null,'#712d17',1.4);
    ctx.restore();
  }
  let frame,clock,part,keys;
  function tick(){
    if(quiet.matches){draw(restingSmile);return}
    draw(lipPose(keys,part,clock()));
    frame=requestAnimationFrame(tick);
  }
  function pause(paused){
    cancelAnimationFrame(frame);
    if(paused||!part)draw(restingSmile);
    else tick();
  }
  function stop(){
    part=keys=clock=null;
    pause(true);
  }
  function play(audioPart,getTime){
    part=audioPart;
    keys=lipKeys(part);
    clock=getTime;
    pause(false);
  }
  stop();
  return {stop,play,pause};
}
if(typeof module!=='undefined')module.exports={lipKeys,lipPose};
