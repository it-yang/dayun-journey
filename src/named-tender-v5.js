'use strict';
// Fictional enterprise commute procurement. Same pool/capacity/accounting; not external customer_service contract journal.
const ID='enterprise_commute',round=x=>Math.round((x+Number.EPSILON)*100)/100;
const ok=(v,m)=>{if(!v)throw Error(m)},sum=a=>a.reduce((n,x)=>n+x,0);
function validate(p,snapshot,c){if(p===undefined)return;ok(p&&p.version==='named-tender-quarter-v1'&&p.source==='teaching-assumption','具名竞标策略非法');const price=snapshot.businesses[ID].price;ok(Number.isFinite(p.minBidYuan)&&Number.isFinite(p.maxBidYuan)&&p.minBidYuan>=price.minPrice&&p.maxBidYuan<=price.maxPrice&&p.minBidYuan<=p.maxBidYuan,'竞标价格区间非法');ok(Number.isFinite(p.penaltyRate)&&p.penaltyRate>=0&&p.penaltyRate<=1,'违约费率非法');ok(!c.lineMarketPolicy?.pools?.[ID]&&snapshot.businesses[ID].fleet.initialVehicles==null&&snapshot.businesses[ID].revenuePolicy==='contract_service_gross','具名竞标仅支持独立非车辆通勤市场');ok(Array.isArray(p.customers)&&p.customers.length>0&&p.customers.length<=20&&new Set(p.customers.map(x=>x.id)).size===p.customers.length,'具名客户清单非法');for(const x of p.customers)ok(/^[a-z][a-z0-9_-]{0,39}$/.test(x.id)&&typeof x.name==='string'&&x.name.length>0&&x.name.length<=80&&Number.isSafeInteger(x.quarterUnits)&&x.quarterUnits>0&&x.quarterUnits<=100000&&Number.isFinite(x.budgetYuan)&&x.budgetYuan>=p.minBidYuan&&x.budgetYuan<=p.maxBidYuan,'具名客户参数非法');}
function validateBids(bids,p,active){if(bids===undefined)return;ok(bids&&typeof bids==='object'&&!Array.isArray(bids),'竞标必须是客户报价对象');for(const [id,b] of Object.entries(bids)){ok(p&&active.includes(ID)&&p.customers.some(c=>c.id===id),'未启用或客户未开放');ok(b&&Object.keys(b).length===2&&Number.isInteger(b.years)&&b.years>=1&&b.years<=3&&Number.isFinite(b.price)&&b.price>=p.minBidYuan&&b.price<=p.maxBidYuan&&Math.abs(b.price*100-Math.round(b.price*100))<1e-6,'报价或合同期限非法');}}
// A customer may have only one live award across the entire market, not one per team.
function validateContractSet(s,contracts){
 const policy=s.config.namedTenderPolicy,limit=s.config.years*4,seen=new Set();
 for(const x of contracts){
  const c=x&&policy?.customers.find(c=>c.id===x.customerId);
  ok(c&&s.teams.some(t=>t.id===x.teamId)&&!seen.has(x.customerId)&&x.customerName===c.name&&x.units===c.quarterUnits&&Number.isSafeInteger(x.start)&&x.start>=2&&Number.isInteger(x.requestedYears)&&x.requestedYears>=1&&x.requestedYears<=3&&x.end===Math.min(limit,x.start-1+4*x.requestedYears)&&x.end>=x.start&&x.id===`TENDER:${c.id}:${x.start}`&&Number.isFinite(x.price)&&x.price>=policy.minBidYuan&&x.price<=Math.min(policy.maxBidYuan,c.budgetYuan)&&Math.abs(x.price*100-Math.round(x.price*100))<1e-6,'具名客户合同来源非法或跨组重复');
  seen.add(x.customerId);
 }
}
function activeContracts(s,p){const contracts=(s.namedTenderContracts||[]).filter(c=>c.start<=p&&c.end>=p);validateContractSet(s,contracts);return contracts;}
function split(n,weights){const total=sum(weights);if(!n||!total)return weights.map(()=>0);const r=weights.map((w,i)=>({i,v:Math.floor(n*w/total),rem:n*w/total%1}));let left=n-sum(r.map(x=>x.v));for(const x of [...r].sort((a,b)=>b.rem-a.rem||a.i-b.i))if(left>0){x.v++;left--;}return r.map(x=>x.v);}
// Reservations prorated across existing demand cohorts, not added as a new pool. The rest competes normally.
function reserve(s,p,offers,cohorts){const policy=s.config.namedTenderPolicy,contracts=activeContracts(s,p),left=cohorts.map(c=>c.demand),cap=offers.map(o=>o.cap),matrix=cohorts.map(()=>offers.map(()=>0)),deliveries=[];for(const c of contracts.slice().sort((a,b)=>a.start-b.start||a.customerId.localeCompare(b.customerId))){const i=offers.findIndex(o=>o.teamId===c.teamId&&o.id===ID),t=s.teams.find(t=>t.id===c.teamId);const eligible=i>=0&&t?.status!=='exited';const delivered=eligible?Math.min(c.units,cap[i],sum(left)):0;const parts=split(delivered,left);if(eligible)for(let j=0;j<parts.length;j++){matrix[j][i]+=parts[j];left[j]-=parts[j];cap[i]-=parts[j];}deliveries.push({...c,period:p,delivered,shortfall:c.units-delivered,revenueYuan:round(delivered*c.price),penaltyWan:t?.status==='exited'?0:round((c.units-delivered)*c.price*policy.penaltyRate/10000),status:t?.status==='exited'?'exited':delivered===c.units?'fulfilled':'shortfall'});}return {matrix,deliveries};}
function priceResult(r,deliveries){const namedUnits=sum(deliveries.map(x=>x.delivered));ok(namedUnits<=r.servedUnits,'具名履约超过实际成交');const namedRevenueYuan=round(sum(deliveries.map(x=>x.revenueYuan))),spotUnits=r.servedUnits-namedUnits,spotRevenueYuan=round(spotUnits*r.price),revenue=round(namedRevenueYuan+spotRevenueYuan),delta=round(revenue-r.recognizedRevenue);return {...r,gmv:revenue,recognizedRevenue:revenue,contributionProfit:round(r.contributionProfit+delta),operatingProfit:round(r.operatingProfit+delta),ebitda:round(r.ebitda+delta),namedTender:{namedUnits,namedRevenueYuan,spotUnits,spotRevenueYuan,penaltyWan:round(sum(deliveries.map(x=>x.penaltyWan)))}};}
function award(s,p,plans,offers,nextTeams){const policy=s.config.namedTenderPolicy;if(!policy)return {contracts:[],awards:[]};const previous=s.namedTenderContracts||[],contracts=previous.filter(x=>x.end>=p+1&&nextTeams.some(t=>t.id===x.teamId&&t.status!=='exited')),awards=[];validateContractSet(s,contracts);if(p>=s.config.years*4)return {contracts:[],awards};const cap=Object.fromEntries(offers.filter(o=>o.id===ID).map(o=>[o.teamId,o.cap]));for(const c of contracts)cap[c.teamId]=Math.max(0,(cap[c.teamId]??0)-c.units);for(const [idx,c] of policy.customers.entries()){if(contracts.some(x=>x.customerId===c.id))continue;const options=plans.filter(plan=>{const t=nextTeams.find(x=>x.id===plan.teamId),b=plan.customerBids?.[c.id];return b&&t?.status!=='exited'&&t?.crisisPhase==='normal'&&b.price<=c.budgetYuan&&(cap[t.id]??0)>=c.quarterUnits;}).map(plan=>{const b=plan.customerBids[c.id],t=nextTeams.find(x=>x.id===plan.teamId),org=t.organizationCapability?.closingIndex??0;return {teamId:plan.teamId,b,score:60*(1-b.price/c.budgetYuan)+25*(plan.service-.5)+15*org,seat:(Number(plan.teamId.slice(1))-1-(p+idx)%8+8)%8};}).sort((a,b)=>b.score-a.score||a.b.price-b.b.price||a.seat-b.seat);if(!options.length)continue;const w=options[0],contract={id:`TENDER:${c.id}:${p+1}`,customerId:c.id,customerName:c.name,teamId:w.teamId,start:p+1,end:Math.min(s.config.years*4,p+4*w.b.years),units:c.quarterUnits,price:w.b.price,requestedYears:w.b.years};contracts.push(contract);awards.push(contract);cap[w.teamId]-=c.quarterUnits;}return {contracts,awards};}
function options(s,teamId,active){const p=s.config.namedTenderPolicy;if(!p||!active.includes(ID)||s.period>=s.config.years*4)return [];return p.customers.map(c=>({id:c.id,name:c.name,quarterUnits:c.quarterUnits,min:p.minBidYuan,max:Math.min(p.maxBidYuan,c.budgetYuan),occupied:(s.namedTenderContracts||[]).some(x=>x.customerId===c.id&&x.end>=s.period+2),own:(s.namedTenderContracts||[]).filter(x=>x.customerId===c.id&&x.teamId===teamId)}));}
function assertSeparate(contract,policy){if(!policy||contract?.type!=='customer_service')return;const t=contract.terms||{},keys=[contract.id,contract.counterpartyId,t.customerId,t.customerName];ok(!keys.some(k=>typeof k==='string'&&(k.startsWith('TENDER:')||policy.customers.some(c=>k===c.name||k===c.id||k==='named-'+c.id))),'具名竞标客户不得重复创建外部服务合同');}
// Private historic named-customer evidence; contract price replaces spot revenue, never adds demand.
function tenderHistoryAudit(league,teamId){
 const policy=league.config.namedTenderPolicy,limit=league.config.years*4,known=new Map(),out=[];
 const customers=new Map(policy.customers.map(c=>[c.id,c]));
 const round=n=>Math.round((n+Number.EPSILON)*100)/100;
 const fields=['id','customerId','customerName','teamId','start','end','units','price','requestedYears'];
 let chain=true,exited=false;
 for(const [i,h] of league.history.entries()){
  const p=i+1,periodId=`Y${Math.floor(i/4)+1}Q${i%4+1}`,rows=Array.isArray(h?.rows)?h.rows.filter(r=>r?.teamId===teamId):[],row=rows[0],m=row?.managementMetrics?.namedTender;
  let valid=chain&&h?.periodId===periodId&&p<=limit&&rows.length===1;
  if(valid&&row.exited===true&&!m){exited=true;out.push(true);continue;}
  if(!valid||exited||!m||!Array.isArray(m.awards)||!Array.isArray(m.deliveries)){chain=false;out.push(false);continue;}
  const active=[...known.values()].filter(c=>c.start<=p&&c.end>=p);
  const delivered=new Set();
  for(const d of m.deliveries){
   const c=known.get(d?.id);
   if(!c||c.start>p||c.end<p||delivered.has(d.id)||!fields.every(k=>d[k]===c[k])||d.period!==p||!Number.isSafeInteger(d.delivered)||d.delivered<0||d.delivered>c.units||d.shortfall!==c.units-d.delivered||d.revenueYuan!==round(d.delivered*c.price)||d.penaltyWan!==round(d.shortfall*c.price*policy.penaltyRate/10000)||d.status!==(d.shortfall?'shortfall':'fulfilled')){valid=false;break;}
   delivered.add(d.id);
  }
  if(delivered.size!==active.length)valid=false;
  const staged=new Map();
  for(const a of m.awards){
   const c=customers.get(a?.customerId);
   if(!c||p===limit||a.teamId!==teamId||a.customerName!==c.name||a.id!==`TENDER:${c.id}:${p+1}`||a.start!==p+1||!Number.isInteger(a.requestedYears)||a.requestedYears<1||a.requestedYears>3||a.end!==Math.min(limit,p+4*a.requestedYears)||a.units!==c.quarterUnits||!Number.isFinite(a.price)||a.price<policy.minBidYuan||a.price>Math.min(policy.maxBidYuan,c.budgetYuan)||Math.abs(a.price*100-Math.round(a.price*100))>=1e-6||known.has(a.id)||staged.has(a.id)||[...known.values()].some(x=>x.customerId===a.customerId&&x.end>=p+1)){valid=false;break;}
   staged.set(a.id,a);
  }
  if(valid){for(const [id,a] of staged)known.set(id,a);if(row.exited===true)exited=true;}else chain=false;
  out.push(valid);
 }
 return out;
}
// Private historic named-customer evidence; contract price replaces spot revenue, never adds demand.
function history(league,teamId){
 if(!league.config.namedTenderPolicy)return null;
 const periods=[],evidence=require('./named-tender-evidence-v5');let prior=[],chainValid=true;const independentChain=tenderHistoryAudit(league,teamId);
 for(const [index,h] of league.history.entries()){
  if(!independentChain[index]){chainValid=false;periods.push({periodId:h?.periodId,status:'review_required',awards:[],deliveries:[]});continue;}
  const row=h.rows.find(r=>r.teamId===teamId),m=row?.managementMetrics?.namedTender;
  if(row?.exited&&!m){if(prior.some(x=>x.end>=index+1))chainValid=false;prior=[];periods.push({periodId:h.periodId,status:chainValid?'exited':'review_required',awards:[],deliveries:[]});continue;}
  const rs=Array.isArray(h.results)?h.results.filter(r=>r?.teamId===teamId&&r.businessId===ID):null,bs=Array.isArray(row?.byBusiness)?row.byBusiness.filter(b=>b?.id===ID):[],b=bs[0];
  const valid=chainValid&&m&&row.financialCloseAudit?.status==='reconciled'&&rs&&bs.length===1&&b&&evidence.valid(league.config.namedTenderPolicy,league.config.years,h.periodId,teamId,m.awards,m.deliveries)&&evidence.continuity(prior,index+1,m.awards,m.deliveries)&&m.deliveries.every(d=>d.teamId===teamId&&Number.isSafeInteger(d.delivered)&&d.delivered>=0&&d.delivered<=d.units&&d.shortfall===d.units-d.delivered&&round(d.delivered*d.price)===d.revenueYuan)&&m.awards.every(d=>d.teamId===teamId)&&round(sum(m.deliveries.map(d=>d.penaltyWan)))===m.penaltyWan&&rs.every(r=>{const n=r.namedTender,units=[r.servedUnits,n?.namedUnits,n?.spotUnits],amounts=[r.price,r.recognizedRevenue,n?.namedRevenueYuan,n?.spotRevenueYuan];return n&&units.every(v=>Number.isSafeInteger(v)&&v>=0)&&amounts.every(v=>Number.isFinite(v)&&v>=0)&&n.namedUnits+n.spotUnits===r.servedUnits&&round(n.spotUnits*r.price)===n.spotRevenueYuan&&round(n.namedRevenueYuan+n.spotRevenueYuan)===r.recognizedRevenue;})&&sum(rs.map(r=>r.namedTender.namedUnits))===sum(m.deliveries.map(d=>d.delivered))&&round(sum(rs.map(r=>r.namedTender.namedRevenueYuan)))===round(sum(m.deliveries.map(d=>d.revenueYuan)))&&round(sum(rs.map(r=>r.recognizedRevenue))/10000)===b.revenueWan;
  if(!valid){chainValid=false;periods.push({periodId:h.periodId,status:'review_required',awards:[],deliveries:[]});continue;}
  prior=row.exited?[]:prior.filter(x=>x.end>index+1).concat(structuredClone(m.awards));
  periods.push({periodId:h.periodId,status:'verified',awards:structuredClone(m.awards),deliveries:structuredClone(m.deliveries),namedUnits:sum(m.deliveries.map(d=>d.delivered)),namedRevenueWan:round(sum(m.deliveries.map(d=>d.revenueYuan))/10000),spotRevenueWan:round(sum(rs.map(r=>r.namedTender.spotRevenueYuan))/10000),penaltyWan:m.penaltyWan});
 }
 return {teamId,periods,status:periods.some(p=>p.status==='review_required')?'review_required':'verified',notice:'具名企业通勤履约已包含于同一市场成交和营业收入；违约费已入原账，不重复记账。'};
}
module.exports={ID,assertSeparate,validate,validateBids,activeContracts,reserve,priceResult,award,options,history};
