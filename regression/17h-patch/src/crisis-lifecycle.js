'use strict';

/**
 * RC4.2.0-17H isolated crisis / restructuring lifecycle orchestration.
 * It does not calculate debt, cash, claims or accounting entries. Those remain the
 * responsibility of the existing crisis, capital and ledger engines. This module
 * enforces explicit state transitions and evidence requirements around them.
 */

const PHASES = Object.freeze(['normal','watch','protection','restructuring','recovery','liquidation','exited']);
const ACTION_TYPES = Object.freeze(['repay','rescue','debt_to_equity','haircut']);
const ALLOWED = Object.freeze({
  normal: ['watch'],
  watch: ['normal','protection'],
  protection: ['restructuring','recovery','liquidation'],
  restructuring: ['recovery','liquidation'],
  recovery: ['normal','protection'],
  liquidation: ['exited'],
  exited: []
});

const clone = value => structuredClone(value);
const fail = (code, message, details = {}) => {
  throw Object.assign(new Error(message), { code, details });
};
const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
function samePolicy(a,b) {
  const keys=['minCash','minNetAssets','minDscr','maxOverdueDebt','minOperatingCashFlow','consecutiveQuarters'];
  return !!a && !!b && keys.every(key=>a[key]===b[key]);
}
function periodOrdinal(periodId) {
  const m = /^Y(\d+)Q([1-4])$/.exec(String(periodId || ''));
  if (!m) fail('CRISIS_PERIOD_INVALID','季度编号必须为YxQ1至YxQ4格式',{periodId});
  return (Number(m[1])-1)*4 + Number(m[2]);
}

function createState({ teamId, periodId = null, openingMetrics = null }) {
  if (typeof teamId !== 'string' || !teamId.trim()) fail('CRISIS_TEAM_REQUIRED','企业编号不能为空');
  return {
    schemaVersion: 1,
    teamId,
    phase: 'normal',
    phaseEnteredAt: periodId,
    periodId,
    riskSignals: [],
    restructuringPlan: null,
    actions: [],
    recovery: { consecutiveQuarters: 0, lastEvaluatedPeriod: null, lastMetrics: null },
    liquidationReview: null,
    openingMetrics: openingMetrics ? clone(openingMetrics) : null,
    audit: []
  };
}

function requireBoolean(value, field) {
  if (value !== true) fail('CRISIS_EVIDENCE_REQUIRED', `${field}必须明确通过`, { field, value });
}

function validateRecoveryMetrics(metrics, policy) {
  if (!metrics || !policy) fail('CRISIS_RECOVERY_POLICY_REQUIRED','恢复经营必须提供当期指标和已批准的恢复阈值');
  const requiredMetrics = ['cash','netAssets','dscr','overdueDebt','operatingCashFlow'];
  const requiredPolicy = ['minCash','minNetAssets','minDscr','maxOverdueDebt','minOperatingCashFlow','consecutiveQuarters'];
  for (const key of requiredMetrics) if (!Number.isFinite(metrics[key])) fail('CRISIS_RECOVERY_METRIC_MISSING',`恢复指标${key}缺失`,{key});
  for (const key of requiredPolicy) if (!Number.isFinite(policy[key])) fail('CRISIS_RECOVERY_POLICY_MISSING',`恢复阈值${key}缺失`,{key});
  if (!Number.isInteger(policy.consecutiveQuarters) || policy.consecutiveQuarters < 1) fail('CRISIS_RECOVERY_POLICY_INVALID','恢复观察季度数必须为正整数');
  return {
    passed: metrics.cash >= policy.minCash &&
      metrics.netAssets >= policy.minNetAssets &&
      metrics.dscr >= policy.minDscr &&
      metrics.overdueDebt <= policy.maxOverdueDebt &&
      metrics.operatingCashFlow >= policy.minOperatingCashFlow,
    checks: {
      cash: metrics.cash >= policy.minCash,
      netAssets: metrics.netAssets >= policy.minNetAssets,
      dscr: metrics.dscr >= policy.minDscr,
      overdueDebt: metrics.overdueDebt <= policy.maxOverdueDebt,
      operatingCashFlow: metrics.operatingCashFlow >= policy.minOperatingCashFlow
    }
  };
}

