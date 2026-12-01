'use strict';
// Historical teaching evidence only. Never construct a live proposal or mutate the game.
const archived=require('../evidence/audit-v5/dec01-fastbus-unit-combined-recovery.json');
const trial=Object.freeze({routeId:'TEACH-LOCAL-35',distanceKm:35,priceYuan:18,relativeWeight:2,tripsPerDay:4,strategy:'cost-leadership',profile:'unit-contribution-v2'});
const profiles={'demand-expansion':32,'prolonged-contraction':40};
const round=n=>Math.round(n*100)/100;
function summarize(fastbus){
 if(fastbus?.completed!==32||fastbus.quarters!==1152||fastbus.positiveCandidateSeasons!==16||!Array.isArray(fastbus.blocks)||fastbus.blocks.length!==4)throw Error('快巴实验归档不完整');
 const rows=[];
 for(const [id,periods] of Object.entries(profiles)){
  const blocks=fastbus.blocks.filter(b=>b.profile===id);
  if(blocks.length!==2||new Set(blocks.map(b=>b.start)).size!==2||!blocks.every(b=>[0,4].includes(b.start)&&b.seasons===8&&b.quarters===8*periods&&b.parameterHash===blocks[0].parameterHash&&b.scoringHash===blocks[0].scoringHash&&b.rows.length===4&&b.rows.every((r,i)=>r.rotation===b.start+i&&r.applied===periods)))throw Error('快巴实验座次或版本不完整');
  const runs=blocks.flatMap(b=>b.rows);
  for(const r of runs)for(const t of [r.control,r.candidate])if(t.strategy!==trial.strategy||![t.profitWan,t.cashWan,t.fastbus?.contributionWan,t.fastbus?.revenueWan,t.fastbus?.servedUnits].every(Number.isFinite))throw Error('快巴实验经营证据无效');
  if(runs.some(r=>r.control.seat!==r.candidate.seat||r.candidate.fastbus.contributionWan<=0)||new Set(runs.map(r=>r.control.seat)).size!==8)throw Error('快巴实验对照证据不完整');
  const avg=(arm,read)=>round(runs.reduce((n,r)=>n+read(r[arm]),0)/8);
  const pair=read=>({control:avg('control',read),candidate:avg('candidate',read)});
  rows.push({id,periods,pairs:8,positiveCandidateSeasons:8,parameterHash:blocks[0].parameterHash,scoringHash:blocks[0].scoringHash,contributionWan:pair(t=>t.fastbus.contributionWan),ticketRevenueWan:pair(t=>t.fastbus.revenueWan),servedUnits:pair(t=>t.fastbus.servedUnits),profitWan:pair(t=>t.profitWan),closingCashWan:pair(t=>t.cashWan)});
 }
 return rows;
}
function build(league,f){
 const base={readOnly:true,source:'archived-teaching-paired-trial',runId:archived.fastbus.run,trial:{...trial},period:league.period,limitations:['合成35公里线路的32场确定性模拟；不是行业实测、独立随机样本或收益承诺。','贡献仅为票务收入减直接成本和折旧，不等于业务净利润。','候选方案同时调整线路、班次、票价及运力权重，不代表单因素因果效应。','只作为教学案例；不得自动改变草稿、需求、财务、审批或评分。']};
 let comparisons;try{comparisons=summarize(archived.fastbus);}catch{return {...base,status:'evidence_unavailable',comparisons:[],applicability:'reference_only',questions:[]};}
 const current=league.snapshot.businesses.fastbus,lines=league.config.lineMarketPolicy?.pools?.short_trip_shared??[],matches=lines.filter(l=>l.id===trial.routeId&&l.distanceKm===trial.distanceKm);
 const checks={businessUnlocked:f.nextPeriod!==null&&f.businesses.some(b=>b.id==='fastbus'&&b.active),dedicatedRouting:league.config.lineMarketPolicy?.vehicleRouting==='dedicated-quarter',teachingLinePresent:matches.length===1,priceWithinBounds:trial.priceYuan>=current.price.minPrice&&trial.priceYuan<=current.price.maxPrice,tripWithinBounds:trial.tripsPerDay<=current.fleet.tripsPerVehiclePerDay,profileMatches:league.config.strategyDecisionProfile===trial.profile,parameterMatches:comparisons.some(p=>p.parameterHash===league.parameterHash)};
 const sameConfiguration=Object.values(checks).every(Boolean);
 return {...base,status:'available',comparisons,checks,applicability:sameConfiguration?'same_teaching_configuration':'reference_only',questions:['先核对本组线路实际已结算贡献、可售容量和需求余量。','比较缩短运营距离与增加班次的里程、直接成本、折旧及成交影响。','测试票价与运力权重，不照搬18元；检查本组现金与其他业务机会成本。','在现有只读推演或团队提案中记录假设，人工审批后实施，次季复盘。']};
}
module.exports={build,summarize};
