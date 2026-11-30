'use strict';
// Read-only deterministic fairness screening, grouped by actual events and frozen engine/parameter/scoring hashes.
const F=require('../src/fairness-v5'),{coverage,effectiveEvents}=require('./aud22-evidence-coverage');
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
function diagnose(documents,{seatGapLimit=.5,maxWinShare=.65}={}){
 const counts=coverage(documents,F.analyze),blocks=new Map();
 for(const doc of documents)for(const g of Array.isArray(doc.groups)?doc.groups:[doc]){
  const plans=new Map();
  for(const r of g.plan.runs){
   const settings={years:r.years,events:canonical(effectiveEvents(r.events)),parameterHash:r.parameterHash,scoringHash:r.scoringHash,engineHash:r.engineHash},key=JSON.stringify(settings);
   if(!blocks.has(key))blocks.set(key,{settings,results:new Map()});
   plans.set(r.id,{run:r,block:blocks.get(key)});
  }
  for(const result of g.results){
   const {run:r,block:b}=plans.get(result.runId);if(!b.results.has(r.rotation))b.results.set(r.rotation,result);
  }
 }
 const reports=[...blocks.values()].map(b=>{
  const {events,...settings}=b.settings,plan=F.makePlan({...settings,scenarios:[{id:'canonical-block',events}],seeds:[0],seatGapLimit,maxWinShare});
  const results=[...b.results].map(([rotation,r])=>({...r,runId:plan.runs[rotation].id,planHash:plan.planHash}));
  const report=F.analyze(plan,results),fastbus=report.metrics.filter(m=>m.fastbusContributionWan!==null&&m.fastbusContributionWan<0).map(m=>m.strategy);
  return {settings:b.settings,completedRotations:results.length,report,negativeFastbusStrategies:fastbus,status:report.status==='INCOMPLETE'?'INCOMPLETE':report.status!=='SCREEN_PASS'||fastbus.length?'REVIEW_REQUIRED':'SCREEN_PASS'};
 });
 return {counts,thresholds:{seatGapLimit,maxWinShare},reports,status:!reports.length||reports.some(x=>x.status==='INCOMPLETE')?'INCOMPLETE':reports.some(x=>x.status!=='SCREEN_PASS')?'REVIEW_REQUIRED':'SCREEN_PASS',notice:'A unique deterministic scenario with eight seat rotations is one block, not eight random experiments. Negative fastbus contributions are separately flagged. No scoring modification or production approval.'};
}
if(require.main===module){const fs=require('node:fs'),paths=process.argv.slice(2);if(!paths.length)throw Error('Supply fairness evidence documents');const v=diagnose(paths.map(p=>JSON.parse(fs.readFileSync(p,'utf8'))));console.log(JSON.stringify(v,null,2));if(v.status!=='SCREEN_PASS')process.exitCode=1;}
module.exports={diagnose};
