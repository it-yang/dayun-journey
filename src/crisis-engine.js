'use strict';
// RC4.1.6-03 independent candidate. Amounts: 0.01 万元 precision.
const BIZ=Object.freeze(['intercity','county','fastBus','airport','commute','charter','study']);
const POLICY=Object.freeze({maxRescues:2,maxRescue:2000,maxRescuePerYear:1,maxOrdinaryEquity:3000,minValuation:100,maxHaircutRatio:.30,maxProtectedYears:2,restructureScorePenalty:10,exitScore:0});
const assert=(x,m)=>{if(!x)throw Error(m)};
const money=(x)=>{assert(typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1e9,'非法金额');return Math.round(x*100)/100};
const nonneg=(x)=>{x=money(x);assert(x>=0,'金额不得为负');return x};
const pos=(x)=>{x=nonneg(x);assert(x>0,'金额必须大于0');return x};
const eq=t=>money(t.cash+t.asset-t.debt);
const bad=t=>t.cash<0||eq(t)<=0;
const sum=a=>money(a.reduce((s,x)=>s+x,0));
const clone=x=>JSON.parse(JSON.stringify(x));
function createTeam(raw){
 assert(raw&&raw.id!==undefined,'缺少企业ID');
 const assets=Object.fromEntries(BIZ.map(k=>[k,nonneg(raw.assets?.[k]??0)]));
 const asset=nonneg(raw.asset??sum(Object.values(assets)));assert(sum(Object.values(assets))<=asset,'分业务资产超出账面资产');
 const ownership=raw.originalOwnership??1;assert(Number.isFinite(ownership)&&ownership>=0&&ownership<=1,'持股非法');
 const seasonYears=raw.seasonYears??8;assert([5,8,10].includes(seasonYears),'赛制年限非法');
 const t={id:raw.id,seasonYears,cash:money(raw.cash),asset,debt:nonneg(raw.debt),assets,originalOwnership:ownership,scorePenalty:nonneg(raw.scorePenalty??0),rescueCount:raw.rescueCount??0,lastRescueYear:raw.lastRescueYear??0,ordinaryEquity:nonneg(raw.ordinaryEquity??0),protectedYears:0,lastClosedYear:0,lastHaircutYear:0,phase:'normal',audit:[],exit:null,teamRole:'operator'};
 assert(Number.isInteger(t.rescueCount)&&t.rescueCount>=0&&t.rescueCount<=POLICY.maxRescues,'救助次数非法');
 t.phase=bad(t)?'protection':'normal';return t;
}
function check(t){assert(t.asset>=0&&t.debt>=0&&sum(Object.values(t.assets))<=t.asset,'资产负债校验失败');assert(t.originalOwnership>=0&&t.originalOwnership<=1,'股权校验失败');assert(t.phase==='exited'||t.phase==='review'||t.phase===(bad(t)?'protection':'normal'),'状态与财务不符');}
function yearCheck(t,year){assert(Number.isInteger(year)&&year>=1&&year<=(t.seasonYears??8),'轮次非法');assert(year===t.lastClosedYear+1,'仅可处理当前未结算轮次');assert(t.phase!=='exited','已退出企业不能交易');}
function changePhase(t){if(t.phase==='exited')return;t.phase=bad(t)?(t.protectedYears>=POLICY.maxProtectedYears?'review':'protection'):'normal';if(t.phase==='normal')t.protectedYears=0;}
function add(t,year,id,type,detail,before){assert(typeof id==='string'&&id.trim()&&id.length<=120,'缺少有效交易号');assert(!t.audit.some(a=>a.id===id),'重复交易');const after={cash:t.cash,asset:t.asset,debt:t.debt,equity:eq(t)};const delta=Object.fromEntries(Object.keys(after).map(k=>[k,money(after[k]-before[k])]));assert(delta.equity===money(delta.cash+delta.asset-delta.debt),'会计变动不平衡');t.audit.push({year,id,type,detail,before,after,delta});check(t);return t;}
const snap=t=>({cash:t.cash,asset:t.asset,debt:t.debt,equity:eq(t)});
function reduce(input,action){const t=clone(input),{year,id,type}=action;yearCheck(t,year);const before=snap(t);let detail={};
 switch(type){
 case 'sell':{assert(bad(t),'仅危机企业可使用本模块处置资产');assert(BIZ.includes(action.business),'未知业务');const book=pos(action.book),proceeds=nonneg(action.proceeds),fee=nonneg(action.fee??0);assert(book<=t.assets[action.business],'超出该业务资产账面余额');assert(proceeds<=book,'危机处置价格不得超过账面价值');assert(fee<=proceeds,'处置费用不得超过售价');t.assets[action.business]=money(t.assets[action.business]-book);t.asset=money(t.asset-book);t.cash=money(t.cash+proceeds-fee);detail={business:action.business,book,proceeds,fee,disposalProfit:money(proceeds-book-fee),investingCashFlow:money(proceeds-fee)};break;}
 case 'repay':{const amount=pos(action.amount);assert(amount<=t.debt&&amount<=Math.max(0,t.cash),'偿债超过余额或现金');t.cash=money(t.cash-amount);t.debt=money(t.debt-amount);detail={amount,financingCashFlow:-amount};break;}
 case 'rescue':{assert(bad(t),'非危机企业不得救助');assert(action.approved===true,'需要主持人审批');const amount=pos(action.amount);assert(amount>=1&&amount<=POLICY.maxRescue,'救助限额');assert(t.rescueCount<POLICY.maxRescues&&t.lastRescueYear!==year,'救助次数已达上限');const valuation=Math.max(POLICY.minValuation,eq(t));t.originalOwnership*=valuation/(valuation+amount);t.cash=money(t.cash+amount);t.rescueCount++;t.lastRescueYear=year;t.scorePenalty=money(t.scorePenalty+10);detail={amount,valuation,financingCashFlow:amount,profit:0,originalOwnership:t.originalOwnership};break;}
 case 'convert':{assert(action.approved===true,'需要债权人及主持人审批');const amount=pos(action.amount);assert(t.cash<0||(t.asset>0?t.debt/t.asset>=.6:t.debt>0),'不满足债转股条件');assert(amount<=t.debt,'超过债务余额');const valuation=Math.max(POLICY.minValuation,eq(t));t.originalOwnership*=valuation/(valuation+amount);t.debt=money(t.debt-amount);detail={amount,valuation,profit:0,cashFlow:0,noncashEquityIncrease:amount,originalOwnership:t.originalOwnership};break;}
 case 'haircut':{assert(bad(t)&&action.approved===true&&action.creditorConsent===true,'需危机状态、债权人同意及主持人审批');assert(t.lastHaircutYear!==year,'同年不得重复减免');const amount=pos(action.amount);assert(amount<=money(t.debt*POLICY.maxHaircutRatio),'超过本轮债务减免上限');t.debt=money(t.debt-amount);t.lastHaircutYear=year;t.scorePenalty=money(t.scorePenalty+POLICY.restructureScorePenalty);detail={amount,restructuringGain:amount,cashFlow:0,creditorLoss:amount};break;}
 case 'exit':{assert(bad(t)&&action.approved===true,'永久退出需危机状态及主持人审批');assert(t.phase==='review'||action.voluntary===true,'尚未达到强制退出复核条件');const proceeds=nonneg(action.proceeds),fee=nonneg(action.fee??0),contractClaims=nonneg(action.contractClaims??0);assert(proceeds<=t.asset&&fee<=proceeds,'清算售价或费用无效');assert(action.contractClaimsConfirmed===true,'须确认合同索赔为未入账新增负债');const available=Math.max(0,money(t.cash+proceeds-fee)),cashShortfall=Math.max(0,money(-(t.cash+proceeds-fee)));const claims=money(t.debt+contractClaims+cashShortfall),paid=Math.min(available,claims),creditorLoss=money(claims-paid),residual=money(available-paid);const releasedBusinesses=BIZ.filter(k=>t.assets[k]>0);detail={proceeds,fee,book:t.asset,contractClaims,cashShortfall,claims,paid,creditorLoss,residual,releasedBusinesses,disposalLoss:money(t.asset-proceeds+fee)};t.cash=0;t.asset=0;t.debt=0;t.assets=Object.fromEntries(BIZ.map(k=>[k,0]));t.phase='exited';t.teamRole='adviser';t.exit={year,reason:action.voluntary?'voluntary':'review',...detail,originalShareholderDistribution:money(residual*t.originalOwnership)};break;}
 default:throw Error('未知重整操作');
 }
 changePhase(t);return add(t,year,id,type,detail,before);
}
// Trusted server only: feed a complete year-end balance snapshot from existing settlement.
// No client may supply these figures. Do not feed journaled operations again.
function closeYear(input,{year,id,cash,asset,debt,assets}){const t=clone(input);yearCheck(t,year);const before=snap(t);t.cash=money(cash);t.asset=nonneg(asset);t.debt=nonneg(debt);assert(assets&&BIZ.every(k=>Object.hasOwn(assets,k)),'年末需全部业务资产映射');t.assets=Object.fromEntries(BIZ.map(k=>[k,nonneg(assets[k])]));t.lastClosedYear=year;t.protectedYears=bad(t)?t.protectedYears+1:0;changePhase(t);return add(t,year,id,'closeYear',{protectedYears:t.protectedYears},before);}
function permissions(t){return {operate:t.phase==='normal',buy:t.phase==='normal',ordinaryFinance:t.phase==='normal',leaseIn:t.phase==='normal',jointOperate:t.phase==='normal',marketing:t.phase==='normal',investment:t.phase==='normal',sell:bad(t)&&t.phase!=='exited',leaseOut:bad(t)&&t.phase!=='exited',rescue:bad(t)&&t.phase!=='exited',convert:t.phase!=='exited',review:t.phase==='review',adviser:t.phase==='exited',existingObligations:t.phase!=='exited'};}
// Redistribute released/unserved passenger demand ONLY, using spare capacity. No revenue posted here.
// Caller must provide business & corridor market separately; excluded protected/exited enterprises cannot win.
function redistribute({business,corridor,demand,offers}){assert(BIZ.includes(business)&&typeof corridor==='string'&&corridor,'市场标识非法');assert(Number.isSafeInteger(demand)&&demand>=0,'需求非法');assert(Array.isArray(offers),'缺少供给');const ids=new Set();const eligible=offers.map(o=>{assert(o&&typeof o.id==='string'&&o.id.trim(),'企业编号非法');assert(!ids.has(o.id),'重复企业');ids.add(o.id);assert(Number.isSafeInteger(o.spare)&&o.spare>=0,'运力非法');assert(['normal','protection','review','exited'].includes(o.phase),'企业状态非法');return {...o,allocated:0}}).filter(o=>o.phase==='normal'&&o.spare>0);const capacity=eligible.reduce((s,o)=>s+o.spare,0);assert(Number.isSafeInteger(capacity),'运力溢出');const total=Math.min(demand,capacity);if(total){let left=total;for(const o of eligible){const num=BigInt(total)*BigInt(o.spare);o.allocated=Number(num/BigInt(capacity));o.remainder=num%BigInt(capacity);left-=o.allocated;}eligible.sort((a,b)=>a.remainder===b.remainder?String(a.id).localeCompare(String(b.id)):a.remainder>b.remainder?-1:1);for(let i=0;i<left;i++)eligible[i].allocated++;}return {business,corridor,demand,allocated:total,unserved:demand-total,awards:eligible.map(({id,allocated})=>({id,allocated}))};}
// Atomic distressed asset purchase, not equity acquisition or automatic route-license transfer.
function acquireAssets(sellerInput,buyerInput,action){
 const {year,id,business}=action;assert(sellerInput.id!==buyerInput.id,'不得自我交易');yearCheck(sellerInput,year);yearCheck(buyerInput,year);assert(buyerInput.phase==='normal','买方须正常经营');assert(action.approved===true&&action.buyerConsent===true&&action.sellerConsent===true,'需双方同意和主持人审批');
 const price=pos(action.price),book=pos(action.book);assert(price<=buyerInput.cash,'买方现金不足');assert(BIZ.includes(business),'未知业务');
 const seller=reduce(sellerInput,{year,id,type:'sell',business,book,proceeds:price,fee:0});const buyer=clone(buyerInput),before=snap(buyer);
 buyer.cash=money(buyer.cash-price);buyer.asset=money(buyer.asset+price);buyer.assets[business]=money(buyer.assets[business]+price);
 add(buyer,year,id,'acquireAsset',{seller:seller.id,business,price,book,investingCashFlow:-price,rightsTransferred:false},before);
 return {seller,buyer,rightsTransferred:false};
}
function rankScore(t,base){assert(Number.isFinite(base)&&base>=0&&base<=100,'评分非法');return t.phase==='exited'?0:Math.max(0,money(base-t.scorePenalty-20*(1-t.originalOwnership)));}
module.exports={BIZ,POLICY,createTeam,reduce,closeYear,permissions,redistribute,acquireAssets,rankScore,equity:eq};
