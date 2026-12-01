'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),A=require('../src/advisors'),L=require('../src/league'),T=require('../src/fastbus-teaching-advice-v5'),R=require('../tools/calibration-rc8'),e=require('../evidence/audit-v5/dec01-fastbus-unit-combined-recovery.json');
test('AUD22 fastbus teaching advice reproduces archived 16 paired rotations without forecasts',()=>{
 const x=T.summarize(e.fastbus);a.equal(x.length,2);a.deepEqual(x.map(r=>r.contributionWan),[{control:-759.77,candidate:426.83},{control:-1030.01,candidate:508.42}]);a.deepEqual(x.map(r=>r.positiveCandidateSeasons),[8,8]);
 const bad=structuredClone(e.fastbus);bad.blocks[0].rows[0].rotation=99;a.throws(()=>T.summarize(bad));
 const dup=structuredClone(e.fastbus);dup.blocks[0].rows[0].candidate.seat='T99';a.throws(()=>T.summarize(dup));
});
test('AUD22 advice visible to member roles only, reference-only when default profile differs, no state mutation or opponent data',()=>{
 const {state:s,credentials:c}=G.create(),key=c.teams[0].members[0].token,before=L.hash(s),r=A.analyze(s,key,'market'),x=r.fastbusTeachingAdvice;
 a.equal(x.status,'available');a.equal(x.applicability,'reference_only');a.equal(x.checks.profileMatches,false);a.equal(x.readOnly,true);a.equal(r.plan,undefined);a.equal(A.analyze(s,c.host,'host').fastbusTeachingAdvice,undefined);a.equal(A.analyze(s,key,'coach').fastbusTeachingAdvice,undefined);a.doesNotMatch(JSON.stringify(x),/"seat":|"teamId":|"token":/);a.equal(L.hash(s),before);
});
test('AUD22 matching teaching route is not sufficient to claim matching parameter fingerprint or unlocked operation',()=>{
 const config=R.localConfig();config.strategyDecisionProfile='unit-contribution-v2';const {state:s,credentials:c}=G.create({config}),key=c.teams[0].members[0].token,x=A.analyze(s,key,'operations').fastbusTeachingAdvice;
 a.equal(x.checks.teachingLinePresent,true);a.equal(x.checks.profileMatches,true);a.equal(x.checks.parameterMatches,false);a.equal(x.applicability,'reference_only');a.equal(x.trial.priceYuan,18);a.ok(x.questions.length);
});
