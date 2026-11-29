'use strict';

/**
 * RC4.2.0-17H isolated patch candidate.
 * Statement of changes in equity (SOCE) roll-forward for the teaching model.
 * All amounts use the same unit as the source balance sheet (currently 万元).
 * This module is deliberately side-effect free and does not mutate source objects.
 */

const COMPONENTS = Object.freeze([
  'shareCapital',
  'capitalReserve',
  'surplusReserve',
  'retainedEarnings',
  'otherComprehensiveIncome',
  'treasuryShares',
  'otherEquity'
]);

const EVENT_TYPES = Object.freeze([
  'net_profit',
  'owner_contribution',
  'owner_distribution',
  'oci',
  'reserve_transfer',
  'debt_to_equity',
  'debt_haircut_pnl',
  'debt_haircut_direct_equity',
  'debt_haircut_capital_reserve',
  'liquidation_distribution',
  'liquidation_close',
  'equity_transfer',
  'debt_repayment',
  'asset_purchase',
  'asset_disposal_pnl',
  'manual_adjustment'
]);

const round = value => Math.round((value + Number.EPSILON) * 100) / 100;
const fail = (code, message, details = {}) => {
  throw Object.assign(new Error(message), { code, details });
};

function money(value, field = 'amount', { allowNegative = false } = {}) {
  if (!Number.isFinite(value)) fail('SOCE_AMOUNT_INVALID', `${field}必须为有限数字`, { field, value });
  if (!allowNegative && value < 0) fail('SOCE_AMOUNT_NEGATIVE', `${field}不能为负数`, { field, value });
  return round(value);
}

function emptyEquity() {
  return Object.fromEntries(COMPONENTS.map(key => [key, 0]));
}

function normalizeEquity(input = {}) {
  const out = emptyEquity();
  for (const key of COMPONENTS) out[key] = money(input[key] ?? 0, key, { allowNegative: ['retainedEarnings', 'otherComprehensiveIncome', 'treasuryShares', 'otherEquity'].includes(key) });
  return out;
}

function fromBalanceSheet(balance = {}) {
  // Compatibility bridge for the current candidate balance sheet.
  // Do not invent a split for the legacy aggregated otherEquity field.
  return normalizeEquity({
    shareCapital: balance.shareCapital ?? 0,
    retainedEarnings: balance.retainedEarnings ?? 0,
    otherEquity: balance.otherEquity ?? 0
  });
}

function totalEquity(equity) {
  return round(COMPONENTS.reduce((sum, key) => sum + (equity[key] || 0), 0));
}

function zeroDelta() {
  return Object.fromEntries(COMPONENTS.map(key => [key, 0]));
}

function validateEvent(event, seen) {
  if (!event || typeof event !== 'object') fail('SOCE_EVENT_INVALID', '权益变动事件必须为对象');
  if (typeof event.id !== 'string' || !event.id.trim()) fail('SOCE_EVENT_ID_REQUIRED', '权益变动事件编号不能为空');
  if (seen.has(event.id)) fail('SOCE_EVENT_DUPLICATE', '权益变动事件编号重复', { id: event.id });
  if (!EVENT_TYPES.includes(event.type)) fail('SOCE_EVENT_TYPE_UNSUPPORTED', '权益变动事件类型不支持', { type: event.type });
  seen.add(event.id);
}

