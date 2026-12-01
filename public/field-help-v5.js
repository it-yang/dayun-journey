'use strict';
(function(root){
const fieldMap={
  "governance": {
    "demand": "需求倍率：1为不变，0.8为需求减少20%，0为零需求；允许0–5。作用于当季市场池，不直接承诺成交。",
    "diesel": "柴油价格倍率：1为基准，1.2为上涨20%；允许0.01–5。",
    "gasoline": "汽油价格倍率：1为基准，1.2为上涨20%；允许0.01–5。",
    "electric": "电价倍率：1为基准，1.2为上涨20%；允许0.01–5。",
    "operatingCost": "非能源成本倍率：1为基准，1.1为增加10%；允许0.01–5。",
    "event-scenario": "选择预设教学事件，先预览倍率再确认发布；已有提案时受原冻结规则约束。",
    "rotate-team": "选择需要岗位轮换的企业；轮换须遵守本场治理规则。",
    "first": "选择参与轮换的第一位成员。",
    "second": "选择第二位成员；不要与第一位相同。",
    "eval-team": "选择本次年度团队评价对应的小组。",
    "eval-year": "填写已结束的经营年度，不是自然年份。",
    "evidence": "填写评价依据：实际经营结果、协作事实及具体例子，不填写他人敏感信息。",
    "credential-stop": "选择需停用的个人凭证；停用不改变审批门槛。",
    "credential-reason": "记录停用原因，恢复须重新签发凭证。",
    "lineTrips": "每辆车每日班次数；整数，0表示停开；留空采用现行默认值。受司机、车辆和能源约束。",
    "linePrices": "元/该业务交易单位；在本场报价上下限内填写，影响市场竞争。",
    "lineWeights": "线路运力分配权重，非车辆数；0表示不分配，留空采用自动分配。",
    "prices": "元/对应业务交易单位；注意报价上下限，降价可能提高竞争力但压缩收益。",
    "weights": "业务运力分配权重（相对比例），不是实际车辆数量；0表示不分配。",
    "service": "服务指数，无量纲，0.5–1.5；1为基准，影响市场吸引力，并可能产生服务投入。",
    "buy": "本季度采购总数量（辆），包含全款、分期和租赁数量，非负整数；注意现金、折旧与闲置风险。",
    "financeBuy": "采购总量中采用融资的数量（辆）；若赛局采用租赁合同则为其中租赁数量。不能额外增加采购总量；核对首付、偿债及授信。",
    "leaseBuy": "混合模式下采购总量中采用租赁的数量（辆）；分期与租赁数量之和不得超过采购总量，剩余为全款。",
    "aiInvestment": "AI项目投资（万元）；当前表单每20万元一档，实际许可及效益以本场政策为准。",
    "customerBids:price": "具名客户合同报价（元/服务单位）；中标后按合同锁价，不能保证中标。",
    "customerBids:years": "申请合同年限（1–3年）；实际期限受赛季末截断及履约规则约束。",
    "intelOrders": "情报采购数量，0为不购、1为购买；检查预算与授权范围。",
    "networkInvestmentWan": "分业务网络投入（万元），本期费用化，未来效果不保证；上限以页面为准。",
    "trainingWan": "培训投入（万元），本期费用化；组织能力和未来管理效率按冻结政策计算。",
    "marketingExtraWan": "追加营销投入（万元），本期费用化；吸引力提升不代表必然成交。",
    "reason": "描述整体经营方案与理由；提案后草稿冻结，需按正式流程变更。",
    "note": "团队讨论备注，不代替正式决策、审批或提交。",
    "rating-year": "0表示开局基线；其他值为已结束经营年度。",
    "reflection": "填写个人复盘依据与改进方向。",
    "peer": "选择互评对象，遵守授权及隐私要求。",
    "consent": "自愿同意相关评价记录处理；未同意不得视为授权。",
    "reflect-period": "填写已结算季度序号，例如1为第一年第一季度。",
    "reflect-text": "写清实际结果、原因和下一季度行动。",
    "delegate-target": "选择草稿代理对象；代理不等于代签、表决或提交权限。",
    "delegate-revoke": "选择要撤销的草稿代理授权。"
  },
  "ai": {
    "hostMinutes": "当季自动结算授权有效期（分钟），1–30；必须由主持人明确确认，且八组正式提交后才可自动结算一次。到期不强制结算，授权可撤销；不是课堂讨论时长。",
    "customEventJson": "受控事件倍率JSON；1为基准。发布前必须预览、确认并遵循事件冻结规则。",
    "simulationBusiness": "业务标识，例如fastbus为便民快巴；只选本场开放业务。",
    "simulationLine": "线路标识，留空调整全业务；推演不改变正式账本。",
    "proposalHypothesis": "写清经营假设、预期效果和风险；不自动执行。",
    "proposalBusiness": "选择受控推演业务；不是直接创建新业务。",
    "proposalPrice": "假设报价（元/对应业务单位），须在业务范围内。",
    "proposalWeight": "假设运力权重，不是新增车辆数。",
    "proposalService": "服务指数0.5–1.5，1为基准。",
    "mode": "选择当前提供的顾问或推演模式；建议不是承诺。",
    "external": "是否选择外部模型；以授权、配置和预算为准。",
    "consent": "外部数据处理须明确授权；请勿填写凭证或他人隐私。"
  },
  "teaching": {
    "selectTask": "选择已发布的教学任务，按当前阶段完成假设或复盘。",
    "hypothesis": "结算前记录可检验的经营假设，不事后改写。",
    "metric": "选择可量化观察指标，例如净利润（万元）、成交人次或资本回报率（%）。",
    "expected": "描述预期变化和判断成功的标准。",
    "observation": "根据已结算证据描述实际结果。",
    "explanation": "分析结果与假设差异，区分证据和推测。",
    "alternatives": "提出替代方案和对应风险。",
    "alternative": "提出替代方案和对应风险，说明为什么选择或放弃。",
    "nextAction": "根据已结算证据提出下一季度可执行的经营行动、责任和检验标准；不自动修改正式草稿。",
    "personal": "记录本人反思与行动，不填写他人敏感信息。"
  },
  "dispatch": {
    "kind": "选择班次、充电或其他已开放的排班动作。",
    "vehicle": "选择本组车辆；同一时间不得重复占用。",
    "day": "季度内第几天，整数；以当前季度有效天数为准。",
    "start": "从当天00:00起的分钟数，例如360=06:00。",
    "end": "从当天00:00起的结束分钟，420=07:00；须晚于开始。",
    "route": "选择有效线路；运力与班次须符合该线路规则。",
    "driver": "选择可用驾驶员；不得超工时或重复安排。",
    "direction": "选择运行方向，以本场线路配置为准。",
    "connector": "充电枪编号（整数）；同一时间不可重复占用。",
    "energy": "本次充入电量（kWh），受充电功率、时间和电池容量限制。",
    "socVehicle": "选择需要登记期初电量的纯电车辆。",
    "soc": "期初可用电量（kWh），不是百分比；受电池容量约束。",
    "capBusiness": "选择拟附加到正式草稿的业务运力上限；预演不等于已附加。",
    "historyPeriod": "已结算季度序号；历史记录按权限只读。",
    "completionStart": "模拟实际维修开始分钟：从当天00:00起算的整数，例如360=06:00；不得早于已审批维修窗口开始，且须早于实际结束。仅教学登记，不确认真实复运或新增费用。",
    "completionEnd": "模拟实际维修结束分钟：从当天00:00起算的整数；须晚于实际开始且不得超过已审批维修窗口结束。仅教学登记，不解除停运或重复入账。"
  },
"workspace":{
  "contractId": "唯一合同编号，不得重复使用。",
  "contractType": "合同类型决定条款及审批要求。",
  "counterparty": "选择符合合同类型的交易对方。",
  "startPeriod": "合同开始季度，例如Y1Q1。",
  "endPeriod": "合同结束季度，不得早于开始或超过赛季。",
  "resolutionId": "引用类型相符且有效的已通过股东决议。",
  "resolutionType": "选择与交易相符的决议类型。",
  "quorumPct": "出席门槛（百分数），50表示50%。",
  "approvalPct": "同意门槛（百分数），50.01表示50.01%。",
  "purpose": "说明交易目的、风险及授权范围。",
  "routeId": "线路经营权唯一编号，核对台账。",
  "ownerTeamId": "选择线路经营权登记所有人。",
  "bookValue": "账面价值（万元），不等于成交价。",
  "capitalType": "资本交易类型，暂存不等于入账。",
  "teamId": "选择危机动作执行企业。",
  "crisisType": "重整动作类型，核对审批及适用季度。",
  "term:committedUnits": "承诺服务量（合同单位），按运力和履约能力确定。",
  "term:unitPrice": "合同服务单价（元/业务单位），不等于万元。",
  "term:penaltyRate": "违约赔付比例0–2，0.1代表10%；按缺口与单价计算。",
  "term:defaultThreshold": "违约触发阈值0–1，0.5代表缺口达50%触发。",
  "term:rentPerPeriod": "每季度租金（万元），注意现金流。",
  "term:deposit": "押金（万元），不直接视为租金。",
  "term:maintenanceResponsibility": "选择车辆所有人或承租运营方承担维修责任。",
  "term:price": "资产或股权成交价（万元），不等于服务票价（元）。",
  "term:bookValue": "资产账面价值（万元），以台账为准。",
  "term:exclusive": "是否独家经营权，不绕过市场准入。",
  "term:sharesPct": "股权转让比例（百分数），10代表10%。",
  "term:carryingValue": "投资账面价值（万元）。",
  "term:revenueShare": "联营收入分成用0–1小数，0.6代表60%；各方合计1。",
  "term:costShare": "联营成本分摊用0–1小数，0.4代表40%；各方合计1。",
  "term:teamId": "合作企业编号，须符合合同主体。",
  "term:businessId": "对应业务ID，例如fastbus；须匹配市场池。",
  "term:marketPoolId": "市场池ID，不重复计算共享需求。",
  "term:vehicleId": "车辆唯一编号，核对所有权及状态。",
  "term:routeId": "线路经营权编号，须与台账一致。",
  "term:customerId": "客户编号，须匹配合同对方。",
  "term:customerName": "教学客户名称，不填真实个人敏感信息。",
  "struct:id": "交易唯一编号，撤销或已入账编号不得随意复用。",
  "struct:resolutionId": "引用有效且类型相符的股东决议。",
  "struct:creditorResolutionId": "引用出借方已通过的有效决议。",
  "struct:principal": "本金（万元），核对授信、出借方现金与偿债能力。",
  "struct:annualRate": "年利率（百分数），6代表6%。",
  "struct:amount": "增资、偿债或救助金额（万元），以交易类型为准。",
  "struct:preMoneyValuation": "投前估值（万元），影响新增股权与原股东稀释。",
  "struct:sharesPct": "股权比例（百分数），10代表10%；不得超过持股。",
  "struct:price": "成交价（万元），与账面价值分开。",
  "struct:carryingValue": "投资账面价值（万元）。",
  "struct:assumedLiabilities": "承接负债（万元）。",
  "struct:cashRepayment": "现金偿债金额（万元）。",
  "struct:haircut": "债务减免额（万元），需相应授权。",
  "struct:debtToEquity": "债转股金额（万元），受支持债务类型及审批限制。",
  "struct:assetProceeds": "资产处置收入（万元），不等于账面价值。",
  "struct:administrationFees": "清算费用（万元）。",
  "struct:reviewedContractIds": "实际核查的合同编号，逗号分隔。",
  "struct:assetId": "有效资产编号，核对所有权。",
  "struct:debtId": "有效债务编号，核对债权债务关系。",
  "struct:deliveredUnits": "实际履约量（合同单位），不等于收入。",
  "struct:assetBookValue": "资产账面价值（万元），须符合结算台账。",
  "struct:sourceSettlementId": "引用已确认来源结算，不凭空增加收入。",
  "struct:grossRevenue": "已确认营业收入（万元），联营不得重复确认。",
  "struct:directCost": "已确认直接成本（万元），按约定归集。",
  "struct:revenueAlreadyRecognized": "确认来源收入已入账，避免重复确认。",
  "struct:hostApproved": "仅在主持人实际确认后勾选，不替代服务端授权。",
  "struct:sellerConsent": "仅在出售方实际同意后勾选。",
  "struct:buyerConsent": "仅在购买方实际同意后勾选。",
  "struct:creditorConsent": "仅在债权方实际同意后勾选。"
},
"innovation":{
  "hypothesis": "描述行李寄存创新假设，文字不直接执行。",
  "price": "服务单价（元/单），须符合冻结范围。",
  "capacity": "季度服务容量（单），非负整数。",
  "assumed": "假设成交量（单），不是市场实际分配。"
},
"v5":{
  "team": "选择有权限查看的小组。",
  "period": "已结算季度序号，非自然年份。",
  "clockMinutes": "课堂倒计时（分钟），1–120；到期只提醒，不自动结算。",
  "mode": "选择赛前难度模板，锁定后遵守原规则。",
  "event": "选择待预览事件，确认前不改变经营。",
  "diagnosis": "引用可核查证据描述企业问题。",
  "strategy": "提出战略及优先顺序，不替代正式审批。",
  "action": "写出具体行动。",
  "metric": "选择可度量指标并明确单位。",
  "target": "与指标使用相同单位。",
  "owner": "选择负责行动的岗位。",
  "due": "行动完成期限为开局第一年相应季度。",
  "reviewIndex": "已到期行动编号，从1开始。",
  "reviewExecution": "实际执行情况，已执行不等于目标达成。",
  "reviewNote": "提供证据与差异说明，避免他人隐私。",
  "dividendAmount": "拟分配股利（万元），正数、最多两位小数，不能超过最新已关账现金与正留存收益的较小值。仅本组CEO/CFO教学预审，不形成付款、股东决议或会计凭证；法定储备、税费及收款主体仍待确认。",
  "role": "AI顾问角色，按权限和预算调用。",
  "consent": "本人明确同意发送匿名摘要时勾选，不包含凭证。"
}
};
function explain(page,field,part='',id=''){
 if(!Object.hasOwn(fieldMap,page))return null;
 const map=fieldMap[page],key=field&&part?field+':'+part:field||id;
 if(Object.hasOwn(map,key))return map[key];
 if(page==='governance'&&/^r-(strategy|finance|market|operations|collaboration|reflection)$/.test(id))return '1–5分教学评价；根据具体事实评分，不等同经营利润。';
 if(page==='governance'&&/^intel-note-/.test(id))return '说明情报的实际使用情况；不将观察结果认定为因果收益。';
 if(page==='teaching'&&/^plan-(30|60|90)-(action|owner|metric|baseline|target)$/.test(id))return '现实企业30/60/90天行动计划：明确行动、责任、量化指标、当前基线和目标；不写游戏内虚拟结果作为真实基线。';
 if(page==='teaching'&&/^T[1-8]-(evidence|reasoning|alternatives|actionability|feedback)$/.test(id))return '讲师依据可核查证据评价，填写具体反馈；不替代正式冠军评分。';
 return null;
}
function practice(choice){
 const scenarios={baseline:{price:16,served:1000},discount:{price:12,served:1200},premium:{price:20,served:800}};
 if(!Object.hasOwn(scenarios,choice))return null;
 const {price,served}=scenarios[choice],revenue=price*served,variable=10*served,fixed=3000;
 return {price,served,revenue,variable,fixed,contribution:revenue-variable-fixed};
}
function readiness(s){if(s?.actor?.host!==true)return null;const total=Number(s.seasonYears)*4,period=s.period,p=s.progress;if(![20,32,40].includes(total)||!Number.isInteger(period)||period<0||period>total||!Array.isArray(p)||p.length!==8||new Set(p.map(x=>x?.id)).size!==8||p.some(x=>!/^T[1-8]$/.test(x?.id)||typeof x.submitted!=='boolean'))return {status:'unknown',message:'提交状态不完整，请刷新；不可据此认定可结算。',pending:[]};if(period===total)return {status:'complete',message:'赛季经营已结束，请完成评价与榜单复盘。',pending:[]};const pending=p.filter(x=>!x.submitted).map(x=>x.id);return {status:pending.length?'waiting':'ready_for_review',message:pending.length?'尚有 '+pending.length+' 组待提交：'+pending.join('、')+'。':'八组均已提交，请核对事件、合同及暂存资本动作后再结算。',pending};}
function recovery(message){const m=String(message??'');
if(/教学完成时段须位于已审批维修窗口内/.test(m))return '建议：核对已审批的日期、开始与结束分钟；完工登记不改变原停运或费用。';
if(/原维修计划已登记完工/.test(m))return '建议：刷新历史登记查看已保存的完工记录，不重复提交。';
if(/缺少原审批排班证明|维修窗口不存在或重复|历史排班证明损坏|历史排班与结算不一致|历史排班原件指纹不一致/.test(m))return '建议：核对本组原审批排班与结算历史；证据异常交主持人复核，不重建或补写历史。';
if(/排班资源或经营事件已变化|排班预演指纹已变化|排班约束过期|排班附件版本或审批状态冲突/.test(m))return '建议：刷新本组季度、经营事件及资源，重新校验排班；仅未提交草稿可按原权限修改。';
if(/充电后SOC超过有效电池容量/.test(m))return '建议：核对当前电量、车辆有效电池容量与充电量（kWh），减少补能量或调整时间。';
if(/仅本组CEO或COO登记教学维修完工/.test(m))return '建议：由本组获授权的CEO或COO按原窗口登记，不借用其他账号。';if(/版本冲突|版本无效|预览失效|版本.*状态|状态.*版本/.test(m))return '建议：刷新页面，核对最新状态及季度，重新发起本次操作。';if(/八组未全部完成审批|八组.*未.*提交/.test(m))return '建议：查看各组提交进度，提醒未完成组按审批流程处理。';if(/无岗位字段权限|禁止修改|无权限|仅主持人/.test(m))return '建议：检查岗位、提交状态及权限，不要借用他人凭证。';if(/现金缺口超过授信|授信不足|借款超过授信/.test(m))return '建议：核对现金与负债，调整投资、运力或资金安排；不得绕过授信限制。';if(/联营.*合计100%/.test(m))return '建议：收入分成与成本分摊分别使用0–1小数，各自合计1。';if(/危机保护.*禁止新增经营交易/.test(m))return '建议：保护/复核期不得新增客户服务、联营或租入合同，也不得推进未生效经营合同；已生效合同仍按原规则履约或赔付，经批准的资产处置、救助和重整按对应流程办理。';if(/危机保护/.test(m))return '建议：查看企业危机阶段与允许动作，按原规则制定救助或重整方案。';return '';}
function investmentPractice(choice){
 const choices={defer:{buy:0,finance:0},cash:{buy:1,finance:0},finance:{buy:1,finance:1},expand:{buy:2,finance:1}};
 if(!Object.hasOwn(choices,choice))return null;
 const {buy,finance}=choices[choice],price=8500,down=1700,principal=(price-down)*finance,openingCash=10000,openingDebt=3000,creditLimit=10000,operatingCash=1000;
 const initialCash=(buy-finance)*price+finance*down,remainingCash=openingCash-initialCash+operatingCash,closingDebt=openingDebt+principal;
 const nextPrincipal=(Math.floor((price-down)/12)+((price-down)%12?1:0))*finance,nextInterest=Math.round((price-down)*.06/4)*finance;
 return {buy,finance,assetWan:buy*price/100,cashPurchaseWan:initialCash/100,additionalDebtWan:principal/100,closingCashWan:remainingCash/100,closingDebtWan:closingDebt/100,nextDebtPaymentWan:(nextPrincipal+nextInterest)/100,withinCash:remainingCash>=0,withinCredit:closingDebt<=creditLimit};
}
function cashPractice(choice){
 const cases={prompt:{collected:10000},delayed:{collected:4000},overdue:{collected:0}};
 if(!Object.hasOwn(cases,choice))return null;
 const {collected}=cases[choice],revenue=10000,cost=7000,openingCash=2000,openingDebt=9000,creditLimit=10000;
 const before=openingCash+collected-cost,needed=Math.max(0,-before),available=creditLimit-openingDebt;
 return {revenueWan:revenue/100,profitWan:(revenue-cost)/100,receivableWan:(revenue-collected)/100,cashBeforeFinanceWan:before/100,requiredLoanWan:needed/100,availableCreditWan:available/100,canSettle:needed<=available,closingCashWan:needed<=available?(before+needed)/100:null,closingDebtWan:needed<=available?(openingDebt+needed)/100:null};
}
const api={explain,practice,readiness,recovery,investmentPractice,cashPractice};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
root.DayunFieldHelp=api;
const page={'/governance':'governance','/ai':'ai','/teaching':'teaching','/dispatch':'dispatch','/innovation':'innovation','/v5-center':'v5','/':'workspace'}[location.pathname];
if(!page)return;
if(page==='workspace'){
 const mount=document.getElementById('practicePanel');
 if(mount){
 const select=mount.querySelector('select'),out=mount.querySelector('output');
 function update(){const r=practice(select.value);if(r)out.textContent='收入 '+r.revenue+' 元；变动成本 '+r.variable+' 元；固定成本 '+r.fixed+' 元；简化经营贡献 '+r.contribution+' 元。';}
 select.addEventListener('change',update);update();
 document.addEventListener('dayun-workspace-logout',()=>{select.value='baseline';update();mount.open=false;});
 }
}
if(page==='workspace'){
 const exercises=[['investmentPracticePanel',investmentPractice,r=>'采购 '+r.buy+' 辆（其中融资 '+r.finance+' 辆）；新增资产 '+r.assetWan+' 万元；首期购车现金 '+r.cashPurchaseWan+' 万元；期末现金 '+r.closingCashWan+' 万元；期末债务 '+r.closingDebtWan+' 万元；下季度新增融资本息 '+r.nextDebtPaymentWan+' 万元。'],['cashPracticePanel',cashPractice,r=>'利润 '+r.profitWan+' 万元；应收 '+r.receivableWan+' 万元；融资前现金 '+r.cashBeforeFinanceWan+' 万元；需借款 '+r.requiredLoanWan+' 万元；剩余授信 '+r.availableCreditWan+' 万元。'+(r.canSettle?'本例可结算；期末现金 '+r.closingCashWan+' 万元、债务 '+r.closingDebtWan+' 万元。':'授信不足：本例拒绝结算，不产生虚假借款或负现金。')]];
 for(const [id,calculate,format] of exercises){const m=document.getElementById(id);if(!m)continue;const sel=m.querySelector('select'),out=m.querySelector('output'),initial=sel.value,update=()=>{const r=calculate(sel.value);out.textContent=r?format(r):'请选择练习情景。';};sel.addEventListener('change',update);update();document.addEventListener('dayun-workspace-logout',()=>{sel.value=initial;update();m.open=false;});}
}
const style=document.createElement('style');style.textContent='.field-help-v5{position:fixed;z-index:10000;right:12px;bottom:12px;box-sizing:border-box;width:min(420px,calc(100% - 24px));padding:10px 12px;border:1px solid #55d9d1;border-left:3px solid #55d9d1;border-radius:8px;background:#102b3b;color:#e0eff9;box-shadow:0 4px 16px #0005;font:14px/1.55 system-ui,sans-serif;white-space:normal;overflow-wrap:anywhere;pointer-events:none}.field-help-v5[hidden]{display:none!important}';document.head.append(style);
let active=null,previous=null;
const tip=document.createElement('div');tip.id='dayun-field-help-v5';tip.className='field-help-v5';tip.setAttribute('role','status');tip.hidden=true;document.body.append(tip);
function clear(){if(active){if(previous===null)active.removeAttribute('aria-describedby');else active.setAttribute('aria-describedby',previous);}active=null;previous=null;tip.hidden=true;tip.textContent='';}
function show(el){if(active===el)return;clear();const term=el.dataset.termPath,structured=el.dataset.structuredKey;const key=page==='workspace'?(term?'term:'+term.split('.').at(-1):structured?'struct:'+structured:el.name):el.dataset.field||'';const info=explain(page,key,el.dataset.part||'',el.id);if(!info)return;active=el;previous=el.getAttribute('aria-describedby');el.setAttribute('aria-describedby',[previous,tip.id].filter(Boolean).join(' '));tip.textContent='参数说明：'+info;const upper=el.getBoundingClientRect().top>root.innerHeight/2;tip.style.top=upper?'12px':'auto';tip.style.bottom=upper?'auto':'12px';tip.hidden=false;}
document.addEventListener('focusin',e=>{const el=e.target;if(el.matches('input:not([type=password]),select,textarea'))show(el);else clear();});
document.addEventListener('focusout',e=>{if(e.target===active)clear();});
document.addEventListener('dayun-workspace-logout',clear);
// Rendering a refreshed form may detach its focused field without a blur event.
if(typeof MutationObserver!=='undefined')new MutationObserver(()=>{if(active&&!active.isConnected)clear();}).observe(document.body,{childList:true,subtree:true});
})(globalThis);
