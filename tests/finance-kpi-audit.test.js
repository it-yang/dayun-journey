const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../src/finance');
const opening = {
  cash:100, accountsReceivable:20, fixedAssetsGross:200, accumulatedDepreciation:40,
  debt:80, shareCapital:200
};
const closing = {
  cash:120, accountsReceivable:30, fixedAssetsGross:220, accumulatedDepreciation:50,
  debt:70, shareCapital:220, retainedEarnings:30
};
const incomeStatement = { revenue:180, directCost:90, operatingProfit:30, netProfit:20 };
test('AUD36: ROIC/ROA/ROE use average balances and transparent definitions', () => {
  const k = F.capitalEfficiencyMetrics({
    openingBalanceSheet:opening, closingBalanceSheet:closing, incomeStatement,
    cashFlow:{operatingCashFlow:25}, taxRate:.25
  });
  assert.equal(k.averages.totalAssets,300);
  assert.equal(k.averages.totalEquity,225);
  assert.equal(k.averages.investedCapital,190);
  assert.equal(k.numerator.nopat,22.5);
  assert.equal(k.metrics.roicPct,11.84);
  assert.equal(k.metrics.roaPct,6.67);
  assert.equal(k.metrics.roePct,8.89);
  assert.equal(k.metrics.assetTurnover,.6);
  assert.equal(k.metrics.cashReturnOnInvestedCapitalPct,13.16);
});
test('AUD36: segment capital returns are separated and do not fabricate missing denominators', () => {
  const k = F.capitalEfficiencyMetrics({
    openingBalanceSheet:opening, closingBalanceSheet:closing, incomeStatement,
    segments:[{name:'便民快巴',revenue:60,operatingProfit:8,investedCapital:50},{name:'包车',revenue:120,operatingProfit:22,investedCapital:0}]
  });
  assert.equal(k.segments[0].roicPct,12);
  assert.equal(k.segments[1].roicPct,null);
  assert.equal(k.segments[1].capitalTurnover,null);
});
test('AUD10: equity movement statement reconciles contributions, profit, dividends and adjustments', () => {
  const stmt=F.equityMovementStatement({
    opening, closing, netProfit:20,
    movements:{capitalContributions:20,dividends:0,retainedEarningsAdjustments:10}
  });
  assert.equal(stmt.openingEquity,200);
  assert.equal(stmt.closingEquity,250);
  assert.equal(stmt.ok,true);
  assert.equal(stmt.componentDifferences.totalEquity,0);
});
test('AUD10: equity movement statement rejects unexplained equity differences', () => {
  assert.throws(()=>F.equityMovementStatement({
    opening, closing:{...closing,retainedEarnings:31}, netProfit:20,
    movements:{capitalContributions:20,retainedEarningsAdjustments:10}
  }),e=>e.code==='EQUITY_MOVEMENT_RECONCILIATION_FAILED');
});
test('AUD11: financial KPI pack combines working capital, equity and capital efficiency', () => {
  const pack=F.financialKpiPack({
    openingBalanceSheet:opening, closingBalanceSheet:closing, incomeStatement,
    cashFlow:{operatingCashFlow:25}, periodDays:90,
    invoices:[{amount:20,daysPastDue:0},{amount:10,daysPastDue:45}],
    segments:[{name:'便民快巴',revenue:60,operatingProfit:8,investedCapital:50}]
  });
  assert.equal(pack.workingCapital.agingTotal,30);
  assert.equal(pack.workingCapital.overdueReceivables,10);
  assert.equal(pack.capitalEfficiency.metrics.roicPct,11.84);
  assert.equal(pack.equityMovement.ok,true);
  assert.equal(pack.balanceSheetReconciliation,0);
});
test('AUD36: negative or zero denominators return null instead of misleading ratios', () => {
  const noEquity={cash:100, debt:100, otherLiabilities:0};
  const k=F.capitalEfficiencyMetrics({
    openingBalanceSheet:noEquity, closingBalanceSheet:noEquity,
    incomeStatement:{revenue:0,directCost:0,operatingProfit:5,netProfit:2}
  });
  assert.equal(k.metrics.roicPct,null);
  assert.equal(k.metrics.roePct,null);
  assert.equal(k.metrics.assetTurnover,0);
  assert.ok(k.unavailableReasons.roicPct);
});

test('AUD36/AUD11: quarter engine persists management KPIs and working-capital indicators in each settlement row', () => {
  const L=require('../src/league');
  const config=structuredClone(require('../config/league.json'));
  const state=L.initial(config);
  const next=L.runQuarter(state,L.plans(state,1,'equal'),{});
  const row=next.history[0].rows[0];
  assert.ok(row.managementMetrics);
  assert.ok(Number.isFinite(row.managementMetrics.capitalEfficiency.metrics.roicPct));
  assert.ok(Number.isFinite(row.managementMetrics.capitalEfficiency.metrics.roaPct));
  assert.ok(Number.isFinite(row.managementMetrics.capitalEfficiency.metrics.roePct));
  assert.ok(Number.isFinite(row.managementMetrics.workingCapital.dso));
  assert.ok(Math.abs(row.statements.balanceSheet.balanceDifference)<=0.01);
});