function eventDelta(event, current) {
  const d = zeroDelta();
  const amountMayBeNegative = ['net_profit', 'asset_disposal_pnl', 'oci'].includes(event.type);
  const amount = event.amount === undefined ? 0 : money(event.amount, `${event.id}.amount`, { allowNegative: amountMayBeNegative });
  switch (event.type) {
    case 'net_profit':
    case 'asset_disposal_pnl':
    case 'debt_haircut_pnl':
      d.retainedEarnings = amount;
      break;
    case 'owner_contribution':
    case 'debt_to_equity': {
      const shareCapitalPart = event.shareCapitalPart === undefined
        ? amount
        : money(event.shareCapitalPart, `${event.id}.shareCapitalPart`);
      const capitalReservePart = event.capitalReservePart === undefined
        ? round(amount - shareCapitalPart)
        : money(event.capitalReservePart, `${event.id}.capitalReservePart`);
      if (Math.abs(round(shareCapitalPart + capitalReservePart - amount)) > 0.01) {
        fail('SOCE_SPLIT_MISMATCH', '股本与资本公积拆分金额必须等于交易金额', {
          id: event.id, amount, shareCapitalPart, capitalReservePart
        });
      }
      d.shareCapital = shareCapitalPart;
      d.capitalReserve = capitalReservePart;
      break;
    }
    case 'owner_distribution':
      if (current.retainedEarnings + 0.01 < amount) fail('SOCE_DISTRIBUTION_EXCEEDS_RETAINED_EARNINGS', '分配金额超过可分配留存收益', { id: event.id, balance: current.retainedEarnings, amount });
      d.retainedEarnings = -amount;
      break;
    case 'oci':
      d.otherComprehensiveIncome = money(event.amount, `${event.id}.amount`, { allowNegative: true });
      break;
    case 'reserve_transfer': {
      const from = event.from;
      const to = event.to;
      if (!['capitalReserve', 'surplusReserve', 'retainedEarnings', 'otherEquity'].includes(from) ||
          !['capitalReserve', 'surplusReserve', 'retainedEarnings', 'otherEquity'].includes(to) || from === to) {
        fail('SOCE_RESERVE_TRANSFER_INVALID', '公积内部结转科目非法', { id: event.id, from, to });
      }
      if (current[from] + 0.01 < amount) fail('SOCE_RESERVE_INSUFFICIENT', '转出权益科目余额不足', { id: event.id, from, balance: current[from], amount });
      d[from] = -amount;
      d[to] = amount;
      break;
    }
    case 'debt_haircut_direct_equity':
      // Compatibility treatment matching the current 17C bridge: direct retained-earnings movement.
      // The accounting policy must be explicitly reviewed before formal release.
      d.retainedEarnings = amount;
      break;
    case 'debt_haircut_capital_reserve':
      d.capitalReserve = amount;
      break;
    case 'liquidation_distribution': {
      const components = event.components || {};
      for (const key of COMPONENTS) {
        const v = components[key] === undefined ? 0 : money(components[key], `${event.id}.${key}`);
        if (v > 0.01 && v > current[key] + 0.01) fail('SOCE_LIQUIDATION_EXCEEDS_EQUITY', '清算分配不能超过对应权益科目余额', {
          id: event.id, component: key, balance: current[key], distribution: v
        });
        d[key] = -v;
      }
      break;
    }
    case 'liquidation_close':
      for (const key of COMPONENTS) d[key] = round(-current[key]);
      break;
    case 'equity_transfer':
    case 'debt_repayment':
    case 'asset_purchase':
      // Ownership transfers, debt principal repayment and asset acquisition do not directly
      // change the target company's total equity. Any realized gain/loss is a separate P&L event.
      break;
    case 'manual_adjustment': {
      const components = event.components || {};
      for (const key of COMPONENTS) {
        const v = components[key] === undefined ? 0 : money(components[key], `${event.id}.${key}`, { allowNegative: true });
        d[key] = v;
      }
      break;
    }
    default:
      fail('SOCE_EVENT_TYPE_UNSUPPORTED', '权益变动事件类型不支持', { type: event.type });
  }
  return d;
}

