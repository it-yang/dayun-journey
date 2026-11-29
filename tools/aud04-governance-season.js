'use strict';
// Real governance and settlement path; no live participant evaluation.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const G=require('../src/governance'),L=require('../src/league'),V=require('../src/v5-integration'),T=require('../src/teaching'),C=require('../src/championship'),Season=require('../src/season-format'),D=require('../src/durable-store'),Book=require('../src/cumulative-ledger');
const years=Number(process.argv[2]),out=process.argv[3];a.ok([5,8,10].includes(years)&&out);
const config=structuredClone(require('../config/league.json'));config.years=years;
let {state:s,credentials:c}=G.create({config});s.scoringPolicy=C.policy(60);
s=V.transition(s,c.host,{action:'lockDifficulty',mode:'strategic',rev:s.rev});
const timeline=V.view(s,c.host,{kind:'timeline'}),calendar=Season.describe(years),rows=[];
a.equal(timeline.length,years*4);const key=c.teams[0].members[0].token;
for(let p=1;p<=years*4;p++){
 const y=Math.ceil(p/4),q=(p-1)%4+1,phase=Season.phaseForYear(y,years),slot=timeline[p-1];
 a.equal(slot.phase,phase);a.equal(slot.id,Season.periodId(p,years));a.equal(slot.annualStrategy,q===1);a.equal(slot.annualReview,q===4);a.equal(slot.halfYearReview,q===2);a.equal(slot.recommendedMinutes,5);
 const available=T.view(s,c.host).tasks;for(const [id,stage,business] of [['blue',2,'fastbus'],['disrupt',3,'digital_mobility_platform']])a.equal(available.find(t=>t.id===id).available,phase>=Math.max(stage,config.gates[business]));
 const live=V.view(s,c.host,{kind:'timeline'});a.equal(live[p-1].status,'current');a.equal(live.filter(t=>t.status==='current').length,1);
 if(p===1||slot.phaseStart){const preview=V.view(s,c.host,{kind:'schedule-preview'}),rev=V.view(s,c.host).scheduleRevision;s=V.transition(s,c.host,{action:'issueSchedule',confirm:true,storeRevision:rev,fingerprint:preview.fingerprint,rev:s.rev});a.equal(V.view(s,key,{kind:'schedule',p}).period,p);}
 for(const t of c.teams){if(s.teams[t.teamId].submitted?.period===p)continue;const k=t.members[0].token;s=G.transition(s,k,{action:'propose',revision:s.teams[t.teamId].revision,reason:'并行赛制治理验收'});const hash=s.teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,G.voteMinimum(s,s.teams[t.teamId])))s=G.transition(s,m.token,{action:'vote',hash,approve:true});s=G.transition(s,k,{action:'submit',hash});}
 s=G.transition(s,c.host,{action:'settle',rev:s.rev,expectedPeriod:p});
 a.equal(s.league.period,p);const h=s.league.history.at(-1);a.equal(h.periodId,slot.id);a.equal(h.rows.length,8);for(const pool of h.pools)a.equal(pool.gross,pool.external+pool.served+pool.unmet);
 for(const r of h.rows){a.equal(r.financialCloseAudit.status,'reconciled');a.ok(r.byBusiness.some(b=>b.id==='fastbus')||r.exited);Book.verify(s.transactions.cumulativeBook.ledger,r.teamId,s.league.teams.find(t=>t.id===r.teamId).balance);}
 rows.push({period:p,phase,decisions:s.reviews.at(-1).decisions.length,fastbusRevenueWan:h.rows.reduce((n,r)=>n+(r.byBusiness.find(b=>b.id==='fastbus')?.revenueWan??0),0),finance:'reconciled'});
}
a.equal(s.transactions.cumulativeBook.through,years*4);a.equal(V.view(s,c.host,{kind:'timeline'}).filter(t=>t.status==='settled').length,years*4);a.equal(V.view(s,c.host,{kind:'boards'}).status,'awaiting-evaluation');
for(const t of c.teams)for(let year=1;year<=years;year++)s=G.transition(s,c.host,{action:'teamEvaluation',teamId:t.teamId,year,ratings:Object.fromEntries(G.dims.map(k=>[k,4])),evidence:'自动化验收模拟评分，不是实际个人表现'});
s=C.publish(s,c.host,{rev:s.rev});a.equal(V.view(s,key,{kind:'boards'}).status,'published');a.equal(D.validate(s),s);a.throws(()=>G.transition(s,c.host,{action:'settle',rev:s.rev}));
const result={task:'AUD-04',years,quarters:years*4,teamDecisions:rows.reduce((n,r)=>n+r.decisions,0),calendar,rows,parameterHash:s.league.parameterHash,scope:'simulated approvals; timer recommendation checked, not real elapsed workshop timing; no participant data',status:'PASS'};
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(result,null,2));console.log(JSON.stringify({task:result.task,years,quarters:result.quarters,teamDecisions:result.teamDecisions,status:result.status}));
