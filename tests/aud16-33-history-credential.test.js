'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),L=require('../src/league'),R=require('../src/minute-dispatch-v5'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createGovernanceServer}=require('../governance-server');
test('AUD-33 history-only options after season end or crisis do not open new dispatch or expose other teams',()=>{
 const config=structuredClone(require('../config/league.json'));config.years=5;config.dispatchPolicy=require('../config/dispatch-policy.example.json');const {state:s,credentials:c}=G.create({config}),k=c.teams[0].members[0].token;
 const crisis=structuredClone(s);crisis.league.teams[0].crisisPhase='protected';const z=R.options(crisis,k);a.equal(z.historyOnly,true);a.equal(z.canAttach,false);a.equal(z.settledThrough,0);a.throws(()=>R.evaluate(crisis,k,{}),/不可新增运营/);
 const done=structuredClone(s);done.league.period=20;const v=R.options(done,k);a.equal(v.historyOnly,true);a.equal(v.period,21);a.equal(v.settledThrough,20);a.equal(v.vehicles.length,0);a.throws(()=>R.evaluate(done,k,{}),/赛季已结束/);a.throws(()=>R.options(done,c.host),{code:'FORBIDDEN'});a.ok(!JSON.stringify(v).includes('T2-'));
});
test('AUD-16 credential stop preserves quorum, rejects stale and frozen changes, survives restart and reissue',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-credential-stop-')),file=path.join(dir,'season.json');let app=createGovernanceServer({savePath:file,journalMode:true});const c=app.credentials,ceo=c.teams[0].members[0].token,m=c.teams[0].members[1],key=m.token,host=c.host;
 async function listen(){await new Promise(r=>app.server.listen(0,'127.0.0.1',r));}
 async function req(k,body){const r=await fetch('http://127.0.0.1:'+app.server.address().port+(body?'/api/action':'/api/state'),{method:body?'POST':'GET',headers:{authorization:'Bearer '+k,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json()};}
 try{await listen();const initial=app.getState(),b={action:'disableMemberCredential',teamId:'T1',memberId:m.id,rev:initial.rev,reason:'教学凭证遗失',confirm:true},q=G.voteMinimum(initial,initial.teams.T1);
 a.equal((await req(ceo,b)).status,403);a.equal((await req(host,{...b,rev:-1})).status,409);a.equal((await req(host,{...b,confirm:false})).status,400);
 a.equal((await req(host,b)).status,200);a.equal((await req(key)).status,401);const n=app.getState();a.equal(n.teams.T1.members.length,8);a.equal(G.voteMinimum(n,n.teams.T1),q);a.equal(L.hash(n.league),L.hash(initial.league));a.equal(n.audit.at(-1).credentialChange.memberId,m.id);a.ok(!JSON.stringify((await req(host)).body).includes(key));
 await new Promise(r=>app.server.close(r));app=createGovernanceServer({savePath:file,journalMode:true});await listen();a.equal((await req(key)).status,401);
 const fresh=await req(host,{action:'resetMemberCredential',teamId:'T1',memberId:m.id,rev:app.getState().rev});a.equal(fresh.status,200);a.notEqual(fresh.body.token,key);a.equal((await req(fresh.body.token)).status,200);a.equal((await req(key)).status,401);
 const p=await req(ceo,{action:'propose',revision:app.getState().teams.T1.revision,reason:'冻结后禁止停用'});a.equal(p.status,200);a.equal((await req(host,{...b,rev:app.getState().rev})).status,409);
 }finally{if(app.server.listening)await new Promise(r=>app.server.close(r));fs.rmSync(dir,{recursive:true,force:true});}
});
