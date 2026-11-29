'use strict';

const E = require('../fixtures/engine-pt18-parent');
const { STRATEGIES, BY_ID, chooseAdaptiveStyle } = require('./strategy-archetypes');

const PERSISTED_TEAM_FIELDS = [
  'cash', 'asset', 'debt', 'fleet', 'fleetLots', 'org', 'digital', 'innovation',
  'capabilities', 'businessCapabilities', 'airportCapability', 'commuteCommitment', 'fastBusPowertrainMix',
  'commuteContracts', 'routePermits', 'brand', 'cum', 'fleetPowertrainMix', 'fastBusPowertrainMix'
];
const SIX_CORE_BUSINESSES = Object.freeze([
  '定制出行撮合', '企业通勤服务', '旅游包车撮合', '研学文旅服务', '机场接驳', '便民快巴'
]);
const EPS = 1e-5;

function clone(x) { return structuredClone(x); }
function sum(xs) { return xs.reduce((a, b) => a + b, 0); }
function mean(xs) { return xs.length ? sum(xs) / xs.length : 0; }
function round(n, digits = 4) { const p = 10 ** digits; return Math.round((n + Number.EPSILON) * p) / p; }
function assertNear(actual, expected, label) {
  if (!Number.isFinite(actual) || !Number.isFinite(expected) || Math.abs(actual - expected) > EPS) {
    throw new Error(`${label}不守恒：${actual} != ${expected}`);
  }
}

function createLeagueState({ year = 1, event = 0, seasonal = true } = {}) {
  const state = E.init();
  state.years = 8;
  state.year = year;
  state.event = event;
  state.growth = true;
  state.regional = true;
  state.routeEconomics = true;
  state.seasonal = seasonal;
  state.history = [];
  state.teams.forEach(team => {
    E.regionalStart(team, true);
    team.difficulty = 'strategic';
    team.routeEconomics = true;
    E.applyGates(team, year, state.years);
  });
  return state;
}

function resolveStrategy(strategyId, team, state) {
  const profile = BY_ID[strategyId];
  if (!profile) throw new TypeError(`未知策略：${strategyId}`);
  if (profile.adaptive) return { ...chooseAdaptiveStyle(team, state), profileId: profile.id };
  return { engineStyle: profile.engineStyle, reason: '采用预设规则型AI策略', profileId: profile.id };
}

function buildPlan(team, state, strategyId, options = {}) {
  const resolved = resolveStrategy(strategyId, team, state);
  const decision = E.botPlan(team, state, resolved.engineStyle);
  const plan = clone(decision);
  const notes = [];

  if (options.priceMultiplier && options.priceMultiplier !== 1) {
    for (const route of plan.routes) route.fare = round(route.fare * options.priceMultiplier, 2);
    if (team.gates?.[3]) plan.fastBusFare = round(Math.max(8, Math.min(28, (plan.fastBusFare ?? 18) * options.priceMultiplier)), 2);
    notes.push(`票价系数 ${options.priceMultiplier}`);
  }

  if (options.cooperationPartner !== undefined) {
    plan.partner = options.cooperationPartner;
    plan.allianceBudget = options.allianceBudget ?? 20;
    notes.push(`与第${options.cooperationPartner + 1}组建立互惠联盟意向`);
  }
  if (options.defect === true) {
    plan.partner = -1;
    plan.allianceBudget = 0;
    notes.push('选择单边退出合作');
  }

  if (!E.validate({ ...team, d: plan })) {
    return { decision, resolved, applied: false, fallback: 'policy-adjustment-invalid', notes };
  }
  return { decision: plan, resolved, applied: true, fallback: null, notes };
}

