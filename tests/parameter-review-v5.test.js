'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),V=require('../src/v5-integration'),L=require('../src/league'),P=require('../src/parameter-review-v5'),Cal=require('../src/calibration-440');
test('AUD-06 inventory: all frozen leaves, six core businesses, fastbus independent, missing evidence explicit',()=>{
 const {state:s,credentials:c}=G.create();const h=L.hash(s),p=V.view(s,c.host,{kind:'parameters'});
 const count=x=>x!==null&&typeof x==='object'&&Object.keys(x).length?Object.values(x).reduce((n,y)=>n+count(y),0):1;
 a.equal(p.rows.length,count(s.league.config)+count(s.league.snapshot));a.equal(new Set(p.rows.map(r=>r.path)).size,p.rows.length);a.equal(Object.keys(p.core).length,6);a.ok(p.core.fastbus.parameterRows>0);a.ok(p.unclassified>0);a.equal(p.unknownUsage,0);a.ok(p.rows.some(r=>r.sourceType==='teaching_assumption'));a.equal(L.hash(s),h);a.throws(()=>V.view(s,c.teams[0].members[0].token,{kind:'parameters'}));
});
test('AUD-06 host snapshot acknowledgement is immutable, version-bound and not real independent approval',()=>{
 let {state:s,credentials:c}=G.create();const p=P.preview(s),b={action:'confirmParameters',rev:s.rev,confirm:true,parameterHash:p.parameterHash,fingerprint:p.fingerprint};const learner=c.teams[0].members[0].token;
 a.throws(()=>V.transition(s,learner,b));a.throws(()=>V.transition(s,c.host,{...b,fingerprint:'bad'}));a.throws(()=>V.transition(s,c.host,{...b,confirm:false}));const old=L.hash(s.league);s=V.transition(s,c.host,b);a.equal(L.hash(s.league),old);a.equal(s.v5ParameterReview.independentApproval,false);a.equal(s.v5ParameterReview.productionReady,false);a.equal(s.audit.at(-1).action,'v5:confirmParameters');a.equal(P.preview(JSON.parse(JSON.stringify(s))).eligible,false);a.throws(()=>V.transition(s,c.host,{...b,rev:s.rev}));
});
test('AUD-06 declared calibration source retained but not verified, stale and proposal freeze',()=>{
 const built=Cal.build({schema:1,profileId:'teaching-review',changes:[{path:'snapshot.businesses.fastbus.price.basePrice',value:18,sourceType:'teaching_assumption',sourceRef:'teaching test',reason:'fixture'}]});
 let {state:s,credentials:c}=G.create({config:built.config,snapshot:built.snapshot});const p=P.preview(s),row=p.rows.find(r=>r.path==='/snapshot/businesses/fastbus/price/basePrice');a.equal(row.sourceRef,'teaching test');a.equal(row.verification,'not_independently_verified');
 s=G.transition(s,c.teams[0].members[0].token,{action:'propose',revision:s.teams.T1.revision,reason:'freeze'});a.throws(()=>V.transition(s,c.host,{action:'confirmParameters',rev:s.rev,confirm:true,parameterHash:p.parameterHash,fingerprint:p.fingerprint}));const broken=structuredClone(s);broken.league.config.initialCashWan+=1;a.throws(()=>P.preview(broken));
});

