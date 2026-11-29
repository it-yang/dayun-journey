'use strict';
// Runs the existing RC8 profile and actual strategy governance adapter, without modifying weights.
const fs=require('node:fs'),path=require('node:path'),F=require('../src/fairness-v5'),R=require('./calibration-rc8');
const [id,out]=process.argv.slice(2);if(!['margin-aware','demand-expansion','prolonged-contraction'].includes(id)||!out)throw Error('profile and output required');
fs.mkdirSync(path.dirname(out),{recursive:true});const results=[],failures=[];let plan;
for(let rotation=0;rotation<8;rotation++){
 try{const v=R.strategyRun(id,rotation);if(plan&&v.plan.planHash!==plan.planHash)throw Error('plan hash changed');plan=v.plan;results.push(v.result);console.log(id,rotation,'PASS',JSON.stringify(v.result.teams.map(t=>[t.strategy,t.score])));}
 catch(e){failures.push({rotation,error:String(e.stack||e)});console.error(id,rotation,'FAIL',e.message);}
 fs.writeFileSync(out,JSON.stringify({id,plan,results,failures,scope:'deterministic teaching profiles, one seed label, no scoring changes'},null,2));
}
if(!plan)throw Error('no validated plan');const report=F.analyze(plan,results);fs.writeFileSync(out,JSON.stringify({id,plan,results,failures,report,scope:'deterministic teaching profile, full eight seat rotations; warning flags are outcomes, not test failures'},null,2));console.log(JSON.stringify(report));if(failures.length||report.balancedRuns!==8)process.exitCode=1;
