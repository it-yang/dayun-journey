'use strict';
// RC4.2.0-17C: official quarter-settlement integration for contracts, capital, route rights and crisis actions.
const VF=require('./vehicle-finance-v5');
const DebtGuard=require('./debt-action-guard-v5');
const GroupFinance=require('./group-finance-v5');
const Contracts = require('./contracts');
const Capital = require('./capital');
const Ledger = require('./ledger');
const Finance = require('./finance');
const Crisis = require('./crisis-engine');
const clone = structuredClone;
const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
function fail(code, message, details = {}) { throw Object.assign(new Error(message), { code, details }); }
function must(ok, code, message, details) { if (!ok) fail(code, message, details); }
function currentPeriod(league) { const p = league.period + 1; return `Y${Math.floor((p - 1) / 4) + 1}Q${(p - 1) % 4 + 1}`; }
function yearOf(periodId) { const m = /^Y(\d{1,2})Q([1-4])$/.exec(periodId); if (!m) fail('PERIOD_INVALID', '期间编号非法'); return Number(m[1]); }
function balanceTeam(league, id) { const t = league.teams.find(x => x.id === id); if (!t) fail('TEAM_NOT_FOUND', '企业不存在', { teamId: id }); return t; }
function sum(a, f) { return round(a.reduce((s, x) => s + f(x), 0)); }
function transferVehicleRecord(vehicle, ownerTeamId, gross) {
  const moved = require('./battery-asset-v5').rebase({ ...clone(vehicle), gross, dep: 0 },vehicle);
  if (Object.prototype.hasOwnProperty.call(moved, 'ownerTeamId')) moved.ownerTeamId = ownerTeamId;
  if (Object.prototype.hasOwnProperty.call(moved, 'teamId')) moved.teamId = ownerTeamId;
  return moved;
}
function vehicleProfile(vehicle) {
  const keys = ['batteryAsset','lease','lifecycle','propulsion','litresPer100Km','kwhPer100Km','batteryCapacityKwh','socKwh','batteryHealth','batteryDegradationPer10000Km','batteryReplacementThreshold','batteryReplacementDue','batteryComponents','seats','maxDailyKm','maintenanceCostPerKm','fixedMaintenancePerQuarter','maintenanceAnnualYuan','insuranceAnnualYuan','acquisitionCostWan','usefulLifeYears','residualRate','type','fuelPricePerLitre','dieselPricePerLitre','gasolinePricePerLitre','fuelPricesPerLitre'];
  return Object.fromEntries(keys.filter(key => vehicle[key] !== undefined).map(key => [key, clone(vehicle[key])]));
}
function createCapitalState(league) {
  const debtTotal = sum(league.teams, t => t.balance.debt);
  const companies = league.teams.map(t => ({
    id: t.id, name: t.id, cash: t.balance.cash, totalAssets: t.balance.totalAssets,
    totalLiabilities: t.balance.totalLiabilities, investments: t.balance.investments,
    investmentsIn: {}, loansReceivable: 0, receivables: t.balance.accountsReceivable,
    status: t.status === 'exited' ? 'liquidated' : 'active', annualRevenue: 0, ebitda: 0, netProfit: 0
  }));
  companies.push({ id: 'BANK', name: '模拟银行', cash: 0, totalAssets: debtTotal, totalLiabilities: 0, investments: 0, investmentsIn: {}, loansReceivable: debtTotal, receivables: 0, status: 'active' });
  companies.push({ id: 'RESCUE_FUND', name: '模拟产业救助基金', cash: 1000000, totalAssets: 1000000, totalLiabilities: 0, investments: 0, investmentsIn: {}, loansReceivable: 0, receivables: 0, status: 'active' });
  const capTables = league.teams.map(t => ({ companyId: t.id, holders: [{ holderId: t.id, sharesPct: 100 }] }));
  const debts = league.teams.filter(t => t.balance.debt > 0).map(t => ({ id: `BANK-DEBT-${t.id}`, debtorId: t.id, creditorId: 'BANK', principal: t.balance.debt, rate: round((league.config.annualInterestRate || 0) * 100), maturityPeriod: `Y${league.config.years}Q4` }));
  const assets = [];
  for (const t of league.teams) {
    let vehicleBook = 0;
    for (const v of t.vehicles) { const book = round(Math.max(0, v.gross - v.dep)); vehicleBook += book; assets.push({ id: `VEHICLE:${t.id}:${v.id}`, ownerId: t.id, kind: 'vehicle', bookValue: book, status: 'active', encumbered: false, activeContractIds: [], vehicleProfile: vehicleProfile(v) }); }
    const residual = round(Math.max(0, t.balance.totalAssets - t.balance.cash - t.balance.accountsReceivable - t.balance.investments - vehicleBook));
    if (residual > 0) assets.push({ id: `OTHER:${t.id}`, ownerId: t.id, kind: 'other', bookValue: residual, status: 'active', encumbered: false, activeContractIds: [] });
  }
  return Capital.createCapitalState({ companies, capTables, assets, debts });
}
function create(league) {
  const capitalState = createCapitalState(league);
  const crisisTeams = Object.fromEntries(league.teams.map(t => [t.id, Crisis.createTeam({
    id: t.id, seasonYears: league.config.years, cash: t.balance.cash, asset: Math.max(0, t.balance.totalAssets - t.balance.cash), debt: t.balance.debt,
    assets: Object.fromEntries(Crisis.BIZ.map(k => [k, 0]))
  })]));
  return {
    schemaVersion: 1, seasonYears: league.config.years, contracts: {}, pending: { periodId: null, contractSettlements: [], capitalActions: [], crisisActions: [] },
    ledger: Ledger.createLedger(), capitalState, crisisTeams, capTables: Object.fromEntries(league.teams.map(t => [t.id, { companyId: t.id, holders: [{ teamId: t.id, sharesPct: 100 }], revision: 1, history: [] }])),
    routeRights: {}, routeRightBooks: {}, settlementHistory: [], audit: []
  };
}
function ensure(s, league) { if (!s || s.schemaVersion !== 1) return create(league); const n=clone(s); if(n.seasonYears&&n.seasonYears!==league.config.years) fail('TRANSACTION_SEASON_MISMATCH','交易存档赛制年限与当前赛局不一致',{savedYears:n.seasonYears,currentYears:league.config.years}); n.seasonYears=league.config.years; for(const t of Object.values(n.crisisTeams||{})){if(t.seasonYears!=null&&t.seasonYears!==n.seasonYears)fail('TRANSACTION_SEASON_MISMATCH','危机模块赛制年限不一致');t.seasonYears=n.seasonYears;} return n; }
function normalizePeriod(value) {
  if (Number.isInteger(value) && value >= 1 && value <= 40) return `Y${Math.floor((value - 1) / 4) + 1}Q${(value - 1) % 4 + 1}`;
  if (typeof value === 'string' && /^Y(?:[1-9]|10)Q[1-4]$/.test(value)) return value;
  fail('PERIOD_INVALID', '交易期间必须为1–40的季度序号或Y1Q1至Y10Q4格式');
}
function assertPeriod(s, periodId) {
  const p = periodId || null;
  if (p && yearOf(p)>(s.seasonYears||8)) fail('TRANSACTION_PERIOD_OUTSIDE_SEASON','交易期间超出当前赛制年限',{periodId:p,seasonYears:s.seasonYears||8});
  if (s.pending.periodId && s.pending.periodId !== p) fail('TRANSACTION_PERIOD_CONFLICT', '待结算交易已绑定其他季度', { pending: s.pending.periodId, requested: p });
  if (!s.pending.periodId) s.pending.periodId = p;
}
function assertUniqueOperationId(s, id) {
  if (typeof id !== 'string' || !id.trim()) fail('TRANSACTION_ID_REQUIRED', '交易编号不能为空');
  const pending = [
    ...(s.pending?.capitalActions || []).map(x => x.input?.id),
    ...(s.pending?.crisisActions || []).map(x => x.input?.id)
  ];
  const priorCrisis = Object.values(s.crisisTeams || {}).flatMap(t => (t.audit || []).map(a => a.id));
  if (pending.includes(id) || s.capitalState?.operationIds?.includes(id) || priorCrisis.includes(id) || (s.cancelledPending||[]).some(x=>x.kind!=='contract'&&x.id===id)) {
    fail('TRANSACTION_OPERATION_DUPLICATE', '交易编号已在本批次或历史记录中使用', { id });
  }
}
// Prevent new obligations with a liquidated party before mutating the contract or pending queue.
function assertContractPartiesOperating(s,c){
  for(const teamId of [c.proposerId,c.counterpartyId]){
    if(s.capitalState?.companies?.[teamId]?.status==='liquidated'||s.crisisTeams?.[teamId]?.phase==='exited')fail('CONTRACT_EXITED_PARTY','退出企业不能新增或履行普通合同',{teamId,contractId:c.id});
  }
}
// New operating commitments are distinct from servicing already active obligations.
function assertNewOperatingContract(s,c){
  const t=c.terms;
  const ids=c.type==='customer_service'?[c.proposerId,c.counterpartyId]:c.type==='joint_operation'?t.partners.map(p=>p.teamId):c.type==='vehicle_lease'?[t.lesseeTeamId]:[];
  for(const id of new Set(ids)){
    const state=s.crisisTeams?.[id];
    if(state)require('./crisis-bridge').assertNewBusinessAllowed(state,'contract');
  }
}
function addContract(s, input) {
  const c = Contracts.createContract(input);
  assertContractPartiesOperating(s,c);
  assertNewOperatingContract(s,c);
  const startNo=normalizePeriod(c.startPeriod), endNo=normalizePeriod(c.endPeriod);
  if (yearOf(startNo)>(s.seasonYears||8) || yearOf(endNo)>(s.seasonYears||8)) fail('CONTRACT_PERIOD_OUTSIDE_SEASON','合同期间超出当前赛制年限');
  if (s.contracts[c.id]) fail('CONTRACT_DUPLICATE', '合同编号重复', { id: c.id });
  s.contracts[c.id] = c; return c;
}
function registerRouteRight(s, league, input) {
  s.routeRights ||= {};
  s.routeRightBooks ||= {};
  s.capitalState ||= createCapitalState(league);
  s.capitalState = syncCapitalState(s.capitalState, league);
  const routeId = input?.routeId;
  const ownerTeamId = input?.ownerTeamId;
  const bookValue = input?.bookValue;
  if (typeof routeId !== 'string' || !routeId.trim() || routeId.length > 120) fail('ROUTE_RIGHT_ID_INVALID', '线路经营权编号非法');
  if (s.routeRights?.[routeId]) fail('ROUTE_RIGHT_ALREADY_REGISTERED', '线路经营权已登记', { routeId, ownerTeamId: s.routeRights[routeId] });
  const owner = balanceTeam(league, ownerTeamId);
  if (owner.status === 'exited') fail('ROUTE_RIGHT_OWNER_EXITED', '退出企业不能登记线路经营权', { ownerTeamId });
  if (!Number.isFinite(bookValue) || bookValue < 0) fail('ROUTE_RIGHT_BOOK_INVALID', '线路经营权账面价值必须为非负金额');
  const allocated = sum(Object.entries(s.routeRights || {}).filter(([, id]) => id === ownerTeamId).map(([id]) => s.routeRightBooks?.[id] || 0), x => x);
  if (round(allocated + bookValue) > round(owner.balance.otherAssets || 0) + 0.01) {
    fail('ROUTE_RIGHT_BOOK_EXCEEDS_OTHER_ASSETS', '登记的线路经营权账面价值超过企业其他资产可分配余额', { ownerTeamId, allocated, requested: bookValue, otherAssets: owner.balance.otherAssets || 0 });
  }
  s.routeRights[routeId] = ownerTeamId;
  s.routeRightBooks[routeId] = round(bookValue);
  s.capitalState.assets[`ROUTE:${routeId}`] = { id: `ROUTE:${routeId}`, ownerId: ownerTeamId, kind: 'route_right', bookValue: round(bookValue), status: 'active', encumbered: false, activeContractIds: [], history: [] };
  // Rebuild the residual other-asset bucket after carving the route right out of it.
  s.capitalState = syncCapitalState(s.capitalState, league);
  return s;
}
function updateContract(s, id, action, actorId, termsPatch, reason) {
  const c = s.contracts[id]; if (!c) fail('CONTRACT_NOT_FOUND', '合同不存在', { id });
  if (['offer','counter','accept','approve','activate'].includes(action)){assertContractPartiesOperating(s,c);assertNewOperatingContract(s,c);}
  let next;
  if (action === 'offer') next = Contracts.offerContract(c, actorId);
  else if (action === 'counter') next = Contracts.counterContract(c, actorId, termsPatch);
  else if (action === 'accept') next = Contracts.acceptContract(c, actorId);
  else if (action === 'approve') next = Contracts.approveContract(c, actorId);
  else if (action === 'activate') next = Contracts.activateContract(c, actorId);
  else if (action === 'withdraw') next = Contracts.withdrawContract(c, actorId);
  else if (action === 'terminate') next = Contracts.terminateContract(c, actorId, reason);
  else fail('CONTRACT_ACTION_INVALID', '合同操作不支持', { action });
  if (action==='counter')assertNewOperatingContract(s,next);
  s.contracts[id] = next; return next;
}
function stageContractSettlement(s, id, input, periodId) {
  const c = s.contracts[id]; if (!c) fail('CONTRACT_NOT_FOUND', '合同不存在', { id });
  if (c.status !== 'active') fail('CONTRACT_NOT_ACTIVE', '只有生效合同可加入季度结算');
  assertContractPartiesOperating(s,c);
  const p = normalizePeriod(periodId ?? input?.periodId);
  assertPeriod(s, p);
  if (c.type === 'joint_operation' && s.pending.contractSettlements.some(x => x.input?.sourceSettlementId && x.input.sourceSettlementId === input?.sourceSettlementId)) fail('JOINT_SOURCE_ALREADY_STAGED', '同一市场来源结算不得重复加入联营分配');
  if (s.pending.contractSettlements.some(x => x.contractId === id)) fail('CONTRACT_ALREADY_STAGED', '本季度该合同已加入结算', { id, periodId: p });
  s.pending.contractSettlements.push({ contractId: id, input: { ...clone(input), periodId: p } });
  return s;
}
function stageCapitalAction(s, type, input, periodId) {
  const supported = ['capitalIncrease', 'transferShares', 'acquireShares', 'acquireAsset', 'intercompanyLoan', 'debtRestructure', 'liquidateCompany'];
  if (!supported.includes(type)) fail('CAPITAL_ACTION_UNSUPPORTED', '资本交易类型不支持', { type });
  const p = normalizePeriod(periodId ?? input?.periodId);
  if(type==='debtRestructure')DebtGuard.restructureTerms(s.capitalState?.debts?.[input?.debtId],input);
  const id = input?.id;
  assertUniqueOperationId(s, id);
  assertPeriod(s, p);
  s.pending.capitalActions.push({ type, input: { ...clone(input), periodId: p } });
  return s;
}
function stageCrisisAction(s, teamId, type, input, periodId) {
  if (!['repay', 'rescue', 'convert', 'haircut'].includes(type)) fail('CRISIS_ACTION_UNSUPPORTED', '本批次仅支持偿债、救助、债转股及债务减免；退出走清算流程');
  const p = normalizePeriod(periodId ?? input?.periodId);
  if (!/^Y(?:[1-9]|10)Q4$/.test(p) || yearOf(p)>(s.seasonYears||8)) fail('CRISIS_YEAR_END_ONLY', '重整动作仅在本赛制年度末季度执行');
  if (!s.crisisTeams?.[teamId]) fail('CRISIS_TEAM_NOT_FOUND', '重整企业不存在', { teamId });
  if(s.crisisTeams[teamId].phase==='exited'||s.capitalState?.companies?.[teamId]?.status==='liquidated')fail('CRISIS_TEAM_EXITED','已完成清算的企业不可再次发起重整',{teamId});
  DebtGuard.crisisDebt(teamId,type,input,s.capitalState?.debts);
  assertUniqueOperationId(s, input?.id);
  if (s.pending.crisisActions.some(x => x.teamId === teamId)) fail('CRISIS_ACTION_DUPLICATE', '同一企业本年度只能安排一项重整动作');
  assertPeriod(s, p);
  s.pending.crisisActions.push({ teamId, type, input: { ...clone(input), periodId: p } });
  return s;
}
// Cancel only a staged, unposted action in its own current quarter. Never reverse posted journals.
function cancelPending(s,{kind,id,reason},period){
  const fields={contract:'contractSettlements',capital:'capitalActions',crisis:'crisisActions'};
  if(!Object.hasOwn(fields,kind)||typeof id!=='string'||!id.trim()||typeof reason!=='string'||!reason.trim()||reason.length>300)fail('PENDING_CANCEL_INVALID','撤销必须指定交易类别、编号及原因');
  const p=normalizePeriod(period);
  if(s.pending.periodId!==p)fail('PENDING_CANCEL_NOT_FOUND','当前季度没有可撤销的暂存交易');
  const rows=s.pending[fields[kind]],index=rows.findIndex(x=>(kind==='contract'?x.contractId:x.input?.id)===id);
  if(index<0)fail('PENDING_CANCEL_NOT_FOUND','仅允许撤销尚未入账的暂存交易');
  const item=rows[index],record={kind,id,type:kind==='contract'?s.contracts[id]?.type:item.type,periodId:p,reason:reason.trim(),inputHash:require('./league').hash(item)};
  rows.splice(index,1);
  (s.cancelledPending||=[]).push(record);
  if(!s.pending.contractSettlements.length&&!s.pending.capitalActions.length&&!s.pending.crisisActions.length)s.pending.periodId=null;
  return record;
}
function ensureHistoryRow(league, teamId) {
  const h = league.history.at(-1); if (!h) fail('SETTLEMENT_HISTORY_MISSING', '季度经营结算记录缺失');
  const row = h.rows.find(x => x.teamId === teamId); if (!row) fail('SETTLEMENT_TEAM_ROW_MISSING', '季度经营企业记录缺失', { teamId });
  return row;
}
function applyTeamDelta(league, teamId, d) {
  const t = balanceTeam(league, teamId), row = ensureHistoryRow(league, teamId), old = t.balance;
  const bs = { ...old };
  const fields = ['cash','accountsReceivable','inventory','prepayments','fixedAssetsGross','accumulatedDepreciation','investments','otherAssets','accountsPayable','accruedLiabilities','taxPayable','debt','otherLiabilities','shareCapital','retainedEarnings','otherEquity'];
  for (const f of fields) bs[f] = round((bs[f] || 0) + (d[f] || 0));
  const profitDelta = round((d.revenue || 0) - (d.directCost || 0) - (d.operatingExpenses || 0) - (d.interestExpense || 0) + (d.nonOperatingIncome || 0) - (d.nonOperatingExpense || 0) - (d.incomeTax || 0));
  if (d.retainedEarnings === undefined) bs.retainedEarnings = round(old.retainedEarnings + profitDelta);
  const normalized = Finance.normalizeBS(bs, `transaction.${teamId}`);
  if (Math.abs(normalized.balanceDifference) > 0.01) fail('TRANSACTION_BALANCE_UNBALANCED', '交易调整导致资产负债表不平', { teamId, difference: normalized.balanceDifference, delta: d });
  const inc = row.statements.incomeStatement;
  for (const f of ['revenue','directCost','operatingExpenses','interestExpense','incomeTax','nonOperatingIncome','nonOperatingExpense']) inc[f] = round((inc[f] || 0) + (d[f] || 0));
  inc.grossProfit = round(inc.revenue - inc.directCost);
  inc.operatingProfit = round(inc.grossProfit - inc.operatingExpenses - inc.depreciation);
  inc.profitBeforeTax = round(inc.operatingProfit - inc.interestExpense + inc.nonOperatingIncome - inc.nonOperatingExpense - inc.impairmentLoss);
  inc.netProfit = round(inc.profitBeforeTax - inc.incomeTax);
  const cf = row.statements.cashFlow;
  cf.netProfit = inc.netProfit;
  cf.operatingCashFlow = round(cf.operatingCashFlow + (d.cfo || 0));
  cf.investingCashFlow = round(cf.investingCashFlow + (d.cfi || 0));
  cf.financingCashFlow = round(cf.financingCashFlow + (d.cff || 0));
  cf.netCashChange = round(cf.operatingCashFlow + cf.investingCashFlow + cf.financingCashFlow + (cf.fxEffect || 0));
  cf.closingCash = normalized.cash;
  if (Math.abs(round(cf.openingCash + cf.netCashChange - cf.closingCash)) > 0.01) fail('TRANSACTION_CASHFLOW_UNBALANCED', '交易调整导致现金流不平', { teamId, opening: cf.openingCash, net: cf.netCashChange, closing: cf.closingCash, delta: d });
  row.statements.balanceSheet = normalized;
  row.statements.reconciliation = { ...row.statements.reconciliation, balanceSheetDifference: normalized.balanceDifference, transactionAdjusted: true };
  t.balance = normalized;
  return { teamId, profitDelta, balance: normalized };
}
function journalBatch(s, journals, periodId) {
  const rows = journals.map(j => ({ ...j, periodId: j.periodId || periodId, entries: (j.entries||[]).filter(e=>e.amount>0) })).filter(j=>j.entries.length>=2);
  if (rows.length) s.ledger = Ledger.postBatch(s.ledger, rows);
}
function contractDeltas(contract, settlement, input, league) {
  const t = contract.terms, out = {};
  const add = (teamId, d) => { out[teamId] ||= {}; for (const [k,v] of Object.entries(d)) out[teamId][k] = round((out[teamId][k] || 0) + v); };
  if (contract.type === 'customer_service') {
    const rev = round(settlement.revenue / 10000), penalty = round(settlement.penalty / 10000);
    add(t.providerTeamId, { revenue: rev, accountsReceivable: rev, operatingExpenses: penalty, accruedLiabilities: penalty });
  } else if (contract.type === 'vehicle_lease') {
    const rent = t.rentPerPeriod, deposit = settlement.deposit || 0;
    add(t.lessorTeamId, { revenue: rent, accountsReceivable: rent, cash: deposit, otherLiabilities: deposit, cfo: deposit });
    add(t.lesseeTeamId, { operatingExpenses: rent, accountsPayable: rent, otherAssets: deposit, cash: -deposit, cfo: -deposit });
  } else if (contract.type === 'vehicle_sale') {
    const seller = balanceTeam(league, t.sellerTeamId), idx = seller.vehicles.findIndex(v => v.id === t.vehicleId);
    if (idx < 0) fail('VEHICLE_NOT_OWNED', '卖方不拥有合同车辆', { vehicleId: t.vehicleId, sellerTeamId: t.sellerTeamId });
    const v = seller.vehicles[idx], book = round(v.gross - v.dep);
    if (Math.abs(book - settlement.bookValue) > 0.01) fail('VEHICLE_BOOK_VALUE_MISMATCH', '结算车辆账面净值与资产台账不一致', { vehicleId: t.vehicleId, settlementBookValue: settlement.bookValue, ledgerBookValue: book });
    seller.vehicles.splice(idx, 1);
    const buyer = balanceTeam(league, t.buyerTeamId);
    if (buyer.vehicles.some(x => x.id === t.vehicleId)) fail('VEHICLE_ID_COLLISION', '受让企业已存在相同车辆编号');
    buyer.vehicles.push({ ...transferVehicleRecord(v, t.buyerTeamId, t.price), id: t.vehicleId, type: v.type });
    const gain = round(t.price - book);
    add(t.sellerTeamId, { cash: t.price, fixedAssetsGross: -v.gross, accumulatedDepreciation: -v.dep, nonOperatingIncome: Math.max(0,gain), nonOperatingExpense: Math.max(0,-gain), cfi: t.price });
    add(t.buyerTeamId, { cash: -t.price, fixedAssetsGross: t.price, cfi: -t.price });
  } else if (contract.type === 'route_right_transfer') {
    const owner = league._transactionRouteRights?.[t.routeId];
    if (!owner) fail('ROUTE_RIGHT_NOT_REGISTERED', '线路经营权尚未由主持人登记，不能转让', { routeId: t.routeId });
    if (owner !== t.sellerTeamId) fail('ROUTE_RIGHT_OWNER_MISMATCH', '卖方不是线路经营权登记所有人', { routeId: t.routeId, owner });
    const registeredBook = league._transactionRouteRightBooks?.[t.routeId];
    if (!Number.isFinite(registeredBook) || Math.abs(registeredBook - settlement.bookValue) > 0.01) fail('ROUTE_RIGHT_BOOK_MISMATCH', '线路经营权账面价值与登记台账不一致', { routeId: t.routeId, registeredBook, settlementBookValue: settlement.bookValue });
    league._transactionRouteRights ||= {}; league._transactionRouteRightBooks ||= {};
    league._transactionRouteRights[t.routeId] = t.buyerTeamId; league._transactionRouteRightBooks[t.routeId] = t.price;
    const gain = round(t.price - t.bookValue);
    add(t.sellerTeamId, { cash: t.price, otherAssets: -t.bookValue, nonOperatingIncome: Math.max(0,gain), nonOperatingExpense: Math.max(0,-gain), cfi: t.price });
    add(t.buyerTeamId, { cash: -t.price, otherAssets: t.price, cfi: -t.price });
  } else if (contract.type === 'joint_operation') {
    const sourceRev = settlement.grossRevenue, sourceCost = settlement.directCost;
    const revenueOut = round(settlement.allocations.filter(a => a.teamId !== settlement.recognizedByTeamId).reduce((s, a) => s + a.revenue, 0));
    const costOut = round(settlement.allocations.filter(a => a.teamId !== settlement.costRecognizedByTeamId).reduce((s, a) => s + a.directCost, 0));
    for (const a of settlement.allocations) {
      const isRevSource = a.teamId === settlement.recognizedByTeamId;
      const isCostSource = a.teamId === settlement.costRecognizedByTeamId;
      const revDelta = round(a.revenue - (isRevSource ? sourceRev : 0));
      const costDelta = round(a.directCost - (isCostSource ? sourceCost : 0));
      // Reallocation creates intercompany balances, not customer AR/AP a second time.
      // Source keeps the customer receivable/payable already generated by market settlement.
      add(a.teamId, {
        revenue: revDelta,
        directCost: costDelta,
        otherAssets: (isRevSource ? 0 : a.revenue) + (isCostSource ? costOut : 0),
        otherLiabilities: (isRevSource ? revenueOut : 0) + (isCostSource ? 0 : a.directCost)
      });
    }
  } else if (contract.type === 'equity_transfer') {
    const table = league._transactionCapTables?.[t.targetCompanyId];
    if (!table) fail('CAP_TABLE_NOT_FOUND', '股权交易缺少目标企业股权结构', { targetCompanyId: t.targetCompanyId });
    league._transactionCapTables[t.targetCompanyId] = Contracts.applyEquityTransfer(table, contract, settlement);
    const gain = round(t.price - t.carryingValue);
    add(t.sellerTeamId, { cash: t.price, investments: -t.carryingValue, nonOperatingIncome: Math.max(0,gain), nonOperatingExpense: Math.max(0,-gain), cfi: t.price });
    add(t.buyerTeamId, { cash: -t.price, investments: t.price, cfi: -t.price });
  }
  return out;
}
function captureCapitalJournals(s, beforeState, afterState, periodId, vehicleDisposal = null, liquidation = null) {
  const prior=new Set(beforeState?.ledger?.journalIds||[]);
  const added=(afterState?.ledger?.journals||[]).filter(j=>!prior.has(j.id)).map(j=>({...j,id:`CAP:${j.id}`,periodId:j.periodId||periodId}));
  if(vehicleDisposal){
    for(const j of added){
      j.entries=j.entries.flatMap(e=>{
        if(e.account==='Asset'&&e.teamId===vehicleDisposal.sellerId&&e.side==='credit'){
          if(Math.abs(round(vehicleDisposal.gross-vehicleDisposal.dep)-e.amount)>0.001) fail('VEHICLE_JOURNAL_BOOK_MISMATCH','车辆处置凭证净值不一致');
          return [{...e,account:'FixedAssets',amount:vehicleDisposal.gross},...(vehicleDisposal.dep>0?[{...e,account:'AccumulatedDepreciation',side:'debit',amount:vehicleDisposal.dep}]:[])];
        }
        if(e.account==='AcquiredAsset'&&e.teamId===vehicleDisposal.buyerId)return [{...e,account:'FixedAssets'}];
        return [e];
      });
    }
  }
  if(liquidation){
    const summaryId=`CAP:${liquidation.record.id}:liquidation`;
    const split=require('./liquidation-journals').buildLiquidationJournals(liquidation.opening,liquidation.record);
    journalBatch(s,[...added.filter(j=>j.id!==summaryId),...split],periodId);
  }else if(added.length) journalBatch(s,added,periodId);
}
function applyCapitalResult(s, league, type, beforeState, result) {
  const afterState = result.state;
  const detail = result.detail || result.deal || {};
  const deltas = {};
  const add = (id,d) => { deltas[id] ||= {}; for (const [k,v] of Object.entries(d)) deltas[id][k] = round((deltas[id][k]||0)+v); };
  if (type === 'capitalIncrease') {
    const i = result.state.operations.at(-1).detail;
    add(i.companyId, { cash:i.amount, shareCapital:i.amount, cff:i.amount });
    add(i.investorId, { cash:-i.amount, investments:i.amount, cfi:-i.amount });
  } else if (type === 'transferShares' || type === 'acquireShares') {
    const d = result.deal;
    const actualBook = round((beforeState.companies[d.sellerId].investmentsIn[d.targetCompanyId] || 0) - (afterState.companies[d.sellerId].investmentsIn[d.targetCompanyId] || 0));
    const gain = round(d.price - actualBook);
    add(d.sellerId, { cash:d.price, investments:-actualBook, nonOperatingIncome:Math.max(0,gain), nonOperatingExpense:Math.max(0,-gain), cfi:d.price });
    add(d.buyerId, { cash:-d.price, investments:d.price, cfi:-d.price });
  } else if (type === 'acquireAsset') {
    const d = result.deal, book = d.bookValue, fair = d.fairValue, liab = d.assumedLiabilities, gain = d.gain;
    add(d.sellerId, { cash:d.price, otherAssets:-book, otherLiabilities:-liab, nonOperatingIncome:Math.max(0,gain), nonOperatingExpense:Math.max(0,-gain), cfi:d.price });
    add(d.buyerId, { cash:-d.price, otherAssets:fair, otherLiabilities:liab, cfi:-d.price });
    const asset = afterState.assets[d.assetId];
    if (asset?.kind === 'vehicle') {
      const seller = balanceTeam(league,d.sellerId), buyer = balanceTeam(league,d.buyerId), vehicleId = d.assetId.replace(`VEHICLE:${d.sellerId}:`,'');
      const idx = seller.vehicles.findIndex(v=>v.id===vehicleId); if(idx<0) fail('CAPITAL_VEHICLE_NOT_FOUND','车辆资产登记与车队台账不一致');
      if (buyer.vehicles.some(v => v.id === vehicleId)) fail('CAPITAL_VEHICLE_ID_COLLISION', '买方已存在相同车辆编号，拒绝资产收购', { vehicleId, buyerId: d.buyerId });
      const v=seller.vehicles.splice(idx,1)[0]; buyer.vehicles.push({...transferVehicleRecord(v, d.buyerId, fair),id:v.id,type:v.type}); asset.vehicleProfile = vehicleProfile(v);
      add(d.sellerId,{fixedAssetsGross:-v.gross,accumulatedDepreciation:-v.dep,otherAssets:book});
      add(d.buyerId,{fixedAssetsGross:fair,otherAssets:-fair});
    } else if (asset?.kind === 'route_right') {
      const routeId = d.assetId.startsWith('ROUTE:') ? d.assetId.slice('ROUTE:'.length) : null;
      if (!routeId || league._transactionRouteRights?.[routeId] !== d.sellerId) fail('ROUTE_RIGHT_OWNER_MISMATCH', '资产收购的线路经营权权属与登记台账不一致', { assetId: d.assetId, sellerId: d.sellerId });
      league._transactionRouteRights[routeId] = d.buyerId;
      league._transactionRouteRightBooks[routeId] = fair;
    }
  } else if (type === 'intercompanyLoan') {
    const d=result.detail;add(d.debtorId,{cash:d.principal,debt:d.principal,cff:d.principal});add(d.creditorId,{cash:-d.principal,otherAssets:d.principal,cff:-d.principal});
  } else if (type === 'debtRestructure') {
    const d = result.detail;
    const reduction = round(d.cashRepayment+d.haircut+d.debtToEquity);
    add(d.debtorId, { cash:-d.cashRepayment, debt:-reduction, shareCapital:d.debtToEquity, retainedEarnings:d.haircut, cff:-d.cashRepayment });
    if (d.creditorId && league.teams.some(t=>t.id===d.creditorId)) {
      add(d.creditorId, { cash:d.cashRepayment, otherAssets:-reduction, investments:d.debtToEquity, retainedEarnings:-d.haircut, cff:d.cashRepayment });
    }
  } else if (type === 'liquidateCompany') {
    const id = result.record.companyId, team = balanceTeam(league,id), old=clone(team.balance), rec=result.record;
    // Route rights owned by a liquidated enterprise are released; stale ownership must not survive exit.
    for (const [routeId, ownerId] of Object.entries(league._transactionRouteRights || {})) {
      if (ownerId === id) {
        delete league._transactionRouteRights[routeId];
        delete league._transactionRouteRightBooks[routeId];
      }
    }
    const paidByClass=Object.fromEntries(['secured','employee','tax','ordinary','subordinated'].map(k=>[k,round((rec.allocations||[]).filter(a=>a.claimClass===k).reduce((n,a)=>n+a.paid,0))]));
    const operatingPaid=round(paidByClass.employee+paidByClass.tax+paidByClass.ordinary);
    const financingPaid=round(paidByClass.secured+paidByClass.subordinated+rec.remainingForShareholders);
    const gain=round(rec.assetDisposalGain), creditorGain=round(rec.creditorLoss);
    const delta={cash:-old.cash,accountsReceivable:-old.accountsReceivable,inventory:-old.inventory,prepayments:-old.prepayments,fixedAssetsGross:-old.fixedAssetsGross,accumulatedDepreciation:-old.accumulatedDepreciation,investments:-old.investments,otherAssets:-old.otherAssets,accountsPayable:-old.accountsPayable,accruedLiabilities:-old.accruedLiabilities,taxPayable:-old.taxPayable,debt:-old.debt,otherLiabilities:-old.otherLiabilities,shareCapital:-old.shareCapital,retainedEarnings:-old.retainedEarnings,otherEquity:-old.otherEquity,nonOperatingIncome:Math.max(0,gain)+creditorGain,nonOperatingExpense:Math.max(0,-gain)+rec.administrationFees,cfo:-rec.administrationFees-operatingPaid,cfi:rec.assetProceeds,cff:-financingPaid};
    applyTeamDelta(league,id,delta); team.status='exited'; team.crisisPhase='exited'; team.vehicles=[];
    const row = league.history.at(-1).rows.find(r=>r.teamId===id); if(row) row.exited=true;
    // Reflect internal creditor or shareholder cash movements in any other participating group company.
    for(const t of league.teams){if(t.id===id)continue;const b=beforeState.companies[t.id],a=afterState.companies[t.id];if(!b||!a)continue;const cash=round(a.cash-b.cash),assets=round(a.totalAssets-b.totalAssets),liabs=round(a.totalLiabilities-b.totalLiabilities),invest=round(a.investments-b.investments),ar=round(a.receivables-b.receivables);if(Math.abs(cash)+Math.abs(assets)+Math.abs(liabs)+Math.abs(invest)+Math.abs(ar)<0.005)continue;const debtBefore=sum(Object.values(beforeState.debts).filter(x=>x.debtorId===t.id&&x.status==='active'),x=>x.principal),debtAfter=sum(Object.values(afterState.debts).filter(x=>x.debtorId===t.id&&x.status==='active'),x=>x.principal),debtDelta=round(debtAfter-debtBefore),equityDelta=round(assets-liabs);const receipts=afterState.ledger.journals.filter(j=>j.id.startsWith(`${rec.id}:`)&&j.entries.some(e=>e.teamId===t.id));const investingCash=round(receipts.filter(j=>j.memo==='股东清算剩余分配及投资核销'||(j.memo==='清算债权人收款及损失确认'&&j.entries.some(e=>e.account==='LoanReceivable'))).flatMap(j=>j.entries).filter(e=>e.teamId===t.id&&e.account==='Cash').reduce((n,e)=>n+(e.side==='debit'?e.amount:-e.amount),0));const gain=round(receipts.flatMap(j=>j.entries).filter(e=>e.teamId===t.id&&e.account==='LiquidationDistributionGain').reduce((n,e)=>n+e.amount,0)),loss=round(receipts.flatMap(j=>j.entries).filter(e=>e.teamId===t.id&&e.account==='InvestmentDisposalLoss').reduce((n,e)=>n+e.amount,0));applyTeamDelta(league,t.id,{cash,investments:invest,accountsReceivable:ar,debt:debtDelta,otherLiabilities:round(liabs-debtDelta),otherAssets:round(assets-cash-invest-ar),retainedEarnings:equityDelta,nonOperatingIncome:gain,nonOperatingExpense:loss,cfo:round(cash-investingCash),cfi:investingCash});}
  }
  for (const [id,d] of Object.entries(deltas)) if (id !== 'BANK' && id !== 'RESCUE_FUND' && league.teams.some(t=>t.id===id)) applyTeamDelta(league,id,d);
  return { capitalState: afterState, detail: clone(detail), deltas };
}
function syncContractCapTablesFromCapital(cap, existing = {}) {
  const tables = clone(existing || {});
  for (const [companyId, table] of Object.entries(cap.capTables || {})) {
    tables[companyId] = {
      companyId,
      holders: table.holders.map(h => ({ teamId: h.holderId, sharesPct: h.sharesPct })),
      revision: table.revision || 1,
      history: clone(table.history || [])
    };
  }
  return tables;
}
function syncCapitalCapTablesFromContracts(cap, tables = {}) {
  const next = clone(cap);
  for (const [companyId, table] of Object.entries(tables || {})) {
    if (!next.capTables[companyId]) continue;
    next.capTables[companyId] = {
      companyId,
      holders: table.holders.map(h => ({ holderId: h.teamId, sharesPct: h.sharesPct })),
      revision: table.revision || next.capTables[companyId].revision || 1,
      history: clone(table.history || [])
    };
  }
  return next;
}
function validateJointSource(contract, input, league, periodId, txState) {
  const businessId = contract.terms.businessId;
  const revenueTeamId = input.recognizedByTeamId;
  const costTeamId = input.costRecognizedByTeamId || revenueTeamId;
  if (costTeamId !== revenueTeamId) fail('JOINT_COST_SOURCE_UNSUPPORTED', '本版本联营收入与成本必须来自同一企业的同一业务结算');
  if (!contract.terms.partners.some(p => p.teamId === revenueTeamId)) fail('JOINT_SOURCE_TEAM_INVALID', '市场结算来源企业必须是联营合同当事方');
  const expectedId = `${periodId}:${revenueTeamId}:${businessId}`;
  if (input.sourceSettlementId !== expectedId) fail('JOINT_SOURCE_SETTLEMENT_INVALID', '联营必须引用本季度真实业务结算编号', { expected: expectedId, actual: input.sourceSettlementId });
  const row = league.history.at(-1)?.rows.find(r => r.teamId === revenueTeamId);
  const business = row?.byBusiness?.find(x => x.id === businessId);
  if (!business) fail('JOINT_SOURCE_SETTLEMENT_NOT_FOUND', '未找到联营来源企业本季度该业务的结算记录', { revenueTeamId, businessId, periodId });
  if (Math.abs(round(input.grossRevenue) - round(business.revenueWan)) > 0.01 || Math.abs(round(input.directCost) - round(business.costWan)) > 0.01) {
    fail('JOINT_SOURCE_AMOUNT_MISMATCH', '联营分配金额必须与来源业务本季度已确认收入和成本一致', { sourceRevenue: business.revenueWan, suppliedRevenue: input.grossRevenue, sourceCost: business.costWan, suppliedCost: input.directCost });
  }
  const used = (txState.settlementHistory || []).some(h => (h.results || []).some(r => r.kind === 'contract' && r.settlement?.sourceSettlementId === expectedId));
  if (used) fail('JOINT_SOURCE_ALREADY_ALLOCATED', '该业务来源结算已完成联营分配', { sourceSettlementId: expectedId });
}

