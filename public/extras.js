'use strict';
// A dive owns the mouse only while flying. Leave phone gestures and keys
// independent so short mouse filtering never delays a boost or a tap.
function flightMouse(canvas,pause){
  const native=window.webkit?.messageHandlers?.flightMouse;
  const locked=()=>document.pointerLockElement===canvas;
  let serial=0,playing=false,captured=false,aim=null,x=0,y=0,vx=0,vy=0,idle=0;
  let lagX=0,lagY=0,following=false;
  function capture(on){
    if(on!==captured){x=y=vx=vy=idle=0;following=false}
    captured=on;
    document.body.toggleAttribute('data-relative',on);
    document.body.toggleAttribute('data-aiming',false);
    aim=null;
  }
  function add(dx,dy){
    if(!playing||!Number.isFinite(dx)||!Number.isFinite(dy)||!(dx||dy))return;
    x+=dx*.72;y+=dy*.72;idle=0;
  }
  if(native){
    window.diveMouse=(id,dx,dy)=>{
      if(!playing||id!==serial)return;
      if(dx===null)capture(false);
      else add(dx,dy);
    };
  }
  document.addEventListener('pointerlockchange',()=>{
    if(locked()){
      if(playing)capture(true);
      else document.exitPointerLock();
    }else if(captured&&!native){
      capture(false);
      if(playing)pause();
    }
  });
  function begin(){
    playing=true;++serial;
    if(native){
      capture(true);
      try{native.postMessage(serial)}catch{capture(false)}
    }else if(canvas.requestPointerLock&&matchMedia('(pointer: fine)').matches&&
      !navigator.maxTouchPoints&&navigator.userActivation?.isActive){
      // Stay in direct pointing mode until the browser confirms capture.
      // This covers missing APIs, denied requests and browsers returning void.
      try{canvas.requestPointerLock()?.catch(()=>{})}catch{}
    }
  }
  function end(){
    if(!playing)return;
    playing=false;x=y=vx=vy=idle=0;
    if(native&&captured)native.postMessage(0);
    capture(false);
    if(locked())document.exitPointerLock();
  }
  window.addEventListener('mousemove',e=>{
    if(!playing||!locked())return;
    // The browser can deliver the first relative delta before dispatching
    // pointerlockchange. Enter capture now so that event cannot clear it.
    if(!captured)capture(true);
    add(e.movementX,e.movementY);
  });
  function point(e){
    if(!playing||e.pointerType!=='mouse'||captured||locked())return;
    aim={x:e.clientX,y:e.clientY};
    document.body.toggleAttribute('data-aiming',true);
  }
  canvas.addEventListener('pointermove',point);
  canvas.addEventListener('pointerleave',()=>document.body.toggleAttribute('data-aiming',false));
  canvas.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse'&&e.button===2&&playing)pause();
    if(e.button===0)point(e);
  });
  function step(dt,ship,w,h,pad){
    const pointing=!captured&&!locked();
    if(pointing){
      // Absolute targets survive missed events and re-entry. Keep the
      // residual relative to the ship, never the last OS cursor position.
      if(aim){
        x=Math.max(pad,Math.min(w-pad,aim.x))-ship.x;
        y=Math.max(pad,Math.min(h-pad,aim.y))-ship.y;
        aim=null;idle=0;
      }else if(!x&&!y)return {dx:0,dy:0};
    }
    // Exact critically damped step. Carry velocity across frames so a batch
    // of mouse reports doesn't turn into one large hop and several tiny ones.
    idle+=dt;
    if(idle>=.16||Math.abs(x)+Math.abs(y)<.005){
      const dx=x,dy=y;
      x=y=vx=vy=0;
      return {dx,dy,pointing};
    }
    const rate=pointing?80:62,decay=Math.exp(-rate*dt);
    // Brake independently on each axis when the target reverses or moves
    // closer. The remaining motion can never carry the ship past the target.
    const ax=x*rate,ay=y*rate;
    vx=x*vx<=0?0:Math.abs(vx)>Math.abs(ax)?ax:vx;
    vy=y*vy<=0?0:Math.abs(vy)>Math.abs(ay)?ay:vy;
    const tx=(ax-vx)*dt,ty=(ay-vy)*dt;
    const dx=x-(x+tx)*decay,dy=y-(y+ty)*decay;
    vx=(vx+rate*tx)*decay;vy=(vy+rate*ty)*decay;
    x-=dx;y-=dy;
    return {dx,dy,pointing};
  }
  function follow(dt,ox,oy,dx,dy,size){
    if(!following){lagX=ox;lagY=oy;following=true}
    if(!dt)return {x:ox,y:oy};
    // Two damped stages integrated over one frame of uniform travel.
    // Let the ship lead on turns, limiting the lead smoothly to 14% of
    // the short side even on a flick. Only the view has this extra lag.
    const t=12*dt,decay=Math.exp(-t),avg=-Math.expm1(-t)/t;
    const speed=Math.hypot(dx,dy)/(dt*size*1.2);
    const amount=.7*(speed?Math.tanh(speed)/speed:1);
    const k=amount*(2*avg-decay);
    const nx=(ox+t*lagX)*decay+k*dx,ny=(oy+t*lagY)*decay+k*dy;
    lagX=lagX*decay+avg*amount*dx;lagY=lagY*decay+avg*amount*dy;
    if(!dx&&!dy&&Math.abs(nx)+Math.abs(ny)+Math.abs(lagX)+Math.abs(lagY)<.005){
      lagX=lagY=0;
      return {x:0,y:0};
    }
    return {x:nx,y:ny};
  }
  return {begin,end,step,follow,get relative(){return captured||locked()}};
}

