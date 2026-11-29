'use strict';

const E = require('../fixtures/engine');
const { STRATEGIES, checkSettlement } = require('./game-theory-simulator');
const { BY_ID, chooseAdaptiveStyle } = require('./strategy-archetypes');
const { buildAIDecision, CORE_BUSINESSES } = require('./ai-decision-engine');
const { scoreTeam, DEFAULT_WEIGHTS } = require('./scoring-framework');
const POWERTRAIN_CONFIG = require('../config/fastbus-powertrain-profiles.json');

const clone = x => structuredClone(x);
const sum = xs => xs.reduce((a, b) => a + b, 0);
const mean = xs => xs.length ? sum(xs) / xs.length : 0;
const round = n => Math.round((n + Number.EPSILON) * 10000) / 10000;

function resolvePowertrain(profileId = 'diesel90_gasoline10', overrides = {}) {
  const profile = POWERTRAIN_CONFIG.profiles[profileId];
  if (!profile) throw new TypeError(`未知动力配置：${profileId}`);
  const mix = { ...profile.combustionMix, ...overrides, source: profileId };
  if (Math.abs(Number(mix.dieselShare) + Number(mix.gasolineShare) - 1) > 1e-8) throw new RangeError('柴油与汽油占比必须合计100%');
  return mix;
}

function createPT19LeagueState({ year = 1, event = 0, seasonal = true, powertrainMix } = {}) {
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
    if (powertrainMix) { team.fleetPowertrainMix = clone(powertrainMix); team.fastBusPowertrainMix = clone(powertrainMix); }
    E.applyGates(team, year, state.years);
  });
  return state;
}

function buildFixedDecision(team, state, strategyId) {
  const profile = BY_ID[strategyId];
  if (!profile) throw new TypeError(`未知AI策略：${strategyId}`);
  const selected = profile.adaptive ? chooseAdaptiveStyle(team, state) : { engineStyle: profile.engineStyle, reason: 'PT18固定策略基准：采用预设引擎策略' };
  const decision = E.botPlan(team, state, selected.engineStyle);
  if (!E.validate({ ...team, d: decision })) throw new Error(`${team.name}固定策略基准方案无效`);
  return { decision, trace: { strategyId, strategyLabel: profile.label, selectedEngineStyle: selected.engineStyle,
    selectedEngineStyleLabel: ['均衡发展','成本领先','服务差异','规模扩张','创新转型','聚焦经营','轻资产经营'][selected.engineStyle],
    reason: selected.reason, ownSignals: {}, publicSignals: {}, policyScores: [], ownLearningSamples: 0,
    actions: { liquidity: { applied: false }, routes: { changed: false }, fastBus: { changed: false }, business: { changed: false } },
    readBoundary: 'PT18固定策略对照组；原引擎规则型策略，不读取其他小组隐藏计划', powertrainProfile: team.fastBusPowertrainMix?.source || 'PT19统一车队动力配置', applied: true, fallback: null } };
}

function applyAnnualRows(state, result) {
  const persist = [
    'cash', 'asset', 'debt', 'fleet', 'fleetLots', 'org', 'digital', 'innovation',
    'capabilities', 'businessCapabilities', 'airportCapability', 'commuteCommitment',
    'commuteContracts', 'routePermits', 'brand', 'cum', 'fastBusPowertrainMix', 'fleetPowertrainMix'
  ];
  result.rows.forEach((row, i) => {
    const team = state.teams[i];
    for (const key of persist) if (row[key] !== undefined) team[key] = clone(row[key]);
    delete team.tradeJournal; delete team.leaseJournal; delete team.capitalJournal; delete team.routeFirstPlan;
  });
}

