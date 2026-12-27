'use strict';
function leaderboards(read,save,scoreText,isDrop){
  const rankNumber=n=>n.toLocaleString('en-US');
  const $=id=>document.getElementById(id);
  const dialog=$('board'),form=$('entry'),name=$('pilot'),message=$('boardStatus');
  const submit=$('submitScore'),hint=$('entryHelp');
  const rankButton=$('rankRun'),ranking=$('ranking');
  const mobile=!!window.webkit?.messageHandlers?.motion||/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)||
    (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const own=mobile?'mobile':'desktop';
  const base=['fractaldiver.com','fractal-diver.vercel.app','localhost','127.0.0.1'].includes(location.hostname)?'':'https://fractal-diver.vercel.app';
  let current=own,run=null,sequence=0,posting=false;
  const title=side=>side==='mobile'?'Mobile':'Desktop';
  const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  let player=read('fractalDiver.player'),savedName=read('fractalDiver.name')||'';
  function request(query,entry,drop=isDrop()){
    if(drop)query+='&mode=drop';
    const controller=new AbortController();
    const limit=setTimeout(()=>controller.abort(),6500);
    return fetch(base+'/api/scores?'+query,{
      method:entry?'POST':'GET',signal:controller.signal,credentials:'omit',cache:'no-store',
      ...(entry?{headers:{'Content-Type':'application/json'},body:JSON.stringify(entry)}:{})
    }).then(async response=>{
      if(!response.headers.get('content-type')?.includes('application/json'))throw Error();
      const data=await response.json();
      if(!response.ok)throw Error(data.error||'Try again.');
      return data;
    }).finally(()=>clearTimeout(limit));
  }
  function start(){
    // The timestamp request never blocks launch and contains no name or score.
    run={drop:isDrop(),ticket:request('start='+own).catch(()=>null)};
  }
  function showRank(rank,globalRank){
    run.globalRank=globalRank;
    const qualifies=rank<=10;
    rankButton.classList.toggle('topTen',qualifies&&!run.done);
    const label=document.createElement('small');
    label.textContent=run.posted?'Posted':'Projected';
    const world=document.createElement('b'),platform=document.createElement('b');
    world.textContent='Global #'+rankNumber(globalRank);
    platform.textContent=title(own)+' #'+rankNumber(rank);
    if(qualifies)platform.className='topTen';
    ranking.replaceChildren(label,world,'·',platform);
  }
  async function finish(score,time,inside,eligible=true){
    Object.assign(run,{score,time,inside,eligible});
    if(!eligible){
      rankButton.querySelector('span').textContent='Leaderboard';
      rankButton.classList.remove('topTen');
      ranking.textContent='Not eligible for the leaderboard';
      return;
    }
    const attempt=run;
    rankButton.querySelector('span').textContent='Post score';
    rankButton.classList.remove('topTen');
    ranking.textContent='Checking global rank…';
    try{
      const {scores,global}=await request('board='+own+'&ranks=1');
      if(run!==attempt||attempt.done)return;
      // Tied scores share the same rank, including at the top-ten cutoff.
      const place=list=>1+list.reduce((n,s)=>n+Number(s>score),0);
      showRank(place(scores),place(global));
    }catch{
      if(run===attempt&&!attempt.done)ranking.textContent='Global rank unavailable';
    }
  }
  function render(rows){
    const list=$('leaders');
    list.replaceChildren();
    let rank=0;
    rows.forEach((row,i)=>{
      if(!i||row.score!==rows[i-1].score)rank=i+1;
      const line=document.createElement('li');
      for(const [tag,value] of [['span',rank],['b',row.name],['strong',scoreText(row.score)]]){
        const part=document.createElement(tag);part.textContent=value;line.appendChild(part);
      }
      list.appendChild(line);
    });
  }
  function canPost(){
    return document.body.dataset.state==='over'&&current===own&&run?.eligible&&run.score>0&&!run.done;
  }
  function showEntry(){
    const post=canPost(),saved=savedName&&name.value===savedName;
    name.removeAttribute('aria-invalid');
    name.readOnly=posting;
    submit.disabled=posting||(!post&&!!saved);
    submit.textContent=post?'Post':saved?'Saved':'Save';
    hint.textContent=post?'Post '+scoreText(run.score)+' publicly on '+title(own)+'.':
      saved?'Saved on this device for your next score.':'Choose a name before you post a score.';
  }
  name.oninput=showEntry;
  async function show(board){
    if(posting)return;
    const serial=++sequence;
    current=board;
    $('boardTitle').textContent=isDrop()?'Drop leaderboard':'Dive leaderboard';
    if(!dialog.open){
      name.value=savedName;
      dialog.showModal();
      dialog.scrollTop=0;
    }
    for(const tab of document.querySelectorAll('[data-board]'))tab.setAttribute('aria-pressed',tab.dataset.board===board);
    showEntry();render([]);
    message.textContent='Loading scores…';
    try{
      const {rows}=await request('board='+board);
      if(serial!==sequence)return;
      render(rows);
      message.textContent=rows.length?'':'No scores yet. Be the first to post a run.';
    }catch{
      if(serial===sequence)message.textContent='Can’t reach the leaderboard. Your best stays on this device.';
    }
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    if(posting)return;
    const pilot=name.value.trim().replace(/\s+/g,' ');
    if(!/^[\p{L}\p{N} _.-]{1,16}$/u.test(pilot)){
      name.setAttribute('aria-invalid','true');
      hint.textContent='Use up to 16 letters, numbers, spaces, dots, dashes or underscores.';
      name.focus();return;
    }
    savedName=name.value=pilot;
    save('fractalDiver.name',pilot);
    if(!canPost()){showEntry();name.blur();return}
    posting=true;const attempt=run;
    showEntry();message.textContent='Posting…';
    ++sequence;
    try{
      const ticket=await attempt.ticket;
      if(!ticket){message.textContent='This run started offline. Start a new run online to post.';return}
      if(!player){player=token();save('fractalDiver.player',player)}
      const result=await request('board='+own,{player,name:pilot,ticket:ticket.ticket,score:attempt.score,time:attempt.time},attempt.drop);
      attempt.done=true;attempt.posted=result.posted;
      if(run!==attempt)return;
      rankButton.querySelector('span').textContent='Leaderboard';
      rankButton.classList.remove('topTen');
      if(result.rank&&result.globalRank)showRank(result.rank,result.globalRank);
      render(result.rows);
      message.textContent=result.message;
    }catch(error){
      message.textContent=error.message.startsWith('Score ')?error.message:'Could not post. Check your connection and try again.';
    }finally{posting=false;showEntry()}
  };
  $('closeBoard').onclick=()=>dialog.close();
  $('refreshBoard').onclick=()=>show(current);
  for(const tab of document.querySelectorAll('[data-board]'))tab.onclick=()=>show(tab.dataset.board);
  $('rankRun').onclick=$('bestHud').onclick=()=>show(own);
  return {mobile,start,finish,get open(){return dialog.open},get rank(){
    if(!run?.globalRank)return '';
    return (run.posted?'Global #':'Projected global #')+rankNumber(run.globalRank);
  }};
}
