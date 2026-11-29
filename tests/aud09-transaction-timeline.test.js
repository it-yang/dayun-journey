'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),W=require('../src/workspace'),L=require('../src/league');
function fixture(){const {state,credentials:c}=G.create();let s=state;return {c,token:i=>c.teams[i].members[0].token,go:(k,b)=>{s=G.transition(s,k,b);},get:()=>s,view:k=>W.view(s,k).transactions.timeline};}
function lease(f){const {go,token,c}=f,id='TIMELINE-LEASE';go(token(0),{action:'contractCreate',contract:{id,type:'vehicle_lease',counterpartyId:'T2',startPeriod:'Y1Q1',endPeriod:'Y1Q4',terms:{lessorTeamId:'T1',lesseeTeamId:'T2',vehicleId:'T1-gasoline-1',rentPerPeriod:10,deposit:5}}});go(token(0),{action:'contractOffer',contractId:id});go(token(1),{action:'contractCounter',contractId:id,termsPatch:{rentPerPeriod:12}});go(token(0),{action:'contractAccept',contractId:id});go(c.host,{action:'contractApprove',contractId:id});go(c.host,{action:'contractActivate',contractId:id});go(c.host,{action:'contractStageSettlement',contractId:id,input:{}});}
function submit(f){for(const team of f.c.teams){const ceo=team.members[0].token;f.go(ceo,{action:'propose',revision:f.get().teams[team.teamId].revision,reason:'timeline'});const h=f.get().teams[team.teamId].proposal.hash;for(const m of team.members.slice(0,5))f.go(m.token,{action:'vote',hash:h,approve:true});f.go(ceo,{action:'submit',hash:h});}f.go(f.c.host,{action:'settle',rev:f.get().rev});}
test('AUD-09 contract timeline counteroffer, real settlement and journal reference',()=>{const f=fixture();lease(f);const id='TIMELINE-LEASE';let t=f.view(f.c.host).rows.find(r=>r.id===id);a.deepEqual(t.events.map(e=>e.action),['contractCreate','contractOffer','contractCounter','contractAccept','contractApprove','contractActivate','contractStageSettlement']);a.ok(t.events.every(e=>e.at&&e.actor&&Number.isInteger(e.seq)));a.ok(t.risks.some(x=>x.code==='STAGED_NOT_SETTLED'));a.equal(f.view(f.token(2)).rows.length,0);const h=L.hash(f.get());a.throws(()=>f.go(f.token(2),{action:'contractStageSettlement',contractId:id,input:{}}));a.equal(L.hash(f.get()),h);submit(f);t=f.view(f.token(0)).rows.find(r=>r.id===id);const close=t.events.find(e=>e.action==='contractSettled');a.ok(close.at&&close.actor==='HOST');a.ok(close.journalIds.length>=2);a.ok(close.journalIds.every(id=>f.get().transactions.ledger.journals.some(j=>j.id===id)));a.equal(f.view(f.token(2)).rows.length,0);a.ok(!t.risks.some(x=>x.code==='STAGED_NOT_SETTLED'));});
test('AUD-09 resolution rejection and role isolation',()=>{const f=fixture();f.go(f.token(0),{action:'capitalResolutionPropose',id:'TIMELINE-RES',type:'capital_increase',companyId:'T1'});f.go(f.token(0),{action:'capitalResolutionVote',resolutionId:'TIMELINE-RES',vote:'no'});f.go(f.c.host,{action:'capitalResolutionClose',resolutionId:'TIMELINE-RES'});const t=f.view(f.token(0)).rows.find(x=>x.id==='TIMELINE-RES');a.equal(t.status,'rejected');a.equal(t.events.length,3);a.ok(t.events.every(e=>e.at&&e.actor));a.equal(t.risks[0].code,'RESOLUTION_REJECTED');a.equal(f.view(f.token(2)).rows.length,0);});
test('AUD-09 old history has unknown timestamps; read-only and private capital staging',()=>{const f=fixture();lease(f);const copy=structuredClone(f.get());for(const a of copy.audit)delete a.transactionRef;const h=L.hash(copy),t=W.view(copy,f.token(0)).transactions.timeline.rows.find(r=>r.id==='TIMELINE-LEASE');a.ok(t.events.every(e=>e.at===null&&e.seq===null));a.equal(L.hash(copy),h);f.go(f.c.host,{action:'capitalStage',type:'capitalIncrease',input:{id:'PRIVATE-CAP',companyId:'T1',investorId:'T2',amount:10,preMoneyValuation:100,resolutionId:'R'}});a.ok(f.view(f.c.host).rows.some(r=>r.id==='PRIVATE-CAP'));a.ok(!f.view(f.token(0)).rows.some(r=>r.id==='PRIVATE-CAP'));});

