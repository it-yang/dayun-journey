'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),L=require('../src/league'),R=require('../src/minute-dispatch-v5');
function setup(){const config=structuredClone(require('../config/league.json'));config.years=5;config.gates.fastbus=1;config.dispatchPolicy=structuredClone(require('../config/dispatch-policy.example.json'));config.initialVehicles={diesel:2,gasoline:0,electric:0};return G.create({config});}
function request(s,key){const o=R.options(s,key);return {action:'attachDispatchCap',confirm:true,businessId:'fastbus',expectedPeriod:o.period,revision:o.revision,roster:{expectedPeriod:o.period,revision:o.revision,contextFingerprint:o.contextFingerprint,activities:[{id:'a',kind:'trip',vehicleId:o.vehicles[0].id,driverId:o.drivers[0],day:1,startMinute:360,endMinute:420,businessId:'fastbus',routeId:'fastbus',direction:'forward'}]}};}
function edit(s,key){return G.transition(s,key,{action:'edit',revision:s.teams.T1.revision,patch:{weights:Object.fromEntries(Object.keys(s.teams.T1.draft.weights).map(id=>[id,id==='fastbus'?100:0]))}});}
test('正式排班约束纳入原提案指纹和审批，快巴成交不超过已验证供给，原成本不重复',()=>{
 let {state:s,credentials:c}=setup();const key=c.teams[0].members[0].token;s=edit(s,key);const baseline=L.runQuarter(s.league,Object.values(s.teams).map(t=>t.draft),s.event).history[0].rows[0];
 const b=request(s,key),h=L.hash(s),n=G.transition(s,key,b);a.equal(L.hash(s),h);s=n;const cap=s.teams.T1.draft.dispatchCap;a.equal(cap.seatTrips,39);a.equal(s.audit.at(-1).dispatchCap.proofHash,cap.proofHash);
 for(const t of c.teams){const k=t.members[0].token;s=G.transition(s,k,{action:'propose',revision:s.teams[t.teamId].revision,reason:'排班约束验收'});const hash=s.teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,5))s=G.transition(s,m.token,{action:'vote',hash,approve:true});s=G.transition(s,k,{action:'submit',hash});}
 a.equal(s.teams.T1.submitted.plan.dispatchCap.proofHash,cap.proofHash);
 s=G.transition(s,c.host,{action:'settle',rev:s.rev,expectedPeriod:1});const row=s.league.history[0].rows[0],fastbus=row.byBusiness.find(b=>b.id==='fastbus');
 a.ok(fastbus.servedUnits<=39);a.ok(baseline.byBusiness.find(b=>b.id==='fastbus').servedUnits>39);a.equal(row.dispatchCapacityLimit.proofHash,cap.proofHash);a.equal(row.dispatchCapacityLimit.accountingBasis,'representative-day-costs-unchanged');a.equal(row.financialCloseAudit.status,'reconciled');a.equal(row.energyLedger.fleetCostAudit.depreciationWan,baseline.energyLedger.fleetCostAudit.depreciationWan);
 a.equal(s.teams.T1.draft.dispatchCap,undefined);a.equal(s.reviews[0].decisions.find(x=>x.teamId==='T1').plan.dispatchCap.proofHash,cap.proofHash);for(const p of s.league.history[0].pools)a.equal(p.gross,p.external+p.served+p.unmet);
});
test('仅运力岗位可附加，拒绝无确认、篡改、过期事件；编辑清除附件，原审批冻结',()=>{
 let {state:s,credentials:c}=setup();const key=c.teams[0].members[0].token,hr=c.teams[0].members.find(m=>m.role==='HR').token;
 const b=request(s,key),before=L.hash(s);a.throws(()=>G.transition(s,hr,b),{code:'FORBIDDEN'});a.throws(()=>G.transition(s,key,{...b,confirm:false}));a.throws(()=>G.transition(s,key,{...b,roster:{...b.roster,contextFingerprint:'x'}}),{code:'CONFLICT'});a.throws(()=>G.transition(s,key,{...b,businessId:'enterprise_commute'}));a.equal(L.hash(s),before);
 s=G.transition(s,key,b);s=G.transition(s,c.host,{action:'event',event:{diesel:1.2},rev:s.rev,expectedPeriod:1});a.throws(()=>G.transition(s,key,{action:'propose',revision:s.teams.T1.revision,reason:'过期'}),{code:'CONFLICT'});
 s=edit(s,key);a.equal(s.teams.T1.draft.dispatchCap,undefined);s=G.transition(s,key,request(s,key));s=G.transition(s,key,{action:'propose',revision:s.teams.T1.revision,reason:'有效'});a.throws(()=>G.transition(s,key,{action:'clearDispatchCap',revision:s.teams.T1.revision,expectedPeriod:1,confirm:true}),{code:'CONFLICT'});
});
test('直接引擎拒绝被篡改的供给证明，未选择业务不应用上限',()=>{
 const {state:s,credentials:c}=setup(),key=c.teams[0].members[0].token,n=G.transition(s,key,request(s,key));const plans=structuredClone(Object.values(n.teams).map(t=>t.draft));plans[0].dispatchCap.rows[0].seatTrips++;
 a.throws(()=>L.runQuarter(n.league,plans,n.event),/指纹无效/);
 const C=require('../src/dispatch-cap-v5'),cap=n.teams.T1.draft.dispatchCap;a.equal(C.ceiling(cap,'county_route',{type:'diesel'},false),null);a.equal(C.ceiling(cap,'fastbus',{type:'diesel',line:{id:'different'}},true),0);a.equal(C.ceiling(cap,'fastbus',{type:'diesel'},false),39);
});
test('真实HTTP附件写入与重启保留；他组不可见，不经审批不能结算',async()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createGovernanceServer}=require('../governance-server');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-cap-'));let app;
 try{const config=structuredClone(require('../config/league.json'));config.years=5;config.gates.fastbus=1;config.dispatchPolicy=structuredClone(require('../config/dispatch-policy.example.json'));const file=path.join(dir,'season.json');app=createGovernanceServer({config,savePath:file,journalMode:true});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const c=app.credentials,key=c.teams[0].members[0].token,base='http://127.0.0.1:'+app.server.address().port;
 const post=(token,body,url='/api/minute-dispatch')=>fetch(base+url,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
 const res=await post(key,request(app.getState(),key));a.equal(res.status,200);const o=await res.json();a.equal(o.capacityConstraint.seatTrips,39);
 const other=await fetch(base+'/api/minute-dispatch',{headers:{authorization:'Bearer '+c.teams[1].members[0].token}});a.equal((await other.json()).capacityConstraint,null);a.equal((await post(c.host,{action:'settle',rev:app.getState().rev},'/api/action')).status,400);
 const proof=o.capacityConstraint.proofHash;await new Promise(r=>app.server.close(r));app=null;app=createGovernanceServer({savePath:file,journalMode:true});a.equal(app.getState().teams.T1.draft.dispatchCap.proofHash,proof);
 }finally{if(app?.server.listening)await new Promise(r=>app.server.close(r));fs.rmSync(dir,{recursive:true,force:true});}
});