function checkSettlement(state, result) {
  if (!Array.isArray(result.rows) || result.rows.length !== 8) throw new Error('结算结果必须包含8家企业');
  for (const market of result.routes || []) {
    assertNear(sum(market.pass) + market.outside, market.demand, `${market.name || '线路市场'}需求分配`);
    market.pass.forEach((v, i) => {
      if (v < -EPS || v > market.caps[i] + EPS) throw new Error(`${market.name}第${i + 1}组超过运力上限`);
    });
  }
  if (result.shortTripMarket) assertNear(sum(result.shortTripMarket.served) + result.shortTripMarket.outside, result.shortTripMarket.demand, '共享短途市场');
  if (result.airportSharedMarket) assertNear(sum(result.airportSharedMarket.served) + result.airportSharedMarket.outside, result.airportSharedMarket.demand, '机场共享市场');
  if (result.fastBusMarket) {
    assertNear(result.fastBusMarket.served + result.fastBusMarket.outside, result.fastBusMarket.demand, '便民快巴共享市场');
    assertNear(sum(result.rows.map(r => r.fastBus?.pass || 0)), result.fastBusMarket.served, '便民快巴分组客流');
  }
  for (const row of result.rows) {
    assertNear(row.cash, row.openingCash + row.operatingCF + row.investingCF + row.financingCF, `${row.name}现金流`);
    assertNear(row.equity, row.cash + row.asset - row.debt, `${row.name}权益`);
    assertNear(row.rev, row.fareRev + row.newRev + row.leaseIncome, `${row.name}营业收入`);
    assertNear(row.fareRev, sum(row.routeDetails.map(r => r.revenue)) + (row.fastBus?.revenue || 0), `${row.name}票务收入`);
    if (row.fastBus) {
      if (row.fastBus.pass > row.fastBus.capacity + EPS) throw new Error(`${row.name}快巴客流超过容量`);
      assertNear(row.fastBus.revenue - row.fastBus.directCost, row.fastBus.contribution, `${row.name}快巴直接贡献`);
    }
    const names = new Set((row.businessDetails || []).map(x => x.name));
    for (const name of SIX_CORE_BUSINESSES.slice(0, 4)) {
      if (!names.has(name)) throw new Error(`${row.name}缺少独立新业务明细：${name}`);
    }
    if (!(row.routeDetails || []).some(x => x.name === '机场接驳')) throw new Error(`${row.name}缺少机场接驳线路明细`);
    const fastBusPlanned = Number(state.teams[row.id].d.fastBusBuses || 0) > 0;
    if (fastBusPlanned && !row.fastBus) throw new Error(`${row.name}已投放便民快巴但缺少独立业务结果`);
    if (names.has('便民快巴') || names.has('机场接驳')) throw new Error(`${row.name}票务业务重复混入新业务收入明细`);
    if (![row.score, row.profit, row.cash, row.equity].every(Number.isFinite)) throw new Error(`${row.name}关键结果非有限数`);
    if (row.score < -EPS || row.score > 100 + EPS) throw new Error(`${row.name}综合评分超出0—100`);
  }
  return true;
}

function applyAnnualRows(state, result) {
  result.rows.forEach((row, i) => {
    const team = state.teams[i];
    for (const key of PERSISTED_TEAM_FIELDS) {
      if (row[key] !== undefined) team[key] = clone(row[key]);
    }
    delete team.tradeJournal;
    delete team.leaseJournal;
    delete team.capitalJournal;
    delete team.routeFirstPlan;
  });
}

