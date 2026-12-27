'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const cap=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const lowMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const surface=$('flight');
  const keyAudio='fractalDiving.audio';
  const read=k=>{try{return localStorage.getItem(k)}catch{return null}};
  function save(k,v){try{localStorage.setItem(k,String(v))}catch{}}
  const exploreHost=location.hostname==='explore.fractaldiver.com';
  const mainHost=['fractaldiver.com','www.fractaldiver.com','fractal-diver.vercel.app'].includes(location.hostname);
  const linkedRide=new URLSearchParams(location.search).get('icon');
  const savedRide=exploreHost?new URLSearchParams(location.hash.slice(1)).get('theme'):read('fractalDiver.vehicle');
  let ride=[linkedRide,savedRide].find(id=>Object.hasOwn(vehicles,id))??'bug';
  const display=diveCursor(surface,ride);
  let drop=false,keyBest,record;
  // Share the selected icon and mode, leaving unrelated query parameters local.
  const gameLink=()=>'https://fractaldiver.com/?icon='+ride+(drop?'#drop':'');
  // The boards and old personal bests encode log2(zoom) in hundredths.
  // Use the same precision everywhere a score is shown, even during replay.
  const scoreText=n=>Mandelbrot.zoomText(Math.floor(n)/100);
  let sound=read(keyAudio)!=='0',context,music;
  const phoneAudio=window.webkit?.messageHandlers?.gameAudio;
  const ios=phoneAudio||/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  let audioActive=false;
  function audioSession(on){
    if(!ios||on===audioActive)return;
    audioActive=on;
    try{if(navigator.audioSession)navigator.audioSession.type=on?'playback':'auto'}catch{}
    phoneAudio?.postMessage(on);
  }
  function resumeAudio(){
    if(context&&['suspended','interrupted'].includes(context.state)){
      context.resume().catch(()=>{if(sound&&audioActive)notice('Tap the speaker to restart audio')});
    }
  }
  function soundIcon(){
    $('audio').setAttribute('aria-label',sound?'Mute sound':'Enable sound');
    $('audio').setAttribute('aria-pressed',sound);
    $('audio').querySelector('use').setAttribute('href',sound?'#sound':'#muted');
  }
  function armAudio(){
    if(!sound)return;
    try{
      audioSession(true);
      if(!context||context.state==='closed'){
        context=new AudioContext();
        context.onstatechange=()=>{
          if(audioActive&&!document.hidden&&context.state==='interrupted')resumeAudio();
        };
        music=fractalMusic(context);
      }
      resumeAudio();
    }catch{
      context?.close().catch(()=>{});context=music=null;
      audioSession(false);sound=false;soundIcon();notice('Audio unavailable. Tap the speaker to retry.');
    }
  }
  function toggleSound(){
    sound=!sound;save(keyAudio,+sound);
    if(state==='explore'){
      if(sound)wakeExplorer();else quietExplorer();
      soundIcon();return;
    }
    if(sound&&(state==='play'||state==='replay'))armAudio();
    else audioSession(false);
    soundIcon();
    music?.play(sound&&(state==='play'||state==='replay'));
  }
  soundIcon();
  const held=new Set(),touches=new Map(),body=document.body;
  const approachSpeed=.14,approachSeconds=2,rampSeconds=.6;
  const impactHold=.09,pullbackSeconds=1.5,zoomOutEnd=impactHold+pullbackSeconds;
  const rewindEnd=zoomOutEnd+.22,videoEnd=zoomOutEnd+1.11;
  let w,h,u,dpr,mandel,started=false,dirty=true,last=0,raf=0,inVR=false;
  let elapsed=0,velocity=0,boost=0,fast=false,high=false,points=0;
  let state='home',mouseHeld=false,hand=null,clock=0;
  let inputX=0,inputY=0,tiltX=0,tiltY=0,moveX=0,moveY=0;
  let cam,ax=0,ay=0,angle=0,pitch=0,flat=0,probeTime=0,density=1,fpsClock=0,fpsFrames=0;
  let inside=true,locked=false,clearHull=false,unranked=false;
  const easyMessage="Too easy. Score doesn't count towards the leaderboard but you can still go there.";
  let history=[],videoTick=-1,watching=false,recording=false,playTime=0,playIndex=0,reverse=0;
  let noticeEnd=0,starting=false,cause='';
  const position=()=>({x:w*(.5+ax),y:h*(.5+ay),angle,pitch});
  function notice(text,seconds=1.65){
    $('notice').textContent=text;$('notice').classList.toggle('show',!!text);noticeEnd=clock+seconds;
  }
  const tilt=motionInput(notice);
  const mouse=flightMouse(surface,pause);
  const boards=leaderboards(read,save,scoreText,()=>drop);
  const dropSpeed=2;
  function chooseMode(isDrop){
    if(state!=='home'||starting)return;
    drop=isDrop;
    body.dataset.mode=drop?'drop':'dive';
    $('diveMode').setAttribute('aria-pressed',!drop);
    $('dropMode').setAttribute('aria-pressed',drop);
    const [first,second]=drop
      ?['Cross the edge freely at '+dropSpeed+'× speed.','Avoid solid color. The gray zone is unranked.']
      :['Pick a side before the shield drops.','Stay there and keep the edge in sight.'];
    $('rules').replaceChildren(first,document.createElement('br'),second);
    surface.setAttribute('aria-label',first+' '+second);
    $('start').querySelector('span').textContent=drop?'Start drop':'Start dive';
    $('shareDive').querySelector('span').textContent=drop?'Share drop':'Share dive';
    $('bestHud').setAttribute('aria-label',drop?'Drop leaderboard':'Dive leaderboard');
    keyBest=drop?'fractalDiver.drop.best':'fractalDiving.hard.best.v2';
    record=Math.max(0,Number(read(keyBest))||0);
    $('best').textContent=scoreText(record);
  }
  for(const id of ['dive','drop'])$(id+'Mode').onclick=()=>{
    if(starting)return;
    chooseMode(id==='drop');
    const url=new URL(location.href);
    url.hash=drop?'drop':'';
    window.history.replaceState(null,'',url);
  };
  // The leaderboard checks zoom against simulation time. Keep real time
  // for controls and replay, and advance the dive clock with the camera.
  let diveTime=0;
  function diveRate(depth){
    return boards.mobile ? .5+.2*(1-Math.exp(-depth/45)) : 1;
  }
  // Put both ways to play first in the touch layout and in VoiceOver order.
  if(ios||matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0){
    $('next').after($('replay'));
    $('replay').classList.add('primary');
  }
  const share=sharing(t=>$('feedback').textContent=t,()=>sound&&music?.track());
  const modalOpen=()=>boards.open||$('rides').open;
  const backdrop={time:0,x:0,y:0,aimX:0,aimY:0,view:null};
  let explorer,exploreAudio=false,quietTimer;
  function quietExplorer(){
    clearTimeout(quietTimer);
    if(exploreAudio){music?.play(false);audioSession(false);exploreAudio=false}
  }
  function wakeExplorer(){
    if(inVR)return;
    if(sound&&!exploreAudio){
      armAudio();
      if(music){music.play(true);exploreAudio=true}
    }
    if(!raf)last=performance.now();
    schedule();
  }
  function openExplorer(){
    if(state!=='home'||starting||modalOpen())return;
    display.clear();mandel.reset();
    explorer=fractalExplorer(surface,w,h,wakeExplorer);
    changeState('explore');
    $('announce').textContent='Explore the Mandelbrot set. '+$('exploreHint').textContent;
  }
  function leaveExplorer(){
    if(state!=='explore')return;
    if(exploreHost){location.assign(gameLink());return}
    if(window.history.state?.fromMenu)window.history.back();
    else{
      window.history.replaceState(null,'',location.pathname+location.search);
      home();
    }
  }
  function updateRideLinks(){
    if(location.protocol==='https:'||location.protocol==='http:'){
      const url=new URL(location.href);
      url.searchParams.set('icon',ride);
      window.history.replaceState(window.history.state,'',url);
    }
    $('exploreLink').href=mainHost?'https://explore.fractaldiver.com/?icon='+ride:'#explore';
  }
  function syncLocation(){
    if(exploreHost){
      document.title='Explore · Fractal Diver';
      openExplorer();
    }else if(location.hash==='#explore'){
      if(mainHost)location.replace($('exploreLink').href);
      else openExplorer();
    }else if(state==='explore')home();
    else chooseMode(location.hash==='#drop');
  }
  window.addEventListener('hashchange',syncLocation);
  if(!mainHost)$('exploreLink').onclick=e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
    e.preventDefault();
    if(starting)return;
    window.history.pushState({fromMenu:true},'','#explore');
    openExplorer();
  };
  $('exploreBack').onclick=leaveExplorer;
  function changeState(s){
    if(state==='home')releaseView();
    if(state==='explore'){quietExplorer();explorer.close();explorer=null}
    body.dataset.state=state=s;dirty=true;
    if(document.activeElement?.matches('button,a'))document.activeElement.blur();
    if(s==='play')mouse.begin();
    else{
      mouse.end();resetControls();tilt.stop();notice('');
    }
    if(s==='over'||s==='paused'){
      const pause=s==='paused';
      $('status').textContent=pause?(drop?'Fractal Diver · Drop':'Fractal Diver'):cause;
      $('rankRun').hidden=pause;
      if(!pause&&unranked)$('rankRun').querySelector('span').textContent='Leaderboard';
      $('resultTitle').textContent=pause?'Paused':'Crashed';
      $('finalDepth').textContent=scoreText(points);
      $('message').textContent=elapsed.toFixed(1)+' s  ·  '+(unranked?'Unranked':!pause&&high?'New best!':'Best '+scoreText(record));
      $('next').querySelector('span').textContent=pause?'Resume':drop?'Drop again':'Dive again';
      $('next').querySelector('use').setAttribute('href',pause?'#play':'#again');
      $('announce').textContent=(pause?'Paused':cause)+' at '+scoreText(points)+'. '+$('message').textContent;
    }
    if(s==='rewind')music?.impact();
    else music?.play(sound&&(s==='play'||(s==='replay'&&!player.paused)));
    if(!['play','replay','rewind'].includes(s))audioSession(false);
    schedule();
  }
  function resetControls(){
    held.clear();touches.clear();hand=null;mouseHeld=false;
    inputX=inputY=tiltX=tiltY=0;
    body.dataset.boost='false';
  }
  function measure(){
    const W=document.documentElement.clientWidth,H=document.documentElement.clientHeight;
    if(!W||!H)return;
    if(w&&state==='play'&&(w>h)!==(W>H))pause();
    w=W;h=H;u=Math.min(w,h);
    explorer?.resize(w,h);
    if(state==='play'||state==='paused'){
      cam.aspect=w/h;cam.span=initialCamera().span;
      flat=0;mandel.reset();
    }
    dpr=Math.min(window.devicePixelRatio||1,Math.sqrt(5300000/(w*h)));
    display.change(w,h,dpr);dirty=true;releaseView();schedule();
  }
  function initialCamera(){
    const c=Mandelbrot.camera(w/h);
    // Start clear of the edge, even with the minimum ship size on phones.
    const unit=1n<<BigInt(c.bits);
    c.x=-unit/5n;
    c.span=4*3.55/Math.min(1,c.aspect);
    return c;
  }
  function setText(id,value){
    if($(id).textContent!==value)$(id).textContent=value;
  }
  const stripe=$('needle');
  function inNeedle(point,box){
    return !!box&&point.x>=box.left&&point.x<=box.right&&point.y>=box.top&&point.y<=box.bottom;
  }
  function crossesNeedle(a,b,box){
    if(!box)return false;
    let lo=0,hi=1;
    for(const [start,end,min,max] of [[a.x,b.x,box.left,box.right],[a.y,b.y,box.top,box.bottom]]){
      const d=end-start;
      if(!d){if(start<min||start>max)return false;continue}
      const t=(min-start)/d,u=(max-start)/d;
      lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));
      if(lo>hi)return false;
    }
    return true;
  }
  function markNeedle(point){
    const box=Mandelbrot.needle(cam,w,h);
    if(!box){
      if(!stripe.hidden)stripe.hidden=true;
      return false;
    }
    const {left,right,top,bottom}=box;
    stripe.style.transform='translate('+left+'px,'+top+'px)';
    stripe.style.width=(right-left)+'px';
    stripe.style.height=(bottom-top)+'px';
    if(stripe.hidden)stripe.hidden=false;
    return inNeedle(point,box);
  }
  function zone(warning,restricted){
    if(restricted){
      setText('zone',easyMessage);
      if(body.dataset.side!=='easy')body.dataset.side='easy';
      return;
    }
    if(drop){
      setText('zone',locked?'Drop':'Drop in '+Math.max(1,Math.ceil(approachSeconds-diveTime)));
      if(body.dataset.side!=='drop')body.dataset.side='drop';
      return;
    }
    const side=inside?'Inside':'Outside';
    setText('zone',warning?'Move off the edge':locked?side+' · '+(inside?'Stay in':'Stay out'):'Shield · '+side);
    const color=warning?'edge':locked?(inside?'inside':'outside'):'shield';
    if(body.dataset.side!==color)body.dataset.side=color;
  }
  function score(){
    setText('depth',scoreText(points));
    setText('measure',unranked?'Unranked zoom':'Zoom');
  }
  async function start(resuming=false){
    if(starting||watching||inVR)return;
    starting=true;
    resetControls();fast=false;
    const s=state;
    // Start the permission request directly within the original tap.
    const motionReady=tilt.start();
    display.reset();armAudio();
    await motionReady;
    starting=false;
    if(s!==state||document.hidden){tilt.stop();audioSession(false);return}
    if(!resuming){
      inside=!drop;locked=clearHull=unranked=false;
      boards.start();
      share.clean();$('feedback').textContent='';
      points=elapsed=diveTime=boost=0;velocity=approachSpeed;
      high=fast=false;cause='';
      cam=initialCamera();ax=ay=moveX=moveY=angle=pitch=flat=probeTime=0;
      density=1;history=[];reverse=0;
    }
    flat=0;mandel.reset();
    last=performance.now();fpsFrames=0;fpsClock=clock;
    changeState('play');score();
    if(!resuming)remember();
    $('announce').textContent=resuming?'Resumed':$('rules').innerText;
  }
  function pause(){
    if(inVR)return;
    if(state==='explore'){
      explorer.cancel();quietExplorer();schedule();return;
    }
    if(state!=='play')return;
    changeState('paused');
  }
  function resume(){if(state==='paused')start(true)}
  function home(){
    display.reset();display.clear();history=[];share.clean();
    backdrop.x=backdrop.y=backdrop.aimX=backdrop.aimY=0;
    changeState('home');
    chooseMode(location.hash==='#drop');
  }
  function action(){
    if(watching)return;
    if(state==='paused')resume();
    else if(state==='home'||state==='over')start();
    else if(state==='play')pause();
  }
  function crash(reason){
    if(!watching){
      cause=reason;
      boards.finish(Math.floor(points),diveTime,inside,!unranked);
      high=!unranked&&Math.floor(points)>record;
      if(high){record=Math.floor(points);save(keyBest,record);$('best').textContent=scoreText(record)}
    }
    reverse=0;
    changeState('rewind');
    $('flash').classList.add('impact');
  }
  function steer(dt){
    const dx=Number(held.has('KeyD')||held.has('ArrowRight'))-Number(held.has('KeyA')||held.has('ArrowLeft'));
    const dy=Number(held.has('KeyS')||held.has('ArrowDown'))-Number(held.has('KeyW')||held.has('ArrowUp'));
    const sensor=tilt.value();
    if((ax||ay)&&touches.size){
      Mandelbrot.pan(cam,ax,ay);ax=ay=0;display.reset();
    }
    if(!locked&&diveTime>=approachSeconds){
      locked=true;
      if(!drop){
        const p=position();
        inside=Mandelbrot.distanceAt(cam,w,h)(p.x,p.y)===0;
        clearHull=!display.contact(cam,p,p,inside);
        $('announce').textContent=inside?'Shield down. Stay inside.':'Shield down. Stay outside.';
      }
    }
    const fire=locked&&(held.has('ShiftLeft')||held.has('ShiftRight')||touches.size>1||mouseHeld);
    if(fire!==fast){
      fast=fire;body.dataset.boost=String(fast);
    }
    boost+=((fast?1:0)-boost)*(1-Math.exp(-dt*10));
    const prev=position();
    const movement=mouse.step(dt,prev,w,h,drop?0:display.padding);
    let vx=inputX+movement.dx,vy=inputY+movement.dy;
    inputX=inputY=0;
    if(movement.pointing){
      vx=movement.dx;vy=movement.dy;
    }else if(dx||dy){
      const step=dt*u*.73/Math.hypot(dx,dy);
      vx+=dx*step;vy+=dy*step;
    }else if(sensor&&hand===null){
      const weight=1-Math.exp(-dt*26);
      tiltX+=(sensor.x-tiltX)*weight;tiltY+=(sensor.y-tiltY)*weight;
      vx+=tiltX*u*.73*dt;vy+=tiltY*u*.73*dt;
    }
    const speedPx=Math.hypot(vx,vy)/Math.max(.001,dt);
    if(!drop&&speedPx>6){
      const turn=Math.atan2(vx,-vy)-angle;
      // Avoid twitchy headings at walking speed, especially at 120 Hz.
      const response=movement.dx||movement.dy?Math.min(21,5+speedPx*.15):20;
      angle+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-dt*response));
    }
    // Give the pilot a chance to circle the set. Boost engages when the shield drops.
    const rate=diveTime<approachSeconds ? 1 : diveRate(cam.z);
    const diveStep=dt*rate;
    const t=cap((diveTime-approachSeconds)/rampSeconds,0,1);
    const cruise=(2.5+1.7*(1-Math.exp(-cam.z*.021)))*(drop?dropSpeed:1);
    const speed=approachSpeed+(cruise-approachSpeed)*t*t*(3-2*t);
    const diveSpeed=speed+(cruise*2.8-speed)*boost;
    velocity=diveSpeed*rate;
    if(!drop)pitch=display.pitch(velocity);
    // Lock the center immediately. A wing already across the edge at
    // shield expiry gets a chance to clear before the full hull is armed.
    const here={x:prev.x+vx,y:prev.y+vy,angle,pitch};
    const box=Mandelbrot.needle(cam,w,h),wasEasy=inNeedle(prev,box),enteringEasy=inNeedle(here,box);
    const contact=!drop&&locked&&!wasEasy&&!enteringEasy&&display.contact(cam,prev,here,inside,!clearHull);
    if(crossesNeedle(prev,contact||here,box))unranked=true;
    if(contact)({angle,pitch}=contact);
    if(movement.pointing){
      const dest=contact||here;
      ax=dest.x/w-.5;ay=dest.y/h-.5;
      moveX=moveY=0;
    }else{
      moveX=contact?contact.x-prev.x:vx;moveY=contact?contact.y-prev.y:vy;
      if(mouse.relative&&!touches.size&&!contact){
        // Camera pan + change in ship offset must equal the swept motion
        // above. Recentring alone must never steer the ship into a wall.
        const ox=ax*w,oy=ay*h;
        const next=mouse.follow(dt,ox,oy,movement.dx,movement.dy,u);
        moveX+=ox-next.x;moveY+=oy-next.y;
        ax=next.x/w;ay=next.y/h;
      }
      if(moveX||moveY)Mandelbrot.pan(cam,moveX/w,moveY/h);
    }
    if(!drop&&(!locked||!clearHull||wasEasy||enteringEasy)){
      const ship=position();
      if(!locked||wasEasy||enteringEasy){
        inside=Mandelbrot.distanceAt(cam,w,h)(ship.x,ship.y)===0;
        if(locked)clearHull=!display.contact(cam,ship,ship,inside);
      }
      else if(!contact)clearHull=!display.contact(cam,ship,ship,inside);
    }
    if(!contact){
      Mandelbrot.advance(cam,diveSpeed*diveStep,ax,ay);
      diveTime+=diveStep;
    }
    elapsed+=dt;points=cam.z*100;
    score();remember();
    if(contact)crash(inside?'Left the set':'Fractal contact');
  }
  function remember(){
    history.push({time:elapsed,points,velocity,fast,locked,inside,c:{...cam},moveX,moveY,ax,ay,angle,pitch});
  }
  function load(frame){
    ({points,velocity,fast,locked,inside,moveX,moveY,ax,ay,angle,pitch}=frame);cam=frame.c;
  }
  const player=replayControls(resetAudio=>{
    if(!player.active)return;
    display.reset();last=performance.now();
    if(resetAudio){
      music?.play(false);
      if(sound&&!player.paused&&state==='replay')music?.play(true);
    }
    dirty=true;schedule();
  });
  function watch(dt){
    const sample=player.advance(dt);
    if(!sample){
      reverse=rewindEnd;drawRewind();finish();return;
    }
    const end=history.at(-1);
    if(sample.jump){
      display.reset();$('flash').classList.remove('impact');
    }
    if(sample.time>=end.time){
      load(end);score();
      if(state!=='rewind'){
        if(!sample.jump&&(drop||player.ship))crash();
        else changeState('rewind');
      }
      reverse=sample.time-end.time;drawRewind();
    }else{
      if(state!=='replay'){
        music?.play(false);changeState('replay');
        $('flash').classList.remove('impact');
      }
      const pose=replayFrame(history,sample.time);
      // The trail follows the actual distance between displayed frames,
      // independent of the recording rate and selected playback speed.
      const old=cam;
      load(pose);playTime=sample.time;
      if(!sample.jump&&cam.bits===old.bits){
        const shift=Math.max(0,cam.bits-Math.floor(cam.z)-52);
        const scale=2**(shift+cam.z-cam.bits)*h/cam.span;
        moveX=Number((cam.x-old.x)>>BigInt(shift))*scale;
        moveY=-Number((cam.y-old.y)>>BigInt(shift))*scale;
      }else moveX=moveY=0;
      score();drawActive('replay',false);
    }
  }
  function playReplay(save){
    if(state!=='over'||!history.length||watching)return;
    armAudio();
    if(save&&!share.begin()){audioSession(false);return}
    $('feedback').textContent='';
    videoTick=-1;recording=save;watching=true;body.dataset.watching='true';
    playTime=playIndex=reverse=0;display.reset();load(history[0]);score();
    last=performance.now();$('badge').querySelector('span').textContent=save?'Making video':'Replay';
    if(!save)player.open(history.at(-1).time+rewindEnd);
    changeState('replay');
  }
  function finish(cancel=false){
    load(history.at(-1));score();reverse=rewindEnd;
    if(recording)share.finish(cancel);
    player.close();
    watching=recording=false;body.dataset.watching='false';
    $('flash').classList.remove('impact');
    changeState('over');
  }
  function drawSet(c,test=false,quality=1){
    const factor=dpr*quality;
    return mandel.draw(c,Math.max(1,Math.round(w*factor)),Math.max(1,Math.round(h*factor)),test);
  }
  function aimBackdrop(e){
    if(state!=='home'||lowMotion.matches||modalOpen()||!e.isPrimary)return;
    if(e.pointerType!=='mouse'&&e.target.closest('button,a'))return;
    backdrop.aimX=cap(2*e.clientX/w-1,-1,1);
    backdrop.aimY=cap(2*e.clientY/h-1,-1,1);
  }
  function releaseBackdrop(){backdrop.aimX=backdrop.aimY=0}
  window.addEventListener('pointermove',aimBackdrop,{passive:true});
  window.addEventListener('pointerdown',aimBackdrop,{passive:true});
  // Touch sends pointerleave immediately after a tap. Keep its chosen
  // position, but glide back to center when the mouse leaves the window.
  document.documentElement.addEventListener('pointerleave',e=>{
    if(e.pointerType==='mouse')releaseBackdrop();
  });
  window.addEventListener('blur',releaseBackdrop);
  $('board').addEventListener('close',()=>{if(state==='home'){last=performance.now();schedule()}});
  function releaseView(){
    backdrop.view?.dispose();
    backdrop.view=null;
  }
  function preview(dt){
    const bg=backdrop,still=lowMotion.matches;
    if(!still)bg.time+=dt*(mandel.software?.23:1);
    const follow=still?1:-Math.expm1(-10*dt);
    bg.x+=((still?0:bg.aimX)-bg.x)*follow;
    bg.y+=((still?0:bg.aimY)-bg.y)*follow;
    const z=25.7+4.6*Math.sin(bg.time*.062-.38);
    bg.view??=splashView(mandel,$('set'),w,h,z);
    bg.view.draw(bg.x,bg.y,z);
  }
  function drawActive(s,check){
    const ship=position();
    const restricted=markNeedle(ship);
    const test=check&&locked&&!restricted&&elapsed>=probeTime;
    if(test)probeTime=elapsed+.095;
    const varied=drawSet(cam,test,s==='paused'?1:density);
    const time=player.active?playTime:recording?history[playIndex].time:elapsed;
    if(sound&&(check||watching))music?.update(cam,w,h,inside,fast,time,ax,ay);
    if(check&&restricted){unranked=true;flat=0;score()}
    if(!drop&&player.active&&!player.ship){display.clear();return}
    // Only the hull at the current zoom matters during the shield. Crossing
    // a boundary earlier in the frame should leave no lingering warning.
    const warning=!drop&&!locked&&!restricted&&!!display.contact(cam,ship,ship,inside);
    zone(warning,restricted);
    if(body.hasAttribute('data-aiming')){
      $('depthHud').classList.toggle('dim',ship.y<145&&ship.x<200);
      $('zone').classList.toggle('dim',ship.y>h-134&&Math.abs(ship.x-w*.5)<145);
      $('toolbar').classList.toggle('dim',ship.y<122&&ship.x>w-235);
    }
    if(!drop){
      display.draw(ship,time,fast,lowMotion.matches||s==='paused'||player.paused,moveX,moveY,warning);
      if(!locked)display.shield(cam,Math.max(0,approachSeconds-time),approachSeconds,lowMotion.matches,ship);
    }
    if(check&&locked&&!restricted&&varied!=null){
      if(varied)flat=0;
      else if(!flat)flat=elapsed;
      else if(elapsed-flat>.31)crash('Solid view');
    }
  }
  function drawRewind(){
    const t=cap((reverse-impactHold)/pullbackSeconds,0,1);
    if(!drop)display.clear();
    const view=Mandelbrot.pullback(history.at(-1).c,initialCamera(),t*(1.3-.3*t));
    drawSet(view,false,t===1?1:density);
    if(!drop&&reverse<.44&&!lowMotion.matches&&(!player.active||player.ship)){
      if(reverse<impactHold)display.draw(position(),elapsed,fast,true);
      display.impact(position(),reverse);
    }
  }
  function poster(){
    const lastFrame=history.at(-1),end=lastFrame.time;
    function frameAt(time){
      let i=history.length-1;
      while(i>0&&history[i].time>time)i--;
      return history[i];
    }
    const candidates=[.21,.4,.59,.74,.87].map(t=>frameAt(t*end));
    const shot=candidates[Mandelbrot.highlight(candidates.map(f=>f.c))];
    const info={side:drop?'Drop':lastFrame.inside?'Inside':'Outside',score:scoreText(lastFrame.points),
      sub:end.toFixed(1)+' s',rank:()=>boards.rank,url:gameLink()};
    display.reset();load(shot);drawActive('play',false);
    share.makeCard($('set'),info);load(lastFrame);
  }
  function schedule(){
    if(started&&!inVR&&!raf&&!document.hidden)raf=requestAnimationFrame(frame);
  }
  function frame(now){
    raf=0;
    if(document.hidden)return;
    const dt=cap((now-last)/1000,0,watching?.5:.10);last=now;clock+=dt;
    if(noticeEnd>0&&clock>noticeEnd){noticeEnd=0;$('notice').classList.remove('show')}
    if(!drop&&(state==='home'||(state==='play'&&!locked)))display.prepare();
    if(state==='home'){
      if(dirty||(!lowMotion.matches&&!modalOpen()))preview(dt);
    }else if(state==='explore'){
      const moving=explorer.step(dt);
      const c=explorer.camera;
      // Supersample the last frame, then let the GPU idle until new input.
      const stillDpr=Math.min(Math.max(2,dpr),Math.sqrt(8500000/(w*h)));
      drawSet(c,false,moving||explorer.dragging?1:stillDpr/dpr);
      if(exploreAudio){
        clearTimeout(quietTimer);
        music.update(c,w,h,false,false,clock);
        if(!moving)quietTimer=setTimeout(quietExplorer,800);
      }
      if(moving)schedule();
    }else if(state==='play'){
      steer(dt);
      if(state==='play')drawActive('play',true);
      if(++fpsFrames>=14){
        const fps=fpsFrames/Math.max(.001,clock-fpsClock);
        if(fps<40)density=Math.max(.53,density*.83);
        else if(fps>56)density=Math.min(1,density+.043);
        fpsFrames=0;fpsClock=clock;
      }
    }else if(state==='paused'&&dirty){
      drawActive('paused',false);
    }else if(player.active){
      if(!player.paused||dirty)watch(dt);
    }else if(state==='replay'){
      playTime+=dt;
      // The export stream runs at 30 fps even on 120 Hz screens.
      const tick=Math.floor(playTime*30);
      if(tick===videoTick){schedule();return}
      videoTick=tick;
      while(playIndex<history.length-1&&history[playIndex+1].time<=playTime)playIndex++;
      load(history[playIndex]);score();
      drawActive('play',false);
      $('badge').querySelector('span').textContent='Making video  '+Math.floor(100*playTime/(history.at(-1).time+videoEnd))+'%';
      share.compose($('set'),{score:scoreText(points),sub:drop?'Drop':locked?(inside?'Inside':'Outside'):'Shield'});
      if(playIndex===history.length-1)crash();
    }else if(state==='rewind'){
      reverse+=dt;
      const tick=Math.floor((elapsed+reverse)*30);
      if(recording&&tick===videoTick){schedule();return}
      videoTick=tick;drawRewind();
      if(recording){
        $('badge').querySelector('span').textContent='Making video  '+Math.min(100,Math.floor(100*(elapsed+reverse)/(elapsed+videoEnd)))+'%';
        share.compose($('set'),{score:scoreText(history.at(-1).points),sub:cause},reverse>=zoomOutEnd);
      }
      if(reverse>=(recording?videoEnd:rewindEnd)){
        if(!watching)poster();
        drawRewind();finish();
      }
    }else if(state==='over'&&dirty)drawRewind();
    dirty=false;
    if(player.active&&player.paused)return;
    if(['play','replay','rewind'].includes(state)||(state==='home'&&!lowMotion.matches&&!modalOpen()))schedule();
  }
  function fullIcon(){
    const isFull=!!(document.fullscreenElement||document.webkitFullscreenElement);
    $('full').querySelector('use').setAttribute('href',isFull?'#shrink':'#expand');
    $('full').setAttribute('aria-label',isFull?'Exit full screen':'Enter full screen');
  }
  async function fullscreen(){
    const el=document.documentElement;
    try{
      if(document.fullscreenElement||document.webkitFullscreenElement)await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
      else await (el.requestFullscreen||el.webkitRequestFullscreen).call(el);
    }catch{$('full').hidden=true}
  }
  $('full').hidden=!(document.fullscreenEnabled||document.webkitFullscreenEnabled);
  $('full').onclick=fullscreen;
  document.addEventListener('fullscreenchange',fullIcon);document.addEventListener('webkitfullscreenchange',fullIcon);
  $('audio').onclick=toggleSound;$('pauseBtn').onclick=pause;
  $('homeBtn').onclick=home;$('next').onclick=action;$('start').onclick=()=>start();
  $('replay').onclick=()=>playReplay(false);
  $('shareDive').onclick=()=>playReplay(true);
  $('skip').onclick=()=>finish(true);
  for(const btn of document.querySelectorAll('button'))btn.addEventListener('click',e=>{if(e.detail)btn.blur()});
  const steering=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight'];
  window.addEventListener('keydown',e=>{
    if(inVR||modalOpen()||e.metaKey||e.altKey||e.ctrlKey)return;
    const k=e.code;
    if(state==='explore'){
      if(k==='Escape'&&!explorer.zen){if(!e.repeat)leaveExplorer()}
      else if(k==='KeyM'&&!e.repeat)toggleSound();
      else if(k==='KeyF'&&!e.repeat&&!$('full').hidden)fullscreen();
      else explorer.key(e);
      return;
    }
    if(watching){
      if(k==='Escape')finish(true);
      else if(player.active)player.key(e);
      return;
    }
    if(steering.includes(k)){
      if(state==='play'){held.add(k);e.preventDefault()}
      return;
    }
    if(e.repeat)return;
    if(k==='KeyM')toggleSound();
    if(k==='KeyF'&&!$('full').hidden)fullscreen();
    if(k==='KeyR'&&(state==='over'||state==='paused'))start();
    if(k==='Escape'||k==='KeyP'){
      if(state==='play')pause();else if(state==='paused')resume();
    }
    if(k==='Space'||k==='Enter'){
      if(e.target instanceof HTMLButtonElement||e.target instanceof HTMLAnchorElement)return;
      e.preventDefault();action();
    }
  });
  window.addEventListener('keyup',e=>held.delete(e.code));
  surface.addEventListener('pointerdown',e=>{
    if(state!=='play'||e.button!==0)return;
    if(!document.pointerLockElement)surface.setPointerCapture?.(e.pointerId);
    if(e.pointerType==='mouse'){mouseHeld=true;return}
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(hand===null){hand=e.pointerId;tiltX=tiltY=0}
  });
  surface.addEventListener('pointermove',e=>{
    const p=touches.get(e.pointerId);
    if(!p||state!=='play')return;
    if(hand===e.pointerId){
      // Drag the fractal in Drop and steer the vehicle in Dive.
      const direction=drop?-1:1;
      inputX+=direction*(e.clientX-p.x);
      inputY+=direction*(e.clientY-p.y);
    }
    p.x=e.clientX;p.y=e.clientY;
  });
  function release(e){
    if(e.pointerType==='mouse')mouseHeld=false;
    touches.delete(e.pointerId);
    if(hand===e.pointerId)hand=touches.keys().next().value??null;
  }
  for(const evt of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(evt,release);
  surface.addEventListener('contextmenu',e=>e.preventDefault());
  window.addEventListener('blur',pause);
  window.addEventListener('focus',()=>{if(explorer?.automatic&&!document.hidden)wakeExplorer()});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){if(recording)finish(true);else if(player.active)player.pause();else pause()}
    else{
      if(sound&&audioActive)resumeAudio();
      if(explorer?.automatic)wakeExplorer();
      last=performance.now();dirty=true;schedule();
    }
  });
  window.addEventListener('resize',measure);
  lowMotion.addEventListener('change',()=>{releaseBackdrop();dirty=true;schedule()});
  mandel=Mandelbrot.create($('set'),vehicles[ride].colors);
  vehiclePicker(display,ride,id=>{
    ride=id;save('fractalDiver.vehicle',id);
    updateRideLinks();
    mandel.setPalette(vehicles[id].colors);
    releaseView();dirty=true;
  },()=>{last=performance.now();schedule()});
  $('set').addEventListener('webglcontextlost',e=>{e.preventDefault();pause()});
  $('set').addEventListener('webglcontextrestored',()=>{mandel=Mandelbrot.create($('set'),vehicles[ride].colors);releaseView();dirty=true;schedule()});
  measure();
  updateRideLinks();
  body.dataset.state='home';
  syncLocation();
  started=true;last=performance.now();frame(last);
  if(!mandel.software&&typeof installVR==='function')installVR({
    ready:()=>!inVR&&!starting&&!modalOpen()&&(state==='home'||state==='explore'),
    enter(){
      inVR=true;
      cancelAnimationFrame(raf);raf=0;
      releaseView();quietExplorer();armAudio();
      return {ride,drop,sound,music,explore:state==='explore'?{...explorer.camera}:null,
        setSound(enabled){
          sound=enabled;
          if(sound)armAudio();else audioSession(false);
          save(keyAudio,+sound);soundIcon();
          return {sound,music};
        }};
    },
    leave(){
      music?.play(false);audioSession(false);
      inVR=false;last=performance.now();dirty=true;
      if(explorer?.automatic&&!document.hidden)wakeExplorer();
      schedule();
    }
  });
})();
