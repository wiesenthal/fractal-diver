const assert=require('node:assert/strict');
const {webkit}=require('playwright');
(async()=>{
  const browser=await webkit.launch();
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(10000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/scores?*',r=>r.fulfill({json:{ticket:'test'},headers:{'Access-Control-Allow-Origin':'*'}}));
    await p.addInitScript(()=>{
      window.webkit??={};window.webkit.messageHandlers??={};
      window.sessions=[];
      window.webkit.messageHandlers.gameAudio={postMessage:value=>sessions.push(value)};
      const connect=AudioNode.prototype.connect;
      AudioNode.prototype.connect=function(target,...args){
        if(target===this.context.destination){
          const analyzer=this.context.createAnalyser();
          connect.call(this,analyzer);
          const data=new Float32Array(analyzer.fftSize);
          window.level=()=>{
            analyzer.getFloatTimeDomainData(data);
            return Math.sqrt(data.reduce((s,v)=>s+v*v,0)/data.length);
          };
        }
        return connect.call(this,target,...args);
      };
      // A device without audio capture still needs to play the music.
      AudioContext.prototype.createMediaStreamDestination=()=>{throw new Error('No audio export')};
    });
    await p.goto(process.argv[2]||'http://127.0.0.1:8000/');
    await p.tap('#tilt');await p.tap('#start');
    const audible=()=>p.waitForFunction(()=>window.level?.()>.001);
    const quiet=()=>p.waitForFunction(()=>level()<1e-5);
    await audible();
    await p.tap('#audio');await quiet();
    await p.tap('#audio');await audible();
    await p.tap('#pauseBtn');await quiet();
    await p.tap('#next');await audible();
    assert.deepEqual(await p.evaluate(()=>sessions),[true,false,true,false,true]);
    assert.deepEqual(errors,[]);
    console.log('PASS iPhone WebKit speaker signal, mute, unmute, pause and resume without audio capture');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
