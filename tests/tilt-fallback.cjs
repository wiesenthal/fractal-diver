const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const js=fs.readFileSync(path.join(__dirname,'../public/extras.js'),'utf8');
function fixture({orientation=true,movement=true,permission='granted'}={}){
  let now=0,requests=0;
  const handlers=new Map(),els=new Map(),messages=[];
  const element=id=>els.get(id)||els.set(id,{hidden:false,attrs:{},setAttribute(k,v){this.attrs[k]=v},querySelector(){return {}},textContent:''}).get(id);
  const api=class {static async requestPermission(){requests++;return permission}};
  const window={addEventListener:(n,fn)=>handlers.set(n,fn),removeEventListener:n=>handlers.delete(n),
    DeviceOrientationEvent:orientation?api:undefined,DeviceMotionEvent:movement?api:undefined};
  const context={window,document:{getElementById:element,body:{dataset:{}}},matchMedia:()=>({matches:true}),
    navigator:{maxTouchPoints:1},screen:{orientation:{angle:0}},setTimeout,clearTimeout,performance:{now:()=>now}};
  vm.createContext(context);vm.runInContext(js,context);
  const tilt=context.motionInput(x=>messages.push(x));
  return {tilt,handlers,element,messages,requests:()=>requests,advance:ms=>now+=ms,
    orientation:(beta,gamma)=>handlers.get('deviceorientation')?.({beta,gamma}),
    motion:(beta,gamma)=>{const b=beta*Math.PI/180,g=gamma*Math.PI/180;handlers.get('devicemotion')?.({accelerationIncludingGravity:{
      x:-9.8*Math.sin(g)*Math.cos(b),y:9.8*Math.sin(b),z:9.8*Math.cos(g)*Math.cos(b)}})}};
}
(async()=>{
  const a=fixture(),b=fixture();
  await a.tilt.start();await b.tilt.start();
  assert.equal(a.requests(),1);assert.equal(b.requests(),1);
  a.orientation(15,0);a.orientation(30,20);
  b.orientation(null,null);b.motion(15,0);
  assert.equal(b.tilt.value(),null);
  b.advance(300);b.motion(15,0);b.motion(30,20);
  assert.ok(a.tilt.value().x>0&&a.tilt.value().y>0);
  for(const axis of ['x','y'])assert.ok(Math.abs(a.tilt.value()[axis]-b.tilt.value()[axis])<1e-8);
  const prior=b.tilt.value();b.orientation(-45,-45);
  assert.equal(b.tilt.value(),prior);
  b.element('zero').onclick();
  assert.equal(b.tilt.value().x,0);assert.equal(b.tilt.value().y,0);
  b.tilt.stop();assert.equal(b.handlers.size,0);
  await b.tilt.start();b.orientation(0,0);b.orientation(0,-20);
  assert.ok(b.tilt.value().x<0);
  a.tilt.stop();b.tilt.stop();
  const frozen=fixture();
  await frozen.tilt.start();frozen.orientation(0,0);frozen.advance(1500);
  frozen.orientation(0,0);frozen.motion(0,20);frozen.motion(0,40);
  assert.ok(frozen.tilt.value().x>0);frozen.tilt.stop();
  const c=fixture({orientation:false});
  await c.tilt.start();c.motion(0,0);c.motion(0,-20);
  assert.ok(c.tilt.value().x<0);c.tilt.stop();
  const d=fixture({permission:'denied'});
  await d.tilt.start();assert.equal(d.tilt.value(),null);assert.equal(d.handlers.size,0);
  assert.equal(d.element('tilt').attrs['aria-pressed'],'true');
  await d.tilt.start();assert.equal(d.requests(),2);
  console.log('PASS: orientation, motion-only, missing orientation, calibration, recenter, restart and denied permission');
})().catch(e=>{console.error(e);process.exitCode=1});