function capitalApproval(f,team,id){f.go(f.token(team),{action:'capitalResolutionPropose',id,type:'capital_increase',companyId:'T'+(team+1)});f.go(f.token(team),{action:'capitalResolutionVote',resolutionId:id,vote:'yes'});f.go(f.c.host,{action:'capitalResolutionClose',resolutionId:id});}
test('AUD-09 mixed batch exact capital references even for overlapping operation ID prefixes',()=>{
 const f=fixture();lease(f);capitalApproval(f,0,'CAP-R1');capitalApproval(f,2,'CAP-R2');
 for(const [id,companyId,investorId,resolutionId] of [['OP','T1','T2','CAP-R1'],['OP:extra','T3','T4','CAP-R2']])f.go(f.c.host,{action:'capitalStage',type:'capitalIncrease',input:{id,companyId,investorId,resolutionId,amount:10,preMoneyValuation:1000}});
 const pending=f.view(f.c.host).rows.filter(r=>r.kind==='capital');a.equal(pending.length,2);a.ok(pending.every(r=>r.status==='pending'&&r.risks.length===1&&r.risks[0].code==='STAGED_NOT_SETTLED'));
 submit(f);const rows=f.view(f.c.host).rows.filter(r=>r.kind==='capital');
 a.equal(rows.length,2);const batch=f.get().transactions.settlementHistory.at(-1);
 for(const r of rows){a.equal(r.status,'settled');a.deepEqual(r.risks,[]);const close=r.events.at(-1);a.equal(close.action,'capitalSettled');a.equal(close.actor,'HOST');a.ok(close.at);a.deepEqual(close.journalIds,['CAP:'+r.id+':capital-increase']);a.deepEqual(batch.operationJournalRefs.find(x=>x.id===r.id).journalIds,close.journalIds);a.ok(close.journalIds.every(id=>f.get().transactions.ledger.journals.some(j=>j.id===id&&j.periodId==='Y1Q1')));}
 a.equal(f.view(f.token(0)).rows.filter(r=>r.kind==='capital'||r.kind==='crisis').length,0);
 const legacy=structuredClone(f.get());for(const a of legacy.audit)delete a.transactionRef;
 const p=W.view(legacy,f.c.host).transactions.timeline.rows.filter(r=>r.kind==='capital');a.equal(p.length,2);a.ok(p.every(r=>r.events.length===1&&r.events[0].action==='capitalSettled'));
});
test('AUD-09 unapproved staged capital remains pending after failed official settlement without fake references',()=>{
 const f=fixture();capitalApproval(f,0,'GOOD-R');
 f.go(f.c.host,{action:'capitalStage',type:'capitalIncrease',input:{id:'GOOD',companyId:'T1',investorId:'T2',amount:10,preMoneyValuation:1000,resolutionId:'GOOD-R'}});
 f.go(f.c.host,{action:'capitalStage',type:'capitalIncrease',input:{id:'BAD',companyId:'T3',investorId:'T4',amount:10,preMoneyValuation:1000,resolutionId:'MISSING'}});
 a.ok(f.view(f.c.host).rows.find(r=>r.id==='BAD').risks.some(x=>x.code==='RESOLUTION_NOT_CONFIRMED'));
 a.throws(()=>submit(f),/决议/);
 const h=L.hash(f.get());a.throws(()=>f.go(f.c.host,{action:'settle',rev:f.get().rev}));a.equal(L.hash(f.get()),h);
 a.equal(f.get().league.period,0);a.equal(f.get().transactions.settlementHistory.length,0);
 for(const r of f.view(f.c.host).rows.filter(r=>r.kind==='capital')){a.equal(r.status,'pending');a.ok(r.events.every(e=>e.journalIds.length===0&&e.action!=='capitalSettled'));}
});