function buildStatement({
  teamId,
  periodId,
  openingEquity,
  events = [],
  closingEquity,
  balanceSheetEquity,
  tolerance = 0.01
}) {
  const opening = normalizeEquity(openingEquity);
  const current = { ...opening };
  const seen = new Set();
  const normalizedEvents = [];
  const movements = zeroDelta();
  const eventSummaries = [];

  for (const event of events) {
    validateEvent(event, seen);
    const delta = eventDelta(event, current);
    for (const key of COMPONENTS) {
      current[key] = round(current[key] + delta[key]);
      movements[key] = round(movements[key] + delta[key]);
    }
    normalizedEvents.push({
      id: event.id,
      type: event.type,
      sourceType: event.sourceType || null,
      sourceId: event.sourceId || null,
      periodId: event.periodId || periodId || null,
      delta
    });
    eventSummaries.push({ id: event.id, type: event.type, totalEquityDelta: totalEquity(delta) });
  }

  const closing = normalizeEquity(closingEquity === undefined ? current : closingEquity);
  const componentDifferences = Object.fromEntries(COMPONENTS.map(key => [key, round(closing[key] - current[key])]));
  const componentReconciled = COMPONENTS.every(key => Math.abs(componentDifferences[key]) <= tolerance);
  const openingTotal = totalEquity(opening);
  const movementTotal = totalEquity(movements);
  const closingTotal = totalEquity(closing);
  const balanceSheetDifference = balanceSheetEquity === undefined
    ? null
    : round(closingTotal - money(balanceSheetEquity, 'balanceSheetEquity', { allowNegative: true }));
  const balanceSheetReconciled = balanceSheetDifference === null || Math.abs(balanceSheetDifference) <= tolerance;

  return {
    schemaVersion: 1,
    teamId: teamId || null,
    periodId: periodId || null,
    unit: 'source_balance_sheet_unit',
    opening,
    movements,
    events: normalizedEvents,
    eventSummaries,
    closing,
    totals: {
      opening: openingTotal,
      movement: movementTotal,
      closing: closingTotal,
      expectedClosing: round(openingTotal + movementTotal)
    },
    reconciliation: {
      componentDifferences,
      componentReconciled,
      balanceSheetDifference,
      balanceSheetReconciled,
      ok: componentReconciled && balanceSheetReconciled
    }
  };
}

const TRANSACTION_EFFECTS = Object.freeze({
  'CON-01': { name: '客户服务合同', path: 'net_profit', note: '服务收入、履约成本和违约金通过当期净利润进入留存收益' },
  'CON-02': { name: '车辆租赁合同', path: 'net_profit', note: '租金收入/费用通过当期净利润进入留存收益；押金不直接改变权益' },
  'CON-03': { name: '车辆出售合同', path: 'net_profit', note: '处置损益通过当期净利润进入留存收益；资产转移本身不直接改变权益' },
  'CON-04': { name: '线路经营权转让', path: 'net_profit', note: '转让损益通过当期净利润进入留存收益' },
  'CON-05': { name: '联营合作合同', path: 'net_profit', note: '按统一市场结算确认收入成本，利润分配不得重复确认' },
  'CON-06': { name: '股权转让合同', path: 'ownership_only', note: '目标企业权益总额不变；买卖双方投资账面价值及处置损益另行处理' },
  'CAP-01': { name: '增资扩股', path: 'owner_contribution', note: '股东投入增加股本/资本公积，不计经营收入' },
  'CAP-02': { name: '股权转让', path: 'ownership_only', note: '股东之间转让不改变目标企业权益总额' },
  'CAP-03': { name: '股权收购', path: 'ownership_only', note: '目标企业权益总额不变；投资方确认投资资产' },
  'CAP-04': { name: '资产收购（车辆/线路权）', path: 'asset_transfer', note: '购买方资产结构变化不直接改变权益；出售方处置损益进入净利润' },
  'CAP-05': { name: '债务重整', path: 'debt_to_equity_and_haircut', note: '债转股进入股本/资本公积；债务减免按明确会计政策进入损益或权益' },
  'CAP-06': { name: '企业清算', path: 'liquidation', note: '按债权顺序分配后冲销权益，清算完成权益归零' },
  'CRI-01': { name: '偿还债务', path: 'debt_repayment', note: '偿还本金不直接改变权益；利息费用通过净利润影响留存收益' },
  'CRI-02': { name: '救助增资', path: 'owner_contribution', note: '救助资金按增资处理，不计经营收入' },
  'CRI-03': { name: '债转股', path: 'debt_to_equity', note: '负债转为股本/资本公积，不形成经营收入' },
  'CRI-04': { name: '债务减免', path: 'haircut_policy', note: '必须区分债权人身份和适用会计政策，避免损益与权益重复计入' }
});

