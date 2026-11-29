'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),L=require('../src/league'),H=require('../src/ai-host-v5');
const choose=(s,key,id='local-suggestion')=>G.view(s,key).eventScenarios.find(x=>x.id===id);
const request=x=>({action:'event',event:x.event,rev:x.rev,expectedPeriod:x.period,scenarioId:x.id,scenarioFingerprint:x.fingerprint,confirm:true});
test('事件剧本仅主持人可预览及确认，拒绝篡改、旧版本和无确认；撤销保留审计',()=>{
 const {state:s,credentials:c}=G.create(),member=c.teams[0].members[0].token;
 const x=choose(s,c.host),b=request(x),before=L.hash(s);
 a.equal(G.view(s,member).eventScenarios,undefined);
 a.equal(L.hash(s),before);
 a.equal(x.source,'local-rule');
 a.deepEqual(x.event,{diesel:1.25});
 a.throws(()=>G.transition(s,member,b),{code:'FORBIDDEN'});
 a.throws(()=>G.transition(s,c.host,{...b,confirm:false}),{code:'CONFLICT'});
 a.throws(()=>G.transition(s,c.host,{...b,event:{diesel:1.26}}),{code:'CONFLICT'});
 a.throws(()=>G.transition(s,c.host,{...b,scenarioFingerprint:'fake'}),{code:'CONFLICT'});
 const n=G.transition(s,c.host,b);
 a.equal(n.league,s.league);a.deepEqual(n.event,x.event);
 a.equal(n.audit.at(-1).eventChange.scenario.id,x.id);
 a.throws(()=>G.transition(n,c.host,b),{code:'CONFLICT'});
 const undo=G.transition(n,c.host,{action:'undoEvent',rev:n.rev});
 a.deepEqual(undo.event,s.event);a.equal(undo.audit.at(-1).eventChange.undoOf,n.rev);
});
test('共享短途市场仅用于本地教学建议，冻结后不可选择；结算和快巴对账保持原规则',()=>{
 let {state:s,credentials:c}=G.create({config:{...require('../config/league.json'),years:5}});
 s=H.transition(s,c.host,{action:'enable',rev:s.rev});
 s=H.transition(s,c.host,{action:'arm',rev:s.rev,minutes:5,confirm:true});
 const x=choose(s,c.host,'mixed-energy');
 s=G.transition(s,c.host,request(x));
 a.equal(H.preview(s,c.host).arm.status,'context-changed');
 for(const t of c.teams){
  const key=t.members[0].token;
  s=G.transition(s,key,{action:'propose',revision:s.teams[t.teamId].revision,reason:'剧本经营验证'});
  a.equal(G.view(s,c.host).eventScenarios.length,0);
  const hash=s.teams[t.teamId].proposal.hash;
  for(const m of t.members)s=G.transition(s,m.token,{action:'vote',hash,approve:true});
  s=G.transition(s,key,{action:'submit',hash});
 }
 s=G.transition(s,c.host,{action:'settle',rev:s.rev,expectedPeriod:1});
 a.equal(s.league.period,1);
 for(const r of s.league.history[0].rows){a.equal(r.financialCloseAudit.status,'reconciled');a.ok(r.byBusiness.some(b=>b.id==='fastbus'));}
 const pool=s.league.history[0].pools.find(p=>p.poolId==='short_trip_shared');
 a.ok(pool);a.equal(pool.gross,pool.external+pool.served+pool.unmet);
 const next=choose(s,c.host);a.equal(next.period,2);a.ok(next.rationale.includes('上一季共享短途市场')||next.rationale.includes('暂无有效'));
 a.throws(()=>G.transition(s,c.host,request(x)),{code:'CONFLICT'});
});
test('真实HTTP剧本发布、同版本竞争及WAL重启保持撤销证据',async()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-event-')),file=path.join(dir,'season.json');
 const {createGovernanceServer}=require('../governance-server');let app,url,c;
 async function start(initial){app=createGovernanceServer({savePath:file,journalMode:true});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+app.server.address().port;if(initial)c=app.credentials;}
 async function close(){await new Promise(r=>app.server.close(r));app=null;}
 async function req(key,b){const r=await fetch(url+(b?'/api/action':'/api/state'),{method:b?'POST':'GET',headers:{authorization:'Bearer '+key,'content-type':'application/json'},...(b?{body:JSON.stringify(b)}:{})});return {status:r.status,body:await r.json()};}
 try{
  await start(true);
  const state=(await req(c.host)).body,x=state.eventScenarios.find(x=>x.id==='diesel-up'),b=request(x);
  a.equal((await req(c.teams[0].members[0].token,b)).status,403);
  const rs=await Promise.all([req(c.host,b),req(c.host,b)]);
  a.deepEqual(rs.map(r=>r.status).sort(),[200,409]);
  const hash=L.hash(app.getState());await close();await start(false);
  a.equal(L.hash(app.getState()),hash);
  const n=(await req(c.host)).body;
  const undo=await req(c.host,{action:'undoEvent',rev:n.rev,expectedPeriod:1});
  a.equal(undo.status,200,JSON.stringify(undo.body));a.deepEqual(undo.body.event,{});
  const after=L.hash(app.getState());await close();await start(false);a.equal(L.hash(app.getState()),after);
  a.equal(app.getState().audit.filter(x=>x.action==='event').length,1);
  a.equal(app.getState().audit.filter(x=>x.action==='undoEvent').length,1);
 }finally{if(app)await close();fs.rmSync(dir,{recursive:true,force:true});}
});
