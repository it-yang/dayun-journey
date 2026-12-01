'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),L=require('../src/league'),R=require('../src/minute-dispatch-v5'),M=require('../src/maintenance-completion-v5');
function fixture(){
 const config=structuredClone(require('../config/league.json'));config.years=5;config.gates.fastbus=1;config.dispatchPolicy=structuredClone(require('../config/dispatch-policy.example.json'));config.dispatchRosterArchive=true;config.initialVehicles={diesel:2,gasoline:0,electric:0};
 let {state:s,credentials:c}=G.create({config});const key=c.teams[0].members[0].token,o=R.options(s,key),v=o.vehicles[0].id;
 const activities=[{id:'trip1',kind:'trip',vehicleId:v,driverId:o.drivers[0],day:1,startMinute:360,endMinute:420,businessId:'fastbus',routeId:'fastbus',direction:'forward'},{id:'work1',kind:'maintenance',vehicleId:v,day:1,startMinute:480,endMinute:600}];
 s=G.transition(s,key,{action:'attachDispatchCap',confirm:true,businessId:'fastbus',expectedPeriod:o.period,revision:o.revision,roster:{expectedPeriod:o.period,revision:o.revision,contextFingerprint:o.contextFingerprint,activities}});
 for(const t of c.teams){const k=t.members[0].token;s=G.transition(s,k,{action:'propose',revision:s.teams[t.teamId].revision,reason:'maintenance test'});const hash=s.teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,5))s=G.transition(s,m.token,{action:'vote',hash,approve:true});s=G.transition(s,k,{action:'submit',hash});}
 s=G.transition(s,c.host,{action:'settle',rev:s.rev,expectedPeriod:1});
 const h=R.history(s,key,1);a.equal(h.status,'archived');a.equal(s.league.history[0].rows[0].financialCloseAudit.status,'reconciled');
 return {s,c,key,input:{period:1,activityId:'work1',vehicleId:v,day:1,startMinute:490,endMinute:590,proofHash:h.proofHash,confirm:true}};
}
test('AUD34 actual settled roster binds teaching completion to approved vehicle, window and actor without posting',()=>{
 const {s,key,input}=fixture(),before=L.hash(s),reg=[],r=M.recordCompletion(s,key,reg,input);
 a.equal(r.completion.status,'completed_teaching');a.equal(r.completion.minutes,100);a.equal(r.completion.teamId,'T1');a.equal(r.completion.role,'CEO');a.equal(r.completion.actualCompletionVerified,false);a.equal(r.completion.additionalExpenseWan,0);a.equal(r.gameHash,before);a.equal(L.hash(s),before);a.deepEqual(reg,[]);a.equal(r.register.length,1);
 a.throws(()=>M.recordCompletion(s,key,r.register,input),{code:'MAINTENANCE_COMPLETION_DUPLICATE'});
});
test('AUD34 completion refuses cross-team and unauthorized actor, unapproved time, source or financial input',()=>{
 const {s,c,key,input}=fixture(),before=L.hash(s);
 for(const patch of [{startMinute:479},{endMinute:601},{day:2},{endMinute:490}])a.throws(()=>M.recordCompletion(s,key,[],{...input,...patch}),{code:'MAINTENANCE_WINDOW_INVALID'});
 for(const patch of [{activityId:'trip1'},{vehicleId:'T2-diesel-1'},{proofHash:'invalid'}])a.throws(()=>M.recordCompletion(s,key,[],{...input,...patch}),{code:'MAINTENANCE_SOURCE_UNVERIFIED'});
 a.throws(()=>M.recordCompletion(s,key,[],{...input,additionalExpenseWan:1}),{code:'MAINTENANCE_COMPLETION_INVALID'});
 a.throws(()=>M.recordCompletion(s,c.host,[],input),{code:'FORBIDDEN'});
 a.throws(()=>M.recordCompletion(s,c.teams[0].members.find(m=>m.role==='HR').token,[],input),{code:'FORBIDDEN'});
 a.throws(()=>M.recordCompletion(s,c.teams[1].members[0].token,[],input),{code:'MAINTENANCE_SOURCE_UNVERIFIED'});
 a.equal(L.hash(s),before);
});

test('AUD34 teaching completion HTTP persists via snapshot and WAL, with role, revision and team isolation',async()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),D=require('../src/durable-store'),{createGovernanceServer}=require('../governance-server');
 const {s,c,key,input}=fixture(),beforeLeague=L.hash(s.league),beforeTransactions=L.hash(s.transactions);
 for(const journalMode of [false,true]){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-maint-live-')),savePath=path.join(dir,'season.json');let app;
  const stop=async()=>{if(app?.server.listening)await new Promise(r=>app.server.close(r));};
  const start=async()=>{app=createGovernanceServer({savePath,journalMode});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));};
  try{
   D.write(savePath,s);await start();
   const req=async(token,body)=>{const res=await fetch('http://127.0.0.1:'+app.server.address().port+'/api/minute-dispatch'+(body?'':'?historyPeriod=1'),{method:body?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,data:await res.json()};};
   const h=await req(key);a.equal(h.status,200);a.equal(h.data.rev,s.rev);a.equal(h.data.canRecordCompletion,true);a.deepEqual(h.data.completionRecords,[]);
   const b={action:'recordMaintenanceCompletion',rev:h.data.rev,input},before=L.hash(app.getState());
   const hr=c.teams[0].members.find(m=>m.role==='HR').token;
   a.equal((await req(hr,b)).status,403);a.equal((await req(c.teams[1].members[0].token,b)).status,400);a.equal((await req(key,{...b,rev:b.rev-1})).status,409);a.equal(L.hash(app.getState()),before);
   const saved=await req(key,b);a.equal(saved.status,200);a.equal(saved.data.completionRecords.length,1);a.equal(saved.data.completionRecords[0].minutes,100);a.equal(saved.data.rev,s.rev+1);a.equal(app.getState().audit.at(-1).action,b.action);
   a.equal((await req(key,{...b,rev:saved.data.rev})).data.code,'MAINTENANCE_COMPLETION_DUPLICATE');
   a.equal(L.hash(app.getState().league),beforeLeague);a.equal(L.hash(app.getState().transactions),beforeTransactions);
   await stop();await start();const recovered=await req(key);a.deepEqual(recovered.data.completionRecords,saved.data.completionRecords);a.equal(recovered.data.rev,saved.data.rev);
   const other=await req(c.teams[1].members[0].token);a.deepEqual(other.data.completionRecords,[]);a.equal((await req(hr)).data.canRecordCompletion,false);
   a.equal(L.hash(app.getState().league),beforeLeague);a.equal(L.hash(app.getState().transactions),beforeTransactions);
  }finally{await stop();fs.rmSync(dir,{recursive:true,force:true});}
 }
});
