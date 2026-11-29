'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../fixtures/engine');
const { createPT19LeagueState } = require('../src/pt19-simulator');
const { STRATEGIES } = require('../src/strategy-archetypes');
const AI = require('../src/ai-decision-engine');
const { simulatePT19, resolvePowertrain, evaluatePowertrainSensitivity } = require('../src/pt19-simulator');

test('PT19 default fast-bus mix supports 90% diesel and 10% gasoline Coaster', () => {
  const team = { digital: 20, capabilities: [0, 0, 0] };
  const mix = E.fastBusPowertrain(team);
  assert.equal(mix.dieselShare, 0.9);
  assert.equal(mix.gasolineShare, 0.1);
  assert.equal(E.fastBusSeatCapacity(team, { fastBusBuses: 10 }), 374);
});

test('diesel, mixed-fuel and gasoline Coaster profiles have distinct seats and energy costs', () => {
  const diesel = resolvePowertrain('diesel_bus');
  const mixed = resolvePowertrain('diesel90_gasoline10');
  const gasoline = resolvePowertrain('gasoline_coaster');
  const plan = { fastBusBuses: 10 };
  const teamFor = fastBusPowertrainMix => ({ digital: 0, capabilities: [0, 0, 0], fastBusPowertrainMix });
  const dTeam = teamFor(diesel), mTeam = teamFor(mixed), gTeam = teamFor(gasoline);
  assert.equal(E.fastBusSeatCapacity(dTeam, plan), 390);
  assert.equal(E.fastBusSeatCapacity(mTeam, plan), 374);
  assert.equal(E.fastBusSeatCapacity(gTeam, plan), 230);
  const d = E.fastBusEnergyBreakdown(dTeam, plan, 10, 6, 50, 1, 0);
  const m = E.fastBusEnergyBreakdown(mTeam, plan, 10, 6, 50, 1, 0);
  const g = E.fastBusEnergyBreakdown(gTeam, plan, 10, 6, 50, 1, 0);
  assert.ok(d.totalCost > 0 && m.totalCost > 0 && g.totalCost > 0);
  assert.equal(m.gasolineLitres > 0, true);
  assert.equal(d.gasolineLitres, 0);
  assert.equal(g.dieselLitres, 0);
  assert.equal(m.gasolineLitres, 19200);
  assert.equal(g.gasolineLitres, 192000);
  assert.ok(d.totalCost > 0 && m.totalCost > 0 && g.totalCost > 0);
});

test('electric fast-bus allocation remains separate from diesel/gasoline combustion mix', () => {
  const mix = resolvePowertrain('diesel90_gasoline10');
  const team = { digital: 0, capabilities: [0, 0, 0], fastBusPowertrainMix: mix };
  const plan = { fastBusBuses: 10, evRoute5: 2 };
  const energy = E.fastBusEnergyBreakdown(team, plan, 10, 6, 50, 1, 0);
  assert.ok(energy.electricityKwh > 0);
  assert.ok(energy.dieselLitres > 0 && energy.gasolineLitres > 0);
  assert.equal(energy.electricBuses, 2);
});

test('invalid diesel/gasoline mix is rejected rather than silently normalized', () => {
  assert.throws(() => E.fastBusPowertrain({ fastBusPowertrainMix: { dieselShare: 0.7, gasolineShare: 0.2 } }), /合计100%/);
  assert.throws(() => resolvePowertrain('diesel90_gasoline10', { gasolineShare: 0.2 }), /合计100%/);
});

test('whole-fleet powertrain sensitivity uses identical year-4 plans and isolates fuel/seat effects', () => {
  const results = evaluatePowertrainSensitivity();
  assert.equal(results.length, 3);
  const diesel = results.find(x => x.powertrainProfile === 'diesel_bus');
  const mixed = results.find(x => x.powertrainProfile === 'diesel90_gasoline10');
  const gasoline = results.find(x => x.powertrainProfile === 'gasoline_coaster');
  assert.ok(diesel && mixed && gasoline);
  assert.equal(diesel.gasolineLitres, 0);
  assert.ok(mixed.gasolineLitres > 0 && mixed.dieselLitres > 0);
  assert.equal(gasoline.dieselLitres, 0);
  assert.ok([diesel.fuelCost, mixed.fuelCost, gasoline.fuelCost].every(Number.isFinite));
  assert.ok(gasoline.seatCapacity < mixed.seatCapacity && mixed.seatCapacity < diesel.seatCapacity);
});

test('AI decision trace reads own history and public market catalog only', () => {
  const state = createPT19LeagueState({ year: 4, event: 2, seasonal: false, powertrainMix: E.FASTBUS_DEFAULT_POWERTRAIN });
  state.teams.forEach(t => E.applyGates(t, 4, 8));
  const team = state.teams[0];
  const publicMarket = E.marketIntelligence(state);
  const first = AI.buildAIDecision(team, state, 'adaptive-ai', { marketIntelligence: publicMarket });
  state.teams[1].cash = 999999999;
  state.teams[1].d.routes[0].fare = 999999;
  state.teams[1].d.secretStrategy = 'private rival plan';
  const second = AI.buildAIDecision(team, state, 'adaptive-ai', { marketIntelligence: publicMarket });
  assert.deepEqual(first.decision, second.decision);
  assert.match(first.trace.readBoundary, /不读取其他小组隐藏报价/);
});

