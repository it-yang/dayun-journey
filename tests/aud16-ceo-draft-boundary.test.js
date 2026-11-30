'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),L=require('../src/league');
test('AUD-16 CEO draft delegation never transfers proposal, submission, withdrawal or voting identity',()=>{
 const config={...structuredClone(require('../config/league.json')),...structuredClone(require('../config/role-delegation-rc10.example.json'))};
 let {state:s,credentials:c}=G.create({config});const m=c.teams[0].members,ceo=m[0],delegate=m[5],other=c.teams[1].members[0];
 s=G.transition(s,ceo.token,{action:'grantEdit',rev:s.rev,target:delegate.id,fields:['service']});
 a.ok(G.view(s,delegate.token).permissions.includes('service'));a.notEqual(G.authenticate(s,delegate.token).role,'CEO');
 s=G.transition(s,delegate.token,{action:'edit',revision:s.teams.T1.revision,patch:{service:1.2}});a.equal(s.teams.T1.draft.service,1.2);
 const before=L.hash(s);a.throws(()=>G.transition(s,delegate.token,{action:'propose',revision:s.teams.T1.revision,reason:'越权'}),/仅CEO/);a.equal(L.hash(s),before);
 s=G.transition(s,ceo.token,{action:'propose',revision:s.teams.T1.revision,reason:'正常审批'});const hash=s.teams.T1.proposal.hash;
 s=G.transition(s,delegate.token,{action:'vote',hash,approve:true});a.equal(s.teams.T1.proposal.votes[delegate.id],true);a.equal(s.teams.T1.proposal.votes[ceo.id],undefined);
 a.throws(()=>G.transition(s,delegate.token,{action:'submit',hash}),/仅CEO/);a.throws(()=>G.transition(s,delegate.token,{action:'withdraw'}),/仅CEO/);
 a.equal(G.view(s,other.token).team.editDelegations.length,0);a.throws(()=>G.transition(s,ceo.token,{action:'recuse',hash}),/CEO/);
});
