'use strict';

const AI = require('../vendor/pt19/src/ai-decision-engine');
const crypto = require('node:crypto');
const MARKET_FIELDS = ['id','name','kind','baseDemand','eventPotential','growth','referencePrice','priceRange','competition','risk'];
const FORBIDDEN_KEYS = /competitor|opponent|rival|otherTeam|hidden|privatePlan|privateCash|privateBid|strategySecret/i;
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');

function scanForbiddenKeys(value, path = 'root') {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.test(key)) throw Object.assign(new Error(`输入含有禁止字段：${path}.${key}`), { code: 'PT20_PRIVATE_INPUT_FIELD' });
    scanForbiddenKeys(child, `${path}.${key}`);
  }
}

function sanitizeOwnHistoryRow(row, teamId) {
  if (!row) return null;
  if (row.id !== teamId) throw Object.assign(new Error('历史经营行不属于当前企业'), { code: 'PT20_OWN_HISTORY_MISMATCH' });
  const pick = (obj, keys) => Object.fromEntries(keys.filter(k => obj[k] !== undefined).map(k => [k, structuredClone(obj[k])]));
  const safe = pick(row, ['id','year','profit','rev','cash','equity','debt','asset','opex','digital','innovation','brand','org','capabilities','scoreParts','rescueCount']);
  safe.routeDetails = (row.routeDetails || []).map(x => pick(x, ['name','load','contribution','revenue','capacity','pass']));
  if (row.fastBus) safe.fastBus = pick(row.fastBus, ['load','contribution','revenue','allocatedBuses','capacity','pass']);
  safe.businessDetails = (row.businessDetails || []).map(x => pick(x, ['name','netContribution','contribution','revenue','investment']));
  scanForbiddenKeys(safe, 'ownHistory');
  return safe;
}

function sanitizePublicMarket(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.markets)) throw new TypeError('必须提供公开市场目录');
  scanForbiddenKeys(snapshot, 'publicMarket');
  const markets = snapshot.markets.map((m, index) => {
    if (!m || typeof m !== 'object') throw new TypeError(`markets[${index}]结构无效`);
    const clean = {};
    for (const key of MARKET_FIELDS) if (m[key] !== undefined) clean[key] = structuredClone(m[key]);
    if (typeof clean.id !== 'string' || !clean.id) throw new TypeError(`markets[${index}].id缺失`);
    for (const [key, value] of Object.entries(m)) {
      if (FORBIDDEN_KEYS.test(key)) throw Object.assign(new Error(`公开市场快照含有禁止字段：${key}`), { code: 'PT20_PRIVATE_MARKET_FIELD' });
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        for (const nested of Object.keys(value)) if (FORBIDDEN_KEYS.test(nested)) throw Object.assign(new Error(`公开市场嵌套字段含有私有信息：${key}.${nested}`), { code: 'PT20_PRIVATE_MARKET_FIELD' });
      }
    }
    return clean;
  });
  return { version: String(snapshot.version || 'public-market-v1'), year: Number(snapshot.year), seasonal: Boolean(snapshot.seasonal), regional: Boolean(snapshot.regional), markets };
}

function buildDecisionProposal({ team, year, event, periodId, sourceRevision, strategyId, ownPreviousRow = null, publicMarketSnapshot, modelVersion = 'PT19-candidate' }) {
  if (!team || !Number.isSafeInteger(team.id)) throw new TypeError('必须提供单个企业的有效team对象');
  if (!Number.isSafeInteger(year) || year < 1) throw new TypeError('year必须为正整数');
  if (!Number.isSafeInteger(event) || event < 0 || event > 7) throw new TypeError('event必须在0—7之间');
  if (!periodId || !Number.isSafeInteger(sourceRevision) || sourceRevision < 0) throw new TypeError('periodId/sourceRevision缺失');
  scanForbiddenKeys(team, 'ownTeam');
  const safePreviousRow = sanitizeOwnHistoryRow(ownPreviousRow, team.id);
  const market = sanitizePublicMarket(publicMarketSnapshot);
  const ownTeam = structuredClone(team);
  const safeState = {
    year, years: Math.max(year, Number(team.years || 8)), event,
    growth: true, regional: Boolean(market.regional), routeEconomics: true,
    seasonal: market.seasonal, teams: [ownTeam],
    history: safePreviousRow ? [{ year: year - 1, rows: [safePreviousRow] }] : []
  };
  const built = AI.buildAIDecision(ownTeam, safeState, strategyId, { marketIntelligence: market });
  return {
    schemaVersion: 'pt20-ai-decision-proposal-v1', status: 'proposal-only',
    teamId: team.id, periodId, sourceRevision, modelVersion,
    strategyId, decision: structuredClone(built.decision), trace: structuredClone(built.trace),
    marketDigest: digest(market), ownHistoryDigest: digest(safePreviousRow || null),
    requiresTradeServiceExecution: true,
    boundary: 'AI只生成待执行方案；不直接修改资产、合同、总账、现金或赛季状态。'
  };
}

function assertProposalFresh(proposal, { teamId, periodId, currentRevision, canTrade }) {
  if (!proposal || proposal.schemaVersion !== 'pt20-ai-decision-proposal-v1' || proposal.status !== 'proposal-only') throw Object.assign(new Error('AI方案状态无效或已被消费'), { code: 'PT20_PROPOSAL_INVALID' });
  if (proposal.teamId !== teamId || proposal.periodId !== periodId) throw Object.assign(new Error('AI方案企业或经营期间不匹配'), { code: 'PT20_PROPOSAL_SCOPE_MISMATCH' });
  if (proposal.sourceRevision !== currentRevision) throw Object.assign(new Error('经营数据已变化，请重新生成AI方案'), { code: 'PT20_STALE_REVISION' });
  if (canTrade !== true) throw Object.assign(new Error('当前用户没有交易执行权限'), { code: 'PT20_TRADE_FORBIDDEN' });
  return { eligible: true, status: 'ready-for-trade-service', note: '仅通过预检；仍须由主工程交易服务执行并完成账务原子结算' };
}

module.exports = { sanitizePublicMarket, sanitizeOwnHistoryRow, buildDecisionProposal, assertProposalFresh };
