'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const G=require('../src/governance'),L=require('../src/league'),H=require('../src/ai-host-v5'),E=require('../src/event-scenarios-v5'),S=require('../src/proposal-sandbox-v5');
const {createGovernanceServer}=require('../governance-server');
const event={demand:0.85,diesel:1.15,gasoline:1.1,electric:1.05,operatingCost:1.1};
const request=p=>({action:'event',event:p.event,rev:p.rev,expectedPeriod:p.period,scenarioId:p.id,scenarioFingerprint:p.fingerprint,confirm:true});
test('INT-01: custom preview is read-only, binds all multipliers and revision, preserves undo and revocation',()=>{
 let {state:s,credentials:c}=G.create();
 s=H.transition(s,c.host,{action:'enable',rev:s.rev});
 s=H.transition(s,c.host,{action:'arm',rev:s.rev,minutes:5,confirm:true});
 const hash=L.hash(s),p=E.previewCustom(s,event),b=request(p);
 a.equal(L.hash(s),hash);a.deepEqual(p.event,event);
 a.equal(E.previewCustom(s,{...p.event}).fingerprint,p.fingerprint);
 for(const bad of [null,[],{unknown:1},{demand:-1},{diesel:0},{gasoline:6},{electric:Infinity},{demand:'1'}])a.throws(()=>E.previewCustom(s,bad),{code:'INVALID'});
 a.throws(()=>G.transition(s,c.teams[0].members[0].token,b),{code:'FORBIDDEN'});
 a.throws(()=>G.transition(s,c.host,{...b,event:{...p.event,demand:0.9}}),{code:'CONFLICT'});
 a.throws(()=>G.transition(s,c.host,{...b,confirm:false}),{code:'CONFLICT'});
 a.throws(()=>G.transition(s,c.host,{...b,scenarioFingerprint:'invalid'}),{code:'CONFLICT'});
 const n=G.transition(s,c.host,b);
 a.deepEqual(n.event,p.event);a.equal(n.league,s.league);
 a.equal(n.audit.at(-1).eventChange.scenario.source,'host-custom');
 a.equal(H.preview(n,c.host).arm.status,'context-changed');
 a.throws(()=>G.transition(n,c.host,b),{code:'CONFLICT'});
 const undo=G.transition(n,c.host,{action:'undoEvent',rev:n.rev});
 a.deepEqual(undo.event,s.event);
 a.notEqual(H.preview(undo,c.host).arm.status,'armed');
});
test('INT-01: resilience preset and six core businesses remain distinct in read-only proposal sandbox',()=>{
 const config=structuredClone(require('../config/league.json'));config.gates.fastbus=1;
 let {state:s,credentials:c}=G.create({config});
 const p=G.view(s,c.host).eventScenarios.find(x=>x.id==='resilience');
 a.deepEqual(p.event,event);s=G.transition(s,c.host,request(p));
 const key=c.teams[0].members[0].token,hash=L.hash(s);
 const r=S.compare(s,key,{kind:'proposal',hypothesis:'复合冲击下便民快巴经营验证',expectedPeriod:1,revision:s.teams.T1.revision,patch:{prices:{fastbus:s.league.snapshot.businesses.fastbus.price.minPrice},weights:{fastbus:20}}});
 a.equal(r.readOnly,true);a.equal(L.hash(s),hash);a.equal(r.scenarios.length,3);
 const ids=['custom_mobility_brokerage','enterprise_commute','tourism_charter','study_tourism','airport_shuttle','fastbus'];
 for(const x of r.scenarios){a.equal(x.status,'simulated');a.equal(x.balanceDifferenceWan,0);for(const id of ids)a.equal(x.businesses.filter(b=>b.id===id).length,1);a.deepEqual(x.fastbus,x.businesses.find(b=>b.id==='fastbus'));}
 const frozen=G.transition(s,key,{action:'propose',revision:s.teams.T1.revision,reason:'事件冻结验证'});
 a.throws(()=>E.previewCustom(frozen,event),{code:'CONFLICT'});
 a.equal(G.view(frozen,c.host).eventScenarios.length,0);
});
test('INT-01: authenticated HTTP preview and confirmation; unauthorized, tampered, stale rejected',async()=>{
 const app=createGovernanceServer();await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+app.server.address().port,host=app.credentials.host,member=app.credentials.teams[0].members[0].token;
 const post=(path,key,b)=>fetch(url+path,{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(b)});
 try{
  const before=L.hash(app.getState());
  a.equal((await post('/api/event-preview',member,{event})).status,403);
  a.equal((await post('/api/event-preview','invalid',{event})).status,401);
  a.equal((await post('/api/event-preview',host,{event:{diesel:0}})).status,400);
  const res=await post('/api/event-preview',host,{event});a.equal(res.status,200);const p=await res.json();
  a.equal(L.hash(app.getState()),before);
  a.equal((await post('/api/action',host,{...request(p),event:{...p.event,demand:1}})).status,409);
  a.equal((await post('/api/action',host,request(p))).status,200);
  a.deepEqual(app.getState().event,event);
  a.equal((await post('/api/action',host,request(p))).status,409);
  const html=await (await fetch(url+'/ai')).text();for(const id of ['customEventPreview','resilienceEventPreview','customEventConfirm'])a.ok(html.includes(id));
 }finally{await new Promise(r=>app.server.close(r));}
});
