'use strict';
// Palette stops run from the open water to the fine bands at the boundary.
// The engine coordinates are projected with the model at every pitch.
const vehicles={
  spaceship:{name:'Spaceship',accent:'#64ffdf',trail:'#1ddfff',engine:[12,18,0],pitch:1,
    colors:[0x030815,0x022e5b,0x02a8c2,0x70ffd9,0xfff0a3,0xff5718,0x550b1b]},
  bug:{name:'Bug',accent:'#cdff66',trail:'#84f73f',engine:[6,18,0],pitch:.64,
    colors:[0x021514,0x05493f,0x18aa62,0xbcff5a,0xfff9b2,0xf29d29,0x661838]},
  dragon:{name:'Dragon',accent:'#ddb4ff',trail:'#ae62ff',engine:[9,12,0],pitch:.63,
    colors:[0x10051f,0x400c73,0x9946ea,0xf2a4ff,0xfff0b8,0xfc4e69,0x570a4a]},
  rocket:{name:'Rocket',accent:'#ffb477',trail:'#ff6633',engine:[0,21,0],pitch:.9,
    colors:[0x180919,0x6b1137,0xec4336,0xffab44,0xfffacd,0xe756b4,0x460e4d]},
  submarine:{name:'Submarine',accent:'#ffda6c',trail:'#35d7fa',engine:[0,27,0],pitch:.73,
    colors:[0x020e2a,0x00337c,0x0077bb,0x3dd6d6,0xffeb83,0xf29123,0x763619]},
  plane:{name:'Plane',accent:'#8ed9ff',trail:'#91caff',engine:[13,6,0],pitch:.77,
    colors:[0x070f28,0x1c3692,0x427df1,0x83e3ff,0xf9fcff,0xff8292,0x512173]},
  boat:{name:'Boat',accent:'#ff9dbe',trail:'#ff87ad',engine:[6,24,-1],pitch:.57,
    colors:[0x090c25,0x14355f,0x168fa6,0x8ee9e0,0xffdf9f,0xff6897,0x8f285d]}
};

