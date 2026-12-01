'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),L=require('../src/league'),R=require('../src/minute-dispatch-v5'),M=require('../src/maintenance-completion-v5');
function fixture({replaceMaintenance=false,forceFastbus=false}={}){
 const config=structuredClone(require('../config/league.json'));config.years=5;config.gates.fastbus=1;config.dispatchPolicy=structuredClone(require('../config/dispatch-policy.example.json'));config.dispatchRosterArchive=true;config.initialVehicles={diesel:2,gasoline:0,electric:0};
 let {state:s,credentials:c}=G.create({config});const key=c.teams[0].members[0].token;if(forceFastbus)s=G.transition(s,key,{action:'edit',revision:s.teams.T1.revision,patch:{weights:Object.fromEntries(Object.keys(s.teams.T1.draft.weights).map(id=>[id,id==='fastbus'?100:0]))}});const o=R.options(s,key),v=o.vehicles[0].id;
 const activities=[{id:'trip1',kind:'trip',vehicleId:v,driverId:o.drivers[0],day:1,startMinute:360,endMinute:420,businessId:'fastbus',routeId:'fastbus',direction:'forward'},{id:'work1',kind:'maintenance',vehicleId:v,day:1,startMinute:480,endMinute:600}];
 if(replaceMaintenance)activities[1]={...activities[0],id:'trip2',startMinute:480,endMinute:600};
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

test('AUD34 next-quarter maintenance evidence uses actual settled dispatch, read-only and own-team scoped',()=>{
 let {s,c,key,input}=fixture();
 const prior=L.hash(s.league);
 s=G.transition(s,key,{action:'recordMaintenanceCompletion',rev:s.rev,input});
 a.equal(L.hash(s.league),prior);
 a.equal(R.history(s,key,1).recoveryEvidence[0].status,'awaiting_next_close');
 for(const t of c.teams){const k=t.members[0].token;s=G.transition(s,k,{action:'propose',revision:s.teams[t.teamId].revision,reason:'next quarter evidence'});const hash=s.teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,5))s=G.transition(s,m.token,{action:'vote',hash,approve:true});s=G.transition(s,k,{action:'submit',hash});}
 s=G.transition(s,c.host,{action:'settle',rev:s.rev,expectedPeriod:2});
 const before=L.hash(s),e=R.history(s,key,1).recoveryEvidence[0],h=s.league.history[1],assigned=h.assignments.find(x=>x.vehicleId===input.vehicleId&&x.teamId==='T1');
 a.equal(e.status,assigned?'assigned_next_quarter':'not_observed_in_own_dispatch');
 a.equal(e.causalRecoveryVerified,false);a.equal(e.accountingEffect,'none');a.equal(L.hash(s),before);
 if(assigned){a.equal(e.businessId,assigned.businessId);a.equal(e.modeledKm,h.rows.find(x=>x.teamId==='T1').energyLedger.rows.find(x=>x.vehicleId===input.vehicleId).km);}
 const tampered=structuredClone(s);tampered.maintenanceCompletions[0].proofHash='bad';a.equal(R.history(tampered,key,1).recoveryEvidence[0].status,'review_required');
 const badClose=structuredClone(s);badClose.league.history[1].rows.find(x=>x.teamId==='T1').financialCloseAudit.status='invalid';a.equal(R.history(badClose,key,1).recoveryEvidence[0].status,'review_required');
 a.deepEqual(R.history(s,c.teams[1].members[0].token,1).completionRecords,[]);
});


test('AUD34 next-quarter recovery refuses conflicting business, powertrain, route and modeled mileage provenance',()=>{
 const review=require('../src/maintenance-recovery-evidence-v5').review,vehicleId='T1-v',activityId='repair',teamId='T1',period=1,proofHash='proof',rosterHash='roster';
 const window={vehicleId,activityId,day:1,startMinute:480,endMinute:600};
 const record={...window,id:JSON.stringify([teamId,period,activityId]),teamId,period,proofHash,rosterHash,status:'completed_teaching',accountingEffect:'none',additionalExpenseWan:0,actualCompletionVerified:false,minutes:120};
 const assignment={vehicleId,teamId,periodId:'Y1Q2',businessId:'fastbus',propulsion:'diesel',lineId:'route-A'};
 const energy={vehicleId,businessId:'fastbus',propulsion:'diesel',lineId:'route-A',km:120.5,source:'modeled-equal-allocation'};
 const input={teamId,period,windows:[window],records:[record],proofHash,rosterHash,league:{period:2,config:{years:5},history:[{}, {periodId:'Y1Q2',assignments:[assignment],rows:[{teamId,financialCloseAudit:{status:'reconciled'},energyLedger:{teamId,periodId:'Y1Q2',source:'teaching-model-not-actual',actualCalibrationVerified:false,rows:[energy]}}]}]}};
 const get=x=>review(x)[0];const good=get(input);a.equal(good.status,'assigned_next_quarter');a.equal(good.businessId,'fastbus');a.equal(good.modeledKm,120.5);a.equal(good.causalRecoveryVerified,false);
 for(const edit of [l=>l.rows[0].businessId='other',l=>l.rows[0].propulsion='electric',l=>l.rows[0].lineId='route-B',l=>l.rows[0].km=120.501,l=>l.rows[0].source='import',l=>l.source='import',l=>l.actualCalibrationVerified=true,l=>l.rows={},l=>l.rows.push({...l.rows[0]})]){const x=structuredClone(input);edit(x.league.history[1].rows[0].energyLedger);const before=JSON.stringify(x),r=get(x);a.equal(r.status,'review_required');a.equal(r.modeledKm,undefined);a.equal(JSON.stringify(x),before);}
 const x=structuredClone(input);x.records=[null];a.equal(get(x).status,'review_required');const sold=structuredClone(input);sold.league.history[1].assignments[0].teamId='T2';const r=get(sold);a.equal(r.status,'not_observed_in_own_dispatch');a.equal(r.businessId,undefined);
});


