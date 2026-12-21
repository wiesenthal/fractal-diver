'use strict';
// A pair of overlapping zoom levels covers every allowed pointer position.
// Only the hidden level is painted, in strips. Blend the finished images
// at matching world coordinates, never the screen positions of old frames.
function splashView(renderer,canvas,w,h,z0){
  const aspect=w/h,phone=aspect<.9;
  const dpr=Math.min(devicePixelRatio||1,Math.sqrt(8500000/(w*h)),8192/Math.max(w,h));
  const width=Math.max(1,Math.round(w*dpr)),height=Math.max(1,Math.round(h*dpr));
  if(canvas.width!==width)canvas.width=width;
  if(canvas.height!==height)canvas.height=height;
  const reachX=phone?.26:.19,reachY=phone?.13:.24;
  const coverX=1.01+2*reachX,coverY=1.01+2*reachY;
  const x=.5+(phone?.03:.20)/coverX,y=.5+(phone?-.01:-.02)/coverY;
  const budget=renderer.software?1250000:24000000;
  const density=Math.min(1.4,Math.sqrt(budget/(width*height*coverX*coverY)),8192/Math.max(width*coverX,height*coverY));
  const W=Math.ceil(width*coverX*density),H=Math.ceil(height*coverY*density);
  const edge=Mandelbrot.camera(aspect);
  // The Tidal spiral is pinned to the repelling parameter z[26] = z[19].
  edge.x=-0x96b3fdbfef8e9ccaf9121d593f4d3966n;
  edge.y=0x7e340bd6836160a77f4cb04d6211eab1n;
  const target=renderer.splash({W,H,x,y,edge});
  const step=.36,fade=.20,base=z0-fade-.04;
  const layers=[{},{}];
  let prev;
  function level(i,rows){
    const layer=layers[i&1];
    if(layer.index!==i){
      layer.index=i;layer.start=0;
      layer.camera={...edge,z:base+step*i,span:edge.span*coverY,aspect:aspect*coverX/coverY};
    }
    if(layer.start<H){
      const end=Math.min(H,layer.start+rows);
      target.paint(i&1,layer.camera,layer.start,end);
      layer.start=end;
    }
    return 2**(layer.camera.z-z);
  }
  let z=z0;
  function draw(aimX,aimY,zoom){
    z=zoom;
    const cx=.5+(x-.5)*coverX+reachX*aimX,cy=.5+(y-.5)*coverY+reachY*aimY;
    const i=Math.floor((z-base)/step),t=(z-base-step*i)/fade;
    const s=level(i,H);
    let other=s,weight=0;
    if(t<1){
      other=level(i-1,H);
      weight=1-t*t*(3-2*t);
    }else if(prev&&prev.z!==z){
      const rows=Math.ceil(H*Math.max(renderer.software?.012:.04,Math.abs(z-prev.z)/.105));
      level(i+Math.sign(z-prev.z),rows);
    }
    const view={cx,cy,z,s,other,weight,slot:i&1,coverX,coverY};
    target.show(view,prev||view);
    prev=view;
  }
  return {draw,dispose:target.dispose};
}

