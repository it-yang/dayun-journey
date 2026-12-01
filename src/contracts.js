'use strict';
const { money } = require('./ledger');
const clone = (x) => structuredClone(x);
const STATES = Object.freeze({
  draft: ['offered', 'withdrawn'],
  offered: ['countered', 'accepted', 'withdrawn'],
  countered: ['countered', 'accepted', 'withdrawn'],
  accepted: ['approved', 'rejected'],
  approved: ['active'],
  active: ['fulfilled', 'defaulted', 'terminated'],
  defaulted: ['terminated'],
  rejected: [], withdrawn: [], fulfilled: [], terminated: []
});
const TYPES = Object.freeze(['customer_service', 'vehicle_lease', 'vehicle_sale', 'route_right_transfer', 'joint_operation', 'equity_transfer']);
const periodNumber = (id) => {
  const m = /^Y([1-9]\d*)Q([1-4])$/.exec(String(id));
  if (!m) throw Object.assign(new Error(`期间格式必须为Y年Q季度: ${id}`), { code: 'PERIOD_ID_INVALID' });
  return Number(m[1]) * 4 + Number(m[2]);
};
const positive = (v, name) => { const n = money(v, name); if (n <= 0) throw Object.assign(new Error(`${name}必须大于0`), { code: 'TERM_VALUE_INVALID' }); return n; };
const nonnegative = (v, name) => money(v ?? 0, name);
function assertParty(contract, actorId) {
  if (![contract.proposerId, contract.counterpartyId].includes(actorId)) throw Object.assign(new Error('操作人不是合同当事方'), { code: 'CONTRACT_PARTY_FORBIDDEN' });
}
function validateTerms(type, terms) {
  if (!terms || typeof terms !== 'object') throw Object.assign(new Error('合同条款缺失'), { code: 'CONTRACT_TERMS_REQUIRED' });
  const t = clone(terms);
  if (type === 'customer_service') {
    if (!t.providerTeamId || !t.customerId || !t.customerName || !t.businessId || !t.marketPoolId) throw Object.assign(new Error('客户服务合同缺少客户、承运企业或业务信息'), { code: 'CUSTOMER_CONTRACT_FIELDS_REQUIRED' });
    if (!Number.isSafeInteger(t.committedUnits) || t.committedUnits < 0) throw Object.assign(new Error('承诺服务量必须为非负整数'), { code: 'CONTRACT_UNITS_INVALID' });
    t.unitPrice = positive(t.unitPrice, 'unitPrice'); t.penaltyRate = nonnegative(t.penaltyRate, 'penaltyRate');
    if (t.penaltyRate > 2) throw Object.assign(new Error('违约赔付比例不得超过200%'), { code: 'PENALTY_RATE_INVALID' });
    t.defaultThreshold = t.defaultThreshold ?? 0.5;
    if (!Number.isFinite(t.defaultThreshold) || t.defaultThreshold < 0 || t.defaultThreshold > 1) throw Object.assign(new Error('违约触发阈值非法'), { code: 'DEFAULT_THRESHOLD_INVALID' });
  } else if (type === 'vehicle_lease') {
    if (!t.lessorTeamId || !t.lesseeTeamId || t.lessorTeamId === t.lesseeTeamId || !t.vehicleId) throw Object.assign(new Error('车辆租赁双方及车辆编号缺失'), { code: 'LEASE_PARTIES_REQUIRED' });
    t.rentPerPeriod = positive(t.rentPerPeriod, 'rentPerPeriod'); t.deposit = nonnegative(t.deposit, 'deposit');
    t.maintenanceResponsibility = t.maintenanceResponsibility || 'lessee';
    if (!['lessor', 'lessee', 'shared'].includes(t.maintenanceResponsibility)) throw Object.assign(new Error('维修责任约定非法'), { code: 'LEASE_MAINTENANCE_INVALID' });
  } else if (type === 'vehicle_sale') {
    if (!t.sellerTeamId || !t.buyerTeamId || t.sellerTeamId === t.buyerTeamId || !t.vehicleId) throw Object.assign(new Error('车辆买卖双方及车辆编号缺失'), { code: 'SALE_PARTIES_REQUIRED' });
    t.price = positive(t.price, 'price'); t.bookValue = nonnegative(t.bookValue, 'bookValue');
  } else if (type === 'route_right_transfer') {
    if (!t.sellerTeamId || !t.buyerTeamId || t.sellerTeamId === t.buyerTeamId || !t.routeId) throw Object.assign(new Error('线路经营权交易信息缺失'), { code: 'ROUTE_TRANSFER_FIELDS_REQUIRED' });
    t.price = positive(t.price, 'price'); t.bookValue = nonnegative(t.bookValue, 'bookValue');
    t.exclusive = Boolean(t.exclusive);
  } else if (type === 'joint_operation') {
    if (!t.businessId || !t.marketPoolId || !Array.isArray(t.partners) || t.partners.length < 2) throw Object.assign(new Error('联营合同至少需要两家企业及业务、市场信息'), { code: 'JOINT_PARTNERS_REQUIRED' });
    const ids = new Set();
    for (const p of t.partners) {
      if (!p.teamId || ids.has(p.teamId)) throw Object.assign(new Error('联营企业编号缺失或重复'), { code: 'JOINT_PARTNER_DUPLICATE' });
      ids.add(p.teamId);
      if (!Number.isFinite(p.revenueShare) || p.revenueShare < 0 || p.revenueShare > 1 || !Number.isFinite(p.costShare) || p.costShare < 0 || p.costShare > 1) throw Object.assign(new Error('联营分摊比例必须在0至1之间'), { code: 'JOINT_SHARE_INVALID' });
    }
    const rs = pSum(t.partners, 'revenueShare'), cs = pSum(t.partners, 'costShare');
    if (Math.abs(rs - 1) > 1e-8 || Math.abs(cs - 1) > 1e-8) throw Object.assign(new Error('联营收入分成和成本分摊比例必须分别合计100%'), { code: 'JOINT_SHARE_NOT_100', details: { revenueShare: rs, costShare: cs } });
  } else if (type === 'equity_transfer') {
    if (!t.targetCompanyId || !t.sellerTeamId || !t.buyerTeamId || t.sellerTeamId === t.buyerTeamId) throw Object.assign(new Error('股权交易主体缺失'), { code: 'EQUITY_PARTIES_REQUIRED' });
    if (!Number.isFinite(t.sharesPct) || t.sharesPct <= 0 || t.sharesPct > 100) throw Object.assign(new Error('股权比例必须大于0且不超过100%'), { code: 'EQUITY_PCT_INVALID' });
    t.price = positive(t.price, 'price'); t.carryingValue = nonnegative(t.carryingValue, 'carryingValue');
  }
  return t;
}
function pSum(rows, key) { return rows.reduce((s, x) => s + x[key], 0); }
function assertContractParties(input, terms) {
  const parties = new Set([input.proposerId, input.counterpartyId]);
  const requiredTeamIds = input.type === 'customer_service' ? [terms.providerTeamId]
    : input.type === 'joint_operation' ? terms.partners.map(p => p.teamId)
    : [terms.lessorTeamId, terms.lesseeTeamId, terms.sellerTeamId, terms.buyerTeamId].filter(Boolean);
  const outside = requiredTeamIds.filter(id => !parties.has(id));
  if (outside.length) throw Object.assign(new Error('合同经营主体必须是已签约当事方'), { code: 'CONTRACT_TEAM_NOT_PARTY', details: { outside } });
  if (input.type === 'joint_operation' && (requiredTeamIds.length !== 2 || !parties.has(requiredTeamIds[0]) || !parties.has(requiredTeamIds[1]))) throw Object.assign(new Error('本版本联营合同仅支持签约双方共同经营'), { code: 'JOINT_PARTIES_MISMATCH' });
}
function createContract(input) {
  if (!input || typeof input.id !== 'string' || !input.id.trim() || !TYPES.includes(input.type)) throw Object.assign(new Error('合同编号或类型非法'), { code: 'CONTRACT_HEADER_INVALID' });
  if (!input.proposerId || !input.counterpartyId || input.proposerId === input.counterpartyId) throw Object.assign(new Error('合同双方必须不同且均有编号'), { code: 'CONTRACT_PARTIES_INVALID' });
  const start = periodNumber(input.startPeriod), end = periodNumber(input.endPeriod);
  if (end < start) throw Object.assign(new Error('合同结束期间早于开始期间'), { code: 'CONTRACT_TERM_INVALID' });
  const terms = validateTerms(input.type, input.terms);
  assertContractParties(input, terms);
  return { id: input.id, type: input.type, proposerId: input.proposerId, counterpartyId: input.counterpartyId, createdBy: input.createdBy || input.proposerId, startPeriod: input.startPeriod, endPeriod: input.endPeriod, terms, status: 'draft', revision: 1, history: [{ from: null, to: 'draft', actor: input.createdBy || input.proposerId }], settledPeriods: [], settlementHistory: [], createdAt: input.createdAt || null };
}
function move(c, next, actor, patch = {}) {
  if (!STATES[c.status]?.includes(next)) throw Object.assign(new Error(`不允许合同状态从${c.status}转为${next}`), { code: 'CONTRACT_TRANSITION_INVALID' });
  const n = clone(c); n.status = next; n.revision += 1; n.history.push({ from: c.status, to: next, actor });
  return n;
}
function offerContract(c, actorId) { assertParty(c, actorId); if (actorId !== c.proposerId) throw Object.assign(new Error('仅提案方可首次发出合同'), { code: 'CONTRACT_OFFER_FORBIDDEN' }); return move(c, 'offered', actorId); }
function counterContract(c, actorId, termsPatch) {
  assertParty(c, actorId); if (!['offered', 'countered'].includes(c.status) || (c.lastOfferBy && c.lastOfferBy === actorId) || (c.status === 'offered' && actorId !== c.counterpartyId)) throw Object.assign(new Error('当前状态不允许该方还价'), { code: 'CONTRACT_COUNTER_FORBIDDEN' });
  const n = move(c, 'countered', actorId); n.terms = validateTerms(n.type, { ...n.terms, ...clone(termsPatch) }); assertContractParties(n, n.terms); n.lastOfferBy = actorId; return n;
}
function acceptContract(c, actorId) {
  assertParty(c, actorId);
  const expected = c.status === 'offered' ? c.counterpartyId : c.status === 'countered' ? (c.lastOfferBy === c.counterpartyId ? c.proposerId : c.counterpartyId) : null;
  if (actorId !== expected) throw Object.assign(new Error('只有接收当前报价的一方可以接受'), { code: 'CONTRACT_ACCEPT_FORBIDDEN' });
  assertContractParties(c, c.terms);
  return move(c, 'accepted', actorId);
}
function approveContract(c, actorId) { if (actorId !== 'host') throw Object.assign(new Error('仅主持人可以审批合同'), { code: 'HOST_APPROVAL_REQUIRED' }); const n=move(c, 'approved', actorId); assertContractParties(n, n.terms); return n; }
function activateContract(c, actorId) { if (actorId !== 'host') throw Object.assign(new Error('仅主持人可以激活合同'), { code: 'HOST_ACTIVATION_REQUIRED' }); const n=move(c, 'active', actorId); assertContractParties(n, n.terms); return n; }
function withdrawContract(c, actorId) { assertParty(c, actorId); return move(c, 'withdrawn', actorId); }
function terminateContract(c, actorId, reason) {
  if (actorId !== 'host' && actorId !== c.proposerId && actorId !== c.counterpartyId) throw Object.assign(new Error('无权终止合同'), { code: 'CONTRACT_TERMINATE_FORBIDDEN' });
  const n = move(c, 'terminated', actorId); n.terminationReason = String(reason || '未说明'); return n;
}
function fulfilledIfEnd(c, periodId) { return periodNumber(periodId) === periodNumber(c.endPeriod); }

