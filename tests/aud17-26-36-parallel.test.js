'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),G=require('../src/governance'),T=require('../src/talent-v5'),M=require('../src/season-migration-v5'),S=require('../src/business-roic-v5'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
test('AUD-17 unanimous separate group planning consent yields deterministic balanced preview only',()=>{
 let {state:s,credentials:c}=G.create({size:6});const members=c.teams.flatMap(t=>t.members),league=L.hash(s.league),roles=()=>JSON.stringify(Object.values(s.teams).map(t=>t.members.map(m=>[m.id,m.role,m.tokenHash]))),before=roles();
 const ratings=i=>Object.fromEntries(G.dims.map((k,j)=>[k,(i+j)%5+1]));
 for(const [i,m] of members.entries()){s=T.transition(s,m.token,{action:'consent',enabled:true,shareWithHost:true});s=T.transition(s,m.token,{action:'assessment',phase:'pre',ratings:ratings(i)});if(i!==members.length-1)s=T.transition(s,m.token,{action:'groupPlanningConsent',enabled:true});}
 a.equal(T.view(s,c.host).groupPlanning.status,'awaiting_complete_opt_in');a.equal(T.view(s,c.host).groupPlanning.groups,undefined);a.equal(T.view(s,members[0].token).groupPlanning,undefined);
 s=T.transition(s,members.at(-1).token,{action:'groupPlanningConsent',enabled:true});const p=T.view(s,c.host).groupPlanning;a.equal(p.status,'preview_only');a.equal(p.groups.length,8);a.ok(p.groups.every(g=>g.members.length===6));a.equal(new Set(p.groups.flatMap(g=>g.members)).size,48);a.deepEqual(T.view(s,c.host).groupPlanning,p);a.equal(L.hash(s.league),league);a.equal(roles(),before);
 s=T.transition(s,members[0].token,{action:'consent',enabled:true,shareWithHost:false});a.equal(T.view(s,c.host).groupPlanning.status,'awaiting_complete_opt_in');a.equal(T.view(s,c.host).groupPlanning.groups,undefined);
});
test('AUD-26 verify original-only and actual 32-quarter archive; refuse original corruption and fake runnable state',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-archive-check-')),source=path.join(root,'src'),target=path.join(root,'dst');fs.mkdirSync(source,{mode:0o700});fs.mkdirSync(target,{mode:0o700});
 try{const file=path.join(source,'historical.json');fs.copyFileSync(path.join(__dirname,'../evidence/rc2-history/replayed-natural-season-430.json'),file);let p=M.preview(file),d=path.join(target,'history');M.transfer(file,d,{confirm:true,expectedSourceSha256:p.sourceSha256});a.equal(M.verifyArchive(d).records,32);a.equal(M.verifyArchive(d).fastbusRevenueWan,null);fs.writeFileSync(path.join(d,'season.json'),'{}');a.throws(()=>M.verifyArchive(d),/只读档案/);fs.unlinkSync(path.join(d,'season.json'));fs.appendFileSync(path.join(d,'original.json'),' ');a.throws(()=>M.verifyArchive(d),/指纹/);
 fs.writeFileSync(file,JSON.stringify({annual:[{year:1,revenue:1000}]}));p=M.preview(file);d=path.join(target,'unknown');M.transfer(file,d,{confirm:true,expectedSourceSha256:p.sourceSha256});a.equal(M.verifyArchive(d).status,'original_only_verified');a.equal(M.verifyArchive(d).continuable,false);
 const {state}=G.create();require('../src/durable-store').write(file,state,{backup:false});p=M.preview(file);d=path.join(target,'current');M.transfer(file,d,{confirm:true,expectedSourceSha256:p.sourceSha256,expectedStateHash:p.stateHash});a.equal(M.verifyArchive(d).status,'snapshot_matches');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('AUD-36 joint operation verifies paired source journals and does not duplicate fastbus ticket revenue',()=>{
 const config=structuredClone(require('../config/league.json'));config.gates.fastbus=1;const l=L.initial(config),tx=Q.create(l),p=L.plans(l,1,'equal'),baseline=L.runQuarter(l,p,{}),b=baseline.history[0].rows[0].byBusiness.find(x=>x.id==='fastbus');
 const c=Q.addContract(tx,{id:'JOINT-FB',type:'joint_operation',proposerId:'T1',counterpartyId:'T2',startPeriod:'Y1Q1',endPeriod:'Y1Q4',terms:{businessId:'fastbus',marketPoolId:'short_trip_shared',partners:[{teamId:'T1',revenueShare:.6,costShare:.6},{teamId:'T2',revenueShare:.4,costShare:.4}]}});c.status='active';
 Q.stageContractSettlement(tx,c.id,{grossRevenue:b.revenueWan,directCost:b.costWan,sourceSettlementId:'Y1Q1:T1:fastbus',revenueAlreadyRecognized:true,recognizedByTeamId:'T1',costRecognizedByTeamId:'T1'},'Y1Q1');
 const r=Q.settle(tx,l,p,{}),rows=r.league.history[0].rows,one=rows[0].managementMetrics.businessJointAttribution,two=rows[1].managementMetrics.businessJointAttribution;
 a.equal(one.status,'source_verified');a.equal(two.status,'source_verified');a.equal(one.rows.length,1);a.equal(two.rows.length,1);
 for(const k of ['revenueDeltaWan','directCostDeltaWan','ebitDeltaWan'])a.equal(Math.round((one.rows[0][k]+two.rows[0][k])*100),0);
 a.equal(one.remainingUnattributed.revenueWan,0);a.equal(two.remainingUnattributed.ebitWan,0);a.equal(one.rows[0].revenueClass,'existing_market_reallocation_not_new_revenue');a.deepEqual(rows[0].byBusiness,baseline.history[0].rows[0].byBusiness);
 const h=r.transactions.settlementHistory[0],bad=S.jointAttribution({row:rows[0],periodId:'Y1Q1',contracts:r.transactions.contracts,results:h.results,refs:h.contractJournalRefs,journals:[],settledRows:rows});a.equal(bad.status,'review_required');a.equal(bad.rows.length,0);

 const rogueRefs=h.contractJournalRefs.map(ref=>({...ref,journalIds:ref.journalIds.map(id=>'OTHER-'+id)}));
 const rogueJournals=r.transactions.ledger.journals.map(j=>({...j,id:'OTHER-'+j.id}));
 for(const row of rows.slice(0,2)){
  const wrong=S.jointAttribution({row,periodId:'Y1Q1',contracts:r.transactions.contracts,results:h.results,refs:rogueRefs,journals:rogueJournals,settledRows:rows});
  a.equal(wrong.status,'review_required');a.deepEqual(wrong.issues,['JOINT-FB']);a.equal(wrong.rows.length,0);
 }
});
