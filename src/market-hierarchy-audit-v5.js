'use strict';
// Read-only reconciliation of settled market-pool equivalents, never passenger headcounts.
const fields=['gross','external','served','unmet'];
const units=n=>Number.isSafeInteger(n)&&n>=0;
const sum=(rows,key)=>rows.reduce((n,r)=>n+BigInt(r[key]),0n);
const totals=(rows,keys,parent)=>rows.every(r=>keys.every(k=>units(r[k])))&&keys.every(k=>units(parent[k])&&sum(rows,k)===BigInt(parent[k]));
const partition=(r,total,parts)=>[total,...parts].every(k=>units(r[k]))&&BigInt(r[total])===parts.reduce((n,k)=>n+BigInt(r[k]),0n);
const unique=(rows,key)=>new Set(rows.map(r=>r[key])).size===rows.length;
function auditPool(pool){
 const issues=[],flag=(ok,code,lineId)=>{if(!ok)issues.push({code,poolId:pool.poolId,...(lineId===undefined?{}:{lineId})});};
 const auditCustomers=(rows,parent,lineId)=>{
  if(!Array.isArray(rows)){flag(false,'COHORT_SHAPE',lineId);return;}
  flag(unique(rows.map(r=>({key:JSON.stringify([r.region,r.parentCustomer,r.customer])})),'key'),'COHORT_DUPLICATE',lineId);
  flag(totals(rows,['served','unmet'],parent)&&units(parent.served)&&units(parent.unmet)&&rows.every(r=>units(r.available))&&sum(rows,'available')===BigInt(parent.served)+BigInt(parent.unmet),'COHORT_PARENT_TOTAL',lineId);
  for(const c of rows){flag(partition(c,'available',['served','unmet']),'COHORT_PARTITION',lineId);if(c.byBusiness!==undefined){flag(Array.isArray(c.byBusiness)&&c.byBusiness.every(b=>units(b.servedUnits))&&units(c.served)&&sum(c.byBusiness,'servedUnits')===BigInt(c.served)&&unique(c.byBusiness.map(b=>({key:JSON.stringify([b.teamId,b.businessId])})),'key'),'COHORT_BUSINESS_TOTAL',lineId);}}
 };
 if(pool.customerResults!==undefined)auditCustomers(pool.customerResults,pool);
 if(pool.lines!==undefined){
  if(!Array.isArray(pool.lines)||!pool.lines.length){flag(false,'LINE_SHAPE');return issues;}
  flag(unique(pool.lines,'id'),'LINE_DUPLICATE');flag(totals(pool.lines,fields,pool),'LINE_POOL_TOTAL');
  for(const line of pool.lines){
   flag(partition(line,'gross',['external','served','unmet'])&&partition(line,'available',['served','unmet']),'LINE_PARTITION',line.id);
   if(line.offers!==undefined)flag(Array.isArray(line.offers)&&line.offers.every(o=>units(o.servedUnits)&&units(o.capacityUnits)&&o.servedUnits<=o.capacityUnits)&&units(line.served)&&sum(line.offers,'servedUnits')===BigInt(line.served),'LINE_OFFER_TOTAL',line.id);
   if(line.customerResults!==undefined)auditCustomers(line.customerResults,line,line.id);
   if(line.externalByMode!==undefined){const modes=Object.values(line.externalByMode);flag(modes.every(units)&&units(line.external)&&modes.reduce((n,v)=>n+BigInt(v),0n)===BigInt(line.external),'EXTERNAL_MODE_TOTAL',line.id);}
   if(line.cohortAvailable!==undefined){const cs=line.cohortAvailable;flag(Array.isArray(cs)&&unique(cs,'id')&&totals(cs,['gross','external','available'],line)&&cs.every(c=>partition(c,'gross',['external','available'])),'EXTERNAL_COHORT_TOTAL',line.id);if(Array.isArray(cs)&&Array.isArray(line.customerResults)){const actual=new Map(line.customerResults.map(c=>[c.customer,c.available]));flag(actual.size===cs.length&&cs.every(c=>actual.get(c.id)===c.available),'COHORT_EXTERNAL_TO_SALES',line.id);}}
  }
 }
 return issues;
}
module.exports={auditPool};