// The fixed boundary orbit is shared by both levels. Near fine filaments
// integrate a rotated nine-sample grid. Smooth water only needs one sample.
function splashGPU(gl,program,orbit,coloring){
  const paint=program(`#version 300 es
    precision highp float;
    precision highp int;
    uniform highp sampler2D orbit;
    uniform vec2 origin,pixel;
    out vec4 color;
    ${coloring}
    vec3 sampleSet(vec2 p,out float distance2){
      vec2 v=p,d=vec2(pixel.y,0.);
      int j=1;
      distance2=0.;
      for(int n=1;n<368;n++){
        vec2 a=texelFetch(orbit,ivec2(j,0),0).xy;
        vec2 z=a+v;
        float r=dot(z,z);
        if(r>256.){
          float l=.5*log(r);
          distance2=r*l*l/max(1.e-28,dot(d,d));
          return clamp(palette(z,d,n),0.,1.);
        }
        if(r<dot(v,v)){v=z;a=vec2(0.);j=0;}
        v=cm(v,2.*a+v)+p;
        d=2.*cm(z,d)+vec2(pixel.y,0.);
        if((n&15)==0&&dot(d,d)>1.e24)d*=1.e-13;
        ++j;
      }
      return vec3(.0039,.012,.037);
    }
    void main(){
      vec2 p=(gl_FragCoord.xy-origin)*pixel;
      float dist;
      vec3 c=sampleSet(p,dist);
      if(dist<36.){
        vec3 sum=c*c;
        vec2 a=vec2(4.,1.),b=vec2(2.,-3.);
        for(int i=0;i<4;i++){
          vec3 u=sampleSet(p+pixel*a/9.,dist),v=sampleSet(p+pixel*b/9.,dist);
          sum+=u*u+v*v;
          a=vec2(-a.y,a.x);b=vec2(-b.y,b.x);
        }
        c=sqrt(sum/9.);
      }
      color=vec4(c,1.);
    }`);
  const blend=program(`#version 300 es
    precision highp float;
    uniform highp sampler2D current,prior;
    uniform vec2 anchor,origin,invCover,scales,screen,pan;
    uniform float weight,zoom;
    in vec2 uv;
    out vec4 color;
    vec3 filtered(highp sampler2D layer,vec2 offset,float scale,vec2 drift){
      vec2 f=invCover*scale;
      vec2 p=origin+offset*f;
      vec2 a=(vec2(.25,.125)+drift*.32)*f/screen;
      vec2 b=(vec2(-.125,.25)+drift*.10)*f/screen;
      vec3 center=.25*(texture(layer,p+a).rgb+texture(layer,p-a).rgb+
                  texture(layer,p+b).rgb+texture(layer,p-b).rgb);
      // Restore contrast lost to bilinear interpolation without sharpening
      // subpixel noise. Sample the same neighborhood throughout the blend.
      vec2 dx=vec2(1.2,0.)*f/screen,dy=vec2(0.,1.2)*f/screen;
      vec3 surround=.25*(texture(layer,p+dx).rgb+texture(layer,p-dx).rgb+
                         texture(layer,p+dy).rgb+texture(layer,p-dy).rgb);
      return center+.36*(center-surround);
    }
    void main(){
      vec2 d=uv-anchor;
      vec2 motion=(pan+zoom*d)*screen;
      // Integrate a short portion of the pixel's travel, centered on the
      // current pose. Bound the footprint even during a fast pointer sweep.
      motion*=min(.68,2.2/max(.001,length(motion)));
      vec3 c=filtered(current,d,scales.x,motion);
      if(weight>0.)c=mix(c,filtered(prior,d,scales.y,motion),weight);
      color=vec4(c,1.);
    }`);
  const T=gl.TEXTURE_2D,F=gl.FRAMEBUFFER;
  const loc=(p,name)=>gl.getUniformLocation(p,name);
  const pixel=loc(paint,'pixel'),origin=loc(paint,'origin'),u={};
  for(const name of ['anchor','origin','invCover','scales','screen','pan','weight','zoom','prior'])u[name]=loc(blend,name);
  return ({W,H,x,y,edge})=>{
    gl.bindTexture(T,orbit);
    gl.texSubImage2D(T,0,0,0,1024,4,gl.RG,gl.FLOAT,Mandelbrot.reference({...edge,z:21}).terms);
    const fb=gl.createFramebuffer();
    const images=[0,1].map(()=>{
      const image=gl.createTexture();
      gl.bindTexture(T,image);
      gl.texStorage2D(T,1,gl.RGBA8,W,H);
      gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(T,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(T,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(T,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      return image;
    });
    function render(slot,c,start,end){
      gl.bindFramebuffer(F,fb);
      gl.framebufferTexture2D(F,gl.COLOR_ATTACHMENT0,T,images[slot],0);
      gl.viewport(0,0,W,H);
      gl.enable(gl.SCISSOR_TEST);gl.scissor(0,start,W,end-start);
      gl.useProgram(paint);gl.bindTexture(T,orbit);
      const span=c.span*2**-c.z;
      gl.uniform2f(origin,x*W,(1-y)*H);
      gl.uniform2f(pixel,span*c.aspect/W,span/H);
      gl.drawArrays(gl.TRIANGLES,0,3);
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(F,null);
    }
    function show(v,prev){
      const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
      gl.viewport(0,0,w,h);
      gl.useProgram(blend);
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(T,images[1-v.slot]);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(T,images[v.slot]);
      gl.uniform1i(u.prior,1);
      gl.uniform2f(u.screen,w,h);
      gl.uniform2f(u.invCover,1/v.coverX,1/v.coverY);
      gl.uniform2f(u.origin,x,1-y);
      gl.uniform2f(u.anchor,v.cx,1-v.cy);
      gl.uniform2f(u.scales,v.s,v.other);
      gl.uniform1f(u.weight,v.weight);
      gl.uniform2f(u.pan,v.cx-prev.cx,prev.cy-v.cy);
      gl.uniform1f(u.zoom,1-2**(prev.z-v.z));
      gl.drawArrays(gl.TRIANGLES,0,3);
    }
    function dispose(){
      gl.deleteFramebuffer(fb);
      for(const t of images)gl.deleteTexture(t);
    }
    return {paint:render,show,dispose};
  };
}

function splashCPU(ctx,cpu,{W,H,x,y}){
  const layers=[0,1].map(()=>{
    const image=document.createElement('canvas');
    return {image,renderer:cpu(image)};
  });
  const {width,height}=ctx.canvas;
  function paint(slot,c,start,end){
    layers[slot].renderer.draw(c,W,H,false,{start,end,x,y});
  }
  function show(v){
    function copy(slot,s,alpha){
      const w=W*s/v.coverX,h=H*s/v.coverY;
      ctx.globalAlpha=alpha;
      ctx.drawImage(layers[slot].image,W*x-w*v.cx,H*y-h*v.cy,w,h,0,0,width,height);
    }
    copy(v.slot,v.s,1);
    if(v.weight)copy(1-v.slot,v.other,v.weight);
    ctx.globalAlpha=1;
  }
  function dispose(){for(const {image} of layers)image.width=image.height=0}
  return {paint,show,dispose};
}
