'use strict';
const {createHash}=require('node:crypto');
const ids=['balanced','cost-leadership','service-differentiation','scale-expansion','innovation','focused','asset-light','adaptive-ai'];
const seats=Array.from({length:8},(_,i)=>`T${i+1}`);
const core=['custom_mobility_brokerage','enterprise_commute','tourism_charter','study_tourism','airport_shuttle','fastbus'];
const allBusinessIds=[...core,'provincial_route','intercity_express','county_route','tourism_route','digital_mobility_platform'];
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const clone=structuredClone;
function check(x,msg){if(!x)throw Error(msg)}
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const rounded=x=>Math.round(x*100)/100;
function makePlan({years=8,scenarios,seeds=[17,43,91],parameterHash,scoringHash,engineHash,seatGapLimit=0.5,maxWinShare=.65}={}){
 check([5,8,10].includes(years),'invalid years');check([parameterHash,scoringHash,engineHash].every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)),'three version hashes required');
 check(Array.isArray(scenarios)&&scenarios.length>0&&new Set(scenarios.map(x=>x.id)).size===scenarios.length,'scenario IDs required');
 check(Array.isArray(seeds)&&seeds.length>0&&seeds.every(Number.isSafeInteger)&&new Set(seeds).size===seeds.length,'unique integer seeds');
 check(finite(seatGapLimit)&&seatGapLimit>=0&&finite(maxWinShare)&&maxWinShare>0&&maxWinShare<=1,'invalid thresholds');
 const validated=scenarios.map(s=>{check(typeof s.id==='string'&&/^[a-z0-9_-]{1,64}$/.test(s.id),'invalid scenario ID');check(s.events&&typeof s.events==='object'&&!Array.isArray(s.events),'events required');const events={};for(const [q,e] of Object.entries(s.events)){check(/^\d+$/.test(q)&&+q>=1&&+q<=years*4,'invalid period');check(e&&typeof e==='object'&&!Array.isArray(e),'invalid event');events[q]={};for(const k of Object.keys(e).sort()){check(['demand','diesel','gasoline','electric','operatingCost'].includes(k)&&finite(e[k])&&e[k]>=(k==='demand'?0:.01)&&e[k]<=5,'invalid event multiplier');events[q][k]=e[k]}}return{id:s.id,events};});
 const settings={years,scenarios:validated,seeds:[...seeds],parameterHash,scoringHash,engineHash,seatGapLimit,maxWinShare}; const planHash=hash(settings),runs=[];
 for(const scenario of validated)for(const seed of seeds)for(let rotation=0;rotation<8;rotation++)runs.push({id:`${scenario.id}:${seed}:${rotation}`,scenario:scenario.id,seed,rotation,years,events:clone(scenario.events),assignment:seats.map((seat,i)=>({seat,strategy:ids[(i+rotation)%8]})),parameterHash,scoringHash,engineHash,planHash});
 return{settings,planHash,runs};
}
function revenueClassesReconcile(t,catalog){
 const cents=x=>Math.round(x*100);
 const valid=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&Number.isSafeInteger(cents(x))&&Math.abs(x*100-cents(x))<1e-6;
 if(!Array.isArray(catalog)||catalog.length!==11||new Set(catalog.map(b=>b.id)).size!==11||!t?.businesses||!valid(t.ticketRevenueWan)||!valid(t.newBusinessRevenueWan))return false;
 let tickets=0,other=0;
 for(const b of catalog){
  const v=t.businesses[b.id]?.revenueWan;if(!valid(v))return false;
  if(b.revenuePolicy==='ticket_gross')tickets+=cents(v);else other+=cents(v);
 }
 return Number.isSafeInteger(tickets)&&Number.isSafeInteger(other)&&tickets===cents(t.ticketRevenueWan)&&other===cents(t.newBusinessRevenueWan);
}
const revenueCatalog=require('../config/business-catalog.json').businesses;
function revenueReconciles(t,periods){
 if(!revenueClassesReconcile(t,revenueCatalog))return false;
 const total=Object.values(t.businesses).reduce((s,b)=>s+b.revenueWan,0),split=t.ticketRevenueWan+t.newBusinessRevenueWan;
 if(t.quarterRevenueReconciliation===undefined)return Math.abs(split-t.revenueWan)<=.02&&Math.abs(total-t.revenueWan)<=.12;
 const q=t.quarterRevenueReconciliation,cents=x=>Math.round(x*100),isMoney=x=>finite(x)&&Math.abs(x*100-cents(x))<1e-6;
 if(!Array.isArray(q)||q.length!==periods||!isMoney(t.revenueRoundingWan)||!q.every((r,i)=>r.period===i+1&&[r.statementWan,r.businessWan,r.roundingWan].every(isMoney)&&r.statementWan>=0&&r.businessWan>=0&&Math.abs(cents(r.roundingWan))<=6&&cents(r.statementWan)-cents(r.businessWan)===cents(r.roundingWan)))return false;
 const sum=k=>q.reduce((n,r)=>n+cents(r[k]),0);return sum('statementWan')===cents(t.revenueWan)&&sum('businessWan')===cents(total)&&cents(split)===cents(total)&&sum('roundingWan')===cents(t.revenueRoundingWan);
}
function validateResult(run,result){
 check(result&&result.runId===run.id&&['parameterHash','scoringHash','engineHash','planHash'].every(k=>result[k]===run[k]),'run identity/hash mismatch');
 check(result.completedPeriods===run.years*4,'incomplete season');check(Array.isArray(result.teams)&&result.teams.length===8&&new Set(result.teams.map(t=>t.seat)).size===8,'eight unique teams required');
 for(const a of run.assignment){const t=result.teams.find(x=>x.seat===a.seat);check(t&&t.strategy===a.strategy,'assignment mismatch');check(finite(t.score)&&t.score>=0&&t.score<=100&&finite(t.profitWan)&&finite(t.cashWan),'invalid metrics');check(['active','protected','exited'].includes(t.status),'invalid status');check(t.businesses&&Object.keys(t.businesses).length===11&&allBusinessIds.every(k=>Object.hasOwn(t.businesses,k)),'11 businesses including six core required');for(const b of Object.values(t.businesses))check(b&&finite(b.revenueWan)&&b.revenueWan>=0&&finite(b.contributionWan)&&finite(b.servedUnits)&&b.servedUnits>=0,'invalid business metrics');check(t.businesses.fastbus.revenueWan<=t.ticketRevenueWan&&finite(t.ticketRevenueWan)&&t.ticketRevenueWan>=0&&finite(t.newBusinessRevenueWan)&&t.newBusinessRevenueWan>=0&&finite(t.revenueWan)&&t.revenueWan>=0&&revenueReconciles(t,run.years*4),'revenue reconciliation mismatch');check(t.fastbusIncludedInNewBusiness===false,'fastbus revenue duplicate/unknown');}
 return result;
}
function analyze(plan,results){
 const rebuilt=makePlan(plan.settings);check(plan.planHash===rebuilt.planHash&&hash(plan.runs)===hash(rebuilt.runs),'plan changed');check(Array.isArray(results),'results required');
 const byId=new Map;for(const r of results){check(!byId.has(r.runId),'duplicate result');const run=plan.runs.find(x=>x.id===r.runId);check(run,'unexpected run');byId.set(r.runId,validateResult(run,r));}
 const incomplete=plan.runs.filter(x=>!byId.has(x.id)).map(x=>x.id);
 const groups=plan.settings.scenarios.flatMap(s=>plan.settings.seeds.map(seed=>({id:`${s.id}:${seed}`,runs:plan.runs.filter(r=>r.scenario===s.id&&r.seed===seed)})));
 const completeGroups=groups.filter(g=>g.runs.every(r=>byId.has(r.id)));
 const rows=[],wins=Object.fromEntries(ids.map(id=>[id,0]));let noWinner=0;
 for(const g of completeGroups)for(const r of g.runs){const ts=byId.get(r.id).teams;const eligible=ts.filter(t=>t.status!=='exited');const best=Math.max(...eligible.map(t=>rounded(t.score)));const winners=eligible.filter(t=>rounded(t.score)===best);if(!winners.length)noWinner++;for(const t of ts){const win=winners.includes(t)?1/winners.length:0;wins[t.strategy]+=win;rows.push({...t,win,runId:r.id,scenario:r.scenario,seed:r.seed});}}
 const n=completeGroups.length*8;const metrics=ids.map(id=>{const rr=rows.filter(x=>x.strategy===id);return {strategy:id,samples:rr.length,winCredits:rounded(wins[id]),winShare:n?rounded(wins[id]/n*100):null,avgScore:rr.length?rounded(mean(rr.map(x=>x.score))):null,avgProfitWan:rr.length?rounded(mean(rr.map(x=>x.profitWan))):null,exits:rr.filter(x=>x.status==='exited').length,fastbusContributionWan:rr.length?rounded(mean(rr.map(x=>x.businesses.fastbus.contributionWan))):null};});
 const seatMeans=seats.map(seat=>({seat,avgScore:n?rounded(mean(rows.filter(r=>r.seat===seat).map(r=>r.score))):null}));
 // Per-strategy seat deviations prevent opposite biases from cancelling in aggregate.
 const seatGaps=ids.map(strategy=>{const vals=seats.map(seat=>rows.filter(r=>r.seat===seat&&r.strategy===strategy).map(r=>r.score));const av=vals.map(a=>a.length?mean(a):null);return{strategy,gap:n?rounded(Math.max(...av)-Math.min(...av)):null};});
 const issues=[];if(incomplete.length)issues.push('INCOMPLETE_MATRIX');if(noWinner)issues.push('NO_ELIGIBLE_WINNER');if(n){if(seatGaps.some(x=>x.gap>plan.settings.seatGapLimit))issues.push('SEAT_SENSITIVITY');if(metrics.some(x=>x.winShare>plan.settings.maxWinShare*100))issues.push('WIN_CONCENTRATION');if(metrics.some(x=>x.winCredits===0))issues.push('NO_OBSERVED_WIN_PATH');}
 const byScenario=plan.settings.scenarios.map(s=>({scenario:s.id,completedRuns:completeGroups.filter(g=>g.runs[0].scenario===s.id).length*8,wins:Object.fromEntries(ids.map(id=>[id,rounded(rows.filter(r=>r.scenario===s.id&&r.strategy===id).reduce((a,b)=>a+b.win,0))]))}));
 return{planHash:plan.planHash,plannedRuns:plan.runs.length,receivedRuns:results.length,balancedRuns:n,incomplete,metrics,seatMeans,seatGaps,byScenario,noWinner,issues,status:incomplete.length?'INCOMPLETE':issues.length?'REVIEW_REQUIRED':'SCREEN_PASS',warning:'Screen only; no claim of Nash equilibrium, causal strategy superiority, calibrated demand or production acceptance. Seed only changes outcomes if engine adapter actually consumes it. Evidence provenance requires independent review.'};
}
async function replay(plan,adapter){check(typeof adapter==='function','real engine adapter required');const results=[],failures=[];for(const run of plan.runs){try{const r=await adapter(clone(run));results.push(validateResult(run,r));}catch(e){failures.push({runId:run.id,error:String(e.message||e)});}}return{results,failures,report:analyze(plan,results)};}
module.exports={makePlan,validateResult,analyze,replay,ids,seats,core};
