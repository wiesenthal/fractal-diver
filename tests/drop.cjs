const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const url=process.argv[2]||'http://127.0.0.1:8000/';

async function checkSwipes(p){
  // Track a visible landmark during the slow opening, allowing for a frame of zoom.
  const shifts=await p.evaluate(async()=>{
    const $=id=>document.getElementById(id),flight=$('flight');
    const touch=(type,x,y)=>flight.dispatchEvent(new PointerEvent(type,{
      pointerId:7,pointerType:'touch',clientX:x,clientY:y
    }));
    flight.setPointerCapture=()=>{};
    const result={};
    for(const mode of ['drop','dive']){
      $(mode+'Mode').click();$('start').click();
      await new Promise(r=>setTimeout(r,10));
      step();
      const before=$('needle').getBoundingClientRect();
      touch('pointerdown',150,350);
      touch('pointermove',165,340);
      touch('pointermove',190,320);
      touch('pointerup',190,320);
      step();
      const after=$('needle').getBoundingClientRect();
      result[mode]=[Math.round(after.left-before.left),Math.round(after.top-before.top)];
      $('pauseBtn').click();$('homeBtn').click();step();
    }
    delete flight.setPointerCapture;
    return result;
  });
  assert.deepEqual(shifts,{drop:[40,-30],dive:[-40,30]});
}

async function checkNeedle(p,platform,cpu,requests){
  const $=id=>p.locator('#'+id);
  for(const mode of ['dive','drop']){
    const start=await p.evaluate(async mode=>{
      const $=id=>document.getElementById(id);
      $(mode+'Mode').click();$('start').click();
      await new Promise(r=>setTimeout(r,10));step();
      const advance=Mandelbrot.advance;let camera;
      Mandelbrot.advance=(c,...args)=>{camera=c;return advance(c,...args)};
      step();
      camera.x=-7n*(1n<<BigInt(camera.bits-2));camera.y=0n;camera.z=10;
      Mandelbrot.advance=advance;
      step();
      const box=$('needle').getBoundingClientRect();
      const marked=box.left<innerWidth/2&&box.right>innerWidth/2&&box.top<innerHeight/2&&box.bottom>innerHeight/2;
      return {marked,warning:$('zone').textContent,best:$('best').textContent};
    },mode);
    assert.equal(start.marked,true);
    assert.equal(start.warning,"Too easy. Score doesn't count towards the leaderboard but you can still go there.");
    assert.equal(await $('measure').textContent(),'Unranked zoom');
    const appearance=await $('needle').evaluate(el=>{
      const css=getComputedStyle(el);
      return {fill:css.backgroundColor,filter:css.backdropFilter||css.webkitBackdropFilter||'none',shadow:css.boxShadow};
    });
    assert.equal(appearance.fill,'rgba(0, 0, 0, 0)');
    assert.equal(appearance.filter,'none');
    assert.notEqual(appearance.shadow,'none');
    if(!cpu&&mode==='dive')await p.screenshot({path:'/tmp/fractal-needle-'+platform+'.png'});
    const result=await p.evaluate(async()=>{
      const $=id=>document.getElementById(id),state=()=>document.body.dataset.state;
      const advance=Mandelbrot.advance;let camera;
      Mandelbrot.advance=(c,...args)=>{camera=c;return advance(c,...args)};
      step();
      // The center of the period-three bulb is in the gray zone. At
      // this zoom the band fills the viewport, but solid-view detection
      // must remain active and the underlying colors must remain visible.
      camera.x=-7n*(1n<<BigInt(camera.bits-2));camera.y=0n;camera.z=10;
      Mandelbrot.advance=advance;
      step(2);
      const box=$('needle').getBoundingClientRect();
      const fills=box.left<=0&&box.right>=innerWidth&&box.top<=0&&box.bottom>=innerHeight;
      const before=state(),inside=$('zone').textContent;
      for(let i=0;i<120&&state()==='play';i++){step(3);await new Promise(r=>setTimeout(r,8))}
      for(let i=0;i<30&&state()==='rewind';i++)step(3);
      return {before,inside,fills,end:state(),reason:$('status').textContent,label:$('measure').textContent};
    });
    assert.equal(result.before,'play');
    assert.match(result.inside,/Too easy/);
    assert.equal(result.fills,true);
    assert.equal(result.end,'over');
    assert.equal(result.reason,'Solid view');
    assert.equal(result.label,'Unranked zoom');
    assert.equal(await $('best').textContent(),start.best);
    assert.match(await $('ranking').textContent(),/Not eligible/);
    assert.equal(await $('rankRun').textContent(),'Leaderboard');
    const posts=requests.filter(x=>x[2]==='POST').length;
    await $('rankRun').click();await $('pilot').fill('Unranked '+mode);await $('submitScore').click();
    assert.equal(await $('submitScore').textContent(),'Saved');
    assert.equal(requests.filter(x=>x[2]==='POST').length,posts);
    await $('closeBoard').click();await $('homeBtn').click();
  }
  // Verify ordinary hull contact within the unranked zone after shielding.
  const contact=await p.evaluate(async()=>{
    const $=id=>document.getElementById(id),state=()=>document.body.dataset.state;
    $('diveMode').click();$('start').click();
    await new Promise(r=>setTimeout(r,10));
    const advance=Mandelbrot.advance;let camera;
    Mandelbrot.advance=(c,...args)=>{camera=c;return advance(c,...args)};
    step();
    camera.x=-7n*(1n<<BigInt(camera.bits-2));camera.y=0n;camera.z=8;
    step(42);
    const before=state();
    camera.x=-201n*(1n<<BigInt(camera.bits))/100n;
    Mandelbrot.advance=advance;
    step();
    for(let i=0;i<30&&state()==='rewind';i++)step(3);
    return {before,end:state(),reason:$('status').textContent};
  });
  assert.equal(contact.before,'play');
  assert.equal(contact.end,'over');
  assert.equal(contact.reason,'Left the set');
  await $('homeBtn').click();

}

