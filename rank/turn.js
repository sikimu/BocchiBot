'use strict';
// One cel contains the entire moving arm, its sleeve, and the single leaf.
// Register the drawings to the spine in the resting picture. Switching
// complete poses keeps the wrist and elbow together even on a slow screen.
function createPageTurn(canvas){
  const ctx=canvas.getContext('2d');
  const quiet=matchMedia('(prefers-reduced-motion: reduce)');
  const sheet=name=>canvas.parentElement.querySelector('[data-sheet="'+name+'"]');
  const lift=sheet('lift'),rise=sheet('rise'),fall=sheet('fall');
  const between=sheet('between');
  // Time (seconds) at the end of each exposure, sheet, row.
  const poses=[
    [.13,lift,0], [.22,between,0], [.31,lift,1], [.41,rise,1],
    [.49,between,1], [.56,rise,2], [.63,lift,2], [.71,between,2],
    [.81,fall,0], [.92,fall,1], [1.06,fall,2]
  ];

  // Soft edges meet the stationary illustration away from the fingertips
  // and the moving sheet. Keep the head, other hand and cover stationary.
  const mask=document.createElement('canvas');
  mask.width=976;mask.height=488;
  const pen=mask.getContext('2d');
  pen.filter='blur(5px)';
  pen.fill(new Path2D('M95 231Q126 72 166 35L305 6H550Q720 61 854 46L928 119L1010 174V347L818 333L738 341L415 358L92 329Z'));
  function draw([,image,row]){
    const h=image.naturalHeight/3;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.save();
    ctx.translate(696,384);
    ctx.drawImage(image,0,row*h,image.naturalWidth,h,0,0,976,488);
    ctx.globalCompositeOperation='destination-in';
    ctx.drawImage(mask,0,0);
    ctx.restore();
  }
  let frame;
  function stop(){
    cancelAnimationFrame(frame);
    ctx.clearRect(0,0,canvas.width,canvas.height);
  }
  function play(clock){
    stop();
    if(quiet.matches)return;
    const start=clock();
    let last;
    function tick(){
      const time=clock()-start;
      const pose=poses.find(([end])=>time<end);
      if(!pose||quiet.matches){stop();return}
      if(pose!==last&&pose[1].naturalWidth){
        draw(pose);
        last=pose;
      }
      frame=requestAnimationFrame(tick);
    }
    tick();
  }
  return {play,stop};
}
