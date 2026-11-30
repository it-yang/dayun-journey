'use strict';
const test=require('node:test'),a=require('node:assert/strict'),A=require('../src/segment-fixed-assets-v5');
const noSplit=()=>{throw Error('unexpected proportional allocation')};
test('AUD-36 preserves exact vehicle book values and leaves other fixed assets unallocated',()=>{const w=[100,200,50],x=A.attribute(450,w,noSplit);a.deepEqual(x.amounts,[100,200,150]);a.equal(x.unallocatedOtherFixedNetWan,1);a.equal(x.status,'other_fixed_net_unallocated');a.equal(x.returnsSupported,true);a.deepEqual(w,[100,200,50]);});
test('AUD-36 exact vehicle-only balance and zero fleet preserve accounting totals',()=>{a.deepEqual(A.attribute(350,[100,200,50],noSplit).amounts,[100,200,50]);a.deepEqual(A.attribute(70,[0,0,0],noSplit).amounts,[0,0,70]);});
test('AUD-36 vehicle book overstatement marks return unavailable, never certifies scaled attribution',()=>{const x=A.attribute(100,[80,80,0],()=>[50,50,0]);a.deepEqual(x.amounts,[50,50,0]);a.equal(x.returnsSupported,false);a.equal(x.unallocatedOtherFixedNetWan,null);a.equal(x.status,'vehicle_book_exceeds_entity_fixed_net');});
test('AUD-36 rejects invalid monetary evidence',()=>{for(const [t,w] of [[-1,[1]],[10,[NaN]],[10,[1.2]],[10,[]],[Infinity,[1]]])a.throws(()=>A.attribute(t,w,noSplit));});
