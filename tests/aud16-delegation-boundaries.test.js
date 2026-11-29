'use strict';
const test=require('node:test'),a=require('node:assert/strict'),D=require('../src/role-delegation-v5');
const base=(_,role)=>({CFO:['buy'],COO:['weights'],CMO:['prices']}[role]??[]);
function fixture(){const s={rev:3,league:{period:0,config:{years:5,organizationPolicy:{editDelegation:true}}}},from={id:'T1-CFO',role:'CFO'},to={id:'T1-COO',role:'COO'},other={id:'T1-CMO',role:'CMO'},t={members:[from,to,other]};return {s,t,from,to,other};}
const grant=({s,t,from,to})=>D.grant(s,t,from,{rev:s.rev,target:to.id,fields:['buy']},base);
test('AUD-16 edit delegation only grants original fields; no chain, stale revision or foreign recipient',()=>{
 const f=fixture(),{s,t,from,to,other}=f;grant(f);a.deepEqual(D.fieldsFor(s,t,to,base),['weights','buy']);
 const before=JSON.stringify(t);for(const [actor,b] of [[to,{rev:3,target:other.id,fields:['buy']}],[from,{rev:2,target:other.id,fields:['buy']}],[from,{rev:3,target:'T2-COO',fields:['buy']}]])a.throws(()=>D.grant(s,t,actor,b,base));a.equal(JSON.stringify(t),before);
});
test('AUD-16 prior role delegation becomes inactive on credential stop, rotation, quarter advance and revocation',()=>{
 for(const invalidate of [f=>f.from.credentialDisabled=true,f=>f.to.credentialDisabled=true,f=>f.from.role='CMO',f=>f.s.league.period=1,f=>f.s.league.period=20,f=>f.s.league.config.organizationPolicy.editDelegation=false,f=>D.revoke(f.s,f.t,f.from,{rev:3,delegationId:'D-4'})]){
  const f=fixture();grant(f);invalidate(f);a.equal(D.fieldsFor(f.s,f.t,f.to,base).includes('buy'),false);
 }
});
test('AUD-16 already recused actor cannot grant new edit authority; no change to voting policy',()=>{
 const f=fixture();f.t.votingRecusals={period:1,ids:[f.from.id]};a.throws(()=>grant(f),/回避/);a.equal(f.t.editDelegations,undefined);
});
