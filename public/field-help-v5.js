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
    "buy": "本季度全款购置数量（辆），非负整数；注意现金占用、折旧与闲置风险。",
    "financeBuy": "本季度融资购置数量（辆），非负整数；仅启用时可用，核对首付、偿债与授信。",
    "leaseBuy": "本季度租赁购置数量（辆），非负整数；仅启用时可用，核对租赁负债及合同条件。",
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
    "hostMinutes": "建议的课堂讨论时长（分钟），1–30；不是自动结算倒计时。",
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
    "historyPeriod": "已结算季度序号；历史记录按权限只读。"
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
const api={explain,practice};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
const page={'/governance':'governance','/ai':'ai','/teaching':'teaching','/dispatch':'dispatch','/':'workspace'}[location.pathname];
if(!page)return;
if(page==='workspace'){
 const mount=document.getElementById('practicePanel');
 if(!mount)return;
 const select=mount.querySelector('select'),out=mount.querySelector('output');
 function update(){const r=practice(select.value);if(r)out.textContent='收入 '+r.revenue+' 元；变动成本 '+r.variable+' 元；固定成本 '+r.fixed+' 元；简化经营贡献 '+r.contribution+' 元。';}
 select.addEventListener('change',update);update();
 document.getElementById('logout').addEventListener('click',()=>{select.value='baseline';update();mount.open=false;});
 return;
}
const style=document.createElement('style');style.textContent='.field-help-v5{margin:6px 0 12px;padding:8px 10px;border-left:3px solid #55d9d1;background:#102b3b;color:#e0eff9;font:14px/1.55 system-ui,sans-serif;white-space:normal;overflow-wrap:anywhere}.field-help-v5[hidden]{display:none!important}';document.head.append(style);
let active=null,previous=null;
const tip=document.createElement('div');tip.id='dayun-field-help-v5';tip.className='field-help-v5';tip.setAttribute('role','status');tip.hidden=true;
function clear(){if(active){if(previous===null)active.removeAttribute('aria-describedby');else active.setAttribute('aria-describedby',previous);}active=null;previous=null;tip.remove();tip.hidden=true;}
function show(el){if(active===el)return;clear();const info=explain(page,el.dataset.field||'',el.dataset.part||'',el.id);if(!info)return;active=el;previous=el.getAttribute('aria-describedby');el.setAttribute('aria-describedby',[previous,tip.id].filter(Boolean).join(' '));tip.textContent='参数说明：'+info;el.insertAdjacentElement('afterend',tip);tip.hidden=false;}
document.addEventListener('focusin',e=>{const el=e.target;if(el.matches('input:not([type=password]),select,textarea'))show(el);else clear();});
document.addEventListener('focusout',e=>{if(e.target===active)clear();});
})(globalThis);
