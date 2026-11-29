#!/usr/bin/env node
'use strict';
const L=require('../src/league');
const Season=require('../src/season-format');
const results=[];
for(const years of [5,8,10]){
  const config=structuredClone(require('../config/league.json'));config.years=years;
  const state=L.simulate({config,mode:'equal'});
  results.push({
    season:Season.describe(years),
    periodsCompleted:state.period,
    finalPeriod:state.history.at(-1).periodId,
    annualSummary:L.summary(state).annual.map(x=>({year:x.year,revenueWan:x.revenueWan,profitWan:x.profitWan})),
    teamCount:state.teams.length,
    allBalanceSheetsBalanced:state.history.every(h=>h.rows.every(r=>Math.abs(r.statements.balanceSheet.balanceDifference)<=.01))
  });
}
process.stdout.write(JSON.stringify({version:'RC4.2.0-17G',results},null,2)+'\n');
