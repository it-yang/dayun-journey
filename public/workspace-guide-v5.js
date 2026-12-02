'use strict';
(function(root){
 const pages={
 home:['先看驾驶舱，再进入组织治理中心完成本季度决策。','现金/净资产是期末余额；营业收入/净利润是已结算季度金额（万元）。累计利润观察榜不是综合冠军榜。'],
 market:['先比较共享市场池的供需及外部竞争，再决定经营业务和运力。','需求 = 成交 + 外部分流 + 未满足；不同市场池单位不同，不可直接相加。未满足需求不等于本组必得订单。'],
 business:['看业务是否已开放、交易单位及报价范围，再到治理中心修改有权限的经营字段。','报价为元/对应业务单位；运力权重是车队分配倾向，不是新增车辆数。快巴独立票务收入，不计入平台佣金。'],
 fleet:['先核对车辆余额、配置与资金，再决定购车或配置运力。','购置价为万元/辆；柴油汽油为元/升，纯电为元/千瓦时；维修与保险为元/车/年。购车消耗资金，折旧不等于现金支出。'],
 dispatch:['先预演可行班次，再按页面权限和审批规则提交运力约束。','车次、座位、里程、驾驶员工时与充电容量共同限制承运；代表日教学约束不是真实逐班排班。'],
 innovation:['从已开放的教学创新选项选择经营假设，核对成本、收入和审批后再决策。','试点投入不保证收益；创新业务是否启用由冻结政策决定，不与快巴票务重复计收。'],
 finance:['先看利润、现金流与资产负债，再看经营效率和风险。','金额为万元；ROIC为投入资本回报率，ROA为资产回报率，ROE为净资产回报率；留意表内季度/平均资本口径，分母无效时不计算。'],
 trade:['明确交易主体、条款、期限、金额及所需批准，再进入交易流程。','暂存不是已入账；季度结算执行，未通过审核不得视为成交；已入账记录不由普通撤销操作回滚。'],
 governance:['按岗位编辑草稿，CEO发起提案，成员按页面显示要求表决，CEO提交，主持人统一结算。','草稿未提交不算完成；提案冻结后修改须按原流程撤回；审批门槛以本场页面为准。'],
 ai:['先了解问题和假设，再查看顾问建议；由团队决定是否采纳。','AI建议与模拟预测不是实际经营结果；投入/调用预算与效果需区分，外部模型未配置时使用本地规则。'],
 teaching:['根据讲师安排完成讨论、复盘及评价。','个人评价和团队评价不是同一指标；仅按授权范围查看及提交，不公开其他成员私有内容。'],
 v5:['查看综合教学、参数来源及经营诊断；依据身份显示可用功能。','参数冻结后不得直接改当前赛季；教学假设、来源声明与真实独立审批不同。'],
 screen:['主持人用比赛大屏展示公开结果，避免展示私有凭证或草稿。','累计净利润榜是经营观察；综合冠军按已锁定的评分权重、团队评价和最终发布状态展示。']
 };
 const roleTips={CEO:'组织讨论、确认整体方案、发起提案并在通过审批后提交。',CFO:'核对现金、债务、投资与利润口径，按授权处理财务决策。',CMO:'关注市场需求、价格与客户竞争，按授权修改市场参数。',COO:'核对车辆、线路与运营能力，按授权调整运力。',HR:'关注组织协作、培养及评价，按授权操作。',STRATEGY:'协调战略与长期目标，复盘经营结果。',DIGITAL:'关注数字化和AI投入，核对预算与预期收益。',SERVICE:'关注服务能力与客户体验，按授权操作。'};
 function memberNext(state,period){
  const v=state.own?.decisionGuide,ceo=state.actor.role==='CEO';
  if(!v||v.period!==period+1)return '本组尚未提交：先核对市场、现金与运力，按岗位编辑及完成审批。';
  if(v.stage==='review_required')return '本组提案状态未核实：请刷新治理中心，不要重复提交。';
  if(v.stage==='exited')return '企业已退出经营：按讲师安排复盘或参与顾问活动，不再发起经营决策。';
  if(v.stage==='editing')return ceo?'本组正在编辑：组织分工并核对预算，确认方案后由CEO发起提案。':'本组正在编辑：完成本岗位工作，向CEO反馈，由CEO发起提案。';
  if(v.stage==='submitted')return '本组已提交：等待主持人统一结算。';
  if(!['voting','approval_ready'].includes(v.stage)||!Number.isInteger(v.approvals)||!Number.isInteger(v.minimum)||!Number.isInteger(v.missingRequired)||v.approvals<0||v.approvals>8||v.minimum<1||v.minimum>8||v.missingRequired<0||v.missingRequired>8||!['recused','approved','opposed','not_cast'].includes(v.myBallot))return '本组提案状态未核实：请刷新治理中心。';
  const ready=v.approvals>=v.minimum&&v.missingRequired===0;
  if(ready!==(v.stage==='approval_ready'))return '本组提案状态未核实：请刷新治理中心。';
  if(ready)return ceo?'已满足人数与必签审批条件：到治理中心核对并由CEO提交。':'已满足审批条件：等待CEO提交，不代替CEO操作。';
  const count='已同意 '+v.approvals+'/'+v.minimum+'，尚缺 '+v.missingRequired+' 个必签岗位。';
  if(v.myBallot==='recused')return count+'本季度已回避，等待其他成员完成审批。';
  if(v.myBallot==='not_cast')return count+'请查看本组已冻结提案后自主表决。';
  return count+'已完成本人表决，继续关注本组审批进度。';
 }
 function getGuide(state,page){
  if(!state?.actor||!Object.hasOwn(pages,page))return null;
  const host=state.actor.host===true;
  if((page==='screen'&&!host)||(page==='dispatch'&&host)||(page==='innovation'&&(host||!state.innovationEnabled)))return null;
  const progress=Array.isArray(state.progress)?state.progress:[],total=state.season?.totalQuarters,period=state.period;
  const known=[20,32,40].includes(total)&&Number.isInteger(period)&&period>=0&&period<=total&&progress.length===8&&new Set(progress.map(x=>x?.id)).size===8&&progress.every(x=>/^T[1-8]$/.test(x?.id)&&typeof x.submitted==='boolean');
  const submitted=known?progress.filter(x=>x.submitted).length:0,own=known?progress.find(x=>x.id===state.actor.teamId):null,done=known&&period===total;
  const next=(!known||(!host&&!own))?'提交状态未核实，请刷新后再操作。':done?'经营季度已结束：完成适用的年度评价和复盘，等待正式榜单发布。':host?(submitted===8?'八组均已提交：核对当前事件及暂存交易，确认无误后进入治理中心统一结算。':'当前 '+submitted+'/8 组已提交：提醒未完成组，等待全部提交后按规则结算。'):(state.own?.decisionGuide?.period===period+1&&state.own.decisionGuide.stage==='exited'?memberNext(state,period):own?.submitted?'本组已提交：等待主持人结算，不将草稿当作结果。':memberNext(state,period));
  const title=host?'主持人操作指南':'参赛人员操作指南';
  const steps=host?['发放独立身份凭证并讲解规则','确认赛制、冻结参数与事件','观察八组提交及待结算交易','统一结算、公开结果与组织复盘']:['识别岗位与权限','观察市场、业务及本组财务','分工决策、提案、表决、提交','等待统一结算并复盘调整'];
  return {title,steps,next,role:host?'主持人负责赛事控制与教学组织，不替学员绕过审批。':(roleTips[state.actor.role]||'按当前岗位权限操作，不代替其他成员审批。'),instruction:host&&page==='governance'?'核对八组提交、事件及暂存交易；按当前季度和权限统一结算，不代替参赛人员提案或表决。':host&&page==='home'?'先看驾驶舱与八组进度，再进入治理中心组织本季度经营。':pages[page][0],parameters:pages[page][1]};
 }
 const api={getGuide,pages:Object.freeze(Object.keys(pages))};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.DayunGuide=api;
})(globalThis);
