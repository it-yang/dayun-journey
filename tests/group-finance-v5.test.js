'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const L=require('../src/league'),Tx=require('../src/quarterly-transactions'),C=require('../src/capital'),G=require('../src/governance'),W=require('../src/workspace');
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
function approve(tx,id,companyId,type,holderId=companyId){let s=C.proposeResolution(tx.capitalState,{id,companyId,type,proposedBy:holderId});s=C.castVote(s,{resolutionId:id,holderId,vote:'yes'});tx.capitalState=C.closeResolution(s,id);}
function step(l,tx){return Tx.settle(tx,l,L.plans(l,l.period+1,'equal'),{});}
function initialControl(){const {state,credentials}=G.create();const l=state.league,tx=state.transactions;approve(tx,'RES-GRP','T1','capital_increase');Tx.stageCapitalAction(tx,'capitalIncrease',{id:'GRP-1',companyId:'T1',investorId:'T2',amount:2000,preMoneyValuation:1000,resolutionId:'RES-GRP'},'Y1Q1');return {...step(l,tx),state,credentials};}
test('PK03 majority capital transaction automatically freezes PPA and reconciles acquisition-date group balance, but does not merge pre-control profit',()=>{const {league,transactions:tx}=initialControl(),r=tx.groupFinanceV5.latest[0],p=league.teams.find(t=>t.id==='T2').balance,s=league.teams.find(t=>t.id==='T1').balance;assert.equal(r.status,'balance_sheet_only');assert.equal(r.parentId,'T2');assert.equal(r.subsidiaries[0].ownershipPct,66.67);assert.equal(r.subsidiaries[0].acquisition.ppa.bookNetAssets,s.totalEquity);assert.equal(r.investmentElimination,2000);assert.equal(r.balanceSheet.totalAssets,round(p.totalAssets+s.totalAssets-2000+r.goodwill));assert.equal(r.balanceSheet.totalAssets,round(r.balanceSheet.totalLiabilities+r.totalNci+r.equityAttributableToParent));assert.equal(r.incomeStatement,undefined);assert.equal(r.cashFlow,undefined);assert.ok(league.history.at(-1).rows.every(x=>x.financialCloseAudit.status==='reconciled'));});
test('PK03 stable full quarter merges actual income and cash without changing standalone books; PPA frozen',()=>{const a=initialControl(),b=step(a.league,a.transactions),r=b.transactions.groupFinanceV5.latest[0],prior=a.transactions.groupFinanceV5.latest[0],rows=b.league.history.at(-1).rows.filter(x=>['T1','T2'].includes(x.teamId));assert.equal(r.status,'teaching_three_statements',JSON.stringify(r));assert.deepEqual(r.subsidiaries[0].acquisition,prior.subsidiaries[0].acquisition);assert.equal(r.incomeStatement.netProfit,round(rows.reduce((n,x)=>n+x.statements.incomeStatement.netProfit,0)));assert.equal(r.cashFlow.openingCash,prior.balanceSheet.cash);assert.equal(r.cashFlow.closingCash,r.balanceSheet.cash);assert.equal(r.incomeStatement.profitAttributableToParent,round(r.incomeStatement.netProfit-r.incomeStatement.profitAttributableToNci));assert.equal(b.transactions.groupFinanceV5.history.length,2);});
test('PK03 prior unsupported control is not backfilled with fabricated PPA',()=>{const a=initialControl();delete a.transactions.groupFinanceV5;const b=step(a.league,a.transactions),r=b.transactions.groupFinanceV5.latest[0];assert.equal(r.status,'review_required');assert.ok(r.reasons.includes('ACQUISITION_BASIS_UNAVAILABLE'));assert.equal(r.balanceSheet,undefined);});
test('AUD-35 frozen acquisition basis and original subscription journal are checked on a later quarter',()=>{
 const acquired=initialControl(),{league,transactions:tx}=step(acquired.league,acquired.transactions);
 const {close}=require('../src/group-finance-v5'),basis=tx.groupFinanceV5.basis.T1,before=L.hash({league,tx});
 assert.equal(tx.groupFinanceV5.latest[0].status,'teaching_three_statements');
 for(const change of [
  copy=>copy.groupFinanceV5.basis.T1.ppa.goodwill++,
  copy=>{delete copy.groupFinanceV5.basis.T1.ppa;},
  copy=>copy.capitalState.operations.find(o=>o.id===basis.operationId).detail.amount++,
  copy=>copy.capitalState.operations.find(o=>o.id===basis.operationId).detail.newSharesPct--,
  copy=>{copy.ledger.journals=copy.ledger.journals.filter(j=>j.id!==`CAP:${basis.operationId}:capital-increase`);}
 ]){
  const altered=structuredClone(tx);change(altered);
  close(altered,league,'Y1Q2');
  assert.equal(altered.groupFinanceV5.latest[0].status,'review_required');
  assert.ok(altered.groupFinanceV5.latest[0].reasons.includes('ACQUISITION_SOURCE_UNVERIFIED'));
  assert.equal(altered.groupFinanceV5.latest[0].balanceSheet,undefined);
 }
 assert.equal(L.hash({league,tx}),before);
});
test('AUD-35 supported first-time share purchases and transfers bind buyer journals to the capital operation',()=>{
 const {close}=require('../src/group-finance-v5');
 const opening=L.initial(),openingTx=Tx.create(opening);
 approve(openingTx,'SUB-SHARES','T1','capital_increase');
 Tx.stageCapitalAction(openingTx,'capitalIncrease',{id:'SELLER-SUB',companyId:'T1',investorId:'T3',amount:2000,preMoneyValuation:1000,resolutionId:'SUB-SHARES'},'Y1Q1');
 const first=step(opening,openingTx);
 for(const [method,resolutionType] of [['acquireShares','share_acquisition'],['transferShares','share_transfer']]){
  const pending=structuredClone(first.transactions);
  approve(pending,'BUY-SHARES','T1',resolutionType,'T3');
  Tx.stageCapitalAction(pending,method,{id:'BUY-CONTROL',targetCompanyId:'T1',sellerId:'T3',buyerId:'T2',sharesPct:66.67,price:2100,carryingValue:2000,resolutionId:'BUY-SHARES',sellerConsent:true,buyerConsent:true,hostApproved:true},'Y1Q2');
  const {league,transactions:tx}=step(first.league,pending);
  assert.equal(tx.groupFinanceV5.latest[0].status,'balance_sheet_only');
  assert.equal(step(league,tx).transactions.groupFinanceV5.latest[0].status,'teaching_three_statements');
  const wrongPeriod=structuredClone(tx);
  wrongPeriod.ledger.journals.find(j=>j.id==='CAP:BUY-CONTROL:buyer').periodId='Y1Q1';
  close(wrongPeriod,league,'Y1Q2');
  assert.equal(wrongPeriod.groupFinanceV5.latest[0].status,'review_required');
  assert.ok(wrongPeriod.groupFinanceV5.latest[0].reasons.includes('ACQUISITION_SOURCE_UNVERIFIED'));
  assert.equal(wrongPeriod.groupFinanceV5.latest[0].balanceSheet,undefined);
 }
});
test('PK03 internal lease eliminates matched rent and keeps host-only group disclosure',()=>{const a=initialControl(),tx=a.transactions;const input={id:'GRP-LEASE',type:'vehicle_lease',proposerId:'T1',counterpartyId:'T2',startPeriod:'Y1Q2',endPeriod:'Y2Q4',terms:{lessorTeamId:'T1',lesseeTeamId:'T2',vehicleId:'T1-diesel-1',rentPerPeriod:8,deposit:0}};Tx.addContract(tx,input);for(const [action,actor] of [['offer','T1'],['accept','T2'],['approve','host'],['activate','host']])Tx.updateContract(tx,input.id,action,actor);Tx.stageContractSettlement(tx,input.id,{},'Y1Q2');const b=step(a.league,tx),r=b.transactions.groupFinanceV5.latest[0];assert.equal(r.status,'teaching_three_statements');assert.equal(r.internalEliminations.rent,8);assert.equal(r.internalEliminations.otherBalance,0);const state={...a.state,league:b.league,transactions:b.transactions};assert.equal(W.view(state,a.credentials.host).groupFinance[0].status,'teaching_three_statements');for(const t of a.credentials.teams)assert.equal(W.view(state,t.members[0].token).groupFinance,undefined);});
test('PK03 single-layer group runs 32 quarters, with NCI and frozen acquisition basis, six core businesses including fastbus',()=>{let a=initialControl();const basis=a.transactions.groupFinanceV5.latest[0].subsidiaries[0].acquisition,active=new Set();let fastbus=0;for(let i=1;i<=32;i++){if(i>1)a=step(a.league,a.transactions);const report=a.transactions.groupFinanceV5.latest[0];assert.equal(report.status,i===1?'balance_sheet_only':'teaching_three_statements',JSON.stringify({i,report}));assert.deepEqual(report.subsidiaries[0].acquisition,basis);assert.equal(report.balanceSheet.totalAssets,round(report.balanceSheet.totalLiabilities+report.totalNci+report.equityAttributableToParent));for(const row of a.league.history.at(-1).rows){assert.equal(row.financialCloseAudit.status,'reconciled');for(const b of row.byBusiness||[]){if(b.revenueWan>0)active.add(b.id);if(b.id==='fastbus')fastbus=round(fastbus+b.revenueWan);}}}assert.equal(active.size,11);assert.ok(fastbus>0);assert.equal(a.transactions.groupFinanceV5.history.length,32);console.log('PK03-season-summary',JSON.stringify({periods:a.league.period,groupReports:a.transactions.groupFinanceV5.history.length,activeBusinesses:[...active],fastbusRevenueWan:fastbus,acquisition:basis,closing:a.transactions.groupFinanceV5.latest[0]}));});
test('PK03 nested control is detected and not double-counted',()=>{const a=initialControl();approve(a.transactions,'RES-GRP2','T3','capital_increase');Tx.stageCapitalAction(a.transactions,'capitalIncrease',{id:'GRP-2',companyId:'T3',investorId:'T1',amount:2000,preMoneyValuation:1000,resolutionId:'RES-GRP2'},'Y1Q2');const b=step(a.league,a.transactions);assert.equal(b.transactions.groupFinanceV5.latest.length,2);for(const r of b.transactions.groupFinanceV5.latest){assert.equal(r.status,'review_required');assert.ok(r.reasons.includes('NESTED_OR_CYCLIC_CONTROL'));assert.equal(r.balanceSheet,undefined);}});
function stageContract(tx,c,input,period){Tx.addContract(tx,c);for(const [action,actor] of [['offer',c.proposerId],['accept',c.counterpartyId],['approve','host'],['activate','host']])Tx.updateContract(tx,c.id,action,actor);Tx.stageContractSettlement(tx,c.id,input,period);}
const groupRows=l=>l.history.at(-1).rows.filter(r=>['T1','T2'].includes(r.teamId));
const sumField=(l,s,f)=>round(groupRows(l).reduce((n,r)=>n+r.statements[s][f],0));
test('PK03 internal vehicle lease: rent, paired AR/AP and deposit eliminated; next quarter rolls rent but preserves deposit',()=>{
 let a=initialControl();stageContract(a.transactions,{id:'LEASE-DEPOSIT',type:'vehicle_lease',proposerId:'T1',counterpartyId:'T2',startPeriod:'Y1Q2',endPeriod:'Y1Q2',terms:{lessorTeamId:'T1',lesseeTeamId:'T2',vehicleId:'T1-diesel-1',rentPerPeriod:8,deposit:5}}, {},'Y1Q2');a=step(a.league,a.transactions);let r=a.transactions.groupFinanceV5.latest[0];assert.equal(r.status,'teaching_three_statements');assert.equal(r.internalEliminations.rent,8);assert.equal(r.internalEliminations.deposit,5);for(const f of ['accountsReceivable','accountsPayable'])assert.equal(r.balanceSheet[f],round(sumField(a.league,'balanceSheet',f)-8));for(const f of ['otherAssets','otherLiabilities'])assert.equal(r.balanceSheet[f],round(sumField(a.league,'balanceSheet',f)-5));for(const f of ['revenue','operatingExpenses'])assert.equal(r.incomeStatement[f],round(sumField(a.league,'incomeStatement',f)-8));assert.equal(r.incomeStatement.netProfit,sumField(a.league,'incomeStatement','netProfit'));assert.equal(r.cashFlow.operatingCashFlow,sumField(a.league,'cashFlow','operatingCashFlow'));a=step(a.league,a.transactions);r=a.transactions.groupFinanceV5.latest[0];assert.equal(r.status,'teaching_three_statements');assert.equal(r.internalEliminations.rent,0);assert.equal(r.internalEliminations.deposit,5);assert.equal(r.balanceSheet.accountsReceivable,sumField(a.league,'balanceSheet','accountsReceivable'));assert.equal(r.balanceSheet.otherAssets,round(sumField(a.league,'balanceSheet','otherAssets')-5));assert.equal(r.cashFlow.closingCash,r.balanceSheet.cash);
 const altered=structuredClone(a.transactions);
 const deposit=altered.ledger.journals.find(j=>j.id==='LEASE-DEPOSIT:Y1Q2:deposit-lessor');
 assert.ok(deposit);
 deposit.entries[0].teamId='T3';
 const invalid=require('../src/group-elimination-v5').derive(altered,new Set(['T1','T2']),r.subsidiaries.map(x=>x.acquisition),'Y1Q3',groupRows(a.league),a.league);
 assert.equal(invalid.deposit,0);
 assert.ok(invalid.reasons.includes('INTERNAL_SETTLEMENT_BASIS_UNVERIFIED'));
});
test('PK03 internal fastbus joint operation preserves external revenue and cost, eliminates persistent intercompany receivable/payable through 32 quarters',()=>{
 let a=initialControl(),trade=null;for(let p=2;p<=32;p++){const period=`Y${Math.floor((p-1)/4)+1}Q${(p-1)%4+1}`,plans=L.plans(a.league,p,'equal'),preview=L.runQuarter(a.league,plans,{}),src=preview.history.at(-1).rows.find(r=>r.teamId==='T1').byBusiness.find(b=>b.id==='fastbus');if(!trade&&src?.revenueWan>0){stageContract(a.transactions,{id:'GROUP-FASTBUS',type:'joint_operation',proposerId:'T1',counterpartyId:'T2',startPeriod:period,endPeriod:period,terms:{businessId:'fastbus',marketPoolId:'short_trip_shared',partners:[{teamId:'T1',revenueShare:.6,costShare:.6},{teamId:'T2',revenueShare:.4,costShare:.4}]}},{grossRevenue:src.revenueWan,directCost:src.costWan,sourceSettlementId:`${period}:T1:fastbus`,revenueAlreadyRecognized:true,recognizedByTeamId:'T1',costRecognizedByTeamId:'T1'},period);trade={period,revenue:src.revenueWan,cost:src.costWan};}a=step(a.league,a.transactions);const r=a.transactions.groupFinanceV5.latest[0];assert.equal(r.status,'teaching_three_statements',JSON.stringify({p,r}));assert.equal(r.incomeStatement.revenue,sumField(preview,'incomeStatement','revenue'));assert.equal(r.incomeStatement.directCost,sumField(preview,'incomeStatement','directCost'));assert.equal(r.balanceSheet.totalAssets,round(r.balanceSheet.totalLiabilities+r.totalNci+r.equityAttributableToParent));if(trade?.period===period){
 const altered=structuredClone(a.transactions);
 const id=`GROUP-FASTBUS:${period}:revenue-out`;
 assert.ok(altered.ledger.journals.some(j=>j.id===id));
 altered.ledger.journals=altered.ledger.journals.filter(j=>j.id!==id);
 const bad=require('../src/group-elimination-v5').derive(altered,new Set(['T1','T2']),r.subsidiaries.map(x=>x.acquisition),period,groupRows(a.league),a.league);
 assert.equal(bad.joint,0);assert.ok(bad.reasons.includes('INTERNAL_SETTLEMENT_BASIS_UNVERIFIED'));
 }if(trade){assert.ok(r.internalEliminations.joint>0);assert.equal(r.balanceSheet.otherAssets,round(sumField(a.league,'balanceSheet','otherAssets')-r.internalEliminations.joint));assert.equal(r.balanceSheet.otherLiabilities,round(sumField(a.league,'balanceSheet','otherLiabilities')-r.internalEliminations.joint));assert.ok(a.league.history.at(-1).rows.every(x=>x.financialCloseAudit.status==='reconciled'));}}assert.ok(trade);console.log('PK03-elimination-summary',JSON.stringify({periods:a.league.period,trade,closingEliminations:a.transactions.groupFinanceV5.latest[0].internalEliminations,closingBalance:a.transactions.groupFinanceV5.latest[0].balanceSheet}));
});
test('PK03 unsupported below-book internal asset sale remains blocked rather than making up unrealized profit and depreciation',()=>{let a=initialControl(),v=a.league.teams.find(t=>t.id==='T1').vehicles[0];stageContract(a.transactions,{id:'INTERNAL-SALE',type:'vehicle_sale',proposerId:'T1',counterpartyId:'T2',startPeriod:'Y1Q2',endPeriod:'Y1Q2',terms:{sellerTeamId:'T1',buyerTeamId:'T2',vehicleId:v.id,price:1,bookValue:round(v.gross-v.dep)}},{},'Y1Q2');a=step(a.league,a.transactions);assert.equal(a.transactions.groupFinanceV5.latest[0].status,'review_required');assert.ok(a.transactions.groupFinanceV5.latest[0].reasons.includes('INTERNAL_ASSET_BASIS_OR_LIFECYCLE_UNSUPPORTED'));});
test('PK03 missing historical settlement basis fails closed',()=>{let a=initialControl();stageContract(a.transactions,{id:'LEASE-MISSING',type:'vehicle_lease',proposerId:'T1',counterpartyId:'T2',startPeriod:'Y1Q2',endPeriod:'Y1Q2',terms:{lessorTeamId:'T1',lesseeTeamId:'T2',vehicleId:'T1-diesel-1',rentPerPeriod:8,deposit:0}},{},'Y1Q2');a=step(a.league,a.transactions);a.transactions.contracts['LEASE-MISSING'].settlementHistory=[];a=step(a.league,a.transactions);assert.equal(a.transactions.groupFinanceV5.latest[0].status,'review_required');assert.ok(a.transactions.groupFinanceV5.latest[0].reasons.includes('INTERNAL_SETTLEMENT_BASIS_UNVERIFIED'));});

