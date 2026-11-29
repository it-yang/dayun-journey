'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../src/game-theory-simulator');
const F = require('../src/scoring-framework');

function sampleRow() {
  const run = S.simulateLeague({ rotation: 0, eventOffset: 0 });
  return run.finalRows[0];
}
function validEvidence() {
  return {
    teamwork: { score: 82, evidenceIds: ['peer-review-1', 'meeting-log-2'], reviewerIds: ['judge-a', 'judge-b'], teamMemberIds: ['member-1', 'member-2'], rubricVersion: 'PT18-v1', assessedAt: '2026-11-28T10:00:00+08:00' },
    reflection: { score: 88, evidenceIds: ['review-record-1'], reviewerId: 'facilitator-a', rubricVersion: 'PT18-v1', assessedAt: '2026-11-28T10:10:00+08:00' }
  };
}

test('default seven-dimension weights sum to 100 and model/manual dimensions are separated', () => {
  assert.equal(Object.values(F.DEFAULT_WEIGHTS).reduce((a,b)=>a+b,0), 100);
  assert.deepEqual(F.MODEL_DIMENSIONS, ['financial','cashSafety','capitalEfficiency','businessPortfolio','serviceCapability']);
  assert.deepEqual(F.MANUAL_DIMENSIONS, ['teamwork','reflection']);
});


test('versioned score-weight configuration matches the executable default scoring contract', () => {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/score-weights.json'), 'utf8'));
  assert.equal(config.version, 'PT18-score-v1');
  assert.deepEqual(config.default, F.DEFAULT_WEIGHTS);
  for (const profile of Object.values(config.profiles)) assert.equal(Object.values(profile).reduce((a,b)=>a+b,0), 100);
});

test('weight validation rejects missing, negative, non-finite and non-100 totals', () => {
  assert.throws(() => F.validateWeights({ financial: 100 }), /非负有限数/);
  assert.throws(() => F.validateWeights({ ...F.DEFAULT_WEIGHTS, financial: -1 }), /非负有限数/);
  assert.throws(() => F.validateWeights({ ...F.DEFAULT_WEIGHTS, financial: NaN }), /非负有限数/);
  assert.throws(() => F.validateWeights({ ...F.DEFAULT_WEIGHTS, financial: 26 }), /合计必须为100/);
});

test('model score is provisional until teamwork and reflection have traceable human evidence', () => {
  const result = F.scoreTeam(sampleRow());
  assert.equal(result.status, 'provisional-model-only');
  assert.equal(result.finalScore, null);
  assert.ok(result.provisionalModelScore >= 0 && result.provisionalModelScore <= 100);
  assert.equal(result.dimensions.teamwork.score, null);
  assert.equal(result.dimensions.reflection.score, null);
});

test('final score is issued only when both manual dimensions have valid evidence', () => {
  const result = F.scoreTeam(sampleRow(), { evidence: validEvidence() });
  assert.equal(result.status, 'final-ready');
  assert.ok(result.finalScore >= 0 && result.finalScore <= 100);
  assert.equal(result.dimensions.teamwork.score, 82);
  assert.equal(result.dimensions.reflection.score, 88);
});

test('teamwork assessment requires two independent reviewers and forbids self-review', () => {
  const evidence = validEvidence();
  evidence.teamwork.reviewerIds = ['judge-a'];
  assert.equal(F.validateAssessmentSubmission(evidence).valid, false);
  evidence.teamwork.reviewerIds = ['member-1','judge-b'];
  assert.equal(F.validateAssessmentSubmission(evidence).valid, false);
});

test('duplicate or missing evidence references invalidate manual assessment', () => {
  const evidence = validEvidence();
  evidence.reflection.evidenceIds = ['same','same'];
  assert.equal(F.validateAssessmentSubmission(evidence).valid, false);
  evidence.reflection.evidenceIds = ['review-record-1'];
  evidence.reflection.rubricVersion = '';
  assert.equal(F.validateAssessmentSubmission(evidence).valid, false);
});

test('business portfolio score uses only the six core businesses and never counts digital platform as a seventh core business', () => {
  const row = sampleRow();
  const a = F.deriveModelDimensions(row);
  const changed = { ...row, businessLineContributions: { ...row.businessLineContributions, '数字出行平台': 999999999 } };
  const b = F.deriveModelDimensions(changed);
  assert.equal(a.businessPortfolio, b.businessPortfolio);
  assert.equal(a.diagnostics.coreBusinessCount, 6);
  assert.equal(a.modelDataComplete, true);
});

test('missing core-business or service proxy data is not silently scored as zero or neutral', () => {
  const row = sampleRow();
  delete row.businessLineContributions['便民快巴'];
  const result = F.scoreTeam(row);
  assert.equal(result.status, 'insufficient-model-data');
  assert.equal(result.finalScore, null);
  assert.equal(result.provisionalModelScore, null);
});

test('cash and equity distress create transparent score penalties without changing source financial data', () => {
  const row = sampleRow();
  const before = { cash: row.cash, equity: row.equity };
  const safe = F.scoreTeam(row);
  const distressed = F.scoreTeam({ ...row, cash: -1, equity: -1 });
  assert.ok(distressed.distressPenalty > safe.distressPenalty);
  assert.equal(row.cash, before.cash);
  assert.equal(row.equity, before.equity);
});

test('all four weight profiles are valid and have documented seven-dimension totals', () => {
  for (const profile of Object.values(F.WEIGHT_PROFILES)) {
    assert.equal(Object.values(F.validateWeights(profile.weights)).reduce((a,b)=>a+b,0), 100);
  }
});

test('event-order and seat-rotation robustness tournament covers 128 runs and 8192 team-year rows', () => {
  const environments = [{ scenario: 'baseline' }, { scenario: 'price-war', priceMultiplier: 0.9 }];
  const runs = environments.flatMap(environment => Array.from({ length: 8 }, (_, eventOffset) =>
    Array.from({ length: 8 }, (_, rotation) => S.simulateLeague({ rotation, eventOffset, scenario: environment.scenario, priceMultiplier: environment.priceMultiplier ?? 1 }))
  ).flat());
  assert.equal(runs.length, 128);
  assert.equal(runs.reduce((n,r)=>n+r.annual.reduce((m,y)=>m+y.rows.length,0),0),8192);
  const results = F.evaluateWeightProfiles(runs);
  for (const profile of Object.values(results)) {
    assert.equal(profile.seatMeans.length, 8);
    assert.ok(profile.seatMeans.every(x => x.samples === 128));
    assert.equal(profile.fairness.seatScoreRange, 0);
    assert.ok(Object.values(profile.fairness.championCounts).reduce((a,b)=>a+b,0) === 128);
  }
});

test('weight sensitivity does not produce one universal winner across all runs', () => {
  const environments = [{ scenario: 'baseline' }, { scenario: 'price-war', priceMultiplier: 0.9 }];
  const runs = environments.flatMap(environment => Array.from({ length: 8 }, (_, eventOffset) =>
    Array.from({ length: 8 }, (_, rotation) => S.simulateLeague({ rotation, eventOffset, scenario: environment.scenario, priceMultiplier: environment.priceMultiplier ?? 1 }))
  ).flat());
  const results = F.evaluateWeightProfiles(runs);
  for (const profile of Object.values(results)) {
    const winners = Object.values(profile.fairness.championCounts).filter(x => x > 0);
    assert.ok(winners.length >= 3, '至少三种策略在不同座位/事件次序/环境中获得冠军');
    assert.ok(Math.max(...winners) < 128, '不能由单一策略包揽全部冠军');
  }
});
