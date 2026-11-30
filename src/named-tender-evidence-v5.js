'use strict';
// Read-only evidence validation for the frozen enterprise commute teaching policy.
const round=x=>Math.round((x+Number.EPSILON)*100)/100;
function periodNumber(id){const m=typeof id==='string'&&/^Y([1-9]|10)Q([1-4])$/.exec(id);return m?(Number(m[1])-1)*4+Number(m[2]):null;}
function valid(policy,years,periodId,teamId,awards,deliveries){
 if(!Array.isArray(policy?.customers)||!Number.isFinite(policy.penaltyRate)||!Number.isInteger(years)||!Array.isArray(awards)||!Array.isArray(deliveries))return false;
 const p=periodNumber(periodId);if(p===null||p>years*4)return false;
 function terms(x){
  const c=x&&policy.customers.find(c=>c.id===x.customerId);
  return !!c&&x.teamId===teamId&&x.customerName===c.name&&x.units===c.quarterUnits&&Number.isInteger(x.start)&&x.start>=2&&Number.isInteger(x.requestedYears)&&x.requestedYears>=1&&x.requestedYears<=3&&x.end===Math.min(years*4,x.start-1+4*x.requestedYears)&&x.end>=x.start&&x.id===`TENDER:${c.id}:${x.start}`&&Number.isFinite(x.price)&&x.price>=policy.minBidYuan&&x.price<=Math.min(policy.maxBidYuan,c.budgetYuan)&&Math.abs(x.price*100-Math.round(x.price*100))<1e-6;
 }
 if(new Set(awards.map(x=>x?.customerId)).size!==awards.length||new Set(deliveries.map(x=>x?.customerId)).size!==deliveries.length)return false;
 if(!awards.every(x=>terms(x)&&x.start===p+1))return false;
 return deliveries.every(x=>{
  if(!terms(x)||x.period!==p||p<x.start||p>x.end||!Number.isSafeInteger(x.delivered)||x.delivered<0||x.delivered>x.units||x.shortfall!==x.units-x.delivered||x.revenueYuan!==round(x.delivered*x.price))return false;
  if(x.status==='exited')return x.delivered===0&&x.penaltyWan===0;
  return x.status===(x.shortfall===0?'fulfilled':'shortfall')&&x.penaltyWan===round(x.shortfall*x.price*policy.penaltyRate/10000);
 });
}
module.exports={valid};