function cancel(f,kind,id,patch={}){return {action:'transactionCancelPending',kind,id,reason:'核对后撤销未入账动作',rev:f.get().rev,expectedPeriod:f.get().league.period+1,confirm:true,...patch};}
test('AUD-09 failed mixed settlement recovers by cancelling only invalid pending capital and retries without double posting',()=>{
 const f=fixture();capitalApproval(f,0,'RECOVERY-R');
 f.go(f.c.host,{action:'capitalStage',type:'capitalIncrease',input:{id:'RECOVERY-GOOD',companyId:'T1',investorId:'T2',amount:10,preMoneyValuation:1000,resolutionId:'RECOVERY-R'}});
 f.go(f.c.host,{action:'capitalStage',type:'capitalIncrease',input:{id:'RECOVERY-BAD',companyId:'T3',investorId:'T4',amount:10,preMoneyValuation:1000,resolutionId:'MISSING'}});
 a.throws(()=>submit(f),/决议/);const before=L.hash(f.get()),b=cancel(f,'capital','RECOVERY-BAD');
 for(const [key,body] of [[f.token(0),b],[f.c.host,{...b,rev:-1}],[f.c.host,{...b,confirm:false}],[f.c.host,{...b,expectedPeriod:-1}]]){a.throws(()=>f.go(key,body));a.equal(L.hash(f.get()),before);}
 const ledger=L.hash(f.get().transactions.ledger),league=L.hash(f.get().league);
 f.go(f.c.host,b);a.equal(L.hash(f.get().transactions.ledger),ledger);a.equal(L.hash(f.get().league),league);
 a.equal(f.get().transactions.pending.capitalActions.length,1);const row=f.view(f.c.host).rows.find(r=>r.id==='RECOVERY-BAD');a.equal(row.status,'cancelled-pending');a.equal(row.events.at(-1).reason,b.reason);a.equal(row.events.at(-1).actor,'HOST');a.deepEqual(row.events.at(-1).journalIds,[]);
 a.equal(f.view(f.token(2)).rows.some(r=>r.id==='RECOVERY-BAD'),false);
 a.throws(()=>f.go(f.c.host,{action:'capitalStage',type:'capitalIncrease',input:{id:'RECOVERY-BAD'}}));
 f.go(f.c.host,{action:'settle',rev:f.get().rev});a.equal(f.get().league.period,1);a.deepEqual(f.get().transactions.settlementHistory.at(-1).operationJournalRefs.map(r=>r.id),['RECOVERY-GOOD']);
 a.equal(f.get().transactions.ledger.journalIds.filter(id=>id==='CAP:RECOVERY-GOOD:capital-increase').length,1);a.ok(!f.get().transactions.ledger.journalIds.some(id=>id.startsWith('CAP:RECOVERY-BAD:')));
 const settled=L.hash(f.get());a.throws(()=>f.go(f.c.host,cancel(f,'capital','RECOVERY-GOOD')));a.equal(L.hash(f.get()),settled);
});
test('AUD-09 cancelled contract staging can be corrected and staged again without terminating contract',()=>{
 const f=fixture();lease(f);const id='TIMELINE-LEASE',b=cancel(f,'contract',id);
 f.go(f.c.host,b);a.equal(f.get().transactions.pending.periodId,null);a.equal(f.get().transactions.contracts[id].status,'active');
 let t=f.view(f.token(0)).rows.find(r=>r.id===id);a.equal(t.events.at(-1).action,'transactionCancelPending');a.equal(t.events.at(-1).reason,b.reason);a.ok(!t.risks.some(r=>r.code==='STAGED_NOT_SETTLED'));a.equal(f.view(f.token(2)).rows.length,0);
 f.go(f.c.host,{action:'contractStageSettlement',contractId:id,input:{}});submit(f);t=f.view(f.token(0)).rows.find(r=>r.id===id);a.equal(t.events.at(-1).action,'contractSettled');a.equal(t.events.filter(e=>e.action==='contractStageSettlement').length,2);a.equal(t.events.filter(e=>e.action==='contractSettled').length,1);
});
test('AUD-09 year-end crisis pending cancellation retains audit but does not change crisis balances',()=>{
 const f=fixture();for(let i=0;i<3;i++)submit(f);
 f.go(f.c.host,{action:'crisisStage',teamId:'T1',type:'repay',input:{id:'CANCEL-CRISIS',amount:10}});
 const before=L.hash(f.get().transactions.crisisTeams),ledger=L.hash(f.get().transactions.ledger);
 f.go(f.c.host,cancel(f,'crisis','CANCEL-CRISIS'));a.equal(L.hash(f.get().transactions.crisisTeams),before);a.equal(L.hash(f.get().transactions.ledger),ledger);
 a.equal(f.view(f.c.host).rows.find(r=>r.id==='CANCEL-CRISIS').status,'cancelled-pending');a.equal(f.view(f.token(0)).rows.some(r=>r.id==='CANCEL-CRISIS'),false);
 a.throws(()=>f.go(f.c.host,{action:'crisisStage',teamId:'T1',type:'repay',input:{id:'CANCEL-CRISIS',amount:10}}));
 submit(f);a.equal(f.get().league.period,4);a.equal(f.get().transactions.settlementHistory.at(-1).crisisOperationCount,0);
});
