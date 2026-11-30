'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{coverage}=require('../tools/aud22-evidence-coverage');
function fixture({seed=17,engineHash='engine-a',parameterHash='params-a',rotations=[0,1,2,3,4,5,6,7],score=42}={}){
 const runs=rotations.map(rotation=>({id:`${seed}:${rotation}`,years:5,events:{5:{demand:.85}},parameterHash,scoringHash:'score-a',engineHash,rotation,assignment:[{seat:'T1',strategy:`strategy-${rotation}`}]}));
 return {plan:{runs},results:runs.map(r=>({runId:r.id,completedPeriods:20,teams:[{seat:'T1',score}]}))};
}
// Unit tests isolate accounting from the engine; the CLI invokes the actual fairness analyzer.
const validator=(p,r)=>{a.ok(p.runs.length);a.ok(r.every(x=>p.runs.some(y=>y.id===x.runId)));};
test('AUD-22 deterministic seed labels and duplicate evidence are not extra experiments',()=>{
 const x=coverage([fixture(),{groups:[fixture({seed:43}),fixture()]}],validator);
 a.equal(x.received,24);a.equal(x.uniqueRuns,8);a.equal(x.duplicates,16);a.equal(x.completeRotationBlocks,1);a.equal(x.balancedUniqueRuns,8);
});
test('AUD-22 partial rotation blocks and separate versions remain distinct',()=>{
 const x=coverage([fixture({rotations:[0,1,2,3]}),fixture({rotations:[4,5,6,7]}),fixture({engineHash:'engine-b',rotations:[0,1]}),fixture({parameterHash:'params-b'})],validator);
 a.equal(x.uniqueRuns,18);a.equal(x.completeRotationBlocks,2);a.equal(x.versions['engine-a'].completeRotationBlocks,2);a.equal(x.versions['engine-b'].completeRotationBlocks,0);
});
test('AUD-22 conflicting duplicates and invalid evidence fail closed',()=>{
 a.throws(()=>coverage([fixture(),fixture({seed:43,score:99})],validator),/conflicting outcome/);
 a.throws(()=>coverage([fixture()],()=>{throw Error('invalid evidence');}),/invalid evidence/);
 a.throws(()=>coverage([{groups:[]}],validator),/empty evidence/);
 a.throws(()=>coverage([{plan:{},results:null}],validator),/missing plan/);
});