function motionInput(tell){
  const bridge=window.webkit?.messageHandlers?.motion;
  const $=id=>document.getElementById(id);
  const capable=!!bridge||matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0;
  let enabled=capable,active=false,base=null,current=null,target=null,timer=0,serial=0,source=null,orientationUntil=0;
  let failure='',orientationChanged=false,orientationLast=null;
  function show(){
    $('tilt').hidden=!capable;
    $('tilt').setAttribute('aria-pressed',String(enabled));
    $('tilt').querySelector('span').textContent=enabled?(failure?'Tilt on (retry)':'Tilt steering on'):'Tilt steering off';
    document.body.dataset.tiltOption=String(capable);
    $('touchCopy').textContent=enabled?'Tilt or drag':'Drag to steer';
  }
  function zero(){
    if(!current)return;
    base=current;target={x:0,y:0};
    tell('Tilt centered');
  }
  function sample(gx,gy,gz,angle){
    if(!active||![gx,gy,gz].every(Number.isFinite)||Math.hypot(gx,gy,gz)<.1)return;
    const t=(angle??window.orientation??screen.orientation?.angle??0)*Math.PI/180;
    const x=gx*Math.cos(t)-gy*Math.sin(t),y=gx*Math.sin(t)+gy*Math.cos(t);
    current={x:Math.asin(Math.max(-1,Math.min(1,x))),y:Math.atan2(-y,-gz)};
    if(!base){
      clearTimeout(timer);base=current;
      $('zero').hidden=false;tell('Tilt to steer. Tap the target to recenter.',2);
    }
    function control(a){
      const angle=Math.atan2(Math.sin(a),Math.cos(a));
      const v=Math.max(0,(Math.abs(angle)-.022)/.33);
      // Keep small corrections precise, then accelerate through and
      // beyond the old 20-degree limit, without a speed plateau.
      return Math.sign(angle)*v**1.23*(1+.85*v*v/(.8+v*v));
    }
    target={x:control(current.x-base.x),y:control(current.y-base.y)};
  }
  function sensor(e){
    if(!active||source==='motion'||!Number.isFinite(e.beta)||!Number.isFinite(e.gamma))return;
    if(orientationLast&&(Math.abs(e.beta-orientationLast.beta)>.1||Math.abs(e.gamma-orientationLast.gamma)>.1))orientationChanged=true;
    orientationLast={beta:e.beta,gamma:e.gamma};
    source='orientation';
    const b=e.beta*Math.PI/180,g=e.gamma*Math.PI/180;
    sample(Math.sin(g)*Math.cos(b),-Math.sin(b),-Math.cos(g)*Math.cos(b));
  }
  // Some browsers expose gravity readings but never deliver usable Euler angles.
  // Keep one source for the entire run so calibration cannot jump between sensors.
  function motion(e){
    if(!active||orientationChanged||performance.now()<orientationUntil)return;
    const a=e.accelerationIncludingGravity;
    if(!a||![a.x,a.y,a.z].every(Number.isFinite))return;
    const n=Math.hypot(a.x,a.y,a.z);
    if(n<1)return;
    if(source==='orientation'){
      // An exposed orientation API can emit a constant placeholder. Do not
      // switch a working sensor, but recalibrate if the fallback has to take over.
      if(!current||performance.now()<orientationUntil+1000)return;
      const t=(window.orientation??screen.orientation?.angle??0)*Math.PI/180;
      const gx=-a.x/n,gy=-a.y/n,gz=-a.z/n;
      const x=gx*Math.cos(t)-gy*Math.sin(t),y=gx*Math.sin(t)+gy*Math.cos(t);
      const dx=Math.asin(Math.max(-1,Math.min(1,x)))-current.x;
      const dy=Math.atan2(-y,-gz)-current.y;
      if(Math.hypot(dx,Math.atan2(Math.sin(dy),Math.cos(dy)))<.1)return;
      base=null;
    }
    source='motion';
    // Web acceleration contains proper acceleration (screen-up z is positive).
    // The gravity bridge and orientation path use the opposite convention.
    sample(-a.x/n,-a.y/n,-a.z/n);
  }
  function stop(){
    serial++;clearTimeout(timer);
    window.removeEventListener('deviceorientation',sensor);
    window.removeEventListener('devicemotion',motion);
    if(bridge&&active)bridge.postMessage('stop');
    current=base=target=source=orientationLast=null;orientationChanged=false;active=false;$('zero').hidden=true;
  }
  function unavailable(reason='no-data'){
    if(!active)return;
    stop();failure=reason;show();
    tell(reason==='denied'?'Motion access denied. Drag to steer.':'No motion data. Drag to steer.',4);
  }
  async function start(){
    if(!enabled)return;
    active=true;failure='';
    const task=++serial;
    try{
      if(bridge)bridge.postMessage('start');
      else{
        const orientation=window.DeviceOrientationEvent,movement=window.DeviceMotionEvent;
        if(!orientation&&!movement){unavailable('unsupported');return}
        // On iOS the permission call must be made during the Start tap.
        // WebKit shares motion/orientation permission. Request it once using
        // the available API, then listen to both available event types.
        const permissionAPI=[movement,orientation].find(api=>typeof api?.requestPermission==='function');
        if(permissionAPI){
          const permission=await permissionAPI.requestPermission();
          if(serial!==task)return;
          if(permission!=='granted'){unavailable('denied');return}
        }
        orientationUntil=orientation?performance.now()+250:0;
        if(orientation)window.addEventListener('deviceorientation',sensor);
        if(movement)window.addEventListener('devicemotion',motion);
      }
      if(!base&&active)timer=setTimeout(()=>{if(!base)unavailable()},3500);
    }catch{if(serial===task)unavailable('denied')}
  }
  if(bridge){window.gameGravity=sample;window.noMotion=unavailable}
  $('tilt').onclick=()=>{enabled=!enabled;failure='';show()};
  $('zero').onclick=zero;
  $('exit').hidden=!window.webkit?.messageHandlers?.leaveGame;
  $('exit').onclick=()=>window.webkit.messageHandlers.leaveGame.postMessage('close');
  show();
  return {start,stop,value:()=>target,available:capable};
}

