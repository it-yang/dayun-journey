'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),I=require('../src/vehicle-insurance-v5'),C=require('../src/cumulative-ledger');
const config=lag=>{const c=structuredClone(require('../config/league.json'));c.initialVehicles={diesel:4,gasoline:2,electric:4};c.gates.fastbus=1;c.dispatchPolicy={...require('../config/dispatch-policy.example.json'),driversPerTeam:20,chargeConnectors:20};c.lifecyclePolicy={...require('../config/lifecycle-policy.example.json'),maintenanceIntervalKm:1e7,batteryDegradationPer10000Km:0,insurance:{...require('../config/insurance-policy.example.json'),accidentProbabilityPer10000Km:1,...(lag?{payoutLagQuarters:1}:{})}};return c;};
const step=(l,tx)=>Q.settle(tx,l,L.plans(l,l.period+1),{});
test('AUD-34 official insurance accrual and later collection remain separate from revenue and reconcile through three quarters',()=>{
 let l=L.initial(config(true)),tx=Q.create(l),base=L.initial(config(false)),bt=Q.create(base),prior={};
 for(let p=1;p<=3;p++){({league:l,transactions:tx}=step(l,tx));({league:base,transactions:bt}=step(base,bt));const h=l.history.at(-1),bh=base.history.at(-1);
  for(const r of h.rows){const b=bh.rows.find(x=>x.teamId===r.teamId),t=r.lifecycleSummary.insurance.timing,old=prior[r.teamId]??0;
   a.equal(t.cashCollectedWan,old);a.equal(t.closingClaimReceivableWan,t.recognizedRecoveryWan);a.equal(r.statements.incomeStatement.nonOperatingIncome,r.lifecycleSummary.insurance.recoveryWan);
   a.equal(Math.round((r.statements.balanceSheet.accountsReceivable-b.statements.balanceSheet.accountsReceivable)*100),Math.round(t.closingClaimReceivableWan*100));
   a.equal(Math.round((r.statements.cashFlow.operatingCashFlow-b.statements.cashFlow.operatingCashFlow)*100),Math.round((old-t.recognizedRecoveryWan)*100));
   a.deepEqual(r.byBusiness,b.byBusiness);const seg=r.managementMetrics.businessCapitalReturn,baseline=b.managementMetrics.businessCapitalReturn;for(const v of seg.rows.filter(v=>v.id!=='shared_idle'))a.equal(v.receivableWan,baseline.rows.find(x=>x.id===v.id).receivableWan);const shared=seg.rows.at(-1);a.equal(Math.round((shared.receivableWan-baseline.rows.at(-1).receivableWan)*100),Math.round(t.closingClaimReceivableWan*100));if(t.closingClaimReceivableWan>0){a.equal(shared.quarterReturnPct,null);a.equal(shared.averageCapitalReturnPct,null);a.equal(seg.insuranceClaimReceivableWan,t.closingClaimReceivableWan);}a.equal(r.byBusiness.filter(x=>x.id==='fastbus').length,1);a.equal(r.financialCloseAudit.status,'reconciled');C.verify(tx.cumulativeBook.ledger,r.teamId,l.teams.find(x=>x.id===r.teamId).balance);
   const js=tx.ledger.journals.filter(j=>j.periodId===h.periodId&&j.entries[0].teamId===r.teamId);
   if(t.recognizedRecoveryWan)a.equal(js.find(j=>j.id.endsWith(':insurance-recovery')).entries[0].account,'AccountsReceivable');
   if(old){const j=js.find(j=>j.id.endsWith(':insurance-collection'));a.equal(j.entries[0].account,'Cash');a.equal(j.entries[1].account,'AccountsReceivable');a.equal(j.entries[0].amount,old);}
   if(p===2)a.ok(t.recognizedRecoveryWan>0);prior[r.teamId]=t.closingClaimReceivableWan;
  }
 }
});
test('AUD-34 lag is optional, validates prior company entitlement and refuses missing evidence',()=>{const p={...require('../config/insurance-policy.example.json'),payoutLagQuarters:1},v={recoveryWan:2,claims:[{vehicleId:'T1-diesel-1',recoveryWan:2}]};a.throws(()=>I.validate({...p,payoutLagQuarters:2}),/invalid/);const q=I.timing(v,p,null,0,1);a.equal(q.cashCollectedWan,0);a.throws(()=>I.timing(v,p,null,2,2),/prior quarter missing/);a.throws(()=>I.timing(v,p,q,1,2),/opening receivable mismatch/);a.equal(I.timing(v,p,q,2,2).cashCollectedWan,2);a.equal(I.timing(v,{...p,payoutLagQuarters:0},null,0,1),null);});
