'use strict';
// Read-only evidence accounting. A seed label is not an independent experiment.
const fs=require('node:fs');
const {createHash}=require('node:crypto');
function canonical(x){
 if(Array.isArray(x))return x.map(canonical);
 if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));
 return x;
}
const fingerprint=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
// Current quarter engine treats absent event multipliers as 1. Canonicalize only
// the five supported multipliers, and refuse ambiguous quarter-key spellings.
function effectiveEvents(events){
 const normalized={};
 for(const [q,e] of Object.entries(events)){
  if(!/^[1-9][0-9]*$/.test(q)||String(Number(q))!==q)throw Error('noncanonical event quarter: '+q);
  const row={};
  for(const [k,v] of Object.entries(e)){
   if(!['demand','diesel','gasoline','electric','operatingCost'].includes(k)||typeof v!=='number'||!Number.isFinite(v))throw Error('invalid event multiplier');
   if(v!==1)row[k]=v;
  }
  if(Object.keys(row).length)normalized[q]=row;
 }
 return normalized;
}
function scenarioIdentity({years,events,parameterHash,scoringHash,engineHash}){
 return {years,events:canonical(effectiveEvents(events)),parameterHash,scoringHash,engineHash};
}
function coverage(documents,analyze){
 if(!Array.isArray(documents)||!documents.length||typeof analyze!=='function')throw Error('documents and fairness validator required');
 const unique=new Map(),blocks=new Map(),versions=new Map();let received=0,duplicates=0;
 for(const doc of documents){
  const groups=Array.isArray(doc.groups)?doc.groups:[doc];
  if(!groups.length)throw Error('empty evidence groups');
  for(const g of groups){
   if(!g||!g.plan||!Array.isArray(g.results))throw Error('missing plan/results');
   // Recompute using the authoritative validator; never trust a persisted report status.
   analyze(g.plan,g.results);
   const planned=new Map();
   for(const run of g.plan.runs){
    const identity=scenarioIdentity(run);
    const blockId=fingerprint(identity);
    if(!blocks.has(blockId))blocks.set(blockId,{...identity,rotations:new Set(),runs:0});
    if(!versions.has(run.engineHash))versions.set(run.engineHash,{uniqueRuns:0,completeRotationBlocks:0});
    planned.set(run.id,{run,identity,blockId});
   }
   for(const result of g.results){
    const entry=planned.get(result.runId);if(!entry)throw Error('unknown run');
    const {run,identity,blockId}=entry;
    received++;
    const runId=fingerprint({...identity,assignment:run.assignment});
    const outcome=fingerprint({completedPeriods:result.completedPeriods,teams:[...result.teams].sort((a,b)=>a.seat.localeCompare(b.seat))});
    const previous=unique.get(runId);
    if(previous){if(previous!==outcome)throw Error('conflicting outcome for deterministic experiment '+runId);duplicates++;continue;}
    unique.set(runId,outcome);
    const b=blocks.get(blockId);b.rotations.add(run.rotation);b.runs++;
    versions.get(run.engineHash).uniqueRuns++;
   }
  }
 }
 let completeRotationBlocks=0;const details=[];
 for(const [id,b] of blocks){
  const rotations=[...b.rotations].sort((a,b)=>a-b),complete=b.runs===8&&rotations.join(',')==='0,1,2,3,4,5,6,7';
  if(complete){completeRotationBlocks++;versions.get(b.engineHash).completeRotationBlocks++;}
  details.push({id,years:b.years,engineHash:b.engineHash,parameterHash:b.parameterHash,scoringHash:b.scoringHash,rotations,uniqueRuns:b.runs,complete});
 }
 return {scope:'deterministic evidence accounting only; no seed independence, fairness approval, or production calibration claim',received,duplicates,uniqueRuns:unique.size,completeRotationBlocks,balancedUniqueRuns:completeRotationBlocks*8,versions:Object.fromEntries(versions),blocks:details};
}
if(require.main===module){
 const paths=process.argv.slice(2);if(!paths.length)throw Error('Usage: node tools/aud22-evidence-coverage.js EVIDENCE.json [EVIDENCE.json ...]');
 const {analyze}=require('../src/fairness-v5');
 console.log(JSON.stringify(coverage(paths.map(p=>JSON.parse(fs.readFileSync(p,'utf8'))),analyze),null,2));
}
module.exports={coverage,effectiveEvents,scenarioIdentity};
