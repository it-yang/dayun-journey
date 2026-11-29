# 回归证据汇总

- PT4本包：23/23通过（见 `pt4-module-tests.log`）。
- PT3既有回归：100/100通过（见 `pt3-regression-reference.log`）。
- 两套测试分开执行，合计122项已运行断言；不是17H HTTP端到端验收。
- 补丁复现检查：engine.js从基线重放后与候选源码字节一致；二次运行返回already-applied；资产和交易补丁从基线重放后与候选源码字节一致。
- 三个JS模块均通过 `node --check`。
