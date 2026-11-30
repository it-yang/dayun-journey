'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),T=require('../src/talent-v5'),R=require('../src/minute-dispatch-v5'),B=require('../src/business-roic-v5');
test('AUD-36 vehicle sale verifies seller operating assignment and buyer unassigned capital',()=>{
 const config=structuredClone(require('../config/league.json'));config.gates.fastbus=1;const l=L.initial(config),tx=Q.create(l),p=L.plans(l,1,'equal'),h=L.runQuarter(l,p,{}).history[0],assigned=h.assignments.find(x=>x.teamId==='T1'&&x.businessId==='fastbus')??h.assignments.find(x=>x.teamId==='T1'),id=assigned.vehicleId;
 const c=Q.addContract(tx,{id:'SALE-BUS',type:'vehicle_sale',proposerId:'T1',counterpartyId:'T2',startPeriod:'Y1Q1',endPeriod:'Y1Q4',terms:{sellerTeamId:'T1',buyerTeamId:'T2',vehicleId:id,price:30,bookValue:30}});c.status='active';Q.stageContractSettlement(tx,c.id,{},'Y1Q1');
 const r=Q.settle(tx,l,p,{}),rows=r.league.history[0].rows,x=rows[0].managementMetrics.businessVehicleSaleAttribution,y=rows[1].managementMetrics.businessVehicleSaleAttribution;
 a.equal(x.status,'source_verified');a.equal(y.status,'source_verified');a.equal(x.rows[0].businessId,assigned.businessId);a.equal(y.rows[0].businessId,'unassigned_acquired');a.equal(y.rows[0].fixedNetDeltaWan,30);a.equal(x.remainingUnattributedFixedNetWan,0);a.equal(y.remainingUnattributedFixedNetWan,0);a.deepEqual(rows[0].byBusiness,h.rows[0].byBusiness);
 const s=r.transactions.settlementHistory[0];a.equal(B.vehicleSaleAttribution({row:rows[0],periodId:'Y1Q1',results:s.results,refs:s.contractJournalRefs,journals:[],assignments:h.assignments}).status,'review_required');

 const rogueRefs=s.contractJournalRefs.map(ref=>({...ref,journalIds:ref.journalIds.map(id=>'OTHER-'+id)}));
 const rogueJournals=r.transactions.ledger.journals.map(j=>({...j,id:'OTHER-'+j.id}));
 for(const row of rows.slice(0,2)){
  const wrong=B.vehicleSaleAttribution({row,periodId:'Y1Q1',results:s.results,refs:rogueRefs,journals:rogueJournals,assignments:h.assignments});
  a.equal(wrong.status,'review_required');a.deepEqual(wrong.issues,['SALE-BUS']);a.equal(wrong.rows.length,0);
 }
});
test('AUD-34 archived approved maintenance window is dated, non-posting and private',()=>{
 const config=structuredClone(require('../config/league.json'));config.years=5;config.gates.fastbus=1;config.dispatchPolicy=require('../config/dispatch-policy.example.json');config.initialVehicles={diesel:2,gasoline:0,electric:0};config.dispatchRosterArchive=true;
 let {state:s,credentials:c}=G.create({config});const k=c.teams[0].members[0].token,o=R.options(s,k),activities=[{id:'trip',kind:'trip',vehicleId:o.vehicles[0].id,driverId:o.drivers[0],day:1,startMinute:360,endMinute:420,businessId:'fastbus',routeId:'fastbus',direction:'forward'},{id:'repair',kind:'maintenance',vehicleId:o.vehicles[0].id,day:2,startMinute:480,endMinute:600}];
 s=G.transition(s,k,{action:'attachDispatchCap',confirm:true,businessId:'fastbus',expectedPeriod:o.period,revision:o.revision,roster:{expectedPeriod:o.period,revision:o.revision,contextFingerprint:o.contextFingerprint,activities}});
 for(const t of c.teams){const k=t.members[0].token;s=G.transition(s,k,{action:'propose',revision:s.teams[t.teamId].revision,reason:'维修窗口验收'});const hash=s.teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,5))s=G.transition(s,m.token,{action:'vote',hash,approve:true});s=G.transition(s,k,{action:'submit',hash});}s=G.transition(s,c.host,{action:'settle',rev:s.rev,expectedPeriod:1});
 const x=R.history(s,k,1);a.equal(x.maintenanceWindows.length,1);a.equal(x.maintenanceWindows[0].minutes,120);a.equal(x.maintenanceWindows[0].status,'approved_planned_window');a.equal(x.maintenanceWindows[0].day,2);a.equal(R.history(s,c.teams[1].members[0].token,1).maintenanceWindows,undefined);a.equal(s.league.history[0].rows[0].financialCloseAudit.status,'reconciled');
});
test('AUD-17 free and balanced host plans require full consent, exact partition and preserve identities',()=>{
 let {state:s,credentials:c}=G.create({size:6});const ms=c.teams.flatMap(t=>t.members),hash=L.hash(s.teams);for(const m of ms){s=T.transition(s,m.token,{action:'consent',enabled:true,shareWithHost:true});s=T.transition(s,m.token,{action:'assessment',phase:'pre',ratings:Object.fromEntries(G.dims.map(k=>[k,3]))});s=T.transition(s,m.token,{action:'groupPlanningConsent',enabled:true});}
 const save=(key,mode,groups)=>T.transition(s,key,{action:'saveGroupPlan',mode,groups,rev:s.rev,confirm:true});a.throws(()=>save(ms[0].token,'balanced'),{code:'FORBIDDEN'});a.throws(()=>save(c.host,'free',[]),/八组/);s=save(c.host,'balanced');a.equal(T.view(s,c.host).savedGroupPlan.mode,'balanced');const free=c.teams.map(t=>t.members.map(m=>m.id));s=save(c.host,'free',free);a.deepEqual(T.view(s,c.host).savedGroupPlan.groups,free);a.equal(L.hash(s.teams),hash);a.equal(T.view(s,ms[0].token).savedGroupPlan,undefined);s=T.transition(s,ms[0].token,{action:'groupPlanningConsent',enabled:false});a.equal(T.view(s,c.host).savedGroupPlan,null);a.equal(s.talent.groupPlan,undefined);
});
