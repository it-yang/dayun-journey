# 二期 AUD-20 验证证据

RC15 云初始化复跑基线为 main 提交 `2df2819ab654bbe4a369caf6cf4cc6d1764a6517`。2026-11-29 使用 Node.js v24.22.3 和 npm 11.19.1 在隔离副本中执行 `npm test`，以保留历史证据文件。

- `rc15-cloud-regression.log` 为第二次执行的实际输出，939 项全部通过，失败、取消和跳过均为 0。
- `rc15-cloud-npm-debug.log` 为同一轮的原始 npm 调试日志。npm 记录退出码 0。云会话外层状态与 npm 子命令状态不一致，`rc15-cloud-regression.exit` 记录由 shell 捕获且由 npm 日志印证的子命令状态。
- RC15 包自带的中断回归证据继续保存在 `evidence/rc15-host/`。

本分支事件控制改动的实际验证见 `event-control-*.log`。静态检查通过，治理专项 12/12，完整回归 941/941。完整回归记录由 shell 捕获的 npm 子命令退出码 0，npm 调试日志也记录退出码 0。