function transition(inputState, to, context = {}) {
  const state = clone(inputState);
  const from = state.phase;
  if (!PHASES.includes(to)) fail('CRISIS_PHASE_INVALID','目标危机阶段非法',{to});
  if (!ALLOWED[from]?.includes(to)) fail('CRISIS_TRANSITION_FORBIDDEN','危机状态转换不允许',{from,to});
  const periodId = context.periodId || state.periodId || null;
  const actorId = context.actorId || null;
  const reason = typeof context.reason === 'string' ? context.reason.trim() : '';
  if (!reason) fail('CRISIS_REASON_REQUIRED','状态转换必须填写原因',{from,to});
  if (!actorId) fail('CRISIS_ACTOR_REQUIRED','状态转换必须记录操作人',{from,to});

  if (to === 'watch') {
    if (!Array.isArray(context.riskSignals) || context.riskSignals.length === 0) fail('CRISIS_RISK_EVIDENCE_REQUIRED','进入风险观察必须提供风险信号');
    state.riskSignals = clone(context.riskSignals);
  }
  if (to === 'normal') {
    const result = validateRecoveryMetrics(context.metrics, context.policy);
    if (!result.passed) fail('CRISIS_RECOVERY_NOT_MET','恢复阈值未全部满足',{checks:result.checks});
    if (from === 'recovery' && state.recovery.policy && !samePolicy(state.recovery.policy, context.policy)) fail('CRISIS_RECOVERY_POLICY_CHANGED','恢复观察期内不得擅自放宽或更换恢复阈值');
    const observed = from === 'watch' ? Number(context.observedHealthyQuarters || 0) : state.recovery.consecutiveQuarters;
    if (observed < context.policy.consecutiveQuarters) fail('CRISIS_RECOVERY_PROBATION_INCOMPLETE','连续恢复观察期尚未完成',{observed,required:context.policy.consecutiveQuarters});
  }
  if (to === 'protection') {
    requireBoolean(context.hostApproved,'主持人保护期审批');
    if (!Array.isArray(context.riskSignals) || context.riskSignals.length === 0) fail('CRISIS_RISK_EVIDENCE_REQUIRED','进入保护期必须提供风险信号');
    state.riskSignals = clone(context.riskSignals);
  }
  if (to === 'restructuring') {
    requireBoolean(context.hostApproved,'主持人重整审批');
    requireBoolean(context.creditorConsent,'主要债权人同意');
    requireBoolean(context.shareholderResolution,'股东/出资人决议');
    requireBoolean(context.contractReviewComplete,'存续合同审查');
    if (typeof context.planId !== 'string' || !context.planId.trim()) fail('CRISIS_PLAN_REQUIRED','重整方案编号不能为空');
    state.restructuringPlan = {
      id: context.planId,
      approvedAt: periodId,
      approvedBy: actorId,
      milestones: clone(context.milestones || []),
      status: 'approved'
    };
  }
  if (to === 'recovery') {
    const result = validateRecoveryMetrics(context.metrics, context.policy);
    if (!result.passed) fail('CRISIS_RECOVERY_NOT_MET','恢复阈值未全部满足',{checks:result.checks});
    const outstanding = state.actions.filter(a => a.status !== 'settled');
    if (outstanding.length) fail('CRISIS_ACTIONS_OUTSTANDING','仍有未完成的重整动作',{actionIds:outstanding.map(a=>a.id)});
    state.recovery = {
      consecutiveQuarters: 1,
      lastEvaluatedPeriod: periodId,
      lastMetrics: clone(context.metrics),
      policy: clone(context.policy),
      checks: result.checks
    };
  }
  if (to === 'liquidation') {
    requireBoolean(context.hostApproved,'主持人清算审批');
    requireBoolean(context.insolvencyConfirmed || context.planFailed,'资不抵债或重整失败认定');
    requireBoolean(context.contractReviewComplete,'存续合同审查');
    requireBoolean(context.claimsReconciled,'债权申报与顺位核对');
    state.liquidationReview = {
      initiatedAt: periodId,
      initiatedBy: actorId,
      contractReviewComplete: true,
      claimsReconciled: true,
      reason
    };
  }
  if (to === 'exited') {
    requireBoolean(context.liquidationSettled,'清算结算完成');
    requireBoolean(context.allClaimsSettled,'债权清偿/分配完成');
    requireBoolean(context.contractsClosed,'存续合同已终止或转移');
    requireBoolean(context.routeRightsReleased,'线路经营权已释放或转移');
    if (!Number.isFinite(context.closingEquity) || Math.abs(context.closingEquity) > 0.01) fail('CRISIS_EXIT_EQUITY_NOT_ZERO','退出时所有者权益必须为0',{closingEquity:context.closingEquity});
    if (!Number.isFinite(context.closingAssets) || Math.abs(context.closingAssets) > 0.01) fail('CRISIS_EXIT_ASSETS_NOT_ZERO','退出时资产必须为0',{closingAssets:context.closingAssets});
  }

  state.phase = to;
  state.phaseEnteredAt = periodId;
  state.periodId = periodId;
  state.audit.push({
    id: context.auditId || `${state.teamId}:${periodId || 'NA'}:${from}->${to}:${state.audit.length+1}`,
    from, to, periodId, actorId, reason,
    evidence: clone(context.evidence || {})
  });
  return state;
}