function internalPrincipal(cap,id){return sum(Object.values(cap.debts||{}).filter(d=>d.debtorId===id&&d.debtKind==='intercompany-demand'),d=>d.principal);}
function syncCapitalState(cap, league) {
  const n = clone(cap);
  for (const t of league.teams) {
    const c=n.companies[t.id]; if(!c) continue;
    c.cash=t.balance.cash; c.totalAssets=t.balance.totalAssets; c.totalLiabilities=t.balance.totalLiabilities;
    c.investments=t.balance.investments; c.receivables=t.balance.accountsReceivable; c.status=t.status==='exited'?'liquidated':'active';
  }
  const bank=n.companies.BANK;
  if(bank){
    for(const t of league.teams){const id=`BANK-DEBT-${t.id}`,principal=round(t.balance.debt-VF.outstanding(t)-internalPrincipal(n,t.id)); if(principal>0){if(n.debts[id]){n.debts[id].principal=principal;n.debts[id].status='active';}else n.debts[id]={id,debtorId:t.id,creditorId:'BANK',principal,rate:round((league.config.annualInterestRate||0)*100),maturityPeriod:`Y${league.config.years}Q4`,status:'active',history:[]};}else if(n.debts[id]){n.debts[id].principal=0;n.debts[id].status='restructured_settled';}}
    bank.loansReceivable=sum(Object.values(n.debts).filter(d=>d.creditorId==='BANK'&&d.status==='active'),d=>d.principal); bank.totalAssets=round(bank.cash+bank.loansReceivable+bank.investments+bank.receivables);
  }
  if(league.config.vehicleFinancePolicy){
    const creditor=n.companies[VF.CREDITOR]||{id:VF.CREDITOR,name:'模拟车辆融资机构',cash:0,totalLiabilities:0,investments:0,investmentsIn:{},receivables:0,status:'active'};
    for(const t of league.teams)for(const l of VF.loans(t))n.debts[l.id]={id:l.id,debtorId:t.id,creditorId:VF.CREDITOR,...(l.kind==='lease'?{debtKind:'lease'}:{}),principal:l.balanceWan,rate:round(l.annualRate*100),maturityPeriod:normalizePeriod(Math.min(40,l.originPeriod+l.term)),status:l.balanceWan?'active':'restructured_settled',history:[]};
    creditor.loansReceivable=sum(league.teams,t=>VF.outstanding(t));creditor.totalAssets=round(creditor.cash+creditor.loansReceivable);n.companies[VF.CREDITOR]=creditor;
  }
  const vehicleIds=new Set();
  for(const t of league.teams){let vehicleBook=0;for(const v of t.vehicles){const id=`VEHICLE:${t.id}:${v.id}`;vehicleIds.add(id);const row=n.assets[id]||{id,ownerId:t.id,kind:'vehicle',status:'active',encumbered:false,activeContractIds:[]};row.ownerId=t.id;row.bookValue=round(Math.max(0,v.gross-v.dep));row.status='active';if(league.config.vehicleFinancePolicy){const financeEncumbered=VF.secured(t,v.id);row.encumbered=financeEncumbered||(row.encumbered&&!row.vehicleFinanceEncumbered);row.vehicleFinanceEncumbered=financeEncumbered;}row.vehicleProfile=vehicleProfile(v);n.assets[id]=row;vehicleBook+=row.bookValue;}const routeBook=sum(Object.values(n.assets).filter(a=>a.kind==='route_right'&&a.ownerId===t.id&&a.status==='active'),a=>a.bookValue);const residual=round(Math.max(0,t.balance.totalAssets-t.balance.cash-t.balance.accountsReceivable-t.balance.investments-vehicleBook-routeBook));const otherId=`OTHER:${t.id}`;if(residual>0){const row=n.assets[otherId]||{id:otherId,ownerId:t.id,kind:'other',status:'active',encumbered:false,activeContractIds:[]};row.ownerId=t.id;row.bookValue=residual;row.status='active';n.assets[otherId]=row;}else if(n.assets[otherId]){n.assets[otherId].status='disposed';n.assets[otherId].bookValue=0;}}
  for(const [id,a] of Object.entries(n.assets)) if(a.kind==='vehicle'&&!vehicleIds.has(id)&&a.status==='active') a.status='disposed';
  return n;
}
function syncCrisisTeam(prior, leagueTeam, year) {
  const b=leagueTeam.balance;
  const t=Crisis.createTeam({id:leagueTeam.id,seasonYears:prior?.seasonYears??8,cash:b.cash,asset:Math.max(0,b.totalAssets-b.cash),debt:b.debt,assets:Object.fromEntries(Crisis.BIZ.map(k=>[k,0])),originalOwnership:prior?.originalOwnership??1,scorePenalty:prior?.scorePenalty??0,rescueCount:prior?.rescueCount??0,lastRescueYear:prior?.lastRescueYear??0,ordinaryEquity:prior?.ordinaryEquity??0});
  if(prior){for(const k of ['protectedYears','lastClosedYear','lastHaircutYear','phase','audit','exit','teamRole']) t[k]=clone(prior[k]);}
  t.lastClosedYear=year-1;
  if(prior?.phase==='review' && t.phase!=='exited') t.phase='review';
  return t;
}
function applyCrisisAction(s, league, action, periodId) {
  const year=yearOf(periodId), team=balanceTeam(league,action.teamId), prior=s.crisisTeams[action.teamId];
  DebtGuard.crisisDebt(action.teamId,action.type,action.input,s.capitalState.debts);
  const crisisTeam=syncCrisisTeam(prior,team,year);if(s.capitalState.debts[action.input.debtId]?.debtKind==='intercompany-demand')fail('INTERNAL_LOAN_CRISIS_UNSUPPORTED','企业间借款请使用资本现金偿还流程');if(s.capitalState.debts[action.input.debtId]?.creditorId===VF.CREDITOR)fail('VEHICLE_FINANCE_RESTRUCTURE_UNSUPPORTED','车辆融资债务暂不支持重整');
  if(action.type==='repay'){
    const id=action.input.id; const debtId=action.input.debtId||`BANK-DEBT-${action.teamId}`;
    const before=clone(s.capitalState);
    const r=Capital.executeDebtRestructure(s.capitalState,{...action.input,id,debtId,cashRepayment:action.input.amount,haircut:0,debtToEquity:0,periodId,resolutionId:action.input.resolutionId,creditorConsent:true,hostApproved:true});
    const c=Crisis.reduce(crisisTeam,{year,id:`${id}:crisis`,type:'repay',amount:action.input.amount});
    applyCapitalResult(s,league,'debtRestructure',before,r); captureCapitalJournals(s,before,r.state,periodId); s.capitalState=r.state;
    s.crisisTeams[action.teamId]=Crisis.closeYear(c,{year,id:`${id}:close`,cash:team.balance.cash,asset:Math.max(0,team.balance.totalAssets-team.balance.cash),debt:team.balance.debt,assets:Object.fromEntries(Crisis.BIZ.map(k=>[k,0]))});
  } else if(action.type==='haircut' || action.type==='convert'){
    const id=action.input.id,debtId=action.input.debtId||`BANK-DEBT-${action.teamId}`;
    const before=clone(s.capitalState);
    const r=Capital.executeDebtRestructure(s.capitalState,{...action.input,id,debtId,cashRepayment:0,haircut:action.type==='haircut'?action.input.amount:0,debtToEquity:action.type==='convert'?action.input.amount:0,periodId,resolutionId:action.input.resolutionId,creditorConsent:true,hostApproved:true});
    const c=Crisis.reduce(crisisTeam,{year,id:`${id}:crisis`,type:action.type==='haircut'?'haircut':'convert',amount:action.input.amount,approved:true,creditorConsent:true});
    applyCapitalResult(s,league,'debtRestructure',before,r); captureCapitalJournals(s,before,r.state,periodId); s.capitalState=r.state;
    s.crisisTeams[action.teamId]=Crisis.closeYear(c,{year,id:`${id}:close`,cash:team.balance.cash,asset:Math.max(0,team.balance.totalAssets-team.balance.cash),debt:team.balance.debt,assets:Object.fromEntries(Crisis.BIZ.map(k=>[k,0]))});
  } else if(action.type==='rescue'){
    const id=action.input.id,amount=action.input.amount;
    const before=clone(s.capitalState);
    const r=Capital.capitalIncrease(s.capitalState,{id,companyId:action.teamId,investorId:'RESCUE_FUND',amount,preMoneyValuation:action.input.preMoneyValuation,resolutionId:action.input.resolutionId,periodId});
    const temp=clone(crisisTeam); temp.cash=round(temp.cash-amount); temp.phase='protection';
    const c=Crisis.reduce(temp,{year,id:`${id}:crisis`,type:'rescue',amount,approved:true});
    applyCapitalResult(s,league,'capitalIncrease',before,r); captureCapitalJournals(s,before,r.state,periodId); s.capitalState=r.state;
    s.crisisTeams[action.teamId]=Crisis.closeYear(c,{year,id:`${id}:close`,cash:team.balance.cash,asset:Math.max(0,team.balance.totalAssets-team.balance.cash),debt:team.balance.debt,assets:Object.fromEntries(Crisis.BIZ.map(k=>[k,0]))});
  }
}
function settle(sInput, leagueInput, decisions, event) {
  const s=ensure(sInput,leagueInput), periodId=currentPeriod(leagueInput);
  if(s.pending.periodId && s.pending.periodId!==periodId) fail('TRANSACTION_PERIOD_STALE','待处理交易季度与当前结算季度不一致',{pending:s.pending.periodId,current:periodId});
  // Only bank principal earns bank interest. Persisted loan subledger is verified before each close.
  for(const t of leagueInput.teams)if(round(t.internalLoanPrincipalWan||0)!==internalPrincipal(s.capitalState,t.id))fail('INTERNAL_LOAN_OPENING_MISMATCH','企业间借款期初底稿不符');
  const league=LRun(leagueInput,decisions,event);
  const stagedContracts=clone(s.pending.contractSettlements), stagedCapital=clone(s.pending.capitalActions), stagedCrisis=clone(s.pending.crisisActions);
  const journals=[],results=[],contractJournalRefs=[],operationJournalRefs=[];
  const operatingJournals=[];
  for(const row of league.history.at(-1).rows){
    const opening=balanceTeam(leagueInput,row.teamId).balance;
    const op=require('./operating-journals').buildOperatingJournals(opening,row,periodId);
    operatingJournals.push(...op.journals);row.operatingJournalSummary=op.summary;
  }
  if(operatingJournals.length) journalBatch(s,operatingJournals,periodId);
  // Teaching accrual: pay older interest first, never capitalize arrears or stop the season solely for unpaid interest.
  for(const d of Object.values(s.capitalState.debts).sort((a,b)=>a.id.localeCompare(b.id)))if(d.debtKind==='intercompany-demand'&&(d.principal>0||(d.interestArrearsWan||0)>0)){
    const borrower=balanceTeam(league,d.debtorId),lender=balanceTeam(league,d.creditorId),interest=round(d.principal*d.rate/400),openingArrears=d.interestArrearsWan||0;
    if(borrower.status==='exited'||lender.status==='exited')fail('INTERNAL_LOAN_EXITED_PARTY','未结清借款不得涉及退出企业');
    if(!Number.isFinite(openingArrears)||openingArrears<0)fail('INTERNAL_LOAN_ARREARS_INVALID','欠息底稿非法');
    if(d.interestHistory.some(h=>h.periodId===periodId))fail('INTERNAL_LOAN_INTEREST_DUPLICATE','重复计息');
    const paid=round(Math.min(Math.max(0,borrower.balance.cash),round(openingArrears+interest))),closingArrears=round(openingArrears+interest-paid);
    d.interestHistory.push({periodId,openingPrincipal:d.principal,interest,openingArrears,paid,closingArrears});d.interestArrearsWan=closingArrears;
    const e=(teamId,account,side,amount)=>({teamId,account,side,amount});
    if(interest){applyTeamDelta(league,d.debtorId,{otherLiabilities:interest,interestExpense:interest});applyTeamDelta(league,d.creditorId,{otherAssets:interest,nonOperatingIncome:interest});
      journalBatch(s,[{id:`IL:${d.id}:${periodId}:accrue:debtor`,entries:[e(d.debtorId,'InterestExpense','debit',interest),e(d.debtorId,'IntercompanyInterestPayable','credit',interest)]},{id:`IL:${d.id}:${periodId}:accrue:creditor`,entries:[e(d.creditorId,'IntercompanyInterestReceivable','debit',interest),e(d.creditorId,'IntercompanyInterestIncome','credit',interest)]}],periodId);}
    if(paid){applyTeamDelta(league,d.debtorId,{cash:-paid,otherLiabilities:-paid,cfo:-paid});applyTeamDelta(league,d.creditorId,{cash:paid,otherAssets:-paid,cfo:paid});
      journalBatch(s,[{id:`IL:${d.id}:${periodId}:pay:debtor`,entries:[e(d.debtorId,'IntercompanyInterestPayable','debit',paid),e(d.debtorId,'Cash','credit',paid)]},{id:`IL:${d.id}:${periodId}:pay:creditor`,entries:[e(d.creditorId,'Cash','debit',paid),e(d.creditorId,'IntercompanyInterestReceivable','credit',paid)]}],periodId);}
  }
  s.capitalState=syncCapitalState(s.capitalState,league);
  league._transactionCapTables=clone(s.capTables||{}); league._transactionRouteRights=clone(s.routeRights||{}); league._transactionRouteRightBooks=clone(s.routeRightBooks||{});
  for(const staged of stagedContracts){
    const contract=s.contracts[staged.contractId]; if(!contract) fail('CONTRACT_NOT_FOUND','待结算合同不存在',{id:staged.contractId});
    require('./named-tender-v5').assertSeparate(contract,league.config.namedTenderPolicy);
    // External customers are valid counterparties; only internal team IDs require enterprise status checks.
    const parties=[contract.proposerId,contract.counterpartyId].filter(id=>league.teams.some(t=>t.id===id));
    for(const id of parties){const t=balanceTeam(league,id);if(t.status==='exited')fail('CONTRACT_EXITED_PARTY','退出企业不能履行普通合同',{teamId:id,contractId:contract.id});}
    if(contract.type==='vehicle_lease'){
      const seller=balanceTeam(league,contract.terms.lessorTeamId);if(VF.secured(seller,contract.terms.vehicleId))fail('VEHICLE_FINANCE_ENCUMBERED','融资车辆尚未清偿');
      if(!seller.vehicles.some(v=>v.id===contract.terms.vehicleId)) fail('LEASE_VEHICLE_NOT_OWNED','出租方未持有合同车辆',{vehicleId:contract.terms.vehicleId});
      const asset=s.capitalState.assets[`VEHICLE:${contract.terms.lessorTeamId}:${contract.terms.vehicleId}`];
      if(asset?.activeContractIds?.length) fail('VEHICLE_ALREADY_LEASED','车辆已有有效租赁合同，不得重复出租',{vehicleId:contract.terms.vehicleId,activeContractIds:asset.activeContractIds});
    }
    const settlementInput = { ...clone(staged.input), periodId };
    if (contract.type === 'vehicle_sale') {
      const seller = balanceTeam(league, contract.terms.sellerTeamId);if(VF.secured(seller,contract.terms.vehicleId))fail('VEHICLE_FINANCE_ENCUMBERED','融资车辆尚未清偿');
      if(VF.secured(seller,contract.terms.vehicleId))fail('VEHICLE_FINANCE_ENCUMBERED','融资车辆尚未清偿');
      const vehicle = seller.vehicles.find(v => v.id === contract.terms.vehicleId);
      if (!vehicle) fail('VEHICLE_NOT_OWNED', '卖方不拥有合同车辆', { vehicleId: contract.terms.vehicleId, sellerTeamId: contract.terms.sellerTeamId });
      const asset = s.capitalState.assets[`VEHICLE:${contract.terms.sellerTeamId}:${contract.terms.vehicleId}`];
      if (asset?.activeContractIds?.length) fail('VEHICLE_ENCUMBERED', '车辆存在有效租赁合同，不得出售', { vehicleId: contract.terms.vehicleId, activeContractIds: asset.activeContractIds });
      settlementInput.assetBookValue = round(vehicle.gross - vehicle.dep);
      settlementInput.vehicleGross = vehicle.gross; settlementInput.vehicleDep = vehicle.dep;
      settlementInput.groupAssetBasis = {gross:vehicle.gross,dep:vehicle.dep,model:vehicle.type,component:!!vehicle.batteryAsset};
    } else if (contract.type === 'route_right_transfer') {
      settlementInput.assetBookValue = league._transactionRouteRightBooks[contract.terms.routeId] ?? contract.terms.bookValue;
    } else if (contract.type === 'joint_operation') {
      validateJointSource(contract, settlementInput, league, periodId, s);
    }
    const r=Contracts.settlementFor(contract,settlementInput);
    if(settlementInput.groupAssetBasis){r.settlement.groupAssetBasis=settlementInput.groupAssetBasis;r.contract.settlementHistory.at(-1).groupAssetBasis=settlementInput.groupAssetBasis;}
    const deltas=contractDeltas(contract,r.settlement,settlementInput,league);
    for(const [id,d] of Object.entries(deltas)) applyTeamDelta(league,id,d);
    if (contract.type === 'route_right_transfer') {
      const routeAsset = s.capitalState.assets[`ROUTE:${contract.terms.routeId}`];
      if (!routeAsset || routeAsset.ownerId !== contract.terms.sellerTeamId || routeAsset.status !== 'active') fail('ROUTE_RIGHT_ASSET_REGISTRY_MISMATCH', '线路经营权资产台账与权属登记不一致', { routeId: contract.terms.routeId });
      routeAsset.ownerId = contract.terms.buyerTeamId;
      routeAsset.bookValue = round(contract.terms.price);
      routeAsset.history = [...(routeAsset.history || []), { periodId, contractId: contract.id, from: contract.terms.sellerTeamId, to: contract.terms.buyerTeamId, oldBookValue: settlementInput.assetBookValue, newBookValue: round(contract.terms.price) }];
    }
    const normalizedJournals=r.journals.map(j=>{
      const scale=contract.type==='customer_service'?10000:1;
      const entries=j.entries.flatMap(e=>{
        if(contract.type==='vehicle_sale'&&e.account==='VehicleAsset'){
          if(e.teamId===contract.terms.sellerTeamId&&e.side==='credit')return [{...e,account:'FixedAssets',amount:settlementInput.vehicleGross},...(settlementInput.vehicleDep>0?[{...e,account:'AccumulatedDepreciation',side:'debit',amount:settlementInput.vehicleDep}]:[])];
          return [{...e,account:'FixedAssets'}];
        }
        return [{...e,amount:round(e.amount/scale)}];
      });
      // A fully depreciated vehicle has no net asset credit in the contract journal,
      // but its original cost and accumulated depreciation must still be cleared.
      if(contract.type==='vehicle_sale'&&j.id.endsWith(':seller')&&settlementInput.assetBookValue===0&&settlementInput.vehicleGross>0&&!j.entries.some(e=>e.account==='VehicleAsset')){
        const teamId=contract.terms.sellerTeamId;
        entries.push({teamId,account:'FixedAssets',side:'credit',amount:settlementInput.vehicleGross},{teamId,account:'AccumulatedDepreciation',side:'debit',amount:settlementInput.vehicleDep});
      }
      return {...j,entries};
    });
    journals.push(...normalizedJournals); contractJournalRefs.push({contractId:staged.contractId,journalIds:normalizedJournals.filter(j=>j.entries.filter(e=>e.amount>0).length>=2).map(j=>j.id)}); s.contracts[staged.contractId]=r.contract;
    results.push({kind:'contract',contractId:staged.contractId,settlement:r.settlement});
  }
  for(const a of Object.values(s.capitalState.assets)){if(a.kind==='vehicle'){a.activeContractIds=Object.values(s.contracts).filter(c=>c.type==='vehicle_lease'&&c.status==='active'&&c.terms.vehicleId===a.id.split(':').slice(2).join(':')).map(c=>c.id);}}
  // Contract equity transfers update the contract-side cap table. Bring those changes into
  // the capital engine before applying any capital action in this same atomic quarter.
  s.capitalState=syncCapitalCapTablesFromContracts(s.capitalState,league._transactionCapTables);
  for(const staged of stagedCapital){
    const before=clone(s.capitalState),journalStart=s.ledger.journals.length; let r;
    if(staged.type==='capitalIncrease') r=Capital.capitalIncrease(s.capitalState,staged.input);
    else if(staged.type==='transferShares') r=Capital.transferShares(s.capitalState,staged.input);
    else if(staged.type==='acquireShares') r=Capital.acquireShares(s.capitalState,staged.input);
    else if(staged.type==='acquireAsset') r=Capital.acquireAsset(s.capitalState,staged.input);
    else if(staged.type==='intercompanyLoan'){
      const i=staged.input,t=balanceTeam(league,i.debtorId);if(!Number.isFinite(i.principal)||t.balance.debt+i.principal>league.config.creditLimitWan)fail('INTERNAL_LOAN_CREDIT_LIMIT','借款超过授信');r=Capital.issueIntercompanyLoan(s.capitalState,i);
    }
    else if(staged.type==='debtRestructure'){
      const debt=s.capitalState.debts[staged.input.debtId];
      DebtGuard.restructureTerms(debt,staged.input);
      if(debt?.creditorId===VF.CREDITOR){
        const i=staged.input;
        // Approved cash payoff after the scheduled quarterly installment. Partial payoff keeps term and rate.
        if(debt.status!=='active'||!Number.isFinite(i.cashRepayment)||i.cashRepayment<=0||round(i.cashRepayment)!==i.cashRepayment||i.cashRepayment>debt.principal||(i.haircut??0)!==0||(i.debtToEquity??0)!==0||i.newRate!==undefined||i.newMaturityPeriod!==undefined)fail('VEHICLE_FINANCE_RESTRUCTURE_UNSUPPORTED','车辆融资仅支持季度计划还款后的现金提前清偿，不支持修改期限利率及减免');
        const t=balanceTeam(league,debt.debtorId),loan=VF.loans(t).find(x=>x.id===debt.id);
        if(!loan||loan.balanceWan!==debt.principal||!t.vehicles.some(v=>v.id===loan.vehicleId))fail('VEHICLE_FINANCE_PAYOFF_BASIS','车辆融资提前清偿底稿不一致');
        r=Capital.executeDebtRestructure(s.capitalState,i);
        VF.payoff(t,loan.id,i.cashRepayment,league.period,i.id);
        const row=ensureHistoryRow(league,t.id);
        if(row.vehicleFinance){row.vehicleFinance.earlyPayoffWan=round((row.vehicleFinance.earlyPayoffWan||0)+i.cashRepayment);if(loan.kind==='lease')Object.assign(row.vehicleFinance,VF.leaseDisclosure(t));}
      }else r=Capital.executeDebtRestructure(s.capitalState,staged.input);
    }
    else if(staged.type==='liquidateCompany') {
      const Bridge=require('./crisis-bridge'),input=clone(staged.input),teamId=input.companyId;if(VF.outstanding(balanceTeam(league,teamId)))fail('VEHICLE_FINANCE_LIQUIDATION_UNSUPPORTED','存在未清偿车辆融资');
      if(Object.values(s.capitalState.debts).some(d=>d.debtKind==='intercompany-demand'&&(d.principal>0||(d.interestArrearsWan||0)>0)&&(d.debtorId===teamId||d.creditorId===teamId)))fail('INTERNAL_LOAN_LIQUIDATION_UNSUPPORTED','清算前必须清偿或收回企业间借款');
      const review=Bridge.buildExitContractReview({contracts:Object.values(s.contracts),teamId,reviewedContractIds:input.reviewedContractIds||[],confirmedClaims:input.confirmedClaims||[]});
      if(!review.contractClaimsConfirmed) fail('EXIT_CONTRACT_REVIEW_INCOMPLETE','清算前必须核查全部存续合同',{unreviewed:review.unreviewedContractIds});
      for(const c of Object.values(s.contracts)){const involved=c.proposerId===teamId||c.counterpartyId===teamId||[c.terms.providerTeamId,c.terms.lessorTeamId,c.terms.lesseeTeamId,c.terms.sellerTeamId,c.terms.buyerTeamId,...(c.terms.partners||[]).map(x=>x.teamId)].includes(teamId);if(involved&&['active','defaulted'].includes(c.status))s.contracts[c.id]=Contracts.terminateContract(c,'host','企业清算，停止新增履约');}
      const company=s.capitalState.companies[teamId],b=balanceTeam(league,teamId).balance;
      if(input.assetBookValue===undefined) input.assetBookValue=round(company.totalAssets-company.cash);
      if(!input.claims){const rows=[['secured','BANK',b.debt],['employee','EMPLOYEES',b.accruedLiabilities],['tax','TAX',b.taxPayable],['ordinary','SUPPLIER',b.accountsPayable],['subordinated','OTHER',b.otherLiabilities]];input.claims=rows.filter(x=>x[2]>0).map((x,i)=>({id:`${input.id}-CLAIM-${i+1}`,claimClass:x[0],creditorId:x[1],amount:round(x[2])}));}
      input.claimsReconciled=true;input.contractClaimsConfirmed=true;
      r=Capital.liquidateCompany(s.capitalState,input);
    }
    else fail('CAPITAL_ACTION_UNSUPPORTED','资本交易类型不支持');
    let vehicleDisposal=null;
    if(staged.type==='acquireAsset'&&before.assets[r.deal.assetId]?.kind==='vehicle'){
      const d=r.deal,v=balanceTeam(league,d.sellerId).vehicles.find(v=>v.id===d.assetId.replace(`VEHICLE:${d.sellerId}:`,''));
      if(v)vehicleDisposal={sellerId:d.sellerId,buyerId:d.buyerId,gross:v.gross,dep:v.dep};
    }
    const liquidation=staged.type==='liquidateCompany'?{opening:clone(balanceTeam(league,r.record.companyId).balance),record:r.record}:null;
    const effect=applyCapitalResult(s,league,staged.type,before,r); captureCapitalJournals(s,before,r.state,periodId,vehicleDisposal,liquidation); s.capitalState=r.state;
    if(liquidation){const id=liquidation.record.companyId;s.crisisTeams[id]=require('./crisis-exit-projection-v5').project(s.crisisTeams[id],liquidation.record,liquidation.opening,balanceTeam(league,id).balance);}
    GroupFinance.capture(s,league,before,r.state,staged,periodId);
    s.capTables = syncContractCapTablesFromCapital(s.capitalState, s.capTables);
    league._transactionCapTables = clone(s.capTables);
    operationJournalRefs.push({kind:'capital',id:staged.input.id,type:staged.type,journalIds:s.ledger.journals.slice(journalStart).map(j=>j.id)});
    results.push({kind:'capital',type:staged.type,detail:effect.detail});
  }
  for(const action of stagedCrisis){const journalStart=s.ledger.journals.length;applyCrisisAction(s,league,action,periodId);operationJournalRefs.push({kind:'crisis',id:action.input.id,type:action.type,journalIds:s.ledger.journals.slice(journalStart).map(j=>j.id)});s.capTables=syncContractCapTablesFromCapital(s.capitalState,s.capTables);league._transactionCapTables=clone(s.capTables);results.push({kind:'crisis',teamId:action.teamId,type:action.type});}
  s.capTables=clone(league._transactionCapTables||s.capTables); s.routeRights=clone(league._transactionRouteRights||s.routeRights); s.routeRightBooks=clone(league._transactionRouteRightBooks||s.routeRightBooks);
  delete league._transactionCapTables; delete league._transactionRouteRights; delete league._transactionRouteRightBooks;
  // Post all contract journals as a single idempotent batch only after every operation validates.
  if(journals.length) journalBatch(s,journals,periodId);
  for(const t of league.teams){const n=internalPrincipal(s.capitalState,t.id);if(n||t.internalLoanPrincipalWan!==undefined)t.internalLoanPrincipalWan=n;}
  s.capitalState=syncCapitalState(s.capitalState,league);
  for(const a of Object.values(s.capitalState.assets)){if(a.kind==='vehicle'){a.activeContractIds=Object.values(s.contracts).filter(c=>c.type==='vehicle_lease'&&c.status==='active'&&c.terms.vehicleId===a.id.split(':').slice(2).join(':')).map(c=>c.id);}}
  if(periodId.endsWith('Q4')){const year=yearOf(periodId),acted=new Set(stagedCrisis.map(x=>x.teamId));for(const t of league.teams){if(t.status==='exited')continue;if(!acted.has(t.id)){const prior=s.crisisTeams[t.id],c=syncCrisisTeam(prior,t,year);s.crisisTeams[t.id]=Crisis.closeYear(c,{year,id:`YEAR-CLOSE-${t.id}-${year}`,cash:t.balance.cash,asset:Math.max(0,t.balance.totalAssets-t.balance.cash),debt:t.balance.debt,assets:Object.fromEntries(Crisis.BIZ.map(k=>[k,0]))});}t.crisisPhase=s.crisisTeams[t.id].phase;}}
  const closeAudit=require('./quarter-close-audit');
  const periodJournals=s.ledger.journals.filter(j=>j.periodId===periodId);
  const financialCloseAudit=league.history.at(-1).rows.map(row=>closeAudit.auditTeam({teamId:row.teamId,periodId,opening:balanceTeam(leagueInput,row.teamId).balance,row,journals:periodJournals}));
  // Do not certify unmapped capital/contract accounts or silently plug differences.
  // For pure operating quarters, a discrepancy is a regression and rejects the atomic settlement.
  if(!results.length&&financialCloseAudit.some(a=>a.status!=='reconciled'))fail('OPERATING_CLOSE_AUDIT_FAILED','经营季度期末对账失败',{audits:financialCloseAudit});
  for(const row of league.history.at(-1).rows)row.financialCloseAudit=financialCloseAudit.find(a=>a.teamId===row.teamId);
  for(const row of league.history.at(-1).rows){const m=row.managementMetrics;if(m?.businessCapitalReturn){const segment=require('./business-roic-v5');m.businessCapitalBridge=segment.postTransactionBridge(m.businessCapitalReturn,row.statements);m.businessContractAttribution=segment.contractAttribution({row,periodId,contracts:s.contracts,results,refs:contractJournalRefs,journals:periodJournals});m.businessJointAttribution=segment.jointAttribution({row,periodId,contracts:s.contracts,results,refs:contractJournalRefs,journals:periodJournals,settledRows:league.history.at(-1).rows});m.businessVehicleSaleAttribution=segment.vehicleSaleAttribution({row,periodId,results,refs:contractJournalRefs,journals:periodJournals,assignments:league.history.at(-1).assignments});}}
  s.cumulativeBook=require('./cumulative-ledger').append(s.cumulativeBook,leagueInput,league,s.ledger,periodId,financialCloseAudit);
  GroupFinance.close(s,league,periodId);
  s.pending={periodId:null,contractSettlements:[],capitalActions:[],crisisActions:[]};
  s.settlementHistory.push({periodId,contractJournalRefs,operationJournalRefs,results:clone(results),journalCount:journals.length,operatingJournalCount:operatingJournals.length,capitalOperationCount:stagedCapital.length,crisisOperationCount:stagedCrisis.length});
  s.audit.push({periodId,contractIds:stagedContracts.map(x=>x.contractId),capitalIds:stagedCapital.map(x=>x.input.id),crisisIds:stagedCrisis.map(x=>x.input.id)});
  return {league,transactions:s,results};
}
// Late binding avoids a module cycle: league itself does not import this module.
function LRun(league,decisions,event){return require('./league').runQuarter(league,decisions,event);}
module.exports={create,ensure,addContract,registerRouteRight,updateContract,stageContractSettlement,stageCapitalAction,stageCrisisAction,cancelPending,settle,createCapitalState,syncCapitalState,applyTeamDelta,syncContractCapTablesFromCapital,syncCapitalCapTablesFromContracts,validateJointSource,normalizePeriod};
