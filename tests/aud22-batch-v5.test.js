'use strict';
const test=require('node:test'),a=require('node:assert/strict'),B=require('../tools/aud22-batch-core-v5');
test('AUD22 batch resumes only missing runs, records failures, and retries without double counting',()=>{
 const plan={runs:[{id:'a'},{id:'b'},{id:'c'}]},cache=new Map(),args={plan,start:0,count:3,read:i=>cache.get(i)??null,write:(i,v)=>cache.set(i,v),validate:(r,v)=>{a.equal(r.id,v.id);return v;}};
 const one=B.batch({...args,execute:r=>{if(r.id==='b')throw Error('failed');return r;}});a.equal(one.executed,2);a.equal(one.failures.length,1);a.equal(cache.size,2);
 const two=B.batch({...args,execute:r=>r});a.equal(two.reused,2);a.equal(two.executed,1);a.equal(cache.size,3);
 cache.set(0,{id:'bad'});a.throws(()=>B.batch({...args,execute:r=>r}));
 a.throws(()=>B.batch({...args,start:2,count:2,execute:r=>r}));
});
test('AUD22 season adapter refuses incomplete, wrong score hash or unbalanced quarter data',()=>{
 const run={id:'r',years:5,assignment:Array.from({length:8},(_,i)=>({seat:'T'+(i+1),strategy:'s'+i})),parameterHash:'p',scoringHash:'s',engineHash:'e',planHash:'h'};
 const x={source:'isolated-governance-teaching-experiment',periods:20,cumulativeThrough:20,modes:run.assignment.map(a=>a.strategy),records:Array.from({length:20},(_,i)=>({period:i+1,teams:run.assignment.map(a=>({teamId:a.seat,closeStatus:'reconciled'})),pools:Array.from({length:8},(_,j)=>({poolId:'p'+j,gross:10,external:2,served:5,unmet:3}))})),finalEvidence:{parameterHash:'p',scoringHash:'s',teams:[]}};
 a.equal(B.verifySeason(run,x).completedPeriods,20);a.throws(()=>B.verifySeason(run,{...x,periods:19}));a.throws(()=>B.verifySeason(run,{...x,cumulativeThrough:19}));a.throws(()=>B.verifySeason(run,{...x,finalEvidence:{...x.finalEvidence,scoringHash:'changed'}}));
 const bad=structuredClone(x);bad.records[0].pools[0].unmet=4;a.throws(()=>B.verifySeason(run,bad),/quarter market/);bad.records[0].pools[0].unmet=3;bad.records[0].teams[0].closeStatus='review_required';a.throws(()=>B.verifySeason(run,bad),/quarter market/);
});
