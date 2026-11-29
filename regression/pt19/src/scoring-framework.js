'use strict';

const CORE_BUSINESSES = Object.freeze([
  '定制出行撮合', '企业通勤服务', '旅游包车撮合', '研学文旅服务', '机场接驳', '便民快巴'
]);
const DEFAULT_WEIGHTS = Object.freeze({
  financial: 25,
  cashSafety: 15,
  capitalEfficiency: 10,
  businessPortfolio: 20,
  serviceCapability: 10,
  teamwork: 10,
  reflection: 10
});
const MODEL_DIMENSIONS = Object.freeze(['financial', 'cashSafety', 'capitalEfficiency', 'businessPortfolio', 'serviceCapability']);
const MANUAL_DIMENSIONS = Object.freeze(['teamwork', 'reflection']);
const WEIGHT_PROFILES = Object.freeze({
  balanced: { label: '均衡发展', weights: DEFAULT_WEIGHTS },
  growth: { label: '业务发展导向', weights: { financial: 22, cashSafety: 12, capitalEfficiency: 8, businessPortfolio: 28, serviceCapability: 10, teamwork: 10, reflection: 10 } },
  service: { label: '服务质量导向', weights: { financial: 22, cashSafety: 12, capitalEfficiency: 8, businessPortfolio: 20, serviceCapability: 18, teamwork: 10, reflection: 10 } },
  stability: { label: '稳健经营导向', weights: { financial: 30, cashSafety: 20, capitalEfficiency: 15, businessPortfolio: 12, serviceCapability: 8, teamwork: 8, reflection: 7 } }
});
const EPS = 1e-8;

