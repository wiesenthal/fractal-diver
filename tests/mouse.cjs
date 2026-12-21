const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {chromium,webkit}=require('playwright');

function motionTest(){
  let session;
  const window={addEventListener(){},webkit:{messageHandlers:{flightMouse:{postMessage:id=>session=id}}}};
  const document={addEventListener(){},body:{toggleAttribute(){}}};
  const source=fs.readFileSync(require.resolve('../public/extras.js'),'utf8');
  const mouse=vm.runInNewContext(source+'\nflightMouse(window,()=>{})',{window,document});
  const apply=(x,y=0)=>window.diveMouse(session,x,y);
  let reference;
  for(const fps of [30,60,90,120,144]){
    mouse.begin();
    const dt=1/fps;
    let point={x:0,y:0};
    for(let i=0;i<fps/2;i++)point=mouse.follow(dt,point.x,point.y,360*dt,-120*dt,800);
    assert.ok(point.x>30&&point.x<45&&Math.abs(point.x+point.y*3)<1e-8);
    reference??=point.x;
    assert.ok(Math.abs(point.x-reference)<1e-8);
    for(let i=0;i<fps*1.5;i++){
      const next=mouse.follow(dt,point.x,point.y,0,0,800);
      assert.ok(next.x>=0&&next.x<=point.x);
      point=next;
    }
    assert.equal(point.x,0);
    for(let i=0;i<fps;i++){
      point=mouse.follow(dt,point.x,point.y,3000,2000,800);
      assert.ok(Math.hypot(point.x,point.y)<=112.001);
    }
    mouse.end();
    mouse.begin();
    let x=0,y=0;
    for(let i=0;i<1000;i++)apply(5.25,-2.125);
    for(let i=0;i<Math.ceil(fps*.16);i++){
      const d=mouse.step(1/fps);x+=d.dx;y+=d.dy;
      assert.ok(d.dx>0&&d.dy<0);
    }
    assert.ok(Math.abs(x-3780)<1e-7&&Math.abs(y+1530)<1e-7);
    assert.equal(mouse.step(1/fps).dx,0);
    apply(8);mouse.step(1/fps);
    const old=session;
    mouse.end();mouse.begin();
    window.diveMouse(old,300,-100);
    assert.equal(mouse.step(1/fps).dx,0);
    assert.equal(mouse.step(1/fps).dy,0);
    mouse.end();
  }
  mouse.begin();
  const raw=[],filtered=[];
  for(let frame=0;frame<240;frame++){
    const dx=frame%2?0:10;
    apply(dx);
    const moved=mouse.step(1/120).dx;
    if(frame>=60){raw.push(dx*.72);filtered.push(moved)}
  }
  const rms=a=>Math.sqrt(a.reduce((s,v)=>s+(v-3.6)**2,0)/a.length);
  console.log('60 Hz reports at 120 Hz, RMS distance error per frame',rms(raw).toFixed(3),'→',rms(filtered).toFixed(3),'px');
  assert.ok(rms(filtered)<rms(raw)*.04);
  apply(-30);assert.ok(mouse.step(1/120).dx<0);
  mouse.end();
  // Slow corrections and an abrupt change of target at uneven frame times.
  mouse.begin();
  let target=0,position=0;
  for(let i=0;i<122;i++){
    const report=i<40?.125:i<80?-.14:0;
    target+=report*.72;apply(report);
    const before=target-position;
    position+=mouse.step([.009,.016,.012,.023][i%4]).dx;
    assert.ok(Math.abs(target-position)<=Math.abs(before)+1e-9);
    assert.ok(before*(target-position)>=-1e-9);
  }
  assert.ok(Math.abs(position-target)<1e-9);
  mouse.end();
  console.log('PASS full travel, immediate reversal, stop and input isolation at 30–144 Hz');
}
function firstMoveTest(){
  const listeners={},listen=(name,f)=>{listeners[name]=f};
  const canvas={addEventListener:listen};
  const document={addEventListener:listen,body:{toggleAttribute(){}}};
  const source=fs.readFileSync(require.resolve('../public/extras.js'),'utf8');
  const mouse=vm.runInNewContext(source+'\nflightMouse(canvas,()=>{})',{
    canvas,document,window:{addEventListener:listen}
  });
  mouse.begin();
  document.pointerLockElement=canvas;
  listeners.mousemove({movementX:0,movementY:-160});
  listeners.pointerlockchange();
  assert.ok(Math.abs(mouse.step(.17,{},1280,800,18).dy+115.2)<1e-8);
}

