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
