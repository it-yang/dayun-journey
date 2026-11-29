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
