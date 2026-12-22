const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const url=process.argv[2]||'http://127.0.0.1:8000/';
const production=['fractaldiver.com','www.fractaldiver.com','fractal-diver.vercel.app'].includes(new URL(url).hostname);
const destination=production?'https://explore.fractaldiver.com/?icon=bug':url+'?icon=bug#explore';

async function check(browser,mobile){
  const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:960,height:600},hasTouch:mobile,isMobile:mobile});
  const errors=[],requests=[];
  p.setDefaultTimeout(8000);
  p.on('pageerror',error=>errors.push(error.message));
  await p.route('**/api/scores?*',r=>{requests.push(r.request().url());return r.fulfill({json:{ticket:'test'}})});
  await p.addInitScript(()=>{
    localStorage.setItem('fractalDiving.audio','0');
    localStorage.setItem('fractalDiving.hard.best.v2','4761');
  });
  try{
    // A cross-origin navigation can expose the unstyled controls while
    // the next document is loading. Wait for the actual game state.
    const menu=()=>p.waitForSelector('[data-state=home] #start');
    const explorer=()=>p.waitForSelector('[data-state=explore] #newView');
    await p.goto(url);await menu();
    assert.equal(await p.textContent('#best'),'2.148 × 10¹⁴');
    assert.equal(await p.getAttribute('#battleLink','href'),'https://battle.fractaldiver.com/');
    assert.equal(await p.getAttribute('#githubLink','href'),'https://github.com/wiesenthal/fractal-diver');
    assert.equal(await p.locator('#exploreLink').evaluate(a=>a.href),destination);
    // At 60 Hz the two easing curves can leave a tiny positive residue.
    const fitted=await p.evaluate(()=>{
      const view=fractalExplorer(document.getElementById('flight'),innerWidth,innerHeight,()=>{});
      for(const code of ['Equal','Minus']){
        view.key(new KeyboardEvent('keydown',{code}));
        for(let i=0;i<60;i++)view.step(1/60);
      }
      view.close();
      return [view.camera.z,document.getElementById('zoomOut').disabled];
    });
    assert.deepEqual(fitted,[0,true]);
    const click=selector=>mobile?p.tap(selector):p.click(selector);
    await click('#exploreLink');
    await explorer();
    assert.equal(p.url(),destination);
    assert.equal(await p.textContent('#zoomLevel'),'1×');
    assert.equal(await p.locator('#depthHud').isVisible(),false);
    await p.evaluate(()=>{
      const zoom=Mandelbrot.advance,pan=Mandelbrot.pan;
      window.moves=[];
      Mandelbrot.advance=(camera,dz,x,y)=>{zoom(camera,dz,x,y);window.moves.push([camera.z,x,y])};
      Mandelbrot.pan=(camera,x,y)=>{pan(camera,x,y);window.panOffset=[x,y]};
    });
    if(mobile){
      // Deliver the same interleaved two-contact pointer stream as a phone.
      const gesture=await p.evaluate(()=>{
        const c=document.getElementById('flight');
        const emit=(type,id,x)=>c.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',clientX:x,clientY:300}));
        c.setPointerCapture=()=>{};
        emit('pointerdown',7,60);emit('pointerdown',8,140);
        emit('pointermove',8,220);
        emit('pointerup',7,60);emit('pointerup',8,220);
        return moves.at(-1);
      });
      assert.equal(gesture[0],1);
      assert.ok(Math.abs(gesture[1]-(140/390-.5))<1e-6);
      await p.waitForFunction(()=>moves.at(-1)[0]>1.05);
      await p.touchscreen.tap(120,260);
    }else{
      await p.mouse.move(240,200);
      await p.mouse.wheel(0,-120);
      await p.waitForFunction(()=>moves.length>=3);
      const [z,x,y]=await p.evaluate(()=>moves.at(-1));
      assert.ok(z>0&&Math.abs(x+.25)<1e-6&&Math.abs(y+1/6)<1e-6);
      await p.mouse.move(720,400);
      await p.waitForFunction(()=>moves.at(-1)[1]>.24);
      await p.mouse.click(720,400);
      await p.mouse.down();await p.mouse.move(660,380);await p.mouse.up();
      const offset=await p.evaluate(()=>window.panOffset);
      assert.ok(offset[0]>0&&offset[1]>0);
    }
    await p.waitForTimeout(100);
    const at=await p.textContent('#zoomLevel');
    await p.waitForTimeout(240);assert.equal(await p.textContent('#zoomLevel'),at);
    await click('#resetView');
    await p.waitForFunction(()=>document.getElementById('zoomLevel').textContent==='1×');
    await click('#zoomIn');
    await p.waitForFunction(()=>document.getElementById('zoomLevel').textContent==='2×');
    await click('#zoomOut');
    await p.waitForFunction(()=>document.getElementById('zoomOut').disabled);
    const places=new Set();
    for(let i=0;i<5;i++){
      const old=await p.textContent('#zoomLevel');
      await click('#newView');
      await p.waitForFunction(v=>document.getElementById('zoomLevel').textContent!==v,old);
      places.add(await p.textContent('#zoomLevel'));
    }
    assert.equal(places.size,5);
    await p.keyboard.press('r');
    await p.waitForFunction(()=>document.getElementById('zoomLevel').textContent==='1×');
    await p.goBack();await menu();
    await p.goForward();await explorer();
    await click('#exploreBack');await menu();
    await p.goto(url+'#explore');await p.waitForURL(destination);await p.reload();
    await explorer();await p.keyboard.press('Escape');await menu();
    assert.equal(await p.textContent('#best'),'2.148 × 10¹⁴');
    assert.equal(await p.getAttribute('body','data-mode'),'dive');
    await click('#chooseRide');await click('[data-id="dragon"]');
    await click('#exploreLink');await explorer();
    assert.equal(await p.getAttribute('body','data-vehicle'),'dragon');
    assert.equal(new URL(p.url()).searchParams.get('icon'),'dragon');
    assert.equal(await p.isVisible('#needle'),false);
    await click('#exploreBack');await menu();
    assert.equal(await p.textContent('#best'),'2.148 × 10¹⁴');
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
    console.log('PASS',mobile?'WebKit touch':'Chromium mouse','pan, anchored zoom, momentum, stop, reset, five views, history, palette and no score requests');
  }finally{await p.close()}
}
(async()=>{
  const chrome=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,channel:'chromium',args:['--enable-webgl','--ignore-gpu-blocklist']});
  try{await check(chrome,false)}finally{await chrome.close()}
  const safari=await webkit.launch();
  try{await check(safari,true)}finally{await safari.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
