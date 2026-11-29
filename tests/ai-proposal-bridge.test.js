'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../vendor/pt19/fixtures/engine');
const { sanitizePublicMarket, sanitizeOwnHistoryRow, buildDecisionProposal, assertProposalFresh } = require('../src/ai-proposal-bridge');

function stateFixture() {
  const state = E.init();
  state.year = 1; state.years = 8; state.event = 0; state.growth = true; state.regional = true;
  state.routeEconomics = true; state.seasonal = true; state.history = [];
  state.teams.forEach(team => { E.regionalStart(team, true); team.difficulty = 'strategic'; team.routeEconomics = true; E.applyGates(team, 1, 8); });
  return state;
}

test('public market sanitizer keeps only public catalog fields', () => {
  const input = { version: 'm1', year: 1, regional: true, seasonal: true, markets: [{ id: 'road-5', name: '便民快巴', baseDemand: 100, growth: 0.02, privateMemo: 'ignored' }] };
  const safe = sanitizePublicMarket(input);
  assert.equal(safe.markets[0].id, 'road-5');
  assert.equal(safe.markets[0].privateMemo, undefined);
});

test('public market sanitizer rejects competitor hidden information', () => {
  assert.throws(() => sanitizePublicMarket({ markets: [{ id: 'road-1', hiddenCompetitorBid: 10 }] }), { code: 'PT20_PRIVATE_INPUT_FIELD' });
  assert.throws(() => sanitizePublicMarket({ markets: [{ id: 'road-1' }], competitorPlans: [] }), { code: 'PT20_PRIVATE_INPUT_FIELD' });
});

test('own history sanitizer accepts only the invoking team and only required fields', () => {
  const row = { id: 2, year: 1, profit: 100, cash: 200, rev: 300, routeDetails: [{ name: '省际干线', load: 80, contribution: 20, hiddenOpponent: 'x' }], competitorData: 'not allowed' };
  const safe = sanitizeOwnHistoryRow(row, 2);
  assert.equal(safe.profit, 100);
  assert.equal(safe.competitorData, undefined);
  assert.equal(safe.routeDetails[0].hiddenOpponent, undefined);
  assert.throws(() => sanitizeOwnHistoryRow(row, 1), { code: 'PT20_OWN_HISTORY_MISMATCH' });
});

test('AI proposal uses a one-team state and returns proposal-only output without committing', () => {
  const state = stateFixture();
  const team = state.teams[0];
  const beforeDecision = structuredClone(team.d);
  const market = E.marketIntelligence(state);
  const proposal = buildDecisionProposal({ team, year: 1, event: 0, periodId: 'Y1Q1', sourceRevision: 7, strategyId: 'adaptive-ai', publicMarketSnapshot: market });
  assert.equal(proposal.status, 'proposal-only');
  assert.equal(proposal.teamId, team.id);
  assert.equal(proposal.sourceRevision, 7);
  assert.equal(proposal.requiresTradeServiceExecution, true);
  assert.equal(proposal.trace.readBoundary.includes('不读取其他小组'), true);
  assert.ok(proposal.decision && Array.isArray(proposal.decision.routes));
  assert.deepEqual(team.d, beforeDecision);
});

test('AI proposal uses only the supplied own previous-year row', () => {
  const state = stateFixture();
  const team = state.teams[0];
  const market = E.marketIntelligence(state);
  const ownRow = { id: team.id, year: 1, profit: 100, rev: 1000, cash: 2500, equity: 4000, debt: 1000, asset: 2500, opex: 600, routeDetails: [{ name: '省际干线', load: 82, contribution: 20, revenue: 100, capacity: 100, pass: 82 }], fastBus: { load: 70, contribution: 10, revenue: 40, capacity: 50, pass: 35 }, businessDetails: [{ name: '企业通勤服务', revenue: 50, netContribution: 10 }] };
  const proposal = buildDecisionProposal({ team, year: 2, event: 3, periodId: 'Y2Q1', sourceRevision: 8, strategyId: 'adaptive-ai', ownPreviousRow: ownRow, publicMarketSnapshot: market });
  assert.equal(proposal.status, 'proposal-only');
  assert.equal(proposal.trace.ownSignals.priorYear, 1);
  assert.equal(proposal.trace.ownSignals.profit, 100);
});

test('AI proposal rejects a previous-year row belonging to another team', () => {
  const state = stateFixture();
  assert.throws(() => buildDecisionProposal({ team: state.teams[0], year: 2, event: 0, periodId: 'Y2Q1', sourceRevision: 1, strategyId: 'adaptive-ai', ownPreviousRow: { id: 1 }, publicMarketSnapshot: E.marketIntelligence(state) }), { code: 'PT20_OWN_HISTORY_MISMATCH' });
});

test('proposal preflight requires matching team, period, fresh revision and trade permission', () => {
  const state = stateFixture(); const team = state.teams[0];
  const proposal = buildDecisionProposal({ team, year: 1, event: 0, periodId: 'Y1Q1', sourceRevision: 7, strategyId: 'service-differentiation', publicMarketSnapshot: E.marketIntelligence(state) });
  assert.equal(assertProposalFresh(proposal, { teamId: team.id, periodId: 'Y1Q1', currentRevision: 7, canTrade: true }).eligible, true);
  assert.throws(() => assertProposalFresh(proposal, { teamId: team.id, periodId: 'Y1Q1', currentRevision: 8, canTrade: true }), { code: 'PT20_STALE_REVISION' });
  assert.throws(() => assertProposalFresh(proposal, { teamId: team.id + 1, periodId: 'Y1Q1', currentRevision: 7, canTrade: true }), { code: 'PT20_PROPOSAL_SCOPE_MISMATCH' });
  assert.throws(() => assertProposalFresh(proposal, { teamId: team.id, periodId: 'Y1Q1', currentRevision: 7, canTrade: false }), { code: 'PT20_TRADE_FORBIDDEN' });
});

test('proposal cannot be treated as a completed transaction', () => {
  const state = stateFixture(); const team = state.teams[0];
  const proposal = buildDecisionProposal({ team, year: 1, event: 0, periodId: 'Y1Q1', sourceRevision: 1, strategyId: 'adaptive-ai', publicMarketSnapshot: E.marketIntelligence(state) });
  assert.equal(proposal.status, 'proposal-only');
  assert.equal(proposal.requiresTradeServiceExecution, true);
  assert.equal(proposal.committed, undefined);
});
