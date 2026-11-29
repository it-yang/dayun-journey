'use strict';

const { createLedger, postBatch, validateJournal } = require('./ledger');
const clone = (x) => structuredClone(x);
const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
function fail(code, message, details = {}) { throw Object.assign(new Error(message), { code, details }); }
function amount(v, name='amount', allowZero=true) {
  if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 1e12 || (!allowZero && v <= 0) || (allowZero && v < 0)) fail('CAPITAL_AMOUNT_INVALID', `${name}金额非法`, { name, value: v });
  return round(v);
}
function pct(v, name='percentage', allowZero=true) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < (allowZero ? 0 : Number.EPSILON) || v > 100) fail('CAPITAL_PERCENT_INVALID', `${name}比例必须在${allowZero ? '0' : '大于0'}至100之间`, { name, value: v });
  return v;
}
function requiredString(v, name) { if (typeof v !== 'string' || !v.trim()) fail('CAPITAL_FIELD_REQUIRED', `${name}不能为空`, { name }); return v.trim(); }
function uniqueBy(rows, key, code) { const seen = new Set(); for (const row of rows) { const v = requiredString(row[key], key); if (seen.has(v)) fail(code, `${key}重复`, { value: v }); seen.add(v); } }

const RESOLUTION_TYPES = Object.freeze(['capital_increase','share_transfer','share_acquisition','asset_acquisition','debt_restructure','liquidation']);
const CLAIM_CLASSES = Object.freeze(['secured','employee','tax','ordinary','subordinated']);
const DEFAULT_PRIORITY = Object.freeze(['secured','employee','tax','ordinary','subordinated']);

function normalizeCapTable(input) {
  if (!input || !input.companyId || !Array.isArray(input.holders) || input.holders.length === 0) fail('CAP_TABLE_INVALID', '股权结构缺少公司或股东');
  uniqueBy(input.holders, 'holderId', 'CAP_TABLE_HOLDER_DUPLICATE');
  const holders = input.holders.map(h => ({ holderId: requiredString(h.holderId, 'holderId'), sharesPct: pct(h.sharesPct, 'sharesPct', false) }));
  const total = round(holders.reduce((s,h)=>s+h.sharesPct,0));
  if (Math.abs(total - 100) > 0.000001) fail('CAP_TABLE_NOT_100', '股权比例合计必须为100%', { total });
  return { companyId: requiredString(input.companyId,'companyId'), holders, revision: Number.isInteger(input.revision) ? input.revision : 1, history: clone(input.history || []) };
}
function normalizeCompany(c) {
  const id = requiredString(c.id,'company.id');
  const cash=amount(c.cash ?? 0,'cash'), totalAssets=amount(c.totalAssets ?? c.cash ?? 0,'totalAssets');
  if(totalAssets+0.01<cash) fail('COMPANY_ASSETS_BELOW_CASH','企业总资产不能低于现金',{id,cash,totalAssets});
  const investmentsIn=clone(c.investmentsIn||{}); for(const [target,v] of Object.entries(investmentsIn)) investmentsIn[target]=amount(v,`investmentsIn.${target}`);
  if(Object.values(investmentsIn).reduce((a,v)=>a+v,0)>amount(c.investments??0,'investments')+0.01) fail('INVESTMENT_SUBLEDGER_EXCEEDS_TOTAL','分项目的长期股权投资超过投资总账',{id});
  return { id, name: c.name || id, cash, totalAssets, totalLiabilities: amount(c.totalLiabilities ?? 0,'totalLiabilities'), investments: amount(c.investments ?? 0,'investments'), investmentsIn, loansReceivable: amount(c.loansReceivable ?? 0,'loansReceivable'), receivables: amount(c.receivables ?? 0,'receivables'), status: c.status || 'active', annualRevenue: amount(c.annualRevenue ?? 0,'annualRevenue'), ebitda: Number.isFinite(c.ebitda) ? round(c.ebitda) : 0, netProfit: Number.isFinite(c.netProfit) ? round(c.netProfit) : 0 };
}
function createCapitalState({ companies=[], capTables=[], assets=[], debts=[] } = {}) {
  const companyRows = companies.map(normalizeCompany); uniqueBy(companyRows,'id','COMPANY_DUPLICATE');
  const tables = capTables.map(normalizeCapTable); uniqueBy(tables,'companyId','CAP_TABLE_DUPLICATE');
  const assetRows = assets.map(a => ({ id: requiredString(a.id,'asset.id'), ownerId: requiredString(a.ownerId,'asset.ownerId'), kind: requiredString(a.kind || 'other','asset.kind'), businessId: a.businessId || null, bookValue: amount(a.bookValue,'asset.bookValue'), status: a.status || 'active', encumbered: Boolean(a.encumbered), activeContractIds: clone(a.activeContractIds || []) })); uniqueBy(assetRows,'id','CAPITAL_ASSET_DUPLICATE');
  const debtRows = debts.map(d => ({ id: requiredString(d.id,'debt.id'), debtorId: requiredString(d.debtorId,'debt.debtorId'), creditorId: requiredString(d.creditorId,'debt.creditorId'), principal: amount(d.principal,'debt.principal',false), rate: amount(d.rate ?? 0,'debt.rate'), maturityPeriod: d.maturityPeriod || null, status: d.status || 'active', history: clone(d.history || []) })); uniqueBy(debtRows,'id','DEBT_DUPLICATE');
  for (const t of tables) if (!companyRows.some(c=>c.id===t.companyId)) fail('CAP_TABLE_COMPANY_UNKNOWN','股权表对应企业不存在',{companyId:t.companyId});
  for (const c of companyRows) for (const targetId of Object.keys(c.investmentsIn)) if (!companyRows.some(x=>x.id===targetId)) fail('INVESTMENT_TARGET_UNKNOWN','长期股权投资指向的企业不存在',{companyId:c.id,targetCompanyId:targetId});
  for (const a of assetRows) if (!companyRows.some(c=>c.id===a.ownerId)) fail('ASSET_OWNER_UNKNOWN','资产所有人不存在',{assetId:a.id,ownerId:a.ownerId});
  for (const d of debtRows) if (!companyRows.some(c=>c.id===d.debtorId) || !companyRows.some(c=>c.id===d.creditorId)) fail('DEBT_PARTY_UNKNOWN','债务双方必须在企业台账中',{debtId:d.id});
  const owed = new Map(), lent = new Map(); for (const d of debtRows) { owed.set(d.debtorId,round((owed.get(d.debtorId)||0)+d.principal)); lent.set(d.creditorId,round((lent.get(d.creditorId)||0)+d.principal)); }
  for (const [id,total] of owed) if (total > companyRows.find(c=>c.id===id).totalLiabilities + 0.01) fail('DEBT_REGISTER_EXCEEDS_LIABILITIES','债务登记本金超过债务人账面负债',{companyId:id,total});
  for (const [id,total] of lent) { const c=companyRows.find(x=>x.id===id); if (total > c.loansReceivable + 0.01) fail('DEBT_REGISTER_EXCEEDS_RECEIVABLE','债务登记本金超过债权人应收贷款',{companyId:id,total}); }
  return { schemaVersion: 1, companies: Object.fromEntries(companyRows.map(c=>[c.id,c])), capTables: Object.fromEntries(tables.map(t=>[t.companyId,t])), assets: Object.fromEntries(assetRows.map(a=>[a.id,a])), debts: Object.fromEntries(debtRows.map(d=>[d.id,d])), resolutions: {}, deals: [], liquidations: [], operations: [], operationIds: [], ledger: createLedger() };
}
function company(state,id) { const c=state.companies[id]; if(!c) fail('COMPANY_NOT_FOUND','企业不存在',{companyId:id}); if(c.status!=='active') fail('COMPANY_NOT_ACTIVE','企业非正常经营状态，禁止新增资本交易',{companyId:id,status:c.status}); return c; }
function capTable(state,id) { const t=state.capTables[id]; if(!t) fail('CAP_TABLE_NOT_FOUND','企业股权结构不存在',{companyId:id}); return t; }
function approvedResolution(state,id,companyId,type) {
  const r=state.resolutions[id];
  if(!r || r.companyId!==companyId || r.type!==type || r.status!=='approved') fail('RESOLUTION_NOT_APPROVED','交易缺少匹配且已通过的股东决议',{resolutionId:id,companyId,type});
  const table=capTable(state,companyId);
  if(r.createdRevision!==table.revision) fail('RESOLUTION_STALE','股权结构已变化，原股东决议失效，必须按最新股权结构重新表决',{resolutionId:id,createdRevision:r.createdRevision,currentRevision:table.revision});
  return r;
}
function assertNewOperation(state,id) { requiredString(id,'operationId'); if(state.operationIds.includes(id)) fail('CAPITAL_OPERATION_DUPLICATE','交易编号重复，拒绝重复执行',{id}); }
function addOperation(state,id,type,detail) {
  assertNewOperation(state,id);
  state.operationIds.push(id); state.operations.push({ id, type, detail: clone(detail) });
}
function post(state, id, periodId, memo, entries) {
  const journal = { id, periodId: periodId || 'Y1Q1', memo, entries };
  validateJournal(journal);
  state.ledger = postBatch(state.ledger,[journal]);
}
function entry(teamId,account,side,amt) { return { teamId, account, side, amount: round(amt) }; }
function applyDilution(tableInput, investorId, investment, preMoney, operationId) {
  const table=clone(tableInput), postMoney=preMoney+investment, factor=preMoney/postMoney, newPct=investment/postMoney*100;
  table.holders=table.holders.map(h=>({...h,sharesPct:round(h.sharesPct*factor)}));
  const holder=table.holders.find(h=>h.holderId===investorId);
  if(holder) holder.sharesPct=round(holder.sharesPct+newPct); else table.holders.push({holderId:investorId,sharesPct:round(newPct)});
  const gap=round(100-table.holders.reduce((s,h)=>s+h.sharesPct,0));
  table.holders.sort((a,b)=>a.holderId.localeCompare(b.holderId));
  table.holders.at(-1).sharesPct=round(table.holders.at(-1).sharesPct+gap);
  table.revision+=1; table.history.push({operationId,type:'dilution',investorId,investment,preMoneyValuation:preMoney,postMoneyValuation:postMoney,newSharesPct:round(newPct)});
  return { table: normalizeCapTable(table), newSharesPct: round(newPct), postMoneyValuation: round(postMoney) };
}

