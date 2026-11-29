'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),V=require('../src/v5-integration'),L=require('../src/league'),D=require('../src/durable-store'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
test('AUD-28 action record and independent confirmation bind real due-quarter evidence without changing league or score',()=>{
 let {state:s,credentials:c}=G.create();s=V.transition(s,c.host,{action:'lockDifficulty',mode:'basic',rev:s.rev});const t=c.teams[0],ceo=t.members[0].token,cfo=t.members[1].token,cmo=t.members[2].token,other=c.teams[1].members[0].token;
 const act=(key,planAction)=>s=V.transition(s,key,{action:'takeover',rev:s.rev,planAction:{rev:s.v5Takeover.rev,...planAction}});
 act(ceo,{type:'draft',evidenceHash:V.view(s,ceo,{kind:'diagnosis'}).evidenceHash,plan:{diagnosis:'现金',strategy:'改善',actions:[{action:'快巴复盘',metric:'贡献',target:'改善',ownerRole:'CFO',dueQuarter:1}]}});
 const planHash=s.v5Takeover.plans.T1.planHash;for(const key of [cfo,cmo])act(key,{type:'review',planHash,approve:true});act(ceo,{type:'submit',planHash});
 const rec={type:'recordAction',planHash,index:0,execution:'adapted',note:'结合已结算快巴贡献复盘',confirm:true};a.throws(()=>act(cfo,rec),/未到期/);
 for(const t of c.teams){const k=t.members[0].token;s=G.transition(s,k,{action:'propose',revision:s.teams[t.teamId].revision,reason:'接管专项'});const hash=s.teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,5))s=G.transition(s,m.token,{action:'vote',hash,approve:true});s=G.transition(s,k,{action:'submit',hash});}s=G.transition(s,c.host,{action:'settle',rev:s.rev});
 const leagueHash=L.hash(s.league),e=V.view(s,cfo,{kind:'takeover'}).progress.actions[0].evidenceHash;rec.evidenceHash=e;
 a.throws(()=>act(cmo,rec),/责任岗位/);a.throws(()=>act(cfo,{...rec,evidenceHash:'wrong'}),/证据变化/);a.throws(()=>act(other,rec),/指纹/);act(cfo,rec);
 let x=V.view(s,cfo,{kind:'takeover'}).progress.actions[0];a.equal(x.status,'awaiting_confirmation');a.throws(()=>act(cfo,rec),/首次/);
 const conf={type:'confirmAction',planHash,index:0,evidenceHash:e,reviewHash:x.review.reviewHash,agree:false,note:'仍需验证成本假设',confirm:true};
 a.throws(()=>act(cfo,conf),/独立/);act(cmo,conf);x=V.view(s,cfo,{kind:'takeover'}).progress.actions[0];a.equal(x.status,'review_confirmed');a.equal(x.review.confirmation.agree,false);a.equal(x.review.evidenceHash,e);a.throws(()=>act(cmo,conf),/独立/);a.equal(L.hash(s.league),leagueHash);a.equal(V.view(s,other,{kind:'takeover'}).progress,null);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'takeover-action-'));try{const file=path.join(dir,'state.json');D.write(file,s);a.deepEqual(V.view(D.read(file),cfo,{kind:'takeover'}).progress.actions[0],x);}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
