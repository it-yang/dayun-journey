# AUD-23 多赛季管理 · 第一批独立研发

状态：源码提交，待独立CI。原36项历史任务不增加；AUD-23 尚未关闭。此分支从唯一 main 基线分出，与 AUD-20 分开验收，合并时必须同步更新统一审计台账及 HANDOVER，避免覆盖 AUD-20 的修复。

## 管理边界
仅可信本机管理员使用命令行及专用 0700 目录；每个赛季独立存档、WAL、0600 凭证、参数及服务锁。已归档赛季不能由管理器启动。运行中的赛季不能归档、复制或读取快照汇总；列表只显示忙碌状态。不要通过旧启动脚本绕开管理器操作其目录。无远程管理员接口、不自动清除陈旧锁、不复制学员身份或历史决策。跨赛季比较只汇总经营结果和独立便民快巴收入；不同参数/周期不可直接排名。

## 命令
以本地专用目录 ./seasons 为示例（禁止提交真实比赛数据）：

    node tools/season-admin-v5.js ./seasons create workshop-01 8 八年赛季
    node tools/season-admin-v5.js ./seasons clone workshop-01 workshop-02 复制模板
    node tools/season-admin-v5.js ./seasons list
    node tools/season-admin-v5.js ./seasons serve workshop-01 8791
    node tools/season-admin-v5.js ./seasons inspect workshop-01
    node tools/season-admin-v5.js ./seasons archive workshop-01
    node tools/season-admin-v5.js ./seasons restore workshop-01
    node tools/season-admin-v5.js ./seasons compare workshop-01 workshop-02

凭证由本机管理员从各自 active/<id>/credentials.json 单独分发。服务仅监听 127.0.0.1；现场网络和TLS归AUD-24/25。归档为同一文件系统移动，不是灾备副本；硬恢复、迁移、长期容量归AUD-26。待补网页运营管理、正式跨场次个人档案授权与权限，及完整回归后按原标准验收。

## 专项
新增3项测试，覆盖三赛制、身份隔离、真实季度结算后模板复制、快巴汇总、WAL归档恢复、双HTTP赛局及运行锁。尚未取得实际CI结果。

## 第二批：本地网页运营管理台（待独立CI）

使用独立随机管理员凭证（64位十六进制）、仅监听127.0.0.1、限制Host/Origin、禁止跨源及凭证导出。支持创建赛季、复制模板、归档、恢复、聚合经营对比、启动和停止本管理器的本机赛局。凭证只在网页内存保留；参赛凭证仍由本机管理员从私有目录分发。未开放远程管理、学员跨场次身份关联或现场网络部署。

    export DAYUN_ADMIN_TOKEN="$(node -p "require('node:crypto').randomBytes(32).toString('hex')")"
    node tools/season-admin-web-v5.js /absolute/private/season-data 8788

在本机浏览器打开 http://127.0.0.1:8788，输入刚生成的管理员凭证（从本机环境变量自行读取，不提交仓库）。关闭管理服务会停止由其启动的赛局；CLI另行启动的赛局须自行停止。新增2项真实HTTP专项，待CI。

## 第三批：本人跨赛季学习指标对照（待独立CI）

各赛季学员在人才档案中单独选择跨赛季授权；管理台本机个人入口须分别提供各赛季本人凭证并明确确认。只读展示本人前后测、岗位及复盘/跟进数量，不返回凭证、学员ID、私人文本或队友评价，不建立实名映射。归档赛季须恢复后撤回授权；正在运行的赛季须停止才可读取。该方式验证凭证持有及应用内授权，不是现实身份核验，可信本机管理员仍具备文件访问权限。新增2项专项待CI。
