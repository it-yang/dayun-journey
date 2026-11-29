'use strict';
// Period-local reconciliation, not a second posting to the cumulative transaction ledger.
const Ledger=require('./ledger');
const cents=x=>{if(!Number.isFinite(x)||!Number.isSafeInteger(Math.round(x*100)))throw Error('invalid close amount');return Math.round(x*100);};
const bs={cash:1,accountsReceivable:1,inventory:1,prepayments:1,fixedAssetsGross:1,accumulatedDepreciation:-1,investments:1,otherAssets:1,accountsPayable:-1,accruedLiabilities:-1,taxPayable:-1,debt:-1,otherLiabilities:-1,shareCapital:-1,retainedEarnings:-1,otherEquity:-1};
const aliases={IntercompanyInterestReceivable:'otherAssets',IntercompanyInterestPayable:'otherLiabilities',Cash:'cash',AccountsReceivable:'accountsReceivable',LeaseReceivable:'accountsReceivable',FixedAssets:'fixedAssetsGross',AccumulatedDepreciation:'accumulatedDepreciation',EquityInvestment:'investments',RouteRightAsset:'otherAssets',LeaseDepositReceivable:'otherAssets',IntercompanyReceivable:'otherAssets',AccountsPayable:'accountsPayable',LeasePayable:'accountsPayable',CustomerCompensationPayable:'accruedLiabilities',Debt:'debt',LoanPayable:'debt',LeaseDepositLiability:'otherLiabilities',IntercompanyPayable:'otherLiabilities',PaidInCapital:'shareCapital',AssumedLiability:'otherLiabilities',AcquiredAsset:'otherAssets',LoanReceivable:'otherAssets',RestructuringGain:'retainedEarnings',DebtImpairmentLoss:'retainedEarnings',Inventory:'inventory',Prepayments:'prepayments',OtherAssets:'otherAssets',AccruedLiabilities:'accruedLiabilities',TaxPayable:'taxPayable',OtherLiabilities:'otherLiabilities',OtherEquity:'otherEquity',RetainedEarnings:'retainedEarnings',ShareholderDistribution:'retainedEarnings'};
const income={IntercompanyInterestIncome:'nonOperatingIncome',AccidentLoss:'nonOperatingExpense',InsuranceRecovery:'nonOperatingIncome',OperatingRevenue:'revenue',ContractServiceRevenue:'revenue',LeaseIncome:'revenue',MarketRevenueReallocation:'revenue',JointOperationRevenueShare:'revenue',EnergyExpense:'directCost',OtherDirectCost:'directCost',OperatingCostReallocation:'directCost',JointOperationDirectCost:'directCost',OperatingExpense:'operatingExpenses',ContractPenaltyExpense:'operatingExpenses',LeaseExpense:'operatingExpenses',InterestExpense:'interestExpense',IncomeTaxExpense:'incomeTax',DepreciationExpense:'depreciation',AssetDisposalGain:'nonOperatingIncome',InvestmentDisposalGain:'nonOperatingIncome',AssetDisposalLoss:'nonOperatingExpense',InvestmentDisposalLoss:'nonOperatingExpense',LiquidationDistributionGain:'nonOperatingIncome',LiquidationExpense:'nonOperatingExpense',CreditorShortfallDischarge:'nonOperatingIncome'};
const incomeSign=k=>['revenue','nonOperatingIncome'].includes(k)?-1:1;
function buildOpening(teamId,periodId,opening){
 const entries=Object.entries(bs).flatMap(([account,sign])=>{const amount=cents(opening[account])*sign;return amount?[{teamId,account,side:amount>0?'debit':'credit',amount:Math.abs(amount)/100}]:[];});
 const j={id:`OPEN:${periodId}:${teamId}`,periodId,source:'period-opening-snapshot-not-posted',entries};
 if(entries.length) {Ledger.validateJournal(j);if(entries.reduce((s,e)=>s+(e.side==='debit'?1:-1)*cents(e.amount),0)!==0)throw Error('opening snapshot unbalanced');}
 return j;
}
function auditTeam({teamId,periodId,opening,row,journals}){
 const openingJournal=buildOpening(teamId,periodId,opening),balances={},pnl={},unknown={},cashClass={operatingCashFlow:0,investingCashFlow:0,financingCashFlow:0},unclassifiedCash=[];
 let clearing=0;
 for(const e of openingJournal.entries)balances[e.account]=(e.side==='debit'?1:-1)*cents(e.amount);
 for(const j of journals){if(j.periodId!==periodId)throw Error('quarter audit period mismatch');Ledger.validateJournal(j);
 const own=j.entries.filter(e=>e.teamId===teamId), cash=own.filter(e=>e.account==='Cash').reduce((n,e)=>n+(e.side==='debit'?1:-1)*cents(e.amount),0);
 if(own.some(e=>e.account==='Cash')){const accounts=new Set(own.map(e=>e.account));let bucket;
 if(accounts.has('PaidInCapital')||accounts.has('LoanPayable')||accounts.has('Debt')||accounts.has('LoanReceivable'))bucket='financingCashFlow';
 else if(j.id.endsWith(':battery-disposed-gain')||(j.memo==='线路经营权转让及资产处置'&&j.id.endsWith(':seller')&&accounts.size===2&&accounts.has('Cash')&&accounts.has('AssetDisposalGain'))||accounts.has('FixedAssets')||accounts.has('RouteRightAsset')||accounts.has('EquityInvestment')||accounts.has('AcquiredAsset')||(accounts.has('Asset')&&j.memo==='资产出售及负债转移'))bucket='investingCashFlow';
 else if([...accounts].every(a=>['Cash','AccountsReceivable','AccountsPayable','AccidentLoss','InsuranceRecovery','OperatingExpense','InterestExpense','IntercompanyInterestIncome','IntercompanyInterestReceivable','IntercompanyInterestPayable','IncomeTaxExpense','LeaseDepositLiability','LeaseDepositReceivable'].includes(a)))bucket='operatingCashFlow';
 if(own.filter(e=>e.account==='Cash').length!==1||[...accounts].some(a=>a.startsWith('Liability:')||['ShareholderDistribution','LiquidationExpense','CreditorShortfallDischarge','LiquidationDistributionGain'].includes(a)))bucket=null;
 if(j.source==='liquidation-main-ledger'&&own.filter(e=>e.account==='Cash').length===1){
   if(accounts.has('LiquidationClaimsClearing')&&['secured','employee','tax','ordinary','subordinated'].includes(j.claimClass))bucket=['secured','subordinated'].includes(j.claimClass)?'financingCashFlow':'operatingCashFlow';
   else if(accounts.has('ShareholderDistribution'))bucket='financingCashFlow';
   else if(accounts.has('LiquidationExpense'))bucket='operatingCashFlow';
   else if([...accounts].some(a=>['FixedAssets','OtherAssets','Inventory','Prepayments','AssetDisposalGain','AssetDisposalLoss'].includes(a)))bucket='investingCashFlow';
 }
 if(j.memo==='股东清算剩余分配及投资核销'&&own.filter(e=>e.account==='Cash').length===1)bucket='investingCashFlow';
 if(j.memo==='清算债权人收款及损失确认'&&own.filter(e=>e.account==='Cash').length===1)bucket=accounts.has('LoanReceivable')?'investingCashFlow':accounts.has('AccountsReceivable')?'operatingCashFlow':null;
 if(bucket)cashClass[bucket]+=cash;else unclassifiedCash.push({journalId:j.id,netCash:cash/100});}
 for(const e of j.entries){if(e.teamId!==teamId)continue;const n=cents(e.amount)*(e.side==='debit'?1:-1);const b=e.account==='Asset'&&j.id.startsWith('CAP:')&&j.memo==='资产出售及负债转移'?'otherAssets':aliases[e.account],i=income[e.account];if(e.account==='LiquidationClaimsClearing'&&j.source==='liquidation-main-ledger')clearing+=n;else if(b)balances[b]=(balances[b]||0)+n;else if(i)pnl[i]=(pnl[i]||0)+n;else unknown[e.account]=(unknown[e.account]||0)+n;}}
 const netProfit=-Object.values(pnl).reduce((a,b)=>a+b,0);
 // Close the mapped P&L accounts into retained earnings in the period-local projection only.
 const closeEntries=Object.entries(pnl).filter(([,n])=>n).map(([account,n])=>({teamId,account,side:n>0?'credit':'debit',amount:Math.abs(n)/100}));
 if(netProfit)closeEntries.push({teamId,account:'retainedEarnings',side:netProfit>0?'credit':'debit',amount:Math.abs(netProfit)/100});
 const closingJournal={id:`CLOSE:${periodId}:${teamId}`,periodId,source:'period-pnl-projection-not-posted',entries:closeEntries};
 if(closeEntries.length)Ledger.validateJournal(closingJournal);
 balances.retainedEarnings=(balances.retainedEarnings||0)-netProfit;
 const differences=[];const compare=(scope,field,actual,expected)=>{if(actual!==expected)differences.push({scope,field,actual:actual/100,expected:expected/100,difference:(actual-expected)/100});};
 for(const [k,sign] of Object.entries(bs))compare('balanceSheet',k,(balances[k]||0)*sign,cents(row.statements.balanceSheet[k]));
 for(const k of new Set(Object.values(income)))compare('incomeStatement',k,(pnl[k]||0)*incomeSign(k),cents(row.statements.incomeStatement[k]??0));
 compare('incomeStatement','netProfit',netProfit,cents(row.statements.incomeStatement.netProfit));
 compare('cashFlow','netCashChange',(balances.cash||0)-cents(opening.cash),cents(row.statements.cashFlow.netCashChange));
 for(const [k,v] of Object.entries(cashClass))compare('cashFlow',k,v,cents(row.statements.cashFlow[k]));
 compare('clearing','LiquidationClaimsClearing',clearing,0);
 const unmappedAccounts=Object.entries(unknown).map(([account,net])=>({account,netDebit:net/100}));
 return {teamId,periodId,status:differences.length||unmappedAccounts.length||unclassifiedCash.length?'review-required':'reconciled',openingJournal,closingJournal,differences,unmappedAccounts,unclassifiedCash,source:'period-local-audit-not-cumulative-posting'};
}
function canonicalAccount(e,j){
 if(e.account==='LiquidationClaimsClearing'&&j.source==='liquidation-main-ledger')return 'LiquidationClaimsClearing';
 const b=e.account==='Asset'&&j.id.startsWith('CAP:')&&j.memo==='资产出售及负债转移'?'otherAssets':aliases[e.account];
 return b||income[e.account]||null;
}
module.exports={buildOpening,auditTeam,canonicalAccount,balanceSigns:bs,incomeFields:[...new Set(Object.values(income))]};