function journal(id, periodId, memo, entries) { return { id, periodId, memo, entries }; }
function dr(teamId, account, amount) { return { teamId, account, side: 'debit', amount: money(amount) }; }
function cr(teamId, account, amount) { return { teamId, account, side: 'credit', amount: money(amount) }; }
function makeJournalPair(baseId, periodId, memo, teamId, debitAccount, creditAccount, amount) {
  const a = money(amount); if (a <= 0) return null;
  return journal(baseId, periodId, memo, [dr(teamId, debitAccount, a), cr(teamId, creditAccount, a)]);
}
function settlementFor(c, input) {
  const periodId = input.periodId;
  if (!periodId || periodNumber(periodId) < periodNumber(c.startPeriod) || periodNumber(periodId) > periodNumber(c.endPeriod)) throw Object.assign(new Error('结算期间不在合同有效期内'), { code: 'CONTRACT_PERIOD_OUTSIDE_TERM' });
  if (c.settledPeriods.includes(periodId) || (['vehicle_sale', 'route_right_transfer', 'equity_transfer'].includes(c.type) && c.settledPeriods.length > 0)) throw Object.assign(new Error('合同本期间或一次性交易已结算'), { code: 'CONTRACT_PERIOD_DUPLICATE' });
  if (c.status !== 'active') throw Object.assign(new Error('只有生效合同可以履约结算'), { code: 'CONTRACT_NOT_ACTIVE' });
  assertContractParties(c, c.terms);
  const journals = [], result = { contractId: c.id, type: c.type, periodId };
  if (c.type === 'customer_service') {
    const delivered = input.deliveredUnits;
    if (!Number.isSafeInteger(delivered) || delivered < 0 || delivered > c.terms.committedUnits) throw Object.assign(new Error('实际交付量必须为0至承诺量之间的整数'), { code: 'DELIVERED_UNITS_INVALID' });
    const shortfall = c.terms.committedUnits - delivered;
    const revenue = money(delivered * c.terms.unitPrice);
    const penalty = money(shortfall * c.terms.unitPrice * c.terms.penaltyRate);
    const j1 = makeJournalPair(`${c.id}:${periodId}:revenue`, periodId, '客户服务合同收入确认', c.terms.providerTeamId, 'AccountsReceivable', 'ContractServiceRevenue', revenue);
    const j2 = makeJournalPair(`${c.id}:${periodId}:penalty`, periodId, '客户服务合同违约赔付', c.terms.providerTeamId, 'ContractPenaltyExpense', 'CustomerCompensationPayable', penalty);
    if (j1) journals.push(j1); if (j2) journals.push(j2);
    result.deliveredUnits = delivered; result.committedUnits = c.terms.committedUnits; result.shortfallUnits = shortfall; result.revenue = revenue; result.penalty = penalty; result.defaulted = c.terms.committedUnits > 0 && shortfall / c.terms.committedUnits >= c.terms.defaultThreshold;
  } else if (c.type === 'vehicle_lease') {
    const t = c.terms, amount = money(t.rentPerPeriod);
    journals.push(makeJournalPair(`${c.id}:${periodId}:lessor`, periodId, '车辆租赁收入确认', t.lessorTeamId, 'LeaseReceivable', 'LeaseIncome', amount));
    journals.push(makeJournalPair(`${c.id}:${periodId}:lessee`, periodId, '车辆租赁费用确认', t.lesseeTeamId, 'LeaseExpense', 'LeasePayable', amount));
    if (c.settledPeriods.length === 0 && t.deposit > 0) {
      journals.push(journal(`${c.id}:${periodId}:deposit-lessor`, periodId, '车辆租赁押金收取', [dr(t.lessorTeamId, 'Cash', t.deposit), cr(t.lessorTeamId, 'LeaseDepositLiability', t.deposit)]));
      journals.push(journal(`${c.id}:${periodId}:deposit-lessee`, periodId, '车辆租赁押金支付', [dr(t.lesseeTeamId, 'LeaseDepositReceivable', t.deposit), cr(t.lesseeTeamId, 'Cash', t.deposit)]));
    }
    result.vehicleId = t.vehicleId; result.rent = amount; result.deposit = c.settledPeriods.length === 0 ? t.deposit : 0; result.lessorTeamId = t.lessorTeamId; result.lesseeTeamId = t.lesseeTeamId; result.ownershipRemainsWithLessor = true;
  } else if (c.type === 'vehicle_sale' || c.type === 'route_right_transfer') {
    const t = c.terms, asset = c.type === 'vehicle_sale' ? 'VehicleAsset' : 'RouteRightAsset';
    const buyer = c.type === 'vehicle_sale' ? t.buyerTeamId : t.buyerTeamId, seller = t.sellerTeamId;
    const price = t.price, book = input.assetBookValue ?? t.bookValue;
    if (!Number.isFinite(book) || book < 0) throw Object.assign(new Error('资产结算账面价值非法'), { code: 'ASSET_SETTLEMENT_BOOK_INVALID' });
    const sellerEntries = [dr(seller, 'Cash', price)];
    if (price >= book) { if (book > 0) sellerEntries.push(cr(seller, asset, book)); if (price - book > 0) sellerEntries.push(cr(seller, 'AssetDisposalGain', money(price - book))); }
    else { sellerEntries.push(dr(seller, 'AssetDisposalLoss', money(book - price))); sellerEntries.push(cr(seller, asset, book)); }
    // Seller-side proceeds are represented by cash; the clearing credit is used only to balance a below-book disposal.
    if (price < book) sellerEntries[0] = dr(seller, 'Cash', price);
    journals.push(journal(`${c.id}:${periodId}:seller`, periodId, c.type === 'vehicle_sale' ? '车辆出售及资产处置' : '线路经营权转让及资产处置', sellerEntries));
    journals.push(journal(`${c.id}:${periodId}:buyer`, periodId, '资产受让', [dr(buyer, asset, price), cr(buyer, 'Cash', price)]));
    result.assetId = c.type === 'vehicle_sale' ? t.vehicleId : t.routeId; result.price = price; result.bookValue = book; result.sellerTeamId = seller; result.buyerTeamId = buyer; result.transferred = true;
  } else if (c.type === 'joint_operation') {
    const revenue = money(input.grossRevenue), directCost = money(input.directCost);
    if (!input.sourceSettlementId) throw Object.assign(new Error('联营分配必须引用已确认的市场结算，防止重复确认收入'), { code: 'JOINT_SOURCE_REVENUE_REQUIRED' });
    if (input.revenueAlreadyRecognized !== true) throw Object.assign(new Error('联营合同只分配已确认的营业收入，不得另造市场收入'), { code: 'JOINT_REVENUE_NOT_RECOGNIZED' });
    const revenueSource = input.recognizedByTeamId;
    const costSource = input.costRecognizedByTeamId || revenueSource;
    if (!c.terms.partners.some(p => p.teamId === revenueSource) || !c.terms.partners.some(p => p.teamId === costSource)) throw Object.assign(new Error('已确认收入和成本的原始归属企业必须是联营合同当事方'), { code: 'JOINT_SOURCE_TEAM_INVALID' });
    // Contracts support two partners. Allocate in integer hundredths of the contract money unit.
    // The first share is rounded once; the second partner receives the exact residual.
    // Never pass a signed or floating-point rounding gap to the nonnegative money validator.
    const split = (amount, key) => {
      const total = Math.round(amount * 100), partners = c.terms.partners;
      if (!Number.isSafeInteger(total) || partners.length !== 2) throw Object.assign(Error('联营分配金额或签约方非法'), {code:'JOINT_ALLOCATION_INVALID'});
      const shareTotal = pSum(partners, key);
      if (!Number.isFinite(shareTotal) || Math.abs(shareTotal - 1) > 1e-8) throw Object.assign(Error('联营分配比例非法'), {code:'JOINT_SHARE_NOT_100'});
      const first = Math.max(0, Math.min(total, Math.round(total * (partners[0][key] / shareTotal))));
      return [first / 100, (total - first) / 100];
    };
    const revenueShares = split(revenue, 'revenueShare'), costShares = split(directCost, 'costShare');
    const allocations = c.terms.partners.map((p,i) => ({ teamId: p.teamId, revenue: revenueShares[i], directCost: costShares[i], revenueShare: p.revenueShare, costShare: p.costShare }));
    // The market ledger has already recognized the full revenue/cost. These entries only reclassify shares between partners; they must not create a second copy of group revenue or cost.
    const revenueOut = allocations.filter(a => a.teamId !== revenueSource).reduce((s, a) => money(s + a.revenue), 0);
    if (revenueOut > 0) journals.push(journal(`${c.id}:${periodId}:revenue-out`, periodId, '联营收入份额转出（冲减原归属企业收入）', [dr(revenueSource, 'MarketRevenueReallocation', revenueOut), cr(revenueSource, 'IntercompanyPayable', revenueOut)]));
    for (const a of allocations.filter(a => a.teamId !== revenueSource && a.revenue > 0)) journals.push(journal(`${c.id}:${periodId}:${a.teamId}:revenue-in`, periodId, '联营收入份额转入', [dr(a.teamId, 'IntercompanyReceivable', a.revenue), cr(a.teamId, 'JointOperationRevenueShare', a.revenue)]));
    const costOut = allocations.filter(a => a.teamId !== costSource).reduce((s, a) => money(s + a.directCost), 0);
    if (costOut > 0) journals.push(journal(`${c.id}:${periodId}:cost-out`, periodId, '联营成本份额转出（冲减原归属企业成本）', [dr(costSource, 'IntercompanyReceivable', costOut), cr(costSource, 'OperatingCostReallocation', costOut)]));
    for (const a of allocations.filter(a => a.teamId !== costSource && a.directCost > 0)) journals.push(journal(`${c.id}:${periodId}:${a.teamId}:cost-in`, periodId, '联营直接成本份额转入', [dr(a.teamId, 'JointOperationDirectCost', a.directCost), cr(a.teamId, 'IntercompanyPayable', a.directCost)]));
    result.sourceSettlementId = input.sourceSettlementId; result.recognizedByTeamId = revenueSource; result.costRecognizedByTeamId = costSource; result.grossRevenue = revenue; result.directCost = directCost; result.revenueReallocation = revenueOut; result.costReallocation = costOut; result.allocations = allocations;
  } else if (c.type === 'equity_transfer') {
    const t = c.terms, price = t.price;
    journals.push(journal(`${c.id}:${periodId}:seller`, periodId, '股权转让收款', [dr(t.sellerTeamId, 'Cash', price), cr(t.sellerTeamId, 'EquityInvestment', t.carryingValue), ...(price >= t.carryingValue ? (price > t.carryingValue ? [cr(t.sellerTeamId, 'InvestmentDisposalGain', money(price - t.carryingValue))] : []) : [dr(t.sellerTeamId, 'InvestmentDisposalLoss', money(t.carryingValue - price))]) ]));
    journals.push(journal(`${c.id}:${periodId}:buyer`, periodId, '股权受让投资确认', [dr(t.buyerTeamId, 'EquityInvestment', price), cr(t.buyerTeamId, 'Cash', price)]));
    result.targetCompanyId = t.targetCompanyId; result.sharesPct = t.sharesPct; result.price = price; result.sellerTeamId = t.sellerTeamId; result.buyerTeamId = t.buyerTeamId; result.capTableUpdateRequired = true;
  }
  for (const j of journals) {
    const debits = money(j.entries.filter(e => e.side === 'debit').reduce((s, e) => s + e.amount, 0));
    const credits = money(j.entries.filter(e => e.side === 'credit').reduce((s, e) => s + e.amount, 0));
    if (Math.abs(debits - credits) > 0.01) throw Object.assign(new Error('合同结算生成的凭证不平衡'), { code: 'CONTRACT_JOURNAL_UNBALANCED', details: { journalId: j.id, debits, credits } });
  }
  const n = clone(c); n.settledPeriods.push(periodId); n.settlementHistory.push(result);
  if (result.defaulted) n.status = 'defaulted'; else if (['vehicle_sale', 'route_right_transfer', 'equity_transfer'].includes(c.type) || fulfilledIfEnd(c, periodId)) n.status = 'fulfilled';
  n.revision += 1; n.history.push({ from: c.status, to: n.status, actor: 'settlement-engine', periodId });
  return { contract: n, settlement: result, journals };
}

