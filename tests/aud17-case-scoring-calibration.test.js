'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {run}=require('../tools/aud17-case-scoring-calibration-v5');
test('AUD-17 exhaustive synthetic pre/post scoring: 1458 combinations, no personal data or answer keys in report',()=>{
 const r=run();a.equal(r.totalCombinations,1458);a.equal(r.forms.length,2);
 for(const f of r.forms){a.equal(f.combinations,729);a.deepEqual(f.scoreDistribution,[64,192,240,160,60,12,1]);a.equal(f.invalidCasesRejected,8);a.equal(f.balancedAnswerPositions,true);}
 a.equal(r.psychometricValidityVerified,false);a.equal(r.realLearnerEffectVerified,false);a.equal(r.independentApproval,false);
 a.ok(r.forms.every(f=>!Object.hasOwn(f,'answers')&&!Object.hasOwn(f,'keys')&&!Object.hasOwn(f,'items')));
 a.deepEqual(run(),r);
});
