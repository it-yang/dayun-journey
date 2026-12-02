'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),G=require('../src/governance'),I=require('../src/vehicle-insurance-v5'),C=require('../src/capital'),W=require('../src/workspace'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{createAdminServer}=require('../src/season-admin-http-v5');
test('AUD-34 frozen insurance preset requires dispatch, defaults off and clones exactly',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'insurance-preset-')),token=crypto.randomBytes(32).toString('hex'),app=createAdminServer({root,token}),base='http://127.0.0.1:'+await app.listen();
 const req=async b=>{const r=await fetch(base+'/api/seasons',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(b)});return {status:r.status,body:await r.json()}};
 try{const p='lag-one-quarter-v1',dispatchPolicy=require('../config/dispatch-policy.example.json');a.equal((await req({action:'create',id:'bad',insuranceTeachingPreset:p})).status,400);a.equal((await req({action:'create',id:'bad2',dispatchPolicy,insuranceTeachingPreset:'unknown'})).status,400);
 const n=await req({action:'create',id:'insurance',years:5,dispatchPolicy,insuranceTeachingPreset:p});a.equal(n.status,200);const read=id=>require('../src/incremental-store').recover(path.join(root,'active',id,'season.json')).state;const s=read('insurance');a.equal(s.league.config.lifecyclePolicy.insurance.payoutLagQuarters,1);const copy=await req({action:'clone',source:'insurance',id:'copy'});a.equal(copy.status,200);a.equal(copy.body.result.parameterHash,n.body.result.parameterHash);a.deepEqual(read('copy').league.config.lifecyclePolicy,s.league.config.lifecyclePolicy);a.equal((await req({action:'create',id:'normal',years:5,dispatchPolicy})).status,200);a.equal(read('normal').league.config.lifecyclePolicy,undefined);
 }finally{await app.close();fs.rmSync(root,{recursive:true,force:true});}
});
test('AUD-34 outstanding claims block liquidation atomically; collect before formal exit',()=>{
 const config=structuredClone(require('../config/league.json'));config.years=5;config.receivableRatio=0;config.initialVehicles={diesel:4,gasoline:2,electric:4};config.gates.fastbus=1;config.dispatchPolicy={...require('../config/dispatch-policy.example.json'),driversPerTeam:20,chargeConnectors:20};config.lifecyclePolicy={...require('../config/lifecycle-policy.example.json'),maintenanceIntervalKm:1e7,batteryDegradationPer10000Km:0,insurance:{...require('../config/insurance-accrual-policy.example.json'),accidentProbabilityPer10000Km:1}};
 const {state:s,credentials:c}=G.create({config});let l=s.league,tx=s.transactions;
 const plans=()=>{const p=L.plans(l,l.period+1,'equal');if(l.period>=1)p[0].weights={};return p;};
 const step=()=>{({league:l,transactions:tx}=Q.settle(tx,l,plans(),{}));};
 step();const projected=L.runQuarter(l,plans(),{}),target=projected.teams[0],pre=projected.history.at(-1).rows[0].lifecycleSummary.insurance.timing;a.ok(pre.closingClaimReceivableWan>0);
 const approve=(id)=>{let cap=C.proposeResolution(tx.capitalState,{id,companyId:'T1',type:'liquidation',proposedBy:'T1'});cap=C.castVote(cap,{resolutionId:id,holderId:'T1',vote:'yes'});tx.capitalState=C.closeResolution(cap,id);};
 approve('R-LQ');const rejected=structuredClone(tx);Q.stageCapitalAction(rejected,'liquidateCompany',{id:'LQ-REJECTED',companyId:'T1',assetProceeds:target.balance.totalAssets-target.balance.cash,resolutionId:'R-LQ',hostApproved:true},'Y1Q2');
 const hash=L.hash({l,rejected});a.throws(()=>Q.settle(rejected,l,plans(),{}),{code:'LIQUIDATION_FINANCIAL_ASSETS_UNRESOLVED'});a.equal(L.hash({l,rejected}),hash);
 step();a.equal(I.disclosure(l,'T1',tx.ledger.journals).periods.at(-1).status,'awaiting_next_quarter');
 const fabricated=structuredClone(l);fabricated.history[1].rows[0].lifecycleSummary.insurance.timing.outstandingClaims[0].vehicleId='unrelated-vehicle';a.equal(I.disclosure(fabricated,'T1',tx.ledger.journals).periods.at(-1).status,'review_required');a.equal(I.disclosure(l,'T1',tx.ledger.journals).periods.at(-1).status,'awaiting_next_quarter');
 const terminalFixture=structuredClone(l),terminalJournals=tx.ledger.journals;
 const q3=L.runQuarter(l,plans(),{}),t3=q3.teams[0],claim3=q3.history.at(-1).rows[0].lifecycleSummary.insurance.timing;a.equal(claim3.cashCollectedWan,pre.closingClaimReceivableWan);a.equal(claim3.closingClaimReceivableWan,0);a.equal(t3.balance.accountsReceivable,0);
 approve('R-LQ-3');Q.stageCapitalAction(tx,'liquidateCompany',{id:'LQ-3',companyId:'T1',assetProceeds:t3.balance.totalAssets-t3.balance.cash,resolutionId:'R-LQ-3',hostApproved:true},'Y1Q3');step();
 a.equal(l.teams[0].status,'exited');a.equal(l.teams[0].balance.accountsReceivable,0);a.equal(l.history.at(-1).rows[0].financialCloseAudit.status,'reconciled');const d=I.disclosure(l,'T1',tx.ledger.journals).periods.at(-1);a.equal(d.status,'no_pending_claim');a.equal(d.closingWan,0);a.equal(d.collectedWan,pre.closingClaimReceivableWan);
 const damaged=structuredClone(l);damaged.history[2].rows[0].lifecycleSummary.insurance.timing.collectedClaims[0].vehicleId='wrong-vehicle';a.equal(I.disclosure(damaged,'T1',tx.ledger.journals).periods.at(-1).status,'review_required');a.equal(I.disclosure(l,'T1',tx.ledger.journals).periods.at(-1).status,'no_pending_claim');
 step();a.equal(I.disclosure(l,'T1',tx.ledger.journals).periods.at(-1).status,'no_pending_claim');a.equal(tx.ledger.journals.filter(j=>j.id==='OP:Y1Q3:T1:insurance-collection').length,1);a.ok(!tx.ledger.journals.some(j=>j.id==='OP:Y1Q4:T1:insurance-collection'));
 const current={...s,league:l,transactions:tx};const own=W.view(current,c.teams[0].members[0].token).own.insuranceDisclosure;a.deepEqual(own,I.disclosure(l,'T1',tx.ledger.journals));a.equal(W.view(current,c.teams[1].members[0].token).own.insuranceDisclosure.teamId,'T2');a.equal(W.view(current,c.host).own,undefined);
 // Boundary-only fixture of a known nonzero claim; not an actual completed season.
 terminalFixture.config.years=.5;
 a.equal(I.disclosure(terminalFixture,'T1',terminalJournals).periods.at(-1).status,'pending_after_season');
 const altered={...current,transactions:structuredClone(tx)};
 altered.transactions.ledger.journals=altered.transactions.ledger.journals.filter(j=>j.id!=='OP:Y1Q3:T1:insurance-collection');
 const ownBroken=W.view(altered,c.teams[0].members[0].token).own.insuranceDisclosure;
 a.equal(ownBroken.periods[2].status,'review_required');
 a.equal(ownBroken.periods[2].collectedWan,undefined);
 a.deepEqual(W.view(altered,c.teams[1].members[0].token).own.insuranceDisclosure,W.view(current,c.teams[1].members[0].token).own.insuranceDisclosure);
});
