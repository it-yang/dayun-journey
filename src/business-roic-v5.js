'use strict';
// Teaching attribution only, pre-transaction. Integer units of 0.01 万元.
const cents=n=>{if(!Number.isFinite(n))throw Error('invalid segment amount');return Math.round(n*100)};
const money=n=>n/100;
const sum=(a,f)=>a.reduce((n,x)=>n+f(x),0);
function split(total,weights){if(total<0||weights.some(w=>w<0||!Number.isFinite(w)))throw Error('invalid segment allocation');const s=sum(weights,x=>x);if(!s)return weights.map((_,i)=>i===weights.length-1?total:0);const a=weights.map((w,i)=>({i,n:Math.floor(total*w/s),r:total*w/s%1}));let left=total-sum(a,x=>x.n);for(const x of [...a].sort((x,y)=>y.r-x.r||x.i-y.i))if(left-->0)x.n++;return a.map(x=>x.n);}
function derive({businesses,results,vehicles,assignments,statements,teamId,taxRate,opening,previous}){
 const ids=[...businesses,'shared_idle'];const i=statements.incomeStatement,b=statements.balanceSheet;
 const groups=ids.map(id=>results.filter(r=>r.businessId===id));
 const revWeights=groups.map(g=>sum(g,r=>r.recognizedRevenue));
 const directWeights=groups.map(g=>sum(g,r=>r.directCost));
 // Direct cost residual includes idle cost; allocate operating cost by revenue as a teaching assumption.
 directWeights[ids.length-1]=Math.max(0,i.directCost*10000-sum(directWeights,x=>x));
 const revenue=split(cents(i.revenue),revWeights),direct=split(cents(i.directCost),directWeights),opex=split(cents(i.operatingExpenses),revWeights);
 const assigned=new Map(assignments.filter(a=>a.teamId===teamId).map(a=>[a.vehicleId,a.businessId]));
 if(vehicles.some(v=>assigned.has(v.id)&&!businesses.includes(assigned.get(v.id))))throw Error('unknown business allocation');
 const netWeights=ids.map(id=>sum(vehicles.filter(v=>(assigned.get(v.id)||'shared_idle')===id),v=>Math.max(0,cents(v.gross)-cents(v.dep))));
 const depWeights=ids.map(id=>sum(vehicles.filter(v=>(assigned.get(v.id)||'shared_idle')===id),v=>cents(v._segmentDep??0)));
 const fixed=split(cents(b.fixedAssetsGross)-cents(b.accumulatedDepreciation),netWeights);
 const dep=split(cents(i.depreciation),depWeights),ar=split(cents(b.accountsReceivable),revWeights),ap=split(cents(b.accountsPayable),directWeights);
 const rows=ids.map((id,k)=>{const ebit=revenue[k]-direct[k]-opex[k]-dep[k],capital=fixed[k]+ar[k]-ap[k],nopat=ebit-Math.round(Math.max(0,ebit)*taxRate);return {id,revenueWan:money(revenue[k]),directCostWan:money(direct[k]),allocatedOpexWan:money(opex[k]),depreciationWan:money(dep[k]),ebitWan:money(ebit),nopatWan:money(nopat),fixedNetWan:money(fixed[k]),receivableWan:money(ar[k]),payableWan:money(ap[k]),closingOperatingCapitalWan:money(capital),quarterReturnPct:capital>0?Math.round(nopat/capital*10000)/100:null};});
 const prior=previous?.rows;
 const openingMatches=!!(opening&&prior&&prior.length===ids.length&&prior.every((r,k)=>r.id===ids[k])&&sum(prior,r=>cents(r.fixedNetWan))===cents(opening.fixedAssetsGross)-cents(opening.accumulatedDepreciation)&&sum(prior,r=>cents(r.receivableWan))===cents(opening.accountsReceivable)&&sum(prior,r=>cents(r.payableWan))===cents(opening.accountsPayable));
 for(const [k,r] of rows.entries()){const start=openingMatches?prior[k].closingOperatingCapitalWan:null;const avg=start===null?null:(start+r.closingOperatingCapitalWan)/2;r.openingOperatingCapitalWan=start;r.averageOperatingCapitalWan=avg;r.averageCapitalReturnPct=avg!==null&&avg>0?Math.round(r.nopatWan/avg*10000)/100:null;}
 const totalCapital=sum(rows,r=>cents(r.closingOperatingCapitalWan)),entityCapital=cents(b.totalEquity)+cents(b.debt)-cents(b.cash);
 const reconciliation={revenueDifference:money(sum(revenue,x=>x)-cents(i.revenue)),directCostDifference:money(sum(direct,x=>x)-cents(i.directCost)),opexDifference:money(sum(opex,x=>x)-cents(i.operatingExpenses)),depreciationDifference:money(sum(dep,x=>x)-cents(i.depreciation)),ebitDifference:money(sum(rows,r=>cents(r.ebitWan))-cents(i.operatingProfit)),fixedNetDifference:money(sum(fixed,x=>x)-cents(b.fixedAssetsGross)+cents(b.accumulatedDepreciation)),receivableDifference:money(sum(ar,x=>x)-cents(b.accountsReceivable)),payableDifference:money(sum(ap,x=>x)-cents(b.accountsPayable))};
 if(Object.values(reconciliation).some(x=>x!==0))throw Error('segment reconciliation failed');
 return {basis:'pre-transaction teaching allocation; quarterly NOPAT / closing operating capital proxy; not average-capital ROIC',rows,reconciliation,closingOperatingCapitalWan:money(totalCapital),entityClosingInvestedCapitalWan:money(entityCapital),unallocatedOtherNetCapitalWan:money(entityCapital-totalCapital),averageCapitalBasis:openingMatches?'prior pre-transaction segment allocation matches opening aggregate balances; not transaction-level attribution':'opening allocation unavailable or changed; average return not computed',taxBasis:'positive segment EBIT × teaching tax rate; not additive actual tax'};
}
module.exports={derive,split};
