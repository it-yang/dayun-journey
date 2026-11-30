'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),P=require('../src/parameter-review-v5'),L=require('../src/league'),Cal=require('../src/calibration-440');
test('AUD-06 host provenance preview preserves original inventory fingerprint and detects stale declared fastbus value',()=>{
 const path='snapshot.businesses.fastbus.price.basePrice',ptr='/snapshot/businesses/fastbus/price/basePrice';
 const built=Cal.build({schema:1,profileId:'provenance-fixture',changes:[{path,value:18,sourceType:'user_confirmed',sourceRef:'synthetic fixture',reason:'test',effectiveDate:'2026-11-30',approvedBy:'fixture reviewer'}]});
 const {state:s}=G.create({config:built.config,snapshot:built.snapshot}),before=L.hash(s),p=P.preview(s),r=p.rows.find(r=>r.path===ptr);
 a.equal(r.provenanceStatus,'declared_value_bound');a.equal(r.effectiveSourceType,'user_confirmed');a.equal(r.currentValueIndependentlyVerified,false);a.equal(p.fingerprint,L.hash(P.inventory(s)));a.equal(L.hash(s),before);
 a.equal(Object.values(p.provenanceCoverage.counts).reduce((n,v)=>n+v,0),p.rows.length);
 const changed=structuredClone(s);changed.league.snapshot.businesses.fastbus.price.basePrice=19;changed.league.parameterHash=L.hash({config:changed.league.config,snapshot:changed.league.snapshot});
 const q=P.preview(changed),stale=q.rows.find(r=>r.path===ptr);a.equal(stale.provenanceStatus,'declaration_invalid');a.equal(stale.effectiveSourceType,null);a.equal(q.provenanceCoverage.independentApproval,false);
});
test('AUD-06 default catalogue matches are teaching only; malformed change hash cannot bind a declared source',()=>{
 const {state:s}=G.create(),p=P.preview(s);a.ok(p.provenanceCoverage.counts.teaching_default>0);a.ok(p.rows.every(r=>r.currentValueIndependentlyVerified===false));a.equal(p.fingerprint,L.hash(P.inventory(s)));
 const built=Cal.build({schema:1,profileId:'bad-hash-fixture',changes:[{path:'snapshot.businesses.fastbus.price.basePrice',value:18,sourceType:'teaching_assumption',sourceRef:'fixture',reason:'test'}]});
 const {state:n}=G.create({config:built.config,snapshot:built.snapshot});n.league.config.calibration.changesHash='bad';n.league.parameterHash=L.hash({config:n.league.config,snapshot:n.league.snapshot});
 const x=P.preview(n);a.equal(x.provenanceCoverage.changesHashMatches,false);a.equal(x.rows.find(r=>r.path==='/snapshot/businesses/fastbus/price/basePrice').provenanceStatus,'declaration_invalid');
});
