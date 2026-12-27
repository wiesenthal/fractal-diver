'use strict';
function diveCursor(canvas,initial='bug'){
  const ctx=canvas.getContext('2d');
  let pose,kind,style;
  const mobile=matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0;
  const trail=[];
  let w,h,r;
  // Two degrees is less than a screen pixel of movement at game scale.
  // Let the slower touch controls reach a comparable angle at cruise.
  const pitch=velocity=>2*Math.round(37*-Math.expm1(-Math.max(0,velocity-.14)/(mobile?1.7:3)));
  let nextPitch=0;
  function select(id){
    kind=id;style=vehicles[id];
    pose=rocketModel(id);nextPitch=0;reset();
  }
  select(initial);
  function prepare(){
    if(nextPitch<=74){pose(nextPitch,false);nextPitch+=2}
  }
  function change(width,height,dpr,textureSide=0){
    w=width;h=height;
    const short=Math.min(w,h);
    // At very small widths the launch position has little clearance.
    const scale=mobile?Math.min(1.02,short/365):.85;
    r=scale*Math.min(18,Math.max(11.5,short*.0205));
    canvas.width=textureSide||Math.round(w*dpr);canvas.height=textureSide||Math.round(h*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.imageSmoothingQuality='high';
    reset();
  }
  function reset(){trail.length=0}
  function contact(camera,from,to,inside=false,centerOnly=false){
    const distance=Mandelbrot.distanceAt(camera,w,h);
    const dx=to.x-from.x,dy=to.y-from.y,da=to.angle-from.angle;
    const start=from.pitch||0,dp=(to.pitch||0)-start;
    const length=Math.hypot(dx,dy)+(Math.abs(da)+Math.abs(dp)*Math.PI/180)*1.3*r;
    // Sweep in the old view. Zooming around the chosen position then keeps
    // that exact complex coordinate under the ship for the next frame.
    let t=length?0:1;
    for(;;){
      const x=from.x+t*dx,y=from.y+t*dy,angle=from.angle+t*da;
      const d=distance(x,y),pitch=2*Math.round((start+dp*t)/2);
      if(inside?d>0:d<=(centerOnly?0:.9))return {x,y,angle,pitch};
      if(!centerOnly&&d<6*r){
        const c=Math.cos(angle)*r/32,s=Math.sin(angle)*r/32,footprint=pose(pitch,false).mask;
        for(let i=0;i<footprint.length;i+=2){
          const a=footprint[i],b=footprint[i+1];
          const edge=distance(x+c*a-s*b,y+s*a+c*b);
          if(inside?edge>0:edge<=.9)return {x,y,angle,pitch};
        }
      }
      if(t===1)return null;
      t=Math.min(1,t+(d>6*r?Math.max(1,d*.12):1.1)/length);
    }
  }
  function bloom(x,y,r,color){
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  function hull({x,y,angle,pitch=0},boost,time,warning){
    const {image,engineX,engineY,cs,sn}=pose(pitch,warning);
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(r/32,r/32);
    bloom(0,0,52,'rgba(0,9,36,.93)');
    const tint=warning?'#ff3752':style.trail;
    bloom(0,engineY,57,warning?'#ff1034eb':tint+'6b');
    const length=(boost?1.85:1)*cs;
    if(kind==='boat'||kind==='submarine'||kind==='bug'||kind==='dragon'){
      for(const side of [-1,1]){
        if(kind==='boat'){
          ctx.beginPath();ctx.moveTo(side*engineX,engineY);
          ctx.quadraticCurveTo(side*13,engineY+13,side*29,engineY+42*length);
          ctx.lineWidth=4;ctx.strokeStyle='#eaffffad';ctx.stroke();
        }
        for(let i=0;i<6;i++){
          const d=(time*1.8+i/6)%1;
          const spread=(kind==='submarine'?7:19)*d;
          const x=side*(engineX+spread)+Math.sin(11*d+side)*4;
          const y=engineY+d*46*length;
          ctx.globalAlpha=1-d;
          ctx.beginPath();ctx.arc(x,y,1.3+2.6*(1-d),0,Math.PI*2);
          if(kind==='submarine'){
            ctx.strokeStyle='#ceffff';ctx.lineWidth=1.5;ctx.stroke();
          }else{
            ctx.fillStyle=kind==='boat'?'white':i%2?tint:style.accent;ctx.fill();
          }
        }
        ctx.globalAlpha=1;
      }
      ctx.drawImage(image,-40,-40,80,80);
    }else{
      const jets=engineX?[-1,1]:[0];
      const radius=kind==='rocket'?8:kind==='plane'?3:5;
      for(const side of jets){
        const x=side*engineX,len=(28+5*Math.sin(time*23+side))*length;
        const fire=ctx.createLinearGradient(0,engineY,0,engineY+len);
        fire.addColorStop(0,'#faffff');fire.addColorStop(.25,warning?'#ff9551':style.accent);
        fire.addColorStop(.64,tint+'aa');fire.addColorStop(1,tint+'00');
        ctx.fillStyle=fire;ctx.beginPath();ctx.moveTo(x-radius,engineY-2);
        ctx.lineTo(x+radius,engineY-2);ctx.lineTo(x*(1+.22*sn),engineY+len);ctx.fill();
      }
      ctx.drawImage(image,-40,-40,80,80);
      for(const side of jets){
        const x=side*engineX;
        bloom(x,engineY,boost?13:9,warning?'#ff9056':tint+'cf');
        ctx.beginPath();ctx.ellipse(x,engineY,radius*.8,1+sn*3,0,0,Math.PI*2);
        ctx.fillStyle=warning?'#ffbb70':'#f1ffff';ctx.fill();
      }
    }
    ctx.restore();
  }
  function wake(point,t,dx,dy){
    if(trail.at(-1)?.t!==t)for(const p of trail){p.x-=dx;p.y-=dy}
    const last=trail.at(-1);
    if(last&&Math.hypot(point.x-last.x,point.y-last.y)>r*10)reset();
    while(trail.length&&(t-trail[0].t>.16||trail.length>=24))trail.shift();
    if(!last||last.t!==t)trail.push({...point,t});
    ctx.save();ctx.lineCap='round';
    for(let i=1;i<trail.length;i++){
      const a=trail[i-1],b=trail[i],life=1-(t-a.t)/.16;
      if(Math.abs(a.x-b.x)+Math.abs(a.y-b.y)<.25)continue;
      const offset=r*.54;
      ctx.beginPath();
      ctx.moveTo(a.x-Math.sin(a.angle)*offset,a.y+Math.cos(a.angle)*offset);
      ctx.lineTo(b.x-Math.sin(b.angle)*offset,b.y+Math.cos(b.angle)*offset);
      ctx.lineWidth=life*r*.62;ctx.globalAlpha=life*.24;ctx.strokeStyle=style.trail;ctx.stroke();
      ctx.lineWidth=life*2;ctx.globalAlpha=life*.92;ctx.strokeStyle=style.accent;ctx.stroke();
    }
    ctx.restore();
  }
  function draw(pos,t,boost,still,dx=0,dy=0,warning=false){
    ctx.clearRect(0,0,w,h);
    if(!still)wake(pos,t,dx,dy);
    hull(pos,boost,still?0:t,warning);
  }
  function impact(pos,age){
    const f=Math.max(0,1-age/.44);
    ctx.save();ctx.translate(pos.x,pos.y);
    ctx.globalAlpha=f;
    bloom(0,0,5*r*f,'#ff7725');
    for(let i=0;i<26;i++){
      const a=i*2.4,d=(1-f*f)*r*(1.3+3.7*(i%7)/7);
      ctx.strokeStyle=i%3?'#ffe1a2':style.accent;ctx.lineWidth=2*f;
      ctx.beginPath();ctx.moveTo(d*Math.cos(a),d*Math.sin(a));
      ctx.lineTo((d+r*.52)*Math.cos(a),(d+r*.52)*Math.sin(a));ctx.stroke();
    }
    ctx.restore();
  }
  function shield(c,seconds,duration,still,ship){
    const left=seconds/duration;
    const scale=h*2**c.z/c.span;
    const x=w*.5+(-.78-Number(c.x)*2**-c.bits)*scale;
    const y=h*.5+Number(c.y)*2**-c.bits*scale;
    const radius=1.56*scale,tau=2*Math.PI;
    ctx.save();ctx.translate(x,y);
    ctx.globalCompositeOperation='destination-over';
    const glass=ctx.createRadialGradient(0,0,0,0,0,radius);
    glass.addColorStop(0,style.accent+'06');glass.addColorStop(.72,style.trail+'12');
    glass.addColorStop(.97,style.trail+'42');glass.addColorStop(1,style.accent+'95');
    ctx.fillStyle=glass;
    ctx.beginPath();ctx.arc(0,0,radius,0,tau);ctx.fill();
    ctx.strokeStyle=style.accent+'8a';ctx.lineWidth=1;ctx.stroke();
    ctx.lineCap='round';ctx.strokeStyle=style.accent;ctx.lineWidth=2.5;
    ctx.beginPath();ctx.arc(0,0,radius+4,-Math.PI/2,left*tau-Math.PI/2);ctx.stroke();
    if(!still){
      const angle=(1-left)*tau;
      bloom(Math.cos(angle)*radius,Math.sin(angle)*radius,9,style.accent+'cf');
    }
    ctx.restore();
    const size=Math.min(36,Math.max(21,h*.036));
    const cy=Math.max(size+10,h*(w<h?.27:.19));
    ctx.save();ctx.translate(w*.5,cy);ctx.textAlign='center';ctx.textBaseline='middle';
    if(Math.hypot(ship.x-w*.5,ship.y-cy)<size+1.35*r)ctx.globalAlpha=.22;
    ctx.shadowColor='#010c1f';ctx.shadowBlur=9;
    ctx.fillStyle='#011427ce';ctx.beginPath();ctx.arc(0,0,size,0,tau);ctx.fill();
    ctx.beginPath();ctx.arc(0,0,size,-Math.PI/2,left*tau-Math.PI/2);
    ctx.strokeStyle=style.accent;ctx.lineWidth=3;ctx.lineCap='round';ctx.stroke();
    ctx.font='800 '+Math.round(size*1.22)+'px -apple-system,Arial,sans-serif';
    ctx.fillStyle='#fff';ctx.fillText(Math.max(1,Math.ceil(seconds)),0,1);
    ctx.restore();
  }
  return {draw,pitch,prepare,select,contact,shield,reset,change,impact,get padding(){return r*1.35},clear:()=>ctx.clearRect(0,0,w,h)};
}
