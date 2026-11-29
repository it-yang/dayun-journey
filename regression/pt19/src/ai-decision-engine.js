'use strict';

const E = require('../fixtures/engine');
const { STRATEGIES, BY_ID } = require('./strategy-archetypes');

const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const sum = xs => xs.reduce((a, b) => a + b, 0);
const round = x => Math.round((x + Number.EPSILON) * 10000) / 10000;
const CORE_BUSINESSES = Object.freeze([
  '定制出行撮合', '企业通勤服务', '旅游包车撮合', '研学文旅服务', '机场接驳', '便民快巴'
]);
const STYLE_LABELS = Object.freeze(['均衡发展', '成本领先', '服务差异', '规模扩张', '创新转型', '聚焦经营', '轻资产经营']);

function ownPreviousRow(team, state) {
  const prior = (state.history || []).findLast(h => h.year === state.year - 1);
  return prior?.rows?.find(row => row.id === team.id) || null;
}

function readOwnSignals(team, state) {
  const prior = ownPreviousRow(team, state);
  const routes = (prior?.routeDetails || []).map(route => ({
    name: route.name,
    load: Number(route.load || 0),
    contribution: Number(route.contribution || 0),
    revenue: Number(route.revenue || 0),
    capacity: Number(route.capacity || 0),
    pass: Number(route.pass || 0),
    buses: Number(route.capacity || 0) > 0 ? 1 : 0,
    margin: Number(route.revenue) > 0 ? Number(route.contribution || 0) / Number(route.revenue) : 0
  }));
  const fastBus = prior?.fastBus ? {
    load: Number(prior.fastBus.load || 0),
    contribution: Number(prior.fastBus.contribution || 0),
    revenue: Number(prior.fastBus.revenue || 0),
    buses: Number(prior.fastBus.allocatedBuses || 0),
    margin: Number(prior.fastBus.revenue) > 0 ? Number(prior.fastBus.contribution || 0) / Number(prior.fastBus.revenue) : 0
  } : null;
  const business = (prior?.businessDetails || []).map(item => ({
    name: item.name,
    contribution: Number(item.netContribution ?? item.contribution ?? 0),
    revenue: Number(item.revenue || 0),
    investment: Number(item.investment || 0)
  }));
  const routeLoads = routes.filter(x => x.buses > 0).map(x => x.load);
  const totalCapacity = sum(routes.map(x => Number(x.capacity || 0))) + Number(prior?.fastBus?.capacity || 0);
  const totalPassengers = sum(routes.map(x => Number(x.pass || 0))) + Number(prior?.fastBus?.pass || 0);
  const avgLoad = totalCapacity > 0 ? totalPassengers / totalCapacity * 100 : (routeLoads.length ? sum(routeLoads) / routeLoads.length : 0);
  const opex = Math.max(1, Number(prior?.opex || 0));
  return {
    source: 'own-history-only',
    policyHistory: Array.isArray(team.aiPolicyHistory) ? team.aiPolicyHistory.slice(-8) : [],
    year: state.year,
    hasHistory: !!prior,
    priorYear: prior?.year ?? null,
    profit: Number(prior?.profit ?? 0),
    revenue: Number(prior?.rev ?? 0),
    profitMargin: Number(prior?.rev) > 0 ? Number(prior.profit || 0) / Number(prior.rev) : 0,
    cash: Number(prior?.cash ?? team.cash ?? 0),
    equity: Number(prior?.equity ?? (team.cash + team.asset - team.debt)),
    debt: Number(prior?.debt ?? team.debt ?? 0),
    asset: Number(prior?.asset ?? team.asset ?? 0),
    opex,
    cashCoverageMonths: Number(prior?.cash ?? team.cash ?? 0) / (opex / 12),
    avgLoad,
    routes,
    fastBus,
    business,
    digital: Number(prior?.digital ?? team.digital ?? 0),
    innovation: Number(prior?.innovation ?? team.innovation ?? 0),
    brand: Number(prior?.brand ?? team.brand ?? 0),
    org: Number(prior?.org ?? team.org ?? 0)
  };
}

