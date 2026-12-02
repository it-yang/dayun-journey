'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const League = require('../src/league');
const Tx = require('../src/quarterly-transactions');
const Capital = require('../src/capital');
const Finance = require('../src/finance');
const Governance = require('../src/governance');
const defaults = require('../config/league.json');

function setup(config = structuredClone(defaults)) {
  const league = League.initial(config);
  return { league, tx: Tx.create(league), decisions: League.plans(league, 1, 'equal') };
}
function activate(tx, input) {
  let c = Tx.addContract(tx, input);
  c = Tx.updateContract(tx, c.id, 'offer', input.proposerId);
  c = Tx.updateContract(tx, c.id, 'accept', input.counterpartyId);
  c = Tx.updateContract(tx, c.id, 'approve', 'host');
  return Tx.updateContract(tx, c.id, 'activate', 'host');
}
function baseContract(id, type, terms, proposerId='T1', counterpartyId='T2') {
  return { id, type, proposerId, counterpartyId, startPeriod:'Y1Q1', endPeriod:'Y2Q4', terms };
}
function approveResolution(tx, { id, companyId='T1', type, holderId=companyId }) {
  let s = Capital.proposeResolution(tx.capitalState, { id, companyId, type, proposedBy: holderId });
  s = Capital.castVote(s, { resolutionId:id, holderId, vote:'yes' });
  tx.capitalState = Capital.closeResolution(s, id);
}
function settleNext(league, tx) {
  const decisions = League.plans(league, league.period + 1, 'equal');
  return Tx.settle(tx, league, decisions, {});
}

// Read the actual posted period journals, never infer an equity adjustment from the closing balance.
function verifyPostedEquity(out) {
  const h=out.league.history.at(-1),journals=out.transactions.ledger.journals.filter(j=>j.periodId===h.periodId);
  const E=require('../src/group-equity-v5'),A=require('../src/quarter-close-audit'),Book=require('../src/cumulative-ledger');
  const cents=n=>Math.round(n*100),accounts=['shareCapital','retainedEarnings','otherEquity'];
  for(const row of h.rows){
    const report=E.entity(row,journals),opening=row.financialCloseAudit.openingJournal.entries;
    assert.equal(report.ok,true);assert.ok(Object.values(report.componentDifferences).every(x=>x===0));
    for(const account of accounts){
      const entries=journals.flatMap(j=>j.entries.filter(e=>e.teamId===row.teamId&&A.canonicalAccount(e,j)===account).map(e=>({journalId:j.id,account,amount:(e.side==='credit'?1:-1)*e.amount})));
      const source=entries.reduce((s,e)=>s+cents(e.amount),0);
      const open=opening.filter(e=>e.account===account).reduce((s,e)=>s+(e.side==='credit'?1:-1)*cents(e.amount),0);
      const profit=account==='retainedEarnings'?cents(row.statements.incomeStatement.netProfit):0;
      assert.equal(cents(row.statements.balanceSheet[account]),open+source+profit);
      assert.deepEqual(report.sourceMovements.filter(e=>e.account===account),entries);
    }
    assert.equal(cents(report.closingEquity),cents(row.statements.balanceSheet.totalEquity));
    Book.verify(out.transactions.cumulativeBook.ledger,row.teamId,out.league.teams.find(t=>t.id===row.teamId).balance);
  }
}

async function runToQ4(league, tx) {
  for (let i=0;i<3;i++) {
    const out = settleNext(league, tx);
    league = out.league; tx = out.transactions;
  }
  return { league, tx };
}

