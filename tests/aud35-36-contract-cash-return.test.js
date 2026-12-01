'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),S=require('../src/business-roic-v5'),C=require('../src/capital'),GF=require('../src/group-finance-v5');
const step=(l,tx)=>Q.settle(tx,l,L.plans(l,l.period+1,'equal'),{});
test('AUD-36 posted customer contracts attribute service revenue separately from fastbus tickets and preserve bridge',()=>{
 const l=L.initial(),tx=Q.create(l),baseline=step(l,Q.create(l));
 for(const [id,businessId,marketPoolId] of [['FB','fastbus','short_trip_shared'],['COMM','enterprise_commute','enterprise_commute']]){
 const c=Q.addContract(tx,{id,type:'customer_service',proposerId:'T1',counterpartyId:'EXT-'+id,startPeriod:'Y1Q1',endPeriod:'Y1Q4',terms:{providerTeamId:'T1',customerId:'EXT-'+id,customerName:'教学客户',businessId,marketPoolId,committedUnits:100,unitPrice:1000,penaltyRate:.1,defaultThreshold:.5}});c.status='active';Q.stageContractSettlement(tx,id,{deliveredUnits:90},1);}
 const r=step(l,tx),row=r.league.history[0].rows[0],m=row.managementMetrics,x=m.businessContractAttribution;
 a.equal(row.financialCloseAudit.status,'reconciled');a.equal(x.status,'source_verified');a.equal(x.rows.length,2);a.ok(x.rows.every(v=>v.revenueWan===9&&v.penaltyWan===.1&&v.receivableDeltaWan===9&&v.revenueClass==='separate_contract_service_not_ticket'));a.equal(x.remainingUnattributed.revenueWan,0);a.equal(x.remainingUnattributed.ebitWan,0);a.equal(x.remainingUnattributed.receivableWan,0);
 const old=baseline.league.history[0].rows[0];a.deepEqual(row.byBusiness,old.byBusiness);a.deepEqual(m.businessCapitalReturn,old.managementMetrics.businessCapitalReturn);a.equal(row.byBusiness.filter(x=>x.id==='fastbus').length,1);
 const refs=r.transactions.settlementHistory[0].contractJournalRefs,results=r.transactions.settlementHistory[0].results;
 const bad=S.contractAttribution({row,periodId:'Y1Q1',contracts:r.transactions.contracts,results,refs,journals:[]});a.equal(bad.status,'review_required');a.equal(bad.rows.length,0);a.equal(bad.remainingUnattributed.revenueWan,18);
 const duplicate=structuredClone(refs);
 duplicate.find(ref=>ref.contractId==='FB').journalIds=duplicate.find(ref=>ref.contractId==='COMM').journalIds;
 const wrong=S.contractAttribution({row,periodId:'Y1Q1',contracts:r.transactions.contracts,results,refs:duplicate,journals:r.transactions.ledger.journals});
 a.equal(wrong.status,'review_required');
 a.deepEqual(wrong.issues,['FB']);
 a.deepEqual(wrong.rows.map(v=>v.contractId),['COMM']);
 a.equal(wrong.remainingUnattributed.revenueWan,9);
 const swapped=structuredClone(r.transactions.ledger.journals),rev=swapped.find(j=>j.id==='FB:Y1Q1:revenue'),pen=swapped.find(j=>j.id==='FB:Y1Q1:penalty');
 [rev.entries,pen.entries]=[pen.entries,rev.entries];
 const wrongPurpose=S.contractAttribution({row,periodId:'Y1Q1',contracts:r.transactions.contracts,results,refs,journals:swapped});
 a.equal(wrongPurpose.status,'review_required');a.deepEqual(wrongPurpose.issues,['FB']);a.deepEqual(wrongPurpose.rows.map(v=>v.contractId),['COMM']);a.equal(wrongPurpose.remainingUnattributed.revenueWan,9);
 const legacy=structuredClone(r.transactions.contracts);legacy.COMM.terms.marketPoolId='enterprise_mobility';const x2=S.contractAttribution({row,periodId:'Y1Q1',contracts:legacy,results,refs,journals:r.transactions.ledger.journals});a.equal(x2.status,'review_required');a.deepEqual(x2.issues,['COMM']);a.equal(x2.remainingUnattributed.revenueWan,9);
});
test('AUD-35/36 real stable group cash return after acquisition and explicit unavailable first quarter',()=>{
 let l=L.initial(),tx=Q.create(l);let s=C.proposeResolution(tx.capitalState,{id:'R',companyId:'T1',type:'capital_increase',proposedBy:'T1'});s=C.castVote(s,{resolutionId:'R',holderId:'T1',vote:'yes'});tx.capitalState=C.closeResolution(s,'R');
 Q.stageCapitalAction(tx,'capitalIncrease',{id:'CAP',companyId:'T1',investorId:'T2',amount:2000,preMoneyValuation:1000,resolutionId:'R'},'Y1Q1');({league:l,transactions:tx}=step(l,tx));const first=tx.groupFinanceV5.latest[0];a.equal(first.status,'balance_sheet_only');a.equal(first.capitalCashReturn.quarterCashReturnPct,null);
 ({league:l,transactions:tx}=step(l,tx));const g=tx.groupFinanceV5.latest[0],v=g.capitalCashReturn;a.equal(g.status,'teaching_three_statements');a.equal(g.equityMovement.status,'reconciled');a.equal(v.status,'calculated');a.equal(v.openingInvestedCapitalWan,Math.round((first.balanceSheet.totalEquity+first.balanceSheet.debt-first.balanceSheet.cash)*100)/100);a.equal(v.operatingCashFlowWan,g.cashFlow.operatingCashFlow);a.equal(v.quarterCashReturnPct,Math.round(v.operatingCashFlowWan/v.averageInvestedCapitalWan*10000)/100);
 const bad=structuredClone(g);bad.cashFlow.closingCash++;a.equal(GF.capitalCashReturn(first,bad).quarterCashReturnPct,null);
});