function buildVehicle(kind,face,body){
  const white=0xf5fbff,steel=0xa9c8db,navy=0x0b1938,glass=0x075079,cyan=0x55efff;
  const sun=0xffd636,gold=0xef8812,red=0xf6282d;
  const sides=[-1,1];
  function oval(x,y,z,w,l,h,c){
    body(x,[[y-l,z,0,0],[y-l*.65,z,w*.76,h*.76,c],[y,z,w,h,c],
      [y+l*.65,z,w*.76,h*.76,c],[y+l,z,0,0,c]],10);
  }
  // A tapered spar in the local XY plane. The raised ridge catches light
  // from above even at the steep end of a dive.
  function spar(a,b,r,s,color){
    const dx=a[0]-b[0],dy=a[1]-b[1],len=Math.hypot(dx,dy)||1;
    const side=(p,d)=>[p[0]+d*dy/len,p[1]-d*dx/len,p[2]];
    const high=(p,d)=>[p[0],p[1],p[2]+d];
    for(const sign of sides)face(color,side(a,r*sign),side(b,s*sign),high(b,s),high(a,r));
  }
  if(kind==='bug'){
    const lime=0xbfff16,green=0x34c943;
    for(const sign of sides){
      const v=(x,y,z=0)=>[x*sign,y,z];
      for(const y of [-12,0,12]){
        const knee=v(22,y*.87,1);
        spar(v(9,y*.6),knee,3,2,green);
        spar(knee,v(y===0?32:25,y*1.9),2,1.2,0xffe77c);
      }
      spar(v(4,-18),v(13,-32),1.4,.8,white);
      oval(sign*13,-31,1,2,2,2,sun);
    }
    oval(0,-15,1,11,11,8,navy);
    oval(0,4,0,18,20,9,navy);
    for(const sign of sides){
      const x=sign*9;
      oval(sign*5,-20,7,2.9,3.5,2.7,white);
      oval(sign*5,-21,9,1.5,2,1,navy);
      body(x,[[-14,2,0,0],[-9,3,7,7,lime],[2,3,9,10,lime],[12,2,8,9,0x84ef10],[21,0,0,0,green]],12);
      for(const [y,z] of [[-5,12],[7,13]])oval(x,y,z,3.4,3.7,1.5,navy);
    }
  }else if(kind==='dragon'){
    const purple=0x9130e4,lilac=0xe69bff,scale=0x2ee399;
    for(const side of sides){
      const v=(x,y,z=0)=>[x*side,y,z];
      // Scalloped membranes between the long bones of each folded wing.
      const wrist=v(23,-19,6),root=v(5,-3,2);
      const edge=[v(34,-8,0),v(29,-3,1),v(33,10,0),v(24,8,2),v(25,20,-1),v(15,12,2),v(8,17,0),root];
      for(let i=0;i<edge.length-1;i++)face(i%2?purple:0xc65bff,wrist,edge[i],edge[i+1]);
      for(let i=0;i<7;i+=2)spar(wrist,edge[i],1.6,.65,lilac);
      spar(root,wrist,3,1.7,scale);
      spar(wrist,v(26,-25,6),2,0,sun);
      spar(v(5,-18,7),v(13,-10,10),3,0,sun);
    }
    body(0,[[-31,2,0,0],[-27,4,5,4,scale],[-20,5,9,7,scale],[-12,3,5,5,0x088784],
      [1,2,8,8,scale],[12,0,5,6,0x069980],[30,0,1,1,scale]],8);
    for(const side of sides)oval(side*5,-22,10,2.2,3,2,sun);
    for(let y=-10;y<19;y+=7)face(sun,[-3,y,9],[3,y,9],[0,y+6,13-y*.16]);
    face(lilac,[0,23,1],[-5,27,2],[0,34,2],[5,27,2]);
  }else if(kind==='rocket'){
    body(0,[[-36,0,0,0],[-24,0,8,8,red],[-17,0,11,11,red],[-15,0,11.3,11.3,gold],
      [7,0,11.5,11.5,white],[13,0,10,10,steel],[16,0,8,8,red],[19,0,6,6,navy],
      [22,0,8,8,steel],[22,0,0,0,0xffb119]],16);
    oval(0,-5,10,6.8,6.8,3,navy);
    oval(0,-5,12,5,5,3,0x18afff);
    oval(-1.6,-6.6,14.7,1.8,1.8,.5,white);
    for(const side of sides){
      const v=(x,y,z)=>[x*side,y,z];
      face(red,v(9,-5,0),v(21,13,1),v(21,25,0),v(8,14,1));
      face(0xff6345,v(10,-5,0),v(17,13,4),v(21,25,0),v(9,14,1));
    }
    face(red,[0,4,11],[-2,16,7],[0,23,13],[2,16,7]);
  }else if(kind==='submarine'){
    body(0,[[-32,0,0,0],[-29,0,9,8,sun],[-22,0,14,13,sun],
      [6,0,15,14,sun],[15,0,12,10,gold],[24,0,5,5,sun],[27,0,2,2,navy]],16);
    for(const side of sides){
      face(0xff9621,[side*10,-12,0],[side*24,-8,0],[side*22,0,0],[side*10,-3,0]);
      face(sun,[side*6,12,0],[side*16,24,2],[side*5,22,0]);
      oval(side*6,-20,11,4.8,5,3,navy);
      oval(side*6,-21,13,3,3,2,cyan);
      oval(side*5,27,0,5,2,2,gold);
    }
    oval(0,-2,13,7,11,5,navy);
    oval(0,-2,15,5.3,9,5,sun);
    body(0,[[-11,23,3,3],[-7,23,3,3,glass],[0,20,3,3,steel],[2,17,2,2,navy]],8);
    face(sun,[0,10,8],[0,19,14],[0,23,3]);
  }else if(kind==='plane'){
    for(const side of sides){
      const v=(x,y,z=0)=>[x*side,y,z];
      face(white,v(3,-13),v(33,-2,3),v(33,5,3),v(3,5));
      face(0x3387fe,v(3,2,1),v(33,3,4),v(33,6,4),v(3,6,1));
      face(red,v(29,-3,4),v(33,-2,5),v(33,6,5),v(29,5,4));
      face(white,v(3,15),v(15,23,1),v(15,28,1),v(3,24));
      body(side*13,[[-12,0,0,0],[-10,0,3,3,navy],[4,0,3,3,steel],[6,0,2,2,glass]],8);
    }
    body(0,[[-35,0,0,0],[-29,0,5,4,white],[-20,0,6,6,white],[9,0,6,6,white],[27,0,2.3,2,steel],[29,0,0,0,white]],10);
    oval(0,-21,5,5.5,4.5,2.6,glass);
    face(0x147aff,[0,6,6],[-2,26,2],[0,28,14],[2,26,2]);
    face(red,[0,21,11],[-1,28,12],[1,28,12]);
  }else if(kind==='boat'){
    body(0,[[-36,0,0,0],[-16,0,12,5,white],[-3,0,15,6,white],[19,0,14,5,white],
      [24,0,12,4,0xff6278],[24,0,0,0,navy]],8);
    face(0xf25947,[0,-31,3],[-10,-9,6],[10,-9,6]);
    face(white,[0,-28,4],[-2,-9,7],[2,-9,7]);
    body(0,[[-13,6,0,0],[-9,7,10,3,glass],[-3,8,11,5,0x1695b8],[5,8,10,5,white],[14,6,10,2,navy],[17,5,10,1,0xff9966]],8);
    for(const side of sides){
      face(0xff415d,[side*11,-9,6],[side*15,-3,4],[side*13,23,4],[side*10,19,6]);
      oval(side*5,10,8,3.5,3,1.5,0xffdfbb);
      oval(side*6,23,1,3.7,5,3,steel);
    }
  }
}

