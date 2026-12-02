'use strict';
// Local-only evidence; no actions, score changes or external provider transmission.
const Investment=require('./ai-investment'),Customers=require('./customer-market-v5'),Org=require('./organization-capability-v5');
const round=n=>Math.round(n*100)/100;
function investment(s,t,draft){
 const c=s.league.config,p=s.league.period+1,end=c.years*4,remaining=Math.max(0,Math.min(8,end-p));
 const active=!!(t.aiProject&&p>t.aiProject.start&&p<=t.aiProject.start+8);
 const purchase=round(Object.entries(draft.buy??{}).reduce((n,[type,count])=>n+c.models[type].purchaseWan*count,0));
 const blocked=[];let breakdown=null,committed=null,cashAfter=null,conservativeCashAfter=null;
 // Use the same cash-budget components as the governance proposal; this is not an approval.
 if(p<=end){try{const stage=require('./season-format').phaseForYear(Math.ceil(p/4),c.years),activeIds=Object.keys(c.gates).filter(id=>c.gates[id]<=stage);
  const vehicleCashWan=require('./vehicle-finance-v5').purchaseCash(draft,c);
  breakdown={vehicleCashWan,customerWan:Customers.commercial(draft,c.customerAssetPolicy)?.totalWan??0,trainingWan:Org.budget(draft,c.organizationCapabilityPolicy),networkWan:require('./business-network-v5').budget(draft,c.businessNetworkPolicy,activeIds),intelWan:require('./ai-intel-v5').budget(draft,s.league,t.id).totalWan,innovationWan:require('./innovation-pilot-v5').budgetWan(c.innovationPilotPolicy,draft.innovationProposal,t.balance.cash)};
  committed=round(Object.values(breakdown).reduce((a,b)=>a+b,0));cashAfter=round(t.balance.cash-committed-20);conservativeCashAfter=round(cashAfter- Math.max(0,purchase-vehicleCashWan));
 }catch{breakdown=null;blocked.push('现有草稿预算待核验，不能判断现金承受能力');}}

 if(p>end)blocked.push('赛季已结束');if(active)blocked.push('已有项目运行');if(t.status==='exited'||t.crisisPhase&&t.crisisPhase!=='normal')blocked.push('危机或退出状态');if(cashAfter!==null&&cashAfter<0)blocked.push('按现行提案预算口径现金不足');
 const scenario=[0,.5,1].map(factor=>{const tmp={};Investment.advance(tmp,20,1,c);let npv=-20,total=-20;const timeline=[{offset:0,netSavingWan:-20}];for(let i=1;i<=remaining;i++){const a=Investment.advance(tmp,0,i+1,c),net=round(a.savingsWan*factor-a.maintenanceWan);total+=net;npv+=net/1.02**i;timeline.push({offset:i,netSavingWan:net});}return {factor,netSavingWan:round(total),npvWan:round(npv),timeline};});
 return {basis:'actual-ai-project-rule-plus-teaching-sensitivity',nextPeriod:p<=end?p:null,remainingBenefitQuarters:remaining,launchWan:20,quarterlyBaselineSavingWan:round(c.headquartersAnnualWan/4*.1),quarterlyMaintenanceWan:1,discountRate:.02,active,otherDraftCommitmentsWan:committed,draftBudgetBreakdown:breakdown,cashAfterLaunchWan:cashAfter,conservativeCashAfterLaunchWan:conservativeCashAfter,blocked,scenarios:scenario,advice:blocked.length?'暂不建议启动':scenario[2].npvWan<=0?'本赛季内基准净现值不为正，建议暂缓':scenario[1].npvWan<=0?'基准净现值为正，但半收益情景不为正，先评估风险':'基准及半收益情景均为正，可提交团队讨论',warning:'税前费用节约测算；基准按现有引擎规则，0和50%为教学敏感性假设，不改变引擎。现金按现行提案预算项目测算，另列购车全款保守情形；20万元为拟启动金额，替代草稿AI启动金额而非重复相加。未计后续运营现金、债务到期或实际融资审批；并非正式预算审批。'};
}
const fields=[['revenue',1,'营业收入'],['directCost',-1,'直接成本'],['operatingExpenses',-1,'经营费用'],['depreciation',-1,'折旧'],['interestExpense',-1,'利息'],['nonOperatingIncome',1,'营业外收入'],['nonOperatingExpense',-1,'营业外支出'],['impairmentLoss',-1,'减值'],['incomeTax',-1,'所得税']];
function review(s,id){const catalog=require('../config/business-catalog.json'),valid=h=>{const rows=h?.rows?.filter(x=>x.teamId===id);if(rows?.length!==1)return null;const r=rows[0],is=r.statements?.incomeStatement,bs=r.byBusiness;if(!is||!Number.isFinite(is.netProfit)||fields.some(([k])=>!Number.isFinite(is[k]))||!Array.isArray(bs)||bs.length!==catalog.businesses.length||!catalog.businesses.every(b=>bs.filter(x=>x.id===b.id).length===1)||bs.some(b=>!['servedUnits','revenueWan','costWan','depreciationWan'].every(k=>Number.isFinite(b[k]))))return null;return r;};
 const rows=s.league.history.slice(-2).map(h=>({periodId:h.periodId,row:valid(h)}));const current=rows.at(-1),prior=rows.at(-2),previous=prior?.row?prior:null;if(!current)return {available:false,warning:'尚无已结算季度'};if(!current.row)return {available:false,periodId:current.periodId,warning:'本期企业或业务证据不完整，暂不生成利润桥及快巴复盘。'};
 const a=current.row,b=previous?.row,now=a.statements.incomeStatement,old=b?.statements.incomeStatement;
 const bridge=old?fields.map(([key,sign,label])=>({key,label,previousWan:old[key]??0,currentWan:now[key]??0,profitEffectWan:round(sign*((now[key]??0)-(old[key]??0)))})):[];
 const change=old?round(now.netProfit-old.netProfit):null,residual=old?round(change-bridge.reduce((n,x)=>n+x.profitEffectWan,0)):null;
 const businesses=a.byBusiness.map(x=>{const y=b?.byBusiness.find(v=>v.id===x.id),contribution=round(x.revenueWan-x.costWan-x.depreciationWan);return {id:x.id,active:x.active,servedUnits:x.servedUnits,revenueWan:x.revenueWan,contributionWan:contribution,changeWan:y?round(contribution-(y.revenueWan-y.costWan-y.depreciationWan)):null};});
 const largest=bridge.slice().sort((x,y)=>Math.abs(y.profitEffectWan)-Math.abs(x.profitEffectWan))[0];const fb=businesses.find(x=>x.id==='fastbus');
 return {available:true,periodId:current.periodId,previousPeriodId:previous?.periodId??null,profitWan:now.netProfit,profitChangeWan:change,bridge,residualWan:residual,businesses,questions:[largest?`${largest.label}对利润变动的算术影响为${largest.profitEffectWan}万元，哪些经营决策或环境变化值得核实？`:prior?'上期证据不完整，暂不进行环比归因。':'首期无环比基准，先记录经营假设。',`便民快巴收入${fb?.revenueWan??0}万元，直接贡献${fb?.contributionWan??0}万元，如何核实定价、线路与运力？`,'比较经营现金流和利润，提出下一季度可验证的经营假设。'],warning:'利润桥为报表科目算术分解，不是因果归因；业务直接贡献不等于企业净利润，不评价个人能力。'};
}
function build(s,a,role){if(a.host)return null;const t=s.league.teams.find(x=>x.id===a.teamId);return {investment:['finance','strategy','bot'].includes(role)?investment(s,t,s.teams[a.teamId].draft):null,review:role==='review'?review(s,a.teamId):null};}
module.exports={investment,review,build};
