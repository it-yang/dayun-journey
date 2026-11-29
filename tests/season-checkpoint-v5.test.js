'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const G=require('../src/governance'),L=require('../src/league'),W=require('../src/incremental-store'),{manager}=require('../src/season-manager-v5'),{createAdminServer}=require('../src/season-admin-http-v5'),{createGovernanceServer}=require('../governance-server');
const listen=app=>new Promise(r=>app.server.listen(0,'127.0.0.1',r));
const close=app=>new Promise(r=>app.server.close(r));
async function action(app,key,b){const res=await fetch('http://127.0.0.1:'+app.server.address().port+'/api/action',{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(b)});const body=await res.json();a.equal(res.status,200,JSON.stringify(body));return body;}
async function quarter(app,c){for(const t of c.teams){const key=t.members[0].token;await action(app,key,{action:'propose',revision:app.getState().teams[t.teamId].revision,reason:'恢复连续经营验收'});const hash=app.getState().teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,5))await action(app,m.token,{action:'vote',hash,approve:true});await action(app,key,{action:'submit',hash});}await action(app,c.host,{action:'settle',rev:app.getState().rev});}
test('成功结算自动备份、两赛季隔离及恢复后真实连续经营，保留快巴财务与原档',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-checkpoint-'));let app,recovered;
 try{
  const m=manager(root),config=structuredClone(require('../config/league.json'));config.years=5;config.gates.fastbus=1;
  m.create('one',{config});m.create('two',{config});
  const c=JSON.parse(fs.readFileSync(path.join(root,'active/one/credentials.json'),'utf8'));
  app=m.open('one');await listen(app);
  const rejected=await fetch('http://127.0.0.1:'+app.server.address().port+'/api/action',{method:'POST',headers:{authorization:'Bearer '+c.host,'content-type':'application/json'},body:JSON.stringify({action:'settle',rev:-1})});a.equal(rejected.status,409);await quarter(app,c);
  const s=app.getState(),report=m.backupList('one'),backup=report.backups[0];
  a.equal(report.checkpoint.ok,true);a.equal(backup.rejectionAudit.status,'included');a.equal(backup.rejectionAudit.rows,1);a.equal(backup.period,1);a.equal(backup.stateHash,L.hash(s));a.equal(m.backupList('two').backups.length,0);
  const old=L.hash(s);await close(app);app=null;
  a.throws(()=>m.backupRecover('two',backup.id,'copy',{confirm:true,expectedSeasonFingerprint:backup.seasonFingerprint,expectedStateHash:backup.stateHash}));
  const r=m.backupRecover('one',backup.id,'copy',{confirm:true,expectedSeasonFingerprint:backup.seasonFingerprint,expectedStateHash:backup.stateHash});a.equal(r.isolated,true);a.equal(m.list().length,2);
  recovered=createGovernanceServer({savePath:path.join(root,'recovery',r.recoveryId,'season.json'),journalMode:true});await listen(recovered);
  a.equal(L.hash(recovered.getState()),old);const rr=await fetch('http://127.0.0.1:'+recovered.server.address().port+'/api/workspace',{headers:{authorization:'Bearer '+c.host}});const audit=(await rr.json()).transactions.rejectedRequests;a.equal(audit.totalRecorded,1);a.equal(audit.rows[0].code,'CONFLICT');await quarter(recovered,c);const n=recovered.getState();a.equal(n.league.period,2);
  a.deepEqual(n.league.history[0],s.league.history[0]);a.equal(n.league.history[0].rows.length,8);a.ok(n.league.history[1].rows.every(row=>row.financialCloseAudit.status==='reconciled'&&row.byBusiness.some(b=>b.id==='fastbus')));
  a.equal(L.hash(W.recover(path.join(root,'active/one/season.json')).state),old);
 }finally{if(recovered)await close(recovered);if(app)await close(app);fs.rmSync(root,{recursive:true,force:true});}
});
test('备份库锁冲突明确告警，已完成结算不回滚，停止后可补备份',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-checkpoint-fail-'));let app,unlock;
 try{const m=manager(root);m.create('one',{years:5});const c=JSON.parse(fs.readFileSync(path.join(root,'active/one/credentials.json'),'utf8'));app=m.open('one');await listen(app);unlock=require('../src/durable-store').lock(path.join(root,'backups/one'));await quarter(app,c);a.equal(app.getState().league.period,1);unlock();unlock=null;const r=m.backupList('one');a.equal(r.checkpoint.ok,false);a.equal(r.backups.length,0);await close(app);app=null;a.equal(m.backupCreate('one','manual').period,1);}finally{if(unlock)unlock();if(app)await close(app);fs.rmSync(root,{recursive:true,force:true});}
});
test('真实管理HTTP备份查询、校验和隔离恢复，拒绝未认证、错误指纹及路径',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-backup-admin-'));const token=crypto.randomBytes(32).toString('hex'),app=createAdminServer({root,token});const base='http://127.0.0.1:'+await app.listen();
 async function req(b,key=token){const r=await fetch(base+'/api/seasons',{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(b)});return {status:r.status,body:await r.json()};}
 try{
  a.equal((await req({action:'create',id:'one',years:5})).status,200);a.equal((await req({action:'backupList',id:'one'},'bad')).status,401);
  a.equal((await req({action:'backupCreate',id:'one',backupId:'first'})).status,200);
  const m=(await req({action:'backupVerify',id:'one',backupId:'first'})).body.result;
  const b={action:'backupRecover',id:'one',backupId:'first',recoveryId:'copy',confirm:true,expectedSeasonFingerprint:m.seasonFingerprint,expectedStateHash:m.stateHash};
  a.equal((await req({...b,recoveryId:'../bad'})).status,400);a.equal((await req({...b,expectedStateHash:'bad'})).status,400);
  fs.writeFileSync(path.join(root,'active/one/season.json'),'corrupt');
  a.equal(app.manager.list()[0].damaged,true);a.equal((await req(b)).status,200);a.equal((await req(b)).status,400);
  a.equal(fs.readFileSync(path.join(root,'active/one/season.json'),'utf8'),'corrupt');a.equal(app.manager.list().length,1);
 }finally{await app.close();fs.rmSync(root,{recursive:true,force:true});}
});
