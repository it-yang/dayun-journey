'use strict';
// Teaching-only 2x2 controlled experiment; no live season or default configuration mutation.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const R=require('./calibration-rc8'),L=require('../src/league'),S=require('../src/strategy-league'),F=require('../src/fairness-v5'),C=require('../src/championship');
const {summarizeTeams}=require('./fastbus-loss-diagnostics-v5');
const variants=Object.freeze(['baseline','corridor','margin','combined','anchored']);
function variantConfig(id){
 if(!variants.includes(id))throw Error('unknown variant');
 const c=R.strategyConfig('cost-pressure');
 if(id==='corridor'||id==='combined'||id==='anchored')c.lineMarketPolicy=structuredClone(R.localConfig().lineMarketPolicy);
 if(id==='margin'||id==='combined')c.strategyDecisionProfile='margin-aware-v1';
 if(id==='anchored')c.strategyDecisionProfile='anchored-price-v2';
 return c;
}
function engineHash(){const root=path.resolve(__dirname,'../src'),h=crypto.createHash('sha256');for(const f of fs.readdirSync(root).sort())if(f.endsWith('.js'))h.update(f).update(fs.readFileSync(path.join(root,f)));return h.digest('hex');}
function execute(id){
 const config=variantConfig(id),events=R.profiles['cost-pressure'].events;
 const plan=F.makePlan({years:5,scenarios:[{id,events}],seeds:[17],parameterHash:L.initial(config).parameterHash,scoringHash:L.hash(C.policy()),engineHash:engineHash()});
 const results=[],failures=[],fastbusByRun=[];
 for(const run of plan.runs)try{
  const x=S.run({config,periods:20,events:run.events,modes:run.assignment.map(a=>a.strategy),captureFairness:true,captureFastbusDiagnostics:true}),e=x.finalEvidence;
  if(e.parameterHash!==run.parameterHash||e.scoringHash!==run.scoringHash)throw Error('actual parameter/scoring hash mismatch');
  for(const h of x.records){for(const p of h.pools)if(p.gross!==p.external+p.served+p.unmet)throw Error('market conservation');for(const t of h.teams)if(t.closeStatus!=='reconciled')throw Error('financial close');}
  const result={runId:run.id,parameterHash:e.parameterHash,scoringHash:e.scoringHash,engineHash:run.engineHash,planHash:run.planHash,completedPeriods:x.periods,teams:e.teams};
  const teams=summarizeTeams(x);
  results.push(F.validateResult(run,result));
  fastbusByRun.push({runId:run.id,teams});
 }catch(e){failures.push({runId:run.id,error:String(e.message||e)});}
 const report=F.analyze(plan,results);
 return {variant:id,plan,results,failures,report,fastbusByRun,scope:'synthetic corridor configuration bundle and cost-leadership decision profile; no actual industry data; not random seed evidence'};
}
if(require.main===module){const [id,out]=process.argv.slice(2);if(!out||!out.endsWith('.json'))throw Error('variant NEW.json required');if(fs.existsSync(out))throw Error('refusing overwrite');const x=execute(id);fs.writeFileSync(out,JSON.stringify(x,null,2),{flag:'wx'});console.log(JSON.stringify({variant:id,planned:x.plan.runs.length,completed:x.results.length,report:x.report,failures:x.failures},null,2));if(x.failures.length||x.report.status==='INCOMPLETE')process.exitCode=1;}
module.exports={variants,variantConfig,execute};