function proposeResolution(stateInput, input) {
  const s=clone(stateInput), id=requiredString(input.id,'resolution.id'), companyId=requiredString(input.companyId,'companyId');
  company(s,companyId); const table=capTable(s,companyId);
  if(s.resolutions[id]) fail('RESOLUTION_DUPLICATE','决议编号重复',{id});
  if(!RESOLUTION_TYPES.includes(input.type)) fail('RESOLUTION_TYPE_INVALID','决议类型不支持',{type:input.type});
  const quorumPct=pct(input.quorumPct ?? 50,'quorumPct'), approvalPct=pct(input.approvalPct ?? 50.01,'approvalPct',false);
  s.resolutions[id]={id,companyId,type:input.type,proposedBy:requiredString(input.proposedBy,'proposedBy'),details:clone(input.details||{}),quorumPct,approvalPct,status:'open',votes:{},createdRevision:table.revision,history:[{action:'proposed'}]};
  return s;
}
// An open resolution belongs to one shareholder register revision. Never mix voting weights across revisions.
function requireCurrentResolution(state,r) {
  const table=capTable(state,r.companyId);
  if(r.createdRevision!==table.revision) fail('RESOLUTION_STALE','股权结构已变化，原股东决议失效，必须按最新股权结构重新表决',{resolutionId:r.id,createdRevision:r.createdRevision,currentRevision:table.revision});
}
function castVote(stateInput,{resolutionId,holderId,vote}) {
  const s=clone(stateInput),r=s.resolutions[resolutionId]; if(!r||r.status!=='open') fail('RESOLUTION_NOT_OPEN','决议不存在或已关闭',{resolutionId});
  requireCurrentResolution(s,r);
  if(!['yes','no','abstain'].includes(vote)) fail('VOTE_INVALID','投票选项非法',{vote});
  const holder=capTable(s,r.companyId).holders.find(h=>h.holderId===holderId); if(!holder) fail('VOTER_NOT_SHAREHOLDER','投票人不是该企业股东',{holderId});
  if(r.votes[holderId]) fail('VOTE_DUPLICATE','同一股东不得重复投票',{holderId});
  r.votes[holderId]={vote,sharesPct:holder.sharesPct}; r.history.push({action:'vote',holderId,vote,sharesPct:holder.sharesPct});
  return s;
}
function closeResolution(stateInput,resolutionId) {
  const s=clone(stateInput),r=s.resolutions[resolutionId]; if(!r||r.status!=='open') fail('RESOLUTION_NOT_OPEN','决议不存在或已关闭',{resolutionId});
  requireCurrentResolution(s,r);
  const represented=round(Object.values(r.votes).reduce((a,v)=>a+v.sharesPct,0));
  const yes=round(Object.values(r.votes).filter(v=>v.vote==='yes').reduce((a,v)=>a+v.sharesPct,0));
  const no=round(Object.values(r.votes).filter(v=>v.vote==='no').reduce((a,v)=>a+v.sharesPct,0));
  const quorum=represented+1e-8>=r.quorumPct;
  const approvalBase=yes+no;
  const approval=approvalBase>0 && yes/approvalBase*100+1e-8>=r.approvalPct;
  r.status=quorum&&approval?'approved':'rejected'; r.result={representedPct:represented,yesPct:yes,noPct:no,abstainPct:round(represented-yes-no),quorumMet:quorum,approvalMet:approval}; r.history.push({action:'closed',status:r.status,result:clone(r.result)});
  return s;
}
function capitalIncrease(stateInput,{id,companyId,investorId,amount:investment,preMoneyValuation,periodId='Y1Q1',resolutionId}) {
  const s=clone(stateInput); assertNewOperation(s,id); const c=company(s,companyId),investor=company(s,investorId); if(companyId===investorId) fail('SELF_INVESTMENT_FORBIDDEN','企业不得向自身增资');
  approvedResolution(s,resolutionId,companyId,'capital_increase'); const amt=amount(investment,'investment',false),pre=amount(preMoneyValuation,'preMoneyValuation',false);
  if(investor.cash<amt) fail('INVESTOR_CASH_INSUFFICIENT','投资方现金不足',{cash:investor.cash,investment:amt});
  const diluted=applyDilution(capTable(s,companyId),investorId,amt,pre,id); s.capTables[companyId]=diluted.table;
  c.cash=round(c.cash+amt); c.totalAssets=round(c.totalAssets+amt); investor.cash=round(investor.cash-amt); investor.investments=round(investor.investments+amt); investor.investmentsIn[companyId]=round((investor.investmentsIn[companyId]||0)+amt);
  post(s,`${id}:capital-increase`,periodId,'企业增资扩股及投资方出资',[entry(companyId,'Cash','debit',amt),entry(companyId,'PaidInCapital','credit',amt),entry(investorId,'EquityInvestment','debit',amt),entry(investorId,'Cash','credit',amt)]);
  addOperation(s,id,'capital_increase',{companyId,investorId,amount:amt,preMoneyValuation:pre,postMoneyValuation:diluted.postMoneyValuation,newSharesPct:diluted.newSharesPct,resolutionId});
  return {state:s,capTable:clone(s.capTables[companyId]),newSharesPct:diluted.newSharesPct,postMoneyValuation:diluted.postMoneyValuation};
}
function moveShares(stateInput,{id,targetCompanyId,sellerId,buyerId,sharesPct:shares,price,carryingValue,periodId='Y1Q1',resolutionId,dealType='share_transfer',sellerConsent,buyerConsent,hostApproved}) {
  const s=clone(stateInput); assertNewOperation(s,id); const seller=company(s,sellerId),buyer=company(s,buyerId),target=company(s,targetCompanyId); if(sellerId===buyerId) fail('SELF_TRANSFER_FORBIDDEN','转让双方不能相同');
  const r=s.resolutions[resolutionId]; if(!r||r.status!=='approved'||r.companyId!==targetCompanyId||!['share_transfer','share_acquisition'].includes(r.type)) fail('RESOLUTION_NOT_APPROVED','股权交易需要目标企业股东决议');
  if(r.createdRevision!==capTable(s,targetCompanyId).revision) fail('RESOLUTION_STALE','股权结构已变化，原股东决议失效，必须重新表决',{resolutionId,createdRevision:r.createdRevision,currentRevision:capTable(s,targetCompanyId).revision});
  if(sellerConsent!==true||buyerConsent!==true||hostApproved!==true) fail('SHARE_TRANSFER_APPROVAL_REQUIRED','股权交易需要买卖双方同意及主持人审批');
  const pctValue=pct(shares,'sharesPct',false),p=amount(price,'price',false),book=amount(carryingValue??price,'carryingValue');
  const table=clone(capTable(s,targetCompanyId)),sh=table.holders.find(h=>h.holderId===sellerId); if(!sh||sh.sharesPct+1e-8<pctValue) fail('SELLER_SHARES_INSUFFICIENT','转让方持股不足',{available:sh?.sharesPct??0,requested:pctValue});
  if(buyer.cash<p) fail('BUYER_CASH_INSUFFICIENT','受让方现金不足',{cash:buyer.cash,price:p});
  if(seller.investments+0.01<book || (seller.investmentsIn[targetCompanyId]||0)+0.01<book || seller.totalAssets+0.01<book) fail('SELLER_INVESTMENT_BOOK_VALUE_MISMATCH','转让方对目标企业的投资账面价值不足以支持处置',{investments:seller.investments,investmentInTarget:seller.investmentsIn[targetCompanyId]||0,totalAssets:seller.totalAssets,carryingValue:book});
  sh.sharesPct=round(sh.sharesPct-pctValue); const bh=table.holders.find(h=>h.holderId===buyerId); if(bh) bh.sharesPct=round(bh.sharesPct+pctValue); else table.holders.push({holderId:buyerId,sharesPct:pctValue});
  table.holders=table.holders.filter(h=>h.sharesPct>1e-8).sort((a,b)=>a.holderId.localeCompare(b.holderId)); const gap=round(100-table.holders.reduce((x,h)=>x+h.sharesPct,0)); table.holders.at(-1).sharesPct=round(table.holders.at(-1).sharesPct+gap); table.revision+=1; table.history.push({operationId:id,type:dealType,sellerId,buyerId,sharesPct:pctValue,price:p}); s.capTables[targetCompanyId]=normalizeCapTable(table);
  seller.cash=round(seller.cash+p); seller.totalAssets=round(seller.totalAssets+p-book); seller.investments=round(seller.investments-book); seller.investmentsIn[targetCompanyId]=round(Math.max(0,(seller.investmentsIn[targetCompanyId]||0)-book)); buyer.cash=round(buyer.cash-p); buyer.investments=round(buyer.investments+p); buyer.investmentsIn[targetCompanyId]=round((buyer.investmentsIn[targetCompanyId]||0)+p);
  const sellerEntries=[entry(sellerId,'Cash','debit',p)]; if(book>=p){sellerEntries.push(entry(sellerId,'EquityInvestment','credit',book)); if(book>p)sellerEntries.push(entry(sellerId,'InvestmentDisposalLoss','debit',round(book-p)));}else{sellerEntries.push(entry(sellerId,'EquityInvestment','credit',book));sellerEntries.push(entry(sellerId,'InvestmentDisposalGain','credit',round(p-book)));}
  post(s,`${id}:seller`,periodId,'股权转让方处置投资',sellerEntries); post(s,`${id}:buyer`,periodId,'股权受让方确认投资',[entry(buyerId,'EquityInvestment','debit',p),entry(buyerId,'Cash','credit',p)]);
  const buyerPct=s.capTables[targetCompanyId].holders.find(h=>h.holderId===buyerId)?.sharesPct||0;
  const targetNetAssets=round(target.totalAssets-target.totalLiabilities); const goodwill=dealType==='share_acquisition'?round(Math.max(0,p-Math.max(0,targetNetAssets)*pctValue/100)):0;
  const deal={id,type:dealType,targetCompanyId,sellerId,buyerId,sharesPct:pctValue,price:p,postDealBuyerOwnershipPct:buyerPct,controlAcquired:buyerPct>50,targetNetAssetsAtAcquisition:targetNetAssets,goodwill,resolutionId,periodId};
  addOperation(s,id,dealType,deal); s.deals.push(deal);
  return {state:s,deal,capTable:clone(s.capTables[targetCompanyId])};
}
function transferShares(stateInput,input){ return moveShares(stateInput,{...input,dealType:'share_transfer'}); }
function acquireShares(stateInput,input){ return moveShares(stateInput,{...input,dealType:'share_acquisition'}); }
function acquireAsset(stateInput,{id,assetId,sellerId,buyerId,price,assumedLiabilities=0,periodId='Y1Q1',resolutionId,sellerConsent,buyerConsent,hostApproved}) {
  const s=clone(stateInput); assertNewOperation(s,id); const seller=company(s,sellerId),buyer=company(s,buyerId); if(sellerId===buyerId) fail('SELF_ACQUISITION_FORBIDDEN','买卖双方不能相同');
  approvedResolution(s,resolutionId,sellerId,'asset_acquisition'); const a=s.assets[assetId]; if(!a||a.ownerId!==sellerId||a.status!=='active') fail('ASSET_NOT_OWNED_OR_ACTIVE','资产不属于卖方或已非可交易状态',{assetId});
  if(a.encumbered || a.activeContractIds.length) fail('ASSET_ENCUMBERED','资产存在抵押或未终止合同，不得直接转让',{assetId,activeContractIds:a.activeContractIds});
  if(sellerConsent!==true||buyerConsent!==true||hostApproved!==true) fail('ACQUISITION_APPROVAL_REQUIRED','资产收购需要买卖双方同意及主持人审批');
  const p=amount(price,'price',false),liab=amount(assumedLiabilities,'assumedLiabilities'),book=a.bookValue,fair=round(p+liab);
  if(buyer.cash<p) fail('BUYER_CASH_INSUFFICIENT','买方现金不足');
  if(book>Math.max(0,seller.totalAssets-seller.cash)+0.01) fail('ASSET_BOOK_EXCEEDS_SELLER_ASSETS','处置资产账面价值超过卖方非现金资产');
  if(liab>seller.totalLiabilities+0.01) fail('LIABILITY_ASSUMPTION_EXCEEDS_SELLER_DEBT','承接负债超过卖方负债');
  const gain=round(p+liab-book); seller.cash=round(seller.cash+p); seller.totalAssets=round(seller.totalAssets-book+p); seller.totalLiabilities=round(seller.totalLiabilities-liab);
  buyer.cash=round(buyer.cash-p); buyer.totalAssets=round(buyer.totalAssets+fair-p); buyer.totalLiabilities=round(buyer.totalLiabilities+liab);
  a.ownerId=buyerId; a.bookValue=fair; a.history=[...(a.history||[]),{operationId:id,from:sellerId,to:buyerId,oldBookValue:book,newBookValue:fair,price:p,assumedLiabilities:liab}];
  const sellerEntries=[entry(sellerId,'Cash','debit',p)]; if(liab>0)sellerEntries.push(entry(sellerId,'AssumedLiability','debit',liab)); sellerEntries.push(entry(sellerId,'Asset','credit',book)); if(gain>=0){if(gain>0)sellerEntries.push(entry(sellerId,'AssetDisposalGain','credit',gain));}else sellerEntries.push(entry(sellerId,'AssetDisposalLoss','debit',-gain));
  post(s,`${id}:seller`,periodId,'资产出售及负债转移',sellerEntries);
  post(s,`${id}:buyer`,periodId,'资产收购及承接负债',[entry(buyerId,'AcquiredAsset','debit',fair),entry(buyerId,'Cash','credit',p),...(liab>0?[entry(buyerId,'AssumedLiability','credit',liab)]:[])]);
  const deal={id,type:'asset_acquisition',assetId,sellerId,buyerId,price:p,bookValue:book,assumedLiabilities:liab,fairValue:fair,gain,rightsTransferred:true,resolutionId,periodId}; addOperation(s,id,'asset_acquisition',deal); s.deals.push(deal);
  return {state:s,deal};
}
function valueCompany(input) {
  const nav=round(amount(input.totalAssets,'totalAssets')-amount(input.totalLiabilities,'totalLiabilities'));
  const revenue=amount(input.annualRevenue,'annualRevenue'),ebitda=Number.isFinite(input.ebitda)?input.ebitda:0,profit=Number.isFinite(input.netProfit)?input.netProfit:0;
  const multiples=input.multiples||{revenue:0.5,ebitda:5,profit:8};
  for(const k of ['revenue','ebitda','profit']) amount(multiples[k],`${k}Multiple`);
  const components={netAssetValue:Math.max(0,nav),revenueValue:round(revenue*multiples.revenue),ebitdaValue:round(Math.max(0,ebitda)*multiples.ebitda),profitValue:round(Math.max(0,profit)*multiples.profit)};
  const weights=input.weights||{netAssetValue:0.4,revenueValue:0.2,ebitdaValue:0.3,profitValue:0.1};
  const keys=Object.keys(components); for(const k of keys)pct(weights[k],`${k}Weight`);
  const weightSum=keys.reduce((s,k)=>s+weights[k],0); if(Math.abs(weightSum-1)>1e-8) fail('VALUATION_WEIGHTS_NOT_100','估值权重合计必须为100%',{weightSum});
  const weighted=round(keys.reduce((s,k)=>s+components[k]*weights[k],0));
  return {method:'weighted_teaching_model',components,weights:clone(weights),weightSum:round(weightSum),netAssetValue:nav,enterpriseValue:weighted,equityValue:weighted,disclaimer:'教学估值模型，不构成审计评估或投资建议；倍数和权重必须由主持人按情景校准。'};
}
// Teaching intercompany demand loan: both current shareholder approvals are mandatory.
function issueIntercompanyLoan(stateInput,{id,debtorId,creditorId,principal,annualRate,periodId,resolutionId,creditorResolutionId,creditorConsent,hostApproved}) {
 const s=clone(stateInput);assertNewOperation(s,id);if(debtorId===creditorId||!s.capTables[debtorId]||!s.capTables[creditorId]||s.debts[id])fail('INTERCOMPANY_LOAN_PARTIES','借款双方必须为不同参赛企业且编号唯一');
 approvedResolution(s,resolutionId,debtorId,'debt_restructure');approvedResolution(s,creditorResolutionId,creditorId,'debt_restructure');
 if(creditorConsent!==true||hostApproved!==true)fail('INTERCOMPANY_LOAN_APPROVAL','内部借款须双方决议及主持人审批');
 const n=amount(principal,'principal',false),rate=amount(annualRate,'annualRate');if(n<=0||rate>100)fail('INTERCOMPANY_LOAN_TERMS','借款金额或利率非法');
 const d=company(s,debtorId),c=company(s,creditorId);if(c.cash<n)fail('INTERCOMPANY_LOAN_CASH','出借方现金不足');
 d.cash=round(d.cash+n);d.totalAssets=round(d.totalAssets+n);d.totalLiabilities=round(d.totalLiabilities+n);c.cash=round(c.cash-n);c.loansReceivable=round(c.loansReceivable+n);
 s.debts[id]={id,debtorId,creditorId,principal:n,rate,maturityPeriod:null,status:'active',history:[],debtKind:'intercompany-demand',originPeriod:periodId,originalPrincipal:n,interestHistory:[]};
 post(s,`${id}:debtor`,periodId,'企业间借款发放',[entry(debtorId,'Cash','debit',n),entry(debtorId,'LoanPayable','credit',n)]);
 post(s,`${id}:creditor`,periodId,'企业间借款发放',[entry(creditorId,'LoanReceivable','debit',n),entry(creditorId,'Cash','credit',n)]);
 const detail={id,debtId:id,debtorId,creditorId,principal:n,rate,periodId};addOperation(s,id,'intercompany_loan',detail);return {state:s,detail};
}
function executeDebtRestructure(stateInput,{id,debtId,cashRepayment=0,haircut=0,debtToEquity=0,preMoneyValuation,newRate,newMaturityPeriod,periodId='Y1Q1',resolutionId,creditorResolutionId,creditorConsent,hostApproved}) {
  const s=clone(stateInput); assertNewOperation(s,id); const d=s.debts[debtId]; if(!d||d.status!=='active') fail('DEBT_NOT_ACTIVE','债务不存在或已结清',{debtId});
  approvedResolution(s,resolutionId,d.debtorId,'debt_restructure'); if(creditorConsent!==true||hostApproved!==true) fail('DEBT_RESTRUCTURE_APPROVAL_REQUIRED','债务重整需要债权人同意及主持人审批');
  const debtor=company(s,d.debtorId),creditor=company(s,d.creditorId),repay=amount(cashRepayment,'cashRepayment'),cut=amount(haircut,'haircut'),convert=amount(debtToEquity,'debtToEquity');
  if(d.debtKind==='intercompany-demand'){
    if(convert!==0||newRate!==undefined||newMaturityPeriod!==undefined)fail('INTERNAL_LOAN_RESTRUCTURE_UNSUPPORTED','企业间借款仅支持现金偿还及双方决议批准的本金减免');
    if(cut>0){if(!creditorResolutionId)fail('INTERNAL_LOAN_RESTRUCTURE_UNSUPPORTED','无出借方减免决议时仅支持现金偿还');approvedResolution(s,creditorResolutionId,d.creditorId,'debt_restructure');}
  }
  const reduction=round(repay+cut+convert); if(reduction<=0||reduction>d.principal+1e-8) fail('DEBT_RESTRUCTURE_EXCEEDS_PRINCIPAL','重整金额必须大于0且不得超过债务本金',{principal:d.principal,reduction});
  if(repay>debtor.cash) fail('DEBTOR_CASH_INSUFFICIENT','债务人现金不足以偿还约定金额');
  if(reduction>debtor.totalLiabilities+0.01) fail('DEBT_RESTRUCTURE_EXCEEDS_BOOK_LIABILITY','重整金额超过债务人账面负债');
  if(reduction>creditor.loansReceivable+0.01) fail('DEBT_RESTRUCTURE_EXCEEDS_BOOK_RECEIVABLE','重整金额超过债权人账面贷款应收');
  if(convert>0){const pre=amount(preMoneyValuation,'preMoneyValuation',false); const diluted=applyDilution(capTable(s,d.debtorId),d.creditorId,convert,pre,id);s.capTables[d.debtorId]=diluted.table;}
  debtor.cash=round(debtor.cash-repay); debtor.totalAssets=round(debtor.totalAssets-repay); debtor.totalLiabilities=round(debtor.totalLiabilities-reduction);
  creditor.cash=round(creditor.cash+repay); creditor.totalAssets=round(creditor.totalAssets-cut); // repayment replaces the receivable with cash; haircut reduces assets; conversion reclassifies receivable into an equity investment
  creditor.investments=round(creditor.investments+convert); if(convert>0)creditor.investmentsIn[d.debtorId]=round((creditor.investmentsIn[d.debtorId]||0)+convert); creditor.loansReceivable=round(Math.max(0,creditor.loansReceivable-reduction));
  d.principal=round(d.principal-reduction); if(newRate!==undefined){d.rate=amount(newRate,'newRate');} if(newMaturityPeriod!==undefined){requiredString(newMaturityPeriod,'newMaturityPeriod');d.maturityPeriod=newMaturityPeriod;} d.history.push({operationId:id,periodId,cashRepayment:repay,haircut:cut,debtToEquity:convert,newRate:d.rate,newMaturityPeriod:d.maturityPeriod,remainingPrincipal:d.principal}); if(d.principal===0)d.status='restructured_settled';
  const debtorEntries=[entry(d.debtorId,'LoanPayable','debit',reduction)]; if(repay>0)debtorEntries.push(entry(d.debtorId,'Cash','credit',repay)); if(cut>0)debtorEntries.push(entry(d.debtorId,'RestructuringGain','credit',cut)); if(convert>0)debtorEntries.push(entry(d.debtorId,'PaidInCapital','credit',convert));
  const creditorEntries=[]; if(repay>0)creditorEntries.push(entry(d.creditorId,'Cash','debit',repay)); if(cut>0)creditorEntries.push(entry(d.creditorId,'DebtImpairmentLoss','debit',cut)); if(convert>0)creditorEntries.push(entry(d.creditorId,'EquityInvestment','debit',convert)); creditorEntries.push(entry(d.creditorId,'LoanReceivable','credit',reduction));
  post(s,`${id}:debtor`,periodId,'债务重整：债务人账务',debtorEntries); post(s,`${id}:creditor`,periodId,'债务重整：债权人账务',creditorEntries);
  const detail={id,debtId,debtorId:d.debtorId,creditorId:d.creditorId,cashRepayment:repay,haircut:cut,debtToEquity:convert,remainingPrincipal:d.principal,periodId,...(d.debtKind==='intercompany-demand'&&cut>0?{resolutionId,creditorResolutionId}:{})}; addOperation(s,id,'debt_restructure',detail);
  return {state:s,detail,capTable:convert>0?clone(s.capTables[d.debtorId]):null};
}
function allocateCents(claims,available) {
  const total=round(claims.reduce((s,c)=>s+c.amount,0)); if(total<=0||available<=0)return claims.map(c=>({...c,paid:0,loss:c.amount}));
  const pool=round(Math.min(total,available)); const cents=Math.round(pool*100),totalCents=Math.round(total*100);
  const rows=claims.map(c=>{const raw=cents*Math.round(c.amount*100)/totalCents;const base=Math.floor(raw);return {...c,paidCents:base,remainder:raw-base};});
  let left=cents-rows.reduce((s,r)=>s+r.paidCents,0); rows.sort((a,b)=>b.remainder-a.remainder||a.id.localeCompare(b.id)); for(let i=0;i<left;i++)rows[i%rows.length].paidCents++;
  return rows.map(r=>({id:r.id,creditorId:r.creditorId,claimClass:r.claimClass,amount:r.amount,paid:round(r.paidCents/100),loss:round(r.amount-r.paidCents/100)}));
}
// Allocate integer cents proportionally to exact decimal representations of shareholder percentages.
// The original holder order is retained; equal remainders are resolved by holder id.
function allocateShareholderCents(remaining,holders) {
  const cents=Math.round(remaining*100);
  if(!Number.isSafeInteger(cents)||cents<0) fail('LIQUIDATION_DISTRIBUTION_INVALID','股东分配金额非法');
  const parts=holders.map(h=>{
    if(!Number.isFinite(h.sharesPct)||h.sharesPct<=0||h.sharesPct>100) fail('LIQUIDATION_DISTRIBUTION_INVALID','股权比例非法');
    const [mantissa,exponent='0']=String(h.sharesPct).split('e');
    const [whole,fraction='']=mantissa.split('.');
    return {h,weight:BigInt(whole+fraction),scale:fraction.length-Number(exponent)};
  });
  if(!parts.length)return [];
  const scale=Math.max(...parts.map(p=>p.scale));
  const weights=parts.map(p=>p.weight*10n**BigInt(scale-p.scale)),total=weights.reduce((a,b)=>a+b,0n);
  const rows=parts.map((p,i)=>{const numerator=BigInt(cents)*weights[i];return {i,id:p.h.holderId,cents:numerator/total,remainder:numerator%total};});
  let left=BigInt(cents)-rows.reduce((sum,r)=>sum+r.cents,0n);
  for(const row of [...rows].sort((a,b)=>a.remainder===b.remainder?(a.id<b.id?-1:a.id>b.id?1:a.i-b.i):a.remainder>b.remainder?-1:1)){
    if(left===0n)break;row.cents++;left--;
  }
  if(left!==0n||rows.some(r=>r.cents<0n)||rows.reduce((sum,r)=>sum+r.cents,0n)!==BigInt(cents)) fail('LIQUIDATION_DISTRIBUTION_INVALID','股东分配金额不守恒');
  return rows.map((r,i)=>({holderId:holders[i].holderId,sharesPct:holders[i].sharesPct,amount:Number(r.cents)/100}));
}
function liquidateCompany(stateInput,{id,companyId,assetProceeds=0,assetBookValue=0,administrationFees=0,claims,claimsReconciled,contractClaimsConfirmed,priorityOrder=DEFAULT_PRIORITY,periodId='Y1Q1',resolutionId,hostApproved}) {
  const s=clone(stateInput); assertNewOperation(s,id); const c=company(s,companyId); approvedResolution(s,resolutionId,companyId,'liquidation'); if(hostApproved!==true||claimsReconciled!==true||contractClaimsConfirmed!==true) fail('LIQUIDATION_GATE_FAILED','清算需要主持人审批、债权清册核对及合同索赔确认');
  if(s.liquidations.some(x=>x.companyId===companyId)) fail('LIQUIDATION_DUPLICATE','企业已完成清算');
  const unresolvedHoldings=Object.values(s.capTables).filter(t=>t.companyId!==companyId&&t.holders.some(h=>h.holderId===companyId)).map(t=>t.companyId);
  if(c.investments>0||c.loansReceivable>0||c.receivables>0||unresolvedHoldings.length) fail('LIQUIDATION_FINANCIAL_ASSETS_UNRESOLVED','清算前必须先处置长期股权投资、收回应收款及转让对外持股',{investments:c.investments,loansReceivable:c.loansReceivable,receivables:c.receivables,heldCompanies:unresolvedHoldings});
  if(!Array.isArray(claims)) fail('CLAIMS_REQUIRED','必须提交债权清册'); uniqueBy(claims,'id','CLAIM_DUPLICATE');
  const normalized=claims.map(cl=>({id:requiredString(cl.id,'claim.id'),creditorId:requiredString(cl.creditorId,'claim.creditorId'),claimClass:cl.claimClass,amount:amount(cl.amount,'claim.amount',false)}));
  if(normalized.some(cl=>cl.creditorId===companyId)) fail('SELF_CLAIM_FORBIDDEN','企业不得将自身列为自身清算债权人');
  if(normalized.some(cl=>!CLAIM_CLASSES.includes(cl.claimClass))) fail('CLAIM_CLASS_INVALID','债权类别非法');
  const claimsTotal=round(normalized.reduce((s,x)=>s+x.amount,0)); if(Math.abs(claimsTotal-c.totalLiabilities)>0.01) fail('CLAIMS_RECONCILIATION_FAILED','债权清册合计必须与企业账面负债一致',{claimsTotal,bookLiabilities:c.totalLiabilities});
  if(!Array.isArray(priorityOrder)||priorityOrder.length!==CLAIM_CLASSES.length||new Set(priorityOrder).size!==CLAIM_CLASSES.length||priorityOrder.some(x=>!CLAIM_CLASSES.includes(x))) fail('LIQUIDATION_PRIORITY_INVALID','清算教学顺序必须完整且不得重复');
  const proceeds=amount(assetProceeds,'assetProceeds'),book=amount(assetBookValue,'assetBookValue'),fees=amount(administrationFees,'administrationFees');
  if(Math.abs(book-Math.max(0,c.totalAssets-c.cash))>0.01) fail('LIQUIDATION_ASSET_BOOK_RECONCILIATION_FAILED','清算处置资产账面价值必须与企业非现金资产账面余额一致',{assetBookValue:book,nonCashAssets:round(Math.max(0,c.totalAssets-c.cash))});
  const available=round(c.cash+proceeds-fees); if(available<0) fail('LIQUIDATION_FEES_EXCEED_FUNDS','清算费用超过可用资金');
  let remaining=available; const allocations=[];
  for(const cls of priorityOrder){const group=normalized.filter(x=>x.claimClass===cls).sort((a,b)=>a.id.localeCompare(b.id)); if(!group.length)continue; const rows=allocateCents(group,remaining); allocations.push(...rows); remaining=round(remaining-rows.reduce((s,x)=>s+x.paid,0));}
  const totalPaid=round(allocations.reduce((s,x)=>s+x.paid,0)),totalLoss=round(allocations.reduce((s,x)=>s+x.loss,0));
  const table=s.capTables[companyId]; const distributions=table?allocateShareholderCents(remaining,table.holders):[];
  const assetGain=round(proceeds-book); const entries=[];
  if(proceeds>0)entries.push(entry(companyId,'Cash','debit',proceeds)); if(book>0)entries.push(entry(companyId,'Asset','credit',book));
  if(assetGain>0)entries.push(entry(companyId,'AssetDisposalGain','credit',assetGain)); else if(assetGain<0)entries.push(entry(companyId,'AssetDisposalLoss','debit',-assetGain));
  if(fees>0){entries.push(entry(companyId,'LiquidationExpense','debit',fees));entries.push(entry(companyId,'Cash','credit',fees));}
  for(const cls of priorityOrder){const group=allocations.filter(a=>a.claimClass===cls); if(!group.length)continue; const total=round(group.reduce((s,x)=>s+x.amount,0)),paid=round(group.reduce((s,x)=>s+x.paid,0)),loss=round(total-paid); entries.push(entry(companyId,`Liability:${cls}`,'debit',total)); if(paid>0)entries.push(entry(companyId,'Cash','credit',paid)); if(loss>0)entries.push(entry(companyId,'CreditorShortfallDischarge','credit',loss));}
  const shareholderTotal=round(distributions.reduce((s,x)=>s+x.amount,0)); if(remaining>0&&!table) fail('LIQUIDATION_CAP_TABLE_REQUIRED','存在股东剩余分配但缺少股权结构'); if(shareholderTotal>0){entries.push(entry(companyId,'ShareholderDistribution','debit',shareholderTotal));entries.push(entry(companyId,'Cash','credit',shareholderTotal));}
  if(entries.length>=2)post(s,`${id}:liquidation`,periodId,'企业清算、债权分配及股东剩余分配',entries);
  for(const distribution of distributions){
    const holder=s.companies[distribution.holderId];
    if(holder&&holder.id!==companyId){
      const carrying=holder.id===companyId?0:round(holder.investmentsIn?.[companyId]||0);
      if(carrying>holder.investments+0.01)fail('LIQUIDATION_SHAREHOLDER_BOOK_MISMATCH','股东对清算企业的投资明细超过投资总账',{holderId:holder.id,carrying,investments:holder.investments});
      holder.cash=round(holder.cash+distribution.amount);
      holder.totalAssets=round(holder.totalAssets+distribution.amount-carrying);
      if(carrying>0){holder.investments=round(holder.investments-carrying);holder.investmentsIn[companyId]=round(Math.max(0,(holder.investmentsIn[companyId]||0)-carrying));}
      const gain=round(distribution.amount-carrying),entries=distribution.amount>0?[entry(holder.id,'Cash','debit',distribution.amount)]:[];
      if(carrying>0)entries.push(entry(holder.id,'EquityInvestment','credit',carrying));
      if(gain>0)entries.push(entry(holder.id,'LiquidationDistributionGain','credit',gain));
      else if(gain<0)entries.push(entry(holder.id,'InvestmentDisposalLoss','debit',-gain));
      if(entries.length)post(s,`${id}:shareholder:${distribution.holderId}`,periodId,'股东清算剩余分配及投资核销',entries);
    }
  }
  for(const allocation of allocations){
    const payee=s.companies[allocation.creditorId];
    if(payee){
      let receivableAccount;
      if(payee.loansReceivable+0.01>=allocation.amount){payee.loansReceivable=round(payee.loansReceivable-allocation.amount);receivableAccount='LoanReceivable';}
      else if(payee.receivables+0.01>=allocation.amount){payee.receivables=round(payee.receivables-allocation.amount);receivableAccount='AccountsReceivable';}
      else fail('CREDITOR_RECEIVABLE_RECONCILIATION_FAILED','内部债权人应收账款与申报债权不一致',{creditorId:allocation.creditorId,claimId:allocation.id,amount:allocation.amount,loansReceivable:payee.loansReceivable,receivables:payee.receivables});
      payee.cash=round(payee.cash+allocation.paid);
      // Collection replaces the full receivable with cash; only the unpaid shortfall reduces total assets.
      payee.totalAssets=round(payee.totalAssets+allocation.paid-allocation.amount);
      const creditorEntries=[];
      if(allocation.paid>0)creditorEntries.push(entry(payee.id,'Cash','debit',allocation.paid));
      if(allocation.loss>0)creditorEntries.push(entry(payee.id,'DebtImpairmentLoss','debit',allocation.loss));
      creditorEntries.push(entry(payee.id,receivableAccount,'credit',allocation.amount));
      post(s,`${id}:claim:${allocation.id}:creditor`,periodId,'清算债权人收款及损失确认',creditorEntries);
    }
  }
  for(const a of Object.values(s.assets)) if(a.ownerId===companyId){a.status='liquidated';a.ownerId=null;a.bookValue=0;}
  c.cash=0;c.totalAssets=0;c.totalLiabilities=0;c.status='liquidated';
  const record={id,companyId,periodId,assetProceeds:proceeds,assetBookValue:book,assetDisposalGain:assetGain,administrationFees:fees,availableBeforeClaims:available,claimsTotal,claimsPaid:totalPaid,creditorLoss:totalLoss,remainingForShareholders:shareholderTotal,allocations,distributions,priorityOrder:clone(priorityOrder),completed:true};
  s.liquidations.push(record); addOperation(s,id,'liquidation',record); return {state:s,record};
}
function buildConsolidatedView(stateInput,parentId) {
  const s=stateInput,parent=company(s,parentId); const subsidiaries=[];
  for(const [companyId,table] of Object.entries(s.capTables)){
    const holding=table.holders.find(h=>h.holderId===parentId); if(!holding||holding.sharesPct<=50)continue;
    const sub=s.companies[companyId]; if(!sub||sub.status!=='active')continue;
    const investmentCarrying=round(parent.investmentsIn?.[companyId]||0);
    const targetEquity=round(sub.totalAssets-sub.totalLiabilities);
    const goodwill=round(s.deals.filter(d=>d.type==='share_acquisition'&&d.targetCompanyId===companyId&&d.buyerId===parentId).reduce((sum,d)=>sum+d.goodwill,0));
    subsidiaries.push({companyId,ownershipPct:holding.sharesPct,totalAssets:sub.totalAssets,totalLiabilities:sub.totalLiabilities,annualRevenue:sub.annualRevenue,ebitda:sub.ebitda,netProfit:sub.netProfit,investmentElimination:investmentCarrying,goodwill,nonControllingInterestPct:round(100-holding.sharesPct),nonControllingInterestValue:round(targetEquity*(100-holding.sharesPct)/100),debtRemainsAtSubsidiary:true});
  }
  const sum=(key)=>round(subsidiaries.reduce((a,x)=>a+x[key],parent[key]));
  const eliminated=subsidiaries.reduce((a,x)=>a+x.investmentElimination,0),goodwill=subsidiaries.reduce((a,x)=>a+x.goodwill,0);
  const rawAssets=sum('totalAssets');
  return {parentId,subsidiaries,controlledSubsidiaryCount:subsidiaries.length,group:{totalAssets:round(rawAssets-eliminated+goodwill),totalLiabilities:sum('totalLiabilities'),annualRevenue:sum('annualRevenue'),ebitda:sum('ebitda'),netProfit:sum('netProfit'),investmentEliminations:round(eliminated),goodwill:round(goodwill)},nonControllingInterests:subsidiaries.map(x=>({companyId:x.companyId,ownershipPct:x.nonControllingInterestPct,equityValue:x.nonControllingInterestValue})),disclaimer:'教学合并视图：已做控股识别、母公司长期股权投资抵销和简化商誉展示；尚未执行内部交易抵销、购买价分摊、递延税项、少数股东损益及完整合并现金流量表。'};
}

