'use strict';
// The camera lives in fixed point. Each sample records the actual center,
// so rewind never needs to guess which branch the player followed.
const Mandelbrot=(()=>{
  const cap=(x,a,b)=>Math.max(a,Math.min(b,x));
  const whole=new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
  const powers='⁰¹²³⁴⁵⁶⁷⁸⁹';
  function zoomText(z){
    // Work in log space for large multipliers, including zooms beyond 2^1024.
    const log=z*Math.LOG10E*Math.LN2;
    if(log>=6){
      let exponent=Math.floor(log);
      let leading=+(10**(log-exponent)).toFixed(3);
      if(leading===10){leading=1;exponent++}
      return leading+' × 10'+String(exponent).replace(/\d/g,d=>powers[d]);
    }
    const zoom=2**z;
    if(zoom>=1000)return whole.format(zoom)+'×';
    return +(zoom.toFixed(zoom<2?3:zoom<100?2:1))+'×';
  }
  function camera(aspect){
    return {z:0,x:-7n*(1n<<128n)/10n,y:0n,bits:128,aspect,span:Math.max(2.45,3.55/aspect)};
  }
  function advance(c,dz,ax,ay){
    const bits=Math.max(c.bits,Math.ceil((c.z+92)/64)*64),shift=BigInt(bits-c.bits);
    const e=Math.floor(c.z),stride=BigInt(bits-e-48);
    const dx=-Math.expm1(-dz*Math.LN2)*c.span*2**(48+e-c.z);
    c.x=(c.x<<shift)+(BigInt(Math.round(dx*ax*c.aspect))<<stride);
    c.y=(c.y<<shift)-(BigInt(Math.round(dx*ay))<<stride);
    c.bits=bits;c.z+=dz;
  }
  // Translate before zooming. The render and the swept collision test use
  // the same screen displacement, including at very high magnification.
  function pan(c,x,y){
    const e=Math.floor(c.z),scale=c.span*2**(48+e-c.z);
    const shift=BigInt(c.bits-e-48);
    c.x+=BigInt(Math.round(x*c.aspect*scale))<<shift;
    c.y-=BigInt(Math.round(y*scale))<<shift;
  }
  // A single zoom about a fixed point, independent of the route flown.
  // Interpolate centers by the change in visible span, not elapsed time.
  function pullback(from,home,t){
    if(t<=0)return from;
    if(t>=1||from.z===0)return home;
    const z=from.z*(1-t),e=Math.floor(z);
    // Factor out 2^-e before converting the fraction to fixed point. This
    // keeps the camera steady even when the visible span underflows a double.
    const fraction=2**(e-z)*Math.expm1((z-from.z)*Math.LN2)/Math.expm1(-from.z*Math.LN2);
    const weight=BigInt(Math.round(fraction*2**52)),shift=BigInt(e+52);
    const align=BigInt(from.bits-home.bits);
    const blend=(a,b)=>a+((((b<<align)-a)*weight)>>shift);
    return {...home,z,bits:from.bits,x:blend(from.x,home.x),y:blend(from.y,home.y)};
  }
  function scaled(n,bits){
    if(bits>950)return Number(n>>BigInt(bits-120))*2**-120;
    return Number(n)*2**-bits;
  }
  const bound=z=>Math.min(3000,144+Math.floor(z/3)*32);
  let lastReference;
  function reference(c){
    if(lastReference&&lastReference.x===c.x&&lastReference.y===c.y&&
       lastReference.z===c.z&&lastReference.bits===c.bits)return lastReference.orbit;
    const orbit=calculate(c);
    lastReference={x:c.x,y:c.y,z:c.z,bits:c.bits,orbit};
    return orbit;
  }
  function calculate(c){
    const limit=bound(c.z),E=Math.floor(c.z),b=BigInt(c.bits),unit=1n<<b;
    const terms=new Float32Array(2*4096);
    let x=0n,y=0n,d=1,e=0,k=-E,first=1,last=0,sx=1,sy=0,pow=k;
    let linear=true;
    for(let i=0;i<=limit;i++){
      const a=scaled(x,c.bits),v=scaled(y,c.bits);
      terms[2*i]=a;terms[2*i+1]=v;last=i;
      if(a*a+v*v>=256) break;
      // Skip the prefix only while the full view fits in the linear
      // neighborhood of every reference term seen so far.
      if(i&&linear){
        const w=Math.max(Math.abs(d),Math.abs(e));
        if(w>1048576){d*=2**-20;e*=2**-20;k+=20}
        first=i;sx=d;sy=e;pow=k;
        const step=Math.max(Math.abs(d),Math.abs(e))*2**Math.max(-1022,k);
        linear=step*16<1e-7*Math.min(1,Math.abs(a)+Math.abs(v));
        const t=2*(a*d-v*e)+2**(-E-k);
        e=2*(a*e+v*d);d=t;
      }
      if(i===limit)break;
      const nx=((x*x-y*y)>>b)+c.x;
      y=((x*y)>>(b-1n))+c.y;x=nx;
      if(i>0&&x===0n&&y===0n&&c.x===0n&&c.y===0n)break;
    }
    return {terms,first,last,sx,sy,pow,E,limit};
  }
  // Escape-distance estimate in CSS pixels. Work relative to the camera's
  // fixed-point orbit at depth so nearby points stay distinct beyond 2^53.
  // Mark the flat real-axis filament west of the main bulbs as unranked.
  // Project its bounds once for both the warning stripe and the aim test.
  function needle(c,width,height){
    const x=scaled(c.x,c.bits),y=scaled(c.y,c.bits);
    const span=Math.max(1e-250,c.span*2**-c.z),half=span*width/(2*height);
    if(x-half>-1.40||x+half<-2.025||Math.abs(y)>span/2+.025)return null;
    const scale=height/span;
    return {
      left:Math.max(-8,width/2+(-2.025-x)*scale),right:Math.min(width+8,width/2+(-1.40-x)*scale),
      top:Math.max(-8,height/2+(y-.025)*scale),bottom:Math.min(height+8,height/2+(y+.025)*scale)
    };
  }
  function distanceAt(c,width,height){
    const E=Math.floor(c.z),span=c.span*2**(E-c.z),pixel=span/height;
    const dc=2**-E,limit=bound(c.z);
    const cx=scaled(c.x,c.bits),cy=scaled(c.y,c.bits);
    const ref=E>=7?reference(c):null;
    const dx=ref?ref.sx*2**ref.pow:dc,dy=ref?ref.sy*2**ref.pow:0;
    return (x,y)=>{
      const px=(x-width*.5)*pixel,py=(height*.5-y)*pixel;
      let a=dx,b=dy,vx=px*a-py*b,vy=px*b+py*a;
      let j=ref?ref.first:1;
      if(!ref){vx+=cx;vy+=cy}
      // The GPU also short-circuits the two main lobes through 2^14.
      // Check the absolute point, even when the orbit uses a relative delta.
      if(E<=14){
        const a=cx+px*dc,b=cy+py*dc,p=a-.25,q=p*p+b*b;
        if(q*(q+p)+1e-10<.25*b*b||(a+1)**2+b*b<.0624999999)return 0;
      }
      for(let i=j;i<limit;i++,j++){
        let ax=ref?ref.terms[2*j]:0,ay=ref?ref.terms[2*j+1]:0;
        const zx=ax+vx,zy=ay+vy,r=zx*zx+zy*zy;
        if(r>256)return .5*Math.log(r)*Math.sqrt(r/(a*a+b*b))/pixel;
        const next=2*(zx*a-zy*b)+dc;
        b=2*(zx*b+zy*a);a=next;
        if(ref&&(j>=ref.last||r<vx*vx+vy*vy)){
          j=0;vx=zx;vy=zy;ax=ay=0;
        }
        const nx=vx*(2*ax+vx)-vy*(2*ay+vy)+px*dc;
        vy=2*(ax*vy+ay*vx+vx*vy)+py*dc;vx=nx;
        if(!ref){vx+=cx;vy+=cy}
      }
      return 0;
    };
  }
  const vs=`#version 300 es
    out vec2 uv;
    void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(2.*uv-1.,0.,1.);}`;
  const coloring=`
    uniform vec3 colors[7];
    vec2 cm(vec2 a,vec2 b){return vec2(a.x*b.x-a.y*b.y,a.y*b.x+a.x*b.y);}
    vec3 palette(vec2 z,vec2 d,int n){
      float smoothN=float(n)+1.-log2(.5*log2(dot(z,z)));
      vec2 norm=cm(z,vec2(d.x,-d.y));
      float shade=dot(norm,vec2(-.53,.848))/max(1.e-24,length(norm));
      float t=fract(.265*log2(1.+.34*smoothN)+.0063*smoothN+.011*max(0.,smoothN-32.)-.137);
      vec3 c=mix(colors[0],colors[1],smoothstep(.0,.24,t));
      c=mix(c,colors[2],smoothstep(.23,.44,t));
      c=mix(c,colors[3],smoothstep(.41,.53,t));
      c=mix(c,colors[4],smoothstep(.505,.60,t));
      c=mix(c,colors[5],smoothstep(.58,.70,t));
      c=mix(c,colors[6],smoothstep(.67,.83,t));
      c=mix(c,colors[0],smoothstep(.8,1.,t));
      float light=smoothstep(3.,13.,smoothN);
      return c*(1.+light*(.16*shade-.08+.038*cos(6.283185*smoothN)))+.095*light*pow(max(shade,0.),9.);
    }`;
  const shader=`#version 300 es
    precision highp float;
    precision highp int;
    precision highp sampler2D;
    uniform vec2 center,span,prefix;
    uniform int budget,first,last,ex,pe;
    uniform sampler2D orbit;
    in vec2 uv;
    out vec4 outcolor;
    ${coloring}
    float shift(int e){return uintBitsToFloat(uint(clamp(e+127,0,254))<<23u);}
    bool inside(vec2 c){
      vec2 a=c-vec2(.25,0.),b=c+vec2(1.,0.);float q=dot(a,a);
      return q*(q+a.x)+.0000001<.25*a.y*a.y||dot(b,b)<.06249985;
    }
    void main(){
      outcolor=vec4(.0039,.012,.037,1.);
      vec2 p=(uv-.5)*span;
      vec2 c=center+p*shift(ex);
      if(ex>=-14&&inside(c))return;
      if(first==0){
        vec2 z=c,d=vec2(1,0),prior=c;
        for(int n=1;n<budget;n++){
          if(dot(z,z)>256.){outcolor=vec4(palette(z,d,n),1.);return;}
          d=2.*cm(z,d)+vec2(1.,0.);
          z=cm(z,z)+c;
          if((n&15)==0){
            if(all(equal(prior,z)))return;
            if(dot(d,d)>1.e24)d*=1.e-13;
            prior=z;
          }
        }
      }else{
        int j=first;
        int e=pe < -55?pe:0;
        vec2 d=prefix*shift(pe-e),v=cm(p,d);
        float s=shift(ex-e);
        for(int n=first;n<budget;n++){
          vec2 a=texelFetch(orbit,ivec2(j&1023,j>>10),0).xy;
          vec2 delta=v*shift(e),z=a+delta;
          float r=dot(z,z);
          if(r>256.){outcolor=vec4(palette(z,d,n),1.);return;}
          if(j>=last||r<dot(delta,delta)){
            j=0;a=vec2(0.);
            d*=shift(e);v=z;e=0;s=shift(ex);
          }
          d=2.*cm(z,d)+vec2(s,0.);
          v=cm(v,2.*a+v*shift(e))+p*s;
          if(e!=0 && max(abs(v.x),abs(v.y))>1.e8){
            v*=shift(-20);d*=shift(-20);e+=20;
            if(e>=-40){v*=shift(e);d*=shift(e);e=0;}
            s=shift(ex-e);
          }
          if((n&15)==0&&dot(d,d)>1.e24)d*=1.e-13;
          ++j;
        }
      }
    }`;
  // An occlusion query asks if any block of the real image differs from
  // the center. The shader checks every pixel. The HUD is a separate layer.
  const probe=`#version 300 es
    precision highp float;
    precision highp int;
    uniform highp sampler2D image;
    out vec4 result;
    void main(){
      ivec2 size=textureSize(image,0),start=ivec2(gl_FragCoord.xy)*4;
      vec3 mid=texelFetch(image,size/2,0).rgb;
      vec3 delta=vec3(0.);
      for(int j=0;j<4;j++) for(int i=0;i<4;i++){
        vec3 c=texelFetch(image,min(start+ivec2(i,j),size-1),0).rgb;
        delta=max(delta,abs(c-mid));
      }
      if(max(max(delta.x,delta.y),delta.z)<.039)discard;
      result=vec4(1.);
    }`;
  const rgb=c=>[c>>16,c>>8&255,c&255];
  function gpu(canvas,xrContext){
    const gl=xrContext||canvas.getContext('webgl2',{alpha:true,depth:false,antialias:false,powerPreference:'high-performance'});
    if(!gl)throw Error('No WebGL2');
    const palettes=[];
    function setPalette(colors){
      const values=new Float32Array(colors.flatMap(rgb).map(c=>c/255));
      for(const [p,location] of palettes){
        gl.useProgram(p);gl.uniform3fv(location,values);
      }
    }
    function program(source){
      const p=gl.createProgram();
      for(const [kind,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,source]]){
        const s=gl.createShader(kind);gl.shaderSource(s,src);gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
        gl.attachShader(p,s);gl.deleteShader(s);
      }
      gl.linkProgram(p);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
      const palette=gl.getUniformLocation(p,'colors[0]');
      if(palette)palettes.push([p,palette]);
      return p;
    }
    const paint=program(shader),compare=program(probe);
    const loc={},T=gl.TEXTURE_2D;
    for(const key of ['center','span','prefix','first','last','pe','ex','budget'])loc[key]=gl.getUniformLocation(paint,key);
    function tex(){
      const t=gl.createTexture();gl.bindTexture(T,t);
      gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(T,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
      return t;
    }
    const image=tex(),orbit=tex();
    gl.texStorage2D(T,1,gl.RG32F,1024,4);
    let query=null,serial=0,tag=0,imageW=0,imageH=0,uploadedView=null;
    function reset(){serial++}
    function draw(c,w,h,test){
      if(!xrContext&&(canvas.width!==w||canvas.height!==h)){
        canvas.width=w;canvas.height=h;
      }
      gl.useProgram(paint);gl.viewport(0,0,w,h);gl.bindTexture(T,orbit);
      const E=Math.floor(c.z),span=c.span*2**(E-c.z);
      gl.uniform2f(loc.center,scaled(c.x,c.bits),scaled(c.y,c.bits));
      gl.uniform2f(loc.span,span*c.aspect,span);
      gl.uniform1i(loc.ex,-E);
      gl.uniform1i(loc.budget,bound(c.z));
      if(E<7)gl.uniform1i(loc.first,0);
      else if(!xrContext||uploadedView!==c){
        // An XR field can take several strips. Its camera snapshot is
        // immutable and the orbit texture is reused for the whole job.
        if(xrContext)uploadedView=c;
        const ref=reference(c);
        gl.texSubImage2D(T,0,0,0,1024,4,gl.RG,gl.FLOAT,ref.terms);
        gl.uniform1i(loc.first,ref.first);gl.uniform1i(loc.last,ref.last);
        gl.uniform1i(loc.pe,ref.pow);gl.uniform2f(loc.prefix,ref.sx,ref.sy);
      }
      gl.drawArrays(gl.TRIANGLES,0,3);
      let answer=null;
      if(query&&gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)){
        if(tag===serial)answer=gl.getQueryParameter(query,gl.QUERY_RESULT);
        gl.deleteQuery(query);query=null;
      }
      if(!query&&test){
        if(xrContext){
          // Query the completed texture directly. The previous field
          // provides a separate target with all color writes disabled.
          gl.disable(gl.SCISSOR_TEST);
          gl.bindFramebuffer(gl.FRAMEBUFFER,test.target);
          gl.bindTexture(T,test.source);
        }else{
          gl.bindTexture(T,image);
          if(imageW!==w||imageH!==h){
            gl.texImage2D(T,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
            imageW=w;imageH=h;
          }
          gl.copyTexSubImage2D(T,0,0,0,0,0,w,h);
        }
        gl.useProgram(compare);gl.colorMask(false,false,false,false);
        gl.viewport(0,0,Math.ceil(w/4),Math.ceil(h/4));
        query=gl.createQuery();tag=serial;
        gl.beginQuery(gl.ANY_SAMPLES_PASSED,query);gl.drawArrays(gl.TRIANGLES,0,3);gl.endQuery(gl.ANY_SAMPLES_PASSED);
        gl.colorMask(true,true,true,true);
      }
      return answer;
    }
    // XR draws into its own shared field before projecting the two eyes.
    // It never uses the page's drawing buffer or home-screen shaders.
    if(xrContext)return {draw,reset,program,setPalette};
    const splash=splashGPU(gl,program,orbit,coloring);
    return {draw,reset,software:false,splash,setPalette};
  }
  function cpu(canvas,palette=vehicles.spaceship.colors){
    const ctx=canvas.getContext('2d',{alpha:false});
    let frame;
    let stops;
    function setPalette(colors){palette=colors;stops=[...colors,colors[0]].map(rgb)}
    setPalette(palette);
    function draw(c,W,H,test,band){
      const scale=band?1:Math.min(1,Math.sqrt(98000/(W*H))),w=Math.round(W*scale),h=Math.round(H*scale);
      if(!frame||w!==canvas.width||h!==canvas.height){canvas.width=w;canvas.height=h;frame=ctx.createImageData(w,h)}
      const ref=reference(c),data=frame.data;
      const a=ref.terms,l=ref.limit,span=c.span*2**(ref.E-c.z),dc=2**(-ref.E);
      const dx=ref.sx*2**ref.pow,dy=ref.sy*2**ref.pow;
      const {start=0,end=h,x=.5,y=.5}=band||{};
      for(let j=start,k=start*w*4;j<end;j++)for(let i=0;i<w;i++,k+=4){
        const px=((i+.5)/w-x)*span*c.aspect,py=(y-(j+.5)/h)*span;
        let vx=px*dx-py*dy,vy=px*dy+py*dx,n=ref.first,t=n,r=0;
        for(;n<l;n++,t++){
          let ax=a[2*t],ay=a[2*t+1];
          const x=ax+vx,y=ay+vy;r=x*x+y*y;
          if(r>256)break;
          if(t>=ref.last||r<vx*vx+vy*vy){t=0;vx=x;vy=y;ax=ay=0}
          const xx=vx*(2*ax+vx)-vy*(2*ay+vy)+px*dc;
          vy=2*(ax*vy+ay*vx+vx*vy)+py*dc;vx=xx;
        }
        data[k+3]=255;
        if(n===l){data[k]=1;data[k+1]=3;data[k+2]=9;continue}
        const m=n+1-Math.log2(.5*Math.log2(r)),s=.265*Math.log2(1+.34*m)+.0063*m+.011*Math.max(0,m-32)-.137;
        const f=(s-Math.floor(s))*7;t=f|0;
        for(let q=0;q<3;q++)data[k+q]=stops[t][q]+(f-t)*(stops[t+1][q]-stops[t][q]);
      }
      ctx.putImageData(frame,0,0,0,start,w,end-start);
      if(!test)return null;
      const m=4*((h>>1)*w+(w>>1));
      for(let i=0;i<data.length;i+=4)if(Math.max(Math.abs(data[i]-data[m]),Math.abs(data[i+1]-data[m+1]),Math.abs(data[i+2]-data[m+2]))>=10)return true;
      return false;
    }
    const splash=spec=>splashCPU(ctx,image=>cpu(image,palette),spec);
    return {draw,reset(){},software:true,splash,setPalette,get pixels(){return frame.data}};
  }
  function create(canvas,palette=vehicles.spaceship.colors){
    try{
      const renderer=gpu(canvas);
      renderer.setPalette(palette);
      return renderer;
    }
    catch(err){
      console.warn('Mandelbrot CPU fallback',err);
      const replacement=canvas.cloneNode(false);canvas.replaceWith(replacement);return cpu(replacement,palette);
    }
  }
  // Only after impact, choose a frame with visible edges for the score image.
  // A few small software thumbnails avoid stalling the live GPU render.
  function highlight(samples){
    const preview=cpu(document.createElement('canvas'));
    let best=-1,pick=0;
    samples.forEach((c,i)=>{
      preview.draw(c,36,28,false);
      const px=preview.pixels;
      let energy=0;
      for(let k=36*4;k<px.length;k+=4){
        for(let j=k;j<k+3;j++)
          energy+=Math.abs(px[j]-px[j-4])+Math.abs(px[j]-px[j-36*4])+px[j]*.08;
      }
      energy*=1+i*.13;
      if(energy>best){pick=i;best=energy}
    });
    return pick;
  }
  return {camera,advance,pan,pullback,create,highlight,distanceAt,needle,reference,zoomText,
    xrField:gl=>gpu(gl.canvas,gl)};
})();