function simulateLeague({ rotation = 0, eventOffset = 0, scenario = 'baseline', years = 8, seasonal = true, priceMultiplier = 1, alliances = [] } = {}) {
  const state = createLeagueState({ year: 1, event: 0, seasonal });
  state.years = years;
  const annual = [];
  const profileBySeat = Array.from({ length: 8 }, (_, seat) => STRATEGIES[(seat + rotation) % STRATEGIES.length]);
  const fallbackCount = { count: 0 };
  for (let year = 1; year <= years; year++) {
    state.year = year;
    state.event = (year - 1 + eventOffset) % E.E.length;
    state.teams.forEach((team, seat) => {
      E.applyGates(team, year, years);
      const profile = profileBySeat[seat];
      const alliance = alliances.find(a => a.members.includes(seat));
      const plan = buildPlan(team, state, profile.id, {
        priceMultiplier: scenario === 'price-war' ? priceMultiplier : 1,
        ...(alliance ? (alliance.defectors?.includes(seat) ? { defect: true } : { cooperationPartner: alliance.members.find(x => x !== seat), allianceBudget: alliance.budget }) : {})
      });
      if (!plan.applied) fallbackCount.count++;
      team.d = plan.decision;
      team.strategyAudit = { profileId: profile.id, profileLabel: profile.label, engineStyle: plan.resolved.engineStyle, reason: plan.resolved.reason, applied: plan.applied, fallback: plan.fallback };
      if (!E.validate(team)) throw new Error(`${team.name}第${year}年经营方案无效`);
    });
    const result = E.calc(state);
    checkSettlement(state, result);
    const yearRows = result.rows.map(row => {
      const team = state.teams[row.id];
      return {
        year, teamId: row.id, teamName: row.name,
        strategyId: team.strategyAudit.profileId, strategyLabel: team.strategyAudit.profileLabel,
        actualEngineStyle: team.strategyAudit.engineStyle, adaptiveReason: team.strategyAudit.reason,
        score: round(row.score, 4), profit: round(row.profit, 4), cum: round(row.cum || 0, 4), cash: round(row.cash, 4),
        equity: round(row.equity, 4), debt: round(row.debt || 0, 4), asset: round(row.asset || 0, 4), opex: round(row.opex || 0, 4), revenue: round(row.rev, 4), roic: round(row.roic, 4),
        fastBusRevenue: round(row.fastBus?.revenue || 0, 4),
        fastBusContribution: round(row.fastBus?.contribution || 0, 4),
        fastBusLoad: round(row.fastBus?.load || 0, 4),
        fastBusBuses: round(row.fastBus?.allocatedBuses || 0, 4),
        allianceNet: round(row.allianceNet || 0, 4),
        // PT18 scoring inputs: preserve measured engine outputs; do not invent service/teamwork evidence.
        businessLineContributions: Object.fromEntries((row.businessEconomics || []).map(x => [x.name, round(x.netContribution ?? x.contribution ?? 0, 4)])),
        businessContributionTotal: round((row.businessEconomics || []).reduce((n, x) => n + (x.netContribution ?? x.contribution ?? 0), 0), 4),
        economicCapital: round(row.economicCapital || row.investedCapitalProxy || 0, 4),
        economicROIC: round(row.economicROIC ?? row.roic ?? 0, 4),
        org: round(row.org || 0, 4), brand: round(row.brand || 0, 4),
        digital: round(row.digital || 0, 4), innovation: round(row.innovation || 0, 4),
        capabilities: (row.capabilities || []).map(x => round(x, 4)),
        scoreParts: clone(row.scoreParts || {}),
        rescueCount: row.rescueCount || 0,
        originalOwnership: row.originalOwnership ?? 1,
        activeFleet: round(row.activeFleet || 0, 4), idleFleet: round(row.idleFleet || 0, 4), fleet: row.fleet || 0,
        riskNegativeCash: row.cash < 0,
        riskNonPositiveEquity: row.equity <= 0
      };
    });
    annual.push({ year, event: result.event, rows: yearRows, market: {
      fastBus: result.fastBusMarket ? { demand: result.fastBusMarket.demand, served: result.fastBusMarket.served, outside: result.fastBusMarket.outside } : null,
      shortTrip: result.shortTripMarket ? { demand: result.shortTripMarket.demand, served: sum(result.shortTripMarket.served), outside: result.shortTripMarket.outside } : null
    } });
    state.history.push(result);
    applyAnnualRows(state, result);
  }
  const finalRows = annual.at(-1).rows;
  return {
    scenario, rotation, eventOffset, years, fallbackCount: fallbackCount.count,
    initialConditions: { teams: 8, openingCash: 12000, openingDebt: 4800, openingFleet: 240, openingAsset: 15600, identical: true },
    profileBySeat: profileBySeat.map((p, seat) => ({ seat, id: p.id, label: p.label })),
    annual, finalRows,
    totals: {
      revenue: round(sum(finalRows.map(x => x.revenue)), 4),
      profit: round(sum(finalRows.map(x => x.profit)), 4),
      cash: round(sum(finalRows.map(x => x.cash)), 4),
      averageScore: round(mean(finalRows.map(x => x.score)), 4),
      negativeCashTeams: finalRows.filter(x => x.riskNegativeCash).length,
      nonPositiveEquityTeams: finalRows.filter(x => x.riskNonPositiveEquity).length,
      fastBusContribution: round(sum(finalRows.map(x => x.fastBusContribution)), 4),
      allianceNet: round(sum(finalRows.map(x => x.allianceNet)), 4)
    }
  };
}