test('AUD-06 teaching bounds expose the actual validator rules without changing snapshot fingerprint',()=>{
 const {state:s}=G.create(),p=P.preview(s),inv=P.inventory(s);
 a.equal(p.fingerprint,L.hash(inv));a.equal(p.rows.length,inv.rows.length);
 const at=path=>p.rows.find(r=>r.path===path);
 a.equal(at('/snapshot/marketPools/short_trip_shared/externalChoiceShare').bounds.max,.95);
 const fb=at('/snapshot/businesses/fastbus/price/basePrice');
 a.equal(fb.bounds.minExclusive,true);a.equal(fb.rangeStatus,'within_single_value_bounds');
 a.equal(at('/snapshot/businesses/fastbus/cost/fuelPerVehicleKm').rangeStatus,'not_editable_in_current_quarter');
 a.equal(p.rangeCoverage.scope,'single_value_only');a.match(p.rangeCoverage.crossFieldNotice,/8—28/);
 a.equal(p.rangeCoverage.catalogued+p.rangeCoverage.notCatalogued+p.rangeCoverage.notEditable,p.rows.length);
});
test('AUD-06 range declarations match calibration boundary rejection and keep fastbus policy independent',()=>{
 const path='snapshot.marketPools.short_trip_shared.externalChoiceShare';
 const build=(path,value)=>Cal.build({schema:1,profileId:'bounds-test',changes:[{path,value,sourceType:'teaching_assumption',sourceRef:'test',reason:'fixture'}]});
 a.equal(Cal.valueBounds(path).max,.95);a.throws(()=>build(path,.96));
 a.equal(Cal.valueBounds('snapshot.businesses.fastbus.fleet.operatingDays').integer,true);
 a.throws(()=>build('snapshot.businesses.fastbus.fleet.operatingDays',366.5));
 a.throws(()=>build('snapshot.businesses.fastbus.price.minPrice',7));
 a.throws(()=>build('snapshot.businesses.fastbus.price.basePrice',0));
 const built=build('snapshot.businesses.fastbus.price.basePrice',19);
 a.equal(built.snapshot.businesses.fastbus.revenuePolicy,'ticket_gross');
 a.equal(built.snapshot.businesses.fastbus.marketPoolId,'short_trip_shared');
 a.equal(built.report.productionReady,false);
});

test('AUD-06 runtime evidence classification is exact, bounded and keeps original fingerprint',()=>{
 const {state:s}=G.create(),h=L.hash(s),p=P.preview(s),c=p.runtimeCoverage;
 a.equal(p.fingerprint,L.hash(P.inventory(s)));a.equal(L.hash(s),h);a.equal(c.counts.controlled_fixture_pass,34);
 a.equal(Object.values(c.counts).reduce((a,b)=>a+b,0),p.rows.length);a.ok(c.counts.candidate_unverified>0);
 a.deepEqual(p.rows.filter(r=>r.runtimeEvidence).map(r=>r.path).sort(),['/league/headquartersAnnualWan','/league/marketingAnnualWan','/league/models/diesel/pricePerLitre','/league/models/gasoline/pricePerLitre','/league/models/electric/pricePerKwh','/snapshot/businesses/fastbus/price/basePrice','/snapshot/marketPools/short_trip_shared/annualDemand',"/league/receivableRatio","/league/payableRatio","/league/annualInterestRate","/league/taxRate","/snapshot/marketPools/airport_custom_shared/annualDemand","/snapshot/marketPools/enterprise_commute/annualDemand","/snapshot/marketPools/charter_service/annualDemand","/snapshot/marketPools/study_product/annualDemand","/snapshot/marketPools/provincial_network/annualDemand","/snapshot/marketPools/tourism_route/annualDemand","/snapshot/marketPools/digital_platform/annualDemand",...["laborPerVehicleYear","tollPerVehicleKm","stationFeePerVehicleYear","fixedAnnualCost","variableCostPerUnit"].map(name=>"/snapshot/businesses/fastbus/cost/"+name),...["fleet/averageDistanceKm","fleet/operatingDays","fleet/tripsPerVehiclePerDay","capacity/annualMaxUnits"].map(name=>"/snapshot/businesses/fastbus/"+name),...["diesel","gasoline","electric"].map(type=>"/league/models/"+type+"/seats"),"/snapshot/businesses/study_tourism/investment/annualCapabilityInvestment","/league/models/diesel/litresPer100Km","/league/models/gasoline/litresPer100Km","/league/models/electric/energyKwhPerKm"].sort());
 a.ok(p.rows.filter(r=>r.runtimeEvidence).every(r=>r.runtimeEvidence.currentFrozenValueVerified===false&&r.verification==='not_independently_verified'));
 a.equal(c.businesses.length,6);const fb=c.businesses.find(b=>b.businessId==='fastbus');a.equal(fb.directFixtureCount,10);a.equal(fb.sharedPoolFixtureCount,1);a.ok(c.businesses.every(b=>b.sharedPoolEvidenceNotAdditive));
 a.equal(c.independentApproval,false);a.equal(c.productionReady,false);a.equal(c.currentFrozenValueVerified,false);
});
test('AUD-06 changed teaching values never inherit independent approval from fixture coverage',()=>{
 const b=Cal.build({schema:1,profileId:'runtime-classification',changes:[{path:'snapshot.businesses.fastbus.price.basePrice',value:20,sourceType:'teaching_assumption',sourceRef:'different frozen fixture',reason:'test'}]});
 const {state:s}=G.create({config:b.config,snapshot:b.snapshot}),p=P.preview(s),r=p.rows.find(r=>r.path==='/snapshot/businesses/fastbus/price/basePrice');
 a.equal(r.value,20);a.equal(r.runtimeEvidenceStatus,'controlled_fixture_pass');a.equal(r.runtimeEvidence.currentFrozenValueVerified,false);a.equal(r.verification,'not_independently_verified');
 const host=P.confirm(s,{action:'confirmParameters',confirm:true,fingerprint:p.fingerprint,parameterHash:p.parameterHash},{host:true,id:'HOST'});a.equal(host.independentApproval,false);a.equal(host.productionReady,false);
});

