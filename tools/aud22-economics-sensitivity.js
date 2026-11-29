'use strict';
// Isolated teaching sensitivity, never changes production config or score policy.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const R=require('./calibration-rc8'),L=require('../src/league'),S=require('../src/strategy-league'),C=require('../src/championship');
const [kind,out]=process.argv.slice(2);a.ok(out);fs.mkdirSync(path.dirname(out),{recursive:true});
const write=x=>fs.writeFileSync(out,JSON.stringify(x,null,2));
if(kind==='fastbus'){
 const rows=R.sweep();a.equal(rows.length,108);
 const cases=[false,true].map(local=>{const r=rows.filter(x=>x.local===local);const best=[...r].sort((a,b)=>b.contributionWan-a.contributionWan).slice(0,5);return {corridor:local?'synthetic-local-35km':'reference-corridor',cases:r.length,positive:r.filter(x=>x.contributionWan>0).length,zero:r.filter(x=>x.contributionWan===0).length,negative:r.filter(x=>x.contributionWan<0).length,best};});
 write({kind,scope:'one-quarter isolated controlled teaching sensitivity; existing shared demand, no market inflation; not calibrated field data',rows,cases});console.log(JSON.stringify({kind,caseCount:rows.length,cases}));
}else{
 a.ok(['margin-aware','demand-expansion','prolonged-contraction'].includes(kind));
 const reference=R.strategyConfig(kind),profile=R.profiles[kind],baseHash=L.hash(reference),scoringHash=L.hash(C.policy()),rows=[];
 for(const [id,costMultiplier,marketingMultiplier] of [['reference',1,1],['service-cost-2x',2,1],['marketing-strength-half',1,.5],['combined',2,.5]]){
  const config=structuredClone(reference);config.customerAssetPolicy.commercial.serviceCostWan*=costMultiplier;config.customerAssetPolicy.commercial.marketingStrength*=marketingMultiplier;
  const modes=require('../src/fairness-v5').ids;
  const r=S.run({config,periods:profile.years*4,events:profile.events,modes,captureFairness:true}),e=r.finalEvidence;
  a.equal(r.periods,profile.years*4);a.equal(e.parameterHash,L.initial(config).parameterHash);a.equal(e.scoringHash,scoringHash);
  for(const h of r.records){for(const p of h.pools)a.equal(p.gross,p.external+p.served+p.unmet);for(const t of h.teams)a.equal(t.closeStatus,'reconciled');}
  const teams=e.teams.map(t=>({strategy:t.strategy,score:t.score,profitWan:t.profitWan,fastbusContributionWan:t.businesses.fastbus.contributionWan}));
  const best=Math.max(...teams.map(t=>t.score));rows.push({id,costMultiplier,marketingMultiplier,parameterHash:e.parameterHash,scoringHash:e.scoringHash,winners:teams.filter(t=>t.score===best).map(t=>t.strategy),teams});
  a.equal(L.hash(reference),baseHash);write({kind,scope:'single fixed seat order per variant; screening only, no balanced fairness claim or calibrated parameters',rows});console.log(JSON.stringify(rows.at(-1)));
 }
}
