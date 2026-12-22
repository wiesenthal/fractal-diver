const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const url=process.argv[2]||'http://127.0.0.1:8000/';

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
    await p.goto(url);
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
      const zone=$('zone').textContent;
      const survived=state();
      step(25);
      const {rate,depth}=last;
      for(let i=0;i<100&&state()!=='over';i++){step(3);await wait()}
      const reason=$('status').textContent,score=$('finalDepth').textContent;
      const end=state();
      $('replay').click();step(5);
      const replay=state();
      $('showRocket').click();step();$('skip').click();
      return {positions,survived,zone,rate,depth,end,reason,score,replay};
    });
    assert.deepEqual(result.positions,[true,false,true]);
    assert.equal(result.survived,'play');
    assert.equal(result.zone,'Drop');
    const rate=mobile?.5+.2*(1-Math.exp(-result.depth/45)):1;
    const dive=(2.5+1.7*(1-Math.exp(-result.depth*.021)))*rate;
    assert.ok(Math.abs(result.rate/dive-1.6)<1e-6);
    assert.equal(result.end,'over');
    assert.equal(result.reason,'Solid view');
    assert.equal(result.replay,'replay');
    assert.equal(await p.textContent('#best'),result.score);
    assert.equal(await p.textContent('#next span'),'Drop again');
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
    assert.deepEqual(errors,[]);
    console.log('PASS Drop',platform,cpu?'CPU':'GPU','inside → outside → inside, 1.6× cruise, solid view, pullback, replay and separate records');
  }finally{await p.close()}
}
(async()=>{
  const chrome=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,channel:'chromium',args:['--enable-webgl','--ignore-gpu-blocklist']});
  try{await check(chrome,false);await check(chrome,false,true)}finally{await chrome.close()}
  const safari=await webkit.launch();
  try{await check(safari,true)}finally{await safari.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
