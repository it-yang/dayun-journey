'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const SOCE = require('../src/equity-statement');
const matrix = require('./transaction-coverage-17h.json');

test('17H-TX-01 all 16 transaction classes have an explicit financial mapping', () => {
  assert.equal(matrix.transactions.length,16);
  const codes = matrix.transactions.map(x=>x.code);
  assert.equal(new Set(codes).size,16);
  for (const item of matrix.transactions) {
    assert.ok(SOCE.TRANSACTION_EFFECTS[item.code], item.code);
    assert.ok(item.preconditions.length >= 1, item.code);
    assert.ok(item.steps.length >= 6, item.code);
    assert.ok(item.assertions.includes('balance_sheet_reconciliation'), item.code);
    assert.ok(item.assertions.includes('ledger_reconciliation'), item.code);
    assert.ok(item.assertions.includes('restart_persistence'), item.code);
    assert.ok(item.assertions.includes('rollback_on_failure'), item.code);
  }
});

test('17H-TX-02 no transaction class is falsely marked browser-e2e passed', () => {
  assert.ok(matrix.transactions.every(x=>x.browserE2E.status==='not_run'));
  assert.equal(matrix.summary.browserE2EPassed,0);
});

test('17H-TX-03 each journey has actor, approval, period, settlement and audit steps', () => {
  for (const item of matrix.transactions) {
    const joined = item.steps.join('|');
    for (const token of ['actor_authorization','host_approval','period_lock','quarter_settlement','audit_trail']) {
      assert.ok(joined.includes(token), `${item.code} missing ${token}`);
    }
  }
});

test('17H-TX-04 5/8/10-year transaction period boundary matrix is explicit', () => {
  const periods = require('./period-boundary-coverage-17h.json');
  assert.deepEqual(periods.requiredSeasonYears,[5,8,10]);
  assert.deepEqual(periods.requiredQuarterCounts,[20,32,40]);
  assert.ok(periods.requiredAssertions.includes('crisis_action_accepts_y5q4_y8q4_y10q4'));
  assert.equal(periods.status,'not_run_against_17g_main_engine');
});