async function check(browser,mobile,cpu=false){
  const platform=mobile?'mobile':'desktop';
  const p=await browser.newPage({viewport:mobile?{width:390,height:740}:{width:840,height:530},
    isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce',
    userAgent:mobile?'Mozilla/5.0 (iPhone) Mobile':'Mozilla/5.0 (Macintosh)'});
  const errors=[],requests=[];
  p.setDefaultTimeout(8000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/api/scores?*',route=>{
    const r=route.request(),q=new URL(r.url()).searchParams;
    requests.push([q.get('mode'),q.get('board')||q.get('start'),r.method()]);
    const post=r.method()==='POST';
    return route.fulfill({json:{ticket:'test',scores:[],global:[],rows:[],posted:post,rank:1,globalRank:1,message:'Posted'}});
  });
  await p.addInitScript(software=>{
    localStorage.setItem('fractalDiving.audio','0');
    localStorage.setItem('fractalDiving.hard.best.v2','200');
    Object.defineProperty(window,'MediaRecorder',{value:undefined});
    Object.defineProperty(navigator,'canShare',{value:()=>true});
    Object.defineProperty(navigator,'share',{value:async data=>{window.shared=data.url}});
    if(software){
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(t,...args){return t==='webgl2'?null:get.call(this,t,...args)};
    }
    let now=1000,tick;
    Object.defineProperty(performance,'now',{value:()=>now});
    window.requestAnimationFrame=fn=>{tick=fn;return 1};
    window.step=(count=1)=>{for(let i=0;i<count;i++){const f=tick;tick=null;now+=50;f?.(now)}};
  },cpu);
  try{
    await p.goto(url+'?icon=boat&ref=test');
    assert.equal(await p.textContent('#best'),'4×');
    const click=id=>mobile?p.tap('#'+id):p.click('#'+id);
    if(mobile)await click('tilt');
    await click('dropMode');
    assert.equal(await p.textContent('#best'),'1×');
    assert.equal(await p.getAttribute('#dropMode','aria-pressed'),'true');
    assert.ok(p.url().endsWith('#drop'));
    const result=await p.evaluate(async()=>{
      const $=id=>document.getElementById(id);
      const state=()=>document.body.dataset.state;
      const flight=$('flight');
      const clear=()=>!flight.getContext('2d').getImageData(0,0,flight.width,flight.height).data.some(Boolean);
      const advance=Mandelbrot.advance;
      let last;
      Mandelbrot.advance=(cam,dz,x,y)=>{
        last={cam,depth:cam.z,rate:dz/.05};
        advance(cam,dz,x,y);
      };
      const wait=()=>new Promise(r=>setTimeout(r,8));
      $('start').click();await wait();
      step(42);
      const inside=()=>Mandelbrot.distanceAt(last.cam,innerWidth,innerHeight)(innerWidth/2,innerHeight/2)===0;
      const cross=code=>{
        dispatchEvent(new KeyboardEvent('keydown',{code}));step(2);
        dispatchEvent(new KeyboardEvent('keyup',{code}));return inside();
      };
      const positions=[inside(),cross('ArrowRight'),cross('ArrowLeft')];
      const playingClear=clear();
      const zone=$('zone').textContent;
      const survived=state();
      step(25);
      const {rate,depth}=last;
      for(let i=0;i<100&&state()==='play';i++){step(3);await wait()}
      const rewindClear=clear();
      for(let i=0;i<20&&state()==='rewind';i++)step(3);
      const reason=$('status').textContent,score=$('finalDepth').textContent;
      const end=state();
      $('replay').click();step(5);
      const replay=state();
      const replayClear=clear()&&!$('showRocket').getClientRects().length;
      $('skip').click();
      return {positions,survived,zone,rate,depth,end,reason,score,replay,playingClear,rewindClear,replayClear};
    });
    assert.deepEqual(result.positions,[true,false,true]);
    assert.equal(result.survived,'play');
    assert.equal(result.zone,'Drop');
    const rate=mobile?.5+.2*(1-Math.exp(-result.depth/45)):1;
    const dive=(2.5+1.7*(1-Math.exp(-result.depth*.021)))*rate;
    assert.ok(Math.abs(result.rate/dive-2)<1e-6);
    assert.ok(result.playingClear&&result.rewindClear&&result.replayClear);
    assert.equal(result.end,'over');
    assert.equal(result.reason,'Solid view');
    assert.equal(result.replay,'replay');
    assert.equal(await p.textContent('#best'),result.score);
    assert.equal(await p.textContent('#next span'),'Drop again');
    await click('shareDive');
    await p.waitForFunction(()=>!!window.shared,null,{polling:25});
    assert.equal(await p.evaluate(()=>window.shared),'https://fractaldiver.com/?icon=boat#drop');
    await click('rankRun');
    assert.equal(await p.textContent('#boardTitle'),'Drop leaderboard');
    await p.fill('#pilot','Diver');
    await click('submitScore');
    await p.waitForFunction(()=>document.getElementById('boardStatus').textContent==='Posted',null,{polling:25});
    assert.ok(requests.some(([,,method])=>method==='POST'));
    assert.ok(requests.every(([mode,board])=>mode==='drop'&&board===platform));
    await click('closeBoard');await click('homeBtn');await click('diveMode');
    assert.equal(await p.textContent('#best'),'4×');
    await click('dropMode');await p.reload();
    assert.equal(await p.textContent('#best'),result.score);
    await checkNeedle(p,platform,cpu,requests);
    if(mobile)await checkSwipes(p);
    assert.deepEqual(errors,[]);
    console.log('PASS Drop',platform,cpu?'CPU':'GPU','edge crossings, 2× cruise, solid view, clear cursor, replay, icon link, separate records, needle and slower pullback in both modes');
  }finally{await p.close()}
}
(async()=>{
  const chrome=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,channel:'chromium',args:['--enable-webgl','--ignore-gpu-blocklist']});
  try{await check(chrome,false);await check(chrome,false,true)}finally{await chrome.close()}
  const safari=await webkit.launch();
  try{await check(safari,true)}finally{await safari.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
