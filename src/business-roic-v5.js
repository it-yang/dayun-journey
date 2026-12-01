'use strict';
// Teaching attribution only, pre-transaction. Integer units of 0.01 万元.
const cents=n=>{if(!Number.isFinite(n))throw Error('invalid segment amount');return Math.round(n*100)};
const money=n=>n/100;
const sum=(a,f)=>a.reduce((n,x)=>n+f(x),0);
function split(total,weights){if(total<0||weights.some(w=>w<0||!Number.isFinite(w)))throw Error('invalid segment allocation');const s=sum(weights,x=>x);if(!s)return weights.map((_,i)=>i===weights.length-1?total:0);const a=weights.map((w,i)=>({i,n:Math.floor(total*w/s),r:total*w/s%1}));let left=total-sum(a,x=>x.n);for(const x of [...a].sort((x,y)=>y.r-x.r||x.i-y.i))if(left-->0)x.n++;return a.map(x=>x.n);}
function derive({businesses,results,vehicles,assignments,statements,teamId,taxRate,opening,previous,previousIncome,firstQuarter=false,insuranceClaimReceivableWan=0}){
 const ids=[...businesses,'shared_idle'];const i=statements.incomeStatement,b=statements.balanceSheet;
 const groups=ids.map(id=>results.filter(r=>r.businessId===id));
 const revWeights=groups.map(g=>sum(g,r=>r.recognizedRevenue));
 const directWeights=groups.map(g=>sum(g,r=>r.directCost));
 // Direct cost residual includes idle cost; allocate operating cost by revenue as a teaching assumption.
 directWeights[ids.length-1]=Math.max(0,i.directCost*10000-sum(directWeights,x=>x));
 const revenue=split(cents(i.revenue),revWeights),direct=split(cents(i.directCost),directWeights),opex=split(cents(i.operatingExpenses),revWeights);
 const fleetIds=new Set(vehicles.map(v=>v.id)),ownAssignments=assignments.filter(a=>a.teamId===teamId);
 if(fleetIds.size!==vehicles.length||vehicles.some(v=>typeof v.id!=='string'||!v.id.trim()||![v.gross,v.dep,v._segmentDep??0].every(n=>Number.isFinite(n)&&n>=0)||v.dep>v.gross)||new Set(ownAssignments.map(a=>a.vehicleId)).size!==ownAssignments.length||ownAssignments.some(a=>!fleetIds.has(a.vehicleId))||assignments.some(a=>a.teamId!==teamId&&fleetIds.has(a.vehicleId)))throw Error('invalid segment vehicle allocation source');
 const assigned=new Map(ownAssignments.map(a=>[a.vehicleId,a.businessId]));
 if(ownAssignments.some(a=>!businesses.includes(a.businessId)))throw Error('unknown business allocation');
 const netWeights=ids.map(id=>sum(vehicles.filter(v=>(assigned.get(v.id)||'shared_idle')===id),v=>Math.max(0,cents(v.gross)-cents(v.dep))));
 const depWeights=ids.map(id=>sum(vehicles.filter(v=>(assigned.get(v.id)||'shared_idle')===id),v=>cents(v._segmentDep??0)));
 const {amounts:fixed,...fixedAssetAttribution}=require('./segment-fixed-assets-v5').attribute(cents(b.fixedAssetsGross)-cents(b.accumulatedDepreciation),netWeights,split);
 const claim=cents(insuranceClaimReceivableWan);if(claim<0||claim>cents(b.accountsReceivable))throw Error('insurance claim exceeds receivable');
 const dep=split(cents(i.depreciation),depWeights),ar=split(cents(b.accountsReceivable)-claim,revWeights),ap=split(cents(b.accountsPayable),directWeights);ar[ids.length-1]+=claim;
 const rows=ids.map((id,k)=>{const ebit=revenue[k]-direct[k]-opex[k]-dep[k],capital=fixed[k]+ar[k]-ap[k],nopat=ebit-Math.round(Math.max(0,ebit)*taxRate);return {id,revenueWan:money(revenue[k]),directCostWan:money(direct[k]),allocatedOpexWan:money(opex[k]),depreciationWan:money(dep[k]),ebitWan:money(ebit),nopatWan:money(nopat),fixedNetWan:money(fixed[k]),receivableWan:money(ar[k]),payableWan:money(ap[k]),closingOperatingCapitalWan:money(capital),quarterReturnPct:capital>0?Math.round(nopat/capital*10000)/100:null};});
 const prior=previous?.rows;
 const openingMatches=!!(opening&&require('./financial-evidence-guard-v5').segmentSource(previous,opening,previousIncome)&&prior&&prior.length===ids.length&&prior.every((r,k)=>r.id===ids[k]&&[r.fixedNetWan,r.receivableWan,r.payableWan,r.closingOperatingCapitalWan].every(Number.isFinite)&&cents(r.fixedNetWan)+cents(r.receivableWan)-cents(r.payableWan)===cents(r.closingOperatingCapitalWan))&&previous.fixedAssetAttribution?.returnsSupported!==false&&sum(prior,r=>cents(r.fixedNetWan))===cents(opening.fixedAssetsGross)-cents(opening.accumulatedDepreciation)&&sum(prior,r=>cents(r.receivableWan))===cents(opening.accountsReceivable)&&sum(prior,r=>cents(r.payableWan))===cents(opening.accountsPayable));
 for(const [k,r] of rows.entries()){const start=openingMatches?prior[k].closingOperatingCapitalWan:null;const avg=start===null?null:(start+r.closingOperatingCapitalWan)/2;r.openingOperatingCapitalWan=start;r.averageOperatingCapitalWan=avg;r.averageCapitalReturnPct=avg!==null&&avg>0?Math.round(r.nopatWan/avg*10000)/100:null;}
 // Keep the existing aggregate bridge, but never distribute insurer balances to ticket businesses.
 if(claim){const idle=rows.at(-1);idle.quarterReturnPct=null;idle.averageCapitalReturnPct=null;}
 if(previous?.insuranceClaimReceivableWan>0)rows.at(-1).averageCapitalReturnPct=null;
 if(fixedAssetAttribution.unallocatedOtherFixedNetWan>0){rows.at(-1).quarterReturnPct=null;rows.at(-1).averageCapitalReturnPct=null;}
 if(previous?.fixedAssetAttribution?.unallocatedOtherFixedNetWan>0)rows.at(-1).averageCapitalReturnPct=null;
 if(!fixedAssetAttribution.returnsSupported)for(const r of rows){r.quarterReturnPct=null;r.averageCapitalReturnPct=null;}
 const totalCapital=sum(rows,r=>cents(r.closingOperatingCapitalWan)),entityCapital=cents(b.totalEquity)+cents(b.debt)-cents(b.cash);
 const reconciliation={revenueDifference:money(sum(revenue,x=>x)-cents(i.revenue)),directCostDifference:money(sum(direct,x=>x)-cents(i.directCost)),opexDifference:money(sum(opex,x=>x)-cents(i.operatingExpenses)),depreciationDifference:money(sum(dep,x=>x)-cents(i.depreciation)),ebitDifference:money(sum(rows,r=>cents(r.ebitWan))-cents(i.operatingProfit)),fixedNetDifference:money(sum(fixed,x=>x)-cents(b.fixedAssetsGross)+cents(b.accumulatedDepreciation)),receivableDifference:money(sum(ar,x=>x)-cents(b.accountsReceivable)),payableDifference:money(sum(ap,x=>x)-cents(b.accountsPayable))};
 if(Object.values(reconciliation).some(x=>x!==0))throw Error('segment reconciliation failed');
 const openingDisclosure=firstQuarter&&opening?{basis:'opening legal-entity balances; no historical business assignment',fixedNetWan:money(cents(opening.fixedAssetsGross)-cents(opening.accumulatedDepreciation)),receivableWan:money(cents(opening.accountsReceivable)),payableWan:money(cents(opening.accountsPayable)),unallocatedOperatingCapitalWan:money(cents(opening.fixedAssetsGross)-cents(opening.accumulatedDepreciation)+cents(opening.accountsReceivable)-cents(opening.accountsPayable)),notice:'首期法人开账余额未形成历史业务分账，不虚构各业务期初资本或平均ROIC。'}:null;
 return {fixedAssetAttribution,...(openingDisclosure?{openingDisclosure}:{}),...(claim||previous?.insuranceClaimReceivableWan?{insuranceClaimReceivableWan:money(claim),insuranceClaimNotice:'保险理赔应收仅归入共享未分配，不摊入票务或其他业务；共享资本含非经营应收时不计算对应回报。'}:{}),basis:'pre-transaction teaching allocation; quarterly NOPAT / closing operating capital proxy; not average-capital ROIC',rows,reconciliation,closingOperatingCapitalWan:money(totalCapital),entityClosingInvestedCapitalWan:money(entityCapital),unallocatedOtherNetCapitalWan:money(entityCapital-totalCapital),averageCapitalBasis:openingMatches?'prior pre-transaction segment allocation matches opening aggregate balances; not transaction-level attribution':'opening allocation unavailable or changed; average return not computed',taxBasis:'positive segment EBIT × teaching tax rate; not additive actual tax'};
}
// Bridge from frozen pre-transaction allocation to final legal-entity books.
// No arbitrary redistribution of transferred vehicles, contracts, goodwill or financing.
function postTransactionBridge(segment,statements){
 if(!segment?.rows)return null;
 const b=statements.balanceSheet,i=statements.incomeStatement,rows=segment.rows;
 const pre={fixedNet:cents(sum(rows,r=>r.fixedNetWan)),receivables:cents(sum(rows,r=>r.receivableWan)),payables:cents(sum(rows,r=>r.payableWan)),revenue:cents(sum(rows,r=>r.revenueWan)),ebit:cents(sum(rows,r=>r.ebitWan)),investedCapital:cents(segment.entityClosingInvestedCapitalWan)};
 const post={fixedNet:cents(b.fixedAssetsGross)-cents(b.accumulatedDepreciation),receivables:cents(b.accountsReceivable),payables:cents(b.accountsPayable),revenue:cents(i.revenue),ebit:cents(i.operatingProfit),investedCapital:cents(b.totalEquity)+cents(b.debt)-cents(b.cash)};
 const delta=Object.fromEntries(Object.keys(pre).map(k=>[k,post[k]-pre[k]])),preOperating=pre.fixedNet+pre.receivables-pre.payables,postOperating=post.fixedNet+post.receivables-post.payables;
 if(preOperating!==cents(segment.closingOperatingCapitalWan))throw Error('pre-transaction segment capital mismatch');
 const amounts=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,money(v)]));
 return {basis:'legal-entity post-transaction bridge; no new segment attribution',status:statements.reconciliation?.transactionAdjusted?'unattributed_transaction_adjustments':'unchanged_or_no_transaction_adjustment',pre:amounts(pre),post:amounts(post),unattributedDelta:amounts(delta),preOperatingCapitalWan:money(preOperating),postOperatingCapitalWan:money(postOperating),unattributedOperatingCapitalDeltaWan:money(postOperating-preOperating),postOtherNetCapitalWan:money(post.investedCapital-postOperating),reconciliationDifferenceWan:money(preOperating+delta.fixedNet+delta.receivables-delta.payables-postOperating),notice:'保留原交易前分业务回报；交易调整单列未归属，不分摊到便民快巴或其他业务，不产生虚假交易后分业务ROIC。'};
}
// Identify only source-verified customer-service contract movements; not a new P&L or ticket sale.
function contractAttribution({row,periodId,contracts,results,refs,journals}){
 const bridge=row.managementMetrics?.businessCapitalBridge,segment=row.managementMetrics?.businessCapitalReturn;
 if(!bridge||!Array.isArray(segment?.rows)||row.financialCloseAudit?.status!=='reconciled')return {status:'review_required',rows:[],notice:'法人关账或分业务底稿未核对，不提供交易归属'};
 const rows=[],issues=[],seen=new Set(),catalog=require('./business-economics').CATALOG.businesses;
 for(const x of results.filter(x=>x.kind==='contract'&&x.settlement?.type==='customer_service')){
  const c=contracts[x.contractId],v=x.settlement;if(c?.terms?.providerTeamId!==row.teamId)continue;
  const business=catalog.find(b=>b.id===c.terms.businessId),references=refs.filter(r=>r.contractId===c.id),ref=references[0];
  if(seen.has(c.id)||!business||business.marketPoolId!==c.terms.marketPoolId||v.periodId!==periodId||!segment.rows.some(r=>r.id===business.id)||references.length!==1||!Array.isArray(ref.journalIds)){issues.push(c.id);continue;}seen.add(c.id);
  if(!require('./service-contract-source-v5').verifyTerms({contract:c,settlement:v,periodId,teamId:row.teamId,contractId:x.contractId})){issues.push(c.id);continue;}
  const revenue=cents(v.revenue/10000),penalty=cents(v.penalty/10000);
  if(!require('./service-contract-source-v5').verify({contractId:c.id,periodId,teamId:row.teamId,revenueWan:money(revenue),penaltyWan:money(penalty),refs,journals})){issues.push(c.id);continue;}
  rows.push({contractId:c.id,businessId:business.id,marketPoolId:business.marketPoolId,revenueWan:money(revenue),penaltyWan:money(penalty),receivableDeltaWan:money(revenue),accruedLiabilityDeltaWan:money(penalty),ebitDeltaWan:money(revenue-penalty),journalIds:[...ref.journalIds],revenueClass:'separate_contract_service_not_ticket'});
 }
 const r=sum(rows,x=>cents(x.revenueWan)),e=sum(rows,x=>cents(x.ebitDeltaWan));
 return {status:issues.length?'review_required':'source_verified',rows,issues,remainingUnattributed:{revenueWan:money(cents(bridge.unattributedDelta.revenue)-r),ebitWan:money(cents(bridge.unattributedDelta.ebit)-e),receivableWan:money(cents(bridge.unattributedDelta.receivables)-r)},notice:'合同收入、应收与赔付仅作交易归属补充；不再次计入票务或原分业务报表，不计算交易后分业务ROIC。'};
}
function contractSources(refs,journals,contractId,periodId,suffixes){
 const links=refs.filter(r=>r.contractId===contractId),ids=links[0]?.journalIds;
 const allowed=new Set(suffixes.map(suffix=>`${contractId}:${periodId}:${suffix}`));
 if(links.length!==1||!Array.isArray(ids)||new Set(ids).size!==ids.length||!ids.every(id=>allowed.has(id)))return null;
 const source=journals.filter(j=>ids.includes(j.id)&&j.periodId===periodId);
 if(source.length!==ids.length||new Set(source.map(j=>j.id)).size!==ids.length)return null;
 return source;
}
// Reallocation of the existing market revenue/cost only, separate from customer contracts.
function jointAttribution({row,periodId,contracts,results,refs,journals,settledRows}){
 const bridge=row.managementMetrics?.businessCapitalBridge,segment=row.managementMetrics?.businessCapitalReturn;
 const out={status:'source_verified',rows:[],issues:[],notice:'联营仅重分配已确认的收入与直接成本；不新增市场票务收入，不重复确认客户应收，不分摊资产或折旧。'};
 if(!bridge||!Array.isArray(segment?.rows)||row.financialCloseAudit?.status!=='reconciled')return {...out,status:'review_required'};
 const seen=new Set(),catalog=require('./business-economics').CATALOG.businesses;
 for(const x of results.filter(x=>x.kind==='contract'&&x.settlement?.type==='joint_operation')){
  const c=contracts[x.contractId],v=x.settlement,own=v.allocations?.find(a=>a.teamId===row.teamId);
  if(!own)continue;const t=c?.terms,b=catalog.find(b=>b.id===t?.businessId),sourceId=v.recognizedByTeamId,source=settledRows?.find(r=>r.teamId===sourceId)?.byBusiness?.find(k=>k.id===b?.id);
  if(!b||b.marketPoolId!==t.marketPoolId||!segment.rows.some(r=>r.id===b.id)||!source||sourceId!==v.costRecognizedByTeamId||v.periodId!==periodId||v.sourceSettlementId!==periodId+':'+sourceId+':'+b.id||seen.has(v.sourceSettlementId)||!Array.isArray(v.allocations)||v.allocations.length!==2||new Set(v.allocations.map(a=>a.teamId)).size!==2||!v.allocations.every(a=>t.partners.some(p=>p.teamId===a.teamId)&&[a.revenue,a.directCost].every(n=>Number.isFinite(n)&&n>=0))||cents(source.revenueWan)!==cents(v.grossRevenue)||cents(source.costWan)!==cents(v.directCost)||sum(v.allocations,a=>cents(a.revenue))!==cents(v.grossRevenue)||sum(v.allocations,a=>cents(a.directCost))!==cents(v.directCost)){out.issues.push(x.contractId);continue;}
  seen.add(v.sourceSettlementId);
  const other=v.allocations.find(a=>a.teamId!==sourceId);
  if(!other){out.issues.push(x.contractId);continue;}
  const suffixes=[];
  if(cents(other.revenue)>0)suffixes.push('revenue-out',other.teamId+':revenue-in');
  if(cents(other.directCost)>0)suffixes.push('cost-out',other.teamId+':cost-in');
  const src=contractSources(refs,journals,x.contractId,periodId,suffixes);
  if(!src||src.length!==suffixes.length){out.issues.push(x.contractId);continue;}
  // Each original journal must match its purpose and both entity accounts, not only the period totals.
  const exact=require('./group-interest-source-v5').matchesJournal;
  const entry=(teamId,account,side,amount)=>({teamId,account,side,amount});
  const revAmount=money(cents(other.revenue)),costAmount=money(cents(other.directCost)),expected=[];
  if(revAmount>0)expected.push(['revenue-out',[entry(sourceId,'MarketRevenueReallocation','debit',revAmount),entry(sourceId,'IntercompanyPayable','credit',revAmount)]],[other.teamId+':revenue-in',[entry(other.teamId,'IntercompanyReceivable','debit',revAmount),entry(other.teamId,'JointOperationRevenueShare','credit',revAmount)]]);
  if(costAmount>0)expected.push(['cost-out',[entry(sourceId,'IntercompanyReceivable','debit',costAmount),entry(sourceId,'OperatingCostReallocation','credit',costAmount)]],[other.teamId+':cost-in',[entry(other.teamId,'JointOperationDirectCost','debit',costAmount),entry(other.teamId,'IntercompanyPayable','credit',costAmount)]]);
  if(!expected.every(([suffix,entries])=>exact(src,x.contractId+':'+periodId+':'+suffix,periodId,entries))){out.issues.push(x.contractId);continue;}
  const rev=cents(own.revenue)-(row.teamId===sourceId?cents(v.grossRevenue):0),cost=cents(own.directCost)-(row.teamId===sourceId?cents(v.directCost):0),entries=src.flatMap(j=>j.entries);
  const signed=(account,positive)=>sum(entries.filter(e=>e.teamId===row.teamId&&e.account===account),e=>(e.side===positive?1:-1)*cents(e.amount));
  const postedRev=signed('JointOperationRevenueShare','credit')+signed('MarketRevenueReallocation','credit'),postedCost=signed('JointOperationDirectCost','debit')+signed('OperatingCostReallocation','debit'),ar=signed('IntercompanyReceivable','debit'),ap=signed('IntercompanyPayable','credit');
  if(postedRev!==rev||postedCost!==cost||ar!==(Math.max(0,rev)+Math.max(0,-cost))||ap!==(Math.max(0,-rev)+Math.max(0,cost))){out.issues.push(x.contractId);continue;}
  out.rows.push({contractId:x.contractId,businessId:b.id,sourceSettlementId:v.sourceSettlementId,revenueDeltaWan:money(rev),directCostDeltaWan:money(cost),ebitDeltaWan:money(rev-cost),intercompanyReceivableDeltaWan:money(ar),intercompanyPayableDeltaWan:money(ap),journalIds:src.map(j=>j.id),revenueClass:'existing_market_reallocation_not_new_revenue'});
 }
 out.status=out.issues.length?'review_required':'source_verified';
 const customer=row.managementMetrics.businessContractAttribution?.rows??[],rev=sum(customer,r=>cents(r.revenueWan))+sum(out.rows,r=>cents(r.revenueDeltaWan)),ebit=sum(customer,r=>cents(r.ebitDeltaWan))+sum(out.rows,r=>cents(r.ebitDeltaWan));
 out.remainingUnattributed={revenueWan:money(cents(bridge.unattributedDelta.revenue)-rev),ebitWan:money(cents(bridge.unattributedDelta.ebit)-ebit)};return out;
}
// Quarter-end vehicle sales: verify ledger amounts and original operating assignment.
// A buyer has no new settled operating assignment until a later quarter.
function vehicleSaleAttribution({row,periodId,results,refs,journals,assignments}){
 const bridge=row.managementMetrics?.businessCapitalBridge,seg=row.managementMetrics?.businessCapitalReturn;
 const out={status:'source_verified',rows:[],issues:[],notice:'仅归属已过账车辆出售净值变化；受让车辆列入待分配资产，不改变本季票务、折旧、经营贡献或ROIC。'};
 if(!bridge||!Array.isArray(seg?.rows)||row.financialCloseAudit?.status!=='reconciled')return {...out,status:'review_required'};
 const sales=results.filter(x=>x.kind==='contract'&&x.settlement?.type==='vehicle_sale');
 for(const x of sales){const v=x.settlement,b=v.groupAssetBasis,seller=v.sellerTeamId===row.teamId,buyer=v.buyerTeamId===row.teamId;if(!seller&&!buyer)continue;
  const a=assignments.filter(a=>a.vehicleId===v.assetId),idleRows=row.energyLedger?.fleetCostAudit?.idleRows, idle=Array.isArray(idleRows)?idleRows.filter(a=>a?.vehicleId===v.assetId):[];
  if(v.periodId!==periodId||!b||![b.gross,b.dep,v.bookValue,v.price].every(n=>Number.isFinite(n)&&n>=0)||cents(b.gross)-cents(b.dep)!==cents(v.bookValue)||sales.filter(y=>y.settlement.assetId===v.assetId).length!==1||seller&&(a.length>1||idle.length>1||a.length+idle.length!==1||a.length===1&&(a[0].teamId!==v.sellerTeamId||!seg.rows.some(r=>r.id===a[0].businessId)))){out.issues.push(x.contractId);continue;}
  const src=contractSources(refs,journals,x.contractId,periodId,['seller','buyer']);
  const exactAmount=n=>Number.isFinite(n)&&n>=0&&Number.isSafeInteger(cents(n))&&Math.abs(n*100-cents(n))<1e-6;
  if(!src||src.length!==2||v.sellerTeamId===v.buyerTeamId||v.transferred!==true||![b.gross,b.dep,v.bookValue,v.price].every(exactAmount)||b.dep>b.gross||v.price<=0){out.issues.push(x.contractId);continue;}
  const entry=(teamId,account,side,amount)=>({teamId,account,side,amount});
  const gain=money(cents(v.price)-cents(v.bookValue));
  const sellerEntries=[entry(v.sellerTeamId,'Cash','debit',v.price),entry(v.sellerTeamId,'FixedAssets','credit',b.gross),entry(v.sellerTeamId,'AccumulatedDepreciation','debit',b.dep),entry(v.sellerTeamId,gain>=0?'AssetDisposalGain':'AssetDisposalLoss',gain>=0?'credit':'debit',Math.abs(gain))].filter(e=>e.amount>0);
  const buyerEntries=[entry(v.buyerTeamId,'FixedAssets','debit',v.price),entry(v.buyerTeamId,'Cash','credit',v.price)];
  const exact=require('./group-interest-source-v5').matchesJournal;
  if(!exact(src,x.contractId+':'+periodId+':seller',periodId,sellerEntries)||!exact(src,x.contractId+':'+periodId+':buyer',periodId,buyerEntries)){out.issues.push(x.contractId);continue;}
  const entries=src.flatMap(j=>j.entries),signed=(account,positive)=>sum(entries.filter(e=>e.teamId===row.teamId&&e.account===account),e=>(e.side===positive?1:-1)*cents(e.amount));
  const gross=seller?-cents(b.gross):cents(v.price),dep=seller?-cents(b.dep):0,cash=seller?cents(v.price):-cents(v.price);
  if(signed('FixedAssets','debit')!==gross||signed('AccumulatedDepreciation','credit')!==dep||signed('Cash','debit')!==cash){out.issues.push(x.contractId);continue;}
  out.rows.push({contractId:x.contractId,vehicleId:v.assetId,side:seller?'seller':'buyer',businessId:seller?(a[0]?.businessId??'shared_idle'):'unassigned_acquired',grossDeltaWan:money(gross),accumulatedDepreciationDeltaWan:money(dep),fixedNetDeltaWan:money(gross-dep),cashDeltaWan:money(cash),journalIds:src.map(j=>j.id)});
 }
 out.status=out.issues.length?'review_required':'source_verified';out.remainingUnattributedFixedNetWan=money(cents(bridge.unattributedDelta.fixedNet)-sum(out.rows,r=>cents(r.fixedNetDeltaWan)));return out;
}
module.exports={derive,split,postTransactionBridge,contractAttribution,jointAttribution,vehicleSaleAttribution};
