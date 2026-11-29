'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const {createGovernanceServer}=require('../governance-server'),{createAdminServer}=require('../src/season-admin-http-v5'),L=require('../src/league');
const policy=require('../config/innovation-pilot-policy.example.json');
async function req(base,key,url,body){const r=await fetch(base+url,{method:body?'POST':'GET',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json()};}
test('AUD-03 workspace: real HTTP, route/CSP, same-origin integration, CEO-only write, isolated history',async()=>{
 const app=createGovernanceServer({config:{...structuredClone(require('../config/league.json')),innovationPilotPolicy:policy}});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 try{const base='http://127.0.0.1:'+app.server.address().port,c=app.credentials,key=c.teams[0].members[0].token,hr=c.teams[0].members.find(m=>m.role==='HR').token,other=c.teams[1].members[0].token;
 const html=await fetch(base+'/innovation');a.equal(html.status,200);a.match(html.headers.get('content-security-policy'),/frame-ancestors 'self'/);const raw=await html.text();new vm.Script(raw.match(/<script>([\s\S]*?)<\/script>/)[1]);a.match(raw,/embedded\.js/);a.match(await (await fetch(base+'/workspace.js')).text(),/innovation:'\/innovation'/);
 a.equal((await req(base,key,'/api/workspace')).body.innovationEnabled,true);a.equal((await req(base,'invalid','/api/state')).status,401);
 const b={action:'setInnovationProposal',expectedPeriod:1,revision:0,confirm:true,proposal:{hypothesis:'独立寄存',priceYuan:10,capacity:1000}},before=L.hash(app.getState());
 a.equal((await req(base,hr,'/api/action',b)).status,403);a.equal((await req(base,c.host,'/api/action',b)).status,403);a.equal(L.hash(app.getState()),before);
 const saved=await req(base,key,'/api/action',b);a.equal(saved.status,200);a.deepEqual(saved.body.team.draft.innovationProposal,b.proposal);a.equal((await req(base,other,'/api/state')).body.team.draft.innovationProposal,undefined);
 a.equal((await req(base,key,'/api/action',b)).status,409);a.equal((await req(base,key,'/api/action',{...b,revision:saved.body.team.revision,proposal:null})).status,200);
 }finally{await new Promise(r=>app.server.close(r));}
});
test('AUD-03 admin: frozen innovation configuration, default off, clone preserves hash, reject invalid market',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-innovation-admin-')),key=crypto.randomBytes(32).toString('hex'),app=createAdminServer({root,token:key}),base='http://127.0.0.1:'+await app.listen();
 const call=b=>req(base,key,'/api/seasons',b),state=id=>require('../src/incremental-store').recover(path.join(root,'active',id,'season.json')).state;
 try{a.equal((await call({action:'create',id:'off',years:5})).status,200);a.equal(state('off').league.config.innovationPilotPolicy,undefined);
 a.equal((await call({action:'create',id:'on',years:5,innovationPilotPolicy:policy})).status,200);a.deepEqual(state('on').league.config.innovationPilotPolicy,policy);
 a.equal((await call({action:'clone',id:'copy',source:'on'})).status,200);a.equal(state('copy').league.parameterHash,state('on').league.parameterHash);
 a.equal((await call({action:'create',id:'bad',years:5,innovationPilotPolicy:{...policy,marketId:'fastbus'}})).status,400);a.equal(app.manager.list().length,3);
 }finally{await app.close();fs.rmSync(root,{recursive:true,force:true});}
});
