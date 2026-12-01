'use strict';
// First supported acquisition scope: single-layer, first-time majority control at a quarter-end.
// Separate reporting projection: never posts journals or changes competition scores.
const F=require('./finance');
const E=require('./group-elimination-v5');
const EQ=require('./group-equity-v5');
const GW=require('./group-goodwill-v5');
const {matchesJournal}=require('./group-interest-source-v5');
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
const holding=(cap,sub,parent)=>cap.capTables[sub]?.holders.find(h=>h.holderId===parent)?.sharesPct||0;
const controls=(cap,ids)=>Object.entries(cap.capTables).flatMap(([sub,t])=>ids.has(sub)&&cap.companies[sub]?.status==='active'?t.holders.filter(h=>h.holderId!==sub&&ids.has(h.holderId)&&cap.companies[h.holderId]?.status==='active'&&h.sharesPct>50).map(h=>({parentId:h.holderId,companyId:sub,ownershipPct:h.sharesPct})):[]);
const team=(league,id)=>league.teams.find(t=>t.id===id);
const state=tx=>tx.groupFinanceV5||=( {schemaVersion:1,basis:{},latest:[],history:[]} );
function capture(tx,league,before,after,staged,periodId){
 if(!['capitalIncrease','acquireShares','transferShares'].includes(staged.type))return;
 const x=staged.input,sub=x.companyId||x.targetCompanyId,parent=x.investorId||x.buyerId;
 if(!team(league,sub)||!team(league,parent)||parent===sub)return;
 const own=holding(after,sub,parent),prior=holding(before,sub,parent);
 if(own<=50||prior>50)return;
 const g=state(tx),record={parentId:parent,companyId:sub,periodId,operationId:x.id,ownershipPct:own,tableRevision:after.capTables[sub].revision,method:staged.type};
 const price=staged.type==='capitalIncrease'?x.amount:x.price;
 const investment=after.companies[parent].investmentsIn[sub]||0;
 const oldBook=before.companies[parent].investmentsIn[sub]||0;
 // Target-as-seller is an existing game convention, not a supported purchase accounting model.
 if(prior!==0||oldBook!==0||round(investment-price)!==0||x.sellerId===sub||x.sellerId===parent||(x.sellerId&&holding(before,x.sellerId,parent)>50)){g.basis[sub]={...record,status:'review_required',reason:'STEP_OR_SELF_SHARE_ACQUISITION_UNSUPPORTED'};return;}
 const equity=team(league,sub).balance.totalEquity;
 g.basis[sub]={...record,status:'supported',investmentCarrying:investment,ppa:F.purchasePriceAllocation({consideration:price,ownershipPct:own,bookNetAssets:equity}),basis:'post-transaction book net assets as fair value proxy; proportional NCI'};
}
function acquisitionSourceVerified(tx,b){
 const {operationId,method,parentId,companyId,periodId,investmentCarrying,ownershipPct,ppa}=b;
 if(!Number.isFinite(investmentCarrying)||investmentCarrying<=0||investmentCarrying>1e12||
    !Number.isFinite(ownershipPct)||ownershipPct<=50||ownershipPct>100||
    !Number.isFinite(ppa?.bookNetAssets)||Math.abs(ppa.bookNetAssets)>1e12)return false;
 const expected=F.purchasePriceAllocation({consideration:investmentCarrying,ownershipPct,bookNetAssets:ppa.bookNetAssets});
 if(!Object.keys(expected).every(k=>k==='note'||ppa[k]===expected[k]))return false;
 const operations=(tx.capitalState.operations||[]).filter(o=>o.id===operationId);
 const op=operations[0],detail=op?.detail;
 if(operations.length!==1||!detail)return false;
 const entry=(teamId,account,side)=>({teamId,account,side,amount:investmentCarrying});
 const buyerEntries=[entry(parentId,'EquityInvestment','debit'),entry(parentId,'Cash','credit')];
 if(method==='capitalIncrease'){
  return op.type==='capital_increase'&&detail.companyId===companyId&&detail.investorId===parentId&&detail.amount===investmentCarrying&&
   detail.newSharesPct===ownershipPct&&
   matchesJournal(tx.ledger?.journals,`CAP:${operationId}:capital-increase`,periodId,[
    entry(companyId,'Cash','debit'),entry(companyId,'PaidInCapital','credit'),...buyerEntries
   ]);
 }
 const type={acquireShares:'share_acquisition',transferShares:'share_transfer'}[method];
 return Boolean(type)&&op.type===type&&detail.targetCompanyId===companyId&&detail.buyerId===parentId&&detail.price===investmentCarrying&&
  detail.periodId===periodId&&detail.postDealBuyerOwnershipPct===ownershipPct&&
  matchesJournal(tx.ledger?.journals,`CAP:${operationId}:buyer`,periodId,buyerEntries);
}
// Reuse the audited legal-entity projection, not the stored reconciliation flag alone.
function verifiedPeriodStatements(row,journals,taxRate,periodId){
 return row?.financialCloseAudit?.periodId===periodId&&require('./settled-capital-v5').project(row,journals,taxRate).status==='verified';
}
function close(tx,league,periodId){
 const cap=tx.capitalState,ids=new Set(league.teams.map(t=>t.id)),edges=controls(cap,ids);
 if(!edges.length&&!tx.groupFinanceV5)return;
 const g=state(tx),previous=g.latest||[],latest=[];
 const parents=[...new Set(edges.map(e=>e.parentId))].sort();
 for(const parentId of parents){
  const subs=edges.filter(e=>e.parentId===parentId),members=new Set([parentId,...subs.map(e=>e.companyId)]),reasons=[];
  const record={parentId,periodId,subsidiaries:subs.map(e=>({...e,acquisition:g.basis[e.companyId]?.parentId===parentId?structuredClone(g.basis[e.companyId]):null}))};
  const basis=record.subsidiaries.map(e=>e.acquisition);
  if(edges.some(e=>e.companyId===parentId||subs.some(s=>s.companyId===e.parentId)))reasons.push('NESTED_OR_CYCLIC_CONTROL');
  for(const e of record.subsidiaries){
   const b=e.acquisition;
   if(!b||b.status!=='supported')reasons.push('ACQUISITION_BASIS_UNAVAILABLE');
   else if(b.companyId!==e.companyId||b.ownershipPct!==e.ownershipPct||cap.capTables[e.companyId].revision!==b.tableRevision||round((cap.companies[parentId].investmentsIn[e.companyId]||0)-b.investmentCarrying)!==0)reasons.push('OWNERSHIP_OR_INVESTMENT_CHANGED');
   else if(!acquisitionSourceVerified(tx,b))reasons.push('ACQUISITION_SOURCE_UNVERIFIED');
  }
  const rows=(league.history.at(-1)?.rows??[]).filter(r=>r&&members.has(r.teamId));
  // Require exactly one reconciled source row per member before any elimination or aggregation.
  const balanceFields=['cash','accountsReceivable','inventory','prepayments','netPPE','investments','otherAssets','accountsPayable','otherLiabilities','debt','taxPayable','accruedLiabilities','totalEquity'];
  const verifiedBalance=r=>{
   try{const b=r.statements.balanceSheet,actual=team(league,r.teamId).balance,canonical=F.normalizeBS(b);
    if(canonical.balanceDifference!==0||!Object.keys(canonical).every(k=>Number.isFinite(b[k])&&b[k]===canonical[k]&&actual[k]===canonical[k]))return false;
    // Standalone snapshots can share references; verify against independently posted balances.
    const book=tx.cumulativeBook;
    if(!book?.ledger||book.through!==league.period||book.periods?.at(-1)?.periodId!==periodId)return false;
    require('./cumulative-ledger').verify(book.ledger,r.teamId,canonical);
    return true;
   }catch{return false;}
  };
  if(rows.length!==members.size||new Set(rows.map(r=>r.teamId)).size!==members.size||rows.some(r=>r.financialCloseAudit?.status!=='reconciled'||!r.statements?.balanceSheet||!r.statements?.incomeStatement||!r.statements?.cashFlow||balanceFields.some(k=>!Number.isFinite(r.statements.balanceSheet[k]))||!verifiedBalance(r))){latest.push({...record,status:'review_required',reasons:[...new Set([...reasons,'ENTITY_CLOSE_NOT_RECONCILED'])]});continue;}
  const loans=require('./group-loan-v5').derive(tx,members,basis,periodId,rows);reasons.push(...loans.reasons);
  const basisIds=new Set(basis.filter(Boolean).map(b=>b.operationId));
  for(const op of cap.operations||[]){if(basisIds.has(op.id)||loans.verifiedOps.has(op.id))continue;const d=op.detail||{},parties=new Set([d.companyId,d.investorId,d.sellerId,d.buyerId,d.debtorId,d.creditorId,d.targetCompanyId].filter(id=>members.has(id)));if(parties.size>1)reasons.push('INTERNAL_CAPITAL_TRANSACTION_REQUIRES_ELIMINATION');}
  for(const id of members){for(const [target,value] of Object.entries(cap.companies[id]?.investmentsIn||{})){if(value>0&&members.has(target)&&!(id===parentId&&subs.some(e=>e.companyId===target)))reasons.push('CROSS_HOLDING_REQUIRES_ELIMINATION');}}
  const elim=E.derive(tx,members,basis,periodId,rows,league);elim.loans={principal:loans.principal,interest:loans.interest,arrears:loans.arrears,haircut:loans.haircut,entries:loans.entries};reasons.push(...elim.reasons);
  if(rows.length!==members.size||rows.some(r=>!verifiedPeriodStatements(r,tx.ledger?.journals,league.config.taxRate,periodId)))reasons.push('ENTITY_PERIOD_STATEMENTS_UNVERIFIED');
  if(reasons.length){latest.push({...record,status:'review_required',reasons:[...new Set(reasons)]});continue;}
  const investmentElimination=round(basis.reduce((n,b)=>n+b.investmentCarrying,0)),goodwillAssessment=GW.derive(basis,league.config.groupGoodwillAssessments,periodId),goodwill=goodwillAssessment.closingGoodwillWan;
  const entities=rows.map(r=>({id:r.teamId,ownershipPct:subs.find(e=>e.companyId===r.teamId)?.ownershipPct||100,...r.statements}));
  // Group BS first, separate goodwill presentation. No quarter IS/CF on changed scope.
  const fields=['cash','accountsReceivable','inventory','prepayments','netPPE','investments','otherAssets','accountsPayable','otherLiabilities','debt','taxPayable','accruedLiabilities'];
  const bs=Object.fromEntries(fields.map(f=>[f,round(entities.reduce((n,e)=>n+e.balanceSheet[f],0))]));
  if(bs.investments+0.001<investmentElimination){latest.push({...record,status:'review_required',reasons:['INVESTMENT_ELIMINATION_EXCEEDS_BALANCE']});continue;}
  bs.investments=round(bs.investments-investmentElimination);bs.goodwill=goodwill;
  bs.accountsReceivable=round(bs.accountsReceivable-elim.rent);bs.accountsPayable=round(bs.accountsPayable-elim.rent);bs.otherAssets=round(bs.otherAssets-elim.otherBalance);bs.otherLiabilities=round(bs.otherLiabilities-elim.otherBalance);
  bs.netPPE=round(bs.netPPE-elim.assets.ppe);bs.otherAssets=round(bs.otherAssets-elim.assets.other-loans.principal-loans.arrears);bs.debt=round(bs.debt-loans.principal);bs.otherLiabilities=round(bs.otherLiabilities-loans.arrears);
  if(bs.netPPE<0||bs.otherAssets<0||bs.debt<0||bs.otherLiabilities<0){latest.push({...record,status:'review_required',reasons:['ASSET_ELIMINATION_EXCEEDS_BALANCE']});continue;}
  bs.totalAssets=round(bs.cash+bs.accountsReceivable+bs.inventory+bs.prepayments+bs.netPPE+bs.investments+bs.otherAssets+goodwill);
  bs.totalLiabilities=round(bs.accountsPayable+bs.otherLiabilities+bs.debt+bs.taxPayable+bs.accruedLiabilities);
  bs.totalEquity=round(bs.totalAssets-bs.totalLiabilities);
  const minorityInterests=subs.map(e=>({companyId:e.companyId,ownershipPct:e.ownershipPct,nciValue:round((team(league,e.companyId).balance.totalEquity+(elim.assets.bySeller[e.companyId]?.equityAdjustment||0))*(100-e.ownershipPct)/100)}));
  const totalNci=round(minorityInterests.reduce((n,x)=>n+x.nciValue,0));
  const report={...record,status:'balance_sheet_only',balanceSheet:bs,investmentElimination,goodwill,goodwillAssessment,internalEliminations:elim,minorityInterests,totalNci,equityAttributableToParent:round(bs.totalEquity-totalNci),basis:'teaching book-value PPA; no fair-value uplifts or deferred tax; optional pre-registered goodwill-only ceilings',periodStatementStatus:'scope_changed_or_opening_not_verified'};
  const prev=previous.find(p=>p.parentId===parentId&&p.balanceSheet&&p.status!=='review_required');
  const sameScope=prev&&JSON.stringify(prev.subsidiaries.map(e=>[e.companyId,e.ownershipPct,e.acquisition?.operationId]))===JSON.stringify(record.subsidiaries.map(e=>[e.companyId,e.ownershipPct,e.acquisition?.operationId]));
  if(sameScope&&!basis.some(b=>b.periodId===periodId)&&!entities.some(e=>e.incomeStatement.impairmentLoss||e.cashFlow.fxEffect)){
   try{const consolidated=F.consolidateStatements({parentId,entities,investmentElimination,goodwill});if(round(consolidated.cashFlow.openingCash-prev.balanceSheet.cash)!==0)throw Error('opening cash mismatch');
    // No group-level bargain gain in later periods; acquisition basis is disclosed separately.
    const inc=consolidated.incomeStatement;
    if(inc.revenue<elim.rent||inc.operatingExpenses<elim.rent)throw Error('internal rental exceeds income statement');
    inc.revenue=round(inc.revenue-elim.rent);inc.operatingExpenses=round(inc.operatingExpenses-elim.rent);inc.grossProfit=round(inc.revenue-inc.directCost);
    // Joint operation already reallocates rather than creates sales/cost; no second P&L adjustment.
    inc.nonOperatingIncome=round(inc.nonOperatingIncome-elim.assets.gain-loans.interest);inc.interestExpense=round(inc.interestExpense-loans.interest);inc.depreciation=round(inc.depreciation+elim.assets.depAdjustment);
    if(inc.nonOperatingIncome<0||inc.depreciation<0||inc.interestExpense<0)throw Error('internal asset adjustment exceeds income statement');
    inc.operatingProfit=round(inc.grossProfit-inc.operatingExpenses-inc.depreciation);inc.goodwillImpairmentLoss=goodwillAssessment.periodLossWan;inc.profitBeforeTax=round(inc.operatingProfit-inc.interestExpense+inc.nonOperatingIncome-inc.nonOperatingExpense-inc.goodwillImpairmentLoss);inc.netProfit=round(inc.profitBeforeTax-inc.incomeTax);
    inc.profitAttributableToNci=round(subs.reduce((n,e)=>n+round((rows.find(r=>r.teamId===e.companyId).statements.incomeStatement.netProfit+(elim.assets.bySeller[e.companyId]?.profitAdjustment||0))*(100-e.ownershipPct)/100),0));inc.profitAttributableToParent=round(inc.netProfit-inc.profitAttributableToNci);
    report.incomeStatement=inc;report.cashFlow={...consolidated.cashFlow,noncashGoodwillImpairment:goodwillAssessment.periodLossWan};report.status='teaching_three_statements';report.periodStatementStatus='stable_scope_full_quarter';
   }catch(e){report.periodStatementStatus='review_required';report.periodStatementReason=e.code||e.message;}
  }
  if(report.status==='teaching_three_statements'){try{report.equityMovement=EQ.derive({tx,rows,prev,report,periodId});}catch(e){report.equityMovement={status:'review_required',reason:e.code||e.message};}}
  report.capitalCashReturn=capitalCashReturn(prev,report);
  report.businessCapitalBridge=businessCapitalBridge(report,rows);
  latest.push(report);
 }
 // Do not recycle an acquisition basis after control is lost and later regained.
 for(const [sub,b] of Object.entries(g.basis))if(!edges.some(e=>e.companyId===sub&&e.parentId===b.parentId))delete g.basis[sub];
 g.latest=latest;g.history.push({periodId,groups:structuredClone(latest)});
}
// Consolidated group cash return, only when scope and opening/closing books are verified.
// Period identity and money precision checks for read-only group return projections.
const periodOrdinal=id=>{const m=/^Y([1-9][0-9]*)Q([1-4])$/.exec(id??'');return m?(Number(m[1])-1)*4+Number(m[2]):NaN;};
const exactMoney=n=>Number.isFinite(n)&&Number.isSafeInteger(Math.round(n*100))&&Math.abs(n*100-Math.round(n*100))<1e-6;
function capitalCashReturn(prev,report){
 const unavailable=reason=>({status:'unavailable',reason,quarterCashReturnPct:null});
 if(!prev?.balanceSheet||!report?.balanceSheet||!Array.isArray(prev.subsidiaries)||!Array.isArray(report.subsidiaries)||report.status!=='teaching_three_statements'||report.periodStatementStatus!=='stable_scope_full_quarter'||report.equityMovement?.status!=='reconciled')return unavailable('SCOPE_OR_CLOSE_NOT_VERIFIED');
 const scope=x=>JSON.stringify(x.subsidiaries.map(e=>[e.companyId,e.ownershipPct,e.acquisition?.operationId]));
 if(prev.parentId!==report.parentId||scope(prev)!==scope(report))return unavailable('SCOPE_CHANGED');
 const current=periodOrdinal(report.periodId),prior=periodOrdinal(prev.periodId);
 if(!Number.isSafeInteger(current)||!Number.isSafeInteger(prior)||prior+1!==current||report.equityMovement.periodId!==report.periodId||!['balance_sheet_only','teaching_three_statements'].includes(prev.status))return unavailable('PERIOD_SOURCE_UNVERIFIED');
 const o=prev.balanceSheet,c=report.balanceSheet,f=report.cashFlow;
 if(![o.totalEquity,o.debt,o.cash,c.totalEquity,c.debt,c.cash,f?.operatingCashFlow,f?.investingCashFlow,f?.financingCashFlow,f?.openingCash,f?.closingCash,f?.netCashChange,f?.cashBalanceDifference,f?.cashFlowReconciliationDifference].every(exactMoney)||round(f.openingCash-o.cash)!==0||round(f.closingCash-c.cash)!==0||round(f.closingCash-f.openingCash-f.netCashChange)!==0||round(f.operatingCashFlow+f.investingCashFlow+f.financingCashFlow-f.netCashChange)!==f.cashFlowReconciliationDifference||Math.abs(f.cashBalanceDifference)>.01||Math.abs(f.cashFlowReconciliationDifference)>.01)return unavailable('CASH_FLOW_NOT_VERIFIED');
 const opening=round(o.totalEquity+o.debt-o.cash),closing=round(c.totalEquity+c.debt-c.cash),avg=round((opening+closing)/2);
 return {status:avg>0?'calculated':'unavailable',reason:avg>0?null:'NONPOSITIVE_AVERAGE_CAPITAL',openingInvestedCapitalWan:opening,closingInvestedCapitalWan:closing,averageInvestedCapitalWan:avg,operatingCashFlowWan:f.operatingCashFlow,quarterCashReturnPct:avg>0?round(f.operatingCashFlow/avg*100):null,basis:'集团经营现金流/期初期末平均投入资本（权益含少数股东+有息债务-现金），季度教学估算，非年化、不分业务'};
}
// A conservative group teaching bridge, not a segment consolidation or new ROIC.
// Do not allocate internal asset basis, lease/loan eliminations or transaction adjustments by guesswork.
function businessCapitalBridge(report,rows){
 const unavailable=reason=>({status:'unavailable',reason,rows:[],notice:'未满足集团分业务汇总条件；不分摊内部交易、商誉或未核实资本。'});
 if(!report?.balanceSheet||!report.incomeStatement||!Array.isArray(report.subsidiaries)||!Array.isArray(rows)||report.status!=='teaching_three_statements'||report.periodStatementStatus!=='stable_scope_full_quarter'||report.equityMovement?.status!=='reconciled')return unavailable('SCOPE_OR_CLOSE_NOT_VERIFIED');
 const members=[report.parentId,...report.subsidiaries.map(x=>x.companyId)],e=report.internalEliminations;
 if(!Number.isSafeInteger(periodOrdinal(report.periodId))||report.equityMovement.periodId!==report.periodId||new Set(members).size!==members.length||members.some(id=>typeof id!=='string'||!id))return unavailable('PERIOD_SOURCE_UNVERIFIED');
 if(!e||e.reasons?.length||[e.rent,e.deposit,e.joint,e.otherBalance,e.assets?.ppe,e.assets?.other,e.assets?.gain,e.assets?.depAdjustment,e.loans?.principal,e.loans?.interest,e.loans?.arrears,e.loans?.haircut].some(n=>!Number.isFinite(n)||n!==0))return unavailable('INTERNAL_ELIMINATION_REQUIRES_ATTRIBUTION');
 if(rows.length!==members.length||new Set(rows.map(r=>r.teamId)).size!==members.length||rows.some(r=>!members.includes(r.teamId)||r.financialCloseAudit?.status!=='reconciled'||r.financialCloseAudit.periodId!==report.periodId||r.financialCloseAudit.teamId!==r.teamId||!r.statements?.balanceSheet||!r.statements?.incomeStatement||r.statements.reconciliation?.transactionAdjusted))return unavailable('ENTITY_TRANSACTION_OR_CLOSE_UNVERIFIED');
 const segments=rows.map(r=>r.managementMetrics?.businessCapitalReturn),ids=Array.isArray(segments[0]?.rows)?segments[0].rows.map(r=>r?.id):null,keys=['revenueWan','ebitWan','fixedNetWan','receivableWan','payableWan','closingOperatingCapitalWan'];
 if(!ids?.includes('fastbus')||new Set(ids).size!==ids.length||segments.some(s=>!s||!Array.isArray(s.rows)||s.rows.some(r=>!r||typeof r.id!=='string')||!s.reconciliation||Object.values(s.reconciliation).some(x=>x!==0)||JSON.stringify(s.rows.map(r=>r.id))!==JSON.stringify(ids)||s.rows.some(r=>keys.some(k=>!Number.isFinite(r[k])))))return unavailable('SEGMENT_EVIDENCE_MISSING');
 if(segments.some(s=>s.fixedAssetAttribution?.returnsSupported===false))return unavailable('FIXED_ASSET_SOURCE_MISMATCH');
 if(segments.some((s,i)=>!require('./financial-evidence-guard-v5').segmentSource(s,rows[i].statements.balanceSheet,rows[i].statements.incomeStatement)))return unavailable('ENTITY_SEGMENT_RECONCILIATION_FAILED');
 const cents=n=>Math.round(n*100),total=(a,k)=>a.reduce((n,x)=>n+cents(x[k]),0),out=ids.map((id,i)=>({id,...Object.fromEntries(keys.map(k=>[k,segments.reduce((n,s)=>n+cents(s.rows[i][k]),0)/100]))}));
 const b=report.balanceSheet,inc=report.incomeStatement;
 if(![b.netPPE,b.accountsReceivable,b.accountsPayable,b.totalEquity,b.debt,b.cash,inc.revenue,inc.operatingProfit].every(Number.isFinite)||total(out,'fixedNetWan')!==cents(b.netPPE)||total(out,'receivableWan')!==cents(b.accountsReceivable)||total(out,'payableWan')!==cents(b.accountsPayable)||total(out,'revenueWan')!==cents(inc.revenue)||total(out,'ebitWan')!==cents(inc.operatingProfit)||out.some(r=>cents(r.fixedNetWan)+cents(r.receivableWan)-cents(r.payableWan)!==cents(r.closingOperatingCapitalWan)))return unavailable('GROUP_SEGMENT_RECONCILIATION_FAILED');
 const operating=total(out,'closingOperatingCapitalWan'),capital=cents(b.totalEquity)+cents(b.debt)-cents(b.cash);
 return {status:'verified_sum_without_internal_eliminations',rows:out,closingOperatingCapitalWan:operating/100,groupInvestedCapitalWan:capital/100,unallocatedOtherNetCapitalWan:(capital-operating)/100,notice:'稳定范围内100%合并口径经营分账加总，与集团报表核对；其他净资本含商誉等单列，不计算分业务平均ROIC或现金回报。'};
}
module.exports={capture,close,controls,capitalCashReturn,businessCapitalBridge};