function toAnnualRow(row, team, year, trace) {
  const businessLineContributions = Object.fromEntries((row.businessEconomics || []).map(item => [item.name, round(item.netContribution ?? item.contribution ?? 0)]));
  const fleetEnergy = {
    dieselLitres: sum((row.routeDetails || []).map(x => Number(x.dieselLitres || 0))) + Number(row.fastBus?.dieselLitres || 0),
    gasolineLitres: sum((row.routeDetails || []).map(x => Number(x.gasolineLitres || 0))) + Number(row.fastBus?.gasolineLitres || 0),
    electricityKwh: sum((row.routeDetails || []).map(x => Number(x.electricityKwh || 0))) + Number(row.fastBus?.electricityKwh || 0),
    dieselCost: sum((row.routeDetails || []).map(x => Number(x.dieselCost || 0))) + Number(row.fastBus?.dieselCost || 0),
    gasolineCost: sum((row.routeDetails || []).map(x => Number(x.gasolineCost || 0))) + Number(row.fastBus?.gasolineCost || 0),
    electricityCost: sum((row.routeDetails || []).map(x => Number(x.electricityCost || 0))) + Number(row.fastBus?.electricityCost || 0)
  };
  fleetEnergy.totalEnergyCost = fleetEnergy.dieselCost + fleetEnergy.gasolineCost + fleetEnergy.electricityCost;
  const coreMap = Object.fromEntries(CORE_BUSINESSES.map(name => [name, Number(businessLineContributions[name] ?? 0)]));
  const scorecard = scoreTeam({
    profit: row.profit, cumulativeProfit: row.cum, cash: row.cash, debt: row.debt, equity: row.equity,
    opex: row.opex, roic: row.roic, economicROIC: row.economicROIC, economicCapital: row.economicCapital || row.investedCapitalProxy,
    businessLineContributions: coreMap, org: row.org, brand: row.brand, digital: row.digital,
    innovation: row.innovation, capabilities: row.capabilities, scoreParts: row.scoreParts,
    rescueCount: row.rescueCount
  }, { weights: DEFAULT_WEIGHTS });
  return {
    year, teamId: row.id, teamName: row.name, strategyId: trace.strategyId, strategyLabel: trace.strategyLabel,
    selectedEngineStyle: trace.selectedEngineStyle, selectedEngineStyleLabel: trace.selectedEngineStyleLabel,
    decisionReason: trace.reason, decisionTrace: clone(trace),
    legacyEngineScore: round(row.score), provisionalScore: scorecard.provisionalModelScore,
    scoreStatus: scorecard.status,
    profit: round(row.profit), cumulativeProfit: round(row.cum || 0), cash: round(row.cash), equity: round(row.equity),
    debt: round(row.debt || 0), asset: round(row.asset || 0), opex: round(row.opex || 0), revenue: round(row.rev),
    roic: round(row.roic), economicROIC: round(row.economicROIC ?? row.roic),
    fuelExpense: round(row.costDetail?.fuel || 0),
    routeEnergy: (row.routeDetails || []).map(x => ({ name: x.name, dieselLitres: round(x.dieselLitres || 0), gasolineLitres: round(x.gasolineLitres || 0), electricityKwh: round(x.electricityKwh || 0), dieselCost: round(x.dieselCost || 0), gasolineCost: round(x.gasolineCost || 0), electricityCost: round(x.electricityCost || 0) })),
    fastBusRevenue: round(row.fastBus?.revenue || 0), fastBusContribution: round(row.fastBus?.contribution || 0),
    fastBusLoad: round(row.fastBus?.load || 0), fastBusBuses: round(row.fastBus?.allocatedBuses || 0),
    fleetEnergy: Object.fromEntries(Object.entries(fleetEnergy).map(([k, v]) => [k, round(v)])),
    fastBusFuel: {
      dieselLitres: round(row.fastBus?.dieselLitres || 0), gasolineLitres: round(row.fastBus?.gasolineLitres || 0),
      electricityKwh: round(row.fastBus?.electricityKwh || 0), dieselCost: round(row.fastBus?.dieselCost || 0),
      gasolineCost: round(row.fastBus?.gasolineCost || 0), electricityCost: round(row.fastBus?.electricityCost || 0),
      totalEnergyCost: round(row.fastBus?.fuelCost || 0)
    },
    businessLineContributions: coreMap,
    businessContributionTotal: round(sum(Object.values(coreMap))),
    economicCapital: round(row.economicCapital || row.investedCapitalProxy || 0),
    org: round(row.org || 0), brand: round(row.brand || 0), digital: round(row.digital || 0),
    innovation: round(row.innovation || 0), capabilities: (row.capabilities || []).map(round),
    scoreParts: clone(row.scoreParts || {}), rescueCount: row.rescueCount || 0,
    activeFleet: round(row.activeFleet || 0), idleFleet: round(row.idleFleet || 0), fleet: row.fleet || 0,
    riskNegativeCash: row.cash < 0, riskNonPositiveEquity: row.equity <= 0,
    manualEvidenceRequired: ['teamwork', 'reflection']
  };
}

