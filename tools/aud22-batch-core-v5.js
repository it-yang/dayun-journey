'use strict';
function batch({plan,start,count,read,write,execute,validate}){
 if(!Array.isArray(plan?.runs)||!Number.isInteger(start)||!Number.isInteger(count)||start<0||count<1||start+count>plan.runs.length||[read,write,execute,validate].some(x=>typeof x!=='function'))throw Error('invalid batch');
 const result={executed:0,reused:0,failures:[]};
 for(let i=start;i<start+count;i++){
  const run=plan.runs[i],existing=read(i);
  // Invalid saved evidence is a hard error, not something to silently replace.
  if(existing!==null){validate(run,existing);result.reused++;continue;}
  try{const value=validate(run,execute(run));write(i,value);result.executed++;}
  catch(e){result.failures.push({index:i,runId:run.id,error:String(e.message||e)});}
 }
 return result;
}
function verifySeason(run,x){
 if(x?.source!=='isolated-governance-teaching-experiment'||x.periods!==run.years*4||x.cumulativeThrough!==run.years*4||!Array.isArray(x.records)||x.records.length!==run.years*4||JSON.stringify(x.modes)!==JSON.stringify(run.assignment.map(a=>a.strategy)))throw Error('actual season identity or length mismatch');
 for(const [i,h] of x.records.entries()){
  if(h.period!==i+1||!Array.isArray(h.teams)||h.teams.length!==8||new Set(h.teams.map(t=>t.teamId)).size!==8||h.teams.some(t=>!/^T[1-8]$/.test(t.teamId)||t.closeStatus!=='reconciled')||!Array.isArray(h.pools)||h.pools.length!==8||new Set(h.pools.map(p=>p.poolId)).size!==8||h.pools.some(p=>![p.gross,p.external,p.served,p.unmet].every(n=>Number.isSafeInteger(n)&&n>=0)||p.gross!==p.external+p.served+p.unmet))throw Error('quarter market or financial evidence mismatch '+(i+1));
 }
 const e=x.finalEvidence;
 if(e?.parameterHash!==run.parameterHash||e.scoringHash!==run.scoringHash)throw Error('actual parameter/scoring hash mismatch');
 return {runId:run.id,parameterHash:e.parameterHash,scoringHash:e.scoringHash,engineHash:run.engineHash,planHash:run.planHash,completedPeriods:x.periods,teams:e.teams};
}
module.exports={batch,verifySeason};
