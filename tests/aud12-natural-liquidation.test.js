'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),C=require('../src/capital'),Book=require('../src/cumulative-ledger'),Crisis=require('../src/crisis-engine');
test('AUD-12 natural losses, protection and review lead to approved liquidation and adviser status without duplicate journals',()=>{
 const cfg=structuredClone(require('../config/league.json'));Object.assign(cfg,{years:5,initialCashWan:4000,initialDebtWan:3000,creditLimitWan:10000,initialVehicles:{diesel:2,gasoline:0,electric:0},headquartersAnnualWan:1000,marketingAnnualWan:100,receivableRatio:0});cfg.gates.fastbus=1;
 let l=L.initial(cfg),tx=Q.create(l);
 const step=(event={demand:0})=>{const previous=L.hash({l,tx}),out=Q.settle(tx,l,L.plans(l,l.period+1,'equal'),event);a.equal(L.hash({l,tx}),previous);({league:l,transactions:tx}=out);for(const t of l.teams){Book.verify(tx.cumulativeBook.ledger,t.id,t.balance);a.equal(l.history.at(-1).rows.find(r=>r.teamId===t.id).financialCloseAudit.status,'reconciled');}};
 for(let i=0;i<4;i++)step();a.equal(l.teams[0].crisisPhase,'protection');
 for(let i=4;i<8;i++)step();a.equal(l.teams[0].crisisPhase,'review');a.ok(l.teams[0].balance.totalEquity<0);
 Q.registerRouteRight(tx,l,{routeId:'LQ-TEACH-RIGHT',ownerTeamId:'T1',bookValue:0});
 let cap=C.proposeResolution(tx.capitalState,{id:'NAT-LQ-R',companyId:'T1',type:'liquidation',proposedBy:'T1'});cap=C.castVote(cap,{resolutionId:'NAT-LQ-R',holderId:'T1',vote:'yes'});tx.capitalState=C.closeResolution(cap,'NAT-LQ-R');
 Q.stageCapitalAction(tx,'liquidateCompany',{id:'NAT-LQ',companyId:'T1',assetProceeds:0,resolutionId:'NAT-LQ-R',hostApproved:true},'Y3Q1');
 step();
 const team=l.teams[0],cr=tx.crisisTeams.T1,rec=tx.capitalState.liquidations.find(x=>x.id==='NAT-LQ');
 a.equal(team.status,'exited');a.equal(team.crisisPhase,'exited');a.equal(team.balance.totalAssets,0);a.equal(team.balance.totalLiabilities,0);a.equal(team.vehicles.length,0);a.equal(tx.routeRights['LQ-TEACH-RIGHT'],undefined);a.equal(cr.phase,'exited');a.equal(cr.teamRole,'adviser');a.equal(cr.exit.priorPhase,'review');a.deepEqual(cr.exit.capitalRecord,rec);a.equal(Crisis.permissions(cr).operate,false);a.equal(Crisis.permissions(cr).adviser,true);
 const n=tx.ledger.journals.filter(j=>j.id.startsWith('CAP:NAT-LQ:')).length;a.ok(n>0);a.equal(cr.audit.filter(x=>x.id==='NAT-LQ:liquidation-state').length,1);
 const beforeRejected=L.hash(tx);a.throws(()=>Q.stageCrisisAction(tx,'T1','rescue',{id:'FORBIDDEN-EXIT',amount:100},'Y3Q4'),{code:'CRISIS_TEAM_EXITED'});a.equal(L.hash(tx),beforeRejected);
 step({demand:1});a.equal(l.history.at(-1).rows[0].exited,true);a.equal(l.history.at(-1).rows[0].byBusiness.length,0);a.equal(tx.crisisTeams.T1.phase,'exited');a.equal(tx.ledger.journals.filter(j=>j.id.startsWith('CAP:NAT-LQ:')).length,n);a.equal(l.history.at(-1).rows[1].byBusiness.filter(b=>b.id==='fastbus').length,1);
});