function eventFor(year, eventOffset, scenario) {
  if (scenario === 'energy-shock') return 2;
  if (scenario === 'demand-contraction') return 4;
  if (scenario === 'tourism-recovery') return 3;
  return (year - 1 + eventOffset) % E.E.length;
}

function simulatePT19({ rotation = 0, eventOffset = 0, scenario = 'baseline', years = 8, seasonal = true, powertrainProfile = 'diesel90_gasoline10', powertrainOverrides = {}, agentMode = 'dynamic' } = {}) {
  const mix = resolvePowertrain(powertrainProfile, powertrainOverrides);
  const state = createPT19LeagueState({ year: 1, event: 0, seasonal, powertrainMix: mix });
  state.years = years;
  const profileBySeat = Array.from({ length: 8 }, (_, seat) => STRATEGIES[(seat + rotation) % STRATEGIES.length]);
  const annual = [];
  const fallbackCount = { count: 0 };
  const selectedStyles = {};
  const marketIntelligenceRuns = [];

  for (let year = 1; year <= years; year++) {
    state.year = year;
    state.event = eventFor(year, eventOffset, scenario);
    state.teams.forEach(team => E.applyGates(team, year, years));
    const publicMarket = E.marketIntelligence(state);
    marketIntelligenceRuns.push(publicMarket.version);
    state.teams.forEach((team, seat) => {
      const profile = profileBySeat[seat];
      const built = agentMode === 'fixed' ? buildFixedDecision(team, state, profile.id) : buildAIDecision(team, state, profile.id, { marketIntelligence: publicMarket });
      team.d = built.decision;
      team.strategyAudit = built.trace;
      if (built.trace.fallback) fallbackCount.count++;
      if (!selectedStyles[profile.id]) selectedStyles[profile.id] = [];
      selectedStyles[profile.id].push({ year, engineStyle: built.trace.selectedEngineStyle, label: built.trace.selectedEngineStyleLabel, reason: built.trace.reason });
      if (!E.validate(team)) throw new Error(`${team.name}第${year}年AI决策方案无效`);
    });
    const result = E.calc(state);
    checkSettlement(state, result);
    const yearRows = result.rows.map(row => toAnnualRow(row, state.teams[row.id], year, state.teams[row.id].strategyAudit));
    yearRows.forEach(row => {
      if (row.strategyId === 'adaptive-ai') {
        const team = state.teams[row.teamId];
        team.aiPolicyHistory = team.aiPolicyHistory || [];
        team.aiPolicyHistory.push({ year, engineStyle: row.selectedEngineStyle, reward: Number(row.provisionalScore || 0), profit: row.profit, cash: row.cash, cashCoverageMonths: row.opex > 0 ? row.cash / (row.opex / 12) : 0 });
        team.aiPolicyHistory = team.aiPolicyHistory.slice(-16);
      }
    });
    annual.push({ year, event: result.event, scenario, rows: yearRows, market: {
      fastBus: result.fastBusMarket ? { demand: result.fastBusMarket.demand, served: result.fastBusMarket.served, outside: result.fastBusMarket.outside } : null
    } });
    state.history.push(result);
    applyAnnualRows(state, result);
  }
  const finalRows = annual.at(-1).rows;
  const champion = [...finalRows].sort((a, b) => (b.provisionalScore ?? -Infinity) - (a.provisionalScore ?? -Infinity) || b.profit - a.profit || a.teamId - b.teamId)[0];
  return {
    schemaVersion: 'dayun-pt19-simulation-v1', scenario, rotation, eventOffset, years,
    powertrainProfile, powertrainMix: mix, agentMode,
    sourceBoundary: 'PT18教学经营引擎候选快照的PT19分支；离线模拟，不是17H主工程线上结算。',
    methodBoundary: '确定性、可解释规则型AI；不调用大语言模型，不读取其他小组隐藏决策；暂定分不含团队协作和复盘人工证据。',
    initialConditions: { teams: 8, openingCash: 12000, openingDebt: 4800, openingFleet: 240, openingAsset: 15600, identical: true },
    profileBySeat: profileBySeat.map((profile, seat) => ({ seat, id: profile.id, label: profile.label })),
    annual, finalRows, selectedStyles, fallbackCount: fallbackCount.count,
    marketIntelligenceVersions: [...new Set(marketIntelligenceRuns)],
    champion: { teamId: champion.teamId, strategyId: champion.strategyId, strategyLabel: champion.strategyLabel, provisionalScore: champion.provisionalScore, profit: champion.profit },
    totals: {
      revenue: round(sum(finalRows.map(x => x.revenue)), 4),
      profit: round(sum(finalRows.map(x => x.profit)), 4),
      cash: round(sum(finalRows.map(x => x.cash)), 4),
      averageProvisionalScore: round(mean(finalRows.map(x => x.provisionalScore || 0)), 4),
      negativeCashTeams: finalRows.filter(x => x.riskNegativeCash).length,
      nonPositiveEquityTeams: finalRows.filter(x => x.riskNonPositiveEquity).length,
      fastBusContribution: round(sum(finalRows.map(x => x.fastBusContribution)), 4),
      fastBusEnergyCost: round(sum(finalRows.map(x => x.fastBusFuel.totalEnergyCost)), 4),
      fleetEnergyCost: round(sum(finalRows.map(x => x.fleetEnergy.totalEnergyCost)), 4),
      fleetGasolineLitres: round(sum(finalRows.map(x => x.fleetEnergy.gasolineLitres)), 4)
    }
  };
}