test('PK03 upstream internal conventional vehicle sale eliminates gain and rolls forward original depreciation for eight years',()=>{
 let a=initialControl();const v=a.league.teams.find(t=>t.id==='T1').vehicles.find(v=>v.type==='diesel');const id=v.id;
 stageContract(a.transactions,{id:'ASSET-UP',type:'vehicle_sale',proposerId:'T1',counterpartyId:'T2',startPeriod:'Y1Q2',endPeriod:'Y1Q2',terms:{sellerTeamId:'T1',buyerTeamId:'T2',vehicleId:id,price:80,bookValue:round(v.gross-v.dep)}},{},'Y1Q2');
 const samples=[];for(let q=2;q<=32;q++){a=step(a.league,a.transactions);const r=a.transactions.groupFinanceV5.latest[0],e=r.internalEliminations?.assets;assert.equal(r.status,'teaching_three_statements',JSON.stringify({q,r}));assert.equal(r.equityMovement.status,'reconciled',JSON.stringify({q,e:r.equityMovement}));assert.equal(e.entries.length,1);assert.equal(r.balanceSheet.netPPE,round(sumField(a.league,'balanceSheet','netPPE')-e.ppe));assert.equal(r.incomeStatement.nonOperatingIncome,round(sumField(a.league,'incomeStatement','nonOperatingIncome')-e.gain));assert.equal(r.incomeStatement.depreciation,round(sumField(a.league,'incomeStatement','depreciation')+e.depAdjustment));assert.equal(r.incomeStatement.netProfit,round(sumField(a.league,'incomeStatement','netProfit')-e.gain-e.depAdjustment));const sub=a.league.teams.find(t=>t.id==='T1'),subrow=a.league.history.at(-1).rows.find(t=>t.teamId==='T1');assert.equal(r.totalNci,round((sub.balance.totalEquity-e.ppe)*(100-66.67)/100));assert.equal(r.incomeStatement.profitAttributableToNci,round((subrow.statements.incomeStatement.netProfit-e.gain-e.depAdjustment)*(100-66.67)/100));assert.equal(r.cashFlow.investingCashFlow,sumField(a.league,'cashFlow','investingCashFlow'));assert.equal(r.balanceSheet.totalAssets,round(r.balanceSheet.totalLiabilities+r.totalNci+r.equityAttributableToParent));assert.ok(a.league.history.at(-1).rows.every(x=>x.financialCloseAudit.status==='reconciled'));if([2,3,12,32].includes(q))samples.push({q,...e.entries[0],groupDep:r.incomeStatement.depreciation,nci:r.totalNci});}assert.ok(samples[0].currentGainReduction>0);assert.notEqual(samples[1].currentDepreciationAdjustment,0);console.log('PK03-asset-rollforward',JSON.stringify(samples));
});
test('PK03 downstream registered route right sale keeps historical cost and does not change NCI',()=>{
 let a=initialControl();Tx.registerRouteRight(a.transactions,a.league,{routeId:'GRP-ROUTE',ownerTeamId:'T2',bookValue:0});stageContract(a.transactions,{id:'ROUTE-DOWN',type:'route_right_transfer',proposerId:'T2',counterpartyId:'T1',startPeriod:'Y1Q2',endPeriod:'Y1Q2',terms:{sellerTeamId:'T2',buyerTeamId:'T1',routeId:'GRP-ROUTE',price:15,bookValue:0}},{},'Y1Q2');for(let q=2;q<=4;q++){a=step(a.league,a.transactions);const r=a.transactions.groupFinanceV5.latest[0];assert.equal(r.status,'teaching_three_statements',JSON.stringify(r));assert.equal(r.internalEliminations.assets.other,15);assert.equal(r.internalEliminations.assets.gain,q===2?15:0);assert.equal(r.balanceSheet.otherAssets,round(sumField(a.league,'balanceSheet','otherAssets')-15));assert.equal(r.totalNci,round(a.league.teams.find(t=>t.id==='T1').balance.totalEquity*(100-66.67)/100));}
});
test('PK03 missing original vehicle basis fails closed',()=>{let a=initialControl();const v=a.league.teams.find(t=>t.id==='T1').vehicles[0];stageContract(a.transactions,{id:'ASSET-BASIS',type:'vehicle_sale',proposerId:'T1',counterpartyId:'T2',startPeriod:'Y1Q2',endPeriod:'Y1Q2',terms:{sellerTeamId:'T1',buyerTeamId:'T2',vehicleId:v.id,price:80,bookValue:round(v.gross-v.dep)}},{},'Y1Q2');a=step(a.league,a.transactions);assert.equal(a.transactions.groupFinanceV5.latest[0].status,'teaching_three_statements');delete a.transactions.contracts['ASSET-BASIS'].settlementHistory[0].groupAssetBasis;const b=step(a.league,a.transactions);assert.equal(b.transactions.groupFinanceV5.latest[0].status,'review_required');assert.ok(b.transactions.groupFinanceV5.latest[0].reasons.includes('INTERNAL_ASSET_BASIS_OR_LIFECYCLE_UNSUPPORTED'));});
test('PK03 onward sale outside group does not release unverified historical gains',()=>{let a=initialControl();const v=a.league.teams.find(t=>t.id==='T1').vehicles[0];stageContract(a.transactions,{id:'ASSET-ON1',type:'vehicle_sale',proposerId:'T1',counterpartyId:'T2',startPeriod:'Y1Q2',endPeriod:'Y1Q2',terms:{sellerTeamId:'T1',buyerTeamId:'T2',vehicleId:v.id,price:80,bookValue:round(v.gross-v.dep)}},{},'Y1Q2');a=step(a.league,a.transactions);assert.equal(a.transactions.groupFinanceV5.latest[0].status,'teaching_three_statements');stageContract(a.transactions,{id:'ASSET-ON2',type:'vehicle_sale',proposerId:'T2',counterpartyId:'T3',startPeriod:'Y1Q3',endPeriod:'Y1Q3',terms:{sellerTeamId:'T2',buyerTeamId:'T3',vehicleId:v.id,price:80,bookValue:80}},{},'Y1Q3');a=step(a.league,a.transactions);assert.equal(a.transactions.groupFinanceV5.latest[0].status,'review_required');assert.ok(a.transactions.groupFinanceV5.latest[0].reasons.includes('INTERNAL_ASSET_BASIS_OR_LIFECYCLE_UNSUPPORTED'));assert.ok(a.league.history.at(-1).rows.every(x=>x.financialCloseAudit.status==='reconciled'));});
test('PK03 stable group equity movement uses source journals and reconciles total and ownership attribution across eight years',()=>{
 let a=initialControl();assert.equal(a.transactions.groupFinanceV5.latest[0].equityMovement,undefined);
 for(let q=2;q<=32;q++){a=step(a.league,a.transactions);const r=a.transactions.groupFinanceV5.latest[0],e=r.equityMovement;assert.equal(e.status,'reconciled',JSON.stringify({q,e}));assert.equal(e.total.difference,0);assert.equal(e.total.directEquityMovements,0);assert.equal(e.total.closing,r.balanceSheet.totalEquity);assert.equal(e.parent.closing,r.equityAttributableToParent);assert.equal(e.nci.closing,r.totalNci);}
 console.log('PK03-equity-summary',JSON.stringify(a.transactions.groupFinanceV5.latest[0].equityMovement));
});
test('PK03 group equity uses actual external capital journal, not an unexplained balance plug',()=>{
 let a=initialControl();approve(a.transactions,'RES-GRP-EXT','T2','capital_increase');Tx.stageCapitalAction(a.transactions,'capitalIncrease',{id:'GRP-EXT',companyId:'T2',investorId:'T3',amount:100,preMoneyValuation:10000,resolutionId:'RES-GRP-EXT'},'Y1Q2');a=step(a.league,a.transactions);const r=a.transactions.groupFinanceV5.latest[0],e=r.equityMovement;assert.equal(r.status,'teaching_three_statements',JSON.stringify(r));assert.equal(e.status,'reconciled',JSON.stringify(e));assert.equal(e.total.directEquityMovements,100);assert.equal(e.parent.directEquityMovements,100);assert.equal(e.nci.directEquityMovements,0);assert.ok(e.entities.find(x=>x.teamId==='T2').sourceMovements.some(x=>x.amount===100));
});

