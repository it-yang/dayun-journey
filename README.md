# 大运征途｜V5.0 统一主工程 RC15（非正式发布）

**RC15（当前唯一主线）**：主持人联合发布教学任务与限时自动结算授权，中断后经明确确认恢复。专项35项通过；最终全量回归状态见发布元数据。详见 `docs/V5-RC15自主主持教学联动与恢复报告.md`。

**RC14（历史版本）**：可选 AI 情报采购，季度费用化、配额、审批、取消与使用结果跟踪。`DAYUN_AI_INTEL=1` 仅用于新赛季，真实模型账与模拟经营账隔离。详见 `docs/V5-RC14 AI情报采购与经营资源报告.md`。

**RC13（历史审计修订）**：全历史审计修订，不改变RC12运行功能。更新47问、36任务及发布元数据，详见 `docs/V5-RC13全历史迭代复盘.md`。

**RC12（运行功能基线）**：主持人明确授权当季1–30分钟自动结算；末组正式提交后执行一次，保留人工接管与原审批。详见 `docs/V5-RC12自主主持授权报告.md`。

**RC11（历史版本）**：证据化个人改进行动跟踪、非计分里程碑、结算培训效能汇总及可选双向授权互评唯一通道。详见 `docs/V5-RC11人才成长与组织效能报告.md`。

**RC10（历史版本）**：赛前岗位名称映射（固定岗位继承）、当季草稿字段代理与即时撤销。启用示例 `config/role-delegation-rc10.example.json`；默认关闭，代理不代签、不代表决、不转移CEO权力。

**RC9（历史版本）**：可选关键岗位必签、非CEO当季表决回避、团队复盘共同确认。见 `docs/V5-RC9组织治理与团队确认报告.md`。原有经营引擎及评分不变。

**RC8（历史）**：108组快巴经济性校准实验，35km虚拟走廊配置及可选成本领先贡献导向策略。默认参数及冠军评分不变。策略集中度未解决。详见 `docs/V5-RC8战略与快巴经济性校准报告.md`。

**RC7（历史）**：可选11类业务模拟留存参与后续季度竞争；受控营销回放与五年八座次真实策略回放。新赛季使用 `DAYUN_GOV_DIR=governance-retention DAYUN_CUSTOMER_RETENTION=1 DAYUN_LINE_COMPETITION=1 npm run governance`；恢复存档去掉配置开关。公平性集中度未通过，详见 `docs/V5-RC7市场经营综合验收报告.md`。

**RC6（历史）**：新增本组已结算线路经营报表、赛前离线拓扑编辑及正式配置校验；原有审批开停线机制复用。编辑器 `public/line-config-editor-v5.html`，校验 `node tools/line-config-editor-v5.js --validate 文件名.json`，仅新赛季可用 `DAYUN_LINE_CONFIG` 启动。详见 `docs/V5-RC6线路网络经营融合报告.md`。

**RC5（历史）**：新增可选九条线路外部交通竞争及最近季度公开分流表。新赛季使用 `DAYUN_GOV_DIR=governance-external-demo DAYUN_LINE_COMPETITION=1 npm run governance`；默认关闭，既有赛季恢复沿用冻结参数。详见 `docs/V5-RC5线路外部竞争融合报告.md`。

**历史RC4**：在RC3基础上恢复具名企业通勤竞标、锁价履约和共享需求容量防重复核算。新赛季可用 `DAYUN_GOV_DIR=governance-tender-demo DAYUN_NAMED_TENDER=1 DAYUN_BUSINESS_NETWORK=1 npm run governance`。默认关闭、旧存档保持原参数。详见 `docs/V5-RC4具名客户竞标融合报告.md`。

本包以 RC4.4.0 最新交易表单、参数校准和部署预检代码为冻结基线。内部引擎版本保留 RC4.4.0，发行候选标识为 V5.0 RC；并非已正式发布。六大核心业务包含独立便民快巴票务，默认八组八年32季度，支持5/8/10年、每组6/7/8人。

**历史RC1主工程融合版（2026-11-28）**：基于用户重新上传的完整PK06工程，实际接入后续9份增量中的15条有效源码及配置，统一全量回归877/877。工作台新增“综合教学与经营分析”；原正式冠军规则保留。详见 `docs/V5-统一主工程融合报告.md` 与 `evidence/v5-merge/full.log`。原生浏览器、真实外部模型、完整策略回放及现场发布仍待验收。下方历史版本说明仅供追溯，不覆盖此处。

