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
async function activate(base,c,{id,type,terms}){
  const t1=c.teams[0].members[0].token,t2=c.teams[1].members[0].token,host=c.host;
  await call(base,t1,{action:'contractCreate',contract:{id,type,counterpartyId:'T2',startPeriod:'Y1Q1',endPeriod:'Y2Q4',terms}});
  await call(base,t1,{action:'contractOffer',contractId:id});
  await call(base,t2,{action:'contractAccept',contractId:id});
  await call(base,host,{action:'contractApprove',contractId:id});
  await call(base,host,{action:'contractActivate',contractId:id});
  await call(base,host,{action:'contractStageSettlement',contractId:id,input:{}});
}
async function submitAllTeams(base,c,app,reason){
  for(const team of c.teams){
    const ceo=team.members[0].token,current=app.getState();
    const p=await call(base,ceo,{action:'propose',revision:current.teams[team.teamId].revision,reason});
    for(const member of team.members.slice(0,5)) await call(base,member.token,{action:'vote',hash:p.team.proposal.hash,approve:true});
    await call(base,ceo,{action:'submit',hash:p.team.proposal.hash});
  }
  await call(base,c.host,{action:'settle',rev:app.getState().rev});
}

test('17J HTTP E2E: route-right transfer posts journals, moves ownership and reconciles statements',async()=>withServer(async(base,c,app)=>{
  const Finance=require('../src/finance');
  const owner=app.getState().league.teams[0];
  owner.balance.otherAssets=65;
  owner.balance.shareCapital+=65;
  owner.balance=Finance.normalizeBS(owner.balance);
  await call(base,c.host,{action:'routeRightRegister',routeId:'17J-ROUTE',ownerTeamId:'T1',bookValue:65});
  await activate(base,c,{id:'17J-ROUTE-XFER',type:'route_right_transfer',terms:{sellerTeamId:'T1',buyerTeamId:'T2',routeId:'17J-ROUTE',price:70,bookValue:65}});
  await submitAllTeams(base,c,app,'17J线路经营权转让完整HTTP结算');
  const s=app.getState();
  assert.equal(s.league.period,1);
  assert.equal(s.transactions.routeRights['17J-ROUTE'],'T2');
  assert.equal(s.transactions.capitalState.assets['ROUTE:17J-ROUTE'].ownerId,'T2');
  assert.ok(s.transactions.ledger.journals.some(j=>j.id==='17J-ROUTE-XFER:Y1Q1:seller'));
  assert.ok(s.transactions.ledger.journals.some(j=>j.id==='17J-ROUTE-XFER:Y1Q1:buyer'));
  assert.ok(s.league.history[0].rows.every(r=>r.statements.reconciliation.ok));
  assert.equal(s.transactions.contracts['17J-ROUTE-XFER'].settledPeriods[0],'Y1Q1');
}));

test('17J HTTP E2E: equity-transfer contract updates cap table, journals and balanced statements',async()=>withServer(async(base,c,app)=>{
  const Finance=require('../src/finance');
  const state=app.getState();
  const seller=state.league.teams.find(t=>t.id==='T1');
  seller.balance.investments=25;
  seller.balance.shareCapital+=25;
  seller.balance=Finance.normalizeBS(seller.balance);
  state.transactions.capTables.T3={companyId:'T3',holders:[{teamId:'T1',sharesPct:100}],revision:1,history:[]};
  state.transactions.capitalState.capTables.T3={companyId:'T3',holders:[{holderId:'T1',sharesPct:100}],revision:1,history:[]};
  state.transactions.capitalState.companies.T1.investmentsIn.T3=25;
  state.transactions.capitalState.companies.T1.investments=25;
  await activate(base,c,{id:'17J-EQUITY-XFER',type:'equity_transfer',terms:{targetCompanyId:'T3',sellerTeamId:'T1',buyerTeamId:'T2',sharesPct:10,price:30,carryingValue:25}});
  await submitAllTeams(base,c,app,'17J股权转让合同完整HTTP结算');
  const s=app.getState();
  assert.equal(s.league.period,1);
  const holders=s.transactions.capTables.T3.holders;
  assert.equal(holders.find(h=>h.teamId==='T1').sharesPct,90);
  assert.equal(holders.find(h=>h.teamId==='T2').sharesPct,10);
  assert.ok(s.transactions.ledger.journals.some(j=>j.id==='17J-EQUITY-XFER:Y1Q1:seller'));
  assert.ok(s.transactions.ledger.journals.some(j=>j.id==='17J-EQUITY-XFER:Y1Q1:buyer'));
  assert.ok(s.league.history[0].rows.every(r=>r.statements.reconciliation.ok));
  assert.equal(s.transactions.contracts['17J-EQUITY-XFER'].settledPeriods[0],'Y1Q1');
}));

