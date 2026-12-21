'use strict';

// Project the complex trajectory onto rational rotations. A period-q orbit
// repeats its phase at p/q cycles per iteration, so it excites partial q.
// Include both directions of rotation and avoid counting fractions twice.
function orbitSpectrum(){
  const count=14,window=72,tau=Math.PI*2;
  const gcd=(a,b)=>b?gcd(b,a%b):a;
  const basis=[];
  for(let q=1;q<=count;q++)for(let p=0;p<q;p++){
    if(gcd(p,q)!==1)continue;
    const x=[],y=[];
    for(let n=0;n<window;n++){
      const a=tau*p*n/q;
      x.push(Math.cos(a));y.push(Math.sin(a));
    }
    basis.push({q,x,y});
  }
  const real=new Float64Array(window),imag=new Float64Array(window);
  function spectrum(c,time){
    const {terms,last}=Mandelbrot.reference(c);
    let end=last;
    while(end>1&&Math.hypot(terms[end*2],terms[end*2+1])>2)end--;
    const n=Math.min(end,window),start=end-n+1;
    const amps=new Float64Array(count+1);
    let mx=0,my=0;
    for(let j=0;j<n;j++){
      const i=(j+start)*2;
      mx+=real[j]=terms[i];my+=imag[j]=terms[i+1];
    }
    mx/=n;my/=n;
    const mean=Math.hypot(mx,my);
    amps[1]=.13+.2*Math.min(1,mean);
    let variance=0;
    if(n>=6){
      for(let j=0;j<n;j++){
        const x=real[j]-=mx,y=imag[j]-=my;
        variance+=x*x+y*y;
      }
      const scale=1/Math.sqrt(.015*n*n+n*variance);
      for(const wave of basis){
        if(wave.q===1||wave.q>n*.55)continue;
        let a=0,b=0;
        for(let j=0;j<n;j++){
          a+=real[j]*wave.x[j]+imag[j]*wave.y[j];
          b+=imag[j]*wave.x[j]-real[j]*wave.y[j];
        }
        const power=Math.hypot(a,b)*scale;
        amps[wave.q]=Math.max(amps[wave.q],power**1.7);
      }
    }
    // Escaping trajectories can be too short for period detection. Read
    // their polar angles as a moving resonance instead of filling in notes.
    const moving=n<window||variance/n>.001;
    // Start at the escape end. As the view magnifies, follow the orbit
    // further back, moving faster through its angles on a deep dive.
    const phase=moving?(time*2.3+c.z*(.86+.46*Math.log1p(c.z*.4)))%n:0;
    const focus=(j,weight)=>{
      if(weight<=0)return;
      const i=(end-j%n)*2;
      const x=terms[i],y=terms[i+1],r=Math.hypot(x,y);
      const center=2+2.7*(1+x/(r+.001))+1.7*Math.min(1,r);
      const width=.50+Math.abs(y)*.24;
      for(let q=2;q<=count;q++){
        const d=(q-center)/width;
        amps[q]+=weight*Math.exp(-.5*d*d);
      }
    };
    const k=Math.floor(phase),mix=phase-k,amount=.72/(1+5*variance/n);
    focus(k,(1-mix)*amount);focus(k+1,mix*amount);
    let total=0,peak=0;
    for(let q=1;q<=count;q++){
      amps[q]*=Math.min(1,5.5/q);
      total+=amps[q]**2;peak=Math.max(peak,amps[q]);
    }
    const scale=1/Math.sqrt(total+.025);
    for(let q=1;q<=count;q++)amps[q]*=scale;
    return {amps,spread:1-peak*scale,rotation:Math.atan2(my,mx),length:end};
  }
  function listen(cam,w,h,time){
    const u=Math.min(w,h);
    const side=sign=>{
      const c={...cam};
      Mandelbrot.pan(c,sign*u*.063/w,-sign*u*.034/h);
      return spectrum(c,time);
    };
    const left=side(-1),right=side(1);
    const middle=spectrum(cam,time);
    const voices=[];
    for(let q=1;q<=count;q++){
      const l=left.amps[q],r=right.amps[q];
      const gain=.66*middle.amps[q]+.17*(l+r);
      const pan=.63*(r-l)/(.15+r+l)+.19*Math.sin(q*middle.rotation);
      voices.push({gain,pan});
    }
    const spread=middle.spread+Math.abs(left.length-right.length)/(1+left.length+right.length)*.35;
    // Follow successive iterates from the beginning of the center orbit.
    // Depth selects the point, its direction selects a harmonic and its
    // imaginary component places the attack in the stereo field.
    const step=Math.floor(cam.z*(.43+.21*Math.log1p(cam.z*.4)));
    const {terms}=Mandelbrot.reference(cam);
    const j=2*(1+step%middle.length),x=terms[j],y=terms[j+1];
    const r=Math.hypot(x,y)+.001;
    const accent={step,q:Math.round(2+3*(1+x/r)+Math.min(3,2*r)),pan:.8*y/r};
    return {voices,spread,angle:middle.rotation,accent};
  }
  return {listen,spectrum,count};
}

