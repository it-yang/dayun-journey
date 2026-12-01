'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),C=require('../src/capital'),GF=require('../src/group-finance-v5');
const step=(l,tx)=>Q.settle(tx,l,L.plans(l,l.period+1,'equal'),{});
test('AUD-35/36 stable actual group segment bridge reconciles fastbus and other capital, excludes unsupported eliminations',()=>{
 let l=L.initial(),tx=Q.create(l),s=C.proposeResolution(tx.capitalState,{id:'R',companyId:'T1',type:'capital_increase',proposedBy:'T1'});s=C.castVote(s,{resolutionId:'R',holderId:'T1',vote:'yes'});tx.capitalState=C.closeResolution(s,'R');
 Q.stageCapitalAction(tx,'capitalIncrease',{id:'CAP',companyId:'T1',investorId:'T2',amount:2000,preMoneyValuation:1000,resolutionId:'R'},'Y1Q1');({league:l,transactions:tx}=step(l,tx));a.equal(tx.groupFinanceV5.latest[0].businessCapitalBridge.status,'unavailable');
 ({league:l,transactions:tx}=step(l,tx));const g=tx.groupFinanceV5.latest[0],b=g.businessCapitalBridge,rows=l.history.at(-1).rows.filter(r=>['T1','T2'].includes(r.teamId));
 a.equal(b.status,'verified_sum_without_internal_eliminations');a.equal(b.rows.filter(r=>r.id==='fastbus').length,1);a.equal(Math.round(b.rows.reduce((n,r)=>n+r.revenueWan,0)*100),Math.round(g.incomeStatement.revenue*100));a.equal(Math.round((b.closingOperatingCapitalWan+b.unallocatedOtherNetCapitalWan)*100),Math.round(b.groupInvestedCapitalWan*100));a.ok(b.rows.every(r=>r.averageCapitalReturnPct===undefined));
 const bad=structuredClone(g);bad.internalEliminations.rent=1;a.equal(GF.businessCapitalBridge(bad,rows).reason,'INTERNAL_ELIMINATION_REQUIRES_ATTRIBUTION');const broken=structuredClone(rows);broken[0].managementMetrics.businessCapitalReturn.rows[0].revenueWan++;a.equal(GF.businessCapitalBridge(g,broken).reason,'ENTITY_SEGMENT_RECONCILIATION_FAILED');
 const brokenGroup=structuredClone(g);brokenGroup.incomeStatement.revenue++;a.equal(GF.businessCapitalBridge(brokenGroup,rows).reason,'GROUP_SEGMENT_RECONCILIATION_FAILED');
});
