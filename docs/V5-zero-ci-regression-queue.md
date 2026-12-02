# V5 统一候选零CI预检与集中验收队列

基线：a1083a8dc60a94d7461135da8eb9719788cc345b。不以此清单替代测试执行证据。全部任务状态及正式门禁保持不变。

| 顺序 | 验收 | 命令/范围 | 放行标准 |
|---|---|---|---|
| 1 | 新增独立模块及语法 | node --check public/field-help-v5.js；node --test tests/field-help-v5.test.js tests/financial-evidence-guard-v5.test.js tests/workspace-guide-v5.test.js | 0失败，保留真实输出 |
| 2 | 历史及参数追溯 | npm run check；npm run audit:v5 | 全部指纹与原始记录一致，扩展AUD37仍待验收 |
| 3 | 核心季度风险 | node --test tests/aud10-bank-conversion-continuity.test.js tests/p0-crisis-cashflow-release.test.js tests/pk03-close-v5.test.js tests/fastbus-quarter-parameter-chain-v5.test.js tests/dispatch-policy-v5.test.js | 资本、现金、业务独立收入、三表及错误回滚通过 |
| 4 | 全量源码 | npm test | 完整测试总数按实报，不预设通过数 |
| 5 | 原生浏览器 | 复用仓库现有原生工作台、治理、交易、安全与教学验收；补充AUD37首轮体验场景 | 真实浏览器无页面错误；玩家、主持人授权与引导一致 |
| 6 | 关单及发布 | 对照逐项验收矩阵，正式发布门禁G01/G02/G03独立保留 | 不以候选、静态核查或局部通过提前关单 |

执行环境：完整仓库与Node>=22可用时优先本地执行。Actions实际恢复后先核实执行器及预算，再决定一次综合验收；不新增不必要的CI。PR99失败根因未确认。

AUD10：连续债转股与旧决议拒绝已有候选，未实测。企业间债转股仍不支持，不擅自取消双边授权。
AUD12：自然零需求授信耗尽已有候选，未实测。正式引擎拒绝当前季度且原账不变是必要条件。
AUD22：360独立赛季不是标签重命名或合成记录；按真实事件/参数/座次覆盖及胜率复核，不人为指定冠军。
FB24：已有通用NPV/IRR/回收期数学函数，尚缺基于可追溯增量现金流的快巴车型比较与页面闭环；不把历史ROIC直接当投资现金流，不冒充已验收。

第7批补充：FB24只读车型比较及AUD22 45情景×8轮换计划已接入候选；优先执行node --test tests/fastbus-investment-v5.test.js。360场为计划不是已运行；必须使用同一冻结引擎与评分、真实结果去重后再判公平性。车型比较不含实际充电容量、税费、融资及终值，不用于直接批准购车。

第8批：公平性本地执行入口 `node tools/aud22-batch-run-v5.js /tmp/dayun-aud22-v5 0 8`；下一批 `... 8 8`，同目录可重跑失败场次；`node tools/aud22-batch-run-v5.js /tmp/dayun-aud22-v5 --report` 汇总完整计划及实际结果。每8场完整轮换为一个批次，共45批；先实跑第一批验证引擎兼容及成本，再决定后续规模。保存输出为独立证据，不使用正式比赛存档。当前仅执行批次控制纯逻辑，0场真实引擎新增。

第12批预检：追加AUD36上期利润表独立勾稽、AUD06实际可编辑性与来源一致性回归。独立模块队列补充 `node --test tests/debt-action-guard-v5.test.js tests/aud22-batch-v5.test.js tests/named-tender-evidence-v5.test.js tests/parameter-applicability-v5.test.js`，完整运行再执行参数、财务、快巴、权限集成。仓库本地克隆仍因DNS不可用，新增完整季度测试没有执行。

第13批：已在隔离Node v22.16.0环境实跑财务守卫7项、凭证失败限流4项、保险历史披露3项，14/14通过；源码和测试逐一匹配Git blob。正式HTTP、季度、浏览器、360场真实引擎实验均未执行；完整仓库DNS限制仍存在。追加 `node --test tests/insurance-history-chain-v5.test.js tests/financial-evidence-guard-v5.test.js tests/auth-failure-limit-v5.test.js` 至专项回归。

第14批：精确源码指南模块6/6通过（原4、新2），快巴投资比较采用冻结配置子树隔离复现3/3通过（不是整份tests/fastbus-investment-v5.test.js执行），AUD22执行器接口静态复核，不计入真实赛季。继续优先完整源码回归；字段帮助及练习、真实浏览器、360场仍待。
