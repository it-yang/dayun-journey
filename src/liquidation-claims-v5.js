'use strict';
// Exact largest-remainder allocation within one creditor priority class.
function allocate(claims,available){
 const cents=n=>{const c=Math.round(n*100);if(!Number.isFinite(n)||n<0||!Number.isSafeInteger(c)||Math.abs(n-c/100)>1e-8)throw Error('invalid liquidation cents');return BigInt(c);};
 if(!Array.isArray(claims)||claims.some(c=>!c||typeof c.id!=='string'||!c.id.trim())||new Set(claims.map(c=>c.id)).size!==claims.length)throw Error('invalid or duplicate liquidation claim identity');
 const weights=claims.map(c=>cents(c.amount)),total=weights.reduce((a,b)=>a+b,0n),funds=cents(available),pool=funds<total?funds:total;
 if(total===0n||pool===0n)return claims.map(c=>({...c,paid:0,loss:c.amount}));
 const rows=claims.map((c,i)=>{const n=pool*weights[i];return {c,weight:weights[i],paid:n/total,remainder:n%total};});
 let left=pool-rows.reduce((a,b)=>a+b.paid,0n);
 rows.sort((a,b)=>a.remainder===b.remainder?a.c.id.localeCompare(b.c.id):a.remainder>b.remainder?-1:1);
 for(const row of rows){if(left===0n)break;if(row.paid<row.weight){row.paid++;left--;}}
 if(left!==0n||rows.some(r=>r.paid<0n||r.paid>r.weight)||rows.reduce((a,b)=>a+b.paid,0n)!==pool)throw Error('liquidation allocation mismatch');
 return rows.map(({c,weight,paid})=>({id:c.id,creditorId:c.creditorId,claimClass:c.claimClass,amount:c.amount,paid:Number(paid)/100,loss:Number(weight-paid)/100}));
}
module.exports={allocate};