function aggregateTournament(runs) {
  const byStrategy = new Map(STRATEGIES.map(s => [s.id, []]));
  const championCounts = Object.fromEntries(STRATEGIES.map(s => [s.id, 0]));
  const bySeat = Array.from({ length: 8 }, () => []);
  for (const run of runs) {
    championCounts[run.champion.strategyId]++;
    for (const row of run.finalRows) {
      byStrategy.get(row.strategyId).push(row);
      bySeat[row.teamId].push(row);
    }
  }
  const strategies = STRATEGIES.map(s => {
    const rows = byStrategy.get(s.id);
    const styleCounts = {};
    for (const run of runs) for (const decision of (run.selectedStyles?.[s.id] || [])) {
      styleCounts[decision.label] = (styleCounts[decision.label] || 0) + 1;
    }
    if (!Object.keys(styleCounts).length) for (const row of rows) styleCounts[row.selectedEngineStyleLabel] = (styleCounts[row.selectedEngineStyleLabel] || 0) + 1;
    return {
      id: s.id, label: s.label, samples: rows.length,
      averageProvisionalScore: round(mean(rows.map(r => r.provisionalScore || 0))),
      averageProfit: round(mean(rows.map(r => r.profit))), averageCash: round(mean(rows.map(r => r.cash))),
      averageFastBusContribution: round(mean(rows.map(r => r.fastBusContribution))),
      averageFastBusEnergyCost: round(mean(rows.map(r => r.fastBusFuel?.totalEnergyCost || 0))),
      averageFleetEnergyCost: round(mean(rows.map(r => r.fleetEnergy?.totalEnergyCost || 0))),
      negativeCashRate: round(rows.filter(r => r.riskNegativeCash).length / Math.max(1, rows.length)),
      championCount: championCounts[s.id], styleSelectionCounts: styleCounts
    };
  }).sort((a, b) => b.averageProvisionalScore - a.averageProvisionalScore);
  const seatResults = bySeat.map((rows, seat) => ({ seat: seat + 1, samples: rows.length, averageScore: round(mean(rows.map(r => r.provisionalScore || 0))) }));
  return {
    strategies, championCounts, seatResults,
    fairness: { seatAverageScoreRange: round(Math.max(...seatResults.map(x => x.averageScore)) - Math.min(...seatResults.map(x => x.averageScore))),
      seatSamples: seatResults.map(x => x.samples), note: '每个策略在每个座位轮换；本项只检验确定性轮换，不替代线上延迟、并发和随机种子公平性验收。' }
  };
}

