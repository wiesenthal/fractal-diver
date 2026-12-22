'use strict';
// Palette stops run from the open water to the fine bands at the boundary.
// The engine coordinates are projected with the model at every pitch.
const vehicles={
  bug:{name:'Bug',accent:'#c5ff72',trail:'#74f882',engine:[5,20,0],pitch:.89,
    colors:[0x021514,0x05493f,0x18aa62,0xbcff5a,0xfff9b2,0xf29d29,0x661838]},
  spaceship:{name:'Spaceship',accent:'#64ffdf',trail:'#1ddfff',engine:[12,18,0],pitch:1,
    colors:[0x030815,0x022e5b,0x02a8c2,0x70ffd9,0xfff0a3,0xff5718,0x550b1b]},
  dragon:{name:'Dragon',accent:'#ddb4ff',trail:'#ae62ff',engine:[9,12,0],pitch:.84,
    colors:[0x10051f,0x400c73,0x9946ea,0xf2a4ff,0xfff0b8,0xfc4e69,0x570a4a]},
  rocket:{name:'Rocket',accent:'#ffb477',trail:'#ff6633',engine:[0,25,0],pitch:.95,
    colors:[0x180919,0x6b1137,0xec4336,0xffab44,0xfffacd,0xe756b4,0x460e4d]},
  submarine:{name:'Submarine',accent:'#ffda6c',trail:'#35d7fa',engine:[0,29,0],pitch:.88,
    colors:[0x020e2a,0x00337c,0x0077bb,0x3dd6d6,0xffeb83,0xf29123,0x763619]},
  plane:{name:'Plane',accent:'#8ed9ff',trail:'#91caff',engine:[8,19,0],pitch:.9,
    colors:[0x070f28,0x1c3692,0x427df1,0x83e3ff,0xf9fcff,0xff8292,0x512173]},
  boat:{name:'Pirate Ship',accent:'#ffdb89',trail:'#ff7556',engine:[8,23,-3],pitch:.94,previewBank:-.95,
    colors:[0x031026,0x073852,0x058999,0xffdb89,0xfff3cb,0xf03d26,0x580d20]}
};