**历史RC2**：恢复RC4.1.6-02原始工程，复现36场历史八年金样本，新增5/10年代表样本，AUD-01/02软件范围关闭，剩余32项。恢复长期经营健康评价，接入统一工作台；完整回归882/882通过；六个历史检查点42条差异路径已登记，网络投资及跨代迁移继续开放。详见 `docs/V5-RC2历史融合与原始回放报告.md`。

## 快速开始（本机教学）
需要 Node.js 22+；CSV转换需要 Python 3。无须安装 npm 第三方依赖。
```bash
export DAYUN_GOV_DIR="$HOME/dayun-v5-training"
export DAYUN_JOURNAL_MODE=1
export DAYUN_TEAM_SIZE=8
export DAYUN_SEASON_YEARS=8
node deployment/preflight-440.js
npm run governance
```
浏览器访问 http://127.0.0.1:8790 。首次启动的凭证在私有数据目录的 credentials.json 中，仅主持人逐人安全分发。切勿分享整份凭证。若端口冲突，设置 DAYUN_PORT；已有赛局不得覆盖参数或删除锁。实际联网须由IT按部署手册配置HTTPS及访问控制，不直接暴露Node端口。外部AI默认关闭。

## 交付入口
- `docs/RC440-部署交接手册.md`：正式部署、备份与恢复。
- `workshop/RC440-工作坊运行与验收手册.md`：规则、主持人、学员、两天工作坊及验收。
- `docs/V5-发布门禁.md`：最终外部验收责任及放行标准。
- `config/经营参数校准采集表-440.csv`：真实数据采集表；`tools/import-calibration-csv-440.py`：导入。
- `config/RC440-release-gates.json`：机器可读门禁；`SHA256SUMS.txt`：本包文件指纹。
- `npm test`、`npm run check`、`npm run audit`：源码验证；测试会在 evidence/ 生成模拟数据。

历史报告中的旧版本、旧测试数量和旧交互说明只用于追溯；当前交易默认使用结构化表单。所有经营数据为教学模拟，未获实际企业审核前不得称为真实校准版。

## V5.0 历史遗留统一审计（任务包01）
- `config/audit-v5.json` 为当前统一台账；历史17E/17J文件保留为只读追溯快照。129条记录不等于129个开发任务。
- `public/project-audit-v5.html` 可直接离线打开，不需要启动经营服务。更新台账后运行 `npm run audit:v5`、`node tools/render-audit-v5.js`，并重新生成发行文件指纹。看板不直接写入台账。
- 本次仅关闭台账建设范围，不关闭剩余34项历史任务或3项外部门禁。不改变经营引擎及运行时版本。

## PK-02 第二批：代表日调度约束
- `src/dispatch-policy.js`：可选教学约束，实际限制季度市场运力；原规则默认不变。
- `config/dispatch-policy.example.json`：教学示例。只在新赛局的 `config/league.json` 中加入 `dispatchPolicy` 对象（示例文件的内容），不修改运行中的赛局；CSV校准工具未开放该组参数。不得将示例当成实测运营数据。
- `docs/PK02-dispatch.md`：假设、边界及验收；`evidence/pk02-dispatch/`：专项和全量日志及对照数据。
- 当前实际全量回归597项通过。AUD-33/AUD-34保持部分完成；三项正式发布门禁不变。

## PK-02 第三批：教学生命周期

在新赛局的 league 配置中显式同时设置 `dispatchPolicy` 与 `lifecyclePolicy`（参考 config 下两个 example JSON）。默认不启用，不修改已有赛局的参数指纹。累计里程源于主季度模拟子账；达到阈值后下一季度整季停运保养/更换服务，服务费计入经营费用，保养完成后下季恢复可用。纯电可用容量受 SOH 影响；不是连续 SOC 或真实维修、充电记录。更换为费用化服务，不是组件资本化；事故、续保、融资租赁及真实运营记录仍待融合。全量 601/601 通过；详细见 evidence/pk02-lifecycle。

## PK-02 第四批：事故保险及车辆融资报价
- 可选 `lifecyclePolicy.insurance`，示例 `config/insurance-policy.example.json`。保险费用沿用既有直接成本，独立确认事故损失和保险赔付。默认赛局行为不变。
- `node tools/vehicle-finance-quote-v5.js 65 13 0.06 12` 为等本金融资教学报价，不创建融资租赁合同或财务入账。
- 详见 `docs/PK02-insurance.md`、`evidence/pk02-insurance/`。AUD-34 保持部分完成。

### PK-02 车辆融资与混合采购（本轮）
- 从完整保险候选包重建分期购车集成；原融资4项测试重新通过。
- 新赛局 `vehicleFinancePolicy.mode = "choice"` 可在治理草稿中按车型填写采购总数量与其中融资数量。使用 `config/vehicle-finance-choice.example.json` 作为策略示例。
- 本轮新增3项专项，覆盖混合采购、非法数量及CEO/CFO岗位权限。详见 `docs/PK02-mixed-purchase.md` 与 `evidence/pk02-close/`。
- 仍是教学分期购车，不是使用权资产会计；PK-02、AUD-33、AUD-34 保持未关闭。