function evaluatePowertrainSensitivity() {
  const baseMix = resolvePowertrain('diesel90_gasoline10');
  const state = createPT19LeagueState({ year: 1, event: 0, seasonal: false, powertrainMix: baseMix });
  for (let year = 1; year <= 3; year++) {
    state.year = year;
    state.event = (year - 1) % E.E.length;
    state.teams.forEach(team => { E.applyGates(team, year, 8); team.d = E.botPlan(team, state, 0); });
    const warmup = E.calc(state); checkSettlement(state, warmup); state.history.push(warmup); applyAnnualRows(state, warmup);
  }
  state.year = 4; state.event = 0;
  state.teams.forEach((team, seat) => {
    E.applyGates(team, 4, 8);
    const profile = STRATEGIES[seat];
    const style = profile.adaptive ? chooseAdaptiveStyle(team, state).engineStyle : profile.engineStyle;
    team.d = E.botPlan(team, state, style);
  });
  const results = [];
  for (const powertrainProfile of ['diesel_bus', 'diesel90_gasoline10', 'gasoline_coaster']) {
    const mix = resolvePowertrain(powertrainProfile), scenario = clone(state);
    scenario.teams.forEach(team => { team.fleetPowertrainMix = clone(mix); team.fastBusPowertrainMix = clone(mix); });
    const settled = E.calc(scenario); checkSettlement(scenario, settled);
    const energy = settled.rows.reduce((acc, row) => {
      const add = (key, value) => { acc[key] += Number(value || 0); };
      for (const route of row.routeDetails || []) for (const key of ['dieselLitres','gasolineLitres','electricityKwh','dieselCost','gasolineCost','electricityCost']) add(key, route[key]);
      if (row.fastBus) for (const key of ['dieselLitres','gasolineLitres','electricityKwh','dieselCost','gasolineCost','electricityCost']) add(key, row.fastBus[key]);
      add('fuelCost', row.costDetail?.fuel || 0); add('profit', row.profit); add('revenue', row.rev);
      add('fastBusContribution', row.fastBus?.contribution || 0); add('passengers', row.pass || 0);
      add('seatCapacity', sum((row.routeDetails || []).map(x => x.capacity || 0)) + Number(row.fastBus?.capacity || 0));
      return acc;
    }, { dieselLitres:0,gasolineLitres:0,electricityKwh:0,dieselCost:0,gasolineCost:0,electricityCost:0,fuelCost:0,profit:0,revenue:0,fastBusContribution:0,passengers:0,seatCapacity:0 });
    results.push({ powertrainProfile, basis: '同一第4年八组经营方案、同一市场事件、仅切换车辆动力结构；用于隔离动力配置影响，不是八年经营预测', ...Object.fromEntries(Object.entries(energy).map(([k,v]) => [k, round(v)])) });
  }
  return results;
}

