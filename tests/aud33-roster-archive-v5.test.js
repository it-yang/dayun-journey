'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),G=require('../src/governance'),L=require('../src/league'),R=require('../src/minute-dispatch-v5'),D=require('../src/durable-store'),M=require('../src/season-migration-v5');
function setup(archive){const config=structuredClone(require('../config/league.json'));config.years=5;config.gates.fastbus=1;config.dispatchPolicy=structuredClone(require('../config/dispatch-policy.example.json'));config.initialVehicles={diesel:2,gasoline:0,electric:0};if(archive!==undefined)config.dispatchRosterArchive=archive;return G.create({config});}
function attach(s,key){const o=R.options(s,key);const roster={expectedPeriod:o.period,revision:o.revision,contextFingerprint:o.contextFingerprint,activities:[{id:'a',kind:'trip',vehicleId:o.vehicles[0].id,driverId:o.drivers[0],day:1,startMinute:360,endMinute:420,businessId:'fastbus',routeId:'fastbus',direction:'forward'}]};return G.transition(s,key,{action:'attachDispatchCap',confirm:true,businessId:'fastbus',expectedPeriod:o.period,revision:o.revision,roster});}
function settle(s,c){for(const t of c.teams){const k=t.members[0].token;s=G.transition(s,k,{action:'propose',revision:s.teams[t.teamId].revision,reason:'留存验收'});const hash=s.teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,5))s=G.transition(s,m.token,{action:'vote',hash,approve:true});s=G.transition(s,k,{action:'submit',hash});}return G.transition(s,c.host,{action:'settle',rev:s.rev,expectedPeriod:s.league.period+1});}
test('AUD-33/26 opt-in approved roster persists in official quarter and offline migration without financial duplication',()=>{
 let {state:s,credentials:c}=setup(true);const key=c.teams[0].members[0].token;s=attach(s,key);const cap=s.teams.T1.draft.dispatchCap;a.equal(cap.rosterArchive.activities.length,1);a.equal(L.hash(cap.rosterArchive),cap.rosterHash);
 a.throws(()=>R.history(s,key,1),/已结算/);s=settle(s,c);const h=R.history(s,key,1);a.equal(h.status,'archived');a.equal(h.roster.activities[0].businessId,'fastbus');a.equal(h.settlement.proofHash,cap.proofHash);a.equal(h.accountingBasis,'representative-day-costs-unchanged');a.equal(R.history(s,c.teams[1].members[0].token,1).status,'not_attached');a.throws(()=>R.history(s,c.host,1),{code:'FORBIDDEN'});
 a.equal(s.league.history[0].rows[0].financialCloseAudit.status,'reconciled');a.equal(s.league.history[0].rows[0].byBusiness.filter(b=>b.id==='fastbus').length,1);a.equal(s.teams.T1.draft.dispatchCap,undefined);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-roster-')),source=path.join(root,'source'),target=path.join(root,'target');fs.mkdirSync(source,{mode:0o700});fs.mkdirSync(target,{mode:0o700});
 try{const file=path.join(source,'season.json');D.write(file,s,{backup:false});const report=M.preview(file),dest=path.join(target,'copy');M.transfer(file,dest,{confirm:true,expectedSourceSha256:report.sourceSha256,expectedStateHash:report.stateHash});const n=D.read(path.join(dest,'season.json'));a.equal(L.hash(n),L.hash(s));a.deepEqual(R.history(n,key,1),h);a.equal(fs.existsSync(path.join(dest,'credentials.json')),false);}finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('AUD-33 default compact evidence remains compatible and archive tampering rejected',()=>{
 let {state:s,credentials:c}=setup();const key=c.teams[0].members[0].token;s=attach(s,key);a.equal(s.teams.T1.draft.dispatchCap.rosterArchive,undefined);s=settle(s,c);a.equal(R.history(s,key,1).status,'summary_only');a.equal(R.history(s,key,1).roster,null);
 let o=setup(true);const k=o.credentials.teams[0].members[0].token;o.state=attach(o.state,k);const plans=structuredClone(Object.values(o.state.teams).map(t=>t.draft));const cap=plans[0].dispatchCap;cap.rosterArchive.activities[0].startMinute++;const {proofHash,...proof}=cap;cap.proofHash=L.hash(proof);a.throws(()=>L.runQuarter(o.state.league,plans,{}),/留存原件指纹/);
 a.throws(()=>G.create({config:{...require('../config/league.json'),dispatchRosterArchive:true}}),/排班留存/);
});

test('AUD-33/26 actual full five-year governance season preserves first and terminal approved rosters and archive identity',()=>{
 let {state:s,credentials:c}=setup(true);const key=c.teams[0].members[0].token;
 for(let p=1;p<=20;p++){if(p===1||p===20)s=attach(s,key);s=settle(s,c);}
 a.equal(s.league.period,20);a.equal(s.reviews.length,20);
 const first=R.history(s,key,1),last=R.history(s,key,20);
 a.equal(first.status,'archived');a.equal(last.status,'archived');a.equal(last.roster.activities[0].businessId,'fastbus');
 a.equal(R.options(s,key).historyOnly,true);a.equal(R.options(s,key).canAttach,false);
 a.throws(()=>R.evaluate(s,key,{}),/赛季已结束/);a.equal(R.history(s,c.teams[1].members[0].token,20).status,'not_attached');
 for(const h of s.league.history)for(const r of h.rows){a.equal(r.financialCloseAudit.status,'reconciled');a.equal(r.byBusiness.filter(b=>b.id==='fastbus').length,1);}
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-terminal-')),source=path.join(root,'source'),target=path.join(root,'target');fs.mkdirSync(source,{mode:0o700});fs.mkdirSync(target,{mode:0o700});
 try{const file=path.join(source,'season.json');D.write(file,s,{backup:false});const p=M.preview(file),dest=path.join(target,'copy');M.transfer(file,dest,{confirm:true,expectedSourceSha256:p.sourceSha256,expectedStateHash:p.stateHash});a.equal(M.verifyArchive(dest).status,'snapshot_matches');const n=D.read(path.join(dest,'season.json'));a.deepEqual(R.history(n,key,1),first);a.deepEqual(R.history(n,key,20),last);a.equal(R.options(n,key).historyOnly,true);a.equal(L.hash(n),L.hash(s));console.log('AUD33 terminal archive',JSON.stringify({quarters:20,teamQuarters:160,archiveBytes:fs.statSync(file).size,stateHash:L.hash(n)}));}finally{fs.rmSync(root,{recursive:true,force:true});}
});