## PK-02 租赁与电池组件
见 docs/PK02-lease-battery.md；可选教学策略，原赛制默认不变。

## PK-02 综合验收与三方式采购
- `config/vehicle-finance-mixed.example.json` 启用三方式：`buy` 为总数，`financeBuy` 为分期数，`leaseBuy` 为租赁数，剩余全款。旧策略保持兼容。两类融资使用相同教学首付、利率和期限。
- `node tools/mixed-fleet-season-v5.js` 三方式八年联算；`node tools/late-season-vehicles-v5.js` 全款+租赁、全车辆策略64身份末段HTTP压测。两者不是同一负载。
- 623项全量通过；原生浏览器、三方式HTTP压力、真实运营参数及通用租赁等保留待验，不宣布任务包完全关闭。

## PK-03 集团财务第一批融合
- `src/group-finance-v5.js` 接入季度资本交易与关账；首次单层控股的账面价值PPA、投资抵销及合并三表候选。主持人财务页专属展示，不扩大学员权限。
- 收购当季仅资产负债表；稳定完整季度才生成利润表和现金流。历史底稿缺失、内部未抵销交易和嵌套控股标记待审核。
- `node --test tests/group-finance-v5.test.js` 六项专项通过，含32季度；629项全量回归通过。见 `docs/PK03-group-finance.md` 和 `evidence/pk03/`。
- AUD-35及PK-03仍开放；内部交易抵销、复杂并购、商誉减值、递延税、集团权益变动、分业务ROIC、提前清偿和重整待推进。

## PK-03 内部交易抵销第二批
- `src/group-elimination-v5.js` 依据真实履约记录抵销内部租金、租赁押金及联营内部往来；不再重复冲减已经重分配的市场收入和直接成本。未支持的内部交易仍标记待审核。
- `node --test tests/group-finance-v5.test.js` 10项集团专项通过，含实际便民快巴内部联营32季度；见 `docs/PK03-elimination.md`。
- AUD-35 保持部分完成，资产交易未实现损益、内部借款、复杂PPA及商誉减值等仍开放。
- 最终分批全量回归：64个测试文件（32+32），420+213=633项通过，两批退出码均为0。首次单批运行在第626项后超时，`full.log` 为未完成证据，不作为通过依据。最终未进行原生浏览器及64身份性能专项。

## PK-03 内部资产转让抵销第三批
- 复用真实成交底稿，支持保留在集团内的单次内部车辆及线路经营权转让；集团按原车辆折旧基础滚动抵销，并调整上游销售的少数股东损益和权益。
- 修复零账面线路经营权出售现金流分类。详见 `docs/PK03-assets.md`。AUD-35 保持开放。

### PK03 集团权益变动表
参见 `docs/PK03-equity.md`。稳定控股范围按来源凭证生成集团权益变动表，新增两项专项；全部64个测试文件分两批639项通过，尚非正式发布。

## PK03 分业务资本回报
见 docs/PK03-business-return.md；641项分批回归通过。

## PK03 集团财务集中补齐
见 `docs/PK03-close.md`。新增首次第三方股东转让取得控制权测试、预设部分商誉减值、车辆融资全额提前清偿、分业务平均经营资本回报。专项7项，全量66个测试文件分批648项通过；集团财务仍有未完成事项，不是正式发布。

### PK03 企业间融资与资本退出保护
新增企业间借款及合并抵销，652项全量回归通过（67文件，3批）。详见 `docs/PK03-loans.md`、`evidence/pk03-loans/report.md`。复杂并购、欠息及重整和最终验收仍开放；保持候选状态。

## V5.0 PK03 欠息恢复与部分提前还款
- `docs/PK03-arrears.md`：教学口径与验收边界。
- `evidence/pk03-arrears/`：实际专项与三批全量回归，656项通过。
- 内部利息应计及集团欠息抵销，车辆融资部分提前还款重排计划；复杂并购及资本退出仍待完成。

### V5.0 PK03 内部本金减免
- 新增双方股东决议批准的本金减免；详见 `docs/PK03-restructure.md`。
- 67个测试文件分三批：394/394、127/127、137/137，共658项通过。尚未验收浏览器、64身份并发及复杂并购。