function generateDebtSchedule({principal,annualRate,periods,frequency=4,method='equal_principal',startPeriod='Y1Q1'}) {
  const p=amount(principal,'principal',false),rate=amount(annualRate,'annualRate'),n=periods;
  if(!Number.isInteger(n)||n<1||n>120) fail('DEBT_SCHEDULE_PERIODS_INVALID','还款期数必须为1至120');
  if(frequency!==4) fail('DEBT_SCHEDULE_FREQUENCY_INVALID','当前游戏按季度经营，债务计划每年必须为4期');
  if(!['equal_principal','annuity','interest_only'].includes(method)) fail('DEBT_SCHEDULE_METHOD_INVALID','还款方式非法');
  const periodRate=rate/100/frequency; let balance=p; const rows=[]; const start=/^Y([1-9]\d*)Q([1-4])$/.exec(startPeriod);
  if(!start) fail('DEBT_SCHEDULE_START_PERIOD_INVALID','起始期间格式必须为Y年Q季度');
  let y=Number(start[1]),q=Number(start[2]);
  for(let i=1;i<=n;i++){
    const interest=round(balance*periodRate); let principalPaid;
    if(method==='equal_principal') principalPaid=i===n?balance:round(p/n);
    else if(method==='interest_only') principalPaid=i===n?balance:0;
    else { const factor=Math.pow(1+periodRate,n); const payment=periodRate===0?p/n:p*periodRate*factor/(factor-1); principalPaid=i===n?balance:round(payment-interest); }
    const payment=round(principalPaid+interest); balance=round(Math.max(0,balance-principalPaid)); rows.push({periodId:`Y${y}Q${q}`,openingPrincipal:round(balance+principalPaid),principal:principalPaid,interest,payment,closingPrincipal:balance});
    q++;if(q===5){q=1;y++;}
  }
  return {principal:p,annualRate:rate,periods:n,frequency,method,totalPrincipal:round(rows.reduce((s,x)=>s+x.principal,0)),totalInterest:round(rows.reduce((s,x)=>s+x.interest,0)),schedule:rows};
}

