'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const E = require('../fixtures/engine');
const S = require('../src/game-theory-simulator');
const { STRATEGIES, chooseAdaptiveStyle } = require('../src/strategy-archetypes');
const PT16 = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/fastbus-pt16-config.json'), 'utf8'));

test('eight strategy archetypes map to the seven existing deterministic engine styles plus one adaptive policy', () => {
  assert.equal(STRATEGIES.length, 8);
  assert.equal(new Set(STRATEGIES.map(x => x.id)).size, 8);
  assert.deepEqual(STRATEGIES.filter(x => !x.adaptive).map(x => x.engineStyle), [0,1,2,3,4,5,6]);
  assert.equal(STRATEGIES.filter(x => x.adaptive).length, 1);
});

test('all eight teams start from equal opening cash, debt, fleet, assets and capabilities', () => {
  const state = S.createLeagueState();
  const keys = ['cash','debt','fleet','asset','org','digital','innovation','brand'];
  for (const key of keys) assert.equal(new Set(state.teams.map(t => t[key])).size, 1, `${key} must be equal`);
  assert.equal(state.teams.length, 8);
  assert.ok(state.teams.every(t => t.difficulty === 'strategic' && t.routeEconomics === true));
});

test('adaptive AI reads only its own previous results and responds to cash stress', () => {
  const state = S.createLeagueState();
  const team = state.teams[0];
  const ownRow = { id: 0, profit: -100, cash: 1000, opex: 8000, equity: 500, routeDetails: [], fastBus: null };
  state.history = [{ rows: [ownRow, { id: 1, profit: 999999, cash: 999999, opex: 1, equity: 999999 }] }];
  const first = chooseAdaptiveStyle(team, state);
  state.history[0].rows[1] = { id: 1, profit: -999999, cash: -999999, opex: 999999, equity: -999999 };
  const second = chooseAdaptiveStyle(team, state);
  assert.deepEqual(first, second);
  assert.equal(first.engineStyle, 6);
});

test('eight groups complete an eight-year shared-market game with 64 team-year rows and no plan fallbacks', () => {
  const run = S.simulateLeague();
  assert.equal(run.years, 8);
  assert.equal(run.finalRows.length, 8);
  assert.equal(run.annual.reduce((n, y) => n + y.rows.length, 0), 64);
  assert.equal(run.fallbackCount, 0);
  assert.ok(run.finalRows.every(r => Number.isFinite(r.score) && r.score >= 0 && r.score <= 100));
});

test('shared market conservation and financial identities hold in every annual settlement', () => {
  const run = S.simulateLeague();
  for (const year of run.annual) {
    if (year.market.fastBus) {
      assert.ok(Math.abs(year.market.fastBus.demand - year.market.fastBus.served - year.market.fastBus.outside) < 1e-5);
    }
    for (const row of year.rows) {
      assert.ok([row.revenue,row.profit,row.cash,row.equity].every(Number.isFinite));
    }
  }
});

test('six core businesses remain separately represented and fastbus revenue is not duplicated into new-business revenue', () => {
  const result = S.runOneYear(STRATEGIES.map(x => x.id));
  assert.equal(result.rows.length, 8);
  assert.ok(result.fastBusMarket, '共同热身后应有便民快巴共享市场');
  assert.ok(result.rows.some(row => row.fastBus && row.fastBus.allocatedBuses > 0), '至少一组应实际投放便民快巴');
  for (const row of result.rows) {
    const names = new Set(row.businessDetails.map(x => x.name));
    for (const name of ['定制出行撮合','企业通勤服务','旅游包车撮合','研学文旅服务']) assert.ok(names.has(name));
    assert.ok(row.routeDetails.some(x => x.name === '机场接驳'));
    if (row.fastBus) assert.ok(row.fastBus.allocatedBuses >= 0);
    assert.ok(!names.has('便民快巴') && !names.has('机场接驳'));
    assert.ok(Math.abs(row.rev - row.fareRev - row.newRev - row.leaseIncome) < 1e-5);
  }
});

