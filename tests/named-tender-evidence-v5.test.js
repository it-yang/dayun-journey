'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{valid}=require('../src/named-tender-evidence-v5');
const policy={minBidYuan:1800,maxBidYuan:2400,penaltyRate:.1,customers:[{id:'east',name:'东区客户',quarterUnits:15,budgetYuan:2200}]};
const award={id:'TENDER:east:2',customerId:'east',customerName:'东区客户',teamId:'T1',start:2,end:9,units:15,price:2000,requestedYears:2};
const delivery={...award,period:2,delivered:10,shortfall:5,revenueYuan:20000,penaltyWan:.1,status:'shortfall'};
const check=(x)=>valid(policy,8,'Y1Q2','T1',[],[x]);
test('AUD-03 verifies named awards, locked price, fulfillment and penalty against frozen policy',()=>{
 a.equal(valid(policy,8,'Y1Q1','T1',[award],[]),true);a.equal(check(delivery),true);
 a.equal(check({...delivery,delivered:15,shortfall:0,revenueYuan:30000,penaltyWan:0,status:'fulfilled'}),true);
 a.equal(check({...delivery,delivered:0,shortfall:15,revenueYuan:0,penaltyWan:0,status:'exited'}),true);
});
test('AUD-03 rejects fabricated contract terms even if the row arithmetic appears consistent',()=>{
 for(const patch of [{customerName:'fake'},{units:16,shortfall:6,penaltyWan:.12},{price:2300,revenueYuan:23000,penaltyWan:.12},{end:10},{period:3},{teamId:'T2'},{id:'fake'},{penaltyWan:.11},{status:'fulfilled'}])a.equal(check({...delivery,...patch}),false,JSON.stringify(patch));
});
test('AUD-03 rejects duplicated records and out-of-period awards; accepts legitimate final-season truncation',()=>{
 a.equal(valid(policy,8,'Y1Q2','T1',[],[delivery,delivery]),false);a.equal(valid(policy,8,'Y1Q1','T1',[award,award],[]),false);
 a.equal(valid(policy,8,'Y1Q2','T1',[award],[]),false);
 a.equal(valid(policy,8,'Y8Q3','T1',[{...award,id:'TENDER:east:32',start:32,end:32}],[]),true);
});

test('AUD03 continuity rejects missing prior awards, forged locked terms, missing delivery and fake exit',()=>{
 const {continuity}=require('../src/named-tender-evidence-v5');
 a.equal(continuity([],1,[award],[]),true);a.equal(continuity([award],2,[],[delivery]),true);
 a.equal(continuity([],2,[],[delivery]),false);a.equal(continuity([award],2,[],[]),false);
 a.equal(continuity([award],2,[],[{...delivery,price:2100,revenueYuan:21000,penaltyWan:.11}]),false);
 a.equal(continuity([award],2,[],[{...delivery,status:'exited',delivered:0,shortfall:15,revenueYuan:0,penaltyWan:0}]),false);
 a.equal(continuity([award],2,[{...award,id:'TENDER:east:3',start:3,end:10}], [delivery]),false);
 a.equal(continuity([award],10,[],[]),true);
});
