'use strict';
// Exact fallback for largest-remainder allocations when floating arithmetic loses units.
function exactSplit(n,weights){
 const view=new DataView(new ArrayBuffer(8));
 const parts=weights.map(w=>{view.setFloat64(0,w);const bits=view.getBigUint64(0),e=Number((bits>>52n)&2047n),m=bits&((1n<<52n)-1n);return {m:e?m+(1n<<52n):m,e:e?e-1075:-1074};});
 const active=parts.filter(p=>p.m>0n);if(!active.length)return weights.map(()=>0);
 const e=Math.min(...active.map(p=>p.e)),ints=parts.map(p=>p.m===0n?0n:p.m<<BigInt(p.e-e)),total=ints.reduce((a,b)=>a+b,0n),d=BigInt(n);
 const rows=ints.map((w,i)=>({i,n:d*w/total,r:d*w%total}));let left=d-rows.reduce((a,b)=>a+b.n,0n);
 for(const row of [...rows].sort((a,b)=>a.r===b.r?a.i-b.i:a.r>b.r?-1:1)){if(left===0n)break;row.n++;left--;}
 return rows.map(r=>Number(r.n));
}
function split(n,weights){
 if(!Number.isSafeInteger(n)||n<0||!Array.isArray(weights)||!weights.every(w=>Number.isFinite(w)&&w>=0))throw Error('线路需求或分配权重非法');
 const t=weights.reduce((a,b)=>a+b,0);if(!t)return weights.map(()=>0);
 if(!Number.isFinite(t))return exactSplit(n,weights);
 const rows=weights.map((w,i)=>{const x=n*w/t;return {i,n:Math.floor(x),f:x%1};});
 if(rows.some(r=>!Number.isSafeInteger(r.n)||r.n<0))return exactSplit(n,weights);
 let left=BigInt(n)-rows.reduce((a,r)=>a+BigInt(r.n),0n);
 if(left<0n||left>BigInt(rows.length))return exactSplit(n,weights);
 for(const r of [...rows].sort((a,b)=>b.f-a.f||a.i-b.i))if(left>0n){r.n++;left--;}
 const out=rows.map(r=>r.n);return out.every(Number.isSafeInteger)&&out.reduce((a,v)=>a+BigInt(v),0n)===BigInt(n)?out:exactSplit(n,weights);
}
module.exports={split};
