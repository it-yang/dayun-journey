#!/usr/bin/env node
'use strict';
const L = require('../src/league');
const state = L.simulate();
const rows = state.history.map(h => ({
  periodId: h.periodId,
  teams: h.rows.map(r => ({
    teamId: r.teamId,
    revenueWan: r.statements.incomeStatement.revenue,
    netProfitWan: r.statements.incomeStatement.netProfit,
    balanceSheetDifferenceWan: r.statements.balanceSheet.balanceDifference,
    kpis: r.managementMetrics ? {
      roicPct: r.managementMetrics.capitalEfficiency.metrics.roicPct,
      roaPct: r.managementMetrics.capitalEfficiency.metrics.roaPct,
      roePct: r.managementMetrics.capitalEfficiency.metrics.roePct,
      assetTurnover: r.managementMetrics.capitalEfficiency.metrics.assetTurnover,
      dso: r.managementMetrics.workingCapital.dso,
      dpo: r.managementMetrics.workingCapital.dpo,
      cashConversionCycle: r.managementMetrics.workingCapital.cashConversionCycle
    } : null
  }))
}));
process.stdout.write(JSON.stringify({version:'RC4.2.0-17F',periods:state.period,rows},null,2)+'\n');
