'use strict';
// Watch uses a seekable clock. Video capture has its own fixed-rate clock,
// so a paused or hidden ship here never changes the file sent by Share dive.
function replayControls(refresh){
  const $=id=>document.getElementById(id);
  const panel=$('player'),bar=$('seek'),button=$('playPause'),speed=$('replaySpeed');
  const loop=$('loopReplay'),rocket=$('showRocket');
  let time=0,duration=0,paused=false,drag=false,jump=false,rate=1;
  const stopped=()=>paused||drag;
  const enabled=b=>b.getAttribute('aria-pressed')==='true';
  function stamp(t){
    return Math.floor(t/60)+':'+String(Math.floor(t)%60).padStart(2,'0');
  }
  function show(){
    const value=stamp(time);
    if($('played').textContent!==value)$('played').textContent=value;
    if(!drag)bar.value=time;
    bar.style.setProperty('--progress',(100*time/duration)+'%');
    bar.setAttribute('aria-valuetext',value+' of '+stamp(duration));
  }
  function icon(){
    button.setAttribute('aria-label',paused?'Resume replay':'Pause replay');
    button.querySelector('use').setAttribute('href',paused?'#play':'#pause');
  }
  function open(total){
    time=0;duration=total;paused=drag=false;jump=true;
    bar.max=total;rate=Number(speed.value);
    $('duration').textContent=stamp(total);
    panel.hidden=false;icon();show();
  }
  function seek(t){
    time=Math.max(0,Math.min(duration,t));jump=true;
    if(time>=duration-.001&&!drag){time=duration;paused=true}
    icon();show();refresh(true);
  }
  function toggle(){
    if(time>=duration){time=0;jump=true}
    paused=!paused;
    icon();refresh(true);
  }
  button.onclick=toggle;
  bar.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    drag=true;bar.setPointerCapture(e.pointerId);refresh(true);
  };
  bar.oninput=()=>seek(bar.valueAsNumber);
  bar.onlostpointercapture=()=>{
    if(!drag)return;
    drag=false;seek(time);
  };
  speed.onchange=()=>{rate=Number(speed.value);refresh(false)};
  for(const b of [loop,rocket])b.onclick=()=>{
    b.setAttribute('aria-pressed',!enabled(b));refresh(false);
  };
  function key(e){
    if(e.target===speed||e.metaKey||e.ctrlKey||e.altKey)return;
    const k=e.code;
    if(k==='Space'&&!(e.target instanceof HTMLButtonElement)){
      if(!e.repeat)toggle();
    }else if(k==='ArrowLeft'||k==='ArrowRight'){
      seek(time+(k==='ArrowLeft'?-1:1)*(e.shiftKey?1:.25));
    }else if(k==='Home'||k==='End')seek(k==='Home'?0:duration);
    else return;
    e.preventDefault();
  }
  function advance(dt){
    if(!stopped()&&!jump)time+=dt*rate;
    if(time>=duration&&!stopped()){
      if(!enabled(loop))return null;
      time%=duration;jump=true;
    }
    show();
    const frame={time,jump};jump=false;
    return frame;
  }
  function close(){panel.hidden=true;paused=drag=false}
  return {open,close,advance,key,get active(){return !panel.hidden},get paused(){return stopped()},
    get ship(){return enabled(rocket)},pause(){if(!paused)toggle()}};
}

// Find the recorded point on either side of the playhead. Interpolate the
// center in fixed point so even slow playback at depth stays on the route.
function replayFrame(frames,time){
  let lo=0,hi=frames.length;
  while(lo+1<hi){
    const m=(lo+hi)>>1;
    if(frames[m].time<=time)lo=m;
    else hi=m;
  }
  const a=frames[lo],b=frames[lo+1];
  if(!b||time<=a.time)return a;
  const t=(time-a.time)/(b.time-a.time),lerp=(a,b)=>a+(b-a)*t;
  const bits=b.c.bits,shift=BigInt(bits-a.c.bits),weight=BigInt(Math.round(t*2**40));
  const center=(a,b)=>{const v=a<<shift;return v+(((b-v)*weight)>>40n)};
  const c={...a.c,bits,z:lerp(a.c.z,b.c.z),x:center(a.c.x,b.c.x),y:center(a.c.y,b.c.y)};
  return {...a,c,time,points:c.z*100,angle:lerp(a.angle,b.angle),ax:lerp(a.ax,b.ax),
    ay:lerp(a.ay,b.ay),pitch:2*Math.round(lerp(a.pitch,b.pitch)/2),velocity:lerp(a.velocity,b.velocity)};
}
