'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{allocate}=require('../src/liquidation-claims-v5');
const claim=(id,amount)=>({id,creditorId:id,claimClass:'ordinary',amount});
const cents=x=>BigInt(Math.round(x*100));
function check(claims,funds){const before=JSON.stringify(claims),r=allocate(claims,funds),total=claims.reduce((s,c)=>s+cents(c.amount),0n),pool=cents(funds)<total?cents(funds):total;a.equal(r.reduce((s,c)=>s+cents(c.paid),0n),pool);for(const c of r){a.ok(c.paid>=0&&c.loss>=0&&c.paid<=c.amount);a.equal(cents(c.paid)+cents(c.loss),cents(c.amount));}a.equal(JSON.stringify(claims),before);return r;}
test('same-class tiny residue is exact and ties are deterministic',()=>{const cs=[claim('C',.02),claim('A',.02),claim('B',.02)];a.deepEqual(check(cs,.02).map(x=>[x.id,x.paid]),[['A',.01],['B',.01],['C',0]]);});
test('large products remain exact even when integer multiplication exceeds Number precision',()=>{const cs=[claim('A',999999999999.97),claim('B',999999999999.95),claim('C',.04)];for(const funds of [.01,.03,999999999999.99,1000000000000])check(cs,funds);});
test('zero and full funding preserve individual claims',()=>{const cs=[claim('A',0),claim('B',.03),claim('C',.05)];check(cs,0);check(cs,.08);check(cs,1);check([],1);});
test('invalid monetary input fails closed',()=>{for(const bad of [NaN,Infinity,-1,1e15]){a.throws(()=>allocate([claim('A',bad)],1));a.throws(()=>allocate([claim('A',1)],bad));}});


test('sub-cent claims and available funds are rejected instead of silently rounding creditor rights',()=>{
 for(const value of [.001,.005,1.234,99.999]){
  const cs=[claim('A',value),claim('B',1)],before=JSON.stringify(cs);
  a.throws(()=>allocate(cs,1),/invalid liquidation cents/);a.equal(JSON.stringify(cs),before);
  a.throws(()=>allocate([claim('A',1)],value),/invalid liquidation cents/);
 }
 check([claim('A',.1+.2),claim('B',.4)],.5);
});
