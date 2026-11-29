'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{split}=require('../src/external-choice-split-v5');
test('AUD-13/14/22 preserves ordinary largest remainder, stable ties and zero weights',()=>{
 a.deepEqual(split(100,[.5,.3,.2]),[50,30,20]);a.deepEqual(split(5,[1,1,1]),[2,2,1]);a.deepEqual(split(0,[1,2]),[0,0]);a.deepEqual(split(10,[0,2,0]),[0,10,0]);a.deepEqual(split(10,[0,0]),[0,0]);
});
test('AUD-13/14 exact fallback conserves a reproduced near-safe-integer failure and overflow',()=>{
 const n=9007199254740925,w=[0.5298284883610904,0.0006572168786078691,0.18999283760786057,0.06408719695173204,0.9775740546174347];
 const out=split(n,w);a.ok(out.every(v=>Number.isSafeInteger(v)&&v>=0));a.equal(out.reduce((s,v)=>s+BigInt(v),0n),BigInt(n));
 a.deepEqual(split(7,[Number.MAX_VALUE,Number.MAX_VALUE,0]),[4,3,0]);a.deepEqual(split(Number.MAX_SAFE_INTEGER,[Number.MIN_VALUE,1]),[0,Number.MAX_SAFE_INTEGER]);
});
test('AUD-13/14 rejects invalid demand or weights and preserves input',()=>{
 for(const [n,w] of [[-1,[1]],[1.5,[1]],[1,[-1]],[1,[Infinity]],[1,[NaN]]])a.throws(()=>split(n,w));
 const w=Object.freeze([.2,.8]);a.deepEqual(split(10,w),[2,8]);
});