function applyEquityTransfer(capTableInput, contract, settlement) {
  const table = clone(capTableInput);
  if (!table || table.companyId !== settlement.targetCompanyId || !Array.isArray(table.holders)) throw Object.assign(new Error('股权结构与交易标的不匹配'), { code: 'CAP_TABLE_INVALID' });
  const seller = table.holders.find(h => h.teamId === settlement.sellerTeamId), buyer = table.holders.find(h => h.teamId === settlement.buyerTeamId);
  if (!seller || seller.sharesPct + 1e-8 < settlement.sharesPct) throw Object.assign(new Error('转让方持股不足'), { code: 'EQUITY_SELLER_SHARES_INSUFFICIENT' });
  seller.sharesPct = Math.round((seller.sharesPct - settlement.sharesPct) * 1e8) / 1e8;
  if (buyer) buyer.sharesPct = Math.round((buyer.sharesPct + settlement.sharesPct) * 1e8) / 1e8; else table.holders.push({ teamId: settlement.buyerTeamId, sharesPct: settlement.sharesPct });
  table.holders = table.holders.filter(h => h.sharesPct > 1e-8);
  const total = table.holders.reduce((s, h) => s + h.sharesPct, 0);
  if (Math.abs(total - 100) > 1e-6) throw Object.assign(new Error('股权转让后持股比例不等于100%'), { code: 'CAP_TABLE_NOT_100', details: { total } });
  table.revision = (table.revision || 0) + 1;
  table.history = [...(table.history || []), { contractId: contract.id, sellerTeamId: settlement.sellerTeamId, buyerTeamId: settlement.buyerTeamId, sharesPct: settlement.sharesPct }];
  return table;
}

module.exports = { STATES, TYPES, periodNumber, createContract, offerContract, counterContract, acceptContract, approveContract, activateContract, withdrawContract, terminateContract, settlementFor, applyEquityTransfer };