test('AUD-06 additional evidence uses exact successful source, independent pools and no false industry approval',()=>{
 const {state:s}=G.create(),p=P.preview(s),rows=p.rows.filter(r=>r.runtimeEvidence?.workflowRunId===46259690142);
 a.equal(rows.length,8);
 a.ok(rows.every(r=>r.runtimeEvidence.verifiedCommit==='ae03d46cd2c8f7b6bf4b9823f907d2b3b7117e7e'&&r.runtimeEvidence.workflowJobId===141336284046&&r.runtimeEvidence.currentFrozenValueVerified===false));
 const financial=rows.filter(r=>r.path.startsWith('/league/')),market=rows.filter(r=>r.path.startsWith('/snapshot/marketPools/'));
 a.equal(financial.length,4);a.equal(market.length,4);
 a.ok(financial.every(r=>r.runtimeEvidence.source==='tests/p0-market-coverage-sensitivity.test.js'));
 a.ok(market.every(r=>r.runtimeEvidence.source==='tests/aud06-core-pool-regression.test.js'&&r.runtimeEvidence.testId===96));
 const core=p.runtimeCoverage.businesses;
 a.equal(core.length,6);a.equal(new Set(core.map(b=>b.marketPoolId)).size,5);
 a.ok(core.every(b=>b.sharedPoolFixtureCount===1&&b.sharedPoolEvidenceNotAdditive));
 a.equal(p.runtimeCoverage.independentApproval,false);a.equal(p.runtimeCoverage.productionReady,false);
});

test('AUD-06 local evidence for the remaining market pools stays tied to its fixture and source head',()=>{
 const {state:s}=G.create(),p=P.preview(s);
 const pools=p.rows.filter(r=>r.path.startsWith('/snapshot/marketPools/')&&r.path.endsWith('/annualDemand')&&r.runtimeEvidence);
 a.equal(pools.length,8);
 const local=pools.filter(r=>r.runtimeEvidence.verificationEnvironment==='local_node_v26.4.0');
 a.equal(local.length,3);
 for(const r of local){
  const e=r.runtimeEvidence;
  a.equal(e.source,'tests/aud06-all-pool-demand.test.js');
  a.equal(e.verifiedCommit,'a3cc9cb72166dc0905f36a14f722d27f902d6447');
  a.equal(e.currentFrozenValueVerified,false);
  a.equal(e.workflowRunId,undefined);
 }
 a.equal(p.runtimeCoverage.independentApproval,false);
 a.equal(p.runtimeCoverage.productionReady,false);
});

