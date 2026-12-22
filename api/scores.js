import {createHash,createHmac,randomBytes} from 'node:crypto';
import {get,put,BlobPreconditionFailedError} from '@vercel/blob';

const boards=['desktop','mobile'];
const origins=new Set(['https://fractaldiver.com','https://fractal-diver.vercel.app','null']);
if(process.env.SCORES_EXTRA_ORIGIN)origins.add(process.env.SCORES_EXTRA_ORIGIN);
const digest=value=>createHash('sha256').update(value).digest('hex');
const sign=value=>createHmac('sha256',process.env.BLOB_READ_WRITE_TOKEN).update('fractal-diver/run/'+value).digest('hex');
// Only names in the top 25 are public. Retain every posted personal best
// so players below the display cutoff can still see their actual rank.
const publicRows=rows=>rows.slice(0,25).map(({name,score})=>({name,score}));
// Dive keeps its original storage paths and tickets. Drop has its own pair
// of boards, including for global ranking across devices.
const boardKey=(board,drop)=>(drop?'drop/':'')+board;
const other=board=>board==='mobile'?'desktop':'mobile';
function standings(rows,others){
  const best=new Map(rows.map(r=>[r.player,r.score]));
  for(const row of others)best.set(row.player,Math.max(best.get(row.player)||0,row.score));
  return {scores:rows.map(r=>r.score),global:[...best.values()].sort((a,b)=>b-a)};
}
const rank=(scores,score)=>1+scores.reduce((n,s)=>n+Number(s>score),0);
const prefix=process.env.NODE_ENV==='test'?'tests/'+process.pid:'scores/v1';
const filename=board=>prefix+'/'+board+'.json';
async function read(board){
  // Compressed JSON responses carry a weak ETag, which cannot be used
  // for conditional writes once the board grows past the compression limit.
  const result=await get(filename(board),{access:'private',useCache:false,headers:{'accept-encoding':'identity'}});
  if(!result)return {rows:[]};
  return {rows:await new Response(result.stream).json(),etag:result.blob.etag};
}
async function insert(board,drop,entry){
  const key=boardKey(board,drop);
  const others=await read(boardKey(other(board),drop));
  function result(rows,posted){
    const list=standings(rows,others.rows);
    const place=rank(list.scores,entry.score),globalRank=rank(list.global,entry.score);
    const platform=board==='mobile'?'Mobile':'Desktop';
    const message=posted?'Posted · #'+globalRank+' global · #'+place+' on '+platform:
      'Your best score is already on the board.';
    return {rows:publicRows(rows),posted,rank:place,globalRank,message};
  }
  for(let n=0;n<4;n++){
    const {rows,etag}=await read(key);
    const previous=rows.find(row=>row.player===entry.player);
    if(previous?.score>=entry.score||rows.some(r=>r.run===entry.run))
      return result(rows,false);
    const next=rows.filter(r=>r.player!==entry.player).concat(entry).sort((a,b)=>b.score-a.score);
    try{
      await put(filename(key),JSON.stringify(next),{
        access:'private',contentType:'application/json',addRandomSuffix:false,
        allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{})
      });
      return result(next,true);
    }catch(error){
      if(!(error instanceof BlobPreconditionFailedError)&&!(!etag&&/already exists/i.test(error.message)))throw error;
    }
  }
  throw Error('Concurrent updates');
}
export default async function scores(req,res){
  const origin=req.headers.origin;
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Vary','Origin');
  if(origin&&origins.has(origin))res.setHeader('Access-Control-Allow-Origin',origin);
  if(req.method==='OPTIONS'){
    res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers','Content-Type');
    return res.status(204).end();
  }
  const fail=(code,error)=>res.status(code).json({error});
  const board=req.query.board||req.query.start;
  if(!boards.includes(board))return fail(400,'Invalid board');
  const mode=req.query.mode??'dive';
  if(mode!=='dive'&&mode!=='drop')return fail(400,'Invalid mode');
  const drop=mode==='drop',key=boardKey(board,drop);
  try{
    if(req.method==='GET'&&!req.query.start){
      if(req.query.ranks==='1'){
        // Let the client preview its position without submitting the dive,
        // a player identifier or a name.
        const [own,others]=await Promise.all([read(key),read(boardKey(other(board),drop))]);
        return res.json(standings(own.rows,others.rows));
      }
      return res.json({rows:publicRows((await read(key)).rows)});
    }
    const ua=req.headers['user-agent']||'';
    const isMobile=/Mobile|iPhone|iPad|iPod|Android/i.test(ua)||req.headers['sec-ch-ua-mobile']==='?1';
    if(isMobile!==(board==='mobile')&&!(/Macintosh/.test(ua)&&board==='mobile'))return fail(400,'Score belongs on the other board.');
    if(req.method==='GET'){
      const stamp=Date.now()+'.'+randomBytes(12).toString('hex');
      return res.json({ticket:stamp+'.'+sign(key+'/'+stamp)});
    }
    if(req.method!=='POST')return fail(405,'Method not allowed');
    if(origin&&!origins.has(origin))return fail(403,'Invalid origin');
    if(!req.headers['content-type']?.startsWith('application/json')||Number(req.headers['content-length'])>2048)return fail(400,'Invalid entry');
    const {name,score,time,player,ticket}=req.body||{};
    if(typeof name!=='string'||!name.trim()||!(/^[\p{L}\p{N} _.-]{1,16}$/u.test(name))||
       typeof player!=='string'||!/^[a-f0-9]{32}$/.test(player)||
       typeof ticket!=='string'||!/^\d{13}\.[a-f0-9]{24}\.[a-f0-9]{64}$/.test(ticket))
      return fail(400,'Invalid entry');
    const stamp=ticket.slice(0,-65),age=(Date.now()-Number(stamp.split('.')[0]))/1000;
    if(ticket.slice(-64)!==sign(key+'/'+stamp)||age<0||age>86400)
      return fail(400,'Score session expired. Play again to post.');
    // Reject implausible runs using elapsed server time, the slow opening
    // and an upper bound on cruise acceleration even with continuous boost.
    const speed=drop?1.6:1;
    const maxRate=(2.5+1.7*(1-Math.exp(-score*.00021)))*280*speed;
    if(!Number.isSafeInteger(score)||score<1||!Number.isFinite(time)||time<2||time>age+3||
       score>30+maxRate*(time-2)||score<26+Math.max(0,time-2.72)*249*speed)
      return fail(400,'Score could not be verified.');
    return res.json(await insert(board,drop,{name:name.trim(),score,player:digest(player),run:digest(stamp)}));
  }catch(error){
    if(process.env.NODE_ENV==='test')throw error;
    return fail(503,'Scores unavailable');
  }
}
