'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {createGovernanceServer}=require('../governance-server');
const defaults=require('../config/league.json');
const L=require('../src/league');
async function withServer(fn,setup){
 const app=createGovernanceServer({config:structuredClone(defaults)});
 if(setup)setup(app.getState());
 await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+app.server.address().port;
 async function call(token,body,status=200,code){
  const res=await fetch(base+'/api/action',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
  const data=await res.json();a.equal(res.status,status,JSON.stringify(data));
  if(code)a.equal(data.code,code,JSON.stringify(data));
  return data;
 }
 async function reject(token,body,status,code){
  const state=app.getState(),before=L.hash(state);
  await call(token,body,status,code);
  a.equal(L.hash(app.getState()),before,'rejected HTTP request must not mutate state, revision, pending batch, audit or ledgers');
 }
 try{await fn(app,call,reject);}
 finally{await new Promise(resolve=>app.server.close(resolve));}
}
const contracts=['customer_service','vehicle_lease','vehicle_sale','route_right_transfer','joint_operation','equity_transfer'];
for(const type of contracts)test('AUD-07 contract staging rejection: '+type,()=>withServer(async(app,call,reject)=>{
 const c=app.credentials,member=c.teams[0].members[0].token;
 const body={action:'contractStageSettlement',contractId:'NEG-C',input:{}};
 await reject(member,body,403,'FORBIDDEN');
 await reject(c.host,{...body,expectedPeriod:-1},409,'CONFLICT');
 await reject(c.host,{...body,contractId:'MISSING'},400,'CONTRACT_NOT_FOUND');
 await reject(c.host,body,400,'CONTRACT_NOT_ACTIVE');
 // Isolated active-contract and pending-batch fixtures: deliberately not lifecycle acceptance.
 const s=app.getState();s.transactions.contracts['NEG-C'].status='active';
 s.transactions.pending.periodId='Y1Q1';
 s.transactions.pending.contractSettlements.push({contractId:'NEG-C',input:{periodId:'Y1Q1'}});
 await reject(c.host,body,400,'CONTRACT_ALREADY_STAGED');
},s=>{s.transactions.contracts['NEG-C']={id:'NEG-C',type,status:'draft'};}));
const capitals=['capitalIncrease','transferShares','acquireShares','acquireAsset','debtRestructure','liquidateCompany'];
for(const type of capitals)test('AUD-07 capital staging rejection: '+type,()=>withServer(async(app,call,reject)=>{
 const c=app.credentials,member=c.teams[0].members[0].token;
 const body={action:'capitalStage',type,input:{id:'NEG-CAP'}};
 await reject(member,body,403,'FORBIDDEN');
 await reject(c.host,{...body,expectedPeriod:-1},409,'CONFLICT');
 // The period is initially unset: this rejection also checks rollback of partial pending-period mutation.
 await reject(c.host,{...body,input:{id:''}},400,'TRANSACTION_ID_REQUIRED');
 const s=app.getState();s.transactions.pending.periodId='Y1Q1';
 s.transactions.pending.capitalActions.push({type,input:{id:'NEG-CAP',periodId:'Y1Q1'}});
 await reject(c.host,body,400,'TRANSACTION_OPERATION_DUPLICATE');
}));
const crises=['repay','rescue','convert','haircut'];
for(const type of crises)test('AUD-07 crisis staging rejection: '+type,()=>withServer(async(app,call,reject)=>{
 const c=app.credentials,member=c.teams[0].members[0].token;
 const body={action:'crisisStage',teamId:'T1',type,input:{id:'NEG-CR',amount:10}};
 await reject(member,body,403,'FORBIDDEN');
 await reject(c.host,{...body,expectedPeriod:-1},409,'CONFLICT');
 await reject(c.host,body,400,'CRISIS_YEAR_END_ONLY');
 // Isolated Q4 fixture checks staging guard only, not natural crisis history.
 app.getState().league.period=3;
 await reject(c.host,{...body,teamId:'MISSING'},400,'CRISIS_TEAM_NOT_FOUND');
 await reject(c.host,{...body,input:{id:'',amount:10}},400,'TRANSACTION_ID_REQUIRED');
 const s=app.getState();s.transactions.pending.periodId='Y1Q4';
 s.transactions.pending.crisisActions.push({teamId:'T1',type,input:{id:'NEG-CR',amount:10,periodId:'Y1Q4'}});
 await reject(c.host,body,400,'TRANSACTION_OPERATION_DUPLICATE');
 await reject(c.host,{...body,input:{id:'NEG-CR-OTHER',amount:10}},400,'CRISIS_ACTION_DUPLICATE');
}));
test('AUD-07 failed official quarterly settlement is atomic after all eight teams approve',()=>withServer(async(app,call,reject)=>{
 const c=app.credentials;
 await call(c.host,{action:'capitalStage',type:'capitalIncrease',input:{id:'NEG-SETTLE',companyId:'T1',investorId:'T2',amount:10,preMoneyValuation:100,resolutionId:'NOT-APPROVED'}});
 for(const team of c.teams){
  const ceo=team.members[0].token;
  const p=await call(ceo,{action:'propose',revision:app.getState().teams[team.teamId].revision,reason:'rollback regression'});
  for(const m of team.members.slice(0,5))await call(m.token,{action:'vote',hash:p.team.proposal.hash,approve:true});
  await call(ceo,{action:'submit',hash:p.team.proposal.hash});
 }
 const before=app.getState(),period=before.league.period;
 await reject(c.host,{action:'settle',rev:before.rev},400,'RESOLUTION_NOT_APPROVED');
 const after=app.getState();
 a.equal(after.league.period,period);
 a.equal(after.transactions.pending.capitalActions[0].input.id,'NEG-SETTLE');
 a.ok(!after.transactions.ledger.journals.some(j=>j.id.includes('NEG-SETTLE')));
}));