test('AUD-06 fastbus fixture evidence pins the exact test source and carries no industry approval',()=>{
 const {readFileSync}=require('node:fs'),{createHash}=require('node:crypto');
 const hash=createHash('sha256').update(readFileSync(require.resolve('./aud06-runtime-sensitivity.test.js'))).digest('hex');
 const p=P.preview(G.create().state);
 const fastbus=p.rows.filter(r=>r.path.startsWith('/snapshot/businesses/fastbus/')&&r.runtimeEvidence?.sourceSha256);
 a.equal(fastbus.length,9);
 for(const r of fastbus){
  a.equal(r.runtimeEvidence.sourceSha256,hash);
  a.equal(r.runtimeEvidence.currentFrozenValueVerified,false);
  a.equal(r.currentValueIndependentlyVerified,false);
 }
});

test('AUD-06 metadata and season rules remain distinct from unknown inputs and runtime fixtures',()=>{
 const {state:s}=G.create(),before=L.hash(s),inv=P.inventory(s),p=P.preview(s);
 const at=path=>p.rows.find(r=>r.path===path);
 for(const path of ['/league/models/electric/name','/snapshot/name','/snapshot/businesses/fastbus/parameterStatus']){
  const r=at(path);
  a.equal(r.runtimeEvidenceStatus,'metadata');a.equal(r.provenanceStatus,'metadata');
 }
 for(const path of ['/league/years','/league/teams','/league/gates/fastbus']){
  const r=at(path);
  a.equal(r.modelUsage,'season_rule');a.equal(r.ruleSource,'src/league.js');
  a.equal(r.runtimeEvidenceStatus,'not_current_quarter');a.equal(r.runtimeEvidence,null);
  a.equal(r.currentValueIndependentlyVerified,false);
 }
 a.equal(at('/snapshot/businesses/study_tourism/investment/annualCapabilityInvestment').runtimeEvidenceStatus,'controlled_fixture_pass');
 a.equal(p.unknownUsage,inv.unknownUsage-247);
 a.equal(p.runtimeCoverage.counts.metadata,1281);
 a.equal(p.fingerprint,L.hash(inv));
 a.equal(L.hash(s),before);
});

test('AUD-06 official calendar ignores historical snapshot declarations and the catalog enforces fastbus ticketing',()=>{
 const Q=require('../src/quarterly-transactions');
 const defaults=structuredClone(require('../config/league.json'));
 const snapshot=structuredClone(require('../config/full-business-teaching-scenario.json'));
 defaults.years=5;defaults.gates.fastbus=1;
 a.equal(snapshot.game.years,8);a.equal(snapshot.game.decisionPeriodsPerYear,2);
 const {state:s}=G.create({config:defaults,snapshot}),p=P.preview(s);
 const byPath=new Map(p.rows.map(r=>[r.path,r]));
 for(const path of ['/snapshot/game/years','/snapshot/game/decisionPeriodsPerYear']){
  const r=byPath.get(path);
  a.equal(r.modelUsage,'snapshot_compatibility');a.equal(r.runtimeEvidence,null);
 }
 const r=byPath.get('/snapshot/businesses/fastbus/revenuePolicy');
 a.equal(r.modelUsage,'business_catalog_rule');a.equal(r.value,'ticket_gross');
 a.equal(r.runtimeEvidence,null);a.equal(r.currentValueIndependentlyVerified,false);
 const out=Q.settle(s.transactions,s.league,L.plans(s.league,1,'equal'),{});
 const h=out.league.history[0],fastbus=h.results.filter(x=>x.businessId==='fastbus'&&x.servedUnits>0);
 a.equal(out.league.config.years,5);a.equal(h.periodId,'Y1Q1');a.ok(fastbus.length);
 a.ok(fastbus.every(x=>x.revenuePolicy==='ticket_gross'&&x.gmv===x.recognizedRevenue&&x.supplierSettlement===0));
 a.ok(h.rows.every(x=>x.financialCloseAudit.status==='reconciled'));
 for(const [key,value] of [['revenuePolicy','net_commission'],['marketPoolId','provincial_network'],['enabled',false]]){
  const changed=structuredClone(snapshot);changed.businesses.fastbus[key]=value;
  a.throws(()=>L.initial(defaults,changed),/业务配置无效/);
 }
 a.equal(p.fingerprint,L.hash(P.inventory(s)));
});

