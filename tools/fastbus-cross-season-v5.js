'use strict';
// Independent deterministic paired scenario screen, no production score/parameter changes.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),R=require('./calibration-rc8'),L=require('../src/league'),S=require('../src/strategy-league'),F=require('../src/fairness-v5'),C=require('../src/championship');
const profiles=Object.freeze(['cost-pressure','demand-expansion','prolonged-contraction']),variants=Object.freeze(['baseline','combined']);
function configuration(profile,variant){
 if(!profiles.includes(profile)||!variants.includes(variant))throw Error('unknown screen profile or variant');
 const c=R.strategyConfig(profile);
 if(variant==='combined'){c.lineMarketPolicy=structuredClone(R.localConfig().lineMarketPolicy);c.strategyDecisionProfile='margin-aware-v1';}
 return c;
}
function engineHash(){const root=path.resolve(__dirname,'../src'),h=crypto.createHash('sha256');for(const f of fs.readdirSync(root).sort())if(f.endsWith('.js'))h.update(f).update(fs.readFileSync(path.join(root,f)));return h.digest('hex');}
function execute(profile,variant){
 const c=configuration(profile,variant),years=R.profiles[profile].years;
 const plan=F.makePlan({years,scenarios:[{id:profile+'-'+variant,events:R.profiles[profile].events}],seeds:[17],parameterHash:L.initial(c).parameterHash,scoringHash:L.hash(C.policy()),engineHash:engineHash()});
 const results=[],failures=[];let leagueQuarters=0,companyQuarters=0;
 for(const run of plan.runs)try{
  const x=S.run({config:c,periods:years*4,events:run.events,modes:run.assignment.map(a=>a.strategy),captureFairness:true}),e=x.finalEvidence;
  if(e.parameterHash!==run.parameterHash||e.scoringHash!==run.scoringHash||x.records.length!==years*4)throw Error('actual identity/period mismatch');
  for(const h of x.records){if(h.teams.length!==8)throw Error('team coverage');for(const p of h.pools)if(p.gross!==p.external+p.served+p.unmet)throw Error('market conservation');for(const t of h.teams)if(t.closeStatus!=='reconciled')throw Error('financial close');}
  results.push(F.validateResult(run,{runId:run.id,parameterHash:e.parameterHash,scoringHash:e.scoringHash,engineHash:run.engineHash,planHash:run.planHash,completedPeriods:x.periods,teams:e.teams}));leagueQuarters+=x.periods;companyQuarters+=x.periods*8;
 }catch(e){failures.push({runId:run.id,error:String(e.message||e)});}
 const report=F.analyze(plan,results),metrics=report.metrics;
 return {profile,variant,years,plan,results,failures,report,leagueQuarters,companyQuarters,fastbus:{positiveMeanStrategies:metrics.filter(m=>m.fastbusContributionWan>0).map(m=>m.strategy),allNegative:report.balancedRuns===8&&metrics.every(m=>m.fastbusContributionWan<0)},notice:'Paired within identical scenario and years; no pooled championship score across scenarios. Synthetic corridor + margin-aware profile is a bundle, not a causal attribution. No industry data or actual randomness.'};
}
if(require.main===module){const [profile,variant,out]=process.argv.slice(2);if(!out?.endsWith('.json')||fs.existsSync(out))throw Error('provide new output JSON');const x=execute(profile,variant);fs.writeFileSync(out,JSON.stringify(x,null,2),{flag:'wx'});console.log(JSON.stringify({profile,variant,years:x.years,leagueQuarters:x.leagueQuarters,companyQuarters:x.companyQuarters,completed:x.results.length,fastbus:x.fastbus,report:x.report,failures:x.failures},null,2));if(x.failures.length||x.report.status==='INCOMPLETE')process.exitCode=1;}
module.exports={configuration,execute,profiles,variants};
