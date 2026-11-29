'use strict';
const Crisis = require('./crisis-engine');
const Assets = require('./assets');
function fail(code, message, details = {}) { throw Object.assign(new Error(message), { code, details }); }
function assertNewBusinessAllowed(teamState, action = 'contract') {
  const p = Crisis.permissions(teamState);
  const allowed = action === 'buy' ? p.buy : action === 'leaseIn' ? p.leaseIn : action === 'jointOperate' ? p.jointOperate : p.operate;
  if (!allowed) fail('CRISIS_NEW_BUSINESS_BLOCKED', '企业处于危机保护/复核/退出状态，禁止新增经营交易', { teamId: teamState.id, phase: teamState.phase, action });
  return true;
}
function assertVehicleScheduleAllowed(teamState) { return assertNewBusinessAllowed(teamState, 'operate'); }
function assertExistingObligationAllowed(teamState) {
  if (!Crisis.permissions(teamState).existingObligations) fail('CRISIS_EXISTING_OBLIGATION_CLOSED', '企业已退出，不能继续执行普通合同履约结算', { teamId: teamState.id, phase: teamState.phase });
  return true;
}
function allocateVehicleForTeam(assetState, teamState, input) { assertVehicleScheduleAllowed(teamState); return Assets.allocateVehicle(assetState, { ...input, teamId: teamState.id }); }
function bookChargeSessionForTeam(assetState, teamState, input) { assertVehicleScheduleAllowed(teamState); return Assets.bookChargeSession(assetState, { ...input, teamId: teamState.id }); }
function assertAssetDisposalAllowed(teamState) {
  if (!Crisis.permissions(teamState).sell) fail('CRISIS_ASSET_DISPOSAL_NOT_ALLOWED', '只有进入危机状态且尚未退出的企业可通过重整流程处置资产', { teamId: teamState.id, phase: teamState.phase });
  return true;
}
function contractInvolves(contract, teamId) {
  if (contract.proposerId === teamId || contract.counterpartyId === teamId) return true;
  const t = contract.terms || {};
  return [t.providerTeamId, t.lessorTeamId, t.lesseeTeamId, t.sellerTeamId, t.buyerTeamId, ...(t.partners || []).map(p => p.teamId)].includes(teamId);
}
function buildExitContractReview({ contracts, teamId, reviewedContractIds = [], confirmedClaims = [] }) {
  if (!Array.isArray(contracts)) fail('EXIT_CONTRACTS_REQUIRED', '必须提供合同清单');
  const relevant = contracts.filter(c => contractInvolves(c, teamId) && ['active', 'defaulted'].includes(c.status));
  const reviewed = new Set(reviewedContractIds);
  const unreviewed = relevant.filter(c => !reviewed.has(c.id)).map(c => c.id);
  let total = 0; const claimIds = new Set(), claimSources = new Set();
  for (const claim of confirmedClaims) {
    if (!claim || !claim.claimId || !claim.contractId || !claim.creditorTeamId || claim.debtorTeamId !== teamId || claim.confirmed !== true || !Number.isFinite(claim.amount) || claim.amount < 0 || !claim.source) fail('EXIT_CLAIM_INVALID', '合同索赔必须包含唯一编号、债权人、债务人、金额、来源和人工确认标记');
    if (claimIds.has(claim.claimId) || claimSources.has(claim.source)) fail('EXIT_CLAIM_DUPLICATE', '同一索赔编号或账务来源不能重复计入');
    claimIds.add(claim.claimId); claimSources.add(claim.source);
    if (!relevant.some(c => c.id === claim.contractId)) fail('EXIT_CLAIM_CONTRACT_UNKNOWN', '索赔引用的合同不属于该企业有效合同');
    total = Math.round((total + claim.amount + Number.EPSILON) * 100) / 100;
  }
  return { teamId, activeContractIds: relevant.map(c => c.id), reviewedContractIds: [...reviewed], unreviewedContractIds: unreviewed, confirmedClaims: structuredClone(confirmedClaims), totalConfirmedContractClaims: total, contractClaimsConfirmed: unreviewed.length === 0, requiresManualReview: unreviewed.length > 0, note: '未来合同承诺不自动视为已发生负债；未付款、违约赔偿和押金余额必须从合同/总账来源人工确认后录入。' };
}
function buildCrisisExitAction({ teamState, review, year, id, proceeds, fee = 0, approved }) {
  if (!teamState || !['protection', 'review'].includes(teamState.phase) || !Crisis.permissions(teamState).sell) fail('EXIT_TEAM_INVALID', '只有处于危机保护或复核状态的企业可以申请退出');
  if (!review || review.teamId !== teamState.id || review.contractClaimsConfirmed !== true) fail('EXIT_CONTRACT_REVIEW_INCOMPLETE', '所有存续合同必须先完成核查');
  return { year, id, type: 'exit', proceeds, fee, contractClaims: review.totalConfirmedContractClaims, contractClaimsConfirmed: true, approved: approved === true, voluntary: true };
}
module.exports = { assertNewBusinessAllowed, assertVehicleScheduleAllowed, assertExistingObligationAllowed, assertAssetDisposalAllowed, allocateVehicleForTeam, bookChargeSessionForTeam, buildExitContractReview, buildCrisisExitAction };