test('AUD34 archived capacity validates exact quarter/team/business/seat limit and actual posted served units',()=>{
 const teamId='T1',period=1,parameterHash='frozen',cap={source:'approved-roster-cap-v1',teamId,period,parameterHash,businessId:'fastbus',proofHash:'proof',seatTrips:39,rows:[{seatTrips:39}]};
 const row={teamId,financialCloseAudit:{teamId,periodId:'Y1Q1',status:'reconciled'},dispatchCapacityLimit:{source:cap.source,businessId:cap.businessId,proofHash:cap.proofHash,seatTrips:39,accountingBasis:'representative-day-costs-unchanged'},byBusiness:[{id:'fastbus',servedUnits:39}]};
 const before=JSON.stringify({cap,row});a.equal(R.verifiedCapacity(cap,row,teamId,period,parameterHash),true);
 for(const change of [r=>r.dispatchCapacityLimit.seatTrips=40,r=>r.dispatchCapacityLimit.businessId='county_route',r=>r.dispatchCapacityLimit.source='import',r=>r.dispatchCapacityLimit.accountingBasis='extra-cost',r=>r.dispatchCapacityLimit.proofHash='other',r=>r.financialCloseAudit.periodId='Y1Q2',r=>r.financialCloseAudit.teamId='T2',r=>r.financialCloseAudit.status='review-required',r=>r.byBusiness[0].servedUnits=40,r=>r.byBusiness.push({...r.byBusiness[0]})]){
  const x=JSON.parse(JSON.stringify(row));change(x);a.equal(R.verifiedCapacity(cap,x,teamId,period,parameterHash),false);
 }
 a.equal(R.verifiedCapacity({...cap,rows:[{seatTrips:38}]},row,teamId,period,parameterHash),false);
 a.equal(R.verifiedCapacity(cap,row,teamId,period,'other'),false);
 a.equal(JSON.stringify({cap,row}),before);
});
test('AUD34 planned maintenance replaces a real trip in the teaching roster and limits fastbus capacity without retroactive posting',()=>{
 const m=fixture({forceFastbus:true}),c=fixture({forceFastbus:true,replaceMaintenance:true});
 const mh=R.history(m.s,m.key,1),ch=R.history(c.s,c.key,1);
 a.equal(mh.seatTrips,39);a.equal(ch.seatTrips,78);a.equal(mh.maintenanceWindows[0].minutes,120);a.deepEqual(ch.maintenanceWindows,[]);
 const mr=m.s.league.history[0].rows[0],cr=c.s.league.history[0].rows[0];
 const mb=mr.byBusiness.find(b=>b.id==='fastbus'),cb=cr.byBusiness.find(b=>b.id==='fastbus');
 a.ok(mb.servedUnits<=39);a.ok(cb.servedUnits<=78);a.equal(mr.financialCloseAudit.status,'reconciled');a.equal(cr.financialCloseAudit.status,'reconciled');
 for(const v of [m,c]){const h=v.s.league.history[0];a.ok(h.pools.every(p=>p.gross===p.external+p.served+p.unmet));for(const r of h.results.filter(r=>r.businessId==='fastbus')){a.equal(r.revenuePolicy,'ticket_gross');a.equal(r.gmv,r.recognizedRevenue);a.equal(r.supplierSettlement,0);}}
 const league=L.hash(m.s.league),transactions=L.hash(m.s.transactions);
 const next=G.transition(m.s,m.key,{action:'recordMaintenanceCompletion',rev:m.s.rev,input:m.input});
 a.equal(L.hash(next.league),league);a.equal(L.hash(next.transactions),transactions);
 const bad=structuredClone(m.s);bad.league.history[0].rows[0].dispatchCapacityLimit.seatTrips++;
 a.throws(()=>R.history(bad,m.key,1),/历史排班与结算不一致/);a.throws(()=>M.recordCompletion(bad,m.key,[],m.input),/历史排班与结算不一致/);
});