test('AUD35 group reporting rejects duplicated members and missing or nonfinite standalone statement sources',()=>{
 const x=initialControl(),y=step(x.league,x.transactions),F=require('../src/group-finance-v5');
 assert.equal(y.transactions.groupFinanceV5.latest[0].status,'teaching_three_statements');
 for(const alter of [rows=>{const i=rows.findIndex(r=>r.teamId==='T2');rows[i]=structuredClone(rows.find(r=>r.teamId==='T1'));},rows=>{delete rows.find(r=>r.teamId==='T1').statements.balanceSheet;},rows=>{rows.find(r=>r.teamId==='T1').statements.balanceSheet.cash=NaN;},rows=>{delete rows.find(r=>r.teamId==='T1').statements.cashFlow;}]){
  const l=structuredClone(y.league),tx=structuredClone(y.transactions);alter(l.history.at(-1).rows);const before=L.hash(l);F.close(tx,l,'Y1Q2');const report=tx.groupFinanceV5.latest[0];assert.equal(report.status,'review_required');assert.ok(report.reasons.includes('ENTITY_CLOSE_NOT_RECONCILED'));assert.equal(report.balanceSheet,undefined);assert.equal(L.hash(l),before);
 }
});


test('AUD35 balanced but stale legal-entity source cannot be certified by a reconciled flag',()=>{
 const x=initialControl(),y=step(x.league,x.transactions),GF=require('../src/group-finance-v5');
 assert.equal(y.transactions.groupFinanceV5.latest[0].status,'teaching_three_statements');
 for(const alter of [b=>{b.totalAssets+=1;},b=>{b.cash+=1;b.totalCurrentAssets+=1;b.totalAssets+=1;b.retainedEarnings+=1;b.totalEquity+=1;}]){
  const l=structuredClone(y.league),tx=structuredClone(y.transactions),r=l.history.at(-1).rows.find(r=>r.teamId==='T1');alter(r.statements.balanceSheet);
  assert.equal(r.financialCloseAudit.status,'reconciled');const before=L.hash(l);GF.close(tx,l,'Y1Q2');
  const report=tx.groupFinanceV5.latest[0];assert.equal(report.status,'review_required');assert.ok(report.reasons.includes('ENTITY_CLOSE_NOT_RECONCILED'));assert.equal(report.balanceSheet,undefined);assert.equal(L.hash(l),before);
 }
});


