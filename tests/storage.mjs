import {strict as assert} from 'node:assert';
import {del,put} from '@vercel/blob';
process.env.NODE_ENV='test';
const {default:scores}=await import('../api/scores.js');
if(!process.env.BLOB_READ_WRITE_TOKEN)throw Error('Missing storage environment');
async function invoke(board,action,body,expected=200,mode){
  const query=action==='ranks'?{board,ranks:'1'}:{[action]:board};
  if(mode)query.mode=mode;
  const req={method:body?'POST':'GET',query,body,headers:{origin:'https://fractaldiver.com','content-type':'application/json','user-agent':board==='mobile'?'iPhone Mobile':'Desktop'}};
  const res={code:200,setHeader(){},status(n){this.code=n;return this},json(data){assert.equal(this.code,expected,JSON.stringify(data.error));return data}};
  return scores(req,res);
}
async function post(board,id,name,score){
  const {ticket}=await invoke(board,'start');
  return invoke(board,'board',{ticket,player:id.repeat(32),name,score,time:2.35});
}
try{
 await post('desktop','a','Test 1',60);
 const {rows}=await post('mobile','b','Test 2',55);
 assert.deepEqual(rows,[{name:'Test 2',score:55}]);
 await Promise.all([post('desktop','a','Test 1',78),post('desktop','c','Test 3',74)]);
 await post('desktop','a','Test 1',58);
 const result=await invoke('desktop','board');
 assert.deepEqual(result.rows,[{name:'Test 1',score:78},{name:'Test 3',score:74}]);
 const {ticket}=await invoke('mobile','start');
 const body={ticket,player:'d'.repeat(32),name:'Test',score:85,time:2.35};
 await invoke('desktop','board',body,400);
 await invoke('mobile','board',{...body,score:999999},400);
 await invoke('mobile','board',{...body,name:'<script>'},400);
 const shared=await post('mobile','a','Test 1',80);
 assert.equal(shared.globalRank,1);
 assert.deepEqual(await invoke('desktop','ranks'),{scores:[78,74],global:[80,74,55]});
 const tied=await post('desktop','d','Test 4',74);
 assert.equal(tied.rank,2);assert.equal(tied.globalRank,2);
 const seed=Array.from({length:25},(_,i)=>({player:'seed'+i,run:'run'+i,name:'Test '+i,score:100-i}));
 await put('tests/'+process.pid+'/desktop.json',JSON.stringify(seed),{access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:true});
 const deep=await post('desktop','e','Test 26',50);
 assert.equal(deep.posted,true);assert.equal(deep.rank,26);assert.equal(deep.globalRank,28);
 assert.equal(deep.rows.length,25);
 assert.ok(deep.rows.every(row=>row.name!=='Test 26'));
 assert.equal((await invoke('desktop','ranks')).scores.length,26);
 const improved=await post('desktop','e','Test 26',105);
 assert.equal(improved.rank,1);assert.equal(improved.globalRank,1);
 assert.equal((await invoke('desktop','ranks')).scores.length,26);
 console.log('PASS combined global standings, ties, position #28 outside top 25, improvement and public cutoff');
 console.log('PASS private test boards, ranking, personal best, concurrent updates, cross-board and invalid submissions');
 const dropTicket=async board=>(await invoke(board,'start',null,200,'drop')).ticket;
 const sample={...body,ticket:await dropTicket('desktop'),score:323};
 await invoke('desktop','board',sample,400);
 await invoke('desktop','board',sample,200,'drop');
 await invoke('mobile','board',{...body,score:142,ticket:await dropTicket('mobile')},200,'drop');
 assert.deepEqual(await invoke('desktop','ranks',null,200,'drop'),{scores:[323],global:[323]});
 assert.deepEqual(await invoke('mobile','ranks',null,200,'drop'),{scores:[142],global:[323]});
 assert.equal((await invoke('desktop','ranks')).scores.length,26);
 console.log('PASS Drop rankings, higher speed, separate records and tickets across modes');
}finally{
 await del(['desktop','mobile','drop/desktop','drop/mobile'].map(board=>'tests/'+process.pid+'/'+board+'.json'));
}