async function browserTest(name){
  const browser=name==='webkit'?await webkit.launch():await chromium.launch({executablePath:process.env.CHROMIUM_PATH,channel:'chromium',args:['--enable-webgl','--ignore-gpu-blocklist']});
  try{
    const p=await browser.newPage({viewport:{width:1280,height:800}});
    p.setDefaultTimeout(10000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/scores?*',route=>route.fulfill({json:{ticket:'test'}}));
    if(name==='webkit')await p.addInitScript(()=>{Element.prototype.requestPointerLock=()=>Promise.reject(new Error('Denied'))});
    await p.goto(process.argv[2]||'http://127.0.0.1:8000/');
    await p.click('#audio');
    await p.evaluate(()=>{
      const pan=Mandelbrot.pan,advance=Mandelbrot.advance;
      window.travel=[];window.leads=[];
      Mandelbrot.pan=(c,x,y)=>{
        if(document.body.dataset.state==='play')travel.push([x*innerWidth,y*innerHeight]);
        pan(c,x,y);
      };
      Mandelbrot.advance=(c,z,x,y)=>{
        leads.push([x*innerWidth,y*innerHeight,travel.reduce((s,d)=>s+d[0],0)+x*innerWidth]);
        advance(c,z,x,y);
      };
    });
    await p.mouse.move(640,400);await p.keyboard.press('Space');
    await p.waitForFunction(()=>document.body.dataset.state==='play');
    if(name==='chrome'){
      await p.waitForFunction(()=>document.pointerLockElement===document.querySelector('#flight'));
      await p.mouse.down();
      await p.evaluate(()=>{
        for(let i=0;i<300;i++)window.dispatchEvent(new MouseEvent('mousemove',{movementX:12,movementY:-1}));
      });
      await p.waitForFunction(()=>travel.reduce((s,d)=>s+d[0],0)>2591.99);
      await p.mouse.up();
      const path=await p.evaluate(()=>travel);
      assert.ok(path.length>=2);
      assert.ok(Math.abs(path.reduce((s,d)=>s+d[1],0)+216)<.01);
      const lead=await p.evaluate(()=>leads);
      const peak=Math.max(...lead.map(d=>d[0]));
      assert.ok(peak>12&&peak<=112);
      assert.ok(Math.abs(lead.at(-1)[0])<.01);
      // Even while the camera glides, pilot travel never reverses or
      // overshoots, and the targeting point stays still after steering.
      for(let i=1;i<lead.length;i++)assert.ok(lead[i][2]>=lead[i-1][2]-1e-7&&lead[i][2]<=2592.000001);
      assert.ok(lead.some(([x,y,total])=>x>8&&Math.abs(total-2592)<.00001));
      console.log('Peak lead on flick',peak.toFixed(2),'px, stopped pilot travel',lead.at(-1)[2].toFixed(3),'px');
      await p.evaluate(()=>document.exitPointerLock());
    }else{
      await p.mouse.move(640,260);
      await p.waitForFunction(()=>document.getElementById('zone').textContent.includes('Outside'));
      await p.mouse.click(640,260,{button:'right'});
    }
    await p.waitForFunction(()=>document.body.dataset.state==='paused'&&!document.body.hasAttribute('data-relative'));
    assert.deepEqual(errors,[]);
    console.log('PASS',name,name==='chrome'?'browser lock, long drag, external unlock':'denied lock fallback, right-click pause');
  }finally{await browser.close()}
}
(async()=>{motionTest();firstMoveTest();await browserTest('chrome');await browserTest('webkit')})().catch(e=>{console.error(e);process.exitCode=1});