test('AUD35 independent cumulative book rejects synchronized balances and stale or missing books',()=>{
 const x=initialControl(),y=step(x.league,x.transactions),GF=require('../src/group-finance-v5');
 for(const mode of ['shared','separate','stale-period','stale-ordinal','missing']){
  const l=structuredClone(y.league),tx=structuredClone(y.transactions),r=l.history.at(-1).rows.find(r=>r.teamId==='T1'),t=l.teams.find(t=>t.id==='T1');
  if(mode==='shared'||mode==='separate'){
   const corrupt=b=>{b.cash+=1;b.totalCurrentAssets+=1;b.totalAssets+=1;b.retainedEarnings+=1;b.totalEquity+=1;};
   if(mode==='shared'){r.statements.balanceSheet=t.balance;corrupt(t.balance);}
   else{r.statements.balanceSheet=structuredClone(t.balance);corrupt(t.balance);corrupt(r.statements.balanceSheet);}
   assert.deepEqual(r.statements.balanceSheet,t.balance);assert.equal(r.statements.balanceSheet.balanceDifference,0);
  }else if(mode==='stale-period')tx.cumulativeBook.periods.at(-1).periodId='Y1Q1';
  else if(mode==='stale-ordinal')tx.cumulativeBook.through--;
  else delete tx.cumulativeBook;
  const before=L.hash(l);GF.close(tx,l,'Y1Q2');const report=tx.groupFinanceV5.latest[0];
  assert.equal(report.status,'review_required',mode);assert.ok(report.reasons.includes('ENTITY_CLOSE_NOT_RECONCILED'),mode);assert.equal(report.balanceSheet,undefined,mode);assert.equal(L.hash(l),before);
 }
});


