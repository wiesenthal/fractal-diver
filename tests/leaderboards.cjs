const assert=require('node:assert/strict');
const {webkit}=require('playwright');
(async()=>{
  const browser=await webkit.launch();
  const rows={desktop:[],mobile:[]};
  const url=process.argv[2]||'http://127.0.0.1:8000/';
  try{
    for(const type of ['desktop','mobile']){
      const mobile=type==='mobile',other=mobile?'desktop':'mobile';
      const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1200,height:750},
        hasTouch:mobile,isMobile:mobile,userAgent:mobile?'Mozilla/5.0 (iPhone) Mobile':'Mozilla/5.0 (Macintosh)'});
      p.setDefaultTimeout(12000);
      const errors=[];
      p.on('pageerror',err=>errors.push(err.message));
      let submissions=0;
      await p.route('**/api/scores?*',route=>{
        const req=route.request(),q=new URL(req.url()).searchParams;
        const done=json=>route.fulfill({json});
        if(q.has('start'))return done({ticket:q.get('start')});
        const side=q.get('board');
        if(q.has('ranks')){
          assert.equal(req.method(),'GET');
          assert.deepEqual([...q.keys()],['board','ranks']);
          const scores=Array(mobile?10:9).fill(100000);
          return done({scores,global:[...scores,...Array(27).fill(30000)]});
        }
        if(req.method()==='POST'){
          submissions++;
          const {ticket,score,name}=req.postDataJSON();
          assert.equal(side,type);assert.equal(ticket,type);
          assert.equal(name,'Pilot 123');assert.ok(score>100);
          rows[side].push({name,score});
          return done({rows:rows[side],posted:true,rank:12,globalRank:40,message:'Posted.'});
        }
        return done({rows:rows[side]});
      });
      await p.goto(url);
      await p.click('#bestHud');
      assert.equal(await p.isVisible('#pilot'),true);
      await p.fill('#pilot','<invalid>');
      await p.click('#submitScore');
      assert.equal(await p.getAttribute('#pilot','aria-invalid'),'true');
      await p.fill('#pilot','  Pilot   123 ');
      await p.press('#pilot','Enter');
      assert.equal(await p.inputValue('#pilot'),'Pilot 123');
      assert.equal(await p.textContent('#submitScore'),'Saved');
      await p.reload();
      await p.click('#bestHud');
      assert.equal(await p.inputValue('#pilot'),'Pilot 123');
      assert.equal(submissions,0);
      await p.click('#closeBoard');
      if(await p.isVisible('#tilt'))await p.click('#tilt');
      await p.click('#start');
      await p.waitForFunction(()=>document.body.dataset.state==='over');
      assert.equal(await p.textContent('#ranking b'),mobile?'Global #38':'Global #37');
      assert.equal(await p.textContent('#ranking b:last-of-type'),mobile?'Mobile #11':'Desktop #10');
      assert.equal(await p.locator('#rankRun.topTen').count(),Number(!mobile));
      const rect=async id=>p.locator('#'+id).boundingBox();
      const [again,replay,post]=await Promise.all(['next','replay','rankRun'].map(rect));
      const otherMain=mobile?replay:post;
      assert.equal(otherMain.y,again.y);
      assert.ok(otherMain.x>again.x);
      assert.equal(await p.locator('#replay.primary').count(),Number(mobile));
      if(mobile){
        assert.ok(replay.height>=44&&replay.height===again.height&&post.y>replay.y);
        await p.tap('#replay');
        await p.waitForSelector('[data-state="replay"] #skip');
        await p.tap('#skip');
        await p.waitForSelector('[data-state="over"] #rankRun');
      }
      const scoreText=await p.textContent('#finalDepth');
      assert.match(scoreText,/×$/);
      await p.click('#rankRun');
      assert.ok((await p.textContent('#entryHelp')).includes(scoreText));
      const tab=platform=>'[data-board="'+platform+'"]';
      assert.equal(await p.getAttribute(tab(type),'aria-pressed'),'true');
      await p.click(tab(other));
      assert.equal(await p.textContent('#submitScore'),'Saved');
      assert.equal(await p.isDisabled('#submitScore'),true);
      if(mobile)await p.waitForSelector('#leaders li');
      await p.click(tab(type));
      assert.equal(await p.inputValue('#pilot'),'Pilot 123');
      assert.equal(await p.textContent('#submitScore'),'Post');
      assert.equal(submissions,0);
      await p.click('#submitScore');
      await p.waitForSelector('#leaders li');
      assert.equal(await p.textContent('#leaders b'),'Pilot 123');
      assert.equal(await p.textContent('#leaders strong'),scoreText);
      assert.equal(await p.textContent('#submitScore'),'Saved');
      assert.equal(submissions,1);
      assert.equal(await p.textContent('#ranking b'),'Global #40');
      assert.equal(await p.locator('#rankRun.topTen').count(),0);
      assert.equal(await p.textContent('#rankRun'),'Leaderboard');
      assert.equal(rows[type].length,1);assert.deepEqual(errors,[]);
      await p.close();
      console.log('PASS '+type+' name validation, persistence, explicit posting and platform switching');
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