function buildVehicle(kind,face,body){
  const pearl=0xe3eff4,steel=0x87a2bd,titanium=0x405774,ink=0x071126,glass=0x0e4361;
  const ice=0x87efff,hot=0xf4ffff,amber=0xffb532;
  const both=make=>{
    for(const s of [-1,1])make((x,y,z=0)=>[s*x,y,z],s);
  };
  // A pair of lit facets meeting along a ridge. Tapered ends give the
  // insect's legs and the dragon's wing bones a sharp silhouette.
  function spar(a,b,r,t,color){
    const dx=a[0]-b[0],dy=a[1]-b[1],len=Math.hypot(dx,dy)||1;
    const side=(p,d)=>[p[0]+d*dy/len,p[1]-d*dx/len,p[2]];
    const top=(p,d)=>[p[0],p[1],p[2]+d];
    for(const sign of [-1,1])face(color,side(a,r*sign),side(b,t*sign),top(b,t),top(a,r));
  }
  function nozzle(x,y,r){
    body(x,[[y-5,0,r*.93,r*.93],[y-2,0,r,r,titanium],[y,0,r,r,ink],
      [y,0,r*.8,r*.8,steel],[y-.5,0,r*.62,r*.62,ink],[y-.5,0,0,0,hot]],12);
  }
  if(kind==='bug'){
    // Folded scarab wings over a segmented, dark emerald carapace.
    const shell=0x63c54c,lime=0xc7ff63,edge=0xeaffe3,emerald=0x097963,carbon=0x092e35;
    body(0,[[-25,0,0,0],[-21,1,7,4,carbon],[-16,2,9,6,carbon],[-14,1,10,6,lime],
      [-9,1,14,9,emerald],[-6,0,14,9,carbon],[-5,0,14,9,lime],
      [5,0,15,9,ink],[15,0,11,6,carbon],[22,0,4,3,ink],[24,0,0,0,lime]],10);
    both(v=>{
      for(const [y,x,k,tip,ty] of [[-9,19,-16,26,-26],[-2,23,-1,33,5],[9,21,12,25,26]]){
        const knee=v(x,k,1),elbow=v(x-3,k+(ty-k)*.43,0);
        spar(v(9,y,0),knee,3,1.9,emerald);
        spar(knee,elbow,2.3,1.6,lime);spar(elbow,v(tip,ty,-3),1.8,.18,edge);
      }
      const jaw=v(8,-24,3);
      spar(v(4,-19,2),jaw,2.6,1.6,emerald);
      spar(jaw,v(4,-32,5),1.6,0,lime);
      spar(v(7,-17,4),v(16,-29,2),.94,.3,edge);
      face(lime,v(2,-18,7),v(8,-21,4),v(7,-16,6));
      face(edge,v(0,-14,8),v(8,-14,6),v(13,-8,5),v(0,-12,9));
      const top=v(.9,-5,10),shoulder=v(13,-7,5),spine=v(6,5,13);
      const lip=v(17,4,3),wing=v(12,17,4),tail=v(1,23,2);
      face(lime,top,shoulder,spine);
      face(shell,spine,shoulder,lip);
      face(emerald,spine,lip,wing);
      face(shell,top,spine,tail);
      face(emerald,spine,wing,tail);
      face(carbon,shoulder,lip,v(12,14,-3),v(9,-6,-4));
      face(carbon,lip,wing,v(12,14,-3));
      spar(shoulder,lip,1.45,.9,lime);spar(lip,wing,.9,.45,lime);
      spar(top,v(1,6,10),.9,.55,edge);spar(v(1,6,10),tail,.55,0,lime);
      for(const t of [0,1,2]){
        const y=5+t*3.1;
        face(lime,v(5,y,13-t*2),v(12-t,y-3,8-t),v(5,y+1.5,12-t*2));
      }
    });
  }else if(kind==='dragon'){
    const dusk=0x391459,amethyst=0x8341ce,veil=0xba80fb,crest=0xffdc95;
    // Swept wings, with separate ridges, webbing and hooked tips.
    both(v=>{
      const wrist=v(21,-20,9),root=v(4,-8,3);
      const fan=[v(34,-5,1),v(30,-4,3),v(33,11,-1),v(24,7,2),v(24,21,0),v(15,13,2),v(7,17,-2),root];
      for(let i=0;i<fan.length-1;i++)face(i%2?amethyst:dusk,wrist,fan[i],fan[i+1]);
      for(let i=0;i<=6;i+=2){
        const p=fan[i];
        spar(wrist,p,1.7,.35,veil);
        spar(p,v(Math.abs(p[0])+1,p[1]+4,p[2]-1),.9,0,crest);
      }
      spar(root,wrist,3,1.6,veil);spar(wrist,v(25,-26,10),1.7,0,crest);
      spar(v(4,-21,7),v(13,-11,14),3,0,crest);
      spar(v(4,-17,5),v(12,-9,6),2.5,0,veil);
      spar(v(5,6,3),v(12,13,0),2.3,1.6,amethyst);
      spar(v(12,13,0),v(11,20,2),1.6,.2,crest);
    });
    body(0,[[-32,2,0,0],[-29,4,3,3,veil],[-23,4,5,4,dusk],[-20,6,8,6,amethyst],[-14,3,4,5,dusk],
      [-4,3,7,7,veil],[6,1,7,6,amethyst],[15,0,4,4,dusk],[28,-2,1,1,veil]],8);
    both(v=>{
      face(amber,v(2,-22,10),v(7,-24,8),v(6,-20,11));
      face(veil,v(0,24,1),v(5,26,0),v(0,33,-2));
    });
    for(let i=0;i<7;i++){
      const y=i*5-13,z=10-Math.abs(i-2)*1.6;
      face(crest,[-2.7,y,z],[2.7,y,z],[0,y+7,z+5]);
      face(veil,[-2.7,y,z],[0,y+7,z+5],[0,y+4,z-3]);
    }
  }else if(kind==='rocket'){
    const copper=0xfe7438,oxide=0x912f23,foil=0xffc490;
    body(0,[[-36,0,0,0],[-25,0,5,5,pearl],[-16,0,8,8,pearl],[-13,0,8.5,8.5,copper],
      [-11,0,8.5,8.5,ink],[4,0,8.5,8.5,pearl],[6,0,8.6,8.6,steel],[14,0,8,8,copper],
      [17,0,8,8,oxide],[20,0,6,6,ink],[24,0,7,7,steel]],12);
    body(0,[[-23,5,0,0],[-15,7,3,2,ink],[-5,8,4,3,glass],[0,8,3,2,ink],[4,8,0,0,foil]],8);
    both((v,s)=>{
      const foot=v(7,14,3),tip=v(19,23,0),elbow=v(18,13,1);
      face(oxide,v(7,-5,0),elbow,tip,foot);
      face(copper,v(7,-5,1),v(15,12,5),tip,foot);
      spar(v(7,-5,2),elbow,1.1,.6,foil);
      body(12*s,[[-3,0,0,0],[6,0,3,3,pearl],[16,0,3,3,steel],[19,0,2,2,ink]],8);
      spar(v(5,6,7),v(5,15,6.8),.9,.9,foil);
    });
    face(copper,[0,3,9],[-2,14,8],[0,22,15],[2,14,8]);
    nozzle(0,25,7);
  }else if(kind==='submarine'){
    const brass=0xe79516,yellow=0xffd15b,graphite=0x182e47;
    body(0,[[-33,0,0,0],[-31,0,7,6,graphite],[-27,0,11,9,titanium],
      [-25,0,12,10,yellow],[-22,0,13,11,ink],[-17,0,13,11,brass],
      [5,0,13,11,yellow],[8,0,12,11,brass],[10,0,12,10,graphite],
      [17,0,9,7,titanium],[23,0,5,4,ink],[28,0,3,3,steel]],14);
    both(v=>{
      face(graphite,v(10,-14),v(24,-8,1),v(22,-4),v(11,-5));
      spar(v(11,-14),v(24,-8,1),1.7,.8,yellow);
      face(brass,v(6,12),v(16,22,1),v(15,24),v(4,22));
      spar(v(11,-15,6),v(11,4,6),1.5,1.3,graphite);
      for(let i=0;i<3;i++)spar(v(6,9+i*2,9-i*.6),v(10,9+i*2,6-i*.9),.8,.7,ink);
    });
    body(0,[[-17,11,0,0],[-11,13,4.8,5,glass],[-8,14,5,5,graphite],
      [2,14,4.5,5,steel],[6,10,3,3,graphite],[9,9,0,0,ink]],8);
    spar([-1,-6,17],[-1,-7,24],1.7,1.4,yellow);
    body(-1,[[-12,24,2,2],[-11,24,2,2,ice],[-7,24,2,2,graphite]],8);
    face(yellow,[0,12,7],[-1,21,5],[0,26,14],[1,21,5]);
    body(0,[[26,0,6,6],[29,0,6,6,brass],[29,0,4.5,4.5,yellow],[28,0,0,0,ink]],10);
  }else if(kind==='plane'){
    const cobalt=0x236bc8;
    both((v,s)=>{
      const nose=v(4,-17),tip=v(32,10,1),tail=v(31,15,2),root=v(4,10),ridge=v(11,2,4);
      face(pearl,nose,tip,ridge);face(steel,ridge,tip,tail,root);
      face(titanium,root,ridge,nose);
      spar(v(6,-14,1),v(31,10,1.5),.9,.65,ice);
      face(cobalt,v(23,3,3),v(32,10,2),v(31,15,3),v(27,14,3));
      face(pearl,v(4,12,0),v(17,23,2),v(16,27,1),v(4,22,1));
      body(8*s,[[-9,0,0,0],[-7,0,4,4,ink],[6,0,4.3,4.3,steel],[15,0,4,4,titanium]],8);
      nozzle(8*s,19,3.9);
      face(cobalt,v(7,4,4),v(12,16,13),v(12,21,13),v(8,16,4));
      spar(v(12,16,13),v(12,21,13),1,.5,ice);
    });
    body(0,[[-36,0,0,0],[-27,0,3,3,steel],[-18,0,5,5,pearl],[-3,0,6,6,pearl],
      [14,0,4,4,steel],[24,0,0,0,titanium]],10);
    body(0,[[-25,3,0,0],[-18,5,3.5,3,glass],[-13,5,4,4,ink],[-11,5,4,4,ice],
      [-4,5,3,3,glass],[1,5,0,0,cobalt]],8);
  }else if(kind==='boat'){
    const oak=0x984323,deck=0xcc7536,keel=0x411b19,gold=0xffc456,bone=0xfff1c8;
    const tar=0x080f1c,fold=0x263953,scarlet=0xe42025;
    // The high stern and its gold-framed windows come into view at speed.
    const hull=[[-29,0,2],[-17,11,1],[0,16,0],[14,15,1],[21,14,4],[26,13,5]];
    both(v=>{
      for(let i=1;i<hull.length;i++){
        const [y,w,z]=hull[i-1],[Y,W,Z]=hull[i];
        face(keel,v(w,y,z),v(W,Y,Z),v(W*.7,Y,-7),v(w*.7,y,-7));
        face(i%2?deck:oak,v(0,y,z),v(w,y,z),v(W,Y,Z),v(0,Y,Z));
        spar(v(w,y,z),v(W,Y,Z),1.3,1.3,gold);
        spar(v(w*.85,y,-3),v(W*.85,Y,-3),1,1,amber);
      }
      face(keel,v(0,26,5),v(13,26,5),v(9,26,-7),v(0,26,-8));
      face(tar,v(0,26.2,3),v(12,26.2,3),v(10,26.2,-3),v(0,26.2,-3));
      for(const x of [1,6])face(gold,v(x,26.5,2),v(x+3,26.5,2),v(x+3,26.5,-2),v(x,26.5,-2));
      spar(v(0,26,5),v(13,26,5),1.4,1.4,gold);
      spar(v(0,26,-4),v(10,26,-4),1,1,gold);
      spar(v(0,16,3),v(14,16,3),1.4,1.4,gold);
      face(keel,v(0,18,4),v(12,18,4),v(12,24,5),v(0,24,5));
      for(const x of [1,6])face(amber,v(x,20,5),v(x+3,20,5),v(x+3,23,6),v(x,23,6));
      for(const y of [-12,-4,4,12])spar(v(12,y),v(18,y,-1),1.8,1.1,tar);
      spar(v(11,20,5),v(12,26,6),1.5,1.7,scarlet);
      spar(v(10,25,6),v(11,25,8),1.6,1,bone);
      spar(v(0,-34,6),v(13,-23,19),.5,.4,bone);
      spar(v(13,-23,19),v(22,-5,19),.5,.5,gold);
      spar(v(22,-5,19),v(13,22,5),.65,.45,bone);
    });
    spar([0,-24,2],[0,-35,6],1.8,.6,bone);
    // Square sails are raked forward so their faces read even from overhead.
    function sail(y,z,w,h){
      both(v=>{
        const a=v(0,y,z),b=v(w*.56,y,z),c=v(w*.93,y,z);
        const d=v(w,y+h+2,z-h-1),e=v(w*.55,y+h,z-h),f=v(0,y+h,z-h);
        const crease=v(w*.72,y+h*.46-2,z-h*.46+1),hem=v(w*.81,y+h*.4,z-h*.5);
        face(tar,a,b,e,f);face(fold,b,c,crease);face(ink,b,crease,e);
        face(tar,c,hem,crease);face(fold,hem,d,crease);face(titanium,d,e,crease);
        spar(a,v(w+1,y,z),1.2,.8,gold);
        spar(c,hem,1,.65,bone);spar(hem,d,.65,1,bone);
        spar(f,e,.85,.7,gold);spar(e,d,.7,.9,gold);
      });
    }
    sail(-23,19,16,12);
    sail(-5,19,22,16);
    // The skull and crossed bones sit on the mainsail in model space.
    both(v=>{
      const flag=(x,y,lift=.5)=>v(x,y+.8,14-y+lift-.8);
      face(hot,flag(0,-5.6),flag(4,-5.6),flag(7,-3.3),flag(0,-3.3));
      face(hot,flag(0,-3.3),flag(7,-3.3),flag(6.6,.7),flag(0,2.5));
      face(hot,flag(0,0),flag(4,0),flag(3.7,4),flag(0,4));
      face(tar,flag(.9,-1.8,1),flag(5.3,-3,1),flag(4.5,.2,1),flag(1.6,.7,1));
      face(tar,flag(0,.6,1),flag(1.2,2.4,1),flag(0,2.4,1));
      face(hot,flag(9,3),flag(9,5),flag(-9,10),flag(-9,8));
      for(const y of [4,9])face(hot,flag(8,y),flag(10,y-1.6),flag(11,y),flag(10,y+1.6));
    });
    // A forked pennant at the masthead.
    spar([0,-5,17],[0,-9,28],1.4,.8,gold);
    face(scarlet,[0,-9,28],[9,-10,29],[10,-6,24],[0,-6,23]);
    face(0xff3b27,[9,-10,29],[19,-8,28],[14,-6,25],[10,-6,24]);
    face(scarlet,[10,-6,24],[14,-6,25],[19,-3,22]);
  }
}

