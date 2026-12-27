'use strict';
// Look for clusters of small, positive escape distances. Solid interiors
// return zero. A cluster of fine filaments makes a better destination than
// a single close pass along a smooth wall.
function autoDive(camera,home){
  const grid=new Float64Array(15*15);
  let scan=0,x=0,y=0,vx=0,vy=0,speed=0,backTo=null,empty=0;
  function focus(){
    const w=16*Math.max(1,camera.aspect),h=w/camera.aspect;
    const distance=Mandelbrot.distanceAt(camera,w,h);
    let index=0;
    for(let j=-7;j<=7;j++)for(let i=-7;i<=7;i++){
      const d=distance(w/2+i,h/2+j);
      grid[index++]=d>0?Math.exp(-3*d):0;
    }
    let best=0;
    x=y=0;
    for(let j=-6;j<=6;j++)for(let i=-6;i<=6;i++){
      let detail=0;
      for(let k=(j+6)*15+i+6,end=k+45;k<end;k+=15)detail+=grid[k]+grid[k+1]+grid[k+2];
      const score=detail/(6+.32*(i*i+j*j));
      if(score>best){
        best=score;
        x=2.7*i/w;y=2.7*j/h;
      }
    }
    return best>.018;
  }
  return dt=>{
    // Probe a small patch twice a second. Ease the zoom pivot between
    // samples so a change of branch never produces a jump in the image.
    scan-=dt;
    if(scan<=0){
      // Once the shared orbit uses nearly all the renderer's iterations,
      // pull back while there is still detail to see.
      if(camera.z>=7&&backTo===null){
        const {first,limit}=Mandelbrot.reference(camera);
        if(first>.85*limit)backTo=Math.max(0,camera.z-32);
      }
      if(focus()){
        empty=0;
        if(backTo!==null&&camera.z<=backTo)backTo=null;
      }else{
        // Leave enough room to find a different branch before diving again.
        backTo??=Math.max(0,camera.z-10);
        empty+=.2;
      }
      if(backTo!==null)x=y=0;
      scan=backTo===null ? .5 : .2;
    }
    const mix=-Math.expm1(-dt*6);
    vx+=(x-vx)*mix;vy+=(y-vy)*mix;
    // Accelerate only while crossing a featureless view, never just
    // because the zoom multiplier is large.
    const reverse=Math.min(1.6+8*empty*empty,Math.max(1.6,camera.z*2));
    speed+=((backTo===null ? .88 : -reverse)-speed)*mix;
    const dz=Math.max(-camera.z,speed*dt);
    if(dz)Mandelbrot.advance(camera,dz,vx,vy);
    // A manual pan can leave even the 1× view far from the set. Drift
    // back toward the overview until another edge comes into range.
    if(backTo!==null&&camera.z===0){
      const shift=BigInt(camera.bits-home.bits),t=BigInt(Math.round(-Math.expm1(-dt*3)*65536));
      camera.x+=((home.x<<shift)-camera.x)*t>>16n;
      camera.y+=((home.y<<shift)-camera.y)*t>>16n;
    }
  };
}

// Shared launch points for flat and immersive exploration.
const exploreViews=[
  [-0x96b3fdbfef8e9ccaf9121d593f4d3966n,0x7e340bd6836160a77f4cb04d6211eab1n,24],
  [-1.768,0,6.4],
  [-.101096363845622,.956286510809142,10],
  [-.743643887037151,.13182590420533,16],
  [-.745,.113,8.5]
];
function explorePlace([x,y,z]){
  const fixed=v=>typeof v==='bigint'?v:BigInt(Math.round(v*2**52))<<76n;
  return {x:fixed(x),y:fixed(y),z};
}

