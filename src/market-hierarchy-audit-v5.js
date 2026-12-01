'use strict';
// Read-only reconciliation of settled market-pool equivalents, never passenger headcounts.
const fields=['gross','external','served','unmet'];
const units=n=>Number.isSafeInteger(n)&&n>=0;
const sum=(rows,key)=>rows.reduce((n,r)=>n+BigInt(r[key]),0n);
const totals=(rows,keys,parent)=>rows.every(r=>keys.every(k=>units(r[k])))&&keys.every(k=>units(parent[k])&&sum(rows,k)===BigInt(parent[k]));
const partition=(r,total,parts)=>[total,...parts].every(k=>units(r[k]))&&BigInt(r[total])===parts.reduce((n,k)=>n+BigInt(r[k]),0n);
const unique=(rows,key)=>new Set(rows.map(r=>r[key])).size===rows.length;
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const records=x=>Array.isArray(x)&&x.every(record);
// Compare the same market-pool equivalent units by team and business across allocation layers.
function byParty(rows){
 const out=new Map();
 for(const r of rows){if(!r||typeof r.teamId!=='string'||!r.teamId||typeof r.businessId!=='string'||!r.businessId||!units(r.servedUnits))return null;if(!r.servedUnits)continue;const k=JSON.stringify([r.teamId,r.businessId]);out.set(k,(out.get(k)||0n)+BigInt(r.servedUnits));}
 return out;
}
function sameParty(left,right){const a=byParty(left),b=byParty(right);return !!a&&!!b&&a.size===b.size&&[...a].every(([k,n])=>b.get(k)===n);}
function auditPool(pool,settledResults){
 const issues=[],flag=(ok,code,lineId)=>{if(!ok)issues.push({code,poolId:pool?.poolId,...(lineId===undefined?{}:{lineId})});};
 if(!record(pool)){flag(false,'POOL_SHAPE');return issues;}
 if(!partition(pool,'gross',['external','served','unmet']))flag(false,'POOL_PARTITION');
 if(settledResults!==undefined&&!records(settledResults)){flag(false,'POSTED_RESULTS_SHAPE');return issues;}
 // Both line offers and cohort allocations use pool equivalents, including orders converted to seats.
 const postedRows=settledResults?.map(r=>({...r,servedUnits:r.poolUnits}));
 const posted=postedRows===undefined?undefined:byParty(postedRows);
 if(postedRows!==undefined)flag(!!posted&&units(pool.served)&&sum(postedRows,'servedUnits')===BigInt(pool.served),'POSTED_POOL_TOTAL');
 function auditPostedParties(groups,key,code,expected=posted,lineId){
  if(expected===undefined||!groups.some(group=>group[key]!==undefined))return;
  const allocated=groups.every(group=>Array.isArray(group[key]))?byParty(groups.flatMap(group=>group[key])):null;
  if(!expected||!allocated){flag(false,code,lineId);return;}
  const businesses=new Set();
  for(const party of new Set([...expected.keys(),...allocated.keys()])){
   if(expected.get(party)!==allocated.get(party))businesses.add(JSON.parse(party)[1]);
  }
  for(const businessId of businesses)issues.push({code,poolId:pool.poolId,businessId,...(lineId===undefined?{}:{lineId})});
 }
 const auditCustomers=(rows,parent,lineId)=>{
  if(!records(rows)){flag(false,'COHORT_SHAPE',lineId);return;}
  flag(unique(rows.map(r=>({key:JSON.stringify([r.region,r.parentCustomer,r.customer])})),'key'),'COHORT_DUPLICATE',lineId);
  flag(totals(rows,['served','unmet'],parent)&&units(parent.served)&&units(parent.unmet)&&rows.every(r=>units(r.available))&&sum(rows,'available')===BigInt(parent.served)+BigInt(parent.unmet),'COHORT_PARENT_TOTAL',lineId);
  for(const c of rows){flag(partition(c,'available',['served','unmet']),'COHORT_PARTITION',lineId);if(c.byBusiness!==undefined){flag(records(c.byBusiness)&&c.byBusiness.every(b=>units(b.servedUnits)&&typeof b.teamId==='string'&&!!b.teamId&&typeof b.businessId==='string'&&!!b.businessId)&&units(c.served)&&sum(c.byBusiness,'servedUnits')===BigInt(c.served)&&unique(c.byBusiness.map(b=>({key:JSON.stringify([b.teamId,b.businessId])})),'key'),'COHORT_BUSINESS_TOTAL',lineId);}}
 };
 if(pool.customerResults!==undefined){
  auditCustomers(pool.customerResults,pool);
  if(records(pool.customerResults))auditPostedParties(pool.customerResults,'byBusiness','COHORT_POSTED_PARTY_TOTAL');
 }
 if(pool.lines!==undefined){
  if(!records(pool.lines)||!pool.lines.length){flag(false,'LINE_SHAPE');return issues;}
  flag(unique(pool.lines,'id'),'LINE_DUPLICATE');flag(totals(pool.lines,fields,pool),'LINE_POOL_TOTAL');
  auditPostedParties(pool.lines,'offers','LINE_POSTED_PARTY_TOTAL');
  // Legacy aggregate offers can be allocated across several lines without posting a line ID.
  const postedByLine=posted&&postedRows.every(r=>r.servedUnits===0||(typeof r.lineId==='string'&&r.lineId))
   ?Map.groupBy(postedRows.filter(r=>r.servedUnits>0),r=>r.lineId):null;
  if(postedByLine){
   const ids=new Set(pool.lines.map(l=>l.id));
   flag([...postedByLine.keys()].every(id=>ids.has(id)),'POSTED_LINE_ID_UNKNOWN');
  }
  for(const line of pool.lines){
   if(postedByLine)flag(units(line.served)&&sum(postedByLine.get(line.id)||[],'servedUnits')===BigInt(line.served),'POSTED_LINE_TOTAL',line.id);
   if(postedByLine)auditPostedParties([line],'offers','LINE_POSTED_LINE_PARTY_TOTAL',byParty(postedByLine.get(line.id)||[]),line.id);
   flag(partition(line,'gross',['external','served','unmet'])&&partition(line,'available',['served','unmet']),'LINE_PARTITION',line.id);
   if(line.offers!==undefined)flag(records(line.offers)&&line.offers.every(o=>typeof o.teamId==='string'&&!!o.teamId&&typeof o.businessId==='string'&&!!o.businessId&&units(o.servedUnits)&&units(o.capacityUnits)&&o.servedUnits<=o.capacityUnits)&&units(line.served)&&sum(line.offers,'servedUnits')===BigInt(line.served),'LINE_OFFER_TOTAL',line.id);
   if(line.customerResults!==undefined)auditCustomers(line.customerResults,line,line.id);
   if(records(line.customerResults)&&records(line.offers)&&line.customerResults.every(x=>records(x.byBusiness)))flag(sameParty(line.customerResults.flatMap(x=>x.byBusiness),line.offers),'COHORT_OFFER_PARTY_TOTAL',line.id);
   if(line.externalByMode!==undefined){const modes=record(line.externalByMode)?Object.values(line.externalByMode):[];flag(record(line.externalByMode),'EXTERNAL_MODE_SHAPE',line.id);flag(modes.every(units)&&units(line.external)&&modes.reduce((n,v)=>n+BigInt(v),0n)===BigInt(line.external),'EXTERNAL_MODE_TOTAL',line.id);}
   if(line.cohortAvailable!==undefined){const cs=line.cohortAvailable;flag(records(cs)&&unique(cs,'id')&&totals(cs,['gross','external','available'],line)&&cs.every(c=>partition(c,'gross',['external','available'])),'EXTERNAL_COHORT_TOTAL',line.id);if(records(cs)&&record(line.externalByMode)&&(line.competition?.basis==='line-cohort-teaching-generalized-choice'||cs.some(c=>c.externalByMode!==undefined))){const modes=Object.keys(line.externalByMode);flag(cs.every(c=>record(c.externalByMode)&&Object.keys(c.externalByMode).length===modes.length&&modes.every(k=>units(c.externalByMode[k]))&&units(c.external)&&Object.values(c.externalByMode).reduce((n,v)=>n+BigInt(v),0n)===BigInt(c.external))&&modes.every(k=>units(line.externalByMode[k])&&cs.reduce((n,x)=>n+BigInt(x.externalByMode[k]),0n)===BigInt(line.externalByMode[k])),'EXTERNAL_COHORT_MODE_TOTAL',line.id);}if(records(cs)&&records(line.customerResults)){const actual=new Map(line.customerResults.map(c=>[c.customer,c.available]));flag(actual.size===cs.length&&cs.every(c=>actual.get(c.id)===c.available),'COHORT_EXTERNAL_TO_SALES',line.id);}}
  }
 }
 return issues;
}
module.exports={auditPool};
