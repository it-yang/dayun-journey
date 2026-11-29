'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../src/season-period-policy');

test('season policy requires explicit supported years and never silently defaults to eight', () => {
  assert.deepEqual(P.SUPPORTED_SEASON_YEARS, [5, 8, 10]);
  assert.throws(() => P.createSeasonPolicy(undefined), { code: 'SEASON_YEARS_UNSUPPORTED' });
  assert.throws(() => P.createSeasonPolicy(6), { code: 'SEASON_YEARS_UNSUPPORTED' });
});

test('5-year season maps exactly 20 quarters and ends at Y5Q4', () => {
  const p = P.createSeasonPolicy(5);
  assert.equal(p.totalQuarters, 20);
  assert.equal(P.fromOrdinal(20, p), 'Y5Q4');
  assert.equal(P.defaultDebtMaturity(p), 'Y5Q4');
});

test('8-year season maps exactly 32 quarters and ends at Y8Q4', () => {
  const p = P.createSeasonPolicy(8);
  assert.equal(p.totalQuarters, 32);
  assert.equal(P.fromOrdinal(32, p), 'Y8Q4');
  assert.equal(P.defaultDebtMaturity(p), 'Y8Q4');
});

test('10-year season maps exactly 40 quarters and ends at Y10Q4', () => {
  const p = P.createSeasonPolicy(10);
  assert.equal(p.totalQuarters, 40);
  assert.equal(P.fromOrdinal(40, p), 'Y10Q4');
  assert.equal(P.defaultDebtMaturity(p), 'Y10Q4');
});

test('all ordinal-period round trips are lossless for 5, 8 and 10 years', () => {
  for (const years of P.SUPPORTED_SEASON_YEARS) {
    const p = P.createSeasonPolicy(years);
    for (let n = 1; n <= p.totalQuarters; n++) {
      assert.equal(P.toOrdinal(P.fromOrdinal(n, p), p), n);
    }
  }
});

test('period normalization rejects out-of-season and malformed periods', () => {
  assert.throws(() => P.normalizePeriod('Y6Q1', P.createSeasonPolicy(5)), { code: 'PERIOD_OUT_OF_RANGE' });
  assert.throws(() => P.normalizePeriod('Y9Q1', P.createSeasonPolicy(8)), { code: 'PERIOD_OUT_OF_RANGE' });
  assert.throws(() => P.normalizePeriod('Y11Q1', P.createSeasonPolicy(10)), { code: 'PERIOD_OUT_OF_RANGE' });
  assert.throws(() => P.normalizePeriod('Y5Q5', P.createSeasonPolicy(5)), { code: 'PERIOD_INVALID' });
  assert.throws(() => P.normalizePeriod(21, P.createSeasonPolicy(5)), { code: 'PERIOD_OUT_OF_RANGE' });
});

test('crisis actions are year-end only under each supported season policy', () => {
  for (const years of P.SUPPORTED_SEASON_YEARS) {
    const p = P.createSeasonPolicy(years);
    assert.equal(P.isYearEnd(`Y${years}Q4`, p), true);
    assert.equal(P.isYearEnd(`Y${years}Q3`, p), false);
  }
});

test('policy object tampering is rejected before period conversion', () => {
  const bad = { years: 10, quartersPerYear: 4, totalQuarters: 32, finalPeriodId: 'Y8Q4' };
  assert.throws(() => P.fromOrdinal(40, bad), { code: 'SEASON_POLICY_INVALID' });
});
