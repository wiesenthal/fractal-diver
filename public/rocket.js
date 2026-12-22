'use strict';
// The ship points down -Y with its canopy facing +Z. Revolved sections
// describe the cockpit, fuselage and two recessed engines in model space.
function rocketModel(kind='bug',preview=false){
  const spec=vehicles[kind];
  const triangles=[],cache=new Map();
  const ice=0xe2faff,alloy=0x91c9de,teal=0x0cbac4,glass=0x033148,ink=0x021122;
  const glow=0x48ffed,hot=0xf4ffff;
  function face(material,a,b,c,d){
    triangles.push([a,b,c,material]);
    if(d)triangles.push([a,c,d,material]);
  }
  function body(cx,sections,sides){
    let last;
    for(const [y,z,w,h,color] of sections){
      const ring=[];
      for(let i=0;i<sides;i++){
        const t=2*Math.PI*i/sides;
        ring.push([cx+w*Math.sin(t),y,z+h*Math.cos(t)]);
      }
      if(last)for(let i=0;i<sides;i++){
        const j=(i+1)%sides;
        face(color,last[i],last[j],ring[j],ring[i]);
      }
      last=ring;
    }
  }
  if(kind!=='spaceship')buildVehicle(kind,face,body);
  else{
    body(0,[[-36,0,0,0],[-10,0,8,6,ice],[6,0,10,8,ice],[14,0,7,6,alloy],[17,0,3,3,teal],[17,0,0,0,ink]],8);
    body(0,[[-22,3,0,0],[-8,5,4.4,5,glass],[1,6,5.7,6,glass],[7,6,4,4,glass],[10,6,0,0,teal]],8);
    face(glow,[0,-17,7],[-2,-4,10.6],[0,2,12.5],[1,-3,11.5]);
    for(const side of [-1,1]){
      const v=(x,y,z)=>[side*x,y,z];
      const root=v(5,-18,0),tip=v(30,19,-2),tail=v(30,26,-2),aft=v(6,13,0);
      const ridge=v(16,8,3),base=v(12,11,-4);
      face(ice,root,tip,ridge);face(alloy,ridge,tip,tail);
      face(teal,ridge,tail,aft);face(ice,root,ridge,aft);
      face(alloy,root,base,tip);face(ink,base,tail,tip);face(glass,aft,tail,base);
      face(ice,tail,tip,v(30,14,5),v(30,21,6));
      face(glow,v(29.8,19,5.7),v(29.8,14,5),v(29.8,17,1),v(29.8,22,1));
      // Swept dorsal fins and a pair of annular nozzles.
      face(ice,v(11,-5,3),v(16,12,12),v(16,16,11),v(13,13,4));
      face(teal,v(13,13,4),v(16,16,11),v(14,17,3));
      body(12*side,[[-9,0,0,0],[5,0,5.6,5.4,ice],[12,0,6,6,alloy],
        [15,0,5.5,5.5,glass],[18,0,5.8,5.8,ink],[18,0,4.6,4.6,alloy],
        [17,0,3.8,3.8,teal],[17.1,0,3,3,glow],[17.1,0,0,0,hot]],12);
    }
  }

  // Rasterize each distinct pitch once into a small depth buffer. The alpha
  // mask before outlining also gives us the exact projected collision shape.
  const size=preview?320:160,half=size/2,scale=half/40;
  const bank=preview?(spec.previewBank??-.52):0,sb=Math.sin(bank),cb=Math.cos(bank);
  const depth=new Float32Array(size*size);
  const frame=new ImageData(size,size),pixels=new Uint32Array(frame.data.buffer);
  function render(pitch,warning){
    const key=pitch+(warning?100:0);
    if(cache.has(key))return cache.get(key);
    const theta=pitch*spec.pitch*Math.PI/180,cs=Math.cos(theta),sn=Math.sin(theta);
    function project([x,y,z]){
      const height=z*cb-x*sb;
      const depth=y*sn+height*cs,k=155/(155-depth);
      return [half+scale*k*(x*cb+z*sb),half+scale*k*(y*cs-height*sn),k];
    }
    const image=document.createElement('canvas');
    image.width=image.height=size;
    const ctx=image.getContext('2d');
    depth.fill(0);pixels.fill(0);
    for(const [va,vb,vc,color] of triangles){
      const [x,y,z]=project(va),[x1,y1,z1]=project(vb),[x2,y2,z2]=project(vc);
      const ax=x1-x,ay=y1-y,bx=x2-x,by=y2-y,area=ax*by-ay*bx;
      if(Math.abs(area)<.001)continue;
      // One lighting calculation per facet, independent of the render loop.
      // A cold rim light separates the underside from the black interior.
      const nx=(ay*(z2-z)-by*(z1-z))*155*scale/area,ny=(bx*(z1-z)-ax*(z2-z))*155*scale/area;
      const nz=1/Math.hypot(nx,ny,1);
      const keyLight=Math.max(0,(.61-.62*nx-.49*ny)*nz);
      const rim=Math.max(0,(.89*nx+.44*ny+.08)*nz)**3;
      const shine=Math.max(0,(.897-.346*nx-.273*ny)*nz)**32;
      const lit=color===glow||color===hot?1:.36+.87*keyLight+.53*rim;
      let red=(color>>16)*lit+shine*105+rim*16;
      let green=((color>>8)&255)*lit+shine*122+rim*48;
      let blue=(color&255)*lit+shine*134+rim*93;
      if(warning){
        red=Math.min(255,green*1.7+15);
        green=color===hot?210:green*.21;blue*=.26;
      }
      const rgb=0xff000000|(Math.min(255,blue)<<16)|(Math.min(255,green)<<8)|Math.min(255,red);
      const xlo=Math.max(0,Math.floor(Math.min(x,x1,x2))),xhi=Math.min(size,Math.max(x,x1,x2));
      const ylo=Math.max(0,Math.floor(Math.min(y,y1,y2))),yhi=Math.min(size,Math.max(y,y1,y2));
      for(let j=ylo;j<yhi;j++)for(let i=xlo;i<xhi;i++){
        const u=((i+.5-x)*by-(j+.5-y)*bx)/area;
        const v=((j+.5-y)*ax-(i+.5-x)*ay)/area;
        if(u<0||v<0||u+v>1)continue;
        const d=z+u*(z1-z)+v*(z2-z),at=j*size+i;
        if(d>depth[at]){depth[at]=d;pixels[at]=rgb}
      }
    }
    const mask=[];
    for(let j=0;j<size;j++)for(let i=0;i<size;i++){
      const at=j*size+i;
      if(!depth[at])continue;
      const border=!depth[at-1]||!depth[at+1]||!depth[at-size]||!depth[at+size];
      if(border){
        for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){
          const k=at+dx+dy*size;
          if(!depth[k]&&dx*dx+dy*dy<=(preview?4:8))pixels[k]=warning?0xff160423:0xff1b0c06;
        }
      }
      if(!preview&&((border&&(i%3===0||j%3===0))||(i%5===0&&j%5===0)))mask.push((i+.5-half)/scale,(j+.5-half)/scale);
    }
    ctx.putImageData(frame,0,0);
    const [x,y]=project(spec.engine);
    const pose={image,mask,engineX:(x-half)/scale,engineY:(y-half)/scale,cs,sn};
    cache.set(key,pose);
    return pose;
  }
  return render;
}
