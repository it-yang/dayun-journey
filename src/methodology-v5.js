'use strict';
// Read-only extension of the existing teaching evidence and 30/60/90-day action plan.
const {IDS,hash}=require('./season-teaching-v5');
const CORE=['custom_mobility_brokerage','enterprise_commute','tourism_charter','study_tourism','airport_shuttle','fastbus'];
const fail=(ok,msg)=>{if(!ok)throw Error(msg)};
const finite=Number.isFinite, rnd=n=>Math.round(n*10000)/10000;
const ratio=(n,d)=>finite(n)&&finite(d)&&d>0?rnd(n/d):null;
const delta=(a,b)=>finite(a)&&finite(b)?rnd(a-b):null;
const pick=(x,keys)=>Object.fromEntries(keys.map(k=>[k,finite(x?.[k])?x[k]:null]));
const METHODS=Object.freeze({game:'博弈论',forces:'波特五力',blue:'蓝海战略',value:'价值链',tco:'全生命周期成本',portfolio:'BCG业务组合',dynamic:'动态能力',dupont:'杜邦分析',fastbus:'便民快巴单位经济性',cash:'现金流管理'});
function context(s,key,auth,requested){const a=auth(s,key);fail(a&&(a.host===true||a.teamId&&a.id),'未认证');const id=a.host?requested:a.teamId;fail(typeof id==='string'&&(!requested||requested===id)&&s.league.teams.some(t=>t.id===id),'仅本组或主持人指定小组');return {a,id};}
function read(s,key,{authenticate,evidence,roomId},period,requested){
 const {id}=context(s,key,authenticate,requested),l=s.league;
 fail(typeof roomId==='string'&&roomId.length>0,'缺少服务器赛局ID');
 fail([5,8,10].includes(l.config.years)&&Number.isInteger(period)&&period>=1&&period<=l.period&&period<=l.config.years*4,'仅已结算季度');
 const e=evidence(s,id,period);fail(e?.period===period&&e.parameterHash===l.parameterHash,'证据期间或参数不一致');
 fail(Array.isArray(e.businesses)&&e.businesses.length===IDS.length&&IDS.every(k=>e.businesses.filter(b=>b.id===k).length===1),'业务证据缺失或重复');
 const businesses=e.businesses.map(b=>{fail(typeof b.active==='boolean'&&[b.revenueWan,b.directCostWan,b.allocatedDepreciationWan,b.servedUnits].every(finite),'业务证据无效 '+b.id);const contributionWan=rnd(b.revenueWan-b.directCostWan-b.allocatedDepreciationWan);return {id:b.id,active:b.active,unit:typeof b.unit==='string'?b.unit:null,servedUnits:b.servedUnits,revenueWan:b.revenueWan,directCostWan:b.directCostWan,depreciationWan:b.allocatedDepreciationWan,contributionWan,contributionMargin:ratio(contributionWan,b.revenueWan),revenuePerUnitYuan:ratio(b.revenueWan*10000,b.servedUnits),contributionPerUnitYuan:ratio(contributionWan*10000,b.servedUnits),poolSharePct:finite(b.poolServedShare)?b.poolServedShare:null,...pick(b,['vehicles','dieselLitres','gasolineLitres','electricKwh']),priorContributionWan:finite(b.prior?.contributionWan)?b.prior.contributionWan:null,priorVehicles:finite(b.prior?.vehicles)?b.prior.vehicles:null};});
 const f=pick(e.finance,['revenueWan','profitWan','operatingCashFlowWan','investingCashFlowWan','financingCashFlowWan','cashWan','debtWan','receivableWan','payableWan','capexWan','gmvWan','supplierWan']);
 const row=l.history[period-1]?.rows?.find(r=>r.teamId===id),prev=l.history[period-2]?.rows?.find(r=>r.teamId===id);fail(row,'缺少正式结算记录');
 const cur=row.statements?.balanceSheet,old=prev?.statements?.balanceSheet;
 const avg=(k)=>finite(cur?.[k])&&finite(old?.[k])?(cur[k]+old[k])/2:null;
 const assets=avg('totalAssets'),equity=avg('totalEquity');
 const margin=ratio(f.profitWan,f.revenueWan),turnover=ratio(f.revenueWan,assets),multiplier=ratio(assets,equity),roe=ratio(f.profitWan,equity);
 const markets=(e.markets||[]).map(p=>({poolId:p.poolId,...pick(p,['gross','external','unmet','served','priorGross','priorYearGross']),yearOnYearGrowth:ratio(delta(p.gross,p.priorYearGross),p.priorYearGross)}));
 const fb=businesses.find(b=>b.id==='fastbus'),short=markets.find(p=>p.poolId==='short_trip_shared')??null;
 const core=businesses.filter(b=>CORE.includes(b.id));
 const cards=[
 ['game',{profitWan:f.profitWan,ownDecisionAvailable:!!e.decision},'对照本组已审批价格和利润；没有受控反事实，不认定对手反应或纳什均衡。'],
 ['forces',{markets},'外流不等于某一种替代交通的实际份额；供应商、客户议价和潜在进入证据另行采集。'],
 ['blue',{fastbus:fb,shortTripPool:short},'检查城际县域替代和新增客户；独立快巴贡献不是新增市场的因果证据。'],
 ['value',{businesses},'沿获客、履约、资源和服务分析成本；没有活动级成本时不分摊虚构价值链费用。'],
 ['tco',{fastbus:fb,models:Object.fromEntries(['diesel','gasoline','electric'].map(k=>[k,pick(e.models?.[k],['seats','purchaseWan','energyCostYuanPerKm'])]))},'观察油电成本与车型资本投入；缺长期维修、残值和实际增量现金流，不输出完整TCO、NPV或IRR。'],
 ['portfolio',{core,markets},'只展示各业务同口径份额代理及对应市场增长；不混加成交单位，不自动划分BCG象限。'],
 ['dynamic',{businesses:businesses.map(b=>({id:b.id,contributionChangeWan:delta(b.contributionWan,b.priorContributionWan),vehicleChange:delta(b.vehicles,b.priorVehicles)}))},'讨论感知、把握和重构；前后变化不证明单一决策因果或能力等级。'],
 ['dupont',{netMargin:margin,assetTurnover:turnover,equityMultiplier:multiplier,roe,averageAssetsWan:assets,averageEquityWan:equity},'季度非年化；无上期余额、非正分母时留空；杜邦分解不等于集团交易后资本回报。'],
 ['fastbus',{fastbus:fb,shortTripPool:short},'独立票务收入、直接成本及折旧；未开放与零成交分开，不叠加进其他业务收入。'],
 ['cash',{finance:f,profitCashGapWan:delta(f.profitWan,f.operatingCashFlowWan)},'用利润和经营现金流差异定位问题，不将全部差额归因于应收。']
 ].map(([id,metrics,notice])=>({id,name:METHODS[id],metrics,notice}));
 const body={roomId,teamId:id,period,parameterHash:l.parameterHash,businesses,finance:f,cards};return {...body,evidenceHash:hash(body),readOnly:true};
}
function outcome(s,key,deps,requested){const {id}=context(s,key,deps.authenticate,requested);const l=s.league;fail(l.period===l.config.years*4,'赛季结束后导出');const d=s.teaching||{};const assignments=new Map((d.assignments||[]).map(x=>[x.id,x]));
 const records=(d.records||[]).filter(r=>r.teamId===id&&r.debrief).map(r=>{const a=assignments.get(r.assignmentId);fail(a&&Number.isInteger(a.period)&&a.period<=l.period&&a.period>=1,'复盘任务证据无效');const rating=r.evaluation?.ratings;const dims=['evidence','reasoning','alternatives','actionability'];const scores=rating&&dims.every(k=>Number.isInteger(rating[k])&&rating[k]>=1&&rating[k]<=5)?Object.fromEntries(dims.map(k=>[k,rating[k]])):null;return {assignmentId:r.assignmentId,taskId:a.taskId,period:a.period,hypothesisRecorded:!!r.hypothesis,observation:r.debrief.observation??null,explanation:r.debrief.explanation??null,alternative:r.debrief.alternative??null,nextAction:r.debrief.nextAction??null,evidenceHash:r.debrief.evidenceHash??null,scores};});
 fail(new Set(records.map(r=>r.assignmentId)).size===records.length,'重复复盘');const plans=(d.plans||[]).filter(p=>p.teamId===id);fail(plans.length<=1,'重复行动计划');const items=(plans[0]?.items||[]).map(x=>({day:x.day,action:x.action,owner:x.owner,metric:x.metric,baseline:x.baseline,target:x.target}));const planComplete=items.length===3&&[30,60,90].every(day=>items.filter(x=>x.day===day&&['action','owner','metric','baseline','target'].every(k=>typeof x[k]==='string'&&x[k].trim())).length===1);
 const report=read(s,key,deps,l.period,id);const body={roomId:deps.roomId,teamId:id,period:l.period,parameterHash:l.parameterHash,records,reviewCount:records.length,evaluatedCount:records.filter(r=>r.scores).length,actionPlan:{status:planComplete?'recorded-not-executed':'incomplete',items},finalEvidenceHash:report.evidenceHash,fastbus:report.businesses.find(b=>b.id==='fastbus'),fivePrinciples:'pending-original-source',notice:'仅团队成果；不含个人反思、互评、其他组私有数据；不产生冠军评分或现实执行证明。'};return {...body,reportHash:hash(body)};
}
module.exports={METHODS,read,outcome};
