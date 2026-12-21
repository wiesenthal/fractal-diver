const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const url=process.argv[2]||'http://127.0.0.1:8000/';

async function check(browser,width,height,mobile){
  const p=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
  const errors=[];
  p.setDefaultTimeout(6000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/api/scores?*',r=>r.fulfill({json:{ticket:'test',scores:[9000],global:[9999,9000]},headers:{'Access-Control-Allow-Origin':'*'}}));
  await p.addInitScript(()=>{
    localStorage.setItem('fractalDiving.audio','0');
    let now=2000,tick;
    Object.defineProperty(performance,'now',{value:()=>now});
    window.requestAnimationFrame=f=>{tick=f;return 1};
    window.step=(ms=50)=>{now+=ms;const f=tick;tick=null;if(f)f(now)};
    window.visibleShip=()=>{
      const c=document.querySelector('#flight');
      const pixels=c.getContext('2d').getImageData(c.width/2-35,c.height/2-35,70,70).data;
      return pixels.some(v=>v);
    };
  });
  const press=id=>mobile?p.tap('#'+id):p.click('#'+id);
  const tick=ms=>p.evaluate(ms=>step(ms),ms);
  const position=()=>p.locator('#seek').evaluate(el=>el.valueAsNumber);
  const state=()=>p.getAttribute('body','data-state');
  const picture=async name=>{
    if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+name+'-'+width+'.png'});
  };
  try{
    await p.goto(url);
    const halfway=await p.evaluate(()=>{
      const start={time:0,c:{bits:128,z:80,x:-1n<<128n,y:0n},angle:0,ax:0,ay:0,pitch:0,velocity:2};
      const end={...start,time:1,c:{bits:192,z:81,x:(-1n<<192n)+(1n<<106n),y:-2n<<106n},pitch:40};
      const frame=replayFrame([start,end],.5);
      return frame.c.x===(-1n<<192n)+(1n<<105n)&&frame.c.y===-1n<<106n&&frame.c.z===80.5&&frame.pitch===20;
    });
    assert.ok(halfway);
    if(await p.isVisible('#tilt'))await press('tilt');
    await press('start');
    await p.evaluate(()=>{
      for(let i=0;i<100&&document.body.dataset.state!=='over';i++){
        if(i===31)dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowUp'}));
        step(100);
      }
    });
    assert.equal(await state(),'over');
    const score=await p.textContent('#finalDepth');
    await picture('score');
    await press('replay');await tick(0);
    await press('playPause');await tick(0);
    assert.equal(await p.getAttribute('#playPause','aria-label'),'Resume replay');
    const seek=await p.locator('#seek').boundingBox();
    const limit=await p.locator('#seek').evaluate(el=>Number(el.max));
    assert.ok(limit>4);
    const move=async fraction=>{
      const x=seek.x+seek.width*fraction,y=seek.y+seek.height/2;
      if(mobile)await p.touchscreen.tap(x,y);
      else{await p.mouse.move(seek.x+10,y);await p.mouse.down();await p.mouse.move(x,y,{steps:6});await p.mouse.up()}
      await tick(0);
    };
    await move(.95);assert.equal(await state(),'rewind');
    await move(.5);assert.equal(await state(),'replay');
    const at=await position();
    assert.ok(Math.abs(at/limit-.5)<.035);
    const depth=await p.textContent('#depth');
    assert.equal(await p.evaluate(()=>visibleShip()),true);
    await press('showRocket');await tick(20);
    assert.equal(await p.evaluate(()=>visibleShip()),false);
    assert.equal(await p.textContent('#depth'),depth);
    await picture('hidden');
    await press('showRocket');await tick(20);
    assert.equal(await p.evaluate(()=>visibleShip()),true);
    for(const rate of ['.25','2','4']){
      await p.selectOption('#replaySpeed',rate);
      const start=await position();
      await press('playPause');await tick(100);
      assert.ok(Math.abs(await position()-start-Number(rate)*.1)<.003);
      await press('playPause');await tick(40);
    }
    await press('loopReplay');await tick(0);
    await picture('replay');
    const bounds=await p.locator('#player').boundingBox();
    assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width&&bounds.y+bounds.height<=height);
    assert.ok(await p.locator('#player').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await move(.95);await press('playPause');await tick(280);
    assert.equal(await state(),'replay');
    assert.ok(await position()<1.2);
    await press('skip');await tick(0);
    assert.equal(await state(),'over');
    assert.equal(await p.isVisible('#player'),false);
    assert.equal(await p.textContent('#finalDepth'),score);
    assert.deepEqual(errors,[]);
    console.log('PASS',width,height,'pause, scrub into and out of crash, hide, speed, loop, score');
  }finally{await p.close()}
}
(async()=>{
  const chrome=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,channel:'chromium',args:['--enable-webgl','--ignore-gpu-blocklist']});
  try{await check(chrome,1280,800,false)}finally{await chrome.close()}
  const safari=await webkit.launch();
  try{
    for(const [w,h] of [[390,844],[320,568],[700,320]])await check(safari,w,h,true);
  }finally{await safari.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