test('17C-01 customer service contract is posted to quarter statements, ledger and settlement history', () => {
  const { league, tx, decisions } = setup();
  const c = activate(tx, baseContract('C-SVC-17C','customer_service',{
    providerTeamId:'T1', customerId:'CUSTOMER-X', customerName:'示例客户', businessId:'enterprise_commute', marketPoolId:'enterprise_mobility',
    committedUnits:100, unitPrice:1000, penaltyRate:0.1, defaultThreshold:0.5
  }, 'T1','CUSTOMER-X'));
  Tx.stageContractSettlement(tx,c.id,{deliveredUnits:90},'Y1Q1');
  const out = Tx.settle(tx,league,decisions,{});
  assert.ok(out.league.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'),JSON.stringify(out.league.history.at(-1).rows.filter(r=>r.financialCloseAudit.status!=='reconciled').map(r=>({team:r.teamId,d:r.financialCloseAudit.differences,u:r.financialCloseAudit.unmappedAccounts,c:r.financialCloseAudit.unclassifiedCash}))));
  const row = out.league.history[0].rows.find(r=>r.teamId==='T1');
  assert.equal(row.statements.incomeStatement.revenue, 1289.63 + 9);
  assert.equal(row.statements.cashFlow.netProfit,row.statements.incomeStatement.netProfit);
  assert.equal(out.transactions.ledger.journals.filter(j=>j.source!=='modeled-operating-quarter').length,2);
  assert.equal(out.transactions.settlementHistory[0].results[0].settlement.revenue,90000);
});

test('17C-02 vehicle lease updates both parties and prevents duplicate lease of same vehicle', () => {
  const { league, tx, decisions } = setup();
  const c = activate(tx,baseContract('C-LEASE-17C','vehicle_lease',{lessorTeamId:'T1',lesseeTeamId:'T2',vehicleId:'T1-diesel-1',rentPerPeriod:10,deposit:5}));
  Tx.stageContractSettlement(tx,c.id,{},'Y1Q1');
  const out = Tx.settle(tx,league,decisions,{});
  assert.ok(out.league.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'),JSON.stringify(out.league.history.at(-1).rows.filter(r=>r.financialCloseAudit.status!=='reconciled').map(r=>({team:r.teamId,d:r.financialCloseAudit.differences,u:r.financialCloseAudit.unmappedAccounts,c:r.financialCloseAudit.unclassifiedCash}))));
  assert.equal(out.league.teams[0].balance.cash, out.league.history[0].rows.find(r=>r.teamId==='T1').statements.balanceSheet.cash);
  assert.equal(out.league.teams[1].balance.cash, out.league.history[0].rows.find(r=>r.teamId==='T2').statements.balanceSheet.cash);
  assert.equal(out.transactions.capitalState.assets['VEHICLE:T1:T1-diesel-1'].activeContractIds.includes(c.id),true);
  const next = out.transactions;
  const c2 = activate(next,baseContract('C-LEASE-17C-2','vehicle_lease',{lessorTeamId:'T1',lesseeTeamId:'T2',vehicleId:'T1-diesel-1',rentPerPeriod:8,deposit:0}));
  Tx.stageContractSettlement(next,c2.id,{},'Y1Q2');
  assert.throws(()=>Tx.settle(next,out.league,League.plans(out.league,2,'equal'),{}),{code:'VEHICLE_ALREADY_LEASED'});
});

test('17C-03 vehicle sale uses depreciated quarter-end book value and transfers exact powertrain asset', () => {
  const { league, tx, decisions } = setup();
  const c = activate(tx,baseContract('C-SALE-17C','vehicle_sale',{sellerTeamId:'T1',buyerTeamId:'T2',vehicleId:'T1-gasoline-1',price:55,bookValue:48}));
  Tx.stageContractSettlement(tx,c.id,{},'Y1Q1');
  const out = Tx.settle(tx,league,decisions,{});
  assert.ok(out.league.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'),JSON.stringify(out.league.history.at(-1).rows.filter(r=>r.financialCloseAudit.status!=='reconciled').map(r=>({team:r.teamId,d:r.financialCloseAudit.differences,u:r.financialCloseAudit.unmappedAccounts,c:r.financialCloseAudit.unclassifiedCash}))));
  const sellerVehicle = out.league.teams[0].vehicles.find(v=>v.id==='T1-gasoline-1');
  const buyerVehicle = out.league.teams[1].vehicles.find(v=>v.id==='T1-gasoline-1');
  assert.equal(sellerVehicle,undefined);
  assert.equal(buyerVehicle.type,'gasoline');
  assert.equal(out.transactions.settlementHistory[0].results[0].settlement.bookValue,48 - (48*0.9/40));
  assert.ok(Math.abs(out.league.teams[0].balance.balanceDifference)<0.01);
  assert.ok(Math.abs(out.league.teams[1].balance.balanceDifference)<0.01);
});

test('17C-04 route-right transfer updates registered owner and both balance sheets', () => {
  const { league, tx, decisions } = setup();
  const seller = league.teams[0];
  seller.balance.otherAssets = 65;
  seller.balance.shareCapital += 65;
  seller.balance = Finance.normalizeBS(seller.balance);
  Tx.registerRouteRight(tx, league, { routeId:'R-17C', ownerTeamId:'T1', bookValue:65 });
  const c = activate(tx,baseContract('C-ROUTE-17C','route_right_transfer',{sellerTeamId:'T1',buyerTeamId:'T2',routeId:'R-17C',price:70,bookValue:65}));
  Tx.stageContractSettlement(tx,c.id,{},'Y1Q1');
  const out = Tx.settle(tx,league,decisions,{});
  assert.ok(out.league.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'),JSON.stringify(out.league.history.at(-1).rows.filter(r=>r.financialCloseAudit.status!=='reconciled').map(r=>({team:r.teamId,d:r.financialCloseAudit.differences,u:r.financialCloseAudit.unmappedAccounts,c:r.financialCloseAudit.unclassifiedCash}))));
  assert.equal(out.transactions.routeRights['R-17C'],'T2');
  assert.equal(out.transactions.routeRightBooks['R-17C'],70);
  assert.equal(out.transactions.capitalState.assets['ROUTE:R-17C'].ownerId,'T2');
  assert.equal(out.transactions.capitalState.assets['ROUTE:R-17C'].bookValue,70);
  assert.equal(out.transactions.capitalState.assets['OTHER:T1'].bookValue,0);
  assert.ok(Math.abs(out.league.teams[0].balance.balanceDifference)<0.01);
  assert.ok(Math.abs(out.league.teams[1].balance.balanceDifference)<0.01);
});

test('17C-05 joint operation must reference exact current market settlement and reallocates intercompany balances without duplicating AR', () => {
  const { league, tx, decisions } = setup();
  const c = activate(tx,baseContract('C-JOINT-17C','joint_operation',{businessId:'provincial_route',marketPoolId:'provincial_network',partners:[
    {teamId:'T1',revenueShare:0.6,costShare:0.6},{teamId:'T2',revenueShare:0.4,costShare:0.4}
  ]}));
  const preview = League.runQuarter(league,decisions,{});
  const source = preview.history[0].rows.find(r=>r.teamId==='T1').byBusiness.find(b=>b.id==='provincial_route');
  Tx.stageContractSettlement(tx,c.id,{grossRevenue:source.revenueWan,directCost:source.costWan,sourceSettlementId:'Y1Q1:T1:provincial_route',revenueAlreadyRecognized:true,recognizedByTeamId:'T1',costRecognizedByTeamId:'T1'},'Y1Q1');
  const out = Tx.settle(tx,league,decisions,{});
  assert.ok(out.league.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'),JSON.stringify(out.league.history.at(-1).rows.filter(r=>r.financialCloseAudit.status!=='reconciled').map(r=>({team:r.teamId,d:r.financialCloseAudit.differences,u:r.financialCloseAudit.unmappedAccounts,c:r.financialCloseAudit.unclassifiedCash}))));
  const baseline = preview.history[0].rows;
  const rows = out.league.history[0].rows;
  assert.equal(rows.reduce((s,r)=>s+r.statements.incomeStatement.revenue,0),baseline.reduce((s,r)=>s+r.statements.incomeStatement.revenue,0));
  assert.equal(rows.reduce((s,r)=>s+r.statements.incomeStatement.directCost,0),baseline.reduce((s,r)=>s+r.statements.incomeStatement.directCost,0));
  assert.ok(Math.abs(out.league.teams[0].balance.balanceDifference)<0.01);
  assert.ok(Math.abs(out.league.teams[1].balance.balanceDifference)<0.01);
  assert.equal(out.transactions.settlementHistory[0].results[0].settlement.sourceSettlementId,'Y1Q1:T1:provincial_route');
});

test('17C-06 joint operation rejects forged or inflated source amount atomically', () => {
  const { league, tx, decisions } = setup();
  const c = activate(tx,baseContract('C-JOINT-BAD-17C','joint_operation',{businessId:'provincial_route',marketPoolId:'provincial_network',partners:[
    {teamId:'T1',revenueShare:0.6,costShare:0.6},{teamId:'T2',revenueShare:0.4,costShare:0.4}
  ]}));
  Tx.stageContractSettlement(tx,c.id,{grossRevenue:999999,directCost:10,sourceSettlementId:'FORGED',revenueAlreadyRecognized:true,recognizedByTeamId:'T1',costRecognizedByTeamId:'T1'},'Y1Q1');
  const leagueBefore=structuredClone(league),txBefore=structuredClone(tx);
  assert.throws(()=>Tx.settle(tx,league,decisions,{}),{code:'JOINT_SOURCE_SETTLEMENT_INVALID'});
  assert.deepEqual(league,leagueBefore); assert.deepEqual(tx,txBefore);
});

test('17C-07 equity transfer synchronizes contract and capital cap tables', () => {
  const { league, tx, decisions } = setup();
  const seller = league.teams[0];
  seller.balance.investments=10; seller.balance.shareCapital+=10; seller.balance=Finance.normalizeBS(seller.balance);
  tx.capTables.T3={companyId:'T3',holders:[{teamId:'T1',sharesPct:100}],revision:1,history:[]};
  tx.capitalState.capTables.T3={companyId:'T3',holders:[{holderId:'T1',sharesPct:100}],revision:1,history:[]};
  tx.capitalState.companies.T1.investments=10; tx.capitalState.companies.T1.investmentsIn.T3=10; tx.capitalState.companies.T1.totalAssets+=10;
  const c=activate(tx,baseContract('C-EQUITY-17C','equity_transfer',{targetCompanyId:'T3',sellerTeamId:'T1',buyerTeamId:'T2',sharesPct:10,price:12,carryingValue:10}));
  Tx.stageContractSettlement(tx,c.id,{},'Y1Q1');
  const out=Tx.settle(tx,league,decisions,{});
  assert.ok(out.league.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'),JSON.stringify(out.league.history.at(-1).rows.filter(r=>r.financialCloseAudit.status!=='reconciled').map(r=>({team:r.teamId,d:r.financialCloseAudit.differences,u:r.financialCloseAudit.unmappedAccounts,c:r.financialCloseAudit.unclassifiedCash}))));
  const a=out.transactions.capTables.T3.holders;
  const b=out.transactions.capitalState.capTables.T3.holders;
  assert.deepEqual(a.map(x=>[x.teamId,x.sharesPct]),b.map(x=>[x.holderId,x.sharesPct]));
  assert.equal(a.find(x=>x.teamId==='T1').sharesPct,90);
  assert.equal(a.find(x=>x.teamId==='T2').sharesPct,10);
});

test('17C-08 capital increase updates statements, journals and both cap-table projections', () => {
  const { league, tx, decisions } = setup();
  approveResolution(tx,{id:'RES-CI-17C',type:'capital_increase'});
  Tx.stageCapitalAction(tx,'capitalIncrease',{id:'CI-17C',companyId:'T1',investorId:'T2',amount:100,preMoneyValuation:1000,resolutionId:'RES-CI-17C'},'Y1Q1');
  const out=Tx.settle(tx,league,decisions,{});
  verifyPostedEquity(out);
  assert.ok(out.league.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'),JSON.stringify(out.league.history.at(-1).rows.filter(r=>r.financialCloseAudit.status!=='reconciled').map(r=>({team:r.teamId,d:r.financialCloseAudit.differences,u:r.financialCloseAudit.unmappedAccounts,c:r.financialCloseAudit.unclassifiedCash}))));
  assert.equal(out.league.teams[0].balance.cash,6109.94);
  assert.equal(out.league.teams[0].balance.shareCapital,8898);
  assert.equal(out.transactions.capTables.T1.holders.find(x=>x.teamId==='T2').sharesPct,9.09);
  assert.equal(out.transactions.capitalState.capTables.T1.holders.find(x=>x.holderId==='T2').sharesPct,9.09);
  assert.ok(out.transactions.ledger.journals.some(j=>j.id.startsWith('CAP:CI-17C')));
});

test('17C-09 transferShares and acquireShares use target-specific carrying value, not seller total investment', () => {
  for (const [action,type] of [['transferShares','share_transfer'],['acquireShares','share_acquisition']]) {
    const { league, tx, decisions } = setup();
    const seller=league.teams[0]; seller.balance.investments=150; seller.balance.shareCapital+=150; seller.balance=Finance.normalizeBS(seller.balance);
    tx.capitalState.companies.T1.investments=150; tx.capitalState.companies.T1.investmentsIn.T3=50; tx.capitalState.companies.T1.investmentsIn.T4=100; tx.capitalState.companies.T1.totalAssets+=150;
    tx.capitalState.companies.T2.totalAssets=tx.capitalState.companies.T2.totalAssets;
    tx.capitalState.capTables.T3={companyId:'T3',holders:[{holderId:'T1',sharesPct:100}],revision:1,history:[]};
    tx.capTables.T3={companyId:'T3',holders:[{teamId:'T1',sharesPct:100}],revision:1,history:[]};
    approveResolution(tx,{id:`RES-${action}`,companyId:'T3',type,holderId:'T1'});
    Tx.stageCapitalAction(tx,action,{id:`OP-${action}`,targetCompanyId:'T3',sellerId:'T1',buyerId:'T2',sharesPct:10,price:20,carryingValue:10,sellerConsent:true,buyerConsent:true,hostApproved:true,resolutionId:`RES-${action}`},'Y1Q1');
    const out=Tx.settle(tx,league,decisions,{});
  verifyPostedEquity(out);
  assert.ok(out.league.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'),JSON.stringify(out.league.history.at(-1).rows.filter(r=>r.financialCloseAudit.status!=='reconciled').map(r=>({team:r.teamId,d:r.financialCloseAudit.differences,u:r.financialCloseAudit.unmappedAccounts,c:r.financialCloseAudit.unclassifiedCash}))));
    assert.equal(out.league.teams[0].balance.investments,140);
    assert.equal(out.league.teams[1].balance.investments,20);
    assert.ok(Math.abs(out.league.teams[0].balance.balanceDifference)<0.01);
    assert.ok(Math.abs(out.league.teams[1].balance.balanceDifference)<0.01);
  }
});

test('17C-10 vehicle asset acquisition moves powertrain asset and reconciles both teams', () => {
  const { league, tx, decisions } = setup();
  approveResolution(tx,{id:'RES-AA-17C',type:'asset_acquisition'});
  Tx.stageCapitalAction(tx,'acquireAsset',{id:'AA-17C',assetId:'VEHICLE:T1:T1-gasoline-1',sellerId:'T1',buyerId:'T2',price:40,assumedLiabilities:0,resolutionId:'RES-AA-17C',sellerConsent:true,buyerConsent:true,hostApproved:true},'Y1Q1');
  const out=Tx.settle(tx,league,decisions,{});
  verifyPostedEquity(out);
  assert.ok(out.league.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'),JSON.stringify(out.league.history.at(-1).rows.filter(r=>r.financialCloseAudit.status!=='reconciled').map(r=>({team:r.teamId,d:r.financialCloseAudit.differences,u:r.financialCloseAudit.unmappedAccounts,c:r.financialCloseAudit.unclassifiedCash}))));
  assert.equal(out.league.teams[0].vehicles.some(v=>v.id==='T1-gasoline-1'),false);
  assert.equal(out.league.teams[1].vehicles.find(v=>v.id==='T1-gasoline-1').type,'gasoline');
  assert.ok(Math.abs(out.league.teams[0].balance.balanceDifference)<0.01);
  assert.ok(Math.abs(out.league.teams[1].balance.balanceDifference)<0.01);
  assert.ok(out.transactions.ledger.journals.some(j=>j.id.startsWith('CAP:AA-17C')));
});

test('17C-11 debt restructure reduces debt, preserves balance sheet and posts capital journals', () => {
  const { league, tx, decisions } = setup();
  approveResolution(tx,{id:'RES-DR-17C',type:'debt_restructure'});
  Tx.stageCapitalAction(tx,'debtRestructure',{id:'DR-17C',debtId:'BANK-DEBT-T1',cashRepayment:100,haircut:0,debtToEquity:0,resolutionId:'RES-DR-17C',creditorConsent:true,hostApproved:true},'Y1Q1');
  const out=Tx.settle(tx,league,decisions,{});
  assert.ok(out.league.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'),JSON.stringify(out.league.history.at(-1).rows.filter(r=>r.financialCloseAudit.status!=='reconciled').map(r=>({team:r.teamId,d:r.financialCloseAudit.differences,u:r.financialCloseAudit.unmappedAccounts,c:r.financialCloseAudit.unclassifiedCash}))));
  assert.equal(out.league.teams[0].balance.debt,900);
  assert.equal(out.league.teams[0].balance.cash,5909.94);
  assert.ok(Math.abs(out.league.teams[0].balance.balanceDifference)<0.01);
  assert.ok(out.transactions.ledger.journals.some(j=>j.id.startsWith('CAP:DR-17C')));
});

test('17C-12 liquidation derives quarter-end asset book value and completes exit after claims review', () => {
  const config=structuredClone(defaults); config.receivableRatio=0;
  const { league, tx } = setup(config);
  const decisions=League.plans(league,1,'equal');
  const projected=League.runQuarter(league,decisions,{});
  const projectedTeam=projected.teams.find(t=>t.id==='T1');
  approveResolution(tx,{id:'RES-LQ-17C',type:'liquidation'});
  Tx.stageCapitalAction(tx,'liquidateCompany',{id:'LQ-17C',companyId:'T1',assetProceeds:projectedTeam.balance.totalAssets-projectedTeam.balance.cash,resolutionId:'RES-LQ-17C',hostApproved:true},'Y1Q1');
  const out=Tx.settle(tx,league,decisions,{});
  verifyPostedEquity(out);
  assert.ok(out.league.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'),JSON.stringify(out.league.history.at(-1).rows.filter(r=>r.financialCloseAudit.status!=='reconciled').map(r=>({team:r.teamId,d:r.financialCloseAudit.differences,u:r.financialCloseAudit.unmappedAccounts,c:r.financialCloseAudit.unclassifiedCash}))));
  assert.equal(out.league.teams[0].status,'exited');
  assert.equal(out.league.teams[0].balance.totalAssets,0);
  assert.equal(out.transactions.capitalState.liquidations[0].completed,true);
  assert.equal(out.transactions.pending.capitalActions.length,0);
});

test('17C-13 year-end repay action posts capital journals and updates crisis ledger from the same transaction', async () => {
  let { league, tx } = setup();
  ({league,tx}=await runToQ4(league,tx));
  approveResolution(tx,{id:'RES-CR-REPAY-17C',type:'debt_restructure'});
  Tx.stageCrisisAction(tx,'T1','repay',{id:'CR-REPAY-17C',amount:50,resolutionId:'RES-CR-REPAY-17C'},'Y1Q4');
  const out=settleNext(league,tx);
  assert.ok(out.league.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'),JSON.stringify(out.league.history.at(-1).rows.filter(r=>r.financialCloseAudit.status!=='reconciled').map(r=>({team:r.teamId,d:r.financialCloseAudit.differences,u:r.financialCloseAudit.unmappedAccounts,c:r.financialCloseAudit.unclassifiedCash}))));
  assert.equal(out.league.teams[0].balance.debt,950);
  assert.ok(out.transactions.ledger.journals.some(j=>j.id.startsWith('CAP:CR-REPAY-17C')));
  assert.equal(out.transactions.crisisTeams.T1.lastClosedYear,1);
});

test('17C-14 rescue, debt-to-equity and haircut actions are posted atomically with crisis records', async () => {
  for (const scenario of [
    {name:'rescue',debt:10000,credit:12000,type:'capital_increase',amount:500,preMoneyValuation:1000},
    {name:'convert',debt:3000,credit:5000,type:'debt_restructure',amount:100,preMoneyValuation:5000},
    {name:'haircut',debt:10000,credit:12000,type:'debt_restructure',amount:1000}
  ]) {
    const config=structuredClone(defaults); config.creditLimitWan=scenario.credit;
    let {league,tx}=setup(config);
    const distressed=league.teams[0];
    distressed.balance.debt=scenario.debt;
    const equity=distressed.balance.totalAssets-scenario.debt;
    distressed.balance.shareCapital=Math.max(0,equity);
    distressed.balance.retainedEarnings=Math.min(0,equity);
    distressed.balance=Finance.normalizeBS(distressed.balance);
    tx=Tx.create(league);
    ({league,tx}=await runToQ4(league,tx));
    const resolutionId=`RES-CR-${scenario.name}-17C`;
    approveResolution(tx,{id:resolutionId,type:scenario.type});
    const input={id:`CR-${scenario.name}-17C`,amount:scenario.amount,resolutionId,...(scenario.preMoneyValuation?{preMoneyValuation:scenario.preMoneyValuation}:{})};
    Tx.stageCrisisAction(tx,'T1',scenario.name,input,'Y1Q4');
    const out=settleNext(league,tx);
  verifyPostedEquity(out);
  assert.ok(out.league.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'),JSON.stringify(out.league.history.at(-1).rows.filter(r=>r.financialCloseAudit.status!=='reconciled').map(r=>({team:r.teamId,d:r.financialCloseAudit.differences,u:r.financialCloseAudit.unmappedAccounts,c:r.financialCloseAudit.unclassifiedCash}))));
    assert.ok(out.transactions.crisisTeams.T1.audit.some(a=>a.id===`${input.id}:crisis`));
    assert.ok(out.transactions.ledger.journals.some(j=>j.id.startsWith(`CAP:${input.id}`)));
    assert.ok(Math.abs(out.league.teams[0].balance.balanceDifference)<0.01);
    if(scenario.name==='rescue') assert.equal(out.league.teams[0].balance.cash, out.league.history.at(-1).rows.find(r=>r.teamId==='T1').statements.balanceSheet.cash);
    if(scenario.name==='convert') assert.equal(out.league.teams[0].balance.debt,scenario.debt-100);
    if(scenario.name==='haircut') assert.equal(out.league.teams[0].balance.debt,scenario.debt-1000);
  }
});

test('17C-15 internal creditor and shareholder are updated in the same liquidation transaction', () => {
  const config=structuredClone(defaults); config.receivableRatio=0;
  const league=League.initial(config);
  const t1=league.teams.find(t=>t.id==='T1'),t2=league.teams.find(t=>t.id==='T2');
  t1.balance.otherLiabilities=100; t1.balance.shareCapital-=100; t1.balance=Finance.normalizeBS(t1.balance);
  t2.balance.investments=100; t2.balance.otherAssets=100; t2.balance.shareCapital+=200; t2.balance=Finance.normalizeBS(t2.balance);
  const tx=Tx.create(league);
  tx.capitalState.companies.T2.investmentsIn.T1=100;
  tx.capitalState.companies.T2.loansReceivable=100;
  tx.capitalState.debts['INT-T1-T2']={id:'INT-T1-T2',debtorId:'T1',creditorId:'T2',principal:100,rate:0,maturityPeriod:'Y8Q4',status:'active',history:[]};
  tx.capitalState.capTables.T1={companyId:'T1',holders:[{holderId:'T2',sharesPct:100}],revision:1,history:[]};
  tx.capTables.T1={companyId:'T1',holders:[{teamId:'T2',sharesPct:100}],revision:1,history:[]};
  let cap=Capital.proposeResolution(tx.capitalState,{id:'RES-LQ-INT-17C',companyId:'T1',type:'liquidation',proposedBy:'T2'});
  cap=Capital.castVote(cap,{resolutionId:'RES-LQ-INT-17C',holderId:'T2',vote:'yes'});
  tx.capitalState=Capital.closeResolution(cap,'RES-LQ-INT-17C');
  const decisions=League.plans(league,1,'equal');
  const projected=League.runQuarter(league,decisions,{});
  const projectedT1=projected.teams.find(t=>t.id==='T1');
  const claims=[
    {id:'BANK-17C',creditorId:'BANK',claimClass:'secured',amount:projectedT1.balance.debt},
    {id:'INTERNAL-17C',creditorId:'T2',claimClass:'ordinary',amount:100},
    {id:'SUPPLIER-17C',creditorId:'SUPPLIER',claimClass:'ordinary',amount:projectedT1.balance.accountsPayable}
  ];
  Tx.stageCapitalAction(tx,'liquidateCompany',{id:'LQ-INT-17C',companyId:'T1',assetProceeds:projectedT1.balance.totalAssets-projectedT1.balance.cash,claims,resolutionId:'RES-LQ-INT-17C',hostApproved:true},'Y1Q1');
  const out=Tx.settle(tx,league,decisions,{});
  assert.ok(out.league.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'),JSON.stringify(out.league.history.at(-1).rows.filter(r=>r.financialCloseAudit.status!=='reconciled').map(r=>({team:r.teamId,d:r.financialCloseAudit.differences,u:r.financialCloseAudit.unmappedAccounts,c:r.financialCloseAudit.unclassifiedCash}))));
  const afterT2=out.league.teams.find(t=>t.id==='T2');
  assert.equal(out.league.teams.find(t=>t.id==='T1').status,'exited');
  assert.equal(afterT2.balance.investments,0);
  assert.equal(out.transactions.capitalState.companies.T2.loansReceivable,0);
  assert.ok(afterT2.balance.cash>6000);
  assert.ok(Math.abs(afterT2.balance.balanceDifference)<0.01);
  assert.ok(out.transactions.ledger.journals.some(j=>j.id==='CAP:LQ-INT-17C:claim:INTERNAL-17C:creditor'));
  assert.ok(out.transactions.ledger.journals.some(j=>j.id==='CAP:LQ-INT-17C:shareholder:T2'));
});

test('17C-16 cap-table change invalidates a previously approved capital resolution in the same quarter', () => {
  const {league,tx,decisions}=setup();
  const seller=league.teams[0]; seller.balance.investments=100; seller.balance.shareCapital+=100; seller.balance=Finance.normalizeBS(seller.balance);
  tx.capitalState.companies.T1.investments=100; tx.capitalState.companies.T1.investmentsIn.T3=100; tx.capitalState.companies.T1.totalAssets+=100;
  tx.capitalState.capTables.T3={companyId:'T3',holders:[{holderId:'T1',sharesPct:100}],revision:1,history:[]};
  tx.capTables.T3={companyId:'T3',holders:[{teamId:'T1',sharesPct:100}],revision:1,history:[]};
  approveResolution(tx,{id:'RES-STALE-17C',companyId:'T3',type:'share_transfer',holderId:'T1'});
  const c=activate(tx,baseContract('C-EQUITY-STALE-17C','equity_transfer',{targetCompanyId:'T3',sellerTeamId:'T1',buyerTeamId:'T2',sharesPct:10,price:12,carryingValue:10}));
  Tx.stageContractSettlement(tx,c.id,{},'Y1Q1');
  Tx.stageCapitalAction(tx,'transferShares',{id:'STALE-SHARE-17C',targetCompanyId:'T3',sellerId:'T1',buyerId:'T4',sharesPct:5,price:5,carryingValue:5,sellerConsent:true,buyerConsent:true,hostApproved:true,resolutionId:'RES-STALE-17C'},'Y1Q1');
  const beforeLeague=structuredClone(league),beforeTx=structuredClone(tx);
  assert.throws(()=>Tx.settle(tx,league,decisions,{}),{code:'RESOLUTION_STALE'});
  assert.deepEqual(league,beforeLeague); assert.deepEqual(tx,beforeTx);
});

test('17C-17 contract and capital operations share one atomic quarter and a failure rolls back both', () => {
  const {league,tx,decisions}=setup();
  const c=activate(tx,baseContract('C-COMBO-17C','customer_service',{
    providerTeamId:'T1',customerId:'CUSTOMER-COMBO',customerName:'联合客户',businessId:'enterprise_commute',marketPoolId:'enterprise_mobility',
    committedUnits:100,unitPrice:1000,penaltyRate:0,defaultThreshold:0.5
  },'T1','CUSTOMER-COMBO'));
  Tx.stageContractSettlement(tx,c.id,{deliveredUnits:100},'Y1Q1');
  approveResolution(tx,{id:'RES-COMBO-17C',type:'capital_increase'});
  Tx.stageCapitalAction(tx,'capitalIncrease',{id:'CI-COMBO-17C',companyId:'T1',investorId:'T2',amount:50,preMoneyValuation:1000,resolutionId:'RES-COMBO-17C'},'Y1Q1');
  const out=Tx.settle(tx,league,decisions,{});
  assert.equal(out.transactions.settlementHistory[0].results.length,2);
  assert.equal(out.transactions.contracts[c.id].settledPeriods[0],'Y1Q1');
  assert.ok(Math.abs(out.league.teams[0].balance.balanceDifference)<0.01);
  const bad=setup();
  const cb=activate(bad.tx,baseContract('C-COMBO-BAD-17C','customer_service',{
    providerTeamId:'T1',customerId:'CUSTOMER-BAD',customerName:'联合客户',businessId:'enterprise_commute',marketPoolId:'enterprise_mobility',
    committedUnits:100,unitPrice:1000,penaltyRate:0,defaultThreshold:0.5
  },'T1','CUSTOMER-BAD'));
  Tx.stageContractSettlement(bad.tx,cb.id,{deliveredUnits:100},'Y1Q1');
  Tx.stageCapitalAction(bad.tx,'capitalIncrease',{id:'CI-COMBO-BAD-17C',companyId:'T1',investorId:'T2',amount:50,preMoneyValuation:1000,resolutionId:'MISSING-RESOLUTION'},'Y1Q1');
  const beforeLeague=structuredClone(bad.league),beforeTx=structuredClone(bad.tx);
  assert.throws(()=>Tx.settle(bad.tx,bad.league,bad.decisions,{}),{code:'RESOLUTION_NOT_APPROVED'});
  assert.deepEqual(bad.league,beforeLeague); assert.deepEqual(bad.tx,beforeTx);
});

test('17C-18 global operation identifiers cannot collide across capital and crisis staging', () => {
  const {tx}=setup();
  Tx.stageCapitalAction(tx,'capitalIncrease',{id:'GLOBAL-ID-17C',companyId:'T1',investorId:'T2',amount:10,preMoneyValuation:100,resolutionId:'R'},'Y1Q4');
  assert.throws(()=>Tx.stageCrisisAction(tx,'T1','repay',{id:'GLOBAL-ID-17C',amount:1,resolutionId:'R'},'Y1Q4'),{code:'TRANSACTION_OPERATION_DUPLICATE'});
});


test('17C-19 official host settlement entry executes contract and capital transactions with eight approved teams', () => {
  const fresh=Governance.create({size:8});
  let state=fresh.state; const credentials=fresh.credentials;
  const t1=credentials.teams[0].members[0],t2=credentials.teams[1].members[0],host=credentials.host;
  state=Governance.transition(state,t1.token,{action:'contractCreate',contract:{
    id:'GOV-LEASE-17C',type:'vehicle_lease',counterpartyId:'T2',startPeriod:'Y1Q1',endPeriod:'Y2Q4',
    terms:{lessorTeamId:'T1',lesseeTeamId:'T2',vehicleId:'T1-diesel-1',rentPerPeriod:10,deposit:5}
  }});
  state=Governance.transition(state,t1.token,{action:'contractOffer',contractId:'GOV-LEASE-17C'});
  state=Governance.transition(state,t2.token,{action:'contractAccept',contractId:'GOV-LEASE-17C'});
  state=Governance.transition(state,host,{action:'contractApprove',contractId:'GOV-LEASE-17C'});
  state=Governance.transition(state,host,{action:'contractActivate',contractId:'GOV-LEASE-17C'});
  state=Governance.transition(state,host,{action:'contractStageSettlement',contractId:'GOV-LEASE-17C',input:{}});
  state=Governance.transition(state,t1.token,{action:'capitalResolutionPropose',id:'GOV-RES-17C',companyId:'T1',type:'capital_increase'});
  state=Governance.transition(state,t1.token,{action:'capitalResolutionVote',resolutionId:'GOV-RES-17C',vote:'yes'});
  state=Governance.transition(state,host,{action:'capitalResolutionClose',resolutionId:'GOV-RES-17C'});
  state=Governance.transition(state,host,{action:'capitalStage',type:'capitalIncrease',input:{id:'GOV-CI-17C',companyId:'T1',investorId:'T2',amount:50,preMoneyValuation:1000,resolutionId:'GOV-RES-17C'}});
  for(let i=0;i<8;i++){
    const team=credentials.teams[i],ceo=team.members[0];
    state=Governance.transition(state,ceo.token,{action:'propose',revision:state.teams[team.teamId].revision,reason:'17C统一结算验收'});
    const hash=state.teams[team.teamId].proposal.hash;
    const yesCount=Math.floor(team.members.length/2)+1;
    for(const m of team.members.slice(0,yesCount)) state=Governance.transition(state,m.token,{action:'vote',hash,approve:true});
    state=Governance.transition(state,ceo.token,{action:'submit',hash});
  }
  const beforeRev=state.rev;
  state=Governance.transition(state,host,{action:'settle',rev:beforeRev});
  assert.equal(state.league.period,1);
  assert.equal(state.reviews.length,1);
  assert.equal(state.reviews[0].transactions.length,2);
  assert.ok(state.transactions.ledger.journals.some(j=>j.id==='GOV-LEASE-17C:Y1Q1:lessor'));
  assert.ok(state.transactions.ledger.journals.some(j=>j.id.startsWith('CAP:GOV-CI-17C')));
  assert.equal(state.transactions.contracts['GOV-LEASE-17C'].settledPeriods[0],'Y1Q1');
  assert.ok(state.league.history[0].rows.every(r=>r.statements.reconciliation.ok));
});


test('17C-20 route-right registration is host-controlled, unique and backed by unallocated other assets', () => {
  const { league, tx } = setup();
  const seller = league.teams[0];
  seller.balance.otherAssets = 65;
  seller.balance.shareCapital += 65;
  seller.balance = Finance.normalizeBS(seller.balance);
  Tx.registerRouteRight(tx, league, { routeId:'R-REG-17C', ownerTeamId:'T1', bookValue:40 });
  assert.equal(tx.routeRights['R-REG-17C'],'T1');
  assert.equal(tx.capitalState.assets['ROUTE:R-REG-17C'].kind,'route_right');
  assert.equal(tx.capitalState.assets['OTHER:T1'].bookValue,25);
  assert.throws(() => Tx.registerRouteRight(tx, league, { routeId:'R-REG-17C', ownerTeamId:'T1', bookValue:1 }), { code:'ROUTE_RIGHT_ALREADY_REGISTERED' });
  assert.throws(() => Tx.registerRouteRight(tx, league, { routeId:'R-OVER-17C', ownerTeamId:'T1', bookValue:30 }), { code:'ROUTE_RIGHT_BOOK_EXCEEDS_OTHER_ASSETS' });
  const noRegistry = setup();
  const c = activate(noRegistry.tx,baseContract('C-ROUTE-UNREG-17C','route_right_transfer',{sellerTeamId:'T1',buyerTeamId:'T2',routeId:'R-NOT-REGISTERED',price:10,bookValue:0}));
  Tx.stageContractSettlement(noRegistry.tx,c.id,{},'Y1Q1');
  assert.throws(()=>Tx.settle(noRegistry.tx,noRegistry.league,noRegistry.decisions,{}),{code:'ROUTE_RIGHT_NOT_REGISTERED'});
});

function submitAllGovernanceTeams(state, credentials, reason='17C官方结算集成验收') {
  for (const team of credentials.teams) {
    const ceo = team.members[0];
    state = Governance.transition(state, ceo.token, { action:'propose', revision:state.teams[team.teamId].revision, reason });
    const proposalHash = state.teams[team.teamId].proposal.hash;
    for (const member of team.members.slice(0, Math.floor(team.members.length/2)+1)) {
      state = Governance.transition(state, member.token, { action:'vote', hash:proposalHash, approve:true });
    }
    state = Governance.transition(state, ceo.token, { action:'submit', hash:proposalHash });
  }
  return state;
}

test('17C-21 official host route-right registration and transfer are committed in the same quarterly settlement', () => {
  const fresh = Governance.create({ size:8 });
  let state = fresh.state;
  const credentials = fresh.credentials;
  const host = credentials.host;
  const seller = state.league.teams.find(t=>t.id==='T1');
  seller.balance.otherAssets = 65;
  seller.balance.shareCapital += 65;
  seller.balance = Finance.normalizeBS(seller.balance);
  const t1=credentials.teams[0].members[0], t2=credentials.teams[1].members[0];
  assert.throws(() => Governance.transition(state,t1.token,{action:'routeRightRegister',routeId:'R-GOV-17C',ownerTeamId:'T1',bookValue:65}), { code:'FORBIDDEN' });
  state = Governance.transition(state,host,{action:'routeRightRegister',routeId:'R-GOV-17C',ownerTeamId:'T1',bookValue:65});
  const contract = baseContract('GOV-ROUTE-17C','route_right_transfer',{sellerTeamId:'T1',buyerTeamId:'T2',routeId:'R-GOV-17C',price:70,bookValue:65},'T1','T2');
  state = Governance.transition(state,t1.token,{action:'contractCreate',contract});
  state = Governance.transition(state,t1.token,{action:'contractOffer',contractId:'GOV-ROUTE-17C'});
  state = Governance.transition(state,t2.token,{action:'contractAccept',contractId:'GOV-ROUTE-17C'});
  state = Governance.transition(state,host,{action:'contractApprove',contractId:'GOV-ROUTE-17C'});
  state = Governance.transition(state,host,{action:'contractActivate',contractId:'GOV-ROUTE-17C'});
  state = Governance.transition(state,host,{action:'contractStageSettlement',contractId:'GOV-ROUTE-17C',input:{}});
  state = submitAllGovernanceTeams(state,credentials);
  state = Governance.transition(state,host,{action:'settle',rev:state.rev});
  assert.equal(state.transactions.routeRights['R-GOV-17C'],'T2');
  assert.equal(state.transactions.capitalState.assets['ROUTE:R-GOV-17C'].ownerId,'T2');
  assert.equal(state.transactions.routeRightBooks['R-GOV-17C'],70);
  assert.ok(state.league.history[0].rows.every(r=>r.statements.reconciliation.ok));
});

test('17C-22 official year-end crisis action passes through host settlement and remains auditable', () => {
  const fresh=Governance.create({size:8});
  let state=fresh.state;
  const credentials=fresh.credentials, host=credentials.host, t1=credentials.teams[0].members[0];
  for(let q=1;q<=3;q++) {
    state=submitAllGovernanceTeams(state,credentials,`推进至Y1Q${q+1}`);
    state=Governance.transition(state,host,{action:'settle',rev:state.rev});
  }
  state=Governance.transition(state,t1.token,{action:'capitalResolutionPropose',id:'GOV-CR-RES-17C',companyId:'T1',type:'debt_restructure'});
  state=Governance.transition(state,t1.token,{action:'capitalResolutionVote',resolutionId:'GOV-CR-RES-17C',vote:'yes'});
  state=Governance.transition(state,host,{action:'capitalResolutionClose',resolutionId:'GOV-CR-RES-17C'});
  state=Governance.transition(state,host,{action:'crisisStage',teamId:'T1',type:'repay',input:{id:'GOV-CR-REPAY-17C',amount:50,resolutionId:'GOV-CR-RES-17C'}});
  state=submitAllGovernanceTeams(state,credentials,'Y1Q4危机重整结算');
  state=Governance.transition(state,host,{action:'settle',rev:state.rev});
  assert.equal(state.league.period,4);
  assert.equal(state.league.teams.find(t=>t.id==='T1').balance.debt,950);
  assert.ok(state.transactions.crisisTeams.T1.audit.some(a=>a.id==='GOV-CR-REPAY-17C:crisis'));
  assert.ok(state.transactions.ledger.journals.some(j=>j.id.startsWith('CAP:GOV-CR-REPAY-17C')));
  assert.ok(state.league.history.at(-1).rows.every(r=>r.statements.reconciliation.ok));
});

test('17C-24 route-right asset acquisition synchronizes capital asset ownership and route register', () => {
  const { league, tx, decisions } = setup();
  const seller = league.teams[0];
  seller.balance.otherAssets = 65;
  seller.balance.shareCapital += 65;
  seller.balance = Finance.normalizeBS(seller.balance);
  Tx.registerRouteRight(tx, league, { routeId:'R-ASSET-17C', ownerTeamId:'T1', bookValue:65 });
  approveResolution(tx,{id:'RES-ROUTE-ASSET-17C',companyId:'T1',type:'asset_acquisition'});
  Tx.stageCapitalAction(tx,'acquireAsset',{id:'ACQ-ROUTE-ASSET-17C',assetId:'ROUTE:R-ASSET-17C',sellerId:'T1',buyerId:'T2',price:70,assumedLiabilities:0,resolutionId:'RES-ROUTE-ASSET-17C',sellerConsent:true,buyerConsent:true,hostApproved:true},'Y1Q1');
  const out=Tx.settle(tx,league,decisions,{});
  assert.equal(out.transactions.routeRights['R-ASSET-17C'],'T2');
  assert.equal(out.transactions.routeRightBooks['R-ASSET-17C'],70);
  assert.equal(out.transactions.capitalState.assets['ROUTE:R-ASSET-17C'].ownerId,'T2');
  assert.ok(Math.abs(out.league.teams[0].balance.balanceDifference)<0.01);
  assert.ok(Math.abs(out.league.teams[1].balance.balanceDifference)<0.01);
});

test('17C-25 vehicle asset acquisition rejects buyer fleet ID collision atomically', () => {
  const { league, tx, decisions } = setup();
  league.teams[1].vehicles.push({id:'T1-diesel-1',type:'gasoline',gross:48,dep:0});
  approveResolution(tx,{id:'RES-VEH-COLLISION-17C',companyId:'T1',type:'asset_acquisition'});
  Tx.stageCapitalAction(tx,'acquireAsset',{id:'ACQ-VEH-COLLISION-17C',assetId:'VEHICLE:T1:T1-diesel-1',sellerId:'T1',buyerId:'T2',price:60,assumedLiabilities:0,resolutionId:'RES-VEH-COLLISION-17C',sellerConsent:true,buyerConsent:true,hostApproved:true},'Y1Q1');
  const beforeLeague=structuredClone(league),beforeTx=structuredClone(tx);
  assert.throws(()=>Tx.settle(tx,league,decisions,{}),{code:'VEHICLE_DOUBLE_BOOKED'});
  assert.deepEqual(league,beforeLeague);
  assert.deepEqual(tx,beforeTx);
});


test('17C-26 liquidation releases registered route rights and removes stale owner records', () => {
  const config=structuredClone(defaults); config.receivableRatio=0;
  const { league, tx, decisions } = setup(config);
  const seller = league.teams[0];
  seller.balance.otherAssets = 65;
  seller.balance.shareCapital += 65;
  seller.balance = Finance.normalizeBS(seller.balance);
  Tx.registerRouteRight(tx, league, { routeId:'R-EXIT-17C', ownerTeamId:'T1', bookValue:65 });
  approveResolution(tx,{id:'RES-ROUTE-EXIT-17C',companyId:'T1',type:'liquidation'});
  const projected=League.runQuarter(league,decisions,{});
  const projectedTeam=projected.teams.find(t=>t.id==='T1');
  Tx.stageCapitalAction(tx,'liquidateCompany',{id:'LQ-ROUTE-EXIT-17C',companyId:'T1',assetProceeds:projectedTeam.balance.totalAssets-projectedTeam.balance.cash,resolutionId:'RES-ROUTE-EXIT-17C',hostApproved:true},'Y1Q1');
  const out=Tx.settle(tx,league,decisions,{});
  assert.ok(out.league.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'),JSON.stringify(out.league.history.at(-1).rows.filter(r=>r.financialCloseAudit.status!=='reconciled').map(r=>({team:r.teamId,d:r.financialCloseAudit.differences,u:r.financialCloseAudit.unmappedAccounts,c:r.financialCloseAudit.unclassifiedCash}))));
  assert.equal(out.league.teams[0].status,'exited');
  assert.equal(out.transactions.routeRights['R-EXIT-17C'],undefined);
  assert.equal(out.transactions.routeRightBooks['R-EXIT-17C'],undefined);
  assert.equal(out.transactions.capitalState.assets['ROUTE:R-EXIT-17C'].status,'liquidated');
  assert.equal(out.transactions.capitalState.assets['ROUTE:R-EXIT-17C'].ownerId,null);
});


test('17C-27 external customer acceptance is host-verified and customer service contract settles through official entry', () => {
  const fresh=Governance.create({size:8});
  let state=fresh.state;
  const credentials=fresh.credentials, host=credentials.host, t1=credentials.teams[0].members[0];
  state=Governance.transition(state,t1.token,{action:'contractCreate',contract:{id:'GOV-CUSTOMER-17C',type:'customer_service',counterpartyId:'CUSTOMER-EXT-17C',startPeriod:'Y1Q1',endPeriod:'Y1Q4',terms:{providerTeamId:'T1',customerId:'CUSTOMER-EXT-17C',customerName:'外部示例客户',businessId:'enterprise_commute',marketPoolId:'enterprise_mobility',committedUnits:100,unitPrice:1000,penaltyRate:0.1,defaultThreshold:0.5}}});
  state=Governance.transition(state,t1.token,{action:'contractOffer',contractId:'GOV-CUSTOMER-17C'});
  assert.throws(()=>Governance.transition(state,t1.token,{action:'contractExternalAccept',contractId:'GOV-CUSTOMER-17C',evidence:'外部客户已确认'}),{code:'FORBIDDEN'});
  state=Governance.transition(state,host,{action:'contractExternalAccept',contractId:'GOV-CUSTOMER-17C',evidence:'已核验外部客户订单确认记录'});
  state=Governance.transition(state,host,{action:'contractApprove',contractId:'GOV-CUSTOMER-17C'});
  state=Governance.transition(state,host,{action:'contractActivate',contractId:'GOV-CUSTOMER-17C'});
  state=Governance.transition(state,host,{action:'contractStageSettlement',contractId:'GOV-CUSTOMER-17C',input:{deliveredUnits:90}});
  state=submitAllGovernanceTeams(state,credentials,'外部客户服务合同结算验收');
  state=Governance.transition(state,host,{action:'settle',rev:state.rev});
  const c=state.transactions.contracts['GOV-CUSTOMER-17C'];
  assert.equal(c.status,'active');
  assert.equal(c.externalAcceptanceEvidence,'已核验外部客户订单确认记录');
  assert.equal(state.transactions.settlementHistory[0].results[0].settlement.revenue,90000);
  assert.ok(state.transactions.ledger.journals.some(j=>j.id==='GOV-CUSTOMER-17C:Y1Q1:revenue'));
  assert.ok(state.league.history[0].rows.every(r=>r.statements.reconciliation.ok));
});

test('17C-28 route-right registration is frozen after any team has proposed in the current quarter', () => {
  const fresh=Governance.create({size:8});
  let state=fresh.state;
  const credentials=fresh.credentials, host=credentials.host, ceo=credentials.teams[0].members[0];
  state=Governance.transition(state,ceo.token,{action:'propose',revision:state.teams.T1.revision,reason:'开始本季度决策'});
  assert.throws(()=>Governance.transition(state,host,{action:'routeRightRegister',routeId:'R-LATE-17C',ownerTeamId:'T1',bookValue:0}),{code:'INVALID'});
  assert.equal(state.transactions.routeRights['R-LATE-17C'],undefined);
});
