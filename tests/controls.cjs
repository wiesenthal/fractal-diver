const playwright=require('playwright');
const launch=engine=>engine==='webkit'?playwright.webkit.launch():
  playwright.chromium.launch({executablePath:process.env.CHROMIUM_PATH,channel:'chromium',args:['--enable-webgl','--ignore-gpu-blocklist']});
const game=process.argv[2]||'http://127.0.0.1:8000/';
const assert=require('node:assert/strict');
(async()=>{
for(let e of ['chrome','webkit']){
const browser=await launch(e);
try{
 const mobile=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 mobile.on('pageerror',err=>console.log(err));
 await mobile.addInitScript(()=>{
   window.DeviceOrientationEvent=class extends Event{static async requestPermission(){return 'granted'}};
   window.DeviceMotionEvent=class extends Event{static async requestPermission(){return 'granted'}};
   // The ship rotates about the active point on the flight canvas.
   const rotate=CanvasRenderingContext2D.prototype.rotate;
   CanvasRenderingContext2D.prototype.rotate=function(...args){
     if(this.canvas.id==='flight'){
       const m=this.getTransform();
       window.cursor=[m.e/this.canvas.width,m.f/this.canvas.height];
     }
     return rotate.apply(this,args)
   }
 });
 const emit=(beta,gamma)=>mobile.evaluate(([beta,gamma])=>dispatchEvent(Object.assign(new Event('deviceorientation'),{beta,gamma})),[beta,gamma]);
 const pos=async()=>{await mobile.waitForTimeout(225);return mobile.evaluate(()=>[window.cursor,window.travel.slice()])};
 await mobile.goto(game);
 // Sample the same gravity bridge the iPhone uses, starting flat. Check the
 // low-speed dead zone, sign, recentering and continued acceleration.
 const response=await mobile.evaluate(async()=>{
   window.webkit??={};window.webkit.messageHandlers??={};
   window.webkit.messageHandlers.motion={postMessage(){}};
   const t=motionInput(()=>{});
   await t.start();
   const sample=a=>{
     const rad=a*Math.PI/180;
     window.gameGravity(Math.sin(rad),0,-Math.cos(rad),0);
     return t.value().x*.73;
   };
   const values=[0,1,5,10,20,30,45,-45].map(sample);
   document.getElementById('zero').click();
   values.push(sample(-45));
   t.stop();
   return values;
 });
 console.log(e,'tilt, short sides/s',response.map(x=>+x.toFixed(3)));
 assert.equal(response[1],0);
 assert.ok(response[2]>0&&response[2]<.14);
 assert.ok(response[4]>1&&response[5]>1.6&&response[6]>3&&response[6]>response[5]);
 assert.ok(Math.abs(response[6]+response[7])<1e-5);
 assert.equal(response[8],0);
 await mobile.reload();
 await mobile.evaluate(()=>{
   const pan=Mandelbrot.pan;
   window.travel=[0,0];
   Mandelbrot.pan=(c,x,y)=>{
     if(document.body.dataset.state==='play'){window.travel[0]+=x;window.travel[1]+=y}
     pan(c,x,y);
   };
 });
 await mobile.tap('#start');await emit(30,0);await pos();
 await emit(42,22);let [ship,xy]=await pos();
 console.log(e,'ship, tilt',ship,xy);
 assert.ok(Math.abs(ship[0]-.5)<.001&&Math.abs(ship[1]-.5)<.001);
 assert.ok(xy[0]>.05&&xy[1]>.015);
 await mobile.tap('#zero');await pos();const [,a]=await pos();const [,b]=await pos();
 assert.ok(Math.abs(b[0]-a[0])<.012);
 await emit(20,-20);const [,c]=await pos();assert.ok(c[0]<b[0]&&c[1]<b[1]);
 await mobile.tap('#pauseBtn');await mobile.tap('#homeBtn');
 // Chrome on iPhone can expose a motion stream without usable orientation.
 await mobile.tap('#start');
 await mobile.waitForTimeout(350);
 const emitMotion=(beta,gamma)=>mobile.evaluate(([beta,gamma])=>{
   const b=beta*Math.PI/180,g=gamma*Math.PI/180;
   dispatchEvent(Object.assign(new Event('devicemotion'),{accelerationIncludingGravity:{
     x:-9.8*Math.sin(g)*Math.cos(b),y:9.8*Math.sin(b),z:9.8*Math.cos(g)*Math.cos(b)}}));
 },[beta,gamma]);
 await emitMotion(30,0);const [,startMotion]=await pos();
 await emitMotion(42,22);const [,endMotion]=await pos();
 assert.ok(endMotion[0]-startMotion[0]>.05&&endMotion[1]-startMotion[1]>.015);
 await mobile.tap('#pauseBtn');await mobile.tap('#homeBtn');
 console.log(e,'orientation and motion fallback PASS');await mobile.close();
 const p=await browser.newPage({viewport:{width:1280,height:800}});
 await p.goto(game);
 const result=await p.evaluate(()=>{
   const cursor=diveCursor(document.createElement('canvas'),'spaceship');
   cursor.change(1280,800,2);
   const c=Mandelbrot.camera(1.6);
   const left=640-1.3*800/c.span;
   const overlaps=(x,y,angle)=>{
     const pt={x,y,angle};
     return !!cursor.contact(c,pt,pt);
   };
   const a={x:left+25,y:300,angle:0},b={...a,y:500};
   const swept=cursor.contact(c,a,b);
   const normal=cursor.pitch(2.5),boosted=cursor.pitch(8);
   const projection=rocketModel('spaceship');
   const height=pitch=>{
     const ys=projection(pitch,false).mask.filter((_,i)=>i%2);
     return Math.max(...ys)-Math.min(...ys);
   };
   const tilted={x:left-13,y:400,angle:Math.PI/2,pitch:boosted};
   const deep=Mandelbrot.camera(1.6);
   deep.x=-2n<<128n;
   Mandelbrot.advance(deep,80,0,0);
   const probe=Mandelbrot.distanceAt(deep,1280,800);
   return {
     pitch:cursor.pitch(.14)===0&&normal>0&&boosted>normal&&height(0)>height(normal)&&height(normal)>height(boosted),
     tiltedClear:!cursor.contact(c,tilted,tilted),
     nose:overlaps(left-13,400,Math.PI/2),
     noseClear:!overlaps(left-17.5,400,Math.PI/2),
     wing:overlaps(left-12,390,0),
     exhaust:overlaps(left-17,400,-Math.PI/2),
     inside:overlaps(640,400,0),
     sweep:!overlaps(a.x,a.y,0)&&!overlaps(b.x,b.y,0)&&swept?.y>300&&swept?.y<400,
     deepContact:probe(640,400)===0,deepClear:probe(540,400)>1
   };
 });
 console.log(e,result);
 assert.deepEqual(result,{pitch:true,tiltedClear:true,nose:true,noseClear:true,wing:true,exhaust:false,inside:true,sweep:true,deepContact:true,deepClear:true});
}finally{await browser.close()}
}
})().catch(e=>{console.log(e);process.exitCode=1})
