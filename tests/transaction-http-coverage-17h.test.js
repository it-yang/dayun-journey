'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createGovernanceServer}=require('../governance-server');

async function call(base,token,body,expected=200){
  const r=await fetch(`${base}/api/action`,{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:JSON.stringify(body)});
  const data=await r.json();
  assert.equal(r.status,expected,`${body.action}: ${JSON.stringify(data)}`);
  return data;
}
async function withServer(fn){
  const app=createGovernanceServer();
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  try{return await fn(`http://127.0.0.1:${app.server.address().port}`,app.credentials,app);}
  finally{await new Promise(resolve=>app.server.close(resolve));}
}
async function activate(base,credentials,{id,type,terms,counterparty='T2'}){
  const t1=credentials.teams[0].members[0].token,t2=credentials.teams[1].members[0].token,host=credentials.host;
  await call(base,t1,{action:'contractCreate',contract:{id,type,counterpartyId:counterparty,startPeriod:'Y1Q1',endPeriod:'Y2Q4',terms}});
  await call(base,t1,{action:'contractOffer',contractId:id});
  await call(base,t2,{action:'contractAccept',contractId:id});
  await call(base,host,{action:'contractApprove',contractId:id});
  await call(base,host,{action:'contractActivate',contractId:id});
  await call(base,host,{action:'contractStageSettlement',contractId:id,input:{}});
}

test('17H browser-HTTP bridge: vehicle lease completes create/offer/accept/approve/activate/stage and is visible in host workspace',async()=>withServer(async(base,c,app)=>{
  await activate(base,c,{id:'17H-LEASE',type:'vehicle_lease',terms:{lessorTeamId:'T1',lesseeTeamId:'T2',vehicleId:'T1-diesel-1',rentPerPeriod:12,deposit:5}});
  const v=await (await fetch(`${base}/api/workspace`,{headers:{authorization:`Bearer ${c.host}`} })).json();
  assert.equal(v.transactions.contracts.find(x=>x.id==='17H-LEASE').status,'active');
  assert.equal(v.transactions.pending.contractCount,1);
  assert.ok(v.transactions.contracts.find(x=>x.id==='17H-LEASE').settledPeriods.length===0);
}));

test('17H browser-HTTP bridge: vehicle sale is staged only after both parties and host approvals',async()=>withServer(async(base,c,app)=>{
  await activate(base,c,{id:'17H-SALE',type:'vehicle_sale',terms:{sellerTeamId:'T1',buyerTeamId:'T2',vehicleId:'T1-gasoline-1',price:55,bookValue:48}});
  const v=await (await fetch(`${base}/api/workspace`,{headers:{authorization:`Bearer ${c.host}`} })).json();
  assert.equal(v.transactions.pending.contractCount,1);
  assert.equal(v.transactions.contracts[0].type,'vehicle_sale');
}));

test('17H browser-HTTP bridge: route-right transfer requires registered route ownership before contract staging',async()=>withServer(async(base,c,app)=>{
  const Finance=require('../src/finance');
  const owner=app.getState().league.teams[0];owner.balance.otherAssets=65;owner.balance.shareCapital+=65;owner.balance=Finance.normalizeBS(owner.balance);
  await call(base,c.host,{action:'routeRightRegister',routeId:'17H-ROUTE',ownerTeamId:'T1',bookValue:65});
  await activate(base,c,{id:'17H-ROUTE-XFER',type:'route_right_transfer',terms:{sellerTeamId:'T1',buyerTeamId:'T2',routeId:'17H-ROUTE',price:70,bookValue:65}});
  const v=await (await fetch(`${base}/api/workspace`,{headers:{authorization:`Bearer ${c.host}`} })).json();
  assert.equal(v.transactions.routeRights['17H-ROUTE'],'T1');
  assert.equal(v.transactions.pending.contractCount,1);
}));

test('17H browser-HTTP bridge: joint-operation agreement is accepted and staged without accepting client-posted revenue as settlement',async()=>withServer(async(base,c,app)=>{
  await activate(base,c,{id:'17H-JOINT',type:'joint_operation',terms:{businessId:'provincial_route',marketPoolId:'provincial_network',partners:[{teamId:'T1',revenueShare:.6,costShare:.6},{teamId:'T2',revenueShare:.4,costShare:.4}]}});
  const v=await (await fetch(`${base}/api/workspace`,{headers:{authorization:`Bearer ${c.host}`} })).json();
  assert.equal(v.transactions.contracts[0].type,'joint_operation');
  assert.equal(v.transactions.pending.contractCount,1);
  assert.equal(v.transactions.settlementHistory.length,0);
}));

test('17H transaction bridge rejects member attempts to approve or stage a host-only transaction',async()=>withServer(async(base,c,app)=>{
  const member=c.teams[0].members[0].token;
  await call(base,member,{action:'contractApprove',contractId:'not-existing'},403);
  await call(base,member,{action:'capitalStage',type:'capitalIncrease',input:{id:'NOPE'}},403);
  await call(base,member,{action:'crisisStage',teamId:'T1',type:'repay',input:{id:'NOPE',amount:1}},403);
}));

