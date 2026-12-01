'use strict';
// Isolated 2x2 experiment: explicit V2/V3 decision profile x explicit fastbus teaching trial.
// Uses the real governance engine; not a production parameter update or fairness approval.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const P=require('./calibration-rc8'),R=require('./fastbus-fairness-factorial-v5'),U=require('./fastbus-unit-combined-v5');
const S=require('../src/strategy-league'),L=require('../src/league'),F=require('../src/fairness-v5'),C=require('../src/championship'),E=require('../src/fastbus-paired-evidence-v5');
const profiles=Object.freeze(['cost-pressure','demand-expansion','prolonged-contraction']);
const decisions=Object.freeze(['unit-contribution-v2','unit-service-v3']);
const arms=Object.freeze(['v2Control','v2Trial','v3Control','v3Trial']);
const money=n=>Math.round(n*100)/100;
const fields=['profitWan','cashWan','score','fastbusRevenueWan','fastbusContributionWan','servedUnits'];
function contrast(rows){
 const keys=Object.keys(rows||{});if(keys.length!==4||!arms.every(k=>Object.hasOwn(rows,k)))throw Error('four arms required');
 const byArm=Object.fromEntries(arms.map(k=>{
  const ts=rows[k];if(!Array.isArray(ts)||ts.length!==8||new Set(ts.map(t=>t.seat)).size!==8||!F.ids.every(id=>ts.filter(t=>t.strategy===id).length===1)||!F.seats.every(id=>ts.some(t=>t.seat===id))||ts.some(t=>!fields.every(f=>Number.isFinite(t[f]))||t.fastbusRevenueWan<0||t.servedUnits<0||!['active','protected','exited'].includes(t.status)))throw Error('invalid arm metrics');
  return [k,Object.fromEntries(ts.map(t=>[t.strategy,t]))];
 }));
 const out=F.ids.map(strategy=>{
  const a=byArm.v2Control[strategy],b=byArm.v2Trial[strategy],c=byArm.v3Control[strategy],d=byArm.v3Trial[strategy];
  if(![b,c,d].every(t=>t.seat===a.seat))throw Error('seat assignment differs');
  const diff=(x,y)=>Object.fromEntries(fields.map(f=>[f,money(y[f]-x[f])]));
  return {strategy,seat:a.seat,v2TrialEffect:diff(a,b),v3TrialEffect:diff(c,d),profileEffectWithoutTrial:diff(a,c),profileEffectWithTrial:diff(b,d),interaction:Object.fromEntries(fields.map(f=>[f,money((d[f]-c[f])-(b[f]-a[f]))]))};
 });
 const winnerByArm=Object.fromEntries(arms.map(k=>{
  const eligible=rows[k].filter(t=>t.status!=='exited'),best=Math.max(...eligible.map(t=>money(t.score)));
  return [k,eligible.filter(t=>money(t.score)===best).map(t=>t.strategy)];
 }));
 return {contrasts:out,winnerByArm,scope:'descriptive paired differences; not a causal estimate or fairness pass'};
}
function experiment(profile,decision){
 if(!profiles.includes(profile)||!decisions.includes(decision))throw Error('unknown experiment basis');
 const p=P.profiles[profile],config=P.strategyConfig(profile);
 config.lineMarketPolicy=structuredClone(R.variantConfig('combined').lineMarketPolicy);
 config.strategyDecisionProfile=decision;
 return {config,events:structuredClone(p.events),periods:p.years*4};
}
function engineHash(){const root=path.resolve(__dirname,'../src'),h=crypto.createHash('sha256');for(const f of fs.readdirSync(root).sort())if(f.endsWith('.js'))h.update(f).update(fs.readFileSync(path.join(root,f)));return h.digest('hex');}
function execute(profile,rotation){
 if(!Number.isSafeInteger(rotation)||rotation<0||rotation>7)throw Error('rotation 0..7 required');
 const a=experiment(profile,decisions[0]),b=experiment(profile,decisions[1]),strip=x=>{const v=structuredClone(x);delete v.config.strategyDecisionProfile;return v;};
 if(L.hash(strip(a))!==L.hash(strip(b)))throw Error('non-profile basis differs');
 const h=engineHash(),scoreHash=L.hash(C.policy()),modes=F.ids.map((_,i)=>F.ids[(i+rotation)%8]),metrics={},pairs={},provenance={};
 for(const [tag,opts] of [['v2',a],['v3',b]]){
  const original=L.hash(opts),parameterHash=L.initial(opts.config).parameterHash,plan=F.makePlan({years:opts.periods/4,scenarios:[{id:profile,events:opts.events}],seeds:[17],parameterHash,scoringHash:scoreHash,engineHash:h}),run=plan.runs[rotation];
  const play=trial=>S.run({...opts,modes,captureFairness:true,captureFastbusDiagnostics:true,...(trial?{fastbusTrial:U.trial}:{})});
  const control=play(false),candidate=play(true);
  if(L.hash(opts)!==original)throw Error('input mutated');
  for(const [suffix,x] of [['Control',control],['Trial',candidate]]){
   const e=x.finalEvidence;
   F.validateResult(run,{runId:run.id,planHash:run.planHash,engineHash:h,parameterHash:e.parameterHash,scoringHash:e.scoringHash,completedPeriods:x.periods,teams:e.teams});
   if(x.cumulativeThrough!==opts.periods||x.records.length!==opts.periods||x.records.some(q=>!Array.isArray(q.pools)||q.pools.length!==8||new Set(q.pools.map(p=>p.poolId)).size!==8||q.pools.some(p=>p.gross!==p.external+p.served+p.unmet)||q.teams.some(t=>t.closeStatus!=='reconciled')))throw Error('quarter source mismatch');
   const arm=tag+suffix;
   metrics[arm]=e.teams.map(t=>({seat:t.seat,strategy:t.strategy,status:t.status,profitWan:t.profitWan,cashWan:t.cashWan,score:t.score,fastbusRevenueWan:t.businesses.fastbus.revenueWan,fastbusContributionWan:t.businesses.fastbus.contributionWan,servedUnits:t.businesses.fastbus.servedUnits}));
   provenance[arm]={parameterHash:e.parameterHash,scoringHash:e.scoringHash,planHash:run.planHash,runId:run.id,completedPeriods:x.periods};
  }
  pairs[tag]=E.review({control,candidate,modes,trial:U.trial,periods:opts.periods});
 }
 return {profile,rotation,periods:a.periods,engineHash:h,decisionProfiles:decisions,trial:U.trial,metrics,pairs,provenance,...contrast(metrics),status:'REVIEW_REQUIRED',notice:'One deterministic seat rotation. All eight strategies are observed; expand all eight rotations only after checking viability. No default, scoring, market or actual industry parameter changes.'};
}
if(require.main===module){const [profile,rotation,out,...extra]=process.argv.slice(2);if(!profiles.includes(profile)||!/^([0-7])$/.test(rotation??'')||!out?.endsWith('.json')||fs.existsSync(out)||extra.length)throw Error('profile rotation(0..7) NEW.json required');const x=execute(profile,Number(rotation));fs.writeFileSync(out,JSON.stringify(x,null,2),{flag:'wx'});console.log(JSON.stringify(x));}
module.exports={contrast,experiment,execute,profiles,decisions};