test('AUD35 balanced but misclassified group entity income and cash flow must match posted quarter journals',()=>{
 const x=initialControl(),y=step(x.league,x.transactions),GF=require('../src/group-finance-v5');
 assert.equal(y.transactions.groupFinanceV5.latest[0].status,'teaching_three_statements');
 for(const alter of [
  r=>{r.statements.incomeStatement.revenue+=1;r.statements.incomeStatement.directCost+=1;},
  r=>{r.statements.cashFlow.operatingCashFlow+=1;r.statements.cashFlow.investingCashFlow-=1;},
  r=>{r.statements.incomeStatement.operatingProfit+=1;},
  r=>{r.financialCloseAudit.periodId='Y1Q1';}
 ]){
  const l=structuredClone(y.league),tx=structuredClone(y.transactions),r=l.history.at(-1).rows.find(r=>r.teamId==='T1');
  alter(r);assert.equal(r.financialCloseAudit.status,'reconciled');const before=L.hash(l);
  GF.close(tx,l,'Y1Q2');const report=tx.groupFinanceV5.latest[0];
  assert.equal(report.status,'review_required');assert.ok(report.reasons.includes('ENTITY_PERIOD_STATEMENTS_UNVERIFIED'),JSON.stringify(report));
  assert.equal(report.balanceSheet,undefined);assert.equal(report.incomeStatement,undefined);assert.equal(report.cashFlow,undefined);assert.equal(L.hash(l),before);
 }
});
