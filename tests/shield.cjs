const assert=require('node:assert/strict');
const {webkit}=require('playwright');
const url=process.argv[2]||'http://127.0.0.1:8000/';

(async()=>{
  const browser=await webkit.launch();
  try{
    for(const [width,height] of [[1440,900],[390,844],[320,568],[844,390]]){
      const p=await browser.newPage({viewport:{width,height},hasTouch:width<900,isMobile:width<900});
      await p.route('**/api/scores?*',r=>r.fulfill({json:{ticket:'test'}}));
      // Stop the clock between moves to inspect the actual hull pixels.
      await p.addInitScript(()=>{
        window.requestAnimationFrame=f=>{window.frame=f;return 1};
      });
      await p.goto(url);
      const states=await p.evaluate(async()=>{
        const el=id=>document.getElementById(id);
        if(!el('tilt').hidden)el('tilt').click();
        if(el('audio').getAttribute('aria-pressed')==='true')el('audio').click();
        el('start').click();
        await new Promise(r=>setTimeout(r,20));
        const field=el('flight'),ctx=field.getContext('2d');
        let now=performance.now(),y=innerHeight/2;
        function step(n){for(let i=0;i<n;i++)window.frame(now+=1000/60)}
        function move(dy){
          y+=dy;
          field.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',bubbles:true,clientX:innerWidth/2,clientY:y}));
          step(11);
          const rgba=ctx.getImageData(field.width/2-7,y*field.height/innerHeight-7,14,14).data;
          let red=0;
          for(let i=0;i<rgba.length;i+=4)if(rgba[i]>210&&rgba[i+1]<130&&rgba[i+2]<130)red++;
          return [document.body.dataset.side,red>5,document.body.dataset.state];
        }
        const unit=Math.min(innerWidth,innerHeight)/14.2;
        const result=[move(0),move(-.65*unit),move(-1.25*unit),move(1.25*unit),move(.65*unit)];
        step(69);
        result.push([document.body.dataset.side,document.body.dataset.state]);
        return result;
      });
      console.log(width,height,JSON.stringify(states));
      assert.deepEqual(states,[['shield',false,'play'],['edge',true,'play'],['shield',false,'play'],
        ['edge',true,'play'],['shield',false,'play'],['inside','play']]);
      await p.close();
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