test('AUD-06 legacy contract and unlock declarations do not replace the formal quarterly rules',()=>{
 const Q=require('../src/quarterly-transactions');
 const config=structuredClone(require('../config/league.json'));
 const snapshot=structuredClone(require('../config/full-business-teaching-scenario.json'));
 for(const id of Object.keys(config.gates))config.gates[id]=1;
 const modified=structuredClone(snapshot);
 for(const b of Object.values(modified.businesses)){
  b.contract={minTermYears:20,maxTermYears:30,penaltyRate:2};
  b.unlock={stage:4,minOrganization:100,minDigital:100};
 }
 const run=source=>{
  const l=L.initial(config,source),tx=Q.create(l),plans=L.plans(l,1,'equal');
  const id='AUD06-LEGACY-CONTRACT',customer='AUD06-TEACH-CUSTOMER';
  Q.addContract(tx,{id,type:'customer_service',proposerId:'T1',counterpartyId:customer,startPeriod:'Y1Q1',endPeriod:'Y1Q4',
   terms:{providerTeamId:'T1',customerId:customer,customerName:'教学客户',businessId:'enterprise_commute',marketPoolId:'enterprise_commute',committedUnits:100,unitPrice:1000,penaltyRate:.1}});
  for(const [action,actor] of [['offer','T1'],['accept',customer],['approve','host'],['activate','host']])Q.updateContract(tx,id,action,actor);
  Q.stageContractSettlement(tx,id,{deliveredUnits:90},'Y1Q1');
  return Q.settle(tx,l,plans,{});
 };
 const first=run(snapshot),second=run(modified);
 const a1=first.league.history[0],a2=second.league.history[0];
 a.deepEqual(a2.pools,a1.pools);
 a.deepEqual(a2.results,a1.results);
 a.deepEqual(a2.rows.map(r=>r.statements),a1.rows.map(r=>r.statements));
 const service=second.transactions.settlementHistory[0].results[0].settlement;
 a.equal(service.revenue,90000);a.equal(service.penalty,1000);
 a.deepEqual(second.transactions.settlementHistory[0].results,first.transactions.settlementHistory[0].results);
 a.ok(a2.results.some(r=>r.businessId==='fastbus'&&r.revenuePolicy==='ticket_gross'&&r.recognizedRevenue>0));
 const {state:s}=G.create({config,snapshot:modified}),p=P.preview(s);
 const declarations=p.rows.filter(r=>r.modelUsage==='legacy_business_declaration');
 a.equal(declarations.length,66);
 a.ok(declarations.every(r=>r.runtimeEvidence===null&&r.currentValueIndependentlyVerified===false));
 a.equal(p.fingerprint,L.hash(P.inventory(s)));
});

