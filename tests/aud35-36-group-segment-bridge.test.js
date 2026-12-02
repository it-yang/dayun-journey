'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),C=require('../src/capital'),GF=require('../src/group-finance-v5');
const step=(l,tx)=>Q.settle(tx,l,L.plans(l,l.period+1,'equal'),{});
test('AUD-35/36 stable actual group segment bridge reconciles fastbus and other capital, excludes unsupported eliminations',()=>{
 let l=L.initial(),tx=Q.create(l),s=C.proposeResolution(tx.capitalState,{id:'R',companyId:'T1',type:'capital_increase',proposedBy:'T1'});s=C.castVote(s,{resolutionId:'R',holderId:'T1',vote:'yes'});tx.capitalState=C.closeResolution(s,'R');
 Q.stageCapitalAction(tx,'capitalIncrease',{id:'CAP',companyId:'T1',investorId:'T2',amount:2000,preMoneyValuation:1000,resolutionId:'R'},'Y1Q1');({league:l,transactions:tx}=step(l,tx));a.equal(tx.groupFinanceV5.latest[0].businessCapitalBridge.status,'unavailable');
 ({league:l,transactions:tx}=step(l,tx));const g=tx.groupFinanceV5.latest[0],b=g.businessCapitalBridge,rows=l.history.at(-1).rows.filter(r=>['T1','T2'].includes(r.teamId));
 a.equal(b.status,'verified_sum_without_internal_eliminations');a.equal(b.rows.filter(r=>r.id==='fastbus').length,1);a.equal(Math.round(b.rows.reduce((n,r)=>n+r.revenueWan,0)*100),Math.round(g.incomeStatement.revenue*100));a.equal(Math.round((b.closingOperatingCapitalWan+b.unallocatedOtherNetCapitalWan)*100),Math.round(b.groupInvestedCapitalWan*100));a.ok(b.rows.every(r=>r.averageCapitalReturnPct===undefined));
 const bad=structuredClone(g);bad.internalEliminations.rent=1;a.equal(GF.businessCapitalBridge(bad,rows).reason,'INTERNAL_ELIMINATION_REQUIRES_ATTRIBUTION');const broken=structuredClone(rows);broken[0].managementMetrics.businessCapitalReturn.rows[0].revenueWan++;a.equal(GF.businessCapitalBridge(g,broken).reason,'ENTITY_SEGMENT_RECONCILIATION_FAILED');
 const wrongPeriod=structuredClone(rows);wrongPeriod[0].financialCloseAudit.periodId='Y1Q1';a.equal(GF.businessCapitalBridge(g,wrongPeriod).reason,'ENTITY_TRANSACTION_OR_CLOSE_UNVERIFIED');
 const wrongTeam=structuredClone(rows);wrongTeam[0].financialCloseAudit.teamId='T8';a.equal(GF.businessCapitalBridge(g,wrongTeam).reason,'ENTITY_TRANSACTION_OR_CLOSE_UNVERIFIED');
 const brokenGroup=structuredClone(g);brokenGroup.incomeStatement.revenue++;a.equal(GF.businessCapitalBridge(brokenGroup,rows).reason,'GROUP_SEGMENT_RECONCILIATION_FAILED');
});


test('AUD35/36 group cash return requires adjacent verified periods and independently reconciled cash classes',()=>{
 const sub=[{companyId:'T1',ownershipPct:60,acquisition:{operationId:'CAP'}}],prev={parentId:'T2',periodId:'Y1Q4',status:'balance_sheet_only',subsidiaries:sub,balanceSheet:{totalEquity:1000,debt:200,cash:300}};
 const report={...prev,periodId:'Y2Q1',status:'teaching_three_statements',periodStatementStatus:'stable_scope_full_quarter',equityMovement:{status:'reconciled',periodId:'Y2Q1'},balanceSheet:{totalEquity:1100,debt:200,cash:350},cashFlow:{openingCash:300,closingCash:350,netCashChange:50,operatingCashFlow:80,investingCashFlow:-20,financingCashFlow:-10,cashBalanceDifference:0,cashFlowReconciliationDifference:0}};
 const before=JSON.stringify({prev,report}),valid=GF.capitalCashReturn(prev,report);a.equal(valid.status,'calculated');a.equal(valid.averageInvestedCapitalWan,925);a.equal(valid.quarterCashReturnPct,8.65);
 for(const p of [{...prev,periodId:'Y1Q3'},{...prev,periodId:'Y2Q1'},{...prev,status:'review_required'}])a.equal(GF.capitalCashReturn(p,report).reason,'PERIOD_SOURCE_UNVERIFIED');
 for(const x of [{...report,equityMovement:{...report.equityMovement,periodId:'Y1Q4'}},{...report,periodId:'Y02Q1'}])a.equal(GF.capitalCashReturn(prev,x).reason,'PERIOD_SOURCE_UNVERIFIED');
 for(const f of [{...report.cashFlow,operatingCashFlow:81},{...report.cashFlow,operatingCashFlow:80.001},{...report.cashFlow,financingCashFlow:undefined}])a.equal(GF.capitalCashReturn(prev,{...report,cashFlow:f}).reason,'CASH_FLOW_NOT_VERIFIED');
 a.equal(JSON.stringify({prev,report}),before);
});