function stageAction(inputState, action) {
  const state = clone(inputState);
  if (!['protection','restructuring'].includes(state.phase)) fail('CRISIS_ACTION_PHASE_INVALID','只有保护期或重整期可安排危机动作',{phase:state.phase});
  if (!action || typeof action.id !== 'string' || !action.id.trim()) fail('CRISIS_ACTION_ID_REQUIRED','危机动作编号不能为空');
  if (state.actions.some(a=>a.id===action.id)) fail('CRISIS_ACTION_DUPLICATE','危机动作编号重复',{id:action.id});
  if (!ACTION_TYPES.includes(action.type)) fail('CRISIS_ACTION_TYPE_INVALID','危机动作类型非法',{type:action.type});
  if (!Number.isFinite(action.amount) || action.amount <= 0) fail('CRISIS_ACTION_AMOUNT_INVALID','危机动作金额必须大于0',{amount:action.amount});
  requireBoolean(action.hostApproved,'主持人危机动作审批');
  if (['repay','debt_to_equity','haircut'].includes(action.type)) requireBoolean(action.creditorConsent,'债权人同意');
  if (['rescue','debt_to_equity'].includes(action.type)) requireBoolean(action.shareholderResolution,'股东/出资人决议');
  if (action.type === 'rescue') requireBoolean(action.rescueFundApproved,'救助资金批准');
  state.actions.push({
    id: action.id,
    type: action.type,
    amount: round(action.amount),
    periodId: action.periodId || state.periodId,
    status: 'approved_pending_settlement',
    approvals: {
      hostApproved: true,
      creditorConsent: action.creditorConsent === true,
      shareholderResolution: action.shareholderResolution === true,
      rescueFundApproved: action.rescueFundApproved === true
    },
    settlementId: null,
    journalIds: []
  });
  state.audit.push({id:`${action.id}:stage`,from:state.phase,to:state.phase,periodId:action.periodId||state.periodId,actorId:action.actorId||null,reason:action.reason||`安排${action.type}`,evidence:{amount:round(action.amount),approvals:state.actions.at(-1).approvals}});
  return state;
}