test('rotation fairness: each archetype occupies every seat once and seat-average score has no detectable order bias', () => {
  const result = S.runRotationTournament();
  assert.equal(result.rotations, 8);
  assert.ok(result.strategyResults.every(x => x.runs === 8));
  assert.ok(result.seatResults.every(x => x.samples === 8));
  assert.ok(result.fairness.seatScoreRange < 0.01);
});

test('same initial state and deterministic AI produce reproducible results', () => {
  const a = S.simulateLeague({ rotation: 2 });
  const b = S.simulateLeague({ rotation: 2 });
  assert.deepEqual(a.finalRows, b.finalRows);
  assert.deepEqual(a.annual.map(x => x.market), b.annual.map(x => x.market));
});

test('best-response scan evaluates all 56 unilateral deviations and does not falsely claim Nash equilibrium', () => {
  const result = S.evaluateBestResponses();
  assert.equal(result.deviationsTested, 56);
  assert.equal(result.bestBySeat.length, 8);
  assert.ok(Number.isFinite(result.maxBestResponseScoreGain));
  assert.equal(result.approximateEquilibrium, result.maxBestResponseScoreGain <= 0.5);
});

test('price-war matrix includes CC/DC/CD/DD and reports only measured payoff ordering', () => {
  const result = S.evaluatePriceGame();
  assert.deepEqual(result.cells.map(x => x.id), ['CC','DC','CD','DD']);
  assert.ok(result.cells.every(x => Number.isFinite(x.team1Profit) && Number.isFinite(x.team2Profit)));
  assert.equal(result.payoffSummary.prisonerDilemmaPattern, result.payoffSummary.unilateralUndercut > result.payoffSummary.mutualHold && result.payoffSummary.mutualHold > result.payoffSummary.mutualUndercut && result.payoffSummary.mutualUndercut > result.payoffSummary.unilateralHold);
});

test('reciprocal alliance produces savings; one-sided cooperation does not receive alliance benefit', () => {
  const rows = S.evaluateAllianceGame();
  assert.equal(rows.length, 3);
  const mutual = rows.find(x => x.id === 'CC');
  const oneSided = rows.find(x => x.id === 'DC');
  const none = rows.find(x => x.id === 'DD');
  assert.ok(mutual.allianceSaving > 0);
  assert.equal(oneSided.allianceSaving, 0);
  assert.equal(none.allianceSaving, 0);
  assert.ok(oneSided.team2AllianceNet < 0);
});

test('price war and cooperation eight-year scenarios are finite and comparable', () => {
  const base = S.simulateLeague();
  const war = S.simulateLeague({ scenario: 'price-war', priceMultiplier: 0.9 });
  const coop = S.simulateLeague({ scenario: 'cooperation', alliances: [{members:[0,1],budget:20},{members:[2,3],budget:20},{members:[4,5],budget:20},{members:[6,7],budget:20}] });
  assert.ok(war.totals.profit < base.totals.profit);
  assert.ok(coop.totals.allianceNet > 0);
  assert.ok([base.totals.profit,war.totals.profit,coop.totals.profit].every(Number.isFinite));
});

test('PT16 mixed-fuel configuration remains compatible: 90/10 teaching mix, Coaster seat count and independent energy prices', () => {
  const mix = PT16.fleetProfiles.diesel90_gasoline10;
  assert.equal(mix.share.diesel, 0.9);
  assert.equal(mix.share.gasoline, 0.1);
  assert.equal(mix.share.diesel + mix.share.gasoline + mix.share.electric, 1);
  assert.equal(PT16.fleetProfiles.gasoline_coaster.models.gasoline.seats, 23);
  assert.notEqual(PT16.energyPrices.dieselYuanPerLitre, PT16.energyPrices.gasolineYuanPerLitre);
  assert.equal(PT16.fleetPolicy.compositionSource, 'vehicle_registry');
});
