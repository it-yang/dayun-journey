# AUD-26 多版本备份与恢复 · 第一批

状态：实际源码提交，待独立CI。原AUD-26未关单。本分支从当前main独立开发，不覆盖AUD-23分支。后续融合必须保留二者并更新统一审计台账。

## 安全边界
离线执行；赛季停止后加锁读取已验证的完整快照+WAL，或显式选择上一检查点。每个备份独立目录、私有权限、SHA256文件及状态校验、赛季指纹、经营周期及版本清单；只恢复到全新目录，必须明确确认且匹配验证指纹。原主档和备份均不覆盖。备份包含经营与学员状态（含凭证哈希），不含明文凭证文件；原参赛凭证仍须由管理员另外安全保管。不得将真实比赛备份提交仓库。哈希用于损坏检测，不是外部签名或加密。禁止自动删除历史备份。当前为手动离线工具，不是自动计划任务或真实异地灾备。

## 命令示例（目录必须为私有且彼此独立）
    node tools/season-backup-v5.js /private/backups create /private/game checkpoint-01 latest
    node tools/season-backup-v5.js /private/backups list
    node tools/season-backup-v5.js /private/backups verify checkpoint-01
    node tools/season-backup-v5.js /private/backups restore checkpoint-01 /private/recovery/new-game <seasonFingerprint> <stateHash> --confirm

恢复目录父目录须预先存在且权限0700；使用已验证清单中的两个指纹。禁止恢复到已有赛局。备份库可在另一文件系统；发布使用同目录原子移动和fsync，不能声称已通过真实断电介质验收。

## 迁移边界
本轮仅支持现行schema 1 存档经现有校验读写。历史年度引擎记录不拆成虚假季度、不冒充可继续的季度存档。后续增加历史原件只读归档、结构识别、兼容迁移预演与失败回滚。仍待真实介质、长期容量、现场验证及多赛季管理接入。
