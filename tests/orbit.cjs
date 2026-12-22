const assert=require('node:assert/strict');
const {webkit}=require('playwright');

(async()=>{
  const browser=await webkit.launch();
  try{
    for(const [width,height,dir] of [[1280,800,1],[390,844,-1],[320,568,1],[844,390,-1]]){
      const p=await browser.newPage({viewport:{width,height},hasTouch:width<900,isMobile:width<900});
      await p.goto(process.argv[2]||'http://127.0.0.1:8000/');
      const result=await p.evaluate(async dir=>{
        const el=id=>document.getElementById(id);
        if(!el('tilt').hidden)el('tilt').click();
        el('start').click();
        const frame=()=>new Promise(requestAnimationFrame);
        const first=await frame();
        const side=Math.min(innerWidth,innerHeight);
        const centerY=innerHeight/2;
        const radius=.24*side;
        const aim=(x,y)=>el('flight').dispatchEvent(new PointerEvent('pointermove',{
          pointerType:'mouse',bubbles:true,clientX:x,clientY:y
        }));
        aim(innerWidth/2,centerY);
        const sides=new Set();
        let t=0;
        do{
          const a=2*Math.PI*t;
          aim(innerWidth/2+dir*radius*Math.sin(a),centerY+radius*Math.cos(a));
          t=((await frame())-first)/1500;
          sides.add(el('zone').textContent);
        }while(t<1&&document.body.dataset.state==='play');
        aim(innerWidth/2,innerHeight/2);
        await frame();
        return [document.body.dataset.state,el('measure').textContent,el('depth').textContent,[...sides]];
      },dir);
      console.log(width,height,result);
      assert.equal(result[0],'play');
      assert.equal(result[1],'Zoom');
      assert.ok(result[3].includes('Shield · Outside'));
      assert.ok(parseFloat(result[2])>=1.11 && parseFloat(result[2])<1.198);
      await p.close();
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
