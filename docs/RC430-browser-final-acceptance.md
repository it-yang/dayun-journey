# RC4.3.0 交易浏览器收官验收报告

## 本轮实际结果

七个独立场景均通过 Chromium + 真实本地 HTTP 桥接，补强断言后全部复跑通过。每个场景执行股东决议发起、投票、主持人关闭表决、交易暂存、八组经营提案/投票/提交及统一结算，逐组核对财务三表 reconciliation.ok 及 financialCloseAudit.status=reconciled。股权交易由目标企业 T3 发起，持股企业 T1 投票；T2 获得10%股权。四类危机测试先推进三个季度，于 Y1Q4 暂存交易。

| 交易 | 断言 | 结果 |
|---|---|---|
| 股权转让 | T2持股10% | PASS |
| 股权收购 | T2持股10%（非控股收购） | PASS |
| 企业清算 | 资本公司状态liquidated，现金、总资产、总负债均为0 | PASS |
| 偿债 | 现金及债务各减少50万元 | PASS |
| 救助增资 | 现金增加500万元，债务不变 | PASS |
| 债转股 | 现金不变，债务减少100万元 | PASS |
| 债务减免 | 现金不变，债务减少1000万元 | PASS |

累计浏览器代表性交易覆盖16/16，前9类沿用历史记录（本轮未复跑）。npm run check 通过，npm run audit 4/4。未修改经营引擎或生产界面，本轮仅新增测试脚本、测试夹具、日志、截图及覆盖矩阵。历史562项全量回归未在本轮重新运行。

## 复现

在项目根目录，安装 Node.js 22+、Python Playwright 和 Chromium（脚本默认 /usr/bin/chromium）。逐一执行：

```
for s in transferShares acquireShares liquidateCompany repay rescue convert haircut; do
  DAYUN_SCENARIO=$s python tools/browser-final-capital-430.py || exit 1
done
```

可用 DAYUN_TEST_PORT 指定独立端口。临时凭证不写入发布包。证据位于 evidence/browser-final-*.png、evidence/rc430-final-*.log 和 evidence/browser-coverage-430.json。

## 验收边界与后续

使用预设股权及财务状态的测试夹具，非完整自然交易演化；交易操作使用 Chromium，团队经营投票和统一结算使用脚本 HTTP；未验证直接浏览器访问、嵌入式登录、真实多人并发。资本与危机表单仍使用 JSON 输入，危机操作结果主要通过接口审计验证，浏览器显示季度批次；不宣称所有交易子场景及异常路径已验收。既有联营收入守恒专项断言仍待补充。便民快巴独立业务规则没有改动，未在本轮单独复验。

关闭16类代表性交易浏览器覆盖任务，RC4.3.0尚余全赛季自然交易与最终排名联调、完整游戏体验验收两个任务包。真实数据、现场实战及正式部署仍归RC4.4.0。