// Use the same projected mesh for the selector, the replay button and flight.
// Keep full pose caches only for the current selection.
function vehiclePicker(display,initial,select,refresh){
  const $=id=>document.getElementById(id);
  const dialog=$('rides'),button=$('chooseRide'),list=$('rideList'),replay=$('showRocket');
  let current=initial;
  function thumbnail(canvas,image){
    const ctx=canvas.getContext('2d');
    ctx.clearRect(0,0,160,160);ctx.drawImage(image,0,0);
  }
  function update(){
    const {name,accent,trail}=vehicles[current];
    const root=document.documentElement.style;
    root.setProperty('--mint',accent);root.setProperty('--trail',trail);
    document.body.dataset.vehicle=current;
    const colors=current==='spaceship'?['#89ffe3','#48fada','#1bdbcb']:[accent,accent,trail];
    document.querySelectorAll('#aqua stop').forEach((stop,i)=>stop.setAttribute('stop-color',colors[i]));
    button.querySelector('span').textContent=name;
    button.setAttribute('aria-label','Choose a vehicle. Current selection is '+name);
    replay.querySelector('span').textContent=current==='spaceship'?'Ship':name;
    replay.title='Show '+current;
    replay.setAttribute('aria-label',replay.title);
    for(const parent of [button,replay])thumbnail(parent.querySelector('canvas'),display.preview());
    for(const item of list.children)item.setAttribute('aria-pressed',String(item.dataset.id===current));
  }
  function fill(){
    for(const [id,{name,accent,colors}] of Object.entries(vehicles)){
      const option=document.createElement('button'),image=document.createElement('canvas');
      option.dataset.id=id;option.style.setProperty('--tone',accent);
      option.style.setProperty('--ramp','linear-gradient(to right,'+colors.slice(1).map(c=>'#'+c.toString(16).padStart(6,'0')).join(',')+')');
      image.width=image.height=160;
      thumbnail(image,id===current?display.preview():rocketModel(id)(12,false).image);
      option.append(image,name);
      option.onclick=()=>{
        if(current!==id){
          current=id;display.select(id);select(id);update();
        }
        dialog.close();
      };
      list.appendChild(option);
    }
    update();
  }
  button.onclick=event=>{
    if(!list.children.length)fill();
    dialog.showModal();
    if(!event.detail)list.querySelector('[aria-pressed=true]').focus();
  };
  $('closeRides').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{
    if(e.target===dialog){
      const box=dialog.getBoundingClientRect();
      if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dialog.close();
    }
  });
  dialog.addEventListener('close',refresh);
  update();
}