test('AUD-06 quarter uses assigned vehicle models rather than legacy business fleet declarations',()=>{
 const Q=require('../src/quarterly-transactions');
 const config=structuredClone(require('../config/league.json'));
 const original=structuredClone(require('../config/full-business-teaching-scenario.json'));
 for(const id of Object.keys(config.gates))config.gates[id]=1;
 config.initialVehicles.electric=12;
 const changed=structuredClone(original);
 for(const b of Object.values(changed.businesses)){
  b.fleet.mode='leased';b.fleet.seats=77;
  if(b.fleet.initialVehicles!=null){
   Object.assign(b.fleet,{powertrain:'electric',energyKwhPerKm:4,energySupply:{chargerCount:1,powerKw:50,hoursPerDay:1}});
   b.cost.electricityPricePerKwh=3;
  }
 }
 const run=source=>{
  const l=L.initial(config,source);
  return Q.settle(Q.create(l),l,L.plans(l,1,'equal'),{}).league.history[0];
 };
 const baseline=run(original),variant=run(changed);
 a.deepEqual(variant.results,baseline.results);
 a.deepEqual(variant.rows.map(r=>r.statements),baseline.rows.map(r=>r.statements));
 const accepted=variant.results.filter(r=>r.businessId==='fastbus'&&r.recognizedRevenue>0);
 a.ok(accepted.length>0 && accepted.every(r=>r.revenuePolicy==='ticket_gross'&&r.supplierSettlement===0));
 const p=P.preview(G.create({config,snapshot:original}).state);
 const rows=p.rows.filter(r=>['fleet_overridden','non_fleet_placeholder'].includes(r.modelUsage));
 a.equal(rows.filter(r=>r.modelUsage==='fleet_overridden').length,21);
 a.equal(rows.filter(r=>r.modelUsage==='non_fleet_placeholder').length,48);
 a.ok(rows.every(r=>r.runtimeEvidence===null&&r.currentValueIndependentlyVerified===false));
 const models=p.rows.filter(r=>r.path.startsWith('/league/models/')&&r.path.endsWith('/seats'));
 a.equal(models.length,3);a.ok(models.every(r=>r.runtimeEvidenceStatus==='controlled_fixture_pass'));
});

test('AUD-06 explicitly classifies absent options without treating unknown fields or nulls as verified',()=>{
 const cfg=structuredClone(require('../config/league.json'));
 const snap=structuredClone(require('../config/full-business-teaching-scenario.json'));
 snap.businesses.fastbus.unspecifiedPlaceholder=null;
 snap.businesses.fastbus.fleet.seatsNote=null;
 snap.businesses.fastbus.cost.deliveryCostPerUnit={legacyNote:null};
 const {state:s}=G.create({config:cfg,snapshot:snap}),p=P.preview(s);
 a.equal(p.unknownUsage,3);
 const at=path=>p.rows.find(r=>r.path===path);
 a.equal(at('/snapshot/businesses/fastbus/unspecifiedPlaceholder').runtimeEvidenceStatus,'unclassified');
 a.equal(at('/snapshot/businesses/fastbus/fleet/seatsNote').runtimeEvidenceStatus,'unclassified');
 a.equal(at('/snapshot/businesses/fastbus/cost/deliveryCostPerUnit/legacyNote').runtimeEvidenceStatus,'unclassified');
 const commission=at('/snapshot/businesses/fastbus/pricing/commissionRate');
 a.equal(commission.value,null);a.equal(commission.modelUsage,'unset_snapshot_option');a.equal(commission.runtimeEvidence,null);
 const source=at('/snapshot/businesses/study_tourism/investment/annualCapabilityInvestment');
 a.equal(source.unit,'元/年');a.equal(source.rangeStatus,'not_catalogued');a.equal(source.currentValueIndependentlyVerified,false);
});

