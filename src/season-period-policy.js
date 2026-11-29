'use strict';

const SUPPORTED_SEASON_YEARS = Object.freeze([5, 8, 10]);
const QUARTERS_PER_YEAR = 4;

function fail(code, message, details = {}) {
  throw Object.assign(new Error(message), { code, details });
}

function createSeasonPolicy(years) {
  if (!SUPPORTED_SEASON_YEARS.includes(years)) {
    fail('SEASON_YEARS_UNSUPPORTED', '赛季年限必须显式选择5年、8年或10年', {
      years,
      supported: SUPPORTED_SEASON_YEARS
    });
  }
  return Object.freeze({
    years,
    quartersPerYear: QUARTERS_PER_YEAR,
    totalQuarters: years * QUARTERS_PER_YEAR,
    finalPeriodId: `Y${years}Q4`
  });
}

function assertPolicy(policy) {
  if (!policy || !SUPPORTED_SEASON_YEARS.includes(policy.years) ||
      policy.quartersPerYear !== QUARTERS_PER_YEAR ||
      policy.totalQuarters !== policy.years * QUARTERS_PER_YEAR ||
      policy.finalPeriodId !== `Y${policy.years}Q4`) {
    fail('SEASON_POLICY_INVALID', '赛季策略缺失或字段不一致');
  }
}

function fromOrdinal(ordinal, policy) {
  assertPolicy(policy);
  if (!Number.isInteger(ordinal) || ordinal < 1 || ordinal > policy.totalQuarters) {
    fail('PERIOD_OUT_OF_RANGE', '季度序号超出当前赛季范围', {
      ordinal,
      totalQuarters: policy.totalQuarters
    });
  }
  const year = Math.floor((ordinal - 1) / QUARTERS_PER_YEAR) + 1;
  const quarter = ((ordinal - 1) % QUARTERS_PER_YEAR) + 1;
  return `Y${year}Q${quarter}`;
}

function normalizePeriod(value, policy) {
  assertPolicy(policy);
  if (Number.isInteger(value)) return fromOrdinal(value, policy);
  if (typeof value !== 'string') {
    fail('PERIOD_INVALID', '期间必须为季度序号或YxQy格式');
  }
  const match = /^Y(\d+)Q([1-4])$/.exec(value);
  if (!match) fail('PERIOD_INVALID', '期间格式必须为Y1Q1至赛季末季度');
  const year = Number(match[1]);
  const quarter = Number(match[2]);
  if (!Number.isInteger(year) || year < 1 || year > policy.years) {
    fail('PERIOD_OUT_OF_RANGE', '季度年份超出当前赛季范围', {
      periodId: value,
      seasonYears: policy.years
    });
  }
  return `Y${year}Q${quarter}`;
}

function toOrdinal(value, policy) {
  const periodId = normalizePeriod(value, policy);
  const match = /^Y(\d+)Q([1-4])$/.exec(periodId);
  return (Number(match[1]) - 1) * QUARTERS_PER_YEAR + Number(match[2]);
}

function yearOf(value, policy) {
  const periodId = normalizePeriod(value, policy);
  return Number(/^Y(\d+)Q/.exec(periodId)[1]);
}

function isYearEnd(value, policy) {
  return normalizePeriod(value, policy).endsWith('Q4');
}

function defaultDebtMaturity(policy) {
  assertPolicy(policy);
  return policy.finalPeriodId;
}

module.exports = {
  SUPPORTED_SEASON_YEARS,
  QUARTERS_PER_YEAR,
  createSeasonPolicy,
  normalizePeriod,
  toOrdinal,
  fromOrdinal,
  yearOf,
  isYearEnd,
  defaultDebtMaturity
};