function runRotationTournament() {
  const runs = Array.from({ length: 8 }, (_, rotation) => simulateLeague({ rotation }));
  const byStrategy = new Map(STRATEGIES.map(s => [s.id, []]));
  const bySeat = Array.from({ length: 8 }, () => []);
  const wins = new Map(STRATEGIES.map(s => [s.id, 0]));
  for (const run of runs) {
    const champion = [...run.finalRows].sort((a, b) => b.score - a.score)[0];
    wins.set(champion.strategyId, wins.get(champion.strategyId) + 1);
    for (const row of run.finalRows) {
      byStrategy.get(row.strategyId).push(row);
      bySeat[row.teamId].push(row);
    }
  }
  const strategyResults = STRATEGIES.map(s => {
    const rows = byStrategy.get(s.id);
    return {
      id: s.id, label: s.label, description: s.description,
      runs: rows.length, averageFinalScore: round(mean(rows.map(r => r.score)), 4),
      averageFinalProfit: round(mean(rows.map(r => r.profit)), 4),
      averageFinalCash: round(mean(rows.map(r => r.cash)), 4),
      averageFinalEquity: round(mean(rows.map(r => r.equity)), 4),
      averageFastBusContribution: round(mean(rows.map(r => r.fastBusContribution)), 4),
      negativeCashRate: round(rows.filter(r => r.riskNegativeCash).length / rows.length, 4),
      championCount: wins.get(s.id), championRate: round(wins.get(s.id) / runs.length, 4)
    };
  }).sort((a, b) => b.averageFinalScore - a.averageFinalScore);
  const seatResults = bySeat.map((rows, seat) => ({ seat: seat + 1, samples: rows.length, averageFinalScore: round(mean(rows.map(r => r.score)), 4), averageFinalProfit: round(mean(rows.map(r => r.profit)), 4) }));
  const seatScoreRange = round(Math.max(...seatResults.map(x => x.averageFinalScore)) - Math.min(...seatResults.map(x => x.averageFinalScore)), 4);
  return { rotations: runs.length, runs, strategyResults, seatResults, fairness: { seatScoreRange, maxSeatScore: Math.max(...seatResults.map(x => x.averageFinalScore)), minSeatScore: Math.min(...seatResults.map(x => x.averageFinalScore)), note: '循环轮换8次，使每种策略在每个座位出现一次；用于诊断座位顺序偏差，不等同于完整随机种子公平性检验。' } };
}

