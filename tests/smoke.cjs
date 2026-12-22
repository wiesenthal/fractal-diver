const assert=require('node:assert/strict');
const playwright=require('playwright');
const [engine='chrome',renderer='gpu',url='http://127.0.0.1:8000/']=process.argv.slice(2);
const cpu=renderer==='cpu';
const launch=()=>engine==='webkit'?playwright.webkit.launch():
  playwright.chromium.launch({executablePath:process.env.CHROMIUM_PATH,channel:'chromium',args:['--enable-webgl','--ignore-gpu-blocklist']});

(async()=>{
 const browser=await launch();
 try{
  const width=cpu?860:1280,height=cpu?550:800;
  const p=await browser.newPage({viewport:{width,height},acceptDownloads:true});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',msg=>{
    if(msg.type()==='error'||(!cpu&&/CPU fallback|canvas renderer/.test(msg.text())))errors.push(msg.text());
  });
  p.setDefaultTimeout(20000);
  await p.addInitScript(forceCPU=>{
    // Exercise the download path without ever presenting an OS share target.
    Object.defineProperty(navigator,'canShare',{value:()=>false});
    // Force the PNG encoder to finish after the first click.
    const encode=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(callback,...args){
      return encode.call(this,blob=>setTimeout(()=>callback(blob),900),...args);
    };
    if(forceCPU){
      Object.defineProperty(window,'MediaRecorder',{value:undefined});
      const original=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(k,...args){return k==='webgl2'?null:original.call(this,k,...args)};
    }
  },cpu);
  // This suite covers gameplay in isolation, including offline native builds.
  await p.route('**/api/scores?*',route=>route.fulfill({json:{ticket:'test',scores:[11],global:[2111,11]},headers:{'Access-Control-Allow-Origin':'*'}}));
  await p.goto(url);
  const text=id=>p.locator('#'+id).textContent();
  const zoom=score=>{assert.match(score,/^[\d.,]+×$/);return Number(score.slice(0,-1).replaceAll(',',''))};
  const status=name=>p.getAttribute('body','data-'+name);
  const wait=state=>p.waitForFunction(s=>document.body.dataset.state===s,state);
  const btn=id=>p.click('#'+id);
  const key=k=>p.keyboard.press(k);
  const download=async(id,pattern)=>{
    const [file]=await Promise.all([p.waitForEvent('download'),btn(id)]);
    assert.match(file.suggestedFilename(),pattern);
    assert.ok(require('node:fs').statSync(await file.path()).size>5000);
  };
  assert.equal(await p.title(),'Fractal Diver');
  assert.deepEqual(await p.locator('#modes button').allTextContents(),['Dive','Drop']);
  assert.equal(await p.getAttribute('#diveMode','aria-pressed'),'true');
  await p.evaluate(()=>{
    localStorage.setItem('fractalDiving.hard.best.v2','87');
    localStorage.setItem('fractalDiving.zoom.best.v2','7351');
  });
  await p.reload();
  assert.equal(await text('best'),'1.828×');
  await wait('home');await key('Space');await wait('play');
  assert.equal(await p.locator('#extra,#speedHud').count(),0);
  await p.waitForFunction(()=>parseFloat(document.getElementById('depth').textContent)>=1.11);
  assert.match(await text('zone'),/Shield/);
  await p.waitForFunction(()=>parseFloat(document.getElementById('depth').textContent)>=2);
  assert.ok(zoom(await text('depth'))>=2);
  await key('Escape');await wait('paused');
  const at=await text('depth');await p.waitForTimeout(200);assert.equal(await text('depth'),at);
  await key('Space');await wait('play');
  // A stationary ship locks inside and eventually loses sight of the edge.
  await wait('rewind');
  const crash=await text('depth');
  assert.ok(zoom(crash)>2**4.2&&zoom(crash)<2**13.5,crash);
  const begin=Date.now();await wait('over');
  const duration=Date.now()-begin;
  assert.ok(duration>800&&duration<3600,duration);
  assert.equal(await text('status'),'Solid view');
  assert.equal(await text('finalDepth'),crash);assert.equal(await text('best'),crash);
  console.log(engine,renderer,'solid view',crash,'pullback and hold',duration,'ms');
  assert.equal(await p.locator('#actions button[id^=share]').count(),1);
  assert.match(await text('ranking'),/Global #2/);
  if(cpu)await download('shareDive',/^Fractal-Diver-Score\.png$/);
  await btn('replay');await wait('replay');await p.waitForTimeout(420);
  assert.ok(zoom(await text('depth'))<zoom(crash));
  await btn('skip');await wait('over');assert.equal(await text('best'),crash);
  if(!cpu){
    const video=p.waitForEvent('download',{timeout:35000});
    await btn('shareDive');await wait('replay');await wait('rewind');await wait('over');
    const file=await video;
    assert.match(file.suggestedFilename(),/^Fractal-Diver-Replay\.(mp4|webm)$/);
    assert.ok(require('node:fs').statSync(await file.path()).size>5000);
    if(process.env.SAVE_DIVE)await file.saveAs(process.env.SAVE_DIVE+'/'+engine+'-'+file.suggestedFilename());
    await download('shareDive',/^Fractal-Diver-Replay\.(mp4|webm)$/);
    assert.equal(await status('state'),'over');
  }
  await btn('homeBtn');assert.equal(await text('best'),crash);
  await p.mouse.move(width*.5,height*.5);await key('Space');await wait('play');
  const cx=width*.5,cy=height*.5;
  // Travel outside, then back across the border before the shield expires.
  await p.mouse.move(cx,cy-height*.2);
  await p.waitForFunction(()=>document.getElementById('zone').textContent==='Shield · Outside',null,{timeout:1600});
  await p.mouse.move(cx,cy);
  await p.waitForFunction(()=>document.getElementById('zone').textContent==='Shield · Inside',null,{timeout:1600});
  assert.equal(await status('state'),'play');
  await p.waitForFunction(()=>document.body.dataset.side==='inside');
  await p.mouse.move(cx,cy+height*.25);
  await wait('rewind');await wait('over');
  assert.equal(await text('status'),'Left the set');
  const hit=await text('finalDepth');
  assert.ok(zoom(hit)<2**1.8,hit);
  await btn('replay');await wait('rewind');await wait('over');
  assert.equal(await text('status'),'Left the set');assert.equal(await text('finalDepth'),hit);
  assert.equal(await text('best'),crash);
  await p.mouse.move(cx,cy);await key('Space');await wait('play');
  await p.mouse.move(cx,cy-height*.24);
  await p.waitForFunction(()=>document.body.dataset.side==='outside');
  await p.mouse.move(cx,cy+height*.24);
  await wait('over');assert.equal(await text('status'),'Fractal contact');
  await btn('next');await wait('play');await p.keyboard.down('Shift');
  await p.waitForFunction(()=>document.body.dataset.boost==='true');
  const beforeBoost=zoom(await text('depth'));
  await p.waitForTimeout(240);
  assert.ok(zoom(await text('depth'))>beforeBoost*1.4);
  await p.keyboard.up('Shift');await key('Space');await wait('paused');
  await btn('homeBtn');await btn('audio');await p.reload();
  assert.equal(await text('best'),crash);assert.equal(await p.getAttribute('#audio','aria-pressed'),'false');
  assert.equal(await p.evaluate(()=>localStorage.getItem('fractalDiving.zoom.best.v2')),'7351');
  assert.deepEqual(errors,[]);console.log('PASS',engine,renderer);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