function readPublicSignals(state, marketIntelligence) {
  const intel = marketIntelligence || E.marketIntelligence(state);
  const markets = (intel.markets || []).map(m => ({
    id: m.id,
    name: m.name,
    kind: m.kind,
    baseDemand: Number(m.baseDemand || 0),
    eventPotential: Number(m.eventPotential || 0),
    growth: Number(m.growth || 0),
    referencePrice: Number(m.referencePrice || 0),
    priceRange: m.priceRange,
    competition: m.competition,
    risk: m.risk
  }));
  const fastBus = markets.find(m => m.id === 'road-5') || null;
  const tourism = markets.find(m => m.name === '研学文旅服务' || m.name === '旅游包车撮合') || null;
  return {
    source: 'public-market-catalog-only',
    year: state.year,
    event: state.event,
    eventName: E.E[state.event]?.[0] || '未知事件',
    markets,
    fastBus,
    tourism,
    marketGrowthMean: markets.length ? sum(markets.map(m => m.growth)) / markets.length : 0
  };
}

function selectAdaptiveStyle(own, pub) {
  if (!own.hasHistory) return { engineStyle: 0, reason: '首年没有自身经营反馈，采用均衡策略', scores: STYLE_LABELS.map((label, i) => ({ engineStyle: i, label, utility: i === 0 ? 1 : 0 })) };
  const scores = STYLE_LABELS.map((label, engineStyle) => ({ engineStyle, label, utility: 0 }));
  const add = (style, points) => { scores[style].utility += points; };
  const liquidityStress = own.cash < Math.max(1800, own.opex * 0.25) || own.cashCoverageMonths < 3 || own.equity <= 0 || own.profit < 0;
  const highUtilization = own.avgLoad >= 75;
  const lowUtilization = own.avgLoad > 0 && own.avgLoad < 58;
  const strongRoutes = own.routes.filter(r => r.buses > 0 && r.contribution > 0 && r.load >= 70).length;
  const weakRoutes = own.routes.filter(r => r.buses > 0 && (r.contribution < 0 || r.load < 45)).length;
  const growth = Math.max(own.business.reduce((m, b) => Math.max(m, b.revenue > 0 ? b.contribution / b.revenue : 0), 0), pub.marketGrowthMean);

  add(0, 3);
  if (liquidityStress) { add(6, 18); add(5, 7); add(3, -10); add(4, -8); }
  if (own.cashCoverageMonths < 3) add(6, 8);
  if (own.profitMargin < 0) { add(1, 5); add(5, 5); }
  if (highUtilization && !liquidityStress) { add(2, 9); add(3, 5); }
  if (lowUtilization) { add(5, 9); add(3, -5); }
  if (strongRoutes >= 2 && weakRoutes >= 1) add(5, 7);
  if (growth > 0.04 && highUtilization && own.cashCoverageMonths >= 5) add(3, 10);
  if (growth > 0.02 && own.digital < 45 && !liquidityStress) add(4, 7);
  if (pub.event === 1) { add(5, 7); add(6, 3); }
  if (pub.event === 2) { add(1, 16); add(6, 4); }
  if (pub.event === 3) { add(2, 12); add(4, 9); add(3, 5); }
  if (pub.event === 4) { add(5, 10); add(6, 12); add(3, -8); }
  if (pub.event === 5 && own.digital < 60) add(4, 16);
  if (pub.event === 6) { add(6, 10); add(1, 5); }
  if (pub.event === 7 && own.cashCoverageMonths >= 4) add(3, 12);
  if (own.fastBus && own.fastBus.load >= 78 && own.fastBus.contribution > 0) add(5, 7);
  if (own.brand < 45 && !liquidityStress) add(2, 4);

  // Deterministic contextual-bandit update: reward is the agent's own prior provisional
  // scorecard only. UCB adds bounded exploration without consuming rivals' hidden data.
  const policyHistory = own.policyHistory || [];
  if (policyHistory.length) {
    const total = policyHistory.length;
    for (const candidate of scores) {
      const samples = policyHistory.filter(x => x.engineStyle === candidate.engineStyle && Number.isFinite(x.reward));
      const averageReward = samples.length ? samples.reduce((n, x) => n + x.reward, 0) / samples.length : 50;
      const exploration = 5.5 * Math.sqrt(Math.log(total + 1) / (samples.length + 1));
      const learned = samples.length ? (averageReward - 50) * 0.22 : 0;
      candidate.utility += exploration + learned;
      candidate.learnedSamples = samples.length;
      candidate.averageOwnReward = round(averageReward);
    }
  }

  scores.sort((a, b) => b.utility - a.utility || a.engineStyle - b.engineStyle);
  const chosen = scores[0];
  const reason = `依据本企业现金覆盖${round(own.cashCoverageMonths)}个月、整体客座率${round(own.avgLoad)}%、利润率${round(own.profitMargin * 100)}%、强势线路${strongRoutes}条/弱势线路${weakRoutes}条及公开市场事件“${pub.eventName}”选择${chosen.label}`;
  return { engineStyle: chosen.engineStyle, reason, scores: scores.map(x => ({ ...x, utility: round(x.utility) })) };
}

