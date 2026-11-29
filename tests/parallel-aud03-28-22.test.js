'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const G=require('../src/governance'),L=require('../src/league'),V=require('../src/v5-integration'),D=require('../src/durable-store'),M=require('../tools/fairness-multiscenario-v5');
function settle(s,c){for(const t of c.teams){const k=t.members[0].token;s=G.transition(s,k,{action:'propose',revision:s.teams[t.teamId].revision,reason:'综合经营专项'});const hash=s.teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,G.voteMinimum(s,s.teams[t.teamId])))s=G.transition(s,m.token,{action:'vote',hash,approve:true});s=G.transition(s,k,{action:'submit',hash});}return G.transition(s,c.host,{action:'settle',rev:s.rev});}
function roundtrip(s){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-parallel-'));try{const f=path.join(dir,'state.json');D.write(f,s);return D.read(f)}finally{fs.rmSync(dir,{recursive:true,force:true})}}
test('AUD-28 approved takeover first-year action evidence is read-only, due-bound and private',()=>{
 let {state:s,credentials:c}=G.create();s=V.transition(s,c.host,{action:'lockDifficulty',mode:'basic',rev:s.rev});
 const t=c.teams[0],k=t.members[0].token,other=c.teams[1].members[0].token;
 const e=V.view(s,k,{kind:'diagnosis'});const act=(key,x)=>s=V.transition(s,key,{action:'takeover',rev:s.rev,planAction:{rev:s.v5Takeover.rev,...x}});
 act(k,{type:'draft',evidenceHash:e.evidenceHash,plan:{diagnosis:'现金风险',strategy:'改善线路',actions:[{action:'复盘现金',metric:'经营现金流',target:'正值',ownerRole:'CFO',dueQuarter:1},{action:'快巴复盘',metric:'贡献',target:'改善',ownerRole:'COO',dueQuarter:2}]}});
 const hash=s.v5Takeover.plans.T1.planHash;a.equal(V.view(s,k,{kind:'takeover'}).progress,null);
 for(const m of t.members.filter(x=>['CFO','CMO'].includes(x.role)))act(m.token,{type:'review',planHash:hash,approve:true});
 act(k,{type:'submit',planHash:hash});a.equal(V.view(s,k,{kind:'takeover'}).progress.actions[0].status,'not_due');
 s=settle(s,c);const original=L.hash(s),v=V.view(s,k,{kind:'takeover'}),row=s.league.history[0].rows.find(x=>x.teamId==='T1');
 a.equal(v.progress.actions[0].status,'review_required');a.equal(v.progress.actions[1].status,'not_due');a.equal(v.progress.quarters[0].revenueWan,row.statements.incomeStatement.revenue);a.equal(v.progress.quarters[0].fastbus.revenueWan,row.byBusiness.find(b=>b.id==='fastbus').revenueWan);
 a.equal(v.progress.actions[0].evidenceHash,v.progress.quarters[0].evidenceHash);a.equal(V.view(s,other,{kind:'takeover'}).progress,null);a.deepEqual(V.view(s,c.host,{kind:'takeover'}).progressByTeam.T1,v.progress);a.equal(L.hash(s),original);
 s=roundtrip(s);a.deepEqual(V.view(s,k,{kind:'takeover'}),v);
 s=settle(s,c);const next=V.view(s,k,{kind:'takeover'}).progress;a.equal(next.actions[1].status,'review_required');a.deepEqual(next.quarters[0],v.progress.quarters[0]);a.equal(next.planHash,hash);
});
test('AUD-03 shared two-team innovation demand and restart preserve repeat allocation and independent fastbus',()=>{
 const config={...structuredClone(require('../config/league.json')),innovationPilotPolicy:{...require('../config/innovation-retention-policy.example.json'),quarterDemand:101}};
 let {state:s,credentials:c}=G.create({config});const keys=c.teams.slice(0,2).map(t=>t.members[0].token);
 for(let p=1;p<=3;p++){
  for(let i=0;i<2;i++){if(p===3&&i===0)continue;s=G.transition(s,keys[i],{action:'setInnovationProposal',expectedPeriod:p,revision:s.teams['T'+(i+1)].revision,confirm:true,proposal:{hypothesis:'独立寄存服务',priceYuan:10,capacity:1000}});}
  s=settle(s,c);const h=s.league.history.at(-1);a.equal(h.innovationMarket.served+h.innovationMarket.unmet,h.innovationMarket.demand);a.equal(h.innovationMarket.served,101);
  let served=0;for(const r of h.rows){const v=r.innovationPilot;served+=v.servedUnits;a.equal(v.servedUnits,v.repeatServedUnits+v.competitiveServedUnits);a.equal(v.revenueYuan,v.servedUnits*10);a.equal(r.byBusiness.length,11);a.equal(r.byBusiness.filter(b=>b.id==='fastbus').length,1);a.equal(r.financialCloseAudit.status,'reconciled');a.ok(Math.abs(r.gmv-r.supplier-r.statements.incomeStatement.revenue)<=.011);}
  a.equal(served,101);if(p===2)a.ok(h.rows.slice(0,2).every(r=>r.innovationPilot.repeatServedUnits>0));if(p===3)a.equal(h.rows[0].innovationPilot.servedUnits,0);
  const old=L.hash(s);s=roundtrip(s);a.equal(L.hash(s),old);
 }
});
test('AUD-22 matrix rejects duplicate selection and cannot promote missing rotations or failed runs',()=>{
 a.throws(()=>M.runMatrix({profiles:['cost-pressure','cost-pressure']}),/invalid profiles/);
 a.throws(()=>M.runMatrix({rotations:[0,0]}),/invalid rotations/);
 const r=M.runMatrix({rotations:[0],run:()=>{throw Error('fixture failure')}});
 a.equal(r.planned,24);a.equal(r.completed,0);a.equal(r.balanced,0);a.equal(r.status,'INCOMPLETE');a.ok(r.groups.every(g=>g.failures.length===1));
});