// A continuously excited FM instrument. No note list, chord clock,
// beat grid or sample loop. Every resonator can fade to silence independently.
function fractalMusic(ctx){
  const analysis=orbitSpectrum(),base=146.83238;
  const master=ctx.createGain(),bus=ctx.createGain(),wet=ctx.createGain();
  const space=ctx.createConvolver(),limit=ctx.createDynamicsCompressor();
  const room=ctx.createBuffer(2,Math.ceil(ctx.sampleRate*2.46),ctx.sampleRate);
  let seed=31013;
  for(let side=0;side<2;side++){
    const data=room.getChannelData(side);
    let lp=0;
    for(let i=0;i<data.length;i++){
      seed=Math.imul(seed,1664525)+1013904223|0;
      lp+=(seed/2147483648-lp)*.26;
      data[i]=lp*(1-i/data.length)**3*Math.min(1,i/(ctx.sampleRate*.045));
    }
  }
  space.buffer=room;wet.gain.value=.32;
  bus.connect(space).connect(wet).connect(limit);bus.connect(limit);
  limit.threshold.value=-13;limit.ratio.value=5;limit.attack.value=.007;limit.release.value=.24;
  master.gain.value=0;limit.connect(master).connect(ctx.destination);
  // Optional video capture must never prevent speaker playback.
  let capture;
  function track(){
    try{
      if(!capture&&ctx.createMediaStreamDestination){
        capture=ctx.createMediaStreamDestination();
        master.connect(capture);
      }
      return capture?.stream.getAudioTracks()[0];
    }catch{return null}
  }
  const voices=[];
  function voice(q){
    const carrier=ctx.createOscillator(),modulator=ctx.createOscillator();
    const low=ctx.createOscillator(),body=ctx.createGain();
    const index=ctx.createGain(),amp=ctx.createGain(),stereo=ctx.createStereoPanner();
    // Fold the high odd partials down an octave to keep them audible
    // without forcing the entire instrument into one harmonic series.
    carrier.frequency.value=base*q*(q>=7&&q%2?.5:1);
    modulator.frequency.value=carrier.frequency.value*(q%3?2.001:1.003);
    // Give the same orbit a lower register. Keep its lowest note audible
    // and leave the bass centered as the upper partials move in stereo.
    low.frequency.value=carrier.frequency.value*(q===1?.5:.25);
    body.gain.value=amp.gain.value=index.gain.value=0;
    low.connect(body).connect(bus);
    modulator.connect(index).connect(carrier.frequency);
    carrier.connect(amp).connect(stereo).connect(bus);
    voices.push({carrier,modulator,low,body,index,amp,stereo,previous:0});
    carrier.start();modulator.start();low.start();
  }
  // A newly prominent partial rings out. Sustaining the same orbit adds no
  // attacks, and turning across several filaments can produce a quick phrase.
  let active=false,due=-1,lastBloom=0,previousAccent=null;
  const rings=new Set();
  function bloom(v,level,pan,now,dive){
    const bell=ctx.createOscillator(),mod=ctx.createOscillator();
    const depth=ctx.createGain(),amp=ctx.createGain(),pos=ctx.createStereoPanner();
    const f=v.carrier.frequency.value;
    bell.frequency.value=f*(f<530?2:1);
    bell.detune.value=5*pan;
    mod.frequency.value=bell.frequency.value*1.501;
    depth.gain.setValueAtTime(mod.frequency.value*(.25+.38*dive),now);
    depth.gain.exponentialRampToValueAtTime(.1,now+.56-.34*dive);
    mod.connect(depth).connect(bell.frequency);
    amp.gain.setValueAtTime(0,now);
    amp.gain.linearRampToValueAtTime(.11*Math.sqrt(level),now+.048-.034*dive);
    amp.gain.setTargetAtTime(0,now+.06-.034*dive,.36-.18*dive);
    pos.pan.value=pan;
    bell.connect(amp).connect(pos).connect(bus);
    const ring={bell,mod,amp};
    rings.add(ring);
    bell.onended=()=>rings.delete(ring);
    bell.start(now);mod.start(now);bell.stop(now+2.4);mod.stop(now+2.4);
  }
  function play(on){
    const now=ctx.currentTime;
    active=on;due=-1;lastBloom=-.05;previousAccent=null;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(on?.92:0,now,on?.042:.022);
    if(on&&!voices.length){
      for(let q=1;q<=analysis.count;q++)voice(q);
    }else if(!on){
      for(const v of voices){
        v.amp.gain.setTargetAtTime(0,now,.018);
        v.body.gain.setTargetAtTime(0,now,.018);
        v.carrier.stop(now+.12);v.modulator.stop(now+.12);v.low.stop(now+.12);
      }
      voices.length=0;
      for(const ring of rings){
        ring.amp.gain.cancelScheduledValues(now);
        ring.amp.gain.setTargetAtTime(0,now,.02);
        ring.bell.stop(now+.11);ring.mod.stop(now+.11);
      }
      rings.clear();
    }
  }
  function update(cam,w,h,inside,boost,time,ax=0,ay=0){
    if(!active||ctx.state==='suspended'||time<due)return;
    due=time+.045;
    if(ax||ay){cam={...cam};Mandelbrot.pan(cam,ax,ay)}
    const shape=analysis.listen(cam,w,h,time);
    const now=ctx.currentTime;
    // Each doubling is 100 m. Change register in the first few hundred
    // meters, then keep sweeping through the partials at any depth.
    const z=Math.max(0,cam.z-.28),dive=-Math.expm1(-z/5);
    const light=Math.min(1,shape.spread*1.18+.35*dive+(boost?.2:0));
    wet.gain.setTargetAtTime(.32+.61*dive,now,.38);
    let emergence=.17-.085*dive,peak=-1;
    for(let i=0;i<voices.length;i++){
      const {carrier,modulator,body,amp,stereo,index}=voices[i],q=i+1;
      const {gain,pan}=shape.voices[i];
      const flux=gain-(voices[i].recent??gain);
      if(i>0&&flux>emergence){emergence=flux;peak=i}
      voices[i].recent=gain-.79*flux;
      const phase=q*shape.angle+z*(.81+.113*q);
      const color=.5+.5*Math.cos(phase);
      const energy=.18*gain**1.12/Math.sqrt(1+i*.085);
      const level=energy*(i===0?.65:1)*(1+dive*(.68*color-.66));
      body.gain.setTargetAtTime(energy*dive*(1.05-.56*color),now,.103);
      const rise=Math.max(0,level-voices[i].previous);
      amp.gain.setTargetAtTime(level,now,(rise>0?.042+.057*color:.31+.11*color)*(1-.62*dive));
      voices[i].previous=level;
      stereo.pan.setTargetAtTime(.85*pan+.49*dive*Math.sin(phase),now,.12);
      // Modulation depth and beating follow the spectral spread of the orbit.
      index.gain.setTargetAtTime(modulator.frequency.value*(.03+light*(.08+(.19+.38*dive)*color)+rise*1.85)*(inside?.8:1),now,.064);
      carrier.detune.setTargetAtTime(Math.sin(q*112.3)*(1.25+light*5.8)+2*pan,now,.135);
    }
    const next=shape.accent,old=previousAccent;
    if(!old||next.step!==old.step)previousAccent=next;
    if(old&&next.step!==old.step&&(next.q!==old.q||Math.abs(next.pan-old.pan)>.5)&&time-lastBloom>.09){
      bloom(voices[next.q-1],.23+.51*dive,next.pan,now,dive);lastBloom=time;
    }else if(peak>=0&&time-lastBloom>.24-.12*dive){
      bloom(voices[peak],emergence,shape.voices[peak].pan,now,dive);lastBloom=time;
    }
  }
  function impact(){
    if(!active)return;
    active=false;
    const now=ctx.currentTime;
    // Let the actual last spectrum fall with the camera during pullback.
    for(const {carrier,modulator,low,body,amp,index} of voices){
      for(const osc of [carrier,modulator,low])osc.detune.setTargetAtTime(-1750,now+.08,.57);
      index.gain.setTargetAtTime(0,now,.21);
      amp.gain.setTargetAtTime(0,now+.07,.32);
      body.gain.setTargetAtTime(0,now+.07,.29);
    }
    master.gain.setTargetAtTime(0,now+.53,.25);
  }
  return {play,update,impact,track};
}