function buildPT19Evaluation({ rotations = 8, eventOffsets = 8, years = 8 } = {}) {
  const baselineRuns = [];
  const adaptiveRuns = [];
  const stressRuns = [];
  for (let rotation = 0; rotation < rotations; rotation++) {
    for (let eventOffset = 0; eventOffset < eventOffsets; eventOffset++) {
      const fixed = simulatePT19({ rotation, eventOffset, years, seasonal: true, scenario: 'baseline', agentMode: 'fixed' });
      baselineRuns.push(fixed);
      adaptiveRuns.push(simulatePT19({ rotation, eventOffset, years, seasonal: true, scenario: 'baseline', agentMode: 'dynamic' }));
    }
    for (const scenario of ['energy-shock', 'demand-contraction', 'tourism-recovery']) {
      stressRuns.push(simulatePT19({ rotation, eventOffset: 0, years, seasonal: true, scenario }));
    }
  }
  const baseline = aggregateTournament(baselineRuns);
  const adaptive = aggregateTournament(adaptiveRuns);
  const stress = {};
  for (const scenario of ['energy-shock', 'demand-contraction', 'tourism-recovery']) {
    const runs = stressRuns.filter(r => r.scenario === scenario);
    stress[scenario] = { runs: runs.length, champions: aggregateTournament(runs).championCounts,
      averageProfit: round(mean(runs.map(r => r.totals.profit))), averageScore: round(mean(runs.map(r => r.totals.averageProvisionalScore))),
      averageFastBusContribution: round(mean(runs.map(r => r.totals.fastBusContribution))), fallbackCount: sum(runs.map(r => r.fallbackCount)) };
  }
  const powertrainSensitivity = evaluatePowertrainSensitivity();
  const paired = adaptiveRuns.map((run, i) => ({
    rotation: run.rotation, eventOffset: run.eventOffset,
    scoreDelta: round(run.totals.averageProvisionalScore - baselineRuns[i].totals.averageProvisionalScore),
    profitDelta: round(run.totals.profit - baselineRuns[i].totals.profit),
    fastBusContributionDelta: round(run.totals.fastBusContribution - baselineRuns[i].totals.fastBusContribution)
  }));
  const sortedProfitDeltas = paired.map(x => x.profitDelta).sort((a, b) => a - b);
  const adaptiveStyleCounts = {};
  let adaptiveDecisionCount = 0, adaptiveStyleSwitches = 0;
  for (const run of adaptiveRuns) {
    const decisions = run.selectedStyles['adaptive-ai'] || [];
    let priorStyle = null;
    for (const item of decisions) {
      adaptiveStyleCounts[item.label] = (adaptiveStyleCounts[item.label] || 0) + 1;
      adaptiveDecisionCount++;
      if (priorStyle !== null && priorStyle !== item.engineStyle) adaptiveStyleSwitches++;
      priorStyle = item.engineStyle;
    }
  }
  const fallbackCounts = { fixed: sum(baselineRuns.map(r => r.fallbackCount)), dynamic: sum(adaptiveRuns.map(r => r.fallbackCount)), stress: sum(stressRuns.map(r => r.fallbackCount)) };
  return {
    schemaVersion: 'dayun-pt19-evaluation-v1', generatedAt: new Date().toISOString(),
    boundary: '所有结果均为离线教学模拟；PT19候选引擎与PT18固定策略使用相同的动力成本分支和教学参数。',
    methodology: { rotations, eventOffsets, years, baselineRuns: baselineRuns.length, adaptiveRuns: adaptiveRuns.length, stressRuns: stressRuns.length, fallbackCounts,
      totalTeamYearRows: (baselineRuns.length + adaptiveRuns.length + stressRuns.length) * years * 8,
      scoring: 'PT18七维评分中的模型暂定分；团队协作和复盘人工证据缺失，因此不生成最终分。',
      ai: '可解释规则型AI，不是LLM；只读取本企业历史结果和公开市场信息。' },
    baseline, adaptive, stress, powertrainSensitivity,
    adaptiveLearning: { decisions: adaptiveDecisionCount, styleSwitches: adaptiveStyleSwitches, styleSelectionCounts: adaptiveStyleCounts, method: '确定性上下文规则 + 基于本企业历史暂定分的UCB探索；不读取其他小组私有决策' },
    pairedComparison: { runs: paired.length, averageScoreDelta: round(mean(paired.map(x => x.scoreDelta))), averageProfitDelta: round(mean(paired.map(x => x.profitDelta))), medianProfitDelta: round(sortedProfitDeltas[Math.floor(sortedProfitDeltas.length / 2)]), p25ProfitDelta: round(sortedProfitDeltas[Math.floor(sortedProfitDeltas.length * 0.25)]), p75ProfitDelta: round(sortedProfitDeltas[Math.floor(sortedProfitDeltas.length * 0.75)]), averageFastBusContributionDelta: round(mean(paired.map(x => x.fastBusContributionDelta))), improvedScoreRuns: paired.filter(x => x.scoreDelta > 0).length, paired },
    sampleRun: adaptiveRuns[0],
    releaseBoundary: { status: 'candidate-module-only', mainProjectMerged: false, realHttpSettlement: false, liveConcurrency: false, manualEvidenceFinalScore: false }
  };
}

module.exports = { resolvePowertrain, createPT19LeagueState, buildFixedDecision, simulatePT19, aggregateTournament, evaluatePowertrainSensitivity, buildPT19Evaluation, toAnnualRow };
