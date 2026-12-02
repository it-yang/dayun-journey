'use strict';
// Controlled teaching sensitivity only. No production parameter or score edits.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const R=require('./calibration-rc8'),B=require('./fastbus-fairness-factorial-v5'),L=require('../src/league'),S=require('../src/strategy-league'),F=require('../src/fairness-v5'),C=require('../src/championship');
const variants=['control','service-cost-high','marketing-effect-zero'];
function configuration(id){
 if(!variants.includes(id))throw Error('unknown sensitivity');
 const c=B.variantConfig('combined');
 if(id==='service-cost-high')c.customerAssetPolicy.commercial.serviceCostWan=1000;
 if(id==='marketing-effect-zero')c.customerAssetPolicy.commercial.marketingStrength=0;
 return c;
}
function engineHash(){const root=path.resolve(__dirname,'../src'),h=crypto.createHash('sha256');for(const f of fs.readdirSync(root).sort())if(f.endsWith('.js'))h.update(f).update(fs.readFileSync(path.join(root,f)));return h.digest('hex');}
function execute(id){
 const config=configuration(id),events=R.profiles['cost-pressure'].events;
 const plan=F.makePlan({years:5,scenarios:[{id,events}],seeds:[17],parameterHash:L.initial(config).parameterHash,scoringHash:L.hash(C.policy()),engineHash:engineHash()});
 const results=[],failures=[];
 for(const run of plan.runs)try{
  const x=S.run({config,periods:20,events:run.events,modes:run.assignment.map(a=>a.strategy),captureFairness:true}),e=x.finalEvidence;
  if(e.parameterHash!==run.parameterHash||e.scoringHash!==run.scoringHash||x.records.length!==20)throw Error('experiment identity mismatch');
  for(const h of x.records){if(h.teams.length!==8)throw Error('team coverage');for(const p of h.pools)if(p.gross!==p.external+p.served+p.unmet)throw Error('market conservation');for(const t of h.teams)if(t.closeStatus!=='reconciled')throw Error('financial close');}
  results.push(F.validateResult(run,{runId:run.id,parameterHash:e.parameterHash,scoringHash:e.scoringHash,engineHash:run.engineHash,planHash:run.planHash,completedPeriods:x.periods,teams:e.teams}));
 }catch(e){failures.push({runId:run.id,error:String(e.message||e)});}
 return {variant:id,commercial:config.customerAssetPolicy.commercial,plan,results,failures,report:F.analyze(plan,results),scope:'same five-year scenario, one commercial coefficient changed per treatment; deterministic seat rotations, not independent random samples or production calibration'};
}
if(require.main===module){const [id,out]=process.argv.slice(2);if(!out?.endsWith('.json')||fs.existsSync(out))throw Error('new JSON required');const x=execute(id);fs.writeFileSync(out,JSON.stringify(x,null,2),{flag:'wx'});console.log(JSON.stringify({variant:id,commercial:x.commercial,completed:x.results.length,report:x.report,failures:x.failures},null,2));if(x.failures.length||x.report.status==='INCOMPLETE')process.exitCode=1;}
module.exports={configuration,execute,variants};
