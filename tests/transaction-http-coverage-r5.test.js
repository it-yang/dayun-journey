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
async function withServer(fn,config,setup){
  const app=createGovernanceServer({config});
  if(setup)setup(app.getState());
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


const L=require('../src/league'), T=require('../src/quarterly-transactions'), F=require('../src/finance'), defaults=require('../config/league.json');
async function resolution(base,c,id,type,companyId='T1',holder='T1'){
 const token=c.teams.find(t=>t.teamId===holder).members[0].token;
 await call(base,c.teams.find(t=>t.teamId===companyId).members[0].token,{action:'capitalResolutionPropose',id,type,companyId});
 const view=await (await fetch(base+'/api/workspace',{headers:{authorization:`Bearer ${token}`}})).json();
 assert.ok(view.transactions.resolutions.some(r=>r.id===id&&r.canVote));
 if(companyId!==holder){const other=await (await fetch(base+'/api/workspace',{headers:{authorization:`Bearer ${c.teams[3].members[0].token}`}})).json();assert.ok(!other.transactions.resolutions.some(r=>r.id===id));}
 await call(base,token,{action:'capitalResolutionVote',resolutionId:id,vote:'yes'});
 await call(base,c.host,{action:'capitalResolutionClose',resolutionId:id});
}
function audit(s){assert.ok(s.league.history.at(-1).rows.every(r=>r.statements.reconciliation.ok&&r.financialCloseAudit.status==='reconciled'));}
async function cap(base,c,app,type,resType,input,companyId='T1'){
 await resolution(base,c,'RES-R5',resType,companyId,'T1');
 await call(base,c.host,{action:'capitalStage',type,input:{id:'OP-R5',resolutionId:'RES-R5',...input}});
 await submitAllTeams(base,c,app,'R5资本交易');audit(app.getState());assert.ok(app.getState().transactions.ledger.journals.some(j=>j.id.startsWith('CAP:OP-R5')));
}

test('R5 HTTP capitalIncrease',()=>withServer(async(base,c,app)=>{await cap(base,c,app,'capitalIncrease','capital_increase',{companyId:'T1',investorId:'T2',amount:100,preMoneyValuation:1000});assert.equal(app.getState().transactions.capTables.T1.holders.find(h=>h.teamId==='T2').sharesPct,9.09);}));
test('R5 HTTP acquireAsset',()=>withServer(async(base,c,app)=>{await cap(base,c,app,'acquireAsset','asset_acquisition',{assetId:'VEHICLE:T1:T1-gasoline-1',sellerId:'T1',buyerId:'T2',price:40,assumedLiabilities:0,sellerConsent:true,buyerConsent:true,hostApproved:true});assert.ok(app.getState().league.teams[1].vehicles.some(v=>v.id==='T1-gasoline-1'));}));
test('R5 HTTP debtRestructure',()=>withServer(async(base,c,app)=>{await cap(base,c,app,'debtRestructure','debt_restructure',{debtId:'BANK-DEBT-T1',cashRepayment:100,haircut:0,debtToEquity:0,creditorConsent:true,hostApproved:true});assert.equal(app.getState().league.teams[0].balance.debt,900);}));
test('R5 HTTP liquidateCompany',()=>withServer(async(base,c,app)=>{const s=app.getState(),p=L.runQuarter(s.league,Object.values(s.teams).map(t=>t.draft),{}).teams[0];await cap(base,c,app,'liquidateCompany','liquidation',{companyId:'T1',assetProceeds:p.balance.totalAssets-p.balance.cash,hostApproved:true});assert.equal(app.getState().league.teams[0].status,'exited');},{...structuredClone(defaults),receivableRatio:0}));
for(const sc of [{name:'repay',amount:50,debt:1000,credit:5000},{name:'rescue',amount:500,debt:10000,credit:12000,preMoneyValuation:1000},{name:'convert',amount:100,debt:3000,credit:5000,preMoneyValuation:5000},{name:'haircut',amount:1000,debt:10000,credit:12000}])test('R5 HTTP '+sc.name,()=>withServer(async(base,c,app)=>{for(let i=0;i<3;i++)await submitAllTeams(base,c,app,'R5推进季度');await resolution(base,c,'RES-CR',sc.name==='rescue'?'capital_increase':'debt_restructure');await call(base,c.host,{action:'crisisStage',teamId:'T1',type:sc.name,input:{id:'CR-R5',resolutionId:'RES-CR',amount:sc.amount,...(sc.preMoneyValuation?{preMoneyValuation:sc.preMoneyValuation}:{})}});await submitAllTeams(base,c,app,'R5危机交易');audit(app.getState());assert.ok(app.getState().transactions.crisisTeams.T1.audit.some(a=>a.id==='CR-R5:crisis'));},{...structuredClone(defaults),creditLimitWan:sc.credit},s=>{const t=s.league.teams[0];t.balance.debt=sc.debt;const eq=t.balance.totalAssets-sc.debt;t.balance.shareCapital=Math.max(0,eq);t.balance.retainedEarnings=Math.min(0,eq);t.balance=F.normalizeBS(t.balance);s.transactions=T.create(s.league);}));
test('R5 HTTP customer_service',()=>withServer(async(base,credentials,app)=>{
 const host=credentials.host,t1=credentials.teams[0].members[0];
  await call(base,t1.token,{action:'contractCreate',contract:{id:'GOV-CUSTOMER-17C',type:'customer_service',counterpartyId:'CUSTOMER-EXT-17C',startPeriod:'Y1Q1',endPeriod:'Y1Q4',terms:{providerTeamId:'T1',customerId:'CUSTOMER-EXT-17C',customerName:'外部示例客户',businessId:'enterprise_commute',marketPoolId:'enterprise_mobility',committedUnits:100,unitPrice:1000,penaltyRate:0.1,defaultThreshold:0.5}}});
  await call(base,t1.token,{action:'contractOffer',contractId:'GOV-CUSTOMER-17C'});
  await call(base,t1.token,{action:'contractExternalAccept',contractId:'GOV-CUSTOMER-17C',evidence:'外部客户已确认'},403);
  await call(base,host,{action:'contractExternalAccept',contractId:'GOV-CUSTOMER-17C',evidence:'已核验外部客户订单确认记录'});
  await call(base,host,{action:'contractApprove',contractId:'GOV-CUSTOMER-17C'});
  await call(base,host,{action:'contractActivate',contractId:'GOV-CUSTOMER-17C'});
  await call(base,host,{action:'contractStageSettlement',contractId:'GOV-CUSTOMER-17C',input:{deliveredUnits:90}});
  await submitAllTeams(base,credentials,app,'R5客户合同'); const state=app.getState();audit(state);
  const c=state.transactions.contracts['GOV-CUSTOMER-17C'];
  assert.equal(c.status,'active');
  assert.equal(c.externalAcceptanceEvidence,'已核验外部客户订单确认记录');
  assert.equal(state.transactions.settlementHistory[0].results[0].settlement.revenue,90000);
  assert.ok(state.transactions.ledger.journals.some(j=>j.id==='GOV-CUSTOMER-17C:Y1Q1:revenue'));
  assert.ok(state.league.history[0].rows.every(r=>r.statements.reconciliation.ok));
}));
function equitySetup(s){const t=s.league.teams[0];t.balance.investments=50;t.balance.shareCapital+=50;t.balance=F.normalizeBS(t.balance);s.transactions=T.create(s.league);s.transactions.capitalState.companies.T1.investmentsIn.T3=50;s.transactions.capitalState.capTables.T3={companyId:'T3',holders:[{holderId:'T1',sharesPct:100}],revision:1,history:[]};s.transactions.capTables.T3={companyId:'T3',holders:[{teamId:'T1',sharesPct:100}],revision:1,history:[]};}
for(const [action,type] of [['transferShares','share_transfer'],['acquireShares','share_acquisition']])test('R5 HTTP '+action,()=>withServer(async(base,c,app)=>{await cap(base,c,app,action,type,{targetCompanyId:'T3',sellerId:'T1',buyerId:'T2',sharesPct:10,price:20,carryingValue:10,sellerConsent:true,buyerConsent:true,hostApproved:true},'T3');assert.equal(app.getState().transactions.capTables.T3.holders.find(h=>h.teamId==='T2').sharesPct,10);},undefined,equitySetup));
test('R5 HTTP joint_operation',()=>withServer(async(base,c,app)=>{const s=app.getState(),p=L.runQuarter(s.league,Object.values(s.teams).map(t=>t.draft),{}),b=p.history[0].rows.find(r=>r.teamId==='T1').byBusiness.find(b=>b.id==='provincial_route');const id='R5-JOINT',t1=c.teams[0].members[0].token,t2=c.teams[1].members[0].token;await call(base,t1,{action:'contractCreate',contract:{id,type:'joint_operation',counterpartyId:'T2',startPeriod:'Y1Q1',endPeriod:'Y1Q4',terms:{businessId:'provincial_route',marketPoolId:'provincial_network',partners:[{teamId:'T1',revenueShare:.6,costShare:.6},{teamId:'T2',revenueShare:.4,costShare:.4}]}}});await call(base,t1,{action:'contractOffer',contractId:id});await call(base,t2,{action:'contractAccept',contractId:id});for(const action of ['contractApprove','contractActivate'])await call(base,c.host,{action,contractId:id});await call(base,c.host,{action:'contractStageSettlement',contractId:id,input:{grossRevenue:b.revenueWan,directCost:b.costWan,sourceSettlementId:'Y1Q1:T1:provincial_route',revenueAlreadyRecognized:true,recognizedByTeamId:'T1',costRecognizedByTeamId:'T1'}});await submitAllTeams(base,c,app,'R5联营');audit(app.getState());assert.equal(app.getState().transactions.contracts[id].settledPeriods[0],'Y1Q1');}));
