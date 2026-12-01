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

const F=require('../src/fairness-v5');
const realHashes={parameterHash:'a'.repeat(64),scoringHash:'b'.repeat(64),engineHash:'c'.repeat(64)};
const allBusinessIds=[...F.core,'provincial_route','intercity_express','county_route','tourism_route','digital_mobility_platform'];
function authoritativeFixture({seed=17,years=5,events={},scenario='baseline',hashes=realHashes}={}){
 const plan=F.makePlan({years,scenarios:[{id:scenario,events}],seeds:[seed],...hashes});
 const results=plan.runs.map(run=>({runId:run.id,...hashes,planHash:run.planHash,completedPeriods:years*4,teams:run.assignment.map(t=>({...t,score:80,profitWan:10,cashWan:100,status:'active',businesses:Object.fromEntries(allBusinessIds.map(id=>[id,{revenueWan:10,contributionWan:2,servedUnits:100}])),ticketRevenueWan:60,newBusinessRevenueWan:50,revenueWan:110,fastbusIncludedInNewBusiness:false}))}));
 return {plan,results};
}
test('AUD-22 authoritative fairness analyzer rejects duplicate-income and incomplete-season evidence before counting',()=>{
 const x=authoritativeFixture();a.equal(coverage([x],F.analyze).balancedUniqueRuns,8);
 const bad=structuredClone(x);bad.results[0].teams[0].fastbusIncludedInNewBusiness=true;
 a.throws(()=>coverage([bad],F.analyze),/duplicate/);
 const incomplete=structuredClone(x);incomplete.results[0].completedPeriods--;
 a.throws(()=>coverage([incomplete],F.analyze),/incomplete season/);
 const tampered=structuredClone(x);tampered.plan.runs[0].assignment.reverse();
 a.throws(()=>coverage([tampered],F.analyze),/plan changed/);
});
test('AUD-22 authoritative plans deduplicate renamed scenarios and seed labels but distinguish event and season variations',()=>{
 const x=coverage([authoritativeFixture(),authoritativeFixture({seed:43,scenario:'renamed'}),authoritativeFixture({events:{5:{demand:.85}}}),authoritativeFixture({years:8})],F.analyze);
 a.equal(x.received,32);a.equal(x.duplicates,8);a.equal(x.balancedUniqueRuns,24);a.equal(x.completeRotationBlocks,3);
});

test('AUD-22 neutral explicit event multipliers and empty quarter objects cannot inflate distinct replay count',()=>{
 const x=coverage([authoritativeFixture(),authoritativeFixture({seed:43,events:{1:{demand:1,diesel:1,gasoline:1,electric:1,operatingCost:1},2:{}}}),authoritativeFixture({events:{5:{demand:0}}})],F.analyze);
 a.equal(x.received,24);a.equal(x.uniqueRuns,16);a.equal(x.duplicates,8);a.equal(x.completeRotationBlocks,2);
});
test('AUD-22 neutral-event aliases must agree in outcomes and ambiguous period spellings are rejected',()=>{
 const base=authoritativeFixture(),alias=authoritativeFixture({events:{1:{demand:1}}});
 alias.results[0].teams[0].score=79;
 a.throws(()=>coverage([base,alias],F.analyze),/conflicting outcome/);
 a.throws(()=>coverage([authoritativeFixture({events:{'01':{demand:.8}}})],F.analyze),/noncanonical event quarter/);
});

test('AUD-22 coverage lists planned blocks even when no rotation produced a result',()=>{
 const empty=authoritativeFixture({events:{5:{demand:.85}}});
 const x=coverage([authoritativeFixture(),{...empty,results:[]}],F.analyze);
 a.equal(x.uniqueRuns,8);
 a.equal(x.completeRotationBlocks,1);
 a.equal(x.blocks.length,2);
 a.deepEqual(x.blocks[1].rotations,[]);
 a.equal(x.blocks[1].complete,false);
});
