const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../public/mandelbrot.js'),'utf8');
const {camera,advance,pullback}=vm.runInNewContext(source+'\nMandelbrot;');

// A direct pullback is the inverse of zooming at one fixed screen point.
// Check the pivot at every scale, including spans smaller than a double.
function offset(a,b,axis){
  const bits=Math.max(a.bits,b.bits);
  const diff=(a[axis]<<BigInt(bits-a.bits))-(b[axis]<<BigInt(bits-b.bits));
  const e=Math.floor(a.z);
  return Number(diff>>BigInt(bits-e-44))*2**(a.z-e-44)/a.span;
}
let worst=0;
for(const aspect of [1.6,390/844]){
  const home=camera(aspect);
  home.span=14.2/Math.min(1,aspect);
  const from={...home};
  assert.deepEqual(pullback(from,home,.5),home);
  for(const depth of [.001,1.5,8.75,77.3,1200.5]){
    // Change direction many times on the way down.
    while(from.z<depth)advance(from,Math.min(depth-from.z,.3),.27*Math.cos(from.z),.36*Math.sin(from.z));
    assert.deepEqual(pullback(from,home,0),from);
    assert.deepEqual(pullback(from,home,1),home);
    const extent=-Math.expm1(-depth*Math.LN2);
    const x=offset({...from,z:0},home,'x')/(aspect*extent);
    const y=-offset({...from,z:0},home,'y')/extent;
    for(let i=1;i<=64;i++){
      const part=pullback(from,home,1-i/64);
      assert.ok(Math.abs(part.z-depth*i/64)<1e-10);
      // Compare the remaining span to the exact endpoint in local units.
      const remaining=-Math.expm1((part.z-from.z)*Math.LN2);
      const err=Math.hypot(offset(part,from,'x')+x*aspect*remaining,offset(part,from,'y')-y*remaining);
      worst=Math.max(worst,err);
      assert.ok(err<1e-9,'unexpected drift '+err);
    }
  }
}
console.log('PASS direct pullback through 2^1200.5, peak deviation',worst,'view heights');