// Use the same projected mesh for the selector, the replay button and flight.
// Keep full pose caches only for the current selection.
function vehiclePicker(display,initial,select,refresh){
  const $=id=>document.getElementById(id);
  const dialog=$('rides'),button=$('chooseRide'),list=$('rideList'),replay=$('showRocket');
  let current=initial;
  const icons=new Map();
  function thumbnail(canvas,id){
    if(!icons.has(id)){
      const image=rocketModel(id,true)(23,false).image;
      const icon=canvas.cloneNode();
      const ctx=icon.getContext('2d');
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(image,0,0,160,160);
      icons.set(id,icon);
    }
    const ctx=canvas.getContext('2d');
    ctx.clearRect(0,0,160,160);
    ctx.drawImage(icons.get(id),0,0);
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
    replay.title='Show '+name.toLowerCase();
    replay.setAttribute('aria-label',replay.title);
    for(const parent of [button,replay])thumbnail(parent.querySelector('canvas'),current);
    for(const item of list.children)item.setAttribute('aria-pressed',String(item.dataset.id===current));
  }
  function fill(){
    for(const [id,{name,accent,colors}] of Object.entries(vehicles)){
      const option=document.createElement('button'),image=document.createElement('canvas');
      option.dataset.id=id;option.style.setProperty('--tone',accent);
      option.style.setProperty('--ramp','linear-gradient(to right,'+colors.slice(1).map(c=>'#'+c.toString(16).padStart(6,'0')).join(',')+')');
      image.width=image.height=160;
      thumbnail(image,id);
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
