'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const League = require('../src/league');
const Tx = require('../src/quarterly-transactions');
const Contracts = require('../src/contracts');

function setup() {
  const league = League.initial();
  const tx = Tx.create(league);
  return { league, tx, decisions: League.plans(league, 1, 'equal') };
}
function activate(tx, input) {
  let c = Tx.addContract(tx, input);
  c = Tx.updateContract(tx, c.id, 'offer', input.proposerId);
  c = Tx.updateContract(tx, c.id, 'accept', input.counterpartyId);
  c = Tx.updateContract(tx, c.id, 'approve', 'host');
  c = Tx.updateContract(tx, c.id, 'activate', 'host');
  return c;
}
const serviceContract = (id='C-SVC-1') => ({
  id, type:'customer_service', proposerId:'T1', counterpartyId:'CUSTOMER-1',
  startPeriod:'Y1Q1', endPeriod:'Y2Q4',
  terms:{providerTeamId:'T1',customerId:'CUSTOMER-1',customerName:'示例企业客户',businessId:'enterprise_commute',marketPoolId:'enterprise_mobility',committedUnits:120,unitPrice:1000,penaltyRate:0.1,defaultThreshold:0.5}
});

test('季度交易：客户服务合同履约进入同一季度三表、总账和历史记录', () => {
  const {league,tx,decisions}=setup();
  const c=activate(tx,serviceContract());
  Tx.stageContractSettlement(tx,c.id,{deliveredUnits:100},'Y1Q1');
  const baseline=League.runQuarter(league,decisions,{});
  const out=Tx.settle(tx,league,decisions,{});
  const t=out.league.teams.find(x=>x.id==='T1');
  const baseT=baseline.teams.find(x=>x.id==='T1');
  const row=out.league.history[0].rows.find(x=>x.teamId==='T1');
  const baseRow=baseline.history[0].rows.find(x=>x.teamId==='T1');
  assert.equal(out.league.period,1);
  assert.equal(t.balance.accountsReceivable,baseT.balance.accountsReceivable+10);
  assert.equal(row.statements.incomeStatement.revenue,baseRow.statements.incomeStatement.revenue+10);
  assert.equal(out.transactions.ledger.journals.filter(j=>j.source!=='modeled-operating-quarter').length,2);
  assert.equal(out.transactions.settlementHistory[0].periodId,'Y1Q1');
  assert.equal(out.transactions.pending.contractSettlements.length,0);
});

test('季度交易：合同重复加入同一季度被拒绝', () => {
  const {league,tx}=setup(); const c=activate(tx,serviceContract());
  Tx.stageContractSettlement(tx,c.id,{deliveredUnits:100},'Y1Q1');
  assert.throws(()=>Tx.stageContractSettlement(tx,c.id,{deliveredUnits:90},'Y1Q1'),{code:'CONTRACT_ALREADY_STAGED'});
});

test('季度交易：合同履约校验失败时原赛局和原交易存档均不变', () => {
  const {league,tx,decisions}=setup(); const c=activate(tx,serviceContract());
  Tx.stageContractSettlement(tx,c.id,{deliveredUnits:999},'Y1Q1');
  const leagueBefore=structuredClone(league),txBefore=structuredClone(tx);
  assert.throws(()=>Tx.settle(tx,league,decisions,{}),{code:'DELIVERED_UNITS_INVALID'});
  assert.deepEqual(league,leagueBefore);
  assert.deepEqual(tx,txBefore);
});

test('季度交易：跨季度待处理交易不得误结算到新期间', () => {
  const {league,tx,decisions}=setup();
  tx.pending.periodId='Y1Q2';
  assert.throws(()=>Tx.settle(tx,league,decisions,{}),{code:'TRANSACTION_PERIOD_STALE'});
});

test('季度交易：不平衡凭证批次不能部分入账', () => {
  const {league,tx,decisions}=setup();
  const c=activate(tx,serviceContract());
  Tx.stageContractSettlement(tx,c.id,{deliveredUnits:100},'Y1Q1');
  // Inject a duplicate journal ID into the staged contract settlement path after the first valid settlement has been prepared.
  tx.ledger.journalIds.push(`${c.id}:Y1Q1:revenue`);
  const before=structuredClone(tx);
  assert.throws(()=>Tx.settle(tx,league,decisions,{}),{code:'JOURNAL_DUPLICATE'});
  assert.deepEqual(tx,before);
  assert.equal(league.period,0);
});