test('AUD-06 PR97 exact three additional pools complete eight unique demand fixtures without approval',()=>{
 const {state:s}=G.create(),before=L.hash(s),p=P.preview(s);
 const rows=p.rows.filter(r=>r.runtimeEvidence?.additionalVerifiedEvidence?.workflowRunId===46344121987);
 a.deepEqual(rows.map(r=>r.path).sort(),["/snapshot/marketPools/provincial_network/annualDemand","/snapshot/marketPools/tourism_route/annualDemand","/snapshot/marketPools/digital_platform/annualDemand"].sort());
 a.ok(rows.every(r=>r.runtimeEvidence.additionalVerifiedEvidence.verifiedCommit==='951b609c82be93178cdeb65b8da00251fcd9e744'&&r.runtimeEvidence.additionalVerifiedEvidence.workflowJobId===141602339693&&r.runtimeEvidence.additionalVerifiedEvidence.testId===96&&r.runtimeEvidence.additionalVerifiedEvidence.source==='tests/aud06-all-pool-demand.test.js'&&r.runtimeEvidence.additionalVerifiedEvidence.currentFrozenValueVerified===false));
 a.equal(p.rows.filter(r=>r.runtimeEvidence&&/^\/snapshot\/marketPools\/[^/]+\/annualDemand$/.test(r.path)).length,8);
 a.equal(p.runtimeCoverage.counts.controlled_fixture_pass,34);
 a.equal(p.runtimeCoverage.independentApproval,false);a.equal(p.runtimeCoverage.productionReady,false);
 a.equal(p.fingerprint,L.hash(P.inventory(s)));a.equal(L.hash(s),before);
});

test('AUD06 execution applicability explains constraints without changing original inventory fingerprint',()=>{const {state:s}=G.create(),p=P.preview(s),at=path=>p.rows.find(r=>r.path===path);a.equal(at('/snapshot/businesses/tourism_charter/cost/supplierPayoutRate').executionApplicability,'inactive');a.equal(at('/snapshot/businesses/custom_mobility_brokerage/cost/supplierPayoutRate').executionApplicability,'constraint');a.equal(at('/snapshot/businesses/fastbus/fleet/initialVehicles').executionApplicability,'conditional');a.equal(at('/snapshot/businesses/fastbus/price/basePrice').executionApplicability,'candidate');a.equal(p.fingerprint,L.hash(P.inventory(s)));a.equal(p.runtimeCoverage.counts.controlled_fixture_pass,34);});

test('AUD06 import, range and provenance agree on unused self-operated charter payout without changing historical inventory',()=>{
 const path='snapshot.businesses.tourism_charter.cost.supplierPayoutRate',ptr='/snapshot/businesses/tourism_charter/cost/supplierPayoutRate',field=Cal.fields().find(f=>f.path===path);
 a.equal(field.editable,false);const {state:s}=G.create(),p=P.preview(s),row=p.rows.find(r=>r.path===ptr);a.equal(row.rangeStatus,'not_editable_in_current_quarter');a.equal(row.runtimeEvidenceStatus,'not_current_quarter');a.equal(p.fingerprint,L.hash(P.inventory(s)));a.equal(p.runtimeCoverage.counts.controlled_fixture_pass,34);
 const n=structuredClone(s),changes=[{path,value:n.league.snapshot.businesses.tourism_charter.cost.supplierPayoutRate,sourceType:'teaching_assumption',sourceRef:'fixture',reason:'unsupported current mode'}];n.league.config.calibration={profileId:'legacy-unsupported',changes,changesHash:L.hash(changes)};n.league.parameterHash=L.hash({config:n.league.config,snapshot:n.league.snapshot});a.equal(P.preview(n).rows.find(r=>r.path===ptr).provenanceStatus,'declaration_invalid');
});


test('AUD06 verified overhead fixtures retain exact workflow provenance without claiming frozen values verified',()=>{
 const {state:s}=G.create(),p=P.preview(s),rows=p.rows.filter(r=>r.runtimeEvidence?.workflowRunId===46580689472);
 a.deepEqual(rows.map(r=>r.path).sort(),['/league/headquartersAnnualWan','/league/marketingAnnualWan']);
 a.deepEqual(rows.map(r=>r.runtimeEvidence.testId).sort((a,b)=>a-b),[104,105]);
 for(const r of rows){const e=r.runtimeEvidence;a.equal(e.verifiedCommit,'97cbe372d598d46cada4cd047b79b8effa091142');a.equal(e.workflowJobId,142414173326);a.equal(e.currentFrozenValueVerified,false);a.equal(r.verification,'not_independently_verified');}
 a.equal(p.fingerprint,L.hash(P.inventory(s)));a.equal(p.runtimeCoverage.productionReady,false);
});


