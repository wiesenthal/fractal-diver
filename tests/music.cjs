const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=['mandelbrot','music'].map(file=>fs.readFileSync(require.resolve('../public/'+file+'.js'),'utf8')).join('\n');
const {Mandelbrot,analyzer}=vm.runInNewContext(source+'\n({Mandelbrot,analyzer:orbitSpectrum()});');
function camera(x,y,z){
  const unit=2**52;
  return {...Mandelbrot.camera(1.6),x:BigInt(Math.round(x*unit))<<76n,y:BigInt(Math.round(y*unit))<<76n,z,span:14.2};
}
function hear(c,t){return analyzer.listen(c,1440,900,t).voices}
function peak(c){
  const v=hear(c,1).map(h=>h.gain);
  return 1+v.indexOf(Math.max(...v));
}
const two=camera(-1,0,12),three=camera(-.12256116687665,.74486176661974,12);
assert.equal(peak(two),2);
assert.equal(peak(three),3);
assert.deepEqual(hear(two,1),hear(two,1));
const branch=camera(-.743643887037151,.13182590420533,23);
// Crossing new zoom levels on a fixed route selects successive orbit
// points. Holding a level must keep the same accent regardless of time.
const accents=Array.from({length:48},(_,z)=>{
  const c={...branch,z};
  const a=analyzer.listen(c,1440,900,0).accent;
  assert.deepEqual(a,analyzer.listen(c,1440,900,30).accent);
  assert.ok(a.q>=1&&a.q<=analyzer.count&&Math.abs(a.pan)<=1);
  return a;
});
assert.ok(new Set(accents.map(a=>a.q)).size>=4);
assert.ok(accents[40].step-accents[32].step>accents[8].step);
const tip=camera(-2,0,80);
const next={...tip};
Mandelbrot.pan(next,.2,0);
assert.notEqual(tip.x,next.x);
assert.equal(Number(tip.x),Number(next.x));
assert.notDeepEqual(hear(tip,4),hear(next,4));
for(const c of [two,three,branch,tip,camera(0,0,0),camera(-21,30,0),camera(-.86,-1.8,.18)]){
  const before={...c};
  const first=hear(c,0);
  for(let i=1;i<=24;i++){
    for(const v of hear(c,i/16)){
      assert.ok(v.gain>=0&&v.gain<=1);
      assert.ok(Math.abs(v.pan)<=1);
    }
  }
  assert.deepEqual(c,before);
  assert.deepEqual(hear(c,0),first);
}
console.log('PASS orbit harmonics, depth accents, stereo range, repeatability, camera isolation and distinct samples at 2^80');
