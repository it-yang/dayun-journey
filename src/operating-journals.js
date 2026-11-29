'use strict';
// Operating movements only, before contractual/capital adjustments. Unit: 0.01 万元.
const cents=x=>{if(!Number.isFinite(x)||!Number.isSafeInteger(Math.round(x*100)))throw Error('invalid operating amount');return Math.round(x*100);};
function buildOperatingJournals(opening,row,periodId){
 const {teamId,statements:f}=row,b=f.balanceSheet,i=f.incomeStatement,cf=f.cashFlow;
 const journals=[],net={};
 function post(kind,debit,credit,n){if(n<0)return post(kind,credit,debit,-n);if(!n)return;const entries=[{teamId,account:debit,side:'debit',amount:n/100},{teamId,account:credit,side:'credit',amount:n/100}];journals.push({id:`OP:${periodId}:${teamId}:${kind}`,periodId,source:'modeled-operating-quarter',moneyUnit:'万元',entries});net[debit]=(net[debit]||0)+n;net[credit]=(net[credit]||0)-n;}
 const delta=k=>cents(b[k])-cents(opening[k]);
 const energy=cents((row.energyLedger?.energyCostYuan??0)/10000),direct=cents(i.directCost);
 if(energy<0||energy>direct||(!row.exited&&!row.energyLedger))throw Error('operating energy mismatch');
 post('revenue','AccountsReceivable','OperatingRevenue',cents(i.revenue));
 const claimTiming=row.lifecycleSummary?.insurance?.timing;
 const accruedRecovery=cents(claimTiming?.recognizedRecoveryWan??0),collectedRecovery=cents(claimTiming?.cashCollectedWan??0);
 if(claimTiming&&(cents(claimTiming.openingClaimReceivableWan)!==collectedRecovery||cents(claimTiming.closingClaimReceivableWan)!==accruedRecovery||accruedRecovery!==cents(row.lifecycleSummary.insurance.recoveryWan)||collectedRecovery>cents(opening.accountsReceivable)))throw Error('insurance receivable timing mismatch');
 post('collections','Cash','AccountsReceivable',cents(i.revenue)-delta('accountsReceivable')+accruedRecovery-collectedRecovery);
 post('energy','EnergyExpense','AccountsPayable',energy);
 post('other-direct','OtherDirectCost','AccountsPayable',direct-energy);
 post('supplier-payment','AccountsPayable','Cash',direct+delta('accountsPayable')*-1);
 for(const [key,account] of [['operatingExpenses','OperatingExpense'],['interestExpense','InterestExpense'],['incomeTax','IncomeTaxExpense']])post(key,account,'Cash',cents(i[key]));
 const ba=row.batteryAsset||{};
 post('accident-loss','AccidentLoss','Cash',cents(i.nonOperatingExpense??0)-cents(ba.loss??0));
 if(claimTiming){if(accruedRecovery!==cents(i.nonOperatingIncome??0)-cents(ba.gain??0))throw Error('insurance accrual mismatch');post('insurance-recovery','AccountsReceivable','InsuranceRecovery',accruedRecovery);post('insurance-collection','Cash','AccountsReceivable',collectedRecovery);}
 else post('insurance-recovery','Cash','InsuranceRecovery',cents(i.nonOperatingIncome??0)-cents(ba.gain??0));
 const proceeds=cents(ba.proceeds??0),book=cents(ba.bookDisposed??0),disposedDep=cents(ba.depDisposed??0),gain=cents(ba.gain??0),loss=cents(ba.loss??0);
 post('battery-disposed-dep','AccumulatedDepreciation','FixedAssets',disposedDep);
 post('battery-disposed-loss','AssetDisposalLoss','FixedAssets',loss);
 post('battery-disposed-recovery','Cash','FixedAssets',book-loss);
 post('battery-disposed-gain','Cash','AssetDisposalGain',gain);
 if(proceeds!==book-loss+gain)throw Error('battery disposal reconciliation');
 post('depreciation','DepreciationExpense','AccumulatedDepreciation',cents(i.depreciation));
 const noncashLease=cents(row.vehicleFinance?.noncashLeaseWan??0);
 post('capex','FixedAssets','Cash',cents(row.capex)-noncashLease);
 post('lease-initial-recognition','FixedAssets','Debt',noncashLease);
 post('draw','Cash','Debt',cents(row.draw));
 const vfDraw=cents(row.vehicleFinance?.proceedsWan??0),vfRepay=cents(row.vehicleFinance?.principalWan??0);
 post('vehicle-finance-draw','Cash','Debt',vfDraw-noncashLease);post('vehicle-finance-repay','Debt','Cash',vfRepay);
 const expected={Cash:delta('cash'),AccountsReceivable:delta('accountsReceivable'),AccountsPayable:-delta('accountsPayable'),FixedAssets:delta('fixedAssetsGross'),AccumulatedDepreciation:-delta('accumulatedDepreciation'),Debt:-delta('debt')};
 for(const [k,v] of Object.entries(expected))if(Math.abs((net[k]||0)-v)>0)throw Error(`operating ledger reconciliation: ${teamId} ${k}`);
 for(const k of ['inventory','prepayments','investments','otherAssets','accruedLiabilities','taxPayable','otherLiabilities','shareCapital','otherEquity'])if(delta(k)!==0)throw Error(`unsupported operating movement: ${k}`);
 if(delta('retainedEarnings')!==cents(i.netProfit)||cents(cf.operatingCashFlow)!== (net.Cash||0)+cents(row.capex)-proceeds-cents(row.draw)-vfDraw+vfRepay||cents(cf.investingCashFlow)!==-cents(row.capex)+noncashLease+proceeds||cents(cf.financingCashFlow)!==cents(row.draw)+vfDraw-vfRepay-noncashLease)throw Error('operating cash/profit reconciliation');
 return {journals,summary:{periodId,teamId,source:'modeled-operating-quarter',energyWan:energy/100,otherDirectWan:(direct-energy)/100,journalIds:journals.map(j=>j.id),reconciled:true}};
}
module.exports={buildOperatingJournals};