test('AUD06 three verified energy intensity fixtures retain exact source evidence without actual-data approval',()=>{
 const {state:s}=G.create(),before=L.hash(s),p=P.preview(s),rows=p.rows.filter(r=>r.runtimeEvidence?.workflowRunId===46613789259);
 a.deepEqual(rows.map(r=>r.path).sort(),['/league/models/diesel/litresPer100Km','/league/models/gasoline/litresPer100Km','/league/models/electric/energyKwhPerKm'].sort());
 a.deepEqual(rows.map(r=>r.runtimeEvidence.testId).sort((a,b)=>a-b),[116,117,118]);
 const sha=require('node:crypto').createHash('sha256').update(require('node:fs').readFileSync(require.resolve('./aud06-energy-intensity-v5.test.js'))).digest('hex');
 for(const r of rows){const e=r.runtimeEvidence;a.equal(e.sourceSha256,sha);a.equal(e.verifiedCommit,'6e9afbbd7699d58dadb2abd3585ac06e8b29864f');a.equal(e.workflowJobId,142525469579);a.equal(e.currentFrozenValueVerified,false);a.equal(r.currentValueIndependentlyVerified,false);}
 a.equal(p.runtimeCoverage.counts.controlled_fixture_pass,34);a.equal(p.runtimeCoverage.independentApproval,false);a.equal(p.runtimeCoverage.productionReady,false);a.equal(p.fingerprint,L.hash(P.inventory(s)));a.equal(L.hash(s),before);
});

test('AUD06 optional quarterly battery rental review links the verified mode fixture, never approves actual rates',()=>{
 const config=structuredClone(require('../config/league.json'));config.initialVehicles.electric=6;config.dispatchPolicy={...require('../config/dispatch-policy.example.json'),driversPerTeam:66,chargeConnectors:12};config.lifecyclePolicy={...require('../config/lifecycle-policy.example.json'),batteryExchangeServiceWan:0};config.batteryAssetPolicy={...require('../config/battery-asset-policy.example.json'),replacementRentalQuarterWan:2};
 const {state:s}=G.create({config}),before=L.hash(s),p=P.preview(s),path='/league/batteryAssetPolicy/replacementRentalQuarterWan',r=p.rows.find(x=>x.path===path);
 a.equal(r.unit,'万元/车/季度');a.equal(r.rangeStatus,'within_single_value_bounds');a.equal(r.bounds.minExclusive,true);a.equal(r.bounds.max,100);a.match(r.rangeLabel,/非行业报价/);a.equal(r.runtimeEvidenceStatus,'controlled_fixture_pass');a.equal(r.runtimeEvidence.testId,332);a.equal(r.runtimeEvidence.workflowJobId,142585624055);a.equal(r.runtimeEvidence.verifiedCommit,'b9eaf9eadb726f0b20fae532892aa459c1b06dc4');a.equal(r.runtimeEvidence.sourceSha256,require('node:crypto').createHash('sha256').update(require('node:fs').readFileSync(require.resolve('./battery-asset-v5.test.js'))).digest('hex'));
 a.equal(r.runtimeEvidence.currentFrozenValueVerified,false);a.equal(r.currentValueIndependentlyVerified,false);a.equal(p.runtimeCoverage.counts.controlled_fixture_pass,35);a.equal(p.runtimeCoverage.productionReady,false);a.equal(p.fingerprint,L.hash(P.inventory(s)));a.equal(L.hash(s),before);
 const ordinary=P.preview(G.create().state);a.equal(ordinary.rows.some(x=>x.path===path),false);a.equal(ordinary.runtimeCoverage.counts.controlled_fixture_pass,34);
});
