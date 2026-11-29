'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),L=require('../src/league'),R=require('../src/transaction-rejection-v5'),{createGovernanceServer}=require('../governance-server');
async function listen(app){await new Promise(r=>app.server.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+app.server.address().port;}
const close=app=>new Promise(r=>app.server.close(r));
async function call(base,key,body){const res=await fetch(base+(body?'/api/action':'/api/workspace'),{method:body?'POST':'GET',headers:{authorization:'Bearer '+key,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,data:await res.json()};}
for(const journalMode of [false,true])test('AUD-09 rejected HTTP transaction sidecar is private, restart durable and state independent, WAL='+journalMode,async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-reject-')),savePath=path.join(dir,'season.json');let app;
 try{
  app=createGovernanceServer({savePath,journalMode});const c=app.credentials,base=await listen(app),member=c.teams[0].members[0].token,secret='fixture-body-must-not-appear';
  const before=L.hash(app.getState()),bytes=fs.readFileSync(savePath),body={action:'capitalStage',type:'capitalIncrease',input:{id:secret,privateNote:'not-audit-data'}};
  a.equal((await call(base,member,body)).status,403);a.equal((await call(base,c.host,{...body,expectedPeriod:-1})).status,409);
  a.equal((await call(base,'x'.repeat(48),body)).status,401);
  a.equal(L.hash(app.getState()),before);a.deepEqual(fs.readFileSync(savePath),bytes);
  const view=(await call(base,c.host)).data.transactions.rejectedRequests;
  a.equal(view.status,'available');a.equal(view.totalRecorded,2);a.deepEqual(view.rows.map(r=>r.code),['FORBIDDEN','CONFLICT']);a.ok(view.rows.every(r=>r.referenceHash===crypto.createHash('sha256').update(secret).digest('hex')));
  a.equal((await call(base,member)).data.transactions.rejectedRequests,undefined);
  const side=savePath+'.transaction-rejections.json',raw=fs.readFileSync(side,'utf8');for(const value of [secret,'not-audit-data',c.host,member])a.ok(!raw.includes(value));
  a.equal(fs.statSync(side).mode&0o777,0o600);
  await close(app);app=null;app=createGovernanceServer({savePath,journalMode});const again=await listen(app);
  a.deepEqual((await call(again,c.host)).data.transactions.rejectedRequests.rows,view.rows);a.equal(L.hash(app.getState()),before);
 }finally{if(app)await close(app);fs.rmSync(dir,{recursive:true,force:true});}
});
test('AUD-09 bounded audit, corrupt sidecar fails visibly without overwriting or mutating state',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-reject-bound-'));try{
  const state={rev:1,league:{period:0}},actor={id:'HOST',host:true},body={action:'settle'},err=Object.assign(Error('private message'),{code:'RESOLUTION_NOT_APPROVED'});
  const memory=R.open(null,'test');for(let i=0;i<R.LIMIT+3;i++)memory.record(state,actor,body,err);
  const v=memory.view();a.equal(v.rows.length,R.LIMIT);a.equal(v.droppedCount,3);a.equal(v.rows[0].seq,4);a.equal(v.storage,'memory_only');
  const file=path.join(dir,'season.json'),side=file+'.transaction-rejections.json';fs.writeFileSync(side,'corrupt');const bad=R.open(file,'test');a.equal(bad.view().status,'unavailable');bad.record(state,actor,body,err);a.equal(fs.readFileSync(side,'utf8'),'corrupt');a.equal(state.rev,1);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('AUD-09 insecure rejection sidecar is never read as available or replaced',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-reject-mode-')),file=path.join(dir,'season.json'),side=file+'.transaction-rejections.json',state={rev:1,league:{period:0}},actor={id:'HOST',host:true},body={action:'settle'},err=Object.assign(Error('private'),{code:'CONFLICT'});
 try{R.open(file,'test').record(state,actor,body,err);const bytes=fs.readFileSync(side);fs.chmodSync(side,0o644);let x=R.open(file,'test');a.equal(x.view().status,'unavailable');a.equal(x.view().rows.length,0);x.record(state,actor,body,err);a.deepEqual(fs.readFileSync(side),bytes);fs.chmodSync(side,0o600);const target=side+'.saved';fs.renameSync(side,target);fs.symlinkSync(target,side);x=R.open(file,'test');a.equal(x.view().status,'unavailable');x.record(state,actor,body,err);a.ok(fs.lstatSync(side).isSymbolicLink());a.deepEqual(fs.readFileSync(target),bytes);fs.unlinkSync(side);fs.symlinkSync(target+'.missing',side);x=R.open(file,'test');a.equal(x.view().status,'unavailable');x.record(state,actor,body,err);a.ok(fs.lstatSync(side).isSymbolicLink());}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
