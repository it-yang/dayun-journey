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

## 第二批：历史存档识别及迁移预演（待综合CI）

三类输入：通过现行schema 1及校验的完整季度存档（可继续，WAL有效状态指纹须匹配）；仓库真实32季度回放格式（只读利润、现金，不补造快巴指标）；其他可解析JSON（原件只读归档、结构未知）。损坏JSON及未知schema的存档封套拒绝处理。源文件原始字节保存于 original.json，兼容完整存档另写 season.json；全新目标目录内原子发布，失败清理临时目录，不覆盖既有存档。当前不是旧年度引擎的自动转换器，也不承诺年度赛局可继续。

    node tools/season-migrate-v5.js preview /private/old/season.json
    node tools/season-migrate-v5.js transfer /private/old/season.json /private/new/restored <sourceSha256> <stateHash> --confirm
    node tools/season-migrate-v5.js replay /private/new/history 32

只读档案的 stateHash 参数位置用 - 占位。源和目标均须为私有目录，源赛局先停止；明文凭证不复制。新增3项专项，其中实际32季度回放使用仓库既有证据（不改写）。自动备份及多赛季管理台集成仍待完成。

## 第三批：自动阶段备份与管理台融合（待独立CI）

管理器启动的赛局在每次真实季度结算成功持久化后自动将状态保存到 backups/<赛季ID>/auto-q<季度>-r<版本>。备份失败仅产生告警，不反转已提交的结算；管理员可在停止赛局后补备份。旧独立启动方式不默认启用自动备份。管理台新增备份列表、手动创建、校验及指纹确认隔离恢复；恢复目录位于 recovery/，不自动注册成活动赛局，不复制明文凭证。恢复后继续经营需管理员先隔离原赛局并安全保管凭证。本批自动备份与主存档默认同一管理根目录，不等于异地容灾；长期容量、真实介质和年度旧架构迁移仍开放。新增3项测试，包含真实HTTP连续两季度、快巴财务守恒、失败告警和隔离恢复。
