// Simulate WebXR poses, session events and a stereo swapchain. Use the real
// WebGL2 field, projection, HUD, hand rays and 2D game in Chromium.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const url=process.argv[2]||'http://127.0.0.1:8000/';
const out=process.env.VR_CAPTURE;
function simulate(){
  const xr=Object.assign(new EventTarget(),{support:false,requests:[],probes:0});
  Object.defineProperty(navigator,'xr',{value:xr,configurable:true});
  xr.isSessionSupported=async mode=>{
    xr.probes++;
    if(xr.support==='reject')throw new DOMException('Blocked','SecurityError');
    return mode==='immersive-vr'&&xr.support;
  };
  const identity={x:0,y:0,z:0,w:1};
  const point=(x=0,y=0,z=0)=>({x,y,z,w:1});
  const hand={handedness:'right',targetRayMode:'tracked-pointer',targetRaySpace:{},hand:{}};
  const controller={handedness:'left',targetRayMode:'tracked-pointer',targetRaySpace:{},gamepad:{axes:[0,0,0,0]}};
  WebGL2RenderingContext.prototype.makeXRCompatible=async()=>{};
  window.XRWebGLLayer=class {
    constructor(session,gl){
      this.gl=gl;
      const w=this.framebufferWidth=2048,h=this.framebufferHeight=1024;
      this.framebuffer=gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.framebuffer);
      gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
      gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,w,h);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,gl.getParameter(gl.TEXTURE_BINDING_2D),0);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    getViewport(v){return {x:v.eye==='left'?0:1024,y:0,width:1024,height:1024}}
  };
  xr.requestSession=async(mode,options)=>{
    xr.requests.push({mode,options,gesture:navigator.userActivation.isActive});
    if(xr.deny)throw new DOMException('Permission denied','NotAllowedError');
    const session=xr.session=Object.assign(new EventTarget(),{
      inputSources:[hand,controller],visibilityState:'visible',frameRate:72,
      requestReferenceSpace:async name=>{
        if(name!=='local')throw Error(name);
        return session.space=new EventTarget();
      },
      updateRenderState:({baseLayer})=>session.layer=baseLayer,
      requestAnimationFrame(fn){this.next=fn;return 1},
      async end(){this.ended=true;this.next=null;this.dispatchEvent(new Event('end'))}
    });
    let time=1000,head=identity;
    const transform=(position,orientation)=>({position,orientation});
    const frame={
      getViewerPose(){
        return {transform:transform(point(),head),views:['left','right'].map((eye,i)=>({
          eye,transform:transform(point(i ? .032 : -.032),head),
          projectionMatrix:[1.3,0,0,0,0,1.3,0,0,0,0,-1,-1,0,0,-.02,0]
        }))};
      },
      getPose(space){
        const src=session.inputSources.find(s=>s.targetRaySpace===space);
        if(!src||!src.direction)return null;
        return {transform:transform(point(),src.direction)};
      }
    };
    xr.aim=(x,y,i=0)=>{
      const a=(x-480)/440,b=(360-y)/440,w=Math.hypot(a,b,1.8)+1.8,k=Math.hypot(a,b,w);
      session.inputSources[i].direction={x:b/k,y:-a/k,z:0,w:w/k};
    };
    xr.yaw=angle=>{head={x:0,y:Math.sin(-angle/2),z:0,w:Math.cos(angle/2)}};
    xr.select=(x,y,i=0)=>{
      xr.aim(x,y,i);
      for(const e of ['selectstart','select','selectend']){
        session.dispatchEvent(Object.assign(new Event(e),{frame,inputSource:session.inputSources[i]}));
      }
    };
    xr.tick=(frames=1,delta=14)=>{
      const gl=session.layer.gl;
      for(let i=0;i<frames;i++){
        const fn=session.next;session.next=null;
        if(!fn)throw Error('Missing XR callback: '+document.getElementById('vrError').textContent);
        fn(time+=delta,frame);
        const error=gl.getError();
        if(error)throw Error('WebGL error '+error+' '+document.getElementById('vrError').textContent);
      }
    };
    xr.capture=(right=false)=>{
      const {gl,framebuffer}=session.layer;
      gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
      const pixels=new Uint8ClampedArray(1024*1024*4);
      gl.readPixels(right?1024:0,0,1024,1024,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;
      const ctx=canvas.getContext('2d');
      ctx.putImageData(new ImageData(pixels,1024),0,0);
      ctx.translate(0,1024);ctx.scale(1,-1);ctx.drawImage(canvas,0,0);
      return canvas.toDataURL('image/png').split(',')[1];
    };
    xr.aim(452,575);
    return session;
  };
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,channel:'chromium',
    args:['--enable-webgl','--ignore-gpu-blocklist','--disk-cache-size=1']});
  try{
    const p=await browser.newPage({viewport:{width:1280,height:800}});
    p.setDefaultTimeout(10000);
    const errors=[];
    p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
    p.on('console',m=>{if(['warning','error'].includes(m.type())&&!/Permission denied|GPU stall|ReadPixels/.test(m.text()))console.log(m.text().slice(0,450))});
    await p.route('**/api/scores*',r=>r.fulfill({json:[]}));
    await p.addInitScript(simulate);
    await p.goto(url);
    const entry=p.locator('#enterVR'),back=p.locator('#vrReturn');
    const explore=await p.evaluate(()=>document.body.dataset.state==='explore');
    const support=v=>p.evaluate(v=>{
      navigator.xr.support=v;navigator.xr.dispatchEvent(new Event('devicechange'));
    },v);
    await p.waitForFunction(()=>navigator.xr.probes);
    assert.equal(await entry.isVisible(),false);
    await support('reject');
    assert.equal(await entry.isVisible(),false);
    await support(true);
    await entry.waitFor();
    for(const [width,height] of [[390,844],[740,360],[1280,800]]){
      await p.setViewportSize({width,height});
      const box=await entry.boundingBox();
      assert.ok(Math.abs(box.x+box.width/2-width/2)<1&&Math.abs(box.y+box.height/2-height/2)<1);
      assert.ok(box.width>250&&box.height>=72);
    }
    if(out){
      await p.waitForTimeout(500);
      await p.screenshot({path:out+'/'+(explore?'explore-':'')+'entry.png'});
    }
    await support(false);assert.equal(await entry.isVisible(),false);
    await support(true);
    await entry.click();
    const waitSession=()=>p.waitForFunction(()=>!!navigator.xr.session?.next);
    await waitSession();
    await p.evaluate(()=>{navigator.xr.tick();navigator.xr.session.end()});
    assert.ok(await entry.isEnabled());
    await p.evaluate(()=>navigator.xr.deny=true);
    await entry.click();
    await p.locator('#vrError').waitFor();
    assert.match(await p.locator('#vrError').textContent(),/permission/);
    await p.click('#vrFlat');
    assert.equal(await entry.isVisible(),false);
    assert.ok(await back.isVisible());
    assert.ok(await p.locator(explore?'#newView':'#start').isVisible());
    await p.evaluate(()=>{
      const xr=navigator.xr;
      xr.deny=false;
      const panel=window.vrPanel,renderer=window.vrRenderer;
      window.vrPanel=accent=>{
        const h=panel(accent),paint=h.paint;
        h.paint=(s,pts)=>{xr.info={...s};return paint(s,pts)};
        return h;
      };
      window.vrRenderer=(...args)=>{
        const r=renderer(...args),draw=r.draw,field=r.field;
        r.field=(camera,...rest)=>{xr.zoom=camera.z;return field(camera,...rest)};
        r.draw=(p,s)=>{xr.ship=s.ship;xr.is360=s.sphere;return draw(p,s)};
        return r;
      };
    });
    await back.click();
    await waitSession();
    const run=cb=>p.evaluate('('+cb.toString()+')(navigator.xr)');
    const capture=async(name,right=false)=>{
      const b=Buffer.from(await p.evaluate(r=>navigator.xr.capture(r),right),'base64');
      if(out)fs.writeFileSync(out+'/'+name+'.png',b);
      return b;
    };
    const requests=await run(x=>x.requests);
    assert.equal(requests.length,3);
    assert.ok(requests.every(r=>r.mode==='immersive-vr'&&r.gesture&&r.options.optionalFeatures.includes('hand-tracking')));
    await run(x=>x.tick(2));
    const left=await capture('menu'),right=await capture('menu-right',true);
    assert.ok(left.length>25000&&!left.equals(right));
    assert.equal(await run(x=>x.info.screen),'menu');
    console.log('PASS headset detection, centered entry, permission fallback, 2D option, activation and stereo WebGL menu');
    await run(x=>{x.select(208,190);x.tick();x.select(418,444);x.tick();x.select(480,553);x.aim(560,335);x.tick(6)});
    const dive=await run(x=>[x.info.mode,x.info.screen,x.info.speed,x.ship?.x,x.ship?.y,x.zoom]);
    assert.deepEqual(dive.slice(0,3),['dive','live',40]);
    assert.ok(dive[3]>0&&dive[4]<0&&dive[5]>0);
    await capture('dive');
    await run(x=>{x.aim(370,405);x.tick(6)});
    assert.ok(await run(x=>x.ship.x<0&&x.ship.y>0));
    await run(x=>{x.select(370,405);x.tick()});
    assert.equal(await run(x=>x.info.screen),'pause');
    await run(x=>{x.select(752,348);x.tick();x.select(480,553);x.yaw(.22);x.tick(3)});
    assert.ok(await run(x=>x.info.head&&x.ship.x>.05&&x.ship.x<.06));
    await run(x=>{x.yaw(0);x.tick();x.session.visibilityState='visible-blurred';
      x.session.dispatchEvent(new Event('visibilitychange'));x.tick()});
    assert.equal(await run(x=>x.info.screen),'pause');
    await run(x=>{x.session.visibilityState='visible';x.select(480,190,1);x.tick();x.select(480,553,1);x.tick(3)});
    assert.ok(await run(x=>x.info.mode==='drop'&&x.info.screen==='live'&&!x.ship));
    console.log('PASS hand steering, head steering, speed, pause, interrupted session and controller-driven Drop');
    await run(x=>{x.select(480,360);x.tick();x.select(752,190);x.tick();x.select(480,553);x.tick(5)});
    assert.ok(await run(x=>x.is360&&x.info.mode==='explore'&&x.info.screen==='live'));
    const front=await capture('explore');
    await run(x=>{x.yaw(Math.PI);x.tick()});
    const rear=await capture('explore-behind');
    assert.ok(rear.length>25000&&!front.equals(rear));
    await run(x=>{x.yaw(0);x.tick();x.select(480,360);x.tick();x.select(208,348);x.tick();
      x.select(752,348);x.tick();x.select(480,553);x.tick(4)});
    assert.ok(await run(x=>x.info.guide===1&&!x.info.depth));
    await run(x=>{x.session.space.dispatchEvent(new Event('reset'));x.tick()});
    assert.equal(await run(x=>x.info.screen),'pause');
    // Force long frame intervals, which spreads one field over four frames.
    // Start inside, then fly across the boundary after the shield expires.
    await run(x=>{
      x.select(208,190);x.tick();x.select(480,348);x.tick();
      x.select(480,553);x.aim(480,360);x.tick(90,50);
    });
    assert.ok(await run(x=>x.info.locked&&x.info.inside&&x.info.screen==='live'));
    await run(x=>{x.aim(855,270);x.tick(4,50)});
    assert.equal(await run(x=>x.info.screen),'rewind');
    await run(x=>x.tick(84,50));
    assert.ok(await run(x=>x.info.screen==='over'&&x.info.reason==='Left the set'));
    await run(x=>{x.select(480,553);x.tick(2)});
    assert.ok(await run(x=>x.info.screen==='live'&&!x.info.locked&&x.zoom<.01));
    await run(x=>{
      x.session.inputSources[0].direction=null;x.tick(10,50);
    });
    assert.equal(await run(x=>x.info.screen),'pause');
    console.log('PASS shield, collision, pullback, restart and pause on tracking loss');
    await run(x=>x.select(777,553));
    assert.ok(await run(x=>x.session.ended));
    await back.click();await waitSession();
    await run(x=>{x.tick();x.session.end()});
    assert.ok(await back.isEnabled());
    assert.equal(await p.evaluate(()=>document.body.dataset.state),explore?'explore':'home');
    assert.deepEqual(errors,[]);
    console.log('PASS 360° views, zoom and depth settings, reference reset, exit, re-entry and 2D restoration on '+url);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
