# Local QA V1.0 — 研发主线交接（第82轮）
用户报告 MacBook Air 上 Node22/26、静态检查、审计16/16、回归1185/1185（约27—28秒），对应 main 3e7d180，零Actions。此证据不可外推至统一候选。
冻结统一候选 82cb78bacccee5d502fa833149cb90a090403ed9 的云端证据为1498/1498、审计19/19、14/14工作流，源码run46636602658。新提交必须独立验收。
日常研发优先离线隔离测试、集中候选批次，本地Node22/26完整回归优先，记录精确SHA、Node版本、实际命令、日志、退出码和测试数。原生浏览器专项仍单独运行，云端保留关键版本、跨环境及正式交付门禁。不得把浏览器测试混称真人现场验证。未实际执行不得判定通过。
本机路径由用户提供：项目 ~/Downloads/dayun-journey；一键脚本 ~/dayun-local-qa/local-verify.sh；日志 ~/dayun-local-qa/logs/。本地自动调度由其他对话建设。主线无法直接操作用户Mac；需用户或其自动化系统执行及回传。当前脚本按本机HEAD运行的历史版本，不假定已支持任意SHA；明确核验测试版本。
AUD03新增独立原生具名通勤测试 tools/browser-aud03-named-tender.py，需Python Playwright及Chromium。新测试仅代码审阅，未执行浏览器，不触发Actions，不改变业务逻辑、评分或发布门禁。
