'use strict';
// Original formative teaching cases. Answers stay on server; not a validated psychometric instrument.
const forms={pre:[
 ['strategy','两条线路资源只能支持一条。甲市场大但竞争激烈，乙需求较小但利润稳定。先做什么？',['比较需求、成本及风险，再选择','只选市场最大者','平均分车，无需测算'],0,'战略应结合资源、回报及风险。'],
 ['finance','一季利润为正，应收账款增加且现金下降，应如何判断？',['利润为正即无风险','核查回款和现金流，再判断偿债能力','把应收账款当现金'],1,'利润与现金流不同。'],
 ['market','便民快巴票务收入100万元，平台代销佣金5万元。两项是不同业务的实际收入，应如何归集？',['快巴收入105万元另加佣金5万元','只记佣金','快巴100万元，独立佣金5万元'],2,'独立票务收入与撮合收入分开，不重复确认。'],
 ['operations','一条线盈亏平衡上座率120%，现有票价和成本不变。怎么办？',['只靠增加上座率即可盈利','重新评估票价、班次、车型与退出方案','超过100%载客'],1,'容量约束不可突破，应调整经营结构。'],
 ['collaboration','运营与财务对购车方案有分歧，谁应决定？',['按授权提出备选方案，团队审批','运营直接购车','绕过审批'],0,'重大决策应遵循授权和集体审批。'],
 ['reflection','经营结果低于计划，复盘第一步是什么？',['归咎于某个人','只重写目标','核对计划假设与实际数据'],2,'复盘从证据和假设差异开始。']
],post:[
 ['strategy','竞争者降价后，本企业的高服务客户仍稳定。应如何应对？',['无条件跟随最低价','比较目标客群、贡献利润与竞争反应','停止所有营销'],1,'策略应考虑细分市场及利润，而非机械跟价。'],
 ['finance','购车使资产和借款同时增加。判断投资可行性最重要的是？',['只看资产增加','只看营业收入','比较未来现金流、资本回报与债务偿付'],2,'资本决策需要回报与现金偿付共同验证。'],
 ['market','快巴联营重新分配已确认的外部票款。集团合并时应如何处理？',['外部票款只计一次，抵销内部往来','再次确认全额外部票款','所有票款均冲销'],0,'内部往来抵销不应消灭真实外部收入。'],
 ['operations','长途线路满载仍亏损，短途线路运力闲置。怎样调整？',['突破驾驶时长约束','依据单线成本和需求调整运力及票价','继续增购长途车辆'],1,'运力优化需遵守安全约束并测算单线收益。'],
 ['collaboration','营销预算与财务现金约束冲突，应如何处理？',['营销总监独自提交','忽略现金约束','共同比较方案，遵循审批及预算约束'],2,'跨岗位协同必须在授权与预算边界内。'],
 ['reflection','新策略利润提高但同期市场需求也上升，如何评估策略？',['用对照和实际数据区分策略与环境影响','直接把全部增长归因于策略','只比较最终排名'],0,'应区分环境变化与决策效果。']
]};
const version='case-v1';
function questions(phase){return forms[phase].map(([id,prompt,options])=>({id,prompt,options:[...options]}));}
function grade(phase,answers){const f=forms[phase];if(!f||!answers||typeof answers!=='object'||Array.isArray(answers)||Object.keys(answers).length!==f.length||!f.every(([id,,,])=>Object.hasOwn(answers,id)&&Number.isInteger(answers[id])&&answers[id]>=0&&answers[id]<=2))throw Object.assign(Error('须完成全部六道案例题，选项为0–2整数'),{code:'INVALID'});const items=f.map(([id,,,correct])=>({id,correct:answers[id]===correct}));return {version,answers:structuredClone(answers),correctCount:items.filter(x=>x.correct).length,total:items.length,items};}
function feedback(phase){return forms[phase].map(([id,,,correct,explanation])=>({id,correct,explanation}));}
module.exports={version,questions,grade,feedback};