function sharing(feedback,audioTrack){
  const $=id=>document.getElementById(id);
  const native=window.webkit?.messageHandlers?.shareFile;
  const stage=document.createElement('canvas'),ctx=stage.getContext('2d',{alpha:false});
  let recorder,stream,chunks=[],video=null,card=null,generation=0,details;
  let preparing=false,sendWhenReady=false;
  function clean(){
    generation++;preparing=sendWhenReady=false;
    if(recorder?.state==='recording')recorder.stop();
    if(stream)stream.getTracks().forEach(t=>t.stop());
    video=card=recorder=stream=null;chunks=[];$('shareDive').disabled=false;
  }
  function layout(info){
    details=info;
    const factor=Math.min(1.8,1440/Math.max(innerWidth,innerHeight));
    stage.width=Math.floor(innerWidth*factor/2)*2;stage.height=Math.floor(innerHeight*factor/2)*2;
  }
  function compose(scene,stats,poster=false){
    const W=stage.width,H=stage.height,l=Math.min(W,H);
    ctx.fillStyle='#031329';ctx.fillRect(0,0,W,H);
    ctx.drawImage(scene,0,0,W,H);
    if(details.side!=='Drop')ctx.drawImage($('flight'),0,0,W,H);
    const shade=ctx.createLinearGradient(0,0,0,H);
    shade.addColorStop(0,'#000a21d9');shade.addColorStop(.25,'#00112900');
    shade.addColorStop(.58,'#00112900');shade.addColorStop(1,'#020a19f9');
    ctx.fillStyle=shade;ctx.fillRect(0,0,W,H);
    ctx.textAlign='left';ctx.textBaseline='middle';
    ctx.shadowColor='#000817';ctx.shadowBlur=6;
    function type(s,x,y,size,color,weight=700,italic=false){
      ctx.font=(italic?'italic ':'')+weight+' '+size+'px -apple-system,Arial,sans-serif';
      ctx.fillStyle=color;ctx.fillText(s,x,y,W-l*.13);
    }
    type('FRACTAL DIVER',l*.055,l*.078,l*.045,'#eeffff',900,true);
    if(poster){
      type([details.side,details.rank()].filter(Boolean).join('  ·  '),l*.055,l*.14,l*.036,'#73ffdf');
      type(details.score,l*.055,H-l*.21,l*.142,'#91ffe4',900,true);
      type(details.sub+'  ·  '+details.url.replace('https://',''),l*.055,H-l*.082,l*.039,'#fff',630);
    }else{
      type(stats.score,l*.055,H-l*.115,l*.075,'#85ffde',900);
      ctx.textAlign='right';type(stats.sub,W-l*.055,H-l*.103,l*.037,'#fff',650);
    }
    ctx.shadowBlur=0;
  }
  function makeCard(canvas,info){
    layout(info);compose(canvas,null,true);
    const epoch=generation;
    preparing=true;
    stage.toBlob(b=>{
      if(epoch!==generation)return;
      preparing=false;
      if(b)card=new File([b],'Fractal-Diver-Score.png',{type:'image/png'});
      if(sendWhenReady&&document.body.dataset.state==='over')score();
      sendWhenReady=false;
    },'image/png');
  }
  function score(){
    if(preparing){
      sendWhenReady=true;
      feedback('Preparing score…');
    }else if(card)send(card);
    else feedback('Could not create a file for this dive.');
  }
  function begin(){
    if(video){send(video);return false}
    if(!window.MediaRecorder||!stage.captureStream){score();return false}
    const epoch=generation;
    try{
      stream=stage.captureStream(30);chunks=[];
      const audio=audioTrack();
      if(audio)stream.addTrack(audio.clone());
      const mimeType=['video/mp4;codecs=avc1.42E01F','video/mp4','video/webm;codecs=vp8','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
      recorder=new MediaRecorder(stream,{...(mimeType?{mimeType}:{}),videoBitsPerSecond:5200000});
      const rec=recorder;
      rec.ondataavailable=e=>{if(e.data.size&&epoch===generation)chunks.push(e.data)};
      let failed=false;
      rec.onerror=()=>{failed=true};
      rec.onstop=()=>{
        if(epoch!==generation)return;
        stream.getTracks().forEach(t=>t.stop());
        const mp4=(chunks[0]?.type||rec.mimeType).includes('mp4');
        if(!failed&&chunks.length)video=new File(chunks,'Fractal-Diver-Replay.'+(mp4?'mp4':'webm'),{type:mp4?'video/mp4':'video/webm'});
        chunks=[];recorder=stream=null;$('shareDive').disabled=false;
        if(document.body.dataset.state!=='over'||document.hidden)return;
        if(video)send(video);
        else score();
      };
      rec.start(1000);return true;
    }catch{
      stream?.getTracks().forEach(t=>t.stop());recorder=stream=null;
      score();return false;
    }
  }
  function finish(cancelled){
    if(!recorder)return;
    if(cancelled){recorder.onstop=null;stream.getTracks().forEach(t=>t.stop());chunks=[]}
    if(recorder.state!=='inactive')recorder.stop();
    if(cancelled){recorder=stream=null;feedback('Recording canceled.')}
    else{$('shareDive').disabled=true;feedback('Finishing video…')}
  }
  async function send(file){
    const epoch=generation;
    const drop=details.side==='Drop';
    const title=['Fractal Diver',drop?'Drop':'',details.score,details.rank()].filter(Boolean).join(' · ');
    const note=file===card?'Video unavailable. Sharing your score image.':'';
    const update=text=>{if(epoch===generation)feedback(text)};
    try{
      if(native){
        feedback('Preparing file…');
        const reader=new FileReader();
        reader.onload=()=>{
          if(epoch!==generation||document.body.dataset.state!=='over')return;
          native.postMessage({name:file.name,data:reader.result.split(',')[1],url:details.url});update(note);
        };
        reader.onerror=()=>update('Unable to read the file.');
        reader.readAsDataURL(file);return;
      }
      if(navigator.share&&navigator.canShare?.({files:[file]})){
        try{await navigator.share({files:[file],title,text:title,url:details.url});update(note);return}
        catch(error){
          if(error.name==='AbortError'){update('');return}
          // Some browsers expire the original tap while the video renders.
          if(error.name==='NotAllowedError'&&navigator.userActivation?.isActive===false){
            update('Ready. Tap Share '+(drop?'drop':'dive')+' to open sharing.');return;
          }
          if(epoch!==generation)return;
        }
      }
      const url=URL.createObjectURL(file),a=document.createElement('a');
      a.download=file.name;a.href=url;document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      update(file===card?'Video unavailable. Score image downloaded.':'Score and replay saved in one video.');
    }catch(e){update(e.name==='AbortError'?'':'Sharing is unavailable here. Try another browser.')}
  }
  return {clean,compose,makeCard,begin,finish};
}