function clamp(x, min = 0, max = 100) { return Math.min(max, Math.max(min, x)); }
function mean(xs) { return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0; }
function softScore(value, scale, span) {
  if (!Number.isFinite(value)) return 0;
  return clamp(50 + span * Math.tanh(value / scale));
}
function validateWeights(weights) {
  if (!weights || typeof weights !== 'object' || Array.isArray(weights)) throw new TypeError('评分权重必须为对象');
  const keys = Object.keys(DEFAULT_WEIGHTS);
  if (keys.some(k => !Number.isFinite(weights[k]) || weights[k] < 0)) throw new TypeError('评分权重必须为非负有限数');
  const total = keys.reduce((n, k) => n + weights[k], 0);
  if (Math.abs(total - 100) > EPS) throw new RangeError(`评分权重合计必须为100，当前为${total}`);
  return Object.fromEntries(keys.map(k => [k, weights[k]]));
}
function validateEvidence(item, dimension) {
  if (!item || typeof item !== 'object') return { valid: false, reason: `${dimension}缺少评分证据` };
  if (!Number.isFinite(item.score) || item.score < 0 || item.score > 100) return { valid: false, reason: `${dimension}分数必须在0—100` };
  if (!Array.isArray(item.evidenceIds) || item.evidenceIds.length < 1 || item.evidenceIds.some(x => typeof x !== 'string' || !x.trim()) || new Set(item.evidenceIds).size !== item.evidenceIds.length) return { valid: false, reason: `${dimension}至少需要一条不重复的可追溯证据` };
  if (typeof item.rubricVersion !== 'string' || !item.rubricVersion.trim()) return { valid: false, reason: `${dimension}缺少评分量表版本` };
  if (typeof item.assessedAt !== 'string' || !Number.isFinite(Date.parse(item.assessedAt))) return { valid: false, reason: `${dimension}缺少有效评分时间` };
  if (dimension === 'teamwork' && (!Array.isArray(item.reviewerIds) || item.reviewerIds.length < 2 || new Set(item.reviewerIds).size !== item.reviewerIds.length)) return { valid: false, reason: '团队协作评分至少需要两名不同评价人' };
  if (dimension === 'teamwork' && Array.isArray(item.teamMemberIds) && item.reviewerIds.some(id => item.teamMemberIds.includes(id))) return { valid: false, reason: '团队成员不得作为本组团队协作评分的独立评价人' };
  if (dimension === 'reflection' && (typeof item.reviewerId !== 'string' || !item.reviewerId.trim())) return { valid: false, reason: '复盘评分缺少评价人' };
  return { valid: true };
}
function deriveModelDimensions(row) {
  if (!row || typeof row !== 'object') throw new TypeError('经营结果行缺失');
  const parts = row.scoreParts || {};
  const financial = Number.isFinite(parts.profit) ? clamp(parts.profit) : softScore(Number(row.cumulativeProfit ?? row.profit), 2000, 35);
  const opex = Math.max(1, Number(row.opex || 0));
  const liquidity = (Number(row.cash || 0) - Number(row.debt || 0)) / opex;
  let cashSafety = Number.isFinite(parts.cash) ? clamp(parts.cash) : softScore(liquidity, 1, 40);
  if (Number(row.cash) < 0) cashSafety = Math.min(cashSafety, 15);
  if (Number(row.equity) <= 0) cashSafety = Math.min(cashSafety, 20);

  const capitalEfficiency = Number.isFinite(parts.efficiency)
    ? clamp(parts.efficiency)
    : softScore(Number(row.economicROIC ?? row.roic ?? 0), 25, 40);

  const lineMap = row.businessLineContributions || {};
  const businessDataComplete = CORE_BUSINESSES.every(name => Object.prototype.hasOwnProperty.call(lineMap, name) && Number.isFinite(lineMap[name]));
  const core = CORE_BUSINESSES.map(name => ({ name, contribution: Number(lineMap[name] || 0) }));
  const positive = core.filter(x => x.contribution > 0.01);
  const totalContribution = core.reduce((n, x) => n + x.contribution, 0);
  const capital = Math.max(1, Number(row.economicCapital || row.asset || 1));
  const contributionRate = totalContribution / capital;
  const contributionScore = softScore(contributionRate, 0.06, 45);
  const breadthScore = positive.length / CORE_BUSINESSES.length * 100;
  // Reward profitable business contribution first; breadth is a modest, capped incentive, not a mandate to operate all six at a loss.
  const businessPortfolio = businessDataComplete ? clamp(contributionScore * 0.82 + breadthScore * 0.18) : null;

  const capabilityValues = [row.digital, row.innovation, ...(Array.isArray(row.capabilities) ? row.capabilities : [])]
    .filter(Number.isFinite);
  const serviceDataComplete = Number.isFinite(row.org) && Number.isFinite(row.brand) && capabilityValues.length >= 2;
  const capabilityScore = capabilityValues.length ? mean(capabilityValues) : 0;
  // Proxy only: current engine snapshot does not expose measured punctuality, complaints or NPS.
  const serviceCapability = serviceDataComplete ? clamp(0.40 * Number(row.org) + 0.35 * Number(row.brand) + 0.25 * capabilityScore) : null;

  return {
    financial: clamp(financial), cashSafety: clamp(cashSafety), capitalEfficiency: clamp(capitalEfficiency),
    businessPortfolio, serviceCapability, modelDataComplete: businessDataComplete && serviceDataComplete,
    diagnostics: {
      totalCoreBusinessContribution: totalContribution,
      positiveCoreBusinessCount: positive.length,
      coreBusinessCount: CORE_BUSINESSES.length,
      businessDataComplete, serviceDataComplete,
      contributionRate,
      liquidity,
      serviceMetricBoundary: '组织、品牌、能力存量代理；不是准点率、投诉率或客户满意度实测值'
    }
  };
}
function scoreTeam(row, { weights = DEFAULT_WEIGHTS, evidence = {} } = {}) {
  const W = validateWeights(weights);
  const model = deriveModelDimensions(row);
  const dimensions = { ...model };
  const evidenceStatus = {};
  for (const key of MANUAL_DIMENSIONS) {
    const check = validateEvidence(evidence[key], key);
    evidenceStatus[key] = check;
    if (check.valid) dimensions[key] = clamp(evidence[key].score);
  }
  const modelDataComplete = MODEL_DIMENSIONS.every(k => Number.isFinite(model[k]));
  const availableWeight = modelDataComplete ? MODEL_DIMENSIONS.reduce((n, k) => n + W[k], 0) : 0;
  const modelWeightedPoints = modelDataComplete ? MODEL_DIMENSIONS.reduce((n, k) => n + model[k] * W[k] / 100, 0) : null;
  const provisionalModelScore = availableWeight > 0 ? modelWeightedPoints / availableWeight * 100 : null;
  const allEvidenceValid = MANUAL_DIMENSIONS.every(k => evidenceStatus[k].valid);
  const rawWeightedScore = modelDataComplete ? MODEL_DIMENSIONS.reduce((n, k) => n + model[k] * W[k] / 100, 0)
    + (allEvidenceValid ? MANUAL_DIMENSIONS.reduce((n, k) => n + dimensions[k] * W[k] / 100, 0) : 0) : null;
  const distressPenalty = Math.min(20,
    (Number(row.cash) < 0 ? 8 : 0) + (Number(row.equity) <= 0 ? 8 : 0) + Math.min(4, Math.max(0, Number(row.rescueCount || 0)) * 2)
  );
  return {
    status: !modelDataComplete ? 'insufficient-model-data' : allEvidenceValid ? 'final-ready' : 'provisional-model-only',
    finalScore: modelDataComplete && allEvidenceValid ? clamp(rawWeightedScore - distressPenalty) : null,
    provisionalModelScore: modelDataComplete ? clamp(provisionalModelScore - distressPenalty) : null,
    rawModelPoints: modelWeightedPoints,
    modelWeightAvailable: availableWeight,
    dimensions: Object.fromEntries([...MODEL_DIMENSIONS, ...MANUAL_DIMENSIONS].map(k => [k, {
      score: Number.isFinite(dimensions[k]) ? round(dimensions[k]) : null,
      weight: W[k],
      points: Number.isFinite(dimensions[k]) ? round(dimensions[k] * W[k] / 100) : null,
      source: MODEL_DIMENSIONS.includes(k) ? 'engine-measured-or-derived' : 'human-evidence-required'
    }])),
    distressPenalty: round(distressPenalty), evidenceStatus,
    diagnostics: model.diagnostics
  };
}
function round(n) { return Math.round((n + Number.EPSILON) * 10000) / 10000; }
function evaluateWeightProfiles(runs) {
  if (!Array.isArray(runs) || runs.length < 1) throw new TypeError('需要至少一轮完整比赛数据');
  const results = {};
  for (const [profileId, profile] of Object.entries(WEIGHT_PROFILES)) {
    const byStrategy = new Map();
    const bySeat = Array.from({ length: 8 }, () => []);
    const championCounts = new Map();
    const allScores = [];
    for (const run of runs) {
      const rows = run.finalRows.map(row => ({ row, scorecard: scoreTeam(row, { weights: profile.weights }) }));
      rows.forEach(({ row, scorecard }) => {
        const item = { strategyId: row.strategyId, teamId: row.teamId, score: scorecard.provisionalModelScore, row };
        if (!byStrategy.has(row.strategyId)) byStrategy.set(row.strategyId, []);
        byStrategy.get(row.strategyId).push(item);
        bySeat[row.teamId].push(item);
        allScores.push(item);
      });
      const winner = [...rows].sort((a, b) => b.scorecard.provisionalModelScore - a.scorecard.provisionalModelScore || b.row.profit - a.row.profit || a.row.teamId - b.row.teamId)[0];
      championCounts.set(winner.row.strategyId, (championCounts.get(winner.row.strategyId) || 0) + 1);
    }
    const strategyRanking = [...byStrategy.entries()].map(([id, items]) => ({
      id, samples: items.length,
      averageScore: round(mean(items.map(x => x.score))),
      averageProfit: round(mean(items.map(x => x.row.profit))),
      averageCash: round(mean(items.map(x => x.row.cash))),
      averageBusinessContribution: round(mean(items.map(x => x.row.businessContributionTotal || 0))),
      averageFastBusContribution: round(mean(items.map(x => x.row.fastBusContribution || 0))),
      championCount: championCounts.get(id) || 0
    })).sort((a, b) => b.averageScore - a.averageScore);
    const seatMeans = bySeat.map((items, i) => ({ seat: i + 1, samples: items.length, averageScore: round(mean(items.map(x => x.score))) }));
    const seatRange = Math.max(...seatMeans.map(x => x.averageScore)) - Math.min(...seatMeans.map(x => x.averageScore));
    const scoreSpread = strategyRanking.length ? strategyRanking[0].averageScore - strategyRanking.at(-1).averageScore : 0;
    results[profileId] = {
      label: profile.label, weights: profile.weights, strategyRanking, seatMeans,
      fairness: { seatScoreRange: round(seatRange), scoreSpread: round(scoreSpread), championCounts: Object.fromEntries(championCounts) },
      interpretation: '本轮为模型可量化维度的暂定评分；团队协作和复盘未提供人工证据，不计入临时得分。正式比赛必须补齐人工证据后才生成最终分数。'
    };
  }
  return results;
}
function validateAssessmentSubmission(evidence) {
  const teamwork = validateEvidence(evidence?.teamwork, 'teamwork');
  const reflection = validateEvidence(evidence?.reflection, 'reflection');
  return { valid: teamwork.valid && reflection.valid, teamwork, reflection };
}
module.exports = {
  CORE_BUSINESSES, DEFAULT_WEIGHTS, WEIGHT_PROFILES, MODEL_DIMENSIONS, MANUAL_DIMENSIONS,
  validateWeights, validateEvidence, validateAssessmentSubmission, deriveModelDimensions,
  scoreTeam, evaluateWeightProfiles
};