function auditState(state) {
  const errors=[]; for(const [id,t] of Object.entries(state.capTables)){const total=round(t.holders.reduce((s,h)=>s+h.sharesPct,0));if(Math.abs(total-100)>0.000001)errors.push({code:'CAP_TABLE_NOT_100',companyId:id,total});}
  for(const [id,c] of Object.entries(state.companies)){const subledger=round(Object.values(c.investmentsIn||{}).reduce((s,v)=>s+v,0));if(subledger>c.investments+0.01)errors.push({code:'INVESTMENT_SUBLEDGER_EXCEEDS_TOTAL',companyId:id,subledger,investments:c.investments});if(c.cash>c.totalAssets+0.01)errors.push({code:'COMPANY_ASSETS_BELOW_CASH',companyId:id});}
  const owed=new Map(),lent=new Map();for(const d of Object.values(state.debts)){if(d.principal<0)errors.push({code:'DEBT_NEGATIVE',debtId:d.id});owed.set(d.debtorId,round((owed.get(d.debtorId)||0)+d.principal));lent.set(d.creditorId,round((lent.get(d.creditorId)||0)+d.principal));}
  for(const [id,v] of owed)if(v>(state.companies[id]?.totalLiabilities??-1)+0.01)errors.push({code:'DEBT_REGISTER_EXCEEDS_LIABILITIES',companyId:id,total:v});
  for(const [id,v] of lent)if(v>(state.companies[id]?.loansReceivable??-1)+0.01)errors.push({code:'DEBT_REGISTER_EXCEEDS_RECEIVABLE',companyId:id,total:v});
  for(const [id,a] of Object.entries(state.assets)){if(a.status==='active'&&!a.ownerId)errors.push({code:'ACTIVE_ASSET_NO_OWNER',assetId:id});}
  if(new Set(state.operationIds).size!==state.operationIds.length)errors.push({code:'CAPITAL_OPERATION_IDS_DUPLICATE'});
  if(new Set(state.ledger.journalIds).size!==state.ledger.journalIds.length)errors.push({code:'JOURNAL_IDS_DUPLICATE'});
  for(const j of state.ledger.journals){try{validateJournal(j);}catch(e){errors.push({code:e.code||'JOURNAL_INVALID',journalId:j.id});}}
  return {ok:errors.length===0,errors,companies:Object.keys(state.companies).length,capTables:Object.keys(state.capTables).length,assets:Object.keys(state.assets).length,debts:Object.keys(state.debts).length,operations:state.operations.length,journals:state.ledger.journals.length};
}

module.exports={RESOLUTION_TYPES,CLAIM_CLASSES,DEFAULT_PRIORITY,createCapitalState,normalizeCapTable,proposeResolution,castVote,closeResolution,capitalIncrease,transferShares,acquireShares,acquireAsset,valueCompany,issueIntercompanyLoan,executeDebtRestructure,generateDebtSchedule,liquidateCompany,buildConsolidatedView,auditState};
