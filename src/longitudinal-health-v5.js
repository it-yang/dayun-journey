'use strict';
// Restores the original RC4.1.6-02 eight-year health teaching view, adapted to the authoritative quarterly ledger.
const Season=require('./season-format');
const TRANSFORM=Object.freeze(['fastbus','airport_shuttle','custom_mobility_brokerage','enterprise_commute','digital_mobility_platform','tourism_charter','study_tourism']);
const TARGET=100000,HORIZON=8;
const finite=x=>typeof x==='number'&&Number.isFinite(x),sum=(rows,key)=>Math.round(rows.reduce((a,r)=>a+r[key],0)*100)/100;
function read(league,teamId){
 const years=Season.config(league.config.years).years,p=league.period;
 if(!/^T[1-8]$/.test(teamId)||!Number.isInteger(p)||p<0||p>years*4||!Array.isArray(league.history))throw Error('健康评价输入不合法');
 const rows=[],missingPeriods=[],invalidBusinessPeriods=[];const map=new Map();
 for(const h of league.history){const k=Season.parsePeriod(h.periodId,years);if(k>p)throw Error('存在未来季度记录');if(map.has(k))throw Error('重复季度记录');map.set(k,h);}
 const completeYears=Math.floor(p/4);
 for(let y=1;y<=completeYears;y++){
  const periods=[];
  for(let q=1;q<=4;q++){
   const k=(y-1)*4+q,id=Season.periodId(k,years),h=map.get(k),matches=h?.rows?.filter(r=>r.teamId===teamId)||[],r=matches[0],inc=r?.statements?.incomeStatement,bs=r?.statements?.balanceSheet;
   if(matches.length!==1||!finite(inc?.revenue)||!finite(inc?.netProfit)||!finite(bs?.cash)||!finite(bs?.totalEquity)||!finite(bs?.debt)){missingPeriods.push(id);continue;}
   const b=r.byBusiness||[],m=new Map(b.map(x=>[x.id,x])),fb=m.get('fastbus');
   const ok=m.size===b.length&&TRANSFORM.every(k=>finite(m.get(k)?.revenueWan))&&finite(fb?.costWan)&&finite(fb?.depreciationWan);
   if(!ok)invalidBusinessPeriods.push(id);
   periods.push({revenueWan:inc.revenue,profitWan:inc.netProfit,cashWan:bs.cash,equityWan:bs.totalEquity,debtWan:bs.debt,fastBusRevenueWan:ok?fb.revenueWan:null,fastBusContributionWan:ok?fb.revenueWan-fb.costWan-fb.depreciationWan:null,transformationRevenueWan:ok?TRANSFORM.reduce((s,k)=>s+m.get(k).revenueWan,0):null});
  }
  if(periods.length===4){const last=periods[3],completeBusiness=periods.every(r=>r.fastBusRevenueWan!==null);rows.push({year:y,revenueWan:sum(periods,'revenueWan'),profitWan:sum(periods,'profitWan'),cashWan:last.cashWan,equityWan:last.equityWan,debtWan:last.debtWan,fastBusRevenueWan:completeBusiness?sum(periods,'fastBusRevenueWan'):null,fastBusContributionWan:completeBusiness?sum(periods,'fastBusContributionWan'):null,transformationRevenueWan:completeBusiness?sum(periods,'transformationRevenueWan'):null});}
 }
 const complete=rows.length===completeYears&&!missingPeriods.length,last=rows.at(-1),lastThree=rows.slice(-3),has=complete&&rows.length>0,businessComplete=has&&!invalidBusinessPeriods.length;
 const criteria={revenue:has?last.revenueWan>=TARGET:null,cash:has?rows.every(r=>r.cashWan>=0):null,equity:has?rows.every(r=>r.equityWan>0):null,cumulativeProfit:has?sum(rows,'profitWan')>0:null,lastThreeProfit:has&&lastThree.length===3?lastThree.every(r=>r.profitWan>0):null};
 const status=!complete?'incomplete':years!==HORIZON?'nonEightYear':p!==HORIZON*4?'inProgress':Object.values(criteria).every(x=>x===true)?'qualified':'notQualified';
 return {teamId,policy:'RC4.1.6-health-v1-quarter-adaptation',status,configuredYears:years,settledQuarters:p,completeYears,excludedPartialYearQuarters:p%4,targetWan:TARGET,criteria,rows,missingPeriods,invalidBusinessPeriods,cumulativeProfitWan:has?sum(rows,'profitWan'):null,minYearEndCashWan:has?Math.min(...rows.map(r=>r.cashWan)):null,minYearEndEquityWan:has?Math.min(...rows.map(r=>r.equityWan)):null,fastBusCumulativeRevenueWan:businessComplete?sum(rows,'fastBusRevenueWan'):null,fastBusCumulativeContributionWan:businessComplete?sum(rows,'fastBusContributionWan'):null,transformationShare:businessComplete&&sum(rows,'revenueWan')>0?sum(rows,'transformationRevenueWan')/sum(rows,'revenueWan'):null,note:'复用原八年健康10亿元挑战五项标准；按四个已结算季度汇总年度流量、Q4读取年末存量。不评价不足一年的部分，不将5/10年判为原八年达标；不改变冠军分。转型收入按七个独立业务确认收入求和，快巴票务只计一次；快巴贡献扣分配折旧，和原年度模型并非相同成本口径。缺失业务证据不填造。'};
}
module.exports={read,TRANSFORM,TARGET,HORIZON};
