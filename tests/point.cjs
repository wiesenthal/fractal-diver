const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const url=process.argv[2]||'http://127.0.0.1:8000/';
async function check(browser,mode){
  const p=await browser.newPage({viewport:{width:1280,height:800}});
  p.setDefaultTimeout(8000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/api/scores?*',r=>r.fulfill({json:{ticket:'test'},headers:{'Access-Control-Allow-Origin':'*'}}));
  await p.addInitScript(mode=>{
    window.attempts=0;
    Element.prototype.requestPointerLock=mode==='missing'?undefined:()=>{
      attempts++;
      if(mode==='denied')return Promise.reject(new Error('Denied'));
      if(mode==='throws')throw new Error('Unavailable');
      document.dispatchEvent(new Event('pointerlockerror'));
    };
    const rotate=CanvasRenderingContext2D.prototype.rotate;
    CanvasRenderingContext2D.prototype.rotate=function(angle){
      if(this.canvas.id==='flight'){
        const m=this.getTransform();
        window.ship=[Math.round(m.e/m.a),Math.round(m.f/m.d)];
      }
      return rotate.call(this,angle);
    };
  },mode);
  await p.goto(url);
  await p.click('#audio');
  await p.evaluate(()=>{
    const advance=Mandelbrot.advance;
    Mandelbrot.advance=(c,dz,ax,ay)=>{
      window.pivot=[Math.round((.5+ax)*innerWidth),Math.round((.5+ay)*innerHeight)];
      advance(c,dz,ax,ay);
    };
  });
  await p.click('#start');
  const here=(x,y)=>p.waitForFunction(([x,y])=>window.ship?.[0]===x&&ship[1]===y&&
    window.pivot?.[0]===x&&pivot[1]===y,[x,y]);
  await here(640,400);
  if(mode!=='missing')assert.equal(await p.evaluate(()=>attempts),1);
  await p.mouse.move(535,312);await here(535,312);
  assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('#flight')).cursor),'none');
  await p.mouse.move(1,790);
  await p.waitForFunction(()=>ship[0]>=17&&ship[0]<26&&ship[1]>770&&ship[1]<=783);
  await p.mouse.move(-12,421);
  await p.waitForFunction(()=>!document.body.hasAttribute('data-aiming'));
  await p.mouse.move(755,457);await here(755,457);
  await p.mouse.down();await p.mouse.move(776,512);await here(776,512);await p.mouse.up();
  await p.keyboard.press('Escape');
  await p.waitForFunction(()=>document.body.dataset.state==='paused'&&!document.body.hasAttribute('data-aiming'));
  await p.keyboard.press('Space');
  await p.mouse.move(693,439);await here(693,439);
  assert.deepEqual(errors,[]);
  await p.close();
  console.log('PASS',mode,'ship, zoom anchor, edge clamp, re-entry, drag and resume');
}
(async()=>{
  const chrome=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,channel:'chromium',args:['--enable-webgl','--ignore-gpu-blocklist']});
  try{for(const mode of ['denied','throws','error'])await check(chrome,mode)}
  finally{await chrome.close()}
  const safari=await webkit.launch();
  try{await check(safari,'missing')}finally{await safari.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