async function submitProposalsOnly(base,c,app,reason){
  for(const team of c.teams){
    const ceo=team.members[0].token,current=app.getState();
    const p=await call(base,ceo,{action:'propose',revision:current.teams[team.teamId].revision,reason});
    for(const member of team.members.slice(0,5)) await call(base,member.token,{action:'vote',hash:p.team.proposal.hash,approve:true});
    await call(base,ceo,{action:'submit',hash:p.team.proposal.hash});
  }
}
test('17J HTTP atomic rollback: unregistered route-right transfer posts no partial settlement',async()=>withServer(async(base,c,app)=>{
  await activate(base,c,{id:'17J-ROUTE-BAD',type:'route_right_transfer',terms:{sellerTeamId:'T1',buyerTeamId:'T2',routeId:'MISSING-ROUTE',price:70,bookValue:65}});
  await submitProposalsOnly(base,c,app,'17J未登记线路权失败回滚');
  const before=structuredClone(app.getState());
  const r=await fetch(`${base}/api/action`,{method:'POST',headers:{authorization:`Bearer ${c.host}`,'content-type':'application/json'},body:JSON.stringify({action:'settle',rev:before.rev})});
  assert.equal(r.status,400);
  const after=app.getState();
  assert.equal(after.league.period,0);
  assert.deepEqual(after.transactions.ledger,before.transactions.ledger);
  assert.deepEqual(after.transactions.settlementHistory,before.transactions.settlementHistory);
  assert.equal(after.transactions.routeRights['MISSING-ROUTE'],undefined);
  assert.equal(after.transactions.contracts['17J-ROUTE-BAD'].settledPeriods.length,0);
}));
test('17J HTTP atomic rollback: equity transfer beyond seller holding changes no cap table or journals',async()=>withServer(async(base,c,app)=>{
  const Finance=require('../src/finance');
  const state=app.getState();
  const seller=state.league.teams.find(t=>t.id==='T1');
  seller.balance.investments=25;
  seller.balance.shareCapital+=25;
  seller.balance=Finance.normalizeBS(seller.balance);
  state.transactions.capTables.T3={companyId:'T3',holders:[{teamId:'T1',sharesPct:80},{teamId:'T2',sharesPct:20}],revision:1,history:[]};
  state.transactions.capitalState.capTables.T3={companyId:'T3',holders:[{holderId:'T1',sharesPct:80},{holderId:'T2',sharesPct:20}],revision:1,history:[]};
  state.transactions.capitalState.companies.T1.investmentsIn.T3=25;
  state.transactions.capitalState.companies.T1.investments=25;
  await activate(base,c,{id:'17J-EQUITY-BAD',type:'equity_transfer',terms:{targetCompanyId:'T3',sellerTeamId:'T1',buyerTeamId:'T2',sharesPct:90,price:30,carryingValue:25}});
  await submitProposalsOnly(base,c,app,'17J股权超持有比例失败回滚');
  const before=structuredClone(app.getState());
  const r=await fetch(`${base}/api/action`,{method:'POST',headers:{authorization:`Bearer ${c.host}`,'content-type':'application/json'},body:JSON.stringify({action:'settle',rev:before.rev})});
  assert.equal(r.status,400);
  const after=app.getState();
  assert.equal(after.league.period,0);
  assert.deepEqual(after.transactions.capTables.T3,before.transactions.capTables.T3);
  assert.deepEqual(after.transactions.ledger,before.transactions.ledger);
  assert.deepEqual(after.transactions.settlementHistory,before.transactions.settlementHistory);
  assert.equal(after.transactions.contracts['17J-EQUITY-BAD'].settledPeriods.length,0);
}));