function largestRemainder(total, weights) {
  if (!weights.length || total <= 0) return weights.map(() => 0);
  const denominator = sum(weights);
  if (denominator <= 0) return weights.map(() => 0);
  const raw = weights.map(w => total * w / denominator);
  const floors = raw.map(Math.floor);
  let remaining = total - sum(floors);
  const order = raw.map((v, i) => ({ i, fraction: v - floors[i] })).sort((a, b) => b.fraction - a.fraction || a.i - b.i);
  for (let i = 0; i < remaining; i++) floors[order[i % order.length].i]++;
  return floors;
}

function applyRouteFeedback(plan, own, pub, team) {
  if (!own.hasHistory || !Array.isArray(plan.routes)) return { changed: false, note: '首年不进行反馈再分配' };
  const routeMarkets = (pub.markets || []).filter(m => m.id?.startsWith('road-')).slice(0, 5);
  const baseBuses = plan.routes.map(r => Number(r.buses || 0));
  const total = sum(baseBuses);
  const weights = plan.routes.map((route, i) => {
    const prev = own.routes.find(r => r.name === route.name);
    const market = routeMarkets[i];
    if (!route || !(baseBuses[i] > 0) || (team.gates && !team.gates[i])) return 0;
    const loadSignal = prev ? clamp((prev.load - 65) / 100, -0.45, 0.45) : 0;
    const marginSignal = prev ? clamp(prev.margin, -0.5, 0.5) : 0;
    const growthSignal = clamp(Number(market?.growth || 0), -0.15, 0.15);
    let factor = clamp(1 + 0.45 * loadSignal + 0.55 * marginSignal + 0.35 * growthSignal, 0.55, 1.35);
    if (prev && prev.load < 45 && prev.contribution < 0) factor *= 0.82;
    return Math.max(0.05, baseBuses[i] * factor);
  });
  const allocation = largestRemainder(total, weights);
  plan.routes.forEach((route, i) => {
    route.buses = allocation[i];
    const prev = own.routes.find(r => r.name === route.name);
    if (!prev || !route.buses) return;
    if (prev.load > 86 && prev.contribution > 0) route.fare = clamp(route.fare * 1.02, E.R[i].fare * 0.5, E.R[i].fare * 1.8);
    else if (prev.load < 50 && prev.contribution > 0) route.fare = clamp(route.fare * 0.98, E.R[i].fare * 0.5, E.R[i].fare * 1.8);
    else if (prev.contribution < 0) route.fare = clamp(route.fare * 1.015, E.R[i].fare * 0.5, E.R[i].fare * 1.8);
    if (prev.load < 45 && prev.contribution < 0) route.trips = Math.max(1, route.trips - 1);
    else if (prev.load > 88 && prev.contribution > 0) route.trips = Math.min(E.R[i].maxTrips, route.trips + 1);
  });
  return { changed: allocation.some((v, i) => v !== baseBuses[i]), note: '按本企业线路客座率、线路贡献和公开市场增长进行有限再分配；不读取竞争对手报价或计划' };
}