// Only attach free navigation while Explore owns the canvas. The scored
// flight keeps its own pointer lock, steering, timers and replay history.
function fractalExplorer(surface,w,h,wake){
  const $=id=>document.getElementById(id);
  const controller=new AbortController();
  const on=(target,event,fn)=>target.addEventListener(event,fn,{signal:controller.signal});
  function overview(){
    const c=Mandelbrot.camera(w/h);
    // Leave room below the lower tip for the controls on landscape screens.
    c.span=Math.max(3.18/c.aspect,2.55+420/h);
    if(c.aspect>1)Mandelbrot.pan(c,0,Math.min(.085,40/h));
    return c;
  }
  const camera=overview();
  const pointers=new Map(),keys=new Set();
  const clamp=(n,limit)=>Math.max(-limit,Math.min(limit,n));
  const touch=matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0;
  $('zoomHint').textContent=touch?'Pinch to zoom':'Scroll to zoom';
  $('stopHint').textContent=touch?'Tap to stop':'Click to stop';
  const originalLabel=surface.getAttribute('aria-label');
  surface.setAttribute('aria-label','Mandelbrot set. '+$('exploreHint').textContent);
  let ax=0,ay=0,rate=0,remaining=0,tap,lastTap,pinchSpeed=0,pinchTime=0;
  let auto=null,zen=false;
  const aim=(x,y)=>{ax=x/w-.5;ay=y/h-.5};
  function setAuto(on){
    if(on===!!auto)return;
    auto=on?autoDive(camera,overview()):null;
    const button=$('autoView');
    button.setAttribute('aria-pressed',String(on));
    button.querySelector('use').setAttribute('href',on?'#pause':'#play');
    button.title=(on?'Pause':'Start')+' automatic zoom (Space)';
  }
  function toggleAuto(){
    const start=!auto;
    cancel();
    setAuto(start);
    wake();
  }
  function setZen(on){
    zen=on;
    if(!zen)showZoom();
    document.body.toggleAttribute('data-zen',on);
    $('announce').textContent=on?'Zen mode. Tap, click or press Z to show controls.':'Explore controls visible.';
  }
  function stopMotion(){
    rate=remaining=pinchSpeed=0;
    keys.clear();
  }
  function cancel(){
    stopMotion();pointers.clear();tap=lastTap=null;
  }
  function takeControl(){
    stopMotion();setAuto(false);
  }
  function resize(width,height){
    const initial=overview();
    const fitted=camera.z===0&&camera.x===initial.x&&camera.y===initial.y;
    cancel();w=width;h=height;
    if(fitted)Object.assign(camera,overview());
    else{camera.aspect=w/h;camera.span=overview().span}
    if(auto)auto=autoDive(camera,overview());
  }
  function zoom(dz){
    if(!Number.isFinite(dz)||!dz)return;
    // A zoom-in followed by a zoom-out can leave a few ulps above 1×.
    if(dz<0&&camera.z+dz<=1e-12){dz=-camera.z;rate=remaining=0}
    Mandelbrot.advance(camera,dz,ax,ay);
  }
  function nudge(amount,x=w/2,y=h/2){
    setAuto(false);
    rate=0;aim(x,y);
    remaining=(remaining*amount>0?remaining:0)+amount;
    wake();
  }
  // The first view is the spiral from the start screen. The other stops
  // include a satellite set, filaments and the curls of Seahorse Valley.
  let next=0;
  function view(location){
    cancel();
    Object.assign(camera,overview());
    if(location){
      Object.assign(camera,explorePlace(location));
      if(auto)auto=autoDive(camera,overview());
    }else setAuto(false);
    wake();
  }
  on($('autoView'),'click',toggleAuto);
  on($('zenView'),'click',()=>setZen(true));
  on($('newView'),'click',()=>view(exploreViews[next++%exploreViews.length]));
  on($('resetView'),'click',()=>view());
  on($('zoomIn'),'click',()=>nudge(1));
  on($('zoomOut'),'click',()=>nudge(-1));

  on(surface,'wheel',e=>{
    e.preventDefault();
    if(!e.deltaY)return;
    setAuto(false);
    aim(e.clientX,e.clientY);
    const delta=-e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?h:1);
    if(e.ctrlKey){
      // Trackpad pinch sends a scale gesture as a series of Ctrl-wheels.
      rate=remaining=0;zoom(clamp(delta*.014,1));
    }else{
      remaining=0;
      rate=clamp(rate+delta*.012,6);
      if(Math.abs(rate)<.025)rate=0;
    }
    wake();
  });
  on(surface,'dblclick',e=>{
    if(e.pointerType!=='touch'&&!e.sourceCapabilities?.firesTouchEvents)nudge(e.shiftKey?-1:1,e.clientX,e.clientY);
  });
  on(surface,'pointerdown',e=>{
    if(e.button!==0||pointers.size>=2)return;
    // A tap in Zen only reveals the controls. Wait for real movement
    // before handing the camera back to a drag or pinch.
    const reveal=zen&&!pointers.size;
    if(!reveal)takeControl();
    surface.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    tap=(reveal||e.pointerType==='touch')&&pointers.size===1?{x:e.clientX,y:e.clientY,t:e.timeStamp,reveal}:null;
    if(pointers.size===2){lastTap=null;pinchTime=e.timeStamp}
    if(!reveal)wake();
  });
  on(surface,'pointermove',e=>{
    const p=pointers.get(e.pointerId);
    if(!p){
      if(rate&&e.pointerType==='mouse')aim(e.clientX,e.clientY);
      return;
    }
    const x=e.clientX,y=e.clientY;
    if(tap){
      const moved=Math.hypot(x-tap.x,y-tap.y)>8;
      if(tap.reveal){
        if(!moved)return;
        takeControl();
      }
      if(moved)tap=null;
    }
    const other=pointers.size===2&&Array.from(pointers.values()).find(q=>q!==p);
    // Move the old pinch midpoint to the new one before scaling about it.
    // This keeps the same point between both fingers as they move together.
    const scale=other ? .5 : 1;
    Mandelbrot.pan(camera,scale*(p.x-x)/w,scale*(p.y-y)/h);
    if(other){
      const dist=(a,b)=>Math.max(4,Math.hypot(a-other.x,b-other.y));
      const dz=Math.log2(dist(x,y)/dist(p.x,p.y));
      aim((x+other.x)/2,(y+other.y)/2);
      zoom(dz);
      pinchSpeed=clamp(pinchSpeed*Math.exp((pinchTime-e.timeStamp)/75)+dz*12,5);
      pinchTime=e.timeStamp;
    }else if(x!==p.x||y!==p.y)pinchSpeed=0;
    p.x=x;p.y=y;wake();
  });
  function release(e){
    if(!pointers.delete(e.pointerId))return;
    if(e.type!=='pointerup'){cancel();wake();return}
    if(tap?.reveal){tap=lastTap=null;setZen(false);return}
    if(tap&&e.timeStamp-tap.t<300){
      if(lastTap&&tap.t-lastTap.t<340&&Math.hypot(tap.x-lastTap.x,tap.y-lastTap.y)<28){
        nudge(1,tap.x,tap.y);lastTap=null;
      }else lastTap=tap;
    }
    tap=null;
    if(!pointers.size&&e.timeStamp-pinchTime<100&&Math.abs(pinchSpeed)>.3)
      remaining=pinchSpeed*.38;
    wake();
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])on(surface,type,release);
  const directions=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyA','KeyD','KeyW','KeyS'];
  function key(e){
    const k=e.code;
    if(k==='KeyZ'||(zen&&k==='Escape')){if(!e.repeat)setZen(!zen)}
    else if(directions.includes(k)){setAuto(false);keys.add(k);wake()}
    else if(k==='Equal'||k==='NumpadAdd')nudge(1);
    else if(k==='Minus'||k==='NumpadSubtract')nudge(-1);
    else if(k==='KeyR'||k==='Home'||k==='Digit0')view();
    else if(k==='Space'&&!(e.target instanceof HTMLButtonElement)){
      if(e.repeat)return;
      if(rate||remaining||keys.size){takeControl();wake()}
      else toggleAuto();
    }
    else return;
    e.preventDefault();
  }
  on(window,'keyup',e=>keys.delete(e.code));
  function showZoom(){
    const label=Mandelbrot.zoomText(camera.z);
    if($('zoomLevel').textContent!==label)$('zoomLevel').textContent=label;
    const out=$('zoomOut'),disabled=camera.z===0&&!remaining;
    if(out.disabled!==disabled)out.disabled=disabled;
  }
  function step(dt){
    if(auto)auto(dt);
    if(keys.size){
      const down=(a,b)=>Number(keys.has(a)||keys.has(b));
      const dx=down('ArrowRight','KeyD')-down('ArrowLeft','KeyA');
      const dy=down('ArrowDown','KeyS')-down('ArrowUp','KeyW');
      const travel=Math.min(w,h)*dt*.62;
      Mandelbrot.pan(camera,dx*travel/w,dy*travel/h);
    }
    if(remaining){
      const dz=Math.abs(remaining)<.001?remaining:remaining*-Math.expm1(-dt*9);
      remaining-=dz;zoom(dz);
    }else if(rate)zoom(rate*dt);
    if(!zen)showZoom();
    return !!(auto||rate||remaining||keys.size);
  }
  function close(){
    controller.abort();cancel();
    setAuto(false);
    if(zen)setZen(false);
    surface.setAttribute('aria-label',originalLabel);
  }
  return {camera,step,resize,key,cancel,close,get zen(){return zen},get automatic(){return !!auto},get dragging(){return pointers.size>0}};
}
