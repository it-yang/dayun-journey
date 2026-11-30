'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),V=require('../src/v5-integration'),L=require('../src/league'),P=require('../src/parameter-review-v5'),Cal=require('../src/calibration-440');
test('AUD-06 inventory: all frozen leaves, six core businesses, fastbus independent, missing evidence explicit',()=>{
 const {state:s,credentials:c}=G.create();const h=L.hash(s),p=V.view(s,c.host,{kind:'parameters'});
 const count=x=>x!==null&&typeof x==='object'&&Object.keys(x).length?Object.values(x).reduce((n,y)=>n+count(y),0):1;
 a.equal(p.rows.length,count(s.league.config)+count(s.league.snapshot));a.equal(new Set(p.rows.map(r=>r.path)).size,p.rows.length);a.equal(Object.keys(p.core).length,6);a.ok(p.core.fastbus.parameterRows>0);a.ok(p.unclassified>0);a.ok(p.unknownUsage>0);a.ok(p.rows.some(r=>r.sourceType==='teaching_assumption'));a.equal(L.hash(s),h);a.throws(()=>V.view(s,c.teams[0].members[0].token,{kind:'parameters'}));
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
 a.equal(p.fingerprint,L.hash(P.inventory(s)));a.equal(L.hash(s),h);a.equal(c.counts.controlled_fixture_pass,16);
 a.equal(Object.values(c.counts).reduce((a,b)=>a+b,0),p.rows.length);a.ok(c.counts.candidate_unverified>0);
 a.deepEqual(p.rows.filter(r=>r.runtimeEvidence).map(r=>r.path).sort(),['/league/models/diesel/pricePerLitre','/league/models/gasoline/pricePerLitre','/league/models/electric/pricePerKwh','/snapshot/businesses/fastbus/price/basePrice','/snapshot/marketPools/short_trip_shared/annualDemand',"/league/receivableRatio","/league/payableRatio","/league/annualInterestRate","/league/taxRate","/snapshot/marketPools/airport_custom_shared/annualDemand","/snapshot/marketPools/enterprise_commute/annualDemand","/snapshot/marketPools/charter_service/annualDemand","/snapshot/marketPools/study_product/annualDemand","/snapshot/marketPools/provincial_network/annualDemand","/snapshot/marketPools/tourism_route/annualDemand","/snapshot/marketPools/digital_platform/annualDemand"].sort());
 a.ok(p.rows.filter(r=>r.runtimeEvidence).every(r=>r.runtimeEvidence.currentFrozenValueVerified===false&&r.verification==='not_independently_verified'));
 a.equal(c.businesses.length,6);const fb=c.businesses.find(b=>b.businessId==='fastbus');a.equal(fb.directFixtureCount,1);a.equal(fb.sharedPoolFixtureCount,1);a.ok(c.businesses.every(b=>b.sharedPoolEvidenceNotAdditive));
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

test('AUD-06 PR97 exact three additional pools complete eight unique demand fixtures without approval',()=>{
 const {state:s}=G.create(),before=L.hash(s),p=P.preview(s);
 const rows=p.rows.filter(r=>r.runtimeEvidence?.workflowRunId===46344121987);
 a.deepEqual(rows.map(r=>r.path).sort(),["/snapshot/marketPools/provincial_network/annualDemand","/snapshot/marketPools/tourism_route/annualDemand","/snapshot/marketPools/digital_platform/annualDemand"].sort());
 a.ok(rows.every(r=>r.runtimeEvidence.verifiedCommit==='951b609c82be93178cdeb65b8da00251fcd9e744'&&r.runtimeEvidence.workflowJobId===141602339693&&r.runtimeEvidence.testId===96&&r.runtimeEvidence.source==='tests/aud06-all-pool-demand.test.js'&&r.runtimeEvidence.currentFrozenValueVerified===false));
 a.equal(p.rows.filter(r=>r.runtimeEvidence&&/^\/snapshot\/marketPools\/[^/]+\/annualDemand$/.test(r.path)).length,8);
 a.equal(p.runtimeCoverage.counts.controlled_fixture_pass,16);
 a.equal(p.runtimeCoverage.independentApproval,false);a.equal(p.runtimeCoverage.productionReady,false);
 a.equal(p.fingerprint,L.hash(P.inventory(s)));a.equal(L.hash(s),before);
});

test('AUD06 execution applicability explains constraints without changing original inventory fingerprint',()=>{const {state:s}=G.create(),p=P.preview(s),at=path=>p.rows.find(r=>r.path===path);a.equal(at('/snapshot/businesses/tourism_charter/cost/supplierPayoutRate').executionApplicability,'inactive');a.equal(at('/snapshot/businesses/custom_mobility_brokerage/cost/supplierPayoutRate').executionApplicability,'constraint');a.equal(at('/snapshot/businesses/fastbus/fleet/initialVehicles').executionApplicability,'conditional');a.equal(at('/snapshot/businesses/fastbus/price/basePrice').executionApplicability,'candidate');a.equal(p.fingerprint,L.hash(P.inventory(s)));a.equal(p.runtimeCoverage.counts.controlled_fixture_pass,16);});

test('AUD06 import, range and provenance agree on unused self-operated charter payout without changing historical inventory',()=>{
 const path='snapshot.businesses.tourism_charter.cost.supplierPayoutRate',ptr='/snapshot/businesses/tourism_charter/cost/supplierPayoutRate',field=Cal.fields().find(f=>f.path===path);
 a.equal(field.editable,false);const {state:s}=G.create(),p=P.preview(s),row=p.rows.find(r=>r.path===ptr);a.equal(row.rangeStatus,'not_editable_in_current_quarter');a.equal(row.runtimeEvidenceStatus,'not_current_quarter');a.equal(p.fingerprint,L.hash(P.inventory(s)));a.equal(p.runtimeCoverage.counts.controlled_fixture_pass,16);
 const n=structuredClone(s),changes=[{path,value:n.league.snapshot.businesses.tourism_charter.cost.supplierPayoutRate,sourceType:'teaching_assumption',sourceRef:'fixture',reason:'unsupported current mode'}];n.league.config.calibration={profileId:'legacy-unsupported',changes,changesHash:L.hash(changes)};n.league.parameterHash=L.hash({config:n.league.config,snapshot:n.league.snapshot});a.equal(P.preview(n).rows.find(r=>r.path===ptr).provenanceStatus,'declaration_invalid');
});