function applyFastBusFeedback(plan, own) {
  if (!own.hasHistory || !own.fastBus || !(Number(plan.fastBusBuses || 0) > 0)) return { changed: false, note: '没有可用的便民快巴历史反馈或本年未投放快巴' };
  const before = Number(plan.fastBusFare ?? 18);
  const tripsBefore = Number(plan.fastBusTrips ?? 6);
  if (own.fastBus.load > 86 && own.fastBus.contribution > 0) plan.fastBusFare = clamp(before * 1.02, 8, 28);
  else if (own.fastBus.load < 50 && own.fastBus.contribution > 0) plan.fastBusFare = clamp(before * 0.98, 8, 28);
  else if (own.fastBus.contribution < 0) plan.fastBusFare = clamp(before * 1.015, 8, 28);
  if (own.fastBus.load < 42 && own.fastBus.contribution < 0) plan.fastBusTrips = Math.max(1, tripsBefore - 1);
  else if (own.fastBus.load > 90 && own.fastBus.contribution > 0) plan.fastBusTrips = Math.min(8, tripsBefore + 1);
  return { changed: plan.fastBusFare !== before || plan.fastBusTrips !== tripsBefore, note: '便民快巴单独依据自身线路客座率和直接贡献调整票价/班次，不并入新业务收入' };
}

function applyBusinessPortfolioFeedback(plan, own, pub, team) {
  if (!own.hasHistory || !Array.isArray(plan.businessInvestment) || plan.businessInvestment.length !== 5) return { changed: false, note: '无独立新业务投资计划或历史反馈' };
  const base = plan.businessInvestment.map(x => Math.max(0, Number(x || 0)));
  const total = sum(base);
  if (total <= 0) return { changed: false, note: '本年没有独立新业务投资预算' };
  const markets = (pub.markets || []).filter(m => m.id?.startsWith('business-'));
  const businessNames = ['定制出行撮合', '企业通勤服务', '数字出行平台', '旅游包车撮合', '研学文旅服务'];
  const weights = base.map((value, i) => {
    if (value <= 0) return 0;
    if (team.gates && !team.gates[i < 2 ? 3 : 4]) return 0;
    const previous = own.business.find(b => b.name === businessNames[i]);
    const market = markets[i];
    const margin = previous && previous.revenue > 0 ? previous.contribution / previous.revenue : 0;
    const growth = Number(market?.growth || 0);
    const factor = clamp(1 + 0.45 * clamp(margin, -0.5, 0.5) + 0.35 * clamp(growth, -0.15, 0.15), 0.55, 1.35);
    return value * factor;
  });
  const allocation = largestRemainder(Math.round(total), weights);
  plan.businessInvestment = allocation;
  return { changed: allocation.some((v, i) => v !== base[i]), note: '独立新业务投资总额保持不变，仅按本企业历史净贡献和公开市场增长重新分配' };
}

