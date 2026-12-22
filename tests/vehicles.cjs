const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const url=process.argv[2]||'http://127.0.0.1:8000/';
const ids=['spaceship','bug','dragon','rocket','submarine','plane','boat'];

async function check(browser,mobile){
  const p=await browser.newPage({viewport:mobile?{width:390,height:700}:{width:880,height:520},
    hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(10000);
  await p.route('**/api/scores?*',r=>r.fulfill({json:{ticket:'local',scores:[],global:[]}}));
  await p.addInitScript(()=>{
    localStorage.setItem('fractalDiving.audio','0');
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
      if(this.canvas.id==='flight'&&source.width===160)window.hull=source;
      return draw.call(this,source,...args);
    };
    let now=2000,tick;
    Object.defineProperty(performance,'now',{value:()=>now});
    window.requestAnimationFrame=cb=>{tick=cb;return 1};
    window.step=(ms=50)=>{const f=tick;tick=null;now+=ms;if(f)f(now)};
  });
  try{
    await p.goto(url);
    assert.equal(await p.getAttribute('body','data-vehicle'),'bug');
    assert.deepEqual(await p.evaluate(()=>[0,1,10,Math.log2(2e60),1200].map(Mandelbrot.zoomText)),
      ['1×','2×','1,024×','2 × 10⁶⁰','1.722 × 10³⁶¹']);
    if(mobile)await p.tap('#tilt');
    const palettes=new Set(),models=new Set();
    for(const id of ids){
      const click=sel=>mobile?p.tap(sel):p.click(sel);
      await click('#chooseRide');
      assert.equal(await p.locator('#rideList button').count(),7);
      await click('[data-id="'+id+'"]');
      await p.waitForTimeout(40);
      assert.equal(await p.getAttribute('body','data-vehicle'),id);
      assert.equal(await p.getAttribute('#showRocket','aria-label'),'Show '+(id==='boat'?'pirate ship':id));
      assert.equal(new URL(p.url()).searchParams.get('icon'),id);
      const result=await p.evaluate(async id=>{
        const el=id=>document.getElementById(id);
        const state=()=>document.body.dataset.state;
        const field=el('flight'),ctx=field.getContext('2d');
        const image=()=>ctx.getImageData(field.width/2-14,field.height/2-14,28,28).data;
        const hash=pixels=>pixels.reduce((sum,value)=>(Math.imul(sum,31)+value)>>>0,0);
        const gl=el('set').getContext('webgl2');
        const samples=new Uint8Array(4*64);
        step();
        el('start').click();
        await new Promise(r=>setTimeout(r,0));step(0);
        const pixels=image(),model=hash(pixels),sprite=window.hull;
        gl.readPixels(Math.floor(field.width/2),Math.floor(field.height/2),64,1,gl.RGBA,gl.UNSIGNED_BYTE,samples);
        const palette=hash(samples);
        const project=rocketModel(id);
        const cursor=diveCursor(document.createElement('canvas'),id);
        const rates=navigator.maxTouchPoints?[.14,1.25,3.5]:[.14,2.5,7];
        const poses=rates.map(speed=>project(cursor.pitch(speed),false));
        const masks=[...poses.map(p=>p.mask),project(74,false).mask];
        const heights=masks.map(mask=>mask.filter((v,i)=>i%2)).map(ys=>Math.max(...ys)-Math.min(...ys));
        const angled=poses[0].sn===0&&poses[1].sn>.4&&poses[2].sn>poses[1].sn+.1&&heights[2]<.86*heights[0];
        const clipped=masks.some(mask=>!mask.length||mask.some(n=>!Number.isFinite(n)||Math.abs(n)>=39.7));
        for(let i=0;i<100&&state()!=='over';i++){
          if(i===31)dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowUp'}));
          step(100);
        }
        if(state()!=='over')throw Error(id+' failed to complete a flight');
        const score=el('finalDepth').textContent;
        window.hull=null;el('replay').click();step(0);
        const again=image(),replay=sprite&&window.hull===sprite;
        // Chromium can switch raster backends on repeated canvas readback.
        // Require the identical mesh texture and compare the composited pixels.
        const delta=pixels.reduce((n,v,i)=>n+Math.abs(v-again[i]),0)/pixels.length;
        el('skip').click();el('homeBtn').click();step();
        return {model,palette,replay,clipped,angled,heights,score,delta,gl:gl.getError()};
      },id);
      assert.equal(result.gl,0);
      assert.ok(!result.clipped,id+' projection clipped');
      assert.ok(result.angled,id+' lacked visible pitch '+result.heights);
      assert.ok(result.replay&&result.delta<3,id+' changed in replay');
      assert.match(result.score,/×/);
      palettes.add(result.palette);models.add(result.model);
    }
    assert.equal(palettes.size,7);assert.equal(models.size,7);
    await p.goto(url+'?icon=dragon#drop');
    assert.equal(await p.getAttribute('body','data-vehicle'),'dragon');
    assert.equal(await p.getAttribute('body','data-mode'),'drop');
    assert.equal(await p.evaluate(()=>localStorage.getItem('fractalDiver.vehicle')),'boat');
    await p.goto(url+'?icon=unknown');
    assert.equal(new URL(p.url()).searchParams.get('icon'),'boat');
    await p.goto(url);
    assert.equal(await p.getAttribute('body','data-vehicle'),'boat');
    assert.deepEqual(errors,[]);
    console.log('PASS',mobile?'WebKit':'Chromium','all seven models, view angles, palettes, in-flight and replay pixels, saved choice and scientific zoom');
  }finally{await p.close()}
}
(async()=>{
  const chrome=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,channel:'chromium',args:['--enable-webgl','--ignore-gpu-blocklist']});
  try{await check(chrome,false)}finally{await chrome.close()}
  const safari=await webkit.launch();
  try{await check(safari,true)}finally{await safari.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