function runOneYear(profileIds, { priceMultipliers = {}, alliances = [] } = {}) {
  // Warm up three common years so year-4 gates, business capabilities and fastbus feedback are active.
  // Every candidate profile receives the same warm-up path; only the evaluated year differs.
  const state = createLeagueState({ year: 1, event: 0, seasonal: false });
  for (let year = 1; year <= 3; year++) {
    state.year = year;
    state.event = (year - 1) % E.E.length;
    state.teams.forEach(team => {
      E.applyGates(team, year, 8);
      team.d = E.botPlan(team, state, 0);
      if (!E.validate(team)) throw new Error(`共同热身阶段第${year}年方案无效`);
    });
    const warmup = E.calc(state);
    checkSettlement(state, warmup);
    state.history.push(warmup);
    applyAnnualRows(state, warmup);
  }
  state.year = 4;
  state.event = 0;
  state.teams.forEach((team, seat) => {
    E.applyGates(team, 4, 8);
    const alliance = alliances.find(a => a.members.includes(seat));
    const multiplier = priceMultipliers[seat] ?? 1;
    const plan = buildPlan(team, state, profileIds[seat], {
      priceMultiplier: multiplier,
      ...(alliance ? (alliance.defectors?.includes(seat) ? { defect: true } : { cooperationPartner: alliance.members.find(x => x !== seat), allianceBudget: alliance.budget }) : {})
    });
    team.d = plan.decision;
    if (!E.validate(team)) throw new Error(`单期博弈第${seat + 1}组方案无效`);
  });
  const result = E.calc(state);
  checkSettlement(state, result);
  return result;
}

function evaluateBestResponses() {
  const assignment = STRATEGIES.map(s => s.id);
  const baseline = runOneYear(assignment);
  const deviations = [];
  for (let seat = 0; seat < 8; seat++) {
    const current = assignment[seat];
    for (const candidate of STRATEGIES) {
      if (candidate.id === current) continue;
      const next = assignment.slice(); next[seat] = candidate.id;
      const result = runOneYear(next);
      const baseRow = baseline.rows[seat], nextRow = result.rows[seat];
      deviations.push({
        seat: seat + 1, currentStrategy: current, candidateStrategy: candidate.id,
        baselineScore: round(baseRow.score, 4), candidateScore: round(nextRow.score, 4),
        scoreGain: round(nextRow.score - baseRow.score, 4),
        baselineProfit: round(baseRow.profit, 4), candidateProfit: round(nextRow.profit, 4),
        profitGain: round(nextRow.profit - baseRow.profit, 4)
      });
    }
  }
  const bestBySeat = Array.from({ length: 8 }, (_, seat) => {
    const options = deviations.filter(d => d.seat === seat + 1).sort((a, b) => b.scoreGain - a.scoreGain);
    return { seat: seat + 1, currentStrategy: assignment[seat], bestResponse: options[0]?.candidateStrategy || assignment[seat], bestScoreGain: options[0]?.scoreGain || 0, bestProfitGain: options[0]?.profitGain || 0 };
  });
  const gap = Math.max(0, ...bestBySeat.map(x => x.bestScoreGain));
  return {
    method: '单期单边偏离检验：固定其余7组策略，逐一替换本组策略；收益采用引擎综合评分，利润作为辅助指标。',
    deviationsTested: deviations.length, deviations, bestBySeat,
    maxBestResponseScoreGain: round(gap, 4),
    approximateEquilibrium: gap <= 0.5,
    interpretation: gap <= 0.5 ? '当前策略组合在本次单期检验中接近单边稳定。' : '存在可提高综合评分的单边策略偏离，不应称为纳什均衡。'
  };
}