### V5.0 PK04 区域线路市场
- 可选 `lineMarketPolicy`，四条示例线路共享需求守恒、容量分配及快巴成交归集，详见 `docs/PK04-lines.md`。
- 实际验收日志位于 `evidence/pk04-lines/`。尚未支持自主开停线、线路成本或动态外部竞争。

### V5.0 PK04 自主线路经营
- CEO/COO可设置业务×线路运力权重，0为停线，留空为自动分配。按季度重新决策，团队多数表决后生效。治理中心和市场实绩界面已接入，见 `docs/PK04-decisions.md`。
- 上一轮线路基础全量回归664项通过。本轮专项及分批回归见 `evidence/pk04-decisions/`。
- 可选策略仅在新赛局启用；程序化创建时使用 `{...require('./config/league.json'),regionalMarketPolicy:require('./config/regional-market-policy.example.json'),lineMarketPolicy:require('./config/line-market-policy.example.json')}` 作为 `createGovernanceServer` 的 config。默认CLI配置不自动开启。不得覆盖已有赛季参数。
- 线路独立定价、车辆级班次及里程成本、动态外部交通主体、地图编辑器、原生浏览器、64身份性能均保留待办。

### PK04 多客群竞争与客户声誉（可选教学配置）
见 `docs/PK04-customers.md`。使用 `config/customer-market-policy.example.json`、`config/customer-asset-policy.example.json` 和已有九市州线路配置启用。现有默认赛局保持原行为；品牌是分业务服务声誉代理指数而非真实客户资产。

### V5.0 / PK04 客户经营教学阶段验收
可选客户经营策略见 `config/customer-commercial-policy.example.json`，赋给 `customerAssetPolicy` 并启用细分客群区域策略。追加营销、服务成本、AI预算建议已融合。`docs/PK04-growth.md` 为实际验收边界，`docs/PK05-handoff.md` 为下一任务包交接。682 项测试通过；64身份末段HTTP与本地浏览器冒烟仍未通过，正式发布门禁保持开放。

## V5.0 PK05 组织治理与人才发展首批融合
可选 `organizationPolicy` 限制既有岗位字段及提高审批门槛；`/talent` 独立成长档案支持自愿授权、前后自评、结算岗位证据和授权讲师观察。示例配置见 `config/organization-policy.example.json`，详细边界见 `docs/PK05-talent.md`。完整回归686/686通过（49.95秒）；PK04并发及原生浏览器发布门禁继续开放。

## V5.0 PK05 组织培养与经营效率
可选 `organizationCapabilityPolicy`（`config/organization-capability-policy.example.json`），HR/CEO季度培训预算经过真实审批，培训支出当期费用化、期初组织能力降低总部管理费用，未投入则能力衰减。个人自评不进入经营模型，详见 `docs/PK05-training.md`；实际证据见 `evidence/pk05-training/`。
76个测试文件，完整回归689/689通过（52.73秒）。此前并发、浏览器与真人验收门禁仍开放。

### PK05 案例测评与证据复盘
见 docs/PK05-assessment.md。

## PK05 团队效能与互评
见 docs/PK05-team.md；教学版阶段收官，历史未完成事项及发布门禁保留。

### PK06 本地 AI 经营诊断（教学候选）
本轮在既有 `/api/advice` 接入本组11类业务、单线路收益和固定成交量票价敏感性诊断，修复市场池数据最小化及审批门槛读取。详情 `docs/PK06-diagnostics.md`，新增专项及全量回归、32季度诊断实测见 `evidence/pk06-advice/`。697项全量自动化通过，正式发布门禁不变。

- PK06：新增本地只读四情景经营推演，详见 docs/PK06-simulation.md。

- PK06：新增默认关闭的单步授权辅助主持，详见 docs/PK06-host.md。

- PK06：自适应AI使用本企业历史、公开市场池和需求冲击动态切换四种策略；独立战略联赛读取真实审批门槛。详见 `docs/PK06-adaptive.md`。完整回归706/706通过（67.24秒）。原发布门禁保留。

### V5.0 PK06 AI投资与复盘导师
新增实际项目规则的赛季期限/收益测算、季度利润桥及外部回调摘要隔离；见 `docs/PK06-mentor.md`。完整回归709项通过。真实模型、费用管理与情景调度仍未验收。

## V5.0 统一主工程 RC3 · 客户及供应商网络
基于RC2完整主工程迭代。新赛季可用 `DAYUN_GOV_DIR=governance-network-demo DAYUN_BUSINESS_NETWORK=1 npm run governance` 启用教学网络投资。普通启动默认关闭，旧赛局恢复沿用存档参数，不重新设置开关。CEO/CMO在组织治理中心配置投入，结算后市场工作台查看本组资源及成本。详见 `docs/V5-RC3网络投资融合报告.md`。
