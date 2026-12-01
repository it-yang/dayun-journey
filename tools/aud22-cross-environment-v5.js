'use strict';
// Isolated replay only: hold every other strategy and engine rule fixed.
// One selected strategy decision field is replaced after the original AI proposal
// is accepted, through normal governance edit/approval/settlement.
const fs=require('node:fs'),G=require('../src/governance'),A=require('../src/advisors'),L=require('../src/league'),C=require('../src/championship'),B=require('./aud22-batch-run-v5');
const variants=['control','unit-contribution'];
const round=x=>Math.round(x*100)/100;
const target='cost-leadership';
const originalIdentity=['4e5b570a289b5efc2d2e921d1d327783d8f6834f4be9edd2300b990b02862e5d','27ab95f769dab092b7818f1cf72f097245f4250db045f4fb82a42e5ce104d822','9cd1ad46eab815b112c261fc96fee23ff709165f786e67c56f76b846ff7cf2d4','829bb6de9ba6a0750c6684b6d0aca209bf40687cdc0a15b2bd5f312001d870ed','40227826aac4a92ece245f52bbff45b90537d74eb9cc0b8e6019f8e6ec7f3d37'];
const references={"112":{"scenario":"d80-f120-e125","metrics":{"balanced":[44.29,29413.67,-1922.36],"cost-leadership":[0,22873.83,-2177.84],"service-differentiation":[100,39690.31,-1478.41],"scale-expansion":[27.14,29279.27,-1835.91],"innovation":[55.71,31477.64,-2326.05],"focused":[71.43,34448.15,-1157.52],"asset-light":[15.72,26631.92,-1710.16],"adaptive-ai":[85.71,34739.75,-1034.91]}},"240":{"scenario":"d120-f90-e80","metrics":{"balanced":[40,30677.18,-1656.23],"cost-leadership":[0,24410.36,-1927.27],"service-differentiation":[98.57,41087.69,-1242.76],"scale-expansion":[28.57,30650.8,-1679.46],"innovation":[54.28,32611.04,-2041.42],"focused":[71.43,35725.92,-944.03],"asset-light":[20,29287.16,-1495.5],"adaptive-ai":[87.14,37752.6,-741.68]}},"352":{"scenario":"d120-f120-e125","metrics":{"balanced":[39.29,30232.98,-1747.32],"cost-leadership":[0,23943.23,-2016.49],"service-differentiation":[98.57,40639.2,-1331.89],"scale-expansion":[28.57,30193.03,-1776.21],"innovation":[54.28,32142.24,-2159.15],"focused":[71.43,35338.17,-1002.71],"asset-light":[20.72,28940.29,-1567.17],"adaptive-ai":[87.14,37382.32,-790.3]}}};
// Own last closed direct contribution per assigned vehicle, no private rival data.
// Relative weights are bounded; do not claim a physical cost saving or eliminate fastbus.
function contributionWeights(weights,previous){
 if(!previous)return structuredClone(weights);
 const observed=previous.byBusiness.filter(b=>b.active&&Object.hasOwn(weights,b.id)&&weights[b.id]>0&&Number.isFinite(b.vehicles)&&b.vehicles>0&&[b.revenueWan,b.costWan,b.depreciationWan].every(Number.isFinite)).map(b=>({id:b.id,vehicles:b.vehicles,unit:(b.revenueWan-b.costWan-b.depreciationWan)/b.vehicles}));
 const positive=observed.filter(b=>b.unit>0);
 if(!positive.length)return structuredClone(weights);
 const mean=positive.reduce((n,b)=>n+b.unit*b.vehicles,0)/positive.reduce((n,b)=>n+b.vehicles,0);
 return Object.fromEntries(Object.entries(weights).map(([id,w])=>{const b=observed.find(b=>b.id===id);const factor=!b?1:b.unit<=0?.25:Math.max(.75,Math.min(2,b.unit/mean));return [id,w>0?Math.max(.01,Math.min(10000,round(w*factor))):0];}));
}
function season(config,snapshot,run,variant){
 let {state:s,credentials:c}=G.create({config:structuredClone(config),snapshot:structuredClone(snapshot)});
 const modes=run.assignment.map(x=>x.strategy),changes=[];
 for(let p=1;p<=32;p++){
  if(run.events[p])s=G.transition(s,c.host,{action:'event',event:run.events[p]});
  for(const [i,t] of c.teams.entries()){
   if(s.teams[t.teamId].submitted?.period===p)continue;
   const key=t.members[0].token,lt=s.league.teams.find(x=>x.id===t.teamId);
   if(lt.crisisPhase==='normal'){
    const original=structuredClone(s.teams[t.teamId].draft),r=A.analyze(s,key,'bot',modes[i]),a=r.proposal;
    s=G.transition(s,key,{action:'acceptAIPlan',mode:a.mode,revision:a.revision,expectedPeriod:p,fingerprint:a.fingerprint});
    if(modes[i]===target&&variant!=='control'){
     const before=s.teams[t.teamId].draft,prior=s.league.history.at(-1)?.rows.find(x=>x.teamId===t.teamId),patch={weights:contributionWeights(before.weights,prior)};
     const field=Object.keys(patch)[0];
     if(L.hash(before[field])!==L.hash(patch[field])){
      changes.push({period:p,teamId:t.teamId,field,before:structuredClone(before[field]),after:structuredClone(patch[field])});
      s=G.transition(s,key,{action:'edit',revision:s.teams[t.teamId].revision,patch});
      const after=s.teams[t.teamId].draft;
      for(const k of Object.keys(before))if(k!==field&&L.hash(before[k])!==L.hash(after[k]))throw Error('unexpected decision-field change '+k);
     }
    }
   }
   s=G.transition(s,key,{action:'propose',revision:s.teams[t.teamId].revision,reason:'isolated teaching decision ablation'});
   const h=s.teams[t.teamId].proposal.hash;
   for(const m of t.members.slice(0,G.voteMinimum(s,s.teams[t.teamId])))s=G.transition(s,m.token,{action:'vote',hash:h,approve:true});
   s=G.transition(s,key,{action:'submit',hash:h});
  }
  s=G.transition(s,c.host,{action:'settle',rev:s.rev});
  const h=s.league.history.at(-1);
  if(h.rows.length!==8||new Set(h.rows.map(x=>x.teamId)).size!==8||h.rows.some(x=>x.financialCloseAudit.status!=='reconciled')||h.pools.length!==8||h.pools.some(x=>x.gross!==x.external+x.served+x.unmet))throw Error('quarter close or market mismatch');
 }
 const score=C.calculate(s,true);
 if(s.league.period!==32||s.transactions.cumulativeBook.through!==32||score.rows.length!==8||s.league.parameterHash!==run.parameterHash||L.hash(score.policy)!==run.scoringHash)throw Error('season evidence identity mismatch');
 const teams=score.rows.map(x=>{
  const i=c.teams.findIndex(t=>t.teamId===x.teamId),rows=s.league.history.map(h=>h.rows.find(y=>y.teamId===x.teamId));
  const f=rows.flatMap(y=>y.byBusiness.filter(b=>b.id==='fastbus'));
  return {teamId:x.teamId,strategy:modes[i],score:x.businessScore,profitWan:x.profit,revenueWan:x.revenue,cashFlowWan:x.cashFlow,fastbusContributionWan:round(f.reduce((n,b)=>n+b.revenueWan-b.costWan-b.depreciationWan,0)),fastbusRevenueWan:round(f.reduce((n,b)=>n+b.revenueWan,0)),fastbusServed:f.reduce((n,b)=>n+b.servedUnits,0)};
 });
 return {runId:run.id,teams,changes};
}
function execute(variant,start){
 if(!Object.hasOwn(references,start))throw Error('unknown frozen block');
 const {scenario,metrics:reference}=references[start];
 if(!variants.includes(variant))throw Error('unknown variant');
 const {config,snapshot,plan,adapterHash}=B.identity(),runs=plan.runs.slice(start,start+8),first=runs[0];
 const identity=[plan.planHash,first.engineHash,first.parameterHash,first.scoringHash,adapterHash];
 if(JSON.stringify(identity)!==JSON.stringify(originalIdentity)||runs.length!==8)throw Error('original matrix identity changed');
 const records=runs.map(run=>season(config,snapshot,run,variant));
 const stats=Object.keys(reference).map(strategy=>{
  const rows=records.map(r=>r.teams.find(t=>t.strategy===strategy));
  const avg=k=>round(rows.reduce((n,t)=>n+t[k],0)/8);
  const wins=records.reduce((n,r)=>{const best=Math.max(...r.teams.map(t=>t.score)),w=r.teams.filter(t=>t.score===best);return n+(w.some(t=>t.strategy===strategy)?1/w.length:0);},0);
  const out={strategy,wins,avgScore:avg('score'),avgProfitWan:avg('profitWan'),avgRevenueWan:avg('revenueWan'),avgCashFlowWan:avg('cashFlowWan'),avgFastbusContributionWan:avg('fastbusContributionWan'),avgFastbusRevenueWan:avg('fastbusRevenueWan')};
  if(variant==='control'&&[out.avgScore,out.avgProfitWan,out.avgFastbusContributionWan].some((v,i)=>Math.abs(v-reference[strategy][i])>.02))throw Error('control did not reproduce original '+strategy);
  return out;
 });
 if(variant!=='control'&&records.some(r=>r.changes.length===0))throw Error('no actual intervention in rotation');
 return {variant,scenario,start,identity,completed:records.length,leagueQuarters:records.length*32,scope:'deterministic own prior unit contribution based fleet weight intervention only, not a market calibration or release gate',stats,records};
}
if(require.main===module){const [variant,out,block]=process.argv.slice(2);if(!out?.endsWith('.json'))throw Error('new JSON output required');const x=execute(variant,Number(block));fs.writeFileSync(out,JSON.stringify(x,null,2),{flag:'wx'});console.log(JSON.stringify({...x,records:undefined,changedQuarters:x.records.map(r=>r.changes.length)},null,2));}
module.exports={execute,variants,contributionWeights};