function settleAction(inputState, actionId, evidence) {
  const state = clone(inputState);
  const action = state.actions.find(a=>a.id===actionId);
  if (!action) fail('CRISIS_ACTION_NOT_FOUND','危机动作不存在',{actionId});
  if (action.status === 'settled') fail('CRISIS_ACTION_ALREADY_SETTLED','危机动作已经结算',{actionId});
  if (!evidence || typeof evidence.settlementId !== 'string' || !evidence.settlementId.trim()) fail('CRISIS_SETTLEMENT_EVIDENCE_REQUIRED','结算编号不能为空');
  requireBoolean(evidence.balanceSheetBalanced,'资产负债表对账');
  requireBoolean(evidence.ledgerBalanced,'总账借贷平衡');
  if (!Array.isArray(evidence.journalIds) || evidence.journalIds.length === 0) fail('CRISIS_JOURNAL_REQUIRED','危机动作必须关联总账凭证');
  if (['repay','rescue'].includes(action.type) || evidence.cashChanged) requireBoolean(evidence.cashFlowBalanced,'现金流量表对账');
  action.status = 'settled';
  action.settlementId = evidence.settlementId;
  action.journalIds = [...new Set(evidence.journalIds)];
  action.settledAt = evidence.periodId || state.periodId;
  state.audit.push({id:`${actionId}:settled`,from:state.phase,to:state.phase,periodId:action.settledAt,actorId:evidence.actorId||null,reason:'危机动作结算完成',evidence:{settlementId:action.settlementId,journalIds:action.journalIds}});
  return state;
}

function recordRecoveryQuarter(inputState, { periodId, metrics, policy, actorId, reason = '恢复观察期检查' }) {
  const state = clone(inputState);
  if (state.phase !== 'recovery') fail('CRISIS_NOT_IN_RECOVERY','企业不处于恢复观察阶段',{phase:state.phase});
  if (!actorId) fail('CRISIS_ACTOR_REQUIRED','恢复观察必须记录操作人');
  if (!periodId || periodId === state.recovery.lastEvaluatedPeriod) fail('CRISIS_RECOVERY_PERIOD_DUPLICATE','恢复观察期间编号缺失或重复',{periodId});
  if (state.recovery.lastEvaluatedPeriod && periodOrdinal(periodId) !== periodOrdinal(state.recovery.lastEvaluatedPeriod) + 1) {
    fail('CRISIS_RECOVERY_PERIOD_NOT_CONSECUTIVE','恢复观察必须按连续季度进行',{previous:state.recovery.lastEvaluatedPeriod,current:periodId});
  }
  if (state.recovery.policy && !samePolicy(state.recovery.policy, policy)) fail('CRISIS_RECOVERY_POLICY_CHANGED','恢复观察期内不得擅自放宽或更换恢复阈值');
  const result = validateRecoveryMetrics(metrics, policy);
  if (!result.passed) {
    state.recovery = { ...state.recovery, consecutiveQuarters:0,lastEvaluatedPeriod:periodId,lastMetrics:clone(metrics),policy:clone(policy),checks:result.checks };
    state.audit.push({id:`${state.teamId}:${periodId}:recovery-failed`,from:'recovery',to:'recovery',periodId,actorId:actorId||null,reason,evidence:{checks:result.checks}});
    return { state, passed:false, checks:result.checks };
  }
  state.recovery.consecutiveQuarters += 1;
  state.recovery.lastEvaluatedPeriod = periodId;
  state.recovery.lastMetrics = clone(metrics);
  state.recovery.checks = result.checks;
  state.audit.push({id:`${state.teamId}:${periodId}:recovery-pass`,from:'recovery',to:'recovery',periodId,actorId:actorId||null,reason,evidence:{checks:result.checks,consecutiveQuarters:state.recovery.consecutiveQuarters}});
  return { state, passed:true, checks:result.checks };
}

module.exports = { PHASES, ACTION_TYPES, createState, transition, stageAction, settleAction, recordRecoveryQuarter };
