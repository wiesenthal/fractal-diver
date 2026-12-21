const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const url=process.argv[2]||'http://127.0.0.1:8000/';

async function check(browser,phone,cpu=false){
  const width=phone?390:640,height=phone?844:400;
  const p=await browser.newPage({viewport:{width,height},hasTouch:phone,isMobile:phone});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/api/scores?*',r=>r.fulfill({json:{ticket:'test'},headers:{'Access-Control-Allow-Origin':'*'}}));
  await p.addInitScript(cpu=>{
    localStorage.setItem('fractalDiving.audio','0');
    window.requestAnimationFrame=cb=>{window.tick=cb;return 1};
    if(cpu){
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(k,...args){return k==='webgl2'?null:get.call(this,k,...args)};
    }
  },cpu);
  try{
    await p.goto(url);
    await p.evaluate(()=>{
      window.now=performance.now();
      window.step=(dt=100)=>{const cb=tick;window.tick=null;cb(now+=dt)};
      const create=splashView;
      window.splashView=(renderer,...args)=>{
        const view=create({software:renderer.software,splash(spec){
          const target=renderer.splash(spec);
          return {...target,show(camera,prev){
            target.show(camera,prev);window.imageCamera=camera;
          }};
        }},...args);
        return view;
      };
      dispatchEvent(new Event('resize'));
      window.overlayEmpty=()=>{
        const f=document.getElementById('flight');
        return !f.getContext('2d').getImageData(0,0,f.width,f.height).data.some(v=>v);
      };
    });
    const start=await p.locator('#start').boundingBox();
    const samples=[];
    for(const [x,y] of [[1,1],[width-2,1],[width-2,height-2],[1,height-2]]){
      if(phone)await p.touchscreen.tap(x,y);
      else await p.mouse.move(x,y);
      samples.push(await p.evaluate(()=>{
        for(let i=0;i<8;i++)step();
        return [imageCamera.cx,imageCamera.cy];
      }));
    }
    assert.ok(samples[1][0]-samples[0][0]>.28&&samples[2][1]-samples[1][1]>.2,JSON.stringify(samples));
    assert.ok(samples.every(([x,y])=>x>.1&&x<.91&&y>.15&&y<.8));
    assert.deepEqual(await p.locator('#start').boundingBox(),start);
    const stats=await p.evaluate(({phone,cpu})=>{
      const set=document.getElementById('set'),gl=set.getContext('webgl2');
      if(!!gl===cpu)throw Error('Wrong renderer');
      let draws=0,contrast=255,min=Infinity,max=-Infinity,peak=0,prior;
      if(set.width!==innerWidth*devicePixelRatio||set.height!==innerHeight*devicePixelRatio||set.style.transform)
        throw Error('Expected a native-resolution image without CSS scaling');
      // Sweep an entire zoom cycle and sample rendered pixels on both
      // sides of the same boundary, including the direction reversals.
      for(let i=0;i<(phone||cpu?60:1040);i++){
        const prev=imageCamera;
        step();
        const r=set.getBoundingClientRect();
        if(r.x>0||r.y>0||r.right<innerWidth||r.bottom<innerHeight)throw Error('Background left a gap');
        const c=imageCamera;
        if(c===prev)continue;
        min=Math.min(min,c.z);max=Math.max(max,c.z);draws++;
        if(draws>80&&draws%5!==1)continue;
        const x=Math.round(c.cx*set.width),y=Math.round(c.cy*set.height);
        const data=new Uint8Array(32*32*4);
        if(gl)gl.readPixels(x-16,set.height-y-16,32,32,gl.RGBA,gl.UNSIGNED_BYTE,data);
        else data.set(set.getContext('2d').getImageData(x-16,y-16,32,32).data);
        let lo=255,hi=0;
        for(let p=0;p<data.length;p+=4){
          const light=Math.max(data[p],data[p+1],data[p+2]);
          lo=Math.min(light,lo);hi=Math.max(light,hi);
        }
        contrast=Math.min(contrast,hi-lo);
        if(prior&&draws<=80){
          let err=0;
          for(let p=0;p<data.length;p++)err+=Math.abs(data[p]-prior[p]);
          peak=Math.max(peak,err/(32*32*3));
        }
        prior=data;
      }
      if(gl&&gl.getError()!==gl.NO_ERROR)throw Error('GL error in menu');
      return {draws,min,max,contrast,peak,empty:overlayEmpty()};
    },{phone,cpu});
    console.log(phone?'Touch':cpu?'Software':'Mouse',stats);
    assert.ok(stats.empty&&stats.draws>0&&stats.contrast>60);
    assert.ok(stats.peak<12,'Sudden color change at the pinned spiral');
    if(!phone&&!cpu)assert.ok(stats.min<21.2&&stats.max>30.2);
    assert.deepEqual(await p.locator('#start').boundingBox(),start);
    await p.evaluate(()=>document.getElementById('start').click());
    const result=await p.evaluate(()=>{
      step(16);
      const clean=!document.getElementById('set').style.transform&&!overlayEmpty();
      document.getElementById('pauseBtn').click();document.getElementById('homeBtn').click();step(16);
      return [clean,document.body.dataset.state,overlayEmpty()];
    });
    assert.deepEqual(result,[true,'home',true]);
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.waitForFunction(()=>matchMedia('(prefers-reduced-motion: reduce)').matches,null,{polling:30});
    await p.waitForTimeout(100);
    assert.equal(await p.evaluate(()=>{if(tick)step();return tick===null&&overlayEmpty()}),true);
    assert.deepEqual(errors,[]);
  }finally{await p.close()}
}
(async()=>{
  const chrome=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,channel:'chromium',args:['--enable-webgl','--ignore-gpu-blocklist']});
  try{await check(chrome,false);await check(chrome,false,true)}finally{await chrome.close()}
  const safari=await webkit.launch();
  try{await check(safari,true)}finally{await safari.close()}
  console.log('PASS pointer and touch, edge detail, full coverage, launch and return, reduced motion');
})().catch(e=>{console.error(e);process.exitCode=1});
