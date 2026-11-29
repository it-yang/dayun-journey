# RC4.3.0 交易浏览器阶段验收报告

## 基线
RC4.3.0 市场博弈与智能复盘候选包。保持内部版本 4.3.0-rc.2，不新增版本分支。

## 实际改动
`public/workspace.js`：交易合同结束期限取 `state.season.finalPeriodId`，期间格式按5、8、10年赛制约束，而非固定Y8Q4；服务端原校验保留。新增三份浏览器验收脚本 `tools/browser-contract-430.py`、`tools/browser-capital-430.py`、`tools/browser-baseline-430.py`。原有浏览器脚本和历史证据保留。

## 验收结果
- 新增车辆租赁、车辆出售、资产收购、债务重整四种交易的浏览器操作与真实HTTP结算，复跑客户服务合同、增资扩股两类，共6/16类；剩余10类见 `evidence/browser-coverage-430.json`。
- 5、8、10年合同表单均验证默认结束期间、格式合法、超期拦截，车辆租赁与出售均完成真实结算；资产收购与债务重整通过股东决议、表决、主持人关闭决议、资本交易暂存和季度结算。季度审批及统一结算为脚本HTTP操作，不是所有岗位均通过浏览器界面。
- 客户合同、增资复跑及工作台导航、便民快巴展示、汽油考斯特展示、财务勾稽展示、移动端布局、主持人投影检查通过。
- Node专项回归44/44（工作台、交易、赛制相关6个测试文件），静态检查PASS，发布审计4/4。上一版562/562全量回归记录保留，本轮没有重新运行全量测试。

## 复跑
Node.js >=22，Python + Playwright，Chromium（/usr/bin/chromium）。`DAYUN_BROWSER_YEARS=5 python tools/browser-contract-430.py`（可选8、10）；`python tools/browser-capital-430.py`；`python tools/browser-baseline-430.py`。每次使用临时测试存档及凭证，结束后删除。端口8790须空闲。

## 验收边界
浏览器使用内存页面桥接真实本地HTTP，非直接浏览器访问；嵌入模块登录传输、全赛季自然交易、全量回归、剩余10类浏览器交易、真实网络及真人演练待验收。部分资本表单仍为JSON输入，尚未完成面向普通学员的结构化体验优化。既有AI及财务模型未修改。