test('adaptive AI changes engine style when the same team faces distinct market contexts', () => {
  const own = { hasHistory: true, cash: 50000, equity: 50000, opex: 10000, profit: 2000, profitMargin: 0.12,
    cashCoverageMonths: 8, avgLoad: 82, routes: [{ buses: 1, load: 90, contribution: 300, margin: 0.2 }],
    business: [], digital: 20, brand: 40, fastBus: { load: 90, contribution: 200 }, policyHistory: [] };
  const energy = AI.selectAdaptiveStyle(own, { event: 2, eventName: '能源上涨', markets: [], marketGrowthMean: 0 });
  const tourism = AI.selectAdaptiveStyle(own, { event: 3, eventName: '文旅复苏', markets: [], marketGrowthMean: 0 });
  assert.notEqual(energy.engineStyle, tourism.engineStyle);
});

test('route feedback preserves total route fleet and business investment reallocation preserves total budget', () => {
  const plan = { routes: E.R.map((r, i) => ({ buses: i < 3 ? 10 : 0, trips: 3, fare: r.fare })) };
  const own = { hasHistory: true, routes: E.R.map((r, i) => ({ name: r.name, load: i === 0 ? 92 : 35, contribution: i === 0 ? 500 : -20, revenue: 100, margin: i === 0 ? .5 : -.2 })) };
  const pub = { markets: E.R.map((r, i) => ({ id: `road-${i}`, growth: i === 0 ? .1 : -.03 })) };
  const before = plan.routes.reduce((n, r) => n + r.buses, 0);
  AI.applyRouteFeedback(plan, own, pub, { gates: [true, true, true, true, true] });
  assert.equal(plan.routes.reduce((n, r) => n + r.buses, 0), before);
  const businessPlan = { businessInvestment: [100, 100, 100, 100, 100] };
  const businessOwn = { hasHistory: true, business: [{ name: '定制出行撮合', contribution: 100, revenue: 100 }] };
  AI.applyBusinessPortfolioFeedback(businessPlan, businessOwn, { markets: Array.from({ length: 5 }, (_, i) => ({ id: `business-${i}`, growth: .02 })) }, { gates: [true, true, true, true, true] });
  assert.equal(businessPlan.businessInvestment.reduce((n, x) => n + x, 0), 500);
});

test('cash guardrail blocks new fleet purchases and new borrowing under liquidity stress', () => {
  const plan = { buy: 12, loan: 800, repay: 200, marketing: 100, ai: 200, newbiz: 100, training: 100, projects: [100, 100, 100], businessInvestment: [100, 100, 100, 100, 100], allianceBudget: 40 };
  const result = AI.applyLiquidityGuardrail(plan, { hasHistory: true, cash: 500, equity: 1000, opex: 10000, profit: -100, cashCoverageMonths: .6 }, { cash: 500 });
  assert.equal(result.applied, true);
  assert.equal(plan.buy, 0);
  assert.equal(plan.loan, 0);
  assert.equal(plan.ai < 200, true);
});

test('PT19 eight teams complete eight-year game with no invalid-plan fallback and independent fast-bus energy ledger', () => {
  const result = simulatePT19({ rotation: 0, eventOffset: 0, years: 8 });
  assert.equal(result.finalRows.length, 8);
  assert.equal(result.annual.length, 8);
  assert.equal(result.fallbackCount, 0);
  assert.equal(result.totals.negativeCashTeams, 0);
  assert.ok(result.finalRows.some(r => r.fastBusFuel.gasolineLitres > 0));
  assert.ok(result.finalRows.some(r => r.fleetEnergy.gasolineLitres > r.fastBusFuel.gasolineLitres));
  for (const row of result.finalRows) {
    const energyParts = row.fastBusFuel.dieselCost + row.fastBusFuel.gasolineCost + row.fastBusFuel.electricityCost;
    assert.ok(Math.abs(row.fastBusFuel.totalEnergyCost - energyParts) <= 0.0002);
    assert.equal(row.businessLineContributions['便民快巴'], row.fastBusContribution);
    assert.ok(Math.abs(row.fuelExpense - row.fleetEnergy.totalEnergyCost) <= 0.0003);
    assert.ok(row.routeEnergy.every(x => x.dieselLitres >= 0 && x.gasolineLitres >= 0));
  }
});

test('all eight strategic identities remain available and adaptive AI learns only from own scorecard outcomes', () => {
  assert.equal(STRATEGIES.length, 8);
  const result = simulatePT19({ rotation: 0, eventOffset: 0, years: 8 });
  const adaptive = result.annual.flatMap(y => y.rows).filter(r => r.strategyId === 'adaptive-ai');
  assert.equal(adaptive.length, 8);
  assert.ok(adaptive[0].decisionTrace.ownLearningSamples === 0);
  assert.ok(adaptive.at(-1).decisionTrace.ownLearningSamples >= 6);
  assert.ok(new Set(adaptive.map(r => r.selectedEngineStyle)).size >= 2);
});
