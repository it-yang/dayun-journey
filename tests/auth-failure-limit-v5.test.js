'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{create}=require('../src/auth-failure-limit-v5');
test('AUD-25 invalid credentials are limited by address and recover after the fixed window',()=>{
 let now=1000;const r=create({clock:()=>now,windowMs:60,limit:2,maxEntries:4});
 a.equal(r.reject('a'),false);a.equal(r.reject('a'),false);a.equal(r.reject('a'),true);a.equal(r.reject('b'),false);
 now=1059;a.equal(r.reject('a'),true);now=1060;a.equal(r.reject('a'),false);a.equal(r.reject('a'),false);a.equal(r.reject('a'),true);
});
test('AUD-25 capacity pressure cannot erase a live address lock or exceed memory bound',()=>{
 const r=create({clock:()=>100,limit:1,maxEntries:2});
 a.equal(r.reject('a'),false);a.equal(r.reject('a'),true);a.equal(r.reject('b'),false);
 for(let i=0;i<100;i++)a.equal(r.reject('overflow-'+i),true);
 a.equal(r.size(),2);a.equal(r.reject('a'),true);a.equal(r.reject('b'),true);
});
test('AUD-25 only expired entries are reclaimed when full',()=>{
 let now=0;const r=create({clock:()=>now,windowMs:10,limit:1,maxEntries:2});
 a.equal(r.reject('old'),false);now=5;a.equal(r.reject('live'),false);now=10;
 a.equal(r.reject('new'),false);a.equal(r.size(),2);a.equal(r.reject('live'),true);a.equal(r.reject('old'),true);
});
test('AUD-25 empty addresses share a bounded fallback and invalid configuration is refused',()=>{
 const r=create({clock:()=>1,limit:1,maxEntries:1});a.equal(r.reject(undefined),false);a.equal(r.reject(''),true);a.equal(r.reject('other'),true);a.throws(()=>create({maxEntries:0}));
});
