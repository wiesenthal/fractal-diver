const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=name=>fs.readFileSync(require.resolve('../public/'+name+'.js'),'utf8');
const {Mandelbrot,autoDive}=vm.runInNewContext(source('mandelbrot')+'\n'+source('explore')+'\n({Mandelbrot,autoDive})');

// Sample across the visible image independently of the steering grid.
function detailed(c,w,h){
  const distance=Mandelbrot.distanceAt(c,w,h);
  for(let j=1;j<10;j++)for(let i=1;i<10;i++){
    const d=distance(w*i/10,h*j/10);
    if(d>0&&d<Math.min(w,h)*.05)return true;
  }
  return false;
}
for(const [w,h] of [[1280,800],[390,844]]){
  const home=Mandelbrot.camera(w/h);
  home.span=Math.max(3.18/home.aspect,2.55+420/h);
  if(w>h)Mandelbrot.pan(home,0,40/h);
  const c={...home},step=autoDive(c,home);
  for(let second=0;second<80;second++){
    for(let i=0;i<60;i++)step(1/60);
    assert.ok(detailed(c,w,h),'lost detail at '+second+'s, width '+w);
  }
  assert.ok(c.z>60,'should reach deep zoom without manual input');
  for(const lost of [{...home,x:0n,y:0n},{...home}]){
    if(lost.x===0n)Mandelbrot.advance(lost,32,0,0);
    else Mandelbrot.pan(lost,6,-3);
    const recover=autoDive(lost,home);
    for(let i=0;i<12*30;i++)recover(1/30);
    assert.ok(lost.z>1&&lost.z<12&&detailed(lost,w,h),'failed to resume from a solid view');
  }
}
console.log('PASS Auto follows detail past 2^60 and recovers from solid and off-screen views');