function evaluatePriceGame() {
  const profiles = STRATEGIES.map(s => s.id);
  const scenarios = [
    { id: 'CC', label: '双方维持基准价格', multipliers: { 0: 1, 1: 1 } },
    { id: 'DC', label: '第1组降价，第2组维持', multipliers: { 0: 0.9, 1: 1 } },
    { id: 'CD', label: '第1组维持，第2组降价', multipliers: { 0: 1, 1: 0.9 } },
    { id: 'DD', label: '双方同时降价', multipliers: { 0: 0.9, 1: 0.9 } }
  ];
  const cells = scenarios.map(s => {
    const result = runOneYear(profiles, { priceMultipliers: s.multipliers });
    return { id: s.id, label: s.label, team1Profit: round(result.rows[0].profit, 4), team2Profit: round(result.rows[1].profit, 4), team1Score: round(result.rows[0].score, 4), team2Score: round(result.rows[1].score, 4), combinedProfit: round(result.rows[0].profit + result.rows[1].profit, 4) };
  });
  const get = id => cells.find(x => x.id === id);
  const R = mean([get('CC').team1Profit, get('CC').team2Profit]);
  const T = mean([get('DC').team1Profit, get('CD').team2Profit]);
  const S = mean([get('DC').team2Profit, get('CD').team1Profit]);
  const P = mean([get('DD').team1Profit, get('DD').team2Profit]);
  const prisonerDilemmaPattern = T > R && R > P && P > S;
  return { cells, payoffSummary: { mutualHold: round(R, 4), unilateralUndercut: round(T, 4), unilateralHold: round(S, 4), mutualUndercut: round(P, 4), prisonerDilemmaPattern, label: prisonerDilemmaPattern ? '本轮参数下呈现囚徒困境收益排序' : '本轮参数下未形成严格囚徒困境排序，不强行贴标签' } };
}

function evaluateAllianceGame() {
  const profiles = STRATEGIES.map(s => s.id);
  const cases = [
    { id: 'CC', label: '双方互惠合作', alliances: [{ members: [0, 1], budget: 20 }] },
    { id: 'DC', label: '第1组退出、第2组单边保留意向', alliances: [{ members: [0, 1], budget: 20, defectors: [0] }] },
    { id: 'DD', label: '双方均不合作', alliances: [] }
  ];
  return cases.map(c => {
    const result = runOneYear(profiles, { alliances: c.alliances });
    return { id: c.id, label: c.label, team1Profit: round(result.rows[0].profit, 4), team2Profit: round(result.rows[1].profit, 4), team1AllianceNet: round(result.rows[0].allianceNet, 4), team2AllianceNet: round(result.rows[1].allianceNet, 4), allianceSaving: round((result.rows[0].alliance || 0) + (result.rows[1].alliance || 0), 4) };
  });
}

function buildEvaluation() {
  const rotation = runRotationTournament();
  const baseline = simulateLeague({ rotation: 0 });
  const priceWar = simulateLeague({ rotation: 0, scenario: 'price-war', priceMultiplier: 0.9 });
  const cooperation = simulateLeague({ rotation: 0, scenario: 'cooperation', alliances: [{ members: [0, 1], budget: 20 }, { members: [2, 3], budget: 20 }, { members: [4, 5], budget: 20 }, { members: [6, 7], budget: 20 }] });
  const bestResponses = evaluateBestResponses();
  const priceGame = evaluatePriceGame();
  const allianceGame = evaluateAllianceGame();
  return {
    schemaVersion: 'dayun-pt17-game-theory-v1',
    generatedAt: new Date().toISOString(),
    sourceBoundary: '使用PT16候选包内同一份教学经营引擎快照进行离线模拟；不是17H主工程真实服务器运行结果。',
    methodBoundary: '规则型AI，不是大语言模型；策略结果依赖教学参数，不构成行业预测。',
    rotation, baseline, priceWar, cooperation, bestResponses, priceGame, allianceGame,
    comparison: {
      priceWarProfitDelta: round(priceWar.totals.profit - baseline.totals.profit, 4),
      priceWarScoreDelta: round(priceWar.totals.averageScore - baseline.totals.averageScore, 4),
      cooperationProfitDelta: round(cooperation.totals.profit - baseline.totals.profit, 4),
      cooperationAllianceNet: cooperation.totals.allianceNet
    }
  };
}

module.exports = {
  STRATEGIES, SIX_CORE_BUSINESSES, createLeagueState, chooseAdaptiveStyle,
  buildPlan, checkSettlement, simulateLeague, runRotationTournament,
  runOneYear, evaluateBestResponses, evaluatePriceGame, evaluateAllianceGame,
  buildEvaluation
};