function mapTransactionToEquityEvents({
  transactionCode,
  id,
  periodId,
  teamId,
  amount,
  shareCapitalPart,
  capitalReservePart,
  netProfitDelta,
  haircutTreatment = 'direct_equity',
  haircutAmount,
  liquidationComponents
}) {
  const effect = TRANSACTION_EFFECTS[transactionCode];
  if (!effect) fail('SOCE_TRANSACTION_UNMAPPED', '交易类型尚未映射到权益变动表', { transactionCode });
  if (typeof id !== 'string' || !id.trim()) fail('SOCE_EVENT_ID_REQUIRED', '交易编号不能为空');
  const common = { periodId, teamId, sourceType: transactionCode, sourceId: id };
  const events = [];
  const add = (suffix, type, fields = {}) => events.push({ id: `${id}:${suffix}`, type, ...common, ...fields });

  if (effect.path === 'net_profit') {
    if (netProfitDelta !== undefined) add('pnl', 'net_profit', { amount: money(netProfitDelta, 'netProfitDelta', { allowNegative: true }) });
  } else if (effect.path === 'ownership_only') {
    add('ownership', 'equity_transfer', { amount: amount === undefined ? 0 : amount });
  } else if (effect.path === 'asset_transfer') {
    add('asset-transfer', 'asset_purchase', { amount: amount === undefined ? 0 : amount });
    if (netProfitDelta !== undefined) add('pnl', 'net_profit', { amount: money(netProfitDelta, 'netProfitDelta', { allowNegative: true }) });
  } else if (effect.path === 'owner_contribution') {
    if (amount !== undefined) add('contribution', 'owner_contribution', { amount, shareCapitalPart, capitalReservePart });
  } else if (effect.path === 'debt_to_equity') {
    if (amount !== undefined) add('debt-to-equity', 'debt_to_equity', { amount, shareCapitalPart, capitalReservePart });
  } else if (effect.path === 'debt_to_equity_and_haircut') {
    if (amount !== undefined) add('debt-to-equity', 'debt_to_equity', { amount, shareCapitalPart, capitalReservePart });
    if (haircutAmount !== undefined) {
      const haircutType = haircutTreatment === 'pnl'
        ? 'debt_haircut_pnl'
        : haircutTreatment === 'capital_reserve'
          ? 'debt_haircut_capital_reserve'
          : haircutTreatment === 'direct_equity'
            ? 'debt_haircut_direct_equity'
            : null;
      if (!haircutType) fail('SOCE_HAIRCUT_TREATMENT_INVALID', '债务减免会计处理方式非法', { haircutTreatment });
      add('haircut', haircutType, { amount: haircutAmount });
    }
  } else if (effect.path === 'liquidation') {
    if (liquidationComponents) add('liquidation-distribution', 'liquidation_distribution', { components: liquidationComponents });
    add('liquidation-close', 'liquidation_close');
  } else if (effect.path === 'debt_repayment') {
    add('principal-repayment', 'debt_repayment', { amount: amount === undefined ? 0 : amount });
    if (netProfitDelta !== undefined) add('interest-pnl', 'net_profit', { amount: money(netProfitDelta, 'netProfitDelta', { allowNegative: true }) });
  } else if (effect.path === 'haircut_policy') {
    if (amount !== undefined) {
      const type = haircutTreatment === 'pnl'
        ? 'debt_haircut_pnl'
        : haircutTreatment === 'capital_reserve'
          ? 'debt_haircut_capital_reserve'
          : haircutTreatment === 'direct_equity'
            ? 'debt_haircut_direct_equity'
            : null;
      if (!type) fail('SOCE_HAIRCUT_TREATMENT_INVALID', '债务减免会计处理方式非法', { haircutTreatment });
      add('haircut', type, { amount });
    }
  }
  return { transactionCode, effect, events };
}

module.exports = {
  COMPONENTS,
  EVENT_TYPES,
  TRANSACTION_EFFECTS,
  emptyEquity,
  normalizeEquity,
  fromBalanceSheet,
  totalEquity,
  buildStatement,
  mapTransactionToEquityEvents
};
