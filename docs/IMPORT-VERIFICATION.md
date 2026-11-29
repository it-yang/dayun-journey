# V5.0 RC15 与 RC4.1.6-02 源码迁移核验

状态：**源包核验通过，完整源码尚未推送**。本文件仅记录迁移基线，不代表已完成源码导入或正式发布。

| 归档 | SHA-256（原始 ZIP 字节） | 核验 |
|---|---|---|
| V5.0 统一主工程 RC15 | `bef1b4bae69c6dd45666e2d4b7768bf8983053c18edea84d5f5cb61bcc62911f` | 5,334,981 字节；1,163 文件；SHA256SUMS.txt 的 1,162 条全部通过；config/audit-v5.json 的 666 条证据指纹全部通过 |
| RC4.1.6-02 原始历史工程 | `99824a43030f164953e02551035bd04f64b668025fde44727fb71c107a33b226` | 46,660,919 字节；1,307 文件、11 目录；与 RC15 中 evidence/rc2-history/legacy-files.json 的 1,307 条历史指纹全部吻合 |

两包 ZIP CRC、无重复路径、无不安全路径或符号链接检查通过；常见 GitHub/OpenAI/AWS 密钥及私钥格式的初筛未命中（并非完整保密审计）。本次使用 Node.js v22.16.0 解压 RC15 并执行 npm run check、npm run audit:v5，均通过（后者 5/5）。RC15 最终 npm test 全量回归仍待执行，不能沿用 RC14 的 934/934 成绩。历史包缺少发行者独立签名。

## 迁移目标
- 私有仓库 it-yang/dayun-journey，保留 main 上已提交 AGENTS.md 及本文件。
- 在 import/rc15-baseline 分支导入 RC15 全部 1,163 个文件（原字节不变）；旧 ZIP 原封不动保存至 history/RC4.1.6-02-original.zip，不解压覆盖新版。
- 以 SHA256SUMS.txt 验证暂存的所有 RC15 文件，以原始 ZIP SHA-256 验证历史包；提交后通过 PR 审核，禁止强制覆盖 main。
- 迁移后运行 Node 22 静态检查、审计与完整回归，再按 AGENTS.md 接续 AUD-20、AUD-23、AUD-26。
- 36 项历史任务：5 项软件范围关闭，31 项未关闭。本轮不新增关单。

## 当前阻塞
GitHub 接口读取及写入权限已确认；当前执行容器直接 Git 网络访问失败（Could not resolve host: github.com）。需在可联网且已登录 GitHub 的本地研发环境执行全量导入。不得用本文件、空仓库或未验证的 RC19 替代 RC15 主工程。