function applyLiquidityGuardrail(plan, own, team) {
  const reserve = Math.max(1800, Number(own.opex || 0) * 0.25);
  const cash = Number(own.cash ?? team.cash ?? 0);
  const stressed = cash < reserve || own.equity <= 0 || (own.hasHistory && own.profit < 0 && own.cashCoverageMonths < 4);
  if (!stressed) return { applied: false, reserve, note: '现金与权益未触发防守门槛' };
  plan.buy = 0;
  plan.loan = 0;
  plan.repay = Math.min(Number(plan.repay || 0), Math.max(0, cash - reserve));
  plan.marketing = Math.floor(Number(plan.marketing || 0) * 0.7);
  plan.ai = Math.floor(Number(plan.ai || 0) * 0.75);
  plan.newbiz = Math.floor(Number(plan.newbiz || 0) * 0.7);
  plan.training = Math.floor(Number(plan.training || 0) * 0.85);
  plan.projects = (plan.projects || [0, 0, 0]).map(x => Math.floor(x * 0.7));
  if (Array.isArray(plan.businessInvestment)) plan.businessInvestment = plan.businessInvestment.map(x => Math.floor(x * 0.7));
  plan.allianceBudget = Math.floor(Number(plan.allianceBudget || 0) * 0.5);
  return { applied: true, reserve, note: '触发现金/权益防守：停止新增购车和借款，压降可选投资与营销支出；不删除既有合同或历史负债' };
}

function buildAIDecision(team, state, strategyId, { marketIntelligence } = {}) {
  const profile = BY_ID[strategyId];
  if (!profile) throw new TypeError(`未知AI策略：${strategyId}`);
  const own = readOwnSignals(team, state);
  const pub = readPublicSignals(state, marketIntelligence);
  const selected = profile.adaptive ? selectAdaptiveStyle(own, pub) : { engineStyle: profile.engineStyle, reason: `保持${profile.label}战略定位；战术层根据本企业经营反馈微调`, scores: [] };
  const base = E.botPlan(team, state, selected.engineStyle);
  const plan = structuredClone(base);
  const liquidity = applyLiquidityGuardrail(plan, own, team);
  const routes = applyRouteFeedback(plan, own, pub, team);
  const fastBus = applyFastBusFeedback(plan, own);
  const business = applyBusinessPortfolioFeedback(plan, own, pub, team);
  const valid = E.validate({ ...team, d: plan });
  const finalPlan = valid ? plan : base;
  const fallback = valid ? null : 'pt19-policy-overlay-invalid-use-engine-base-plan';
  if (!E.validate({ ...team, d: finalPlan })) throw new Error(`${team.name || team.id}的AI经营方案无效`);
  return {
    decision: finalPlan,
    trace: {
      strategyId, strategyLabel: profile.label,
      selectedEngineStyle: selected.engineStyle,
      selectedEngineStyleLabel: STYLE_LABELS[selected.engineStyle],
      reason: selected.reason,
      ownSignals: {
        priorYear: own.priorYear, profit: round(own.profit), profitMargin: round(own.profitMargin),
        cash: round(own.cash), cashCoverageMonths: round(own.cashCoverageMonths),
        equity: round(own.equity), averageLoad: round(own.avgLoad),
        fastBusLoad: own.fastBus?.load ?? null,
        fastBusContribution: own.fastBus?.contribution ?? null
      },
      publicSignals: { event: pub.event, eventName: pub.eventName, marketGrowthMean: round(pub.marketGrowthMean), fastBusBaseDemand: pub.fastBus?.baseDemand ?? null },
      policyScores: selected.scores,
      ownLearningSamples: own.policyHistory?.length || 0,
      actions: { liquidity, routes, fastBus, business },
      readBoundary: '仅使用本企业上一期经营结果与公开市场目录；不读取其他小组隐藏报价、运力计划、现金或策略',
      powertrainProfile: team.fastBusPowertrainMix?.source || E.fastBusPowertrain(team).source,
      applied: valid,
      fallback
    }
  };
}

module.exports = {
  CORE_BUSINESSES, STYLE_LABELS, ownPreviousRow, readOwnSignals, readPublicSignals,
  selectAdaptiveStyle, largestRemainder, applyRouteFeedback, applyFastBusFeedback,
  applyBusinessPortfolioFeedback, applyLiquidityGuardrail, buildAIDecision
};
