'use strict';
const test=require('node:test'),a=require('node:assert/strict'),D=require('../src/role-delegation-v5');
const base=(_,role)=>({CFO:['buy'],COO:['weights'],CMO:['prices'],HR:['trainingWan']}[role]??[]);
function setup(){
 const s={rev:10,league:{period:4,config:{years:5,organizationPolicy:{editDelegation:true}}}};
 const f={id:'F',role:'CFO'},o={id:'O',role:'COO'},m={id:'M',role:'CMO'},h={id:'H',role:'HR'},t={members:[f,o,m,h]};
 D.grant(s,t,f,{rev:s.rev,target:o.id,fields:['buy']},base);s.rev++;
 D.grant(s,t,m,{rev:s.rev,target:h.id,fields:['prices']},base);s.rev++;
 return {s,t,f,o,m,h};
}
test('AUD-16 rotate-back does not revive an affected authorization; unrelated grant survives',()=>{
 const {s,t,f,o,m,h}=setup();a.ok(D.fieldsFor(s,t,o,base).includes('buy'));
 a.equal(D.revokeOnRotation(s,t,[f.id]),1);s.rev++;f.role='CMO';f.role='CFO';
 a.equal(D.fieldsFor(s,t,o,base).includes('buy'),false);a.ok(D.fieldsFor(s,t,h,base).includes('prices'));
 a.equal(t.editDelegations[0].revokedBy,'HOST');a.equal(D.revokeOnRotation(s,t,[f.id]),0);
 D.grant(s,t,f,{rev:s.rev,target:o.id,fields:['buy']},base);a.ok(D.fieldsFor(s,t,o,base).includes('buy'));
});
test('AUD-16 rotating the receiving member revokes authority, preserving old-quarter history',()=>{
 const {s,t,o}=setup();t.editDelegations.push({...t.editDelegations[0],id:'history',period:4});
 const old=structuredClone(t.editDelegations.at(-1));a.equal(D.revokeOnRotation(s,t,[o.id]),1);
 a.deepEqual(t.editDelegations.at(-1),old);a.equal(D.view(s,t).find(d=>d.to===o.id).active,false);
});
