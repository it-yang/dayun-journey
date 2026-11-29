'use strict';
// Run independent, deterministic complete seat rotations; do not pool scores across parameter sets.
const fs=require('node:fs'),R=require('./calibration-rc8'),F=require('../src/fairness-v5');
const DEFAULTS=['cost-pressure','demand-expansion','prolonged-contraction'];
function runMatrix({profiles=DEFAULTS,rotations=[0,1,2,3,4,5,6,7],run=R.strategyRun}={}){
 if(!Array.isArray(profiles)||!profiles.length||new Set(profiles).size!==profiles.length||profiles.some(x=>!Object.hasOwn(R.profiles,x)))throw Error('invalid profiles');
 if(!Array.isArray(rotations)||!rotations.length||new Set(rotations).size!==rotations.length||rotations.some(x=>!Number.isInteger(x)||x<0||x>7))throw Error('invalid rotations');
 const groups=[];
 for(const id of profiles){
  let plan=null;const results=[],failures=[];
  for(const rotation of rotations)try{
   const v=run(id,rotation);
   if(!v.plan||!v.result||v.plan.settings.years!==R.profiles[id].years||v.plan.settings.scenarios.length!==1||v.plan.settings.scenarios[0].id!==id||v.plan.runs.length!==8)throw Error('unexpected scenario plan');
   if(plan&&plan.planHash!==v.plan.planHash)throw Error('plan changed across rotations');
   const expected=v.plan.runs[rotation];F.validateResult(expected,v.result);
   if(!plan)plan=v.plan;results.push(v.result);
  }catch(e){failures.push({rotation,error:String(e.message||e)});}
  const report=plan?F.analyze(plan,results):null;
  groups.push({id,years:R.profiles[id].years,plan,results,failures,report});
 }
 const completed=groups.reduce((n,g)=>n+g.results.length,0),balanced=groups.reduce((n,g)=>n+(g.report?.balancedRuns??0),0),planned=groups.length*8;
 return {scope:'deterministic teaching scenarios; seed is a label, not stochastic evidence',planned,completed,balanced,groups,status:completed!==planned||groups.some(g=>g.failures.length||g.report?.status==='INCOMPLETE')?'INCOMPLETE':groups.some(g=>g.report?.status!=='SCREEN_PASS')?'REVIEW_REQUIRED':'SCREEN_PASS',notice:'No production calibration or score changes; never pool scores across different season lengths or parameter hashes.'};
}
if(require.main===module){
 const args=process.argv.slice(2);if(args.length!==1||!args[0].endsWith('.json'))throw Error('Usage: node tools/fairness-multiscenario-v5.js NEW_OUTPUT.json');
 if(fs.existsSync(args[0]))throw Error('refusing to overwrite prior evidence');
 const result=runMatrix();fs.writeFileSync(args[0],JSON.stringify(result,null,2),{flag:'wx'});console.log(JSON.stringify({planned:result.planned,completed:result.completed,balanced:result.balanced,status:result.status,groups:result.groups.map(g=>({id:g.id,status:g.report?.status??'INCOMPLETE',issues:g.report?.issues??[],failures:g.failures}))}));if(result.status!=='SCREEN_PASS')process.exitCode=1;
}
module.exports={runMatrix,DEFAULTS};