test('17H browser-HTTP bridge: approved vehicle lease flows through eight-team proposal, unified quarter settlement, statements and double-entry journals',async()=>withServer(async(base,c,app)=>{
  await activate(base,c,{id:'17H-LEASE-POST',type:'vehicle_lease',terms:{lessorTeamId:'T1',lesseeTeamId:'T2',vehicleId:'T1-diesel-1',rentPerPeriod:12,deposit:5}});
  for(const team of c.teams){
    const ceo=team.members[0].token;
    const current=app.getState();
    const proposal=await call(base,ceo,{action:'propose',revision:current.teams[team.teamId].revision,reason:'17H HTTP完整结算验收'});
    const hash=proposal.team.proposal.hash;
    for(const member of team.members.slice(0,5)) await call(base,member.token,{action:'vote',hash,approve:true});
    await call(base,ceo,{action:'submit',hash});
  }
  await call(base,c.host,{action:'settle',rev:app.getState().rev});
  const state=app.getState();
  assert.equal(state.league.period,1);
  assert.equal(state.transactions.contracts['17H-LEASE-POST'].settledPeriods[0],'Y1Q1');
  assert.ok(state.transactions.ledger.journals.some(j=>j.id==='17H-LEASE-POST:Y1Q1:lessor'));
  assert.ok(state.transactions.ledger.journals.some(j=>j.id==='17H-LEASE-POST:Y1Q1:lessee'));
  assert.ok(state.league.history[0].rows.every(r=>r.statements.reconciliation.ok));
  assert.equal(state.transactions.settlementHistory[0].periodId,'Y1Q1');
}));

async function submitAllTeams(base,c,app,reason){
  for(const team of c.teams){
    const ceo=team.members[0].token,current=app.getState();
    const p=await call(base,ceo,{action:'propose',revision:current.teams[team.teamId].revision,reason});
    for(const member of team.members.slice(0,5)) await call(base,member.token,{action:'vote',hash:p.team.proposal.hash,approve:true});
    await call(base,ceo,{action:'submit',hash:p.team.proposal.hash});
  }
  await call(base,c.host,{action:'settle',rev:app.getState().rev});
}

test('17H browser-HTTP bridge: vehicle sale settles and transfers vehicle ownership with balanced statements',async()=>withServer(async(base,c,app)=>{
  await activate(base,c,{id:'17H-SALE-POST',type:'vehicle_sale',terms:{sellerTeamId:'T1',buyerTeamId:'T2',vehicleId:'T1-gasoline-1',price:55,bookValue:48}});
  await submitAllTeams(base,c,app,'17H车辆出售完整季度结算');
  const state=app.getState();
  assert.equal(state.league.period,1);
  assert.equal(state.league.teams[0].vehicles.some(v=>v.id==='T1-gasoline-1'),false);
  assert.equal(state.league.teams[1].vehicles.find(v=>v.id==='T1-gasoline-1').type,'gasoline');
  assert.ok(state.league.history[0].rows.every(r=>r.statements.reconciliation.ok));
  assert.ok(state.transactions.ledger.journals.some(j=>j.id.startsWith('17H-SALE-POST:Y1Q1')));
}));

test('17H HTTP atomic rollback: invalid vehicle transfer fails settlement without advancing quarter or posting partial journals',async()=>withServer(async(base,c,app)=>{
  await activate(base,c,{id:'17H-SALE-BAD',type:'vehicle_sale',terms:{sellerTeamId:'T1',buyerTeamId:'T2',vehicleId:'NO-SUCH-VEHICLE',price:55,bookValue:48}});
  for(const team of c.teams){
    const ceo=team.members[0].token,current=app.getState();
    const p=await call(base,ceo,{action:'propose',revision:current.teams[team.teamId].revision,reason:'17H异常回滚验收'});
    for(const member of team.members.slice(0,5)) await call(base,member.token,{action:'vote',hash:p.team.proposal.hash,approve:true});
    await call(base,ceo,{action:'submit',hash:p.team.proposal.hash});
  }
  const before=structuredClone(app.getState());
  const response=await fetch(`${base}/api/action`,{method:'POST',headers:{authorization:`Bearer ${c.host}`,'content-type':'application/json'},body:JSON.stringify({action:'settle',rev:before.rev})});
  assert.equal(response.status,400);
  assert.equal(app.getState().league.period,0);
  assert.deepEqual(app.getState().transactions.ledger,before.transactions.ledger);
  assert.deepEqual(app.getState().transactions.settlementHistory,before.transactions.settlementHistory);
  assert.equal(app.getState().transactions.contracts['17H-SALE-BAD'].settledPeriods.length,0);
}));
