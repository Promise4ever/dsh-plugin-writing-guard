# Changelog

All notable changes to dsh-plugin-writing-guard are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
aims to follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

> **关于版本归属**：本文件记录的是 fork 仓库
> [Promise4ever/dsh-plugin-writing-guard](https://github.com/Promise4ever/dsh-plugin-writing-guard)
> 的变化。2.2.0 及以前来自上游
> [xmutfyh/dsh-plugin-writing-guard](https://github.com/xmutfyh/dsh-plugin-writing-guard)，
> 由本 fork 原样继承；本 fork 新增的条目会在标题里标注「fork」。

## [Unreleased]

### Compatibility (fork)

- **Writing Guard 2.4.1 / DSH 0.3.0-rc.3**：`engines.dsh` 与两项 DSH peer 统一为 `^0.2.1-rc.2 || ^0.3.0-rc.3`。开发依赖对齐目标 SDK 和 Cordis 4.2.1，CI 使用 Node 24。
- `apply_patch` 按已提交的本地文本变更逐文件审计。移动并修改时对照源文件原文，部分失败只检查确认写入的目标；跳过删除、取消、预览、未知结果和远端路径。清零只撤销该文件的积压通知。
- 单文件写入和补丁共用真实路径，避免 Windows 长短路径或目录别名导致重复提醒。补丁确认删除或移动源文件后，清理旧路径的指纹、基线和当前会话待发提醒。
- `writing_audit`、`writing_style_profile`、`writing_journal_profile` 的相对路径改按会话工作目录解析，包括同目录 `.bib` 与学习目录。
- 新增 22 项宿主回归，使用隔离的 Cordis 上下文、原生工具注册表和 0.3.0-rc.3 调用管线。旧版 2.4.0 不适用于 0.3.0-rc.3。

### Earlier verification (fork)

- **DSH 0.2.2-rc.1 适配验证（2026-11-10）**：在 DSH 0.2.2-rc.1 宿主上完整复验，未发现需要修改代码的兼容性问题。
  - `tsc --noEmit` 对 0.2.2-rc.1 的 `dsh-tools` / `dsh-llm` / `cordis` 类型 0 error；
  - 493 条确定性测试全部通过；
  - 宿主加载插件并注册 13 个 `writing_*` 工具，`writing_audit` 实际调用成功；
  - `tools/post-execute` 的 `decision.additionalContexts` 注入路径实测生效：写后自动审计的
    `<writing_guard_control version="2.4.0">` 会进入模型上下文；
  - skill 运行时自注册在 0.2.2-rc.1 上实测解析到包内 `skills/writing-guard`；
  - `state.json` 原子落盘、fingerprint / baseline 的增量与清零路径均正常。
- 0.2.2-rc.1 的兼容性判定沿用 semver `includePrerelease`（`@deepseek-ai/dsh-app-boot` 的
  `evaluatePluginCompatibility`），因此 `peerDependencies` 的 `^0.2.1-rc.2` 覆盖 `0.2.2-rc.1`，无需版本豁免。
- 文档：README / INSTALL / SECURITY 的已验证范围更新为「0.2.1-rc.2 与 0.2.2-rc.1」。

## [2.4.0] - 2026-11-05

> 2.4.0 是**缺陷修复版本**：修掉 2.3.0 全量代码审查中复现的 20 个问题（8 个 P1、12 个 P2），没有新增功能。
> 变化集中在三处：**Word 编辑不再可能静默损坏文档**、**范围与结果字段语义变严格**、**规则层不再漏报或误报**。

### Fixed — P1：Word 编辑会静默损坏文档（fork）

1. **跨 run 替换会连图片、域、公式一起删掉。** 旧实现按 `run.text` 定位后直接 `remove()` 掉中间 run 与末 run（2.3.0 的 `editor.py:247-248`、`:256`），跨度里只要有 `w:drawing`、`w:fldChar`、`m:oMath`，替换成功的同时这些东西就消失了，而 `manifest` 还写着 preserved、`package_guard` 也报 `valid`。
   现在替换走**文本段（segment）模型**：`_segment_text`（`src/word_guard/editor.py:253`）把每个 run 拆成 `w:t` / `w:tab` / `w:br` / `w:cr` / `w:ptab` / `noBreakHyphen` / `softHyphen` 段，按字符偏移定位，**永不删除 `w:r`**，替换文本写进新建的 run（`_new_text_run`，`:205`，`addnext` 到首个被覆盖 run 之后，继承原 `w:rPr`）。
   跨度一旦覆盖原子文本节点（`w:tab`/`w:br`/`w:ptab`/`noBreakHyphen`/`softHyphen`）、或覆盖 run 内的受保护节点（drawing/field/OMML/脚注/批注/超链接等，判定见 `protected_nodes_between`）、或横跨文本容器，就**整条拒绝**：`success=false`、`refused_reason="protected_node_in_span"`、`preserved_nodes` 列出被保护的节点、文档零修改（`replace_text_in_paragraph`，`:462`）。异常路径用深拷贝回滚。
   `replace_entire_paragraph`（`:562`）同规则：遇受保护节点返回 `refused_reason="protected_node_paragraph"`，不再删 `runs[1:]`。
2. **`text_only` 局部编辑会顺手格式化全篇。** 旧实现在每次编辑末尾无条件调用 `_apply_default_academic_formatting`（2.3.0 的 `cli.py:273-275`），于是替换一个词也会把表格改成三线表、正文改 JUSTIFY、公式居中，且 `scope_check` 报 intact。
   现在全篇格式化**只在 `mode: "format_normalization"` 执行**，其它模式返回 `default_formatting: {"applied": false, "reason": "mode"}`（`writing_word_edit`，`src/word_guard/cli.py:399`）。
3. **覆盖原文件时没有备份，而且是先保存后校验。** 旧实现只在 `output_path is None` 时建 `.bak`（2.3.0 的 `cli.py:170-172`），工具侧又总是显式传 output，所以覆盖自身永远没有备份；并且先 `doc.save()` 再校验，校验失败时原稿已经被覆盖。
   现在落盘流程是：**预镜像 → 存临时文件 → 校验包 → 与预镜像比对部件 → 修补 python-docx 丢弃的部件 → 重新校验 → 备份 → 原子替换**（`_restore_missing_parts` `:287`、`_commit_file` `:317`，`os.replace` 最多重试 5 次）。覆盖已有文件**总是**生成 `.bak`（`backup_path` 指向它），输出到新文件时 `backup_path` 为 `null`。校验失败：目标文件逐字节不变、不留 `.bak`、`saved=false`。
4. **范围只给一端会静默退化成全篇。** 旧实现要求 `start_index` 与 `end_index` 同时非空，否则直接落到「默认全篇」（2.3.0 的 `scope.py:153`、`:234-236`），`{"startParagraph": 1}` 等于「编辑整篇」。
   现在 `EditScope` 增加 `error`（`src/word_guard/scope.py:145`）：起止索引不成对、起止标题不成对、`heading` 与起止标题冲突、索引越界或负数、`start > end`、标题找不到，一律给出中文错误、`included_paragraphs=[]`、`ambiguous=true`，编辑被拒绝。**只有完全不传范围参数才是全篇。**
5. **单个 run 里有多个 `w:t`、或夹着 `w:tab` 时替换会写坏正文。** 旧 `_split_single_run` 只改第一个 `w:t` 就 `break`，`abcDEF` 替换 `bcD→X` 得到 `aDEFXEF`，`ab\tcd` 替换 `cd→X` 得到 `ab\t\tcdX`。由 P1-1 的 segment 模型一并修掉（`w:t` 之外的节点按原子段处理）。
6. **完整性检查在段落数变化时只 warning，比较还取 `min` 长度。** 旧实现（2.3.0 的 `integrity.py:51-55`、`:58`）导致删掉尾段也报 `scope_intact=true`、`unexpected_changes=[]`，还写「All out-of-scope content is unchanged」；表格与页眉页脚根本不比较。
   现在 `check_scope_integrity`（`src/word_guard/integrity.py:148`）返回 `counts`（六项计数），段落数变化、尾部段落消失、表格增删或单元格文本变化、页眉页脚文本变化、范围外段落的文本/对齐/样式变化都会让 `scope_intact=false`，并按 `kind`（`paragraph_count` / `paragraph` / `paragraph_format` / `table` / `header_footer`）写进 `unexpected_changes`。页眉页脚快照先判 `is_linked_to_previous` 再读段落，不会凭空创建 header part（`_header_footer_snapshot`，`:98`）。只有真的没有异常时才写「All out-of-scope content is unchanged」。

### Fixed — P1：规则层漏报（fork）

7. **整句被删掉的受保护主张不报。** 旧对齐逻辑只处理能配上对的句子（2.3.0 的 `rules.ts:1661-1690`、`:1806-1811`），`"The treatment did not improve survival. The samples were stored safely."` → `"The samples were stored safely."` 得到全空结果，`auditText` 的 integrity 六项全 0。
   现在 `diffEpistemic` 增加了**整句删除检测**（`src/rules.ts:1881-1901`）：未对齐的 before 句若与任何 after 句相似度 `< 0.3`，就按句中标记产出 `sentenceDeleted: true` 的 null-result / negation / scope 事件；`markerEventTier`（`:1971`）把 `sentenceDeleted` 定为 `high` + `invariant`。实测同一例给出 `nullResultRemoved[{sentenceDeleted: true, marker: "did not improve"}]` 与 `integrity.negationDrift: 1`。
8. **数字实体正则丢符号与科学计数法前缀。** 旧正则（2.3.0 的 `rules.ts:1118-1122`）让 `-5 K → 5 K`、`5e-3 mg → 8e-3 mg` 都判成「没变」。现在统一前缀 `SCHOLARSHIP_NUM_PREFIX`（`src/rules.ts:1141`）：`(?<![\w.])[-−+]?\d+(?:\.\d+)?(?:[eE][-−+]?\d+)?`，负号与指数都在匹配内。

### Fixed — P2：误报、漏报与契约不一致（fork）

9. **包校验不检查正文里的 `r:id` 是否存在。** 插入 `w:hyperlink r:id="rIdMISSING"` 仍 `valid=true`。现在 `_collect_relationship_refs`（`src/word_guard/package_guard.py:74`）收集正文各部件的关系引用，逐个对照 `.rels`，缺失即 `errors`：`Dangling relationship reference in {part}: r:{local}='{id}' is not defined in {rels}`；`[Content_Types].xml` 与 `*.rels` 自身跳过。
10. **行内公式会把整段居中。** 旧实现只要段落含数学就把 `alignment` 设成 CENTER（2.3.0 的 `equation_format.py:135-149`、`:195-204`）。现在 `_is_standalone_equation`（`src/word_guard/equation_format.py:135`）先判定「块级 `m:oMathPara`」或「整段只有公式 + 编号」，行内公式返回 `{"action": "skipped_inline", "reason": "inline_equation"}`，段落对齐不动；`writing_word_format_equations` 增加 `equations_skipped_inline` 计数。
11. **表格里的公式不计入 `objects.equations`。** `scanner.scan_docx` 只扫顶层段落（2.3.0 的 `scanner.py:226-332`），表格内 OMML 恒为 0。现在 `_count_table_equations`（`src/word_guard/scanner.py:186`）按 `cell._tc` 元素身份去重（合并单元格只算一次）并累加进 `total_equations`，`WordTableInfo` 增加 `equations` 字段。
12. **全部替换失败仍报 `success=true`；`scan` 文件不存在退出码 0；缺参数直接 IndexError。** 现在零应用时走短路分支：不重写 docx（避免无谓改动 ZIP 布局与时间戳），返回 `success=false`、`complete=false`、`applied=0`、`failed=N`、`changes=0`、`saved=false`。CLI 增加 `_require_args`（`src/word_guard/cli.py:1076`，缺参数 → Usage + exit 1）与 `_emit_result`（`:1083`，结果含 `error` → JSON + exit 2）；`scan`/`audit`/`package-validate`/`fingerprint`/`equation-audit` 全部补齐参数检查，文件不存在 → exit 2。
13. **null/negation 事件去重不绑定主张。** 旧实现全局比对文本（2.3.0 的 `rules.ts:1836-1849`），`did not improve` + `not reversible` → `improved` + `reversible` 时 `negationRemoved` 被跨主张吞掉。现在 `dropShadowedNegations`（`src/rules.ts:1933`）按 `${before}\u0000${after}` 分组，只删除同一主张内被 null-result 事件覆盖的 negation。
14. **Journal 统计前把 LaTeX 引用删光了。** 旧实现先剥离 `\cite{...}` 再统计（2.3.0 的 `rules.ts:633-635`、`:847-864`、`:3140-3153`），`bibliographicDensity` 恒为 0。现在引用先计数再剥离；实测 0/1/2/4/8 条 `\cite` 对应 `bibliographicDensity.median` = 0 / 21.74 / 43.48 / 86.96 / 173.91，严格单调。
15. **引用完整性只认 `\cite`，还会把 `%` 注释里的引用当真。** 现在 `stripLatexComments`（`src/rules.ts:3909`）先去掉 LaTeX 注释，`extractCiteKeys`（`:3926`）识别 `\cite` / `\citep` / `\citet` / `\cite*` 等变体（最多两个可选参数、逗号分隔多 key），`extractLabelsRefs`（`:3941`）识别 `\eqref` / `\autoref` / `\pageref` / `\cref` / `\Cref` / `\ref`。`\eqref` 指向不存在的 label 现在报 missing-label，`% \cite{ghost}` 不报。
16. **实体比较不规范化空白，纯排版改动被当成改数据。** `p < 0.05 → p<0.05`、`5 mg → 5mg` 曾报 `high` + `invariant` 的 scholarship-lock。现在 `scholarshipKey`（`src/rules.ts:1181`）做比较键：去掉全部空白、统一减号字形、科学计数法小写、`P`/`p` 归一。注意这会改变事件指纹，见下面的 `FINGERPRINT_VERSION`。
17. **DELIVERY 的 baseline 分支不认受保护否定语境。** `"works without causing harm."` 配 baseline `"The treatment was evaluated."` 曾误报 `UNJUSTIFIED_NEGATIVE_REFERENCE`（`matchedTerm: "causing harm"`）。现在 baseline 分支也调用 `isProtectedActionContext`（`src/delivery.ts:555`）：以命中点为中心 ±40 字符、按句末标点截断，落在 `without` / `avoid` 等受保护语境里就不报。
18. **每条动作正则只取第一个命中，且不认祈使原形。** `"Remove Cache. Remove Ghost."`（baseline 只有 Cache）曾漏掉 Ghost；`"Replace Redux with signals."` 因为正则只有 `replace[sd]?` / `replacing` 而不匹配。现在 `globalCopy`（`src/delivery.ts:545`）补 `g` 标志并用 `matchAll` 遍历全部命中、按 `${m.index}:${subject}` 去重，替换类正则改为 `/\b(?:replace[sd]?|replacing)\s+(.{3,60}?)\s+with\b/i`（`replac(?:ed|ing)` 不再漏祈使原形）。
19. **baseline 用任意子串判存在。** `"Remove toast."` 配 baseline `"We toasted bread."` 曾判成「baseline 里有 toast」而不报。现在 `wordFormPresent`（`src/delivery.ts:489`）做整词匹配（接受 `toast`/`toasts`，拒绝 `toasted`），`existsInBaseline`（`:516`）的整句、核心对象、token 三层全部走整词匹配。
20. **自动审计的注入上限在检查前就推进了状态。** 旧实现在 `maxAutoInjectPerTurn` 判断**之前**就把当前指纹集合写进 `auditState`（2.3.0 的 `index.ts:1183-1216`），超出上限、没送达的通知下一轮不再算 `added`，等于永久丢失。现在拆出纯函数 `planAutoAuditDelivery`（`src/index.ts:228`）返回 `inject` / `enqueue` / `silent` / `skip` 与是否记录状态；超出上限的通知进每 agent 的内存队列（`pendingNotices`，`MAX_PENDING_NOTICES = 8`，`:210`），在 `agent/turn-stopping` 用 `agent.inject` 补发（`flushPendingNotices`，`:1178-1189`），`agent/disposed` 清空。`maxAutoInjectPerTurn <= 0` 视为完全静默、不入队。

### Changed — 行为契约（升级必读）

- **`text_only` / `structural` 不再做任何全篇格式化。** 需要三线表 / 正文两端对齐 / 公式居中，用 `mode: "format_normalization"` 或专门的 `writing_word_format_*` 工具。旧行为（每次编辑顺手格式化全篇）是 P1-2，已移除。
- **覆盖已有文件总是建 `.bak`。** 新增返回字段 `backup_path`；输出到新文件时为 `null`。
- **结果字段语义变严格。** `success` = 这次编辑整体可信（包有效 + 完整性 intact + 至少一条替换成功 + 无致命错误）；`complete` = 所有请求的替换都成功；`applied` / `failed` = 成功与失败的条数；`saved` = 是否真的落盘；`error` = 致命错误说明。全部替换失败时 `success=false` 但 `changes=0`、`saved=false`。
- **范围边界必须成对。** 只给 `startParagraph`、只给 `startHeading` 等都会直接报错（`scope.error`），不再退化成全篇编辑。
- **替换跨度覆盖受保护节点时拒绝而不是只警告。** 返回 `refused_reason: "protected_node_in_span"` / `"protected_node_paragraph"`，`preserved_nodes` 列出命中的节点。
- **CLI 退出码：** 结果含 `error` → `2`；缺参数 → `1`；部分替换失败（有报告、无致命错误）→ `0`，由 JSON 里的 `success` / `complete` 表达。
- **`FINGERPRINT_VERSION` 7 → 8**（`src/index.ts:251`）。P2-16 让假的 scholarship-lock 事件消失，P1-7 / P2-13 / P2-15 又改变了事件集合；不升版本的话，升级后第一轮会把旧指纹全部判成 `resolved`、新事件全部判成 `added`。升版本让状态文件整体重算一次。
- **自动审计通知可能延后到回合结束。** 每轮超出 `maxAutoInjectPerTurn` 的通知不再丢失，改为排队到 `agent/turn-stopping` 补发（每 agent 最多 8 条）。

### Why — 为什么这些必须修

Word 编辑的失败模式是**不可逆的数据损坏**：删掉的图片和域不会自己回来，覆盖掉的原稿没有备份就是没了，而 2.3.0 的返回值在这些情况下仍然报成功。规则层的问题方向相反但后果一样严重——漏报让 `auditText` 在最该报警的场合保持沉默（整句删除、负号丢失、科学计数法改写），误报则让作者学会忽略警告（`p < 0.05` 只是少了个空格）。两类问题都会让「写前检查」这件事失去可信度，所以 2.4.0 把验收标准定为：**能复现的损坏必须被拒绝，能复现的漏报必须命中，误报必须消失**——20 项全部有回归断言。

### Tests

- `tests/run-tests.mjs` 2688 → 2985 行，新增第 101 节「v2.4.0 缺陷修复回归」，**新增 34 条**（33 条 TS/JS + 1 条 Python 汇总），总断言 **459 → 493**。
- 新建 `tests/word_guard_tests.py`（749 行，**55 条 Python 断言**）：Word Guard 侧全部走**真实 CLI 子进程**（`sys.executable -B -m word_guard.cli`），覆盖 P1-1/P1-5/P1-6/P1-2/P1-3/P1-4/P2-9/P2-10/P2-11/P2-12 的每个症状；`tempfile.mkdtemp` 隔离、`finally` 清理；缺 `python-docx` 时输出 `{"skipped": true, ...}` 且 `exit 0`（CI 的 ubuntu 环境没有 python-docx，只能跳过不能失败）。
- 解释器探测顺序：`DSH_PYTHON` → `$DSH_HOME/office/runtime/venv` → `python3` → `python`，逐个 `-c "import docx"` 探测。
- 版本断言同步为 2.4.0。

### 版本号同步点

`package.json:3`、`PLUGIN_VERSION`（`src/rules.ts:53`）、`skills/writing-guard/manifest.yaml:2`、`tests/run-tests.mjs` 的 `profile.metadata.profileVersion` 断言。

## [2.3.0] - 2026-10-20

### Changed — GitHub URL 安装成为一等安装方式（fork）

2.3.0 起，**推荐安装方式变成「插件扩展页 → 添加插件 → 填 GitHub 仓库 URL」**：`https://github.com/Promise4ever/dsh-plugin-writing-guard`；CLI 等价形式为 `dsh plugin --profile <profile> add https://github.com/Promise4ever/dsh-plugin-writing-guard`。

- 这条路径**零交互**：不需要手改 profile 的 `pnpm-workspace.yaml`，不需要 `allowBuilds` 批准，也不需要本地 build——`lib/`（含 `lib/word_guard/*.py`）作为构建产物入库，git 安装直接可用。
- 目录形态（`file:<绝对目录>`，来自 release ZIP 或 `git clone` + `git checkout v2.3.0`）保留为离线 / 钉版本时的备选路线。
- 版本号同步点 2.2.0 → 2.3.0：`package.json:3`、`PLUGIN_VERSION`（`src/rules.ts:53` / `lib/rules.js:26`）、`skills/writing-guard/manifest.yaml:2`，以及 `tests/run-tests.mjs:1671` 断言的 `profileVersion`。

### Removed — `postinstall` 与安装期写 `DSH_HOME`（fork）

- 删除 `package.json` 的 `postinstall` 入口与 `scripts/install-extras.mjs`。该脚本原本做三件事：把 `skills/writing-guard` 复制到 `$DSH_HOME/skills/writing-guard`、把 `src/word_guard` 镜像到包内 `lib/word_guard`、探测 `python-docx` 并打印提示（只探测，从不安装）。
- 因此 **2.3.0 的安装期不往 `DSH_HOME` 写任何文件**，安装也不再触发依赖构建脚本。

### Added — 运行时 skill 自注册（fork）

取代 postinstall 的复制行为：插件在 `apply()` 里通过宿主的 skill 服务注册名为 `writing-guard` 的 bundled skill，正文直接从包内 `skills/writing-guard/SKILL.md` 读取。

- `src/index.ts:1063-1083` 调用 `registerWritingGuardSkill(ctx, resolveSkillSource(PLUGIN_DIR))`，随后 `detectLegacySkillDir()` 命中旧副本时打一条 warn。
- `src/skill-provider.ts` 实现 provider：`SKILL_NAME` / `SKILL_PROVIDER_NAME` 均为 `writing-guard`（`src/skill-provider.ts:32`、`:34`），`BUNDLED_SKILL_RANK = 600`（`:36`）；`buildSkillCandidate`（`:146-164`）产出 `source: 'bundled'`（`:159`）、`resourceBase: { kind: 'directory', path: source.skillDir }`（`:160`）、`rank: BUNDLED_SKILL_RANK`（`:161`）；`parseSkillFrontmatter`（`:121`）与 `dsh-skill-filesystem` 的 frontmatter 语义对齐；`registerWritingGuardSkill`（`:254-279`）在 `:271` 调宿主 `@deepseek-ai/dsh-skill` 的 `registerProvider`。
- skills 服务用 `ctx.get('skills')` **软取**，不写进 `inject`：Cordis 的 `inject` 是硬依赖，宿主缺该服务时整个插件都不会加载，13 个工具会一起消失。取不到、或注册抛错时只 warn，其余功能照常。
- 删除 `postinstall` 后安装期不再探测 `python-docx`：缺依赖时，8 个 `writing_word_*` 工具与对 `.docx` 调用的 `writing_audit` 在调用时报错并提示 `pip install python-docx`。

### Migration — 从 2.2.0 升级必须先删掉旧的 skill 副本（fork）

2.2.0 的 postinstall 留在 `$DSH_HOME/skills/writing-guard/`（默认 `~/.dsh/skills/writing-guard`）的副本必须手动删除：它走 filesystem skill provider，`rank = 400`（`@deepseek-ai/dsh-skill-filesystem/lib/index.js:23`），小于插件自注册的 `rank = 600`，同一层同名时 rank 小的先赢，结果是旧正文压掉新条目（宿主还会打一条 "ignored because a higher-priority skill already exists"，`@deepseek-ai/dsh-skill/lib/index.js:320`）。插件只告警、不代删。

```bat
:: Windows（cmd）
rmdir /s /q "%USERPROFILE%\.dsh\skills\writing-guard"
```

```bash
# Git Bash / macOS / Linux
rm -rf ~/.dsh/skills/writing-guard
```

> `state.json` 不在此列，**不要删**：它在 `$DSH_HOME/plugins/dsh-plugin-writing-guard/state.json`，除指纹外还存论文正文明文 baseline，删掉会失去跨轮次的修改前/后比对。

### Why — 为什么去掉 postinstall（fork）

pnpm 11 默认 `strict-dep-builds = true`，任何依赖的构建脚本（含 `postinstall`）都会被拦下，`pnpm add` 以 `ERR_PNPM_IGNORED_BUILDS` 失败并进入「待批准构建」流程——DSH 插件扩展页的 Git URL 安装也会卡在这一步。更麻烦的是 git 依赖的 `allowBuilds` 键是 codeload tarball URL，**每个 commit 都会变一次**，等于每次更新都要重新批准。删掉 postinstall、把 skill 复制改成运行时自注册之后，GitHub URL 安装不再触发任何构建脚本。

### Tests

- `tests/run-tests.mjs:2590` 新增第 14 节「skill 自注册」，27 条断言覆盖：frontmatter 解析（含 `disable-model-invocation` / `user-invocable`、CRLF、非法 name 拒绝）、candidate 的 `source`/`rank`/`resourceBase`/invocation、definition 不带 `rank`/`locator`、provider 名不是保留名 `runtime`、`SKILL.md` 只读一次并缓存、缺 skills 服务时 warn 而不抛、`ctx.get` 抛错时容忍、`registerProvider` 失败时容忍、legacy 目录的推导与检测、`resolveSkillSource` 相对 `lib/` 定位到包内 `skills/writing-guard/SKILL.md`。
- 版本断言同步为 2.3.0。
- 全量测试：`node tests/run-tests.mjs` 459 通过 / 0 失败（2.2.0 是 432，差 27 条即第 14 节）。

### Docs — v2.3.0 安装叙事重写（fork）

- 新增根目录 `INSTALL.md`：三种安装方式（GitHub URL 推荐 / release ZIP 目录 / git clone 目录）、从 2.2.0 升级的迁移步骤、验证清单、卸载、限制。
- `README.md` / `README.en.md` / `USAGE.md` 的安装段落改为「GitHub URL 为主、目录为离线备选」，并补上「升级先删旧 skill 副本」；`ERR_PNPM_IGNORED_BUILDS` 小节改写为「2.3.0 已删除 postinstall，正常不需要批准」；`.tgz` 警告保留原有范围（仅本地 `file:*.tgz` 在带孤儿插件清理的 Desktop 构建上）。
- `SECURITY.md` 版本号与 Supported versions 表更新到 2.3.x，并补一条「安装期 footprint」说明。

## [2.2.0] - 2026-10-20

### Fixed — 控制通知在 rc.2 上被静默丢弃（关键回归）

2.1.0 把通知注入改成"优先 `exec.deferContext`，回退 `additionalContexts`"。在 `tools/post-execute` 监听器里调用 `deferContext` 在 0.2.1-rc.2 上是**无效**的：

- `dsh-tools/lib/index.js:3423-3446` `dispatchScheduledExecution` 在 `:3429` 就取走 `this.deferredContexts.get(exec)` 并在 `:3432-3435` 合并进结果的 `additionalContexts`；
- 而 `postExecute` 直到 `:3455-3469` `finalizeScheduledExecution` 的 `:3464` 才被调用——晚于合并点。

结果是审计正常落盘、终端也能看到，但模型上下文里永远收不到 `<writing_guard_control>`。已在真实宿主（headless profile + 0.2.1-rc.2）上复现，并用会话日志确认。

修复：`src/index.ts:135-158` 的 `attachContext` 不再调用 `exec.deferContext`，而是始终把消息并进**决策侧**的 `additionalContexts`——`dsh-tools/lib/index.js:3601-3626` 才是 `postExecute` 真正读取并合并的位置（`block` 决策时丢弃结果侧上下文、只保留决策自带的，语义仍然正确）。函数改为 `export` 以便直接断言。

必须走决策侧的原因是时序：宿主在 `dispatchScheduledExecution` 里先合并 `deferContext` 再调用 `postExecute`，所以 `postExecute` 里再 `deferContext` 已经错过了合并点——不是「可选的回退路径」问题，而是唯一可行的位置。

### Changed

- 版本号 2.1.0 → 2.2.0：`package.json`、`PLUGIN_VERSION`（`src/rules.ts` / `lib/rules.js`）、`skills/writing-guard/manifest.yaml`、测试断言同步。

### Tests

- 第 13 节新增 6 条 `attachContext` 断言：返回 `additionalContexts`、保留原决策 `kind`、不依赖 `exec.deferContext`、可用于 `block` 决策、保留已有 contexts、`exec` 缺失时容错。
- All 432 tests passing（`pnpm install --ignore-scripts && pnpm build && pnpm test`）。
- 隔离探针在 0.2.1-rc.2 上 30 条断言全通过；真实宿主 E2E 已确认 `<writing_guard_control version="2.2.0">` 进入模型上下文（会话日志中 `source={"kind":"writing-guard","form":"notice"}`）。

### Docs — 文档订正（fork）

- 本仓库是上游 2.0.2 的 fork，**只在 DSH 0.2.1-rc.2 上验证过**（peer: `@deepseek-ai/dsh-tools` / `@deepseek-ai/dsh-llm` `^0.2.1-rc.2`、`@deepseek-ai/cordis` `^4.0.1`）。其他 DSH 版本未验证。
- 本 fork **不发布 npm 包**；npm 上的 `dsh-plugin-writing-guard` 是上游原版，安装说明改成本仓库的 git tag / release ZIP 目录安装。
- 修正文档中不准确的说法：`postinstall` **只探测、不安装** `python-docx`；`state.json` 里除指纹外还存**论文正文明文 baseline**，删掉会丢失跨轮次比对；`notes.md` 只在普通路径下不触发，`paper/notes.md` 仍会审计；同时配置 `mode` 与 `autoAuditMinSeverity` 时后者优先；`autoBrief` 不是每轮；post-execute `block` 只是不挂通知、不回滚已落盘结果；Word 编辑会对整篇文档套默认学术格式；手动工具需传绝对路径。

## [2.1.0] - 2026-10-19

### Changed — 适配 DeepSeek Harness 0.2.1-rc.2

- `peerDependencies` 的 `@deepseek-ai/dsh-tools` / `@deepseek-ai/dsh-llm` 由 `^0.1.0-rc.6` 提升到 `^0.2.1-rc.2`。这是硬门槛：宿主插件管理器会按 `peerDependencies` 做兼容性判定，旧范围在 0.2.1-rc.2 上会被直接判为 `incompatible-version` 并拒绝加载（除非用户手动豁免）。
- `devDependencies` 同步为精确 `0.2.1-rc.2`，`@deepseek-ai/cordis` 由 4.0.1 提到 4.0.5 以与宿主实装对齐（`peerDependencies` 仍为 `^4.0.1`）。
- `engines.node` 由 `>=18` 提到 `>=22.19.0`，与 DSH 宿主包装器的要求一致。
- 消息来源改用自定义 `kind: "writing-guard"`（rc.2 的 `MessageSourceMap` 已移除 catch-all 的 `plugin` kind），并在 `src/host-adapter.ts` 里通过 `declare module` 声明。
- 版本号统一为 2.1.0：`package.json`、`PLUGIN_VERSION`（`src/rules.ts` 与 `lib/rules.js`）、`skills/writing-guard/manifest.yaml`、测试断言。

### Added — `src/host-adapter.ts` 宿主边界适配层

- `targetPathOf` / `resolveTarget` / `getSessionCwd`：目标文件识别覆盖 `write` / `edit` 与 dsh-ops 的 `ops_write_file` / `ops_edit_file` / `ops_replace`（含 `path` 参数），相对路径按会话当前工作目录（优先 `ctx.get("workingDirectory")`）解析为规范绝对路径，不再直接 `fs.readFile` 相对路径。
- `executionKey`：执行键统一取自 `exec.token`（rc.2 是 branded symbol，按 symbol 身份编号），回退 `callId`，再回退目标路径。
- `writeOutcome`：按 rc.2 的分层结果判定 `applied` / `dry-run` / `failed` / `unknown`，不再只看 `isError`，避免把 `isError: false` 且 `status: "error"` 的工具返回值当作成功写入。
- `getSandboxPolicy` / `checkWriteAllowed`：Word 写操作在 `workspace-write` 模式下校验目标仍在政策根内，服务缺失时保持旧行为。

### Fixed — 自动审计与 Word 桥的真实缺陷

- **dsh-ops 写工具漏审计**：此前只识别 `write` / `edit`，`ops_write_file` / `ops_edit_file` / `ops_replace` 完全不触发审计与 preimage 快照。
- **Word CLI 路径错位**：`PLUGIN_DIR` 用 `new URL(import.meta.url).pathname` 得到未解码的 `%20` 路径；同时 Python 资源按 `lib/word_guard/cli.py` 查找，而仓库只分发 `src/word_guard/cli.py`。现改用 `fileURLToPath`，并在 `install-extras.mjs` 与构建流程中把 Python 复制到 `lib/word_guard`。
- **Word 审计读到 JSON 报告**：`readTextFile` 对 `.docx` 曾把 `cli.py audit` 的 JSON 输出当作正文送进规则引擎。新增 `extract` 命令（`writing_word_extract`）只取段落正文，`{'error': ...}` 业务错误按失败抛出。
- **解释器重试会重复写操作**：`callWordGuard` 原先在任何失败上都会换下一个 Python 候选，写命令可能被执行两次。现在仅在 `ENOENT` / `EACCES`（解释器不存在）时换候选。
- **Python 输出编码**：统一传 `PYTHONIOENCODING=utf-8` / `PYTHONUTF8=1`，避免 cp936 控制台下中文乱码。
- **取消与超时**：Word 桥与 `readTextFile` 透传 `exec.signal`，`writing_word_edit` 的临时文件清理改为 `finally`。
- **通知注入**：改用 `exec.deferContext`（回退 `additionalContexts`），并保留 `tools/post-execute` 的 `block` 决策语义。（**该做法在 0.2.1-rc.2 上无效，2.2.0 已修正，见上**）
- `autoBrief` 改用有类型的 `agent.inject` 与会话工作目录，不再强转可选私有方法。
- 默认状态文件支持 `DSH_HOME`，回退 `~/.dsh`。

### Tests

- All 426 tests passing (`pnpm install --ignore-scripts && pnpm build && pnpm test`)。
- 新增第 13 节「宿主适配层」36 条断言，覆盖 `targetPathOf` / `resolveTarget` / `getSessionCwd` / `writeOutcome` / `checkWriteAllowed` / `executionKey` 的 rc.2 边界。
- 文档中的测试数由 394 更正为 426（`394` 此前与仓库实际不符，`v2.0.2` 标签本身只有 390 条断言，本次新增 36 条）。
## [2.0.2] - 2026-10-05

### Changed — Word Guard 同步至 word-guard v1.1.0

**核心理念不变：Change what was requested. Verify what wasn't.**

- Vendor `src/word_guard/` 同步到最新 word-guard（v1.1.0）。插件工具签名未变，`writing_word_edit` 与 `writing_word_format_tables` 自动获得下列新行为：
  - `cli.py`：新增 `format-equations` / `format-paragraphs` / `format-defaults` 命令；`edit` 在完成 run-aware 替换后自动套用表格 / 公式 / 正文段落默认格式。
  - `table_format.py`：三线表前先清除旧表格样式（table style 引用、style look、边框、底纹），套用后单元格水平 + 垂直居中；未知非版式表格默认纳入格式化（`include_unknown` 默认由 `False` 改为 `True`）。
  - `equation_audit.py`：新增章节式编号 `(4-1)`、`(4-14a)` 的识别与连续性判定（章内序号连续、章号递增、同号后缀互异），与连续式 `(1) (2) (3)` 并存；编号解析改为正则常量并新增 `_number_key` / `_numbering_style` / `_check_continuity`。

### Added — 两个可独立调用的格式化模块

- `equation_format.py`：原生 OMML 公式居中，带编号时用 center/right 制表位把编号排到右边距，不改动公式本体。
- `paragraph_format.py`：疑似正文段落默认两端对齐，跳过标题、图表题注、公式、参考文献与表单标签。

### Changed — 版本号统一

- `package.json`、`PLUGIN_VERSION`（`src/rules.ts` 与编译产物 `lib/rules.js`）、`skills/writing-guard/manifest.yaml`、测试断言统一为 2.0.2。
- 说明：`lib/` 为提交入库的编译产物，本次仅同步 `PLUGIN_VERSION` 一个常量；其余文件与源码一致，完整重建（`pnpm build`）结果不变。
- All 394 tests passing (`pnpm install --frozen-lockfile && pnpm build && pnpm test`)。

### Not included

- `format-equations` / `format-paragraphs` / `format-defaults` 暂未注册为独立插件工具（需改 `src/index.ts` 并重建 `lib/`）；目前通过 `writing_word_edit` 的默认格式行为或直接调用 Python CLI 使用。

## [2.0.1] - 2026-09-04

### Changed — v2.0 cleanup

- Replace `rulesBrief()` with v2.0 Manuscript Policy (Source authority / Argument economy / Do not close every semantic loop / Clarity is not exhaustiveness / Editing order / Scientific integrity / Deterministic checks).
- Remove old 发布会原则 section (优势必须明确说出来 / 打不过的维度 / 不主动示弱).
- Copy v2.0 `SKILL.md` (root + `skills/`) with Manuscript Writing Policy.
- Update `manifest.yaml` version to 2.0.1.
- Update README/README.en test counts to 394.
- All 394 tests passing.

## [2.0.0] - 2026-09-03

### Changed - Prompt-first scientific prose discipline

- Repositioned STYLE from "AI detector" toward **Argument Economy & Prose Discipline**.
- Added prompt-level manuscript policy: **Critique is not content**, **Every sentence must earn its place**, **Prefer CUT over REWRITE**, **Do not close every semantic loop**, **clarity is not exhaustive explanation**, style-only revisions default to same length or shorter, and **CUT -> PRUNE -> RECAST -> SPLIT**.
- Added explicit control-plane separation: reviewer comments, user editing instructions, guard findings, rejected alternatives, and remediation text are not manuscript evidence.
- Auto-audit injection no longer feeds natural-language rewrite suggestions **or diagnostic snippets** back to the agent. It now emits rule/action metadata with a hard "not prose source" boundary, reducing control-vocabulary re-amplification.
- Added `EditAction`: KEEP / CUT / TIGHTEN / REFRAME_TO_FACT / RELOCATE / QUERY.
- Added deterministic candidate cues for defensive-purpose framing, semantic-closure markers, and content-free evaluation in English/Chinese.
- Long-sentence and modifier-chain remediation now prunes before splitting, reducing AI-style explanatory expansion.
- Generic-claim remediation now tries deletion first and forbids expansion merely to make an implication explicit.
- Retained Scholarship/Epistemic Lock, Journal Engine, Delivery Guard, and Word/OOXML integrity as deterministic post-generation checks.
- Fixed TypeScript compatibility for DSH agent lifecycle events exposed at runtime but absent from the installed event-key typings.
- Synchronized package/plugin/skill version to 2.0.0.

### Research basis

- Nature Methods: every word should do useful work; readers bring intelligence and do not need incessant repetition.
- ICMJE: discuss real limitations while avoiding detailed repetition and unsupported conclusions.
- Recent open-source defensive-writing skills informed taxonomy design; see THIRD_PARTY.md.
- Added `RESEARCH_BASIS.md` documenting the editorial principles and the boundary between useful explanation and over-explication.

## [1.8.2] - 2026-09-01

### Added — DOCUMENT 第五支柱：Word Document Integrity Guard

**核心理念：Change what was requested. Verify what wasn't.**

#### Word Guard 工具
- **`writing_word_scan`**：DOCX 结构化扫描，返回标题层级、段落信息、表格、复杂对象检测、文档 profile。
- **`writing_word_edit`**：安全局部编辑，支持 text_only/structural/format_normalization 三种模式。run-aware 编辑保留格式，保护公式/图片/交叉引用/书签。
- **`writing_word_audit`**：DOCX 写作审计，检测 revision residue、AI 风格、单位格式。
- **`writing_word_scope_check`**：编辑前后范围完整性验证，指纹检测格式/对象漂移。
- **`writing_word_format_tables`**：三线表格式化，智能区分数据表 vs 布局表，单元格级边框避免分页问题。
- **`writing_word_audit_equations`**：OMML 公式审计，检查数学字体、编号连续性、基线对比。
- **`writing_word_package_validate`**：OOXML 包完整性检查，检测 malformed XML、broken relationships、orphan media。
- **`writing_word_fingerprint`**：基准格式指纹，记录 styles/settings 哈希、section geometry、表格签名。

#### 三线表智能格式化
- 表格分类：data/layout/unknown，自动跳过非数据表。
- 单元格级边框：避免分页时出现假边框。
- 基线继承：可从参考文档继承边框宽度。
- 表头加粗：opt-in，默认不修改排版。

#### 基准格式指纹
- styles/settings/numbering SHA-256 哈希。
- 数学字体检测。
- Section geometry（页面尺寸、边距）。
- 表格边框签名。
- 公式段落样式。

#### OOXML 包验证
- 解析全部 XML parts。
- 检查 relationships 完整性。
- 检测 orphan media。
- 自动修复 durableId 和 xml:space。

#### 公式审计增强
- 编号连续性检查。
- 基线数学字体对比。
- 制表位检测。

#### 编辑器改进
- 标红后文本颜色继承修复（保留原始颜色）。
- CLI 参数转发修复（output/mode/scope）。

#### Skill
- 新增 `writing-guard` skill，支持自然语言触发。

### Fixed
- 修复 after_text 颜色继承问题。
- 修复 CLI edit 命令的 output/mode/scope 参数转发。

---

## [1.7.0] - 2026-08-24

### Added — DELIVERY 第四支柱：Context-to-Artifact Leakage (CAL) 检测

- **`writing_delivery_audit` 工具**：新增第四检测层 DELIVERY，与 STYLE / EVIDENCE / JOURNAL 并列。
  检测工作上下文、被否决方案和修改过程无事实依据地泄漏到最终成品。
  CAL = Context-to-Artifact Leakage（工程术语，非学术术语）。
- **`DELIVERY_CANDIDATE` 发现种类**：当 baseline 不可用且文本包含删除/替换动作时，
  以 low confidence 发出候选警告（不编造事实）。
- **`REJECTED_ALTERNATIVE_LEAKAGE` 重写**：
  - NFKC 归一化 + 保留空格的 `normForMatch`，支持全角字符匹配（方案Ａ ↔ 方案 A）。
  - 字符边界检查：防止 "toast" 在 "toasted" 中误匹配、"cat" 在 "catalog" 中误匹配。
  - 逐匹配 per-match 保护：±40 字符窗口内命中 PROTECTED_NEGATION 时抑制，
    取代旧的全文本 whole-text gate。
  - 停用词防护：独立的 "no/not/without/remove/不/没有/删除/不再" 等单独作为
    rejectedTerms 时永远不产生高置信度发现。
  - 去重：相同归一化形式的多个 rejectedTerms 只产生一个发现。
- **`checkDefensiveHedge`**：检测 "we do not claim X" + X 在被否决上下文中的情况，
  产生 REVISION_PROCESS_LEAKAGE（置信度 medium）。建议保留底层科学内容，
  仅重新考虑防御性修饰语是否必要。排除 "establish/indicate/suggest"，
  确保 "does not establish causality" 不被误报。
- **`PROTECTED_NEGATION` 扩展**：
  - EN：`do not establish/imply/indicate/suggest/demonstrate/support/show`、
    `cannot conclude/confirm/claim/determine/rule out`、
    `must not be`、`will/would not retry`。
  - ZH：`未证明/表明/显示/证实/建立`、`不构成`、`不表示`、`不得/不能/不可重试`。
- **token 级基线匹配**：`existsInBaseline` 新增 ASCII 词（≥3 字符）+ CJK 二元组级别
  匹配，防止 "Toast errors" ↔ "Toast notifications" 的真实迁移误报。
- **`取消` 动作识别**：中文 ACTION_SUBJECT_PATTERNS 和 REAL_ACTION 新增 `取消`，
  支持 "取消抽奖环节，改为现场互动" 模式。
- **`hasRejectionContext` 门控**：当调用方已提供 rejectedTerms/rejectedClaims 时，
  DELIVERY_CANDIDATE 不再触发（因为有更准确的 UNJUSTIFIED_NEGATIVE_REFERENCE）。
  baseline 可用时仍照常执行 UNJUSTIFIED 检查。
- **反事实对验证**：同一最终产物 + 不同被否决历史 → 合规结论不变（B 的
  交付物提及被否决术语时产生 CAL 发现，A 不产生）。

### Limitations

- 确定性规则无法可靠检测所有语义改写（semantic paraphrase），只能覆盖
  可以用正则 + 归一化匹配表达的泄漏模式。

### Tests

- 新增 Section 97：28 个 v1.7.0 回归测试，覆盖 Spec A（ZH 取消）、
  Spec B（coding Toast + UNJUSTIFIED 双发）、Spec C（科学防御修饰语），
  以及 must-not-alarm 保护（科学零结果/安全声明/不含花生/不得重试）、
  真实迁移 TN、token 级匹配、反事实对、NFKC 全角匹配、停用词防护、
  surface 严重度、DELIVERY_CANDIDATE、防御修饰语检测、summary 完整性。

- `PLUGIN_VERSION` 1.6.2 → 1.7.0。

## [1.6.2] - 2026-08-17

### Added / Fixed — Rhetorical Semantics Hardening

- **修复中文 Rhetorical Moves 的 `` 边界问题（P0）**：中英文 regex 拆开，中文不再经过 ``，
  `近年来 / 随着 / 背景 / 缺乏 / 尚未 / 本研究` 等中文 move 现在能正确识别。
- **Rhetorical order fit 改用 medoid sequence（P0）**：不再把 frequency-sorted move list 当目标顺序；
  Journal Profile 新增 `sectionSequences.<section>.medoid`，取 corpus 中真实存在且与其他序列平均 LCS
  相似度最高的序列作为 canonical order。
- **`results_discussion` 双 move vocabulary（P1）**：combined section 同时支持 Results moves
  （finding / comparison / unexpected）和 Discussion moves（summary / interpretation / limitation /
  implication / future）。
- **transitions 改为 section-bound（P1）**：新增 `sectionTransitions`，避免 Abstract / Introduction /
  Discussion 共享 move 时互相污染；旧全局 `transitions` 保留兼容。
- **spanKind 真正进入统计口径（P1）**：新增 `spanDensity`、`recognizedClaimDensity`、
  `highCausalDensity`、`hedgedClaimDensity`、`strongEvidentialDensity`，区分“所有 proposition spans”
  与“明确 scientific claim”，并同步进入 Journal Profile / Journal Fit。
- **Journal Fit 引入分组权重（P1）**：按 句法结构 20% / 语态人称 10% / 引用 15% / 科学主张 35% /
  修辞结构 20% 分组加权，不再由 metric 数量隐式决定模块权重。
- **Journal Fit 新增 `rhetorical transition fit`（P1）**：除顺序相似度外，额外计算当前稿件每个
  move transition 在目标期刊 corpus 中的出现概率，未出现过的 transition 按 0 计，避免只奖励 LCS 命中。
- `PLUGIN_VERSION` 1.6.1 → 1.6.2。

### Tests

- 新增中文 Introduction 序列、medoid order、results_discussion 双 move、procedural/descriptive
  不进入 recognized scientific claim、order permutation 等回归测试。

## [1.6.1] - 2026-08-17

### Added / Fixed — Semantic Hardening

- **`claimDensity` 取代 `claimCount` 进入 Journal Fit**：`claimCount` 保留为描述性元数据，
  主分数改用 `claims / 1000 words`，避免 section 长度直接主导分数。
- **`ClaimSpan.spanKind`**：新增 `claim / procedural / descriptive / unknown` 启发式标签，
  为后续真正的 proposition semantics 留出扩展点。
- **移除旧 regex epistemic 重复计权**：Journal Fit 主分数不再直接使用 `hedgeDensity` /
  `causalForce` / `evidentialForce` 三个旧 regex 密度，避免与 ClaimSpan epistemic ratios 重复。
- **`results_discussion` 独立 canonical section**：不再把 `Results and Discussion` 强行并入
  `results`，避免混合解释/机制污染 Results 语料。
- **epistemic ratios 数值 TP/TN 测试**：覆盖 highCausal / strongEvidence / hedged / scope /
  null 的真实语义。
- `PLUGIN_VERSION` 1.6.0 → 1.6.1。

### Tests

- 298 → 308: semantic hardening TP/TN（10 项新增）。

## [1.6.0] - 2026-08-17


### Added — Rhetorical Moves（Introduction / Discussion / Results / Methods 序列）

- **`detectRhetoricalMoves(text, sectionName)`**: 零 LLM 的轻量 rhetorical move 检测，返回去重后的 move 序列。
- **Journal Profile `rhetoric` 升级**：
  - `sectionMoves`: 每个 canonical section 的 move 出现频率
  - `transitions`: move → move 的转移概率
  - `moves`: 全局 move 频率
- **Journal Fit 新增 rhetorical 指标**：
  - `rhetorical move coverage`
  - `rhetorical order fit`（LCS 序列相似度）
- `PLUGIN_VERSION` 1.5.0 → 1.6.0。

### Tests

- 294 → 298: rhetorical moves 单元测试、rhetoric profile sectionMoves/transitions、Journal Fit rhetorical metrics。

## [1.5.0] - 2026-08-17


### Added — Epistemic Journal Fingerprint（复用 ClaimSpan）

- **Journal Engine 不再只数 regex 词频**：`computeSectionSample` 现在通过
  `splitSentences` → `extractClaimSpans` 提取每个章节的 claim-level 科学主张指纹。
- **`JournalSectionProfile` 新增 v1.5 分布字段**：
  - `claimCount`
  - `highCausalRatio`（causalLevel ≥ 4）
  - `hedgedClaimRatio`
  - `strongEvidentialRatio`（evidentialLevel ≥ 4）
  - `scopeQualifiedRatio`
  - `nullFindingRatio`（零结果/否定）
- **Journal Fit 新增 6 个 epistemic 指标**，与原有句法/引用指标一起参与打分。
- **`JournalProfile.epistemics` 同步扩展**，全局 corpus 也能输出 epistemic fingerprint。
- `PLUGIN_VERSION` 1.4.2 → 1.5.0。

### Tests

- 293 → 294: epistemic fingerprint distributions 存在性检查。

## [1.4.2] - 2026-08-17


### Added / Fixed — Journal Fit engineering hardening

- **CI 真实语料解耦（P0）**: real-corpus smoke test 在本地语料不存在时自动 SKIP，不再让 GitHub
  Actions / npm publish 因缺少 `D:\裂缝盐析` 而失败；支持 `WRITING_GUARD_REAL_CORPUS` 环境变量指定语料目录。
- **Ratio 型指标评分修复（P1）**: `journalMetricScore` 增加 `minSpread`，第一人称/被动语态等 0–1
  比例指标使用 `minSpread=0.05`，避免 10% vs 90% 仍被误判为 ok。
- **引用密度拆分（P1）**: Journal Profile 新增 `bibliographicCitationDensity` 与
  `figureTableReferenceDensity` 两个独立分布；Journal Fit 分别输出“文献引用密度”和“图表引用密度”。
- **Journal Fit Confidence（P1）**: 报告新增 `confidence`（very_low/low/medium/high）与
  `corpusSize`；formatReport 显示 Profile Confidence 和每个 section 的 `n=` 覆盖数。
- **Canonical section aliases 扩充（P2）**: `materials & methods`、`experimental methods`、
  `modeling/modelling`、`summary`、`results and discussion`、`background` 等常见别名归一化。
- `PLUGIN_VERSION` 1.4.1 → 1.4.2。

### Tests

- 291 → 293: Journal Fit confidence/corpusSize、split citation distributions。

## [1.4.1] - 2026-08-17


### Fixed / Added — Corpus-aware Journal Distillation

- **`computeJournalProfileFromDocuments(documents, opts)`**: 新增多论文聚合入口。每篇论文独立
  `preprocess` / `detectSections`，不再 `chunks.join("

")` 后当作一篇超长文档。
- **Canonical section mapping**: `method / methods / methodology / materials and methods` → `methods`；
  `conclusion / conclusions` → `conclusion`。
- **`JournalSectionProfile` 全部指标升级为 `Distribution`**: `sentenceLength` / `paragraphLength` /
  `hedgeDensity` / `causalForce` / `evidentialForce` / `firstPersonUsage` / `passiveVoice` /
  `citationDensity` 都保存跨论文聚合后的分布；新增 `articleCount`。
- **`auditJournalFit()` 修复**: 删除 scalar 伪装 Distribution 的临时逻辑，所有指标直接使用真实
  Distribution 打分；新增 **引用密度** 进入 Journal Fit。
- **`writing_journal_profile`**: 按 `JournalDocument[]` 读取每篇论文，并正确写入
  `metadata.sampleSize = documents.length`。
- **被动语态检测增强**: 补充 `shown / found / given / seen / known / taken / made / used /
  considered / observed / measured / performed / conducted / calculated / estimated / simulated /
  modeled / modelled / reported / detected / described / discussed / presented` 等常用过去分词。
- `PLUGIN_VERSION` 1.4.0 → 1.4.1。

### Tests

- 284 → 291: sections 91–92（corpus-aware 三篇 Results 中位数聚合、D盘真实 source.md smoke test）。

## [1.4.0] - 2026-08-17


### Added — Journal Engine（期刊写作蒸馏与 Journal Fit，DSH Scientific Writing Guard 基础层）

- **`JournalProfile` schema**: 新增 `Distribution` / `JournalSectionProfile` / `JournalProfile` /
  `JournalFitReport` 类型——从目标期刊代表论文提取句长/段长/hedge/因果力/证据力/第一人称/被动语态/
  引用密度的抽象统计分布，不保存论文原句。
- **`writing_journal_profile` 工具**: 从目标期刊代表论文目录/文件（.md/.tex/.txt）蒸馏 Journal Profile，
  零网络零 LLM，纯本地统计；支持 `journal` / `articleType` / `discipline` 元数据。
- **`writing_audit(journalProfile=...)`**: 传入 Journal Profile JSON 后，输出 section-level Journal Fit
  报告（每个章节契合度百分比 + 主要差异 + 目标分布范围），并在 `formatReport` 中独立展示。
- **`computeJournalProfile` / `auditJournalFit`**: 导出纯函数，供 tests / 其他 DSH 工具直接调用。
- **`rulesBrief` 新增 Journal Engine 纪律**: 明确 Journal Fit 不能覆盖 Scientific Integrity 的优先级
  （Invariant > Epistemic Safety > Journal Requirement > Journal Norm > Journal Style）。
- **`claimAnchor` 中文支持**: Epistemic 指纹的 claim identity 增加 CJK bigram，帮助中文 scientific
  revision 区分不同 claim 上的相同漂移（模型A vs 治疗组不再因同一种关联→因果变化而指纹碰撞）。
- `PLUGIN_VERSION` 1.3.0 → 1.4.0，package.json / CHANGELOG / SKILL / rules.ts 版本统一。

### Tests

- 276 → 284: sections 89–90（Journal Profile 蒸馏 metadata/distributions/statistics-only、Journal Fit 审计/format/缺失章节 warning）。

## [1.3.0] - 2026-08-16

### Added — 篇章统计层（第 10 轮评审 9.55/10：局部规则 → 篇章统计 → 科学完整性）

- **`paragraph-rhythm`（段落节奏，aggregate）**: 一次计算多个信号——一句成段比例（碎片化，
  ≥35% 且 ≥3 段）、段长中位数/标准差/CV、长段 outlier 比例（拥塞，> 中位数 2.5 倍 ≥2 段）、
  连续 ≥3 段长度在中位数 ±15% 内的 run 数（过度整齐，≥2 处）。节奏统计只用 prose-only
  段落（排除标题/图片/作者行/表格残留等版式元素行，避免把正常版式误报为碎片化）。
- **`sentence-rhythm-uniformity`（句长节奏均匀）**: 段落内连续 ≥3 句长度在局部中位数 ±15% 内
  且全文 ≥2 处 → "节奏过匀"（variance 过小 + 连续发生）；有作者 styleProfile 时对比历史
  `sentenceLengthStd`（当前 std < 历史 60% → 更整齐）——adaptive threshold 原则：
  有 profile 用历史分布，无 profile 用 conservative heuristic。
- **`repeated-discourse-scaffold`（重复逻辑脚手架）**: 段落抽象为枚举签名（首先→其次→最后 =
  `1-2-4`、第一→第二→第三 = `1-2-3`、First→Second→Third、从X层面→从Y层面 = `P-P-P`），
  同一签名在 ≥2 个独立段落出现 → 模板化。单次列举正常（candidate）。
- **`punctuation-scaffold-overload`（标点脚手架过载）**: 同一句内 ≥3 类结构标点
  （括号/冒号/分号/引号/破折号）聚集；豁免符号定义列表（`1) RMSE: ...; ...`、
  `(a)(b)(c)` 图注、`Level-2 (unseen-combination): ...` 等论文标准格式）。
- **`coined-framework-language`（自创框架词，形式规则）**: A-B-C 短线框架（"输入—处理—输出"）、
  同一段 ≥2 个不同 XX化/XX力、≥3 个不同 XX性（可持续性/系统性单独出现是正当术语）、
  XX闭环/赋能机制——全部 candidate。
- **`generic-claim-candidate`（正确但空泛）**: 多弱信号组合（抽象名词 ≥2 + 无实体/数值/引用 +
  无方法动作 + 万能句型），≥3 信号同时满足才报；中英双语；candidate + low。
- **`summary-cliche-positional`（总结套话位置感知）**: 不新增词表——同一总结套话
  （综上所述/in conclusion）在每个小节末尾反复出现（≥2 个小节末尾）才报。
- **`local-citation-integrity`（本地引用完整性，零网络确定性）**: `\cite{key}` ↔ `.bib` 条目
  存在性、`\ref` ↔ `\label` 对应、bib 条目缺 title/year/author、同一 DOI 对应多个 key。
  写作/自动审计路径都会探测目标文件同目录的 `.bib`；"该文献是否支持这句话"明确留在插件边界外。
- **StyleProfile 升级为"节奏指纹"**: 新增 `sentenceLengthCV`、`shortSentenceRatio`、
  `longSentenceRatio`、`paragraphLengthStd`、`paragraphLengthCV`（向后兼容，旧档案缺省跳过）。
- **`PLUGIN_VERSION` 1.2.3 → 1.3.0**，版本源统一（package.json/CHANGELOG/SKILL/rules.ts）。

### Tests

- 246 → 276: sections 81–88（paragraph-rhythm 三类 TP/TN、sentence-rhythm run+author TP/TN、
  scaffold 中英 TP/TN + signature 单元、punctuation overload TP/TN + 定义列表豁免、
  coined framework TP/TN（含 XX性 正当术语 TN）、generic claim 中英 TP/TN、
  citation integrity 解析/TP/TN/无 bib no-op、summary-cliche positional TP/TN）。

## [1.2.3] - 2026-08-16

### Added — claim identity in fingerprints + unpaired inventory (1.2.2 评审 9.55/10 的三项)

- **Epistemic fingerprints carry claim identity (P0)**: `Hit` gains a `fingerprintKey` field,
  separate from the display `matchText`. Epistemic events now fingerprint on a lightweight
  `claimAnchor` (subject + content tokens, zero-NLP: "The intervention was associated with
  mortality" → `intervention|associated|mortality`) — two different claims undergoing the exact
  same association→causation drift no longer share a fingerprint, so the incremental auto-audit
  treats the second claim's change as **new**. Fingerprints use a deterministic FNV-1a hash of
  the full key (no more `slice(0, 60)` truncation collisions). `FINGERPRINT_VERSION` 6 → 7.
- **Global Scholarship Inventory uses unpaired multiset (P0/P1)**: new `diffScholarshipInventory`
  performs raw multiset conservation with **no pairing** — in a version-gap, "5 mg → 6 mg" is
  reported as "带单位数值：移除 1 / 新增 1" instead of vanishing into a `changed` pair that the
  removed/added-only counter missed. Iterates all `ScholarshipType`s (number/percent/pvalue/ci/
  cite/ref/figure/table/doi) so the inventory can't drift from the engine's entity set.
- **Unified marker-event confidence (P1)**: `markerEventTier(sim, positionalFallback)` is now
  shared by added and removed directions — "how sure we are this is the same claim" no longer
  depends on the change direction. Positional-fallback events below 0.55 sim are `candidate`
  (not hard-coded `invariant`), consistent with the removed side.

### Tests

- 240 → 246: same-drift-on-different-claims distinct fingerprints + diffAudit-new + stability,
  unpaired inventory counts number replacement (and pvalue coverage), fallback added→candidate.

## [1.2.2] - 2026-08-16

### Fixed — automatic Guard delivery (1.2.1 评审 P0×2 + P1×2 + P1/P2)

- **Event-level fingerprints (P0)**: `hitFingerprint` no longer infers "aggregate" from
  `paragraphIndex === -1`. A whitelist (`AGGREGATE_RULE_IDS`: density/section/style-profile
  rules) keeps aggregate semantics; Scholarship/Epistemic integrity events now fingerprint on
  their `matchText` — "5 mg→6 mg" and "10 mg→12 mg" are distinct events, so the incremental
  auto-audit no longer treats a *new* scientific change as the same old issue and stays silent.
  `FINGERPRINT_VERSION` 5 → 6 (old state rebuilt).
- **Invariants always surface (P0)**: `filterReport` keeps every `findingKind === 'invariant'`
  hit regardless of the severity filter — conservative mode's `high` gate now applies to
  style/rhetorical/formatting issues only. MEDIUM invariants (added citations/numbers/DOIs,
  added negation/null findings, evidence-status drift, scope drift) are no longer silently
  dropped from the auto-audit notification.
- **SCOPE lastIndex bug (P1)**: `isScopeOnlyFragment` now uses a `/g`-free `SCOPE_TEST_RE`
  clone — consecutive scope fragments ("In this cohort, under these conditions, …") no longer
  fail the second `.test()` call.
- **Subject bonus requires non-empty subjects (P1)**: `'' === ''` no longer grants +0.3
  (pure-Chinese candidates vs mixed-script candidates no longer rank wrongly).
- **Version-gap keeps a Global Scholarship Inventory (P1/P2)**: when alignment F1 < 0.2,
  line-level pairing is skipped (it would fabricate "5 mg→7 mg" pairs), but the full-document
  multiset counts for citations/DOIs/figures/tables/numbers are still computed and reported
  ("引用：移除 12 / 新增 17；DOI：移除 2 / 新增 3…") for human structural review.

### Tests

- 233 → 240: distinct event fingerprints + diffAudit non-collapse + aggregate preserved,
  invariant-survives-filter / candidate-still-filtered, multi-scope lastIndex regression,
  version-gap inventory.

## [1.2.1] - 2026-08-16

### Fixed — Scholarship Lock hit-emission gaps (1.2 评审 P0) & precision

- **Scholarship Lock full hit emission (P0)**: `lockTypes` now includes `number` and `doi` —
  "5 mg deleted", "DOI replaced" previously only showed in the integrity summary without a
  concrete hit. A new `diff.added` loop emits hits for every protected entity introduced
  (citation/figure/table/number/DOI added out of nowhere) as MEDIUM/invariant — no more
  "summary says ✗, details show nothing" mismatch. changed/removed stay HIGH.
- **self-report canonical/regex fix (P1)**: `EVIDENCE_STATUS_RE` now matches `self reported`
  (space variant) via `self[\s-]?report(?:s|ed)?`; `self-report`/`self-reports` fold into the
  `self-reported` canonical key alongside the spaced forms.
- **Positional fallback honesty (P1)**: short-document fallback events now carry the **real**
  cosine similarity (no more hardcoded 0.5) and a `positionalFallback` flag — reports say
  "short-text positional fallback, not high-confidence lexical alignment".
- **Scope-only unification (1.3 preview)**: `SCOPE_PREFIX_RE` removed; `isScopeOnlyFragment`
  reuses `SCOPE_RE` directly (plus "contains no causal/evidential marker" check) — the scope
  detector and scope attachment can no longer drift apart. `Within this sample,` /
  `during the study period,` etc. now attach to the following claim.
- **Alignment tokenizer fix (found while testing)**: sentence alignment now uses a
  stop-word-preserving tokenizer — `results`/`experiment`/`model` etc. are claim-identity words
  and were being filtered by the restatement stop list, breaking alignment of entity-bearing
  sentences. `tokenizeForSimilarity` (stop-filtered) remains for restatement-loop semantics.

### Tests

- 225 → 233: number-removed/added, DOI-replacement, cite-added, figure-added, self-report
  canonical TN/TP, scope-only unification.

## [1.2.0] - 2026-08-16

### Added — claim alignment credibility (1.1 评审 9.4/10 的 4+2 项)

- **Raw-threshold fix (P0)**: clause pairing now gates on **raw** cosine ≥ 0.3; the subject bonus
  only ranks among candidates that already pass — "The model predicts mortality" vs "The model was
  initialized using pretrained weights" (same subject, raw sim ~0.29) is no longer bound as the
  same claim.
- **nullResultAdded independent + two-way dedup (P0)**: null-result additions get their own event
  stream instead of being folded into `negationAdded`; overlap dedup (keep the more specific
  null-result marker) now runs on both removed and added directions.
- **Scope-prefix attachment**: "In this cohort, / Under these conditions, / Among participants,
  / 在本实验中…" no longer become standalone ClaimSpans — they attach to the following claim span
  (scope markers belong to the claim they qualify).
- **Fragment-aware clause segmentation**: relative clauses ("The model, which was trained on
  Dataset A, …") and subjectless predicate fragments ("…, achieved higher accuracy.") merge into
  the main clause — spans are closer to real claims than comma-delimited fragments.
- **Alignment-uncertain candidate**: an unmatched clause carrying protected markers
  (negation/null/scope/evidence-status) no longer degrades back to a sentence-level bag-of-markers
  comparison. Without a reliable claim identity, the engine refuses to assert preservation or
  removal and emits a `claim-alignment-uncertain` review candidate instead.
- **EvidenceStatus canonical enum direction**: canonicalization now folds self-report variants
  (self-report/self-reports/self-reported/self reported) and modelled/modeled into single
  canonical keys.
- **Short-document positional fallback**: when sentence alignment yields zero pairs but both sides
  have ≤3 sentences, position = identity — marker conservation runs positionally (claim drift still
  requires lexical similarity), so "Z improved" → "Z did not improve" (sim≈0.35) is no longer a
  miss; version-gap thresholding uses minSim 0.35 so short rewrites are not misread as full rewrites.

### Tests

- 218 → 225: raw-threshold TP, alignment-uncertain TP (+no-false-verdict), null-added TP + dedup,
  scope-prefix attachment, relative-clause merge.

## [1.1.0] - 2026-08-16

### Added — claim-bound integrity (1.0 评审 P0/P1/P2)

The next layer of the Revision Integrity model: markers are now **bound to the claim they belong
to**, not a bag-of-markers over the sentence.

- **Claim-bound marker conservation (P0)**: negation/null/scope/evidence-status are compared per
  aligned clause pair (with unmatched-clause fallbacks against the full sentence on the other
  side). The swap case the sentence-level multiset could not see is now caught:
  "X did not improve, but Y improved" → "X improved, but Y did not improve" (both `did not` counts
  identical at sentence level, scientific conclusions swapped).
- **Subject-consistency pairing reward (P0, discovered while testing the swap case)**: best-match
  pairing adds a +0.3 score when both clauses share the same subject — "X did not improve" now
  pairs with "X improved" instead of the lexically closer "Y did not improve".
- **Marker canonicalization (P0)**: diff keys are canonicalized (lowercase; modelled/modeled →
  modelled; self reported/self-report* → self-reported) — case-only or en-US/en-GB spelling edits
  are no longer reported as status drift.
- **Scope-added events (P1)**: introducing a scope boundary ("The treatment improves survival" →
  "In this cohort, …") is a possible narrowing of external validity — LOW/invariant event, while
  removal stays MEDIUM.
- **`shows that` / `demonstrates that` role fix (P1)**: that-complements restore epistemic role
  even when the subject is Figure/Table ("Figure 4 shows that treatment increases survival");
  only display objects (architecture/workflow/schematic/example) stay descriptive.
- **Multi-axis deltas in one claim-drift event (P1)**: causal + evidential + hedge changes on the
  same clause are all preserved in a single hit (`delta：因果力 1→5，证据力 1→5，hedge 有→无`)
  instead of silently dropping secondary axes.
- **Version-gap symmetric coverage (P2)**: alignment rate now uses `2·aligned/(before+after)`
  (F1) — before=100 / after=10 with all 10 aligned no longer reads as 100% comparable.
- **Null/negation overlap dedup (P2)**: "did not improve" matching both negation and null-result
  regexes now reports the more specific null-result event only.

### Tests

- 209 → 218: negation swap TP, evidence-status swap TP, canonical TNs, scope-added TP,
  shows-that TP + descriptive TN, multi-axis deltas preserved.

## [1.0.0] - 2026-08-16

### Added — Evidence-Status Lock (Revision Integrity model complete)

The epistemic representation is now the full "scientific commitments" set the 0.9 design review
called for: causal force, evidential force, modality (hedge), negation, null findings, scope, and
now **evidence status**. 1.0 = the deterministic delta model is complete:

```
Scientific tokens        Scientific commitments
├─ number                ├─ causal force
├─ statistic             ├─ evidential force
├─ citation              ├─ modality / hedge
├─ DOI                   ├─ negation
└─ figure/table          ├─ null finding
                         ├─ scope
                         └─ evidence status (v1.0)
            ↓ before → aligned claims → after
            ↓ deterministic delta
```

- **Evidence-Status Lock** (`evidence-status-drift`, MEDIUM/invariant): sentence-level multiset
  conservation of source-status markers (reported/self-reported/observed/measured/recorded/
  detected/visualized/implemented/deployed/installed/estimated/simulated/modelled/calculated/
  derived/inferred/obtained). "participants reported improvement" → "participants improved"
  (report-state erased into a direct claim), "observed rate" → "estimated rate" (status swap),
  and "modelled results" introduced are all flagged for verification — never auto-judged.
- Integrity regression report gains a sixth line: evidence status.
- `writing_audit` description and `writing_rules` brief document the new lock.

### Tests

- 204 → 209: reported-removed TP, observed→estimated TP, modelled-introduced TP, unchanged TN,
  integrity field.

## [0.9.3] - 2026-08-16

### Added — epistemic representation precision (0.9.2 评审的 4 个 engine 问题 + ESR 实测发现)

- **Evidential role disambiguation (P0)**: `EVIDENTIAL_LADDER` now applies per-marker context
  role checks — "Figure 4 shows the model architecture" (descriptive), "a baseline is established"
  (procedural), "confirm configuration/identity/setup" (procedural), "the model demonstrates
  capability" (descriptive) no longer count as epistemic force. Real epistemic drifts
  ("results show" → "results indicate", "well established") still fire.
- **Hedge as independent modality (P0)**: `ClaimSpan.hedged` / `hedgeMarkers` split from the
  evidential integer — "may suggest" → "suggest" (verb level 1→1, hedged true→false) is now
  detected as evidence-force strengthening; hedge introduction detected as weakening.
- **Sentence-level marker multiset for negation/null/scope (P1)**: boolean conservation replaced
  with `diffMarkerLists` multiset conservation (Scholarship Lock's diffValueLists idea) — in
  "X was not associated with Y, and Z did not improve" → "…and Z improved", the "did not" marker
  is removed even though the first clause keeps a negation; partial scope removal
  ("in this cohort, under these conditions…" → "in this cohort…") is detected.
- **Best-match-first clause pairing (P1)**: before-clauses now pick the highest-similarity
  unmatched after-clause within the ±1 window and only then consume it — a low-sim positional
  pair no longer steals the target from a genuinely corresponding clause.
- **Version-gap guard (ESR audit finding)**: when sentence alignment rate < 20% (full-rewrite
  level differences, e.g. the ESR 研究进展0 → V05 FINAL pair at 3.7%), line-level Scholarship/
  Epistemic locks are skipped and a single `version-gap` advisory is reported instead of
  hundreds of misalignment noise hits ("60 d → 5.5 mol", 171 fake citation changes).
- **Causal ladder verb-base fix**: effect/causation rungs now include base forms
  (improve/reduce/increase/modify/influence/promote/enhance/accelerate/attenuate/cause…) that
  were previously missed ("did not improve" no longer reads as a bare 0→4 causal drift).
- Claim-drift hits no longer skip the negation/scope conservation checks on the same clause.

### Tests

- 190 → 204: evidential role TN/TP (Figure/establish/confirm/results/well-established), hedge
  removal/introduction, multi-claim negation multiset, partial scope removal, version-gap guard
  (noise suppression + local-revision unaffected).

## [0.9.2] - 2026-08-16

### Fixed (both discovered by auditing `pore_scale_revised_model_marked_v2`)

- **Clause-misalignment false drifts**: positional clause pairing mispaired citation/infra clauses
  when the revision reordered clauses (e.g. "predicted" vs a citation clause at 96% sentence sim).
  Span-level drift now requires clause cosine ≥0.3 (sentence-level negation/scope locks unaffected).
- **Markdown blockquote broke sentence splitting**: "pore image.\n>\n> As shown in Figure 4(a)…"
  — the period lookahead failed on the `>` marker, merging two sentences into one and producing a
  fake shown→∅ evidential drift. `splitSentences` now strips `>` blockquote markers first.

### Tests

- 188 → 190: clause-reorder TN/TP, blockquote sentence-boundary TP.

## [0.9.1] - 2026-08-16

### Fixed

- **claim-evidence-proximity false positive (real-paper test)**: auditing
  `pore_scale_revised_model_marked_v2.docx` revealed that "a baseline (M1) is established" was
  flagged — `establish` + infrastructure nouns (baseline/protocol/framework/system/dataset/
  benchmark/procedure/workflow/pipeline/registry/criteria/standards) means "to set up", not "to
  prove". The context exclusion now suppresses those collocations while "It is well established
  that…" (a genuine strong claim) still fires.

### Tests

- 183 → 186: establish-a-baseline TN, establish-a-protocol TN, well-established-claim TP.

## [0.9.0] - 2026-08-16

### Added — two-axis epistemic model & clause-level multi-claim drift

Follow-up review (0.8 分析，8.3/10) fixes + the 0.9 design items. All still deterministic.

- **Two-axis claim model** (analysis §"0.9 设计问题"): the single 0–5 ladder is split into
  **causal force** (consistent with(0) < associated(1) < predicts(2) < contributes(3) <
  affects(4) < causes(5)) and **evidential force** (hedge(-1) < suggest(1) < indicate(2) <
  support(3) < show(4) < demonstrate(5) < establish/confirm(6) < prove/guarantee(7)).
  "confirmed an association" is now causal=association + evidential=strong, not a blunt causal L5.
  Hedge removal ("may be associated" → "is associated") is itself an evidential drift.
- **Clause-level multi-claim drift** (`ClaimSpan` + `splitClauses`): sentences are segmented on
  `; , while whereas although but and` (with "between/among X and Y" enumeration protection) and
  each clause's causal/evidential levels are aligned positionally — fixing the structural miss
  where "X caused A, while Y may be associated with B" → "Y caused B" was masked by whole-sentence
  max-level comparison.
- **Alignment-similarity tiers** (analysis item 3): sim ≥0.70 → high confidence / invariant;
  0.55–0.70 → medium / invariant; 0.45–0.55 → low / **candidate** (explicit "please verify" note).
  Completely rewritten sentences (below alignment) can no longer produce false drift.
- **preimage keyed by `exec.token`** (analysis item 4): concurrent edits to the same manuscript no
  longer overwrite each other's before-snapshot; path check inside the entry guards token reuse.
- **UTF-8 baseline byte accounting** (analysis item 5): `Buffer.byteLength` everywhere; per-file
  cap enforced on write — oversized baselines are skipped (never truncated: truncation would
  fabricate integrity diffs); execution preimage still covers the current edit.
- **P0 hotfix** (analysis item 1): `writing_rules` brief no longer tells agents to mechanically
  replace "we believe" with "the results show" (that loop taught the agent to create epistemic
  drift the lock then flags). Calibrated wording: author interpretation → "One possible
  explanation is… / This finding may reflect… / We interpret this as…"; "the results show" only
  when evidence directly supports it.
- Tests 170 → 183: two-axis extraction, multi-claim drift, evidential drift, hedge removal,
  simTier boundaries, low-sim rewrite safety, baseline byte accounting & eviction.

### Changed

- `FINGERPRINT_VERSION` 4 → 5 (claim-drift fingerprints now include axis: `epistemic:claim:causal:1->5`).
- Rule patterns use non-capturing groups (capture groups polluted `.match()` results).
- GitHub/npm description & English README repositioned: **deterministic manuscript integrity guard**.

## [0.8.0] - 2026-08-16

### Added — Epistemic Lock & findingKind（manuscript integrity guard 升级）

Position upgrade: from "AI-style linter + Scholarship Lock" to a **deterministic manuscript
integrity guard** — protecting scientific facts AND epistemic integrity (claim strength, negation,
null findings, scope) during AI-assisted revision. All still local regex/statistics, zero network,
zero LLM.

- **Automatic Scholarship Lock (P0 fix)**: auto-audit now captures the pre-edit file content via a
  `tools/pre-execute` hook (confirmed harness signature `(exec, next) => PreToolDecision`) and
  passes it as `original`, so every paper write/edit is diffed against the previous version —
  Scholarship Lock is no longer manual-only. A persisted baseline cache (state file v2, capped at
  20 files / 512KB each / 4MB total) backs up host restarts and first-edit misses.
- **Epistemic Lock 🔴** (`original` 对比时启用):
  - `claim-drift` — Yila claim-strength ladder (consistent with/may suggest(0) < associated(1) <
    predicts(2) < contributes(3) < affects/leads to(4) < causes/demonstrates(5), adapted, see
    THIRD_PARTY.md). "was associated with" → "caused" is HIGH invariant even when no number
    changed; downward weakening is flagged too (polishing must not change science in either
    direction). Descriptor participles ("associated with reduced mortality") stay capped at the
    association level.
  - `negation-drift` — negation markers removed (no/not/did not/without…) = possible flipped
    negative finding (HIGH); negation added (MEDIUM); null-result phrasing removed (no significant
    difference / did not improve) is a data loss (HIGH, Evidence-Bound principle).
  - `scope-drift` — scope markers (in this study / under these conditions / 在本研究中…) vanishing
    from an aligned sentence → "verify the claim was not generalized" (MEDIUM, never auto-judged).
- **`findingKind` data model**: every hit carries a kind — `invariant` (science changed),
  `violation` (clear discipline breach), `candidate` (defensive wording that may carry a
  legitimate claim boundary — never auto-delete, human triage), `advisory` (pure style). Report and
  auto-inject show the kind tag; defensive rules got cue ≠ verdict notes.
- **`we-believe` suggestion fixed** (no longer pushes "the results show" blindly — that can silently
  upgrade author interpretation into an evidence claim); **`self-deprecation` suggestion fixed**
  (precise evidence-bounded description; negative/null/contradictory findings are data, never
  removed for narrative).
- **Revision Integrity report**: `formatReport` shows a Scholarship + Epistemic regression block
  (✓/✗ numeric, citations, claim strength, negation, scope) whenever `original` is provided —
  including the all-clear case.
- **Mutation benchmark tests**: dedicated v0.8 sections — ladder extraction units, association→
  causation, downward weakening, negation removal, null-result removal, scope removal (en+zh),
  descriptor TN, findingKind classification, integrity summary. 149 → 170 assertions.
- **`THIRD_PARTY.md`**: attribution for Yila-AI/sci-ssci-skills (Apache-2.0 ladder/invariant,
  required), Evidence-Bound (MIT), ko5.6sol (MIT); ARS / journal-adapt noted as references.

### Changed

- State file schema v2 (`baselines`); fingerprint version unchanged (fingerprint semantics intact).

## [0.7.0] - 2026-08-16

### Added — ko5.6sol-informed style rules (anti-mechanical-phrasing)

Borrowed from the community skill `handsomeZR-netizen/ko5.6sol` (anti-GPT-5.6-SOL mechanical
phrasing & defensive disclaimers), while keeping the plugin's density-gated, domain-safe design:

- **`cn-modifier-chain`** (rhetorical_pattern, medium): ≥3 consecutive "的"-joined modifier
  segments in a clause (「基于X的Y的Z的机制」). Two-layer chains (「该方法的预测结果」) are not flagged.
- **`avg-sentence-length`** (academic_style, low): full-document mean sentence length over the
  ko5.6sol targets — English >18 words, Chinese >25 chars — reported per language (≥3 sentences
  each). Complements `overlong-sentence-*` (single-sentence extremes vs overall mean).
- **`cn-self-defeating`** (claim_calibration, high): self-defeating disclaimers that destroy a
  paper's value (完全基于假数据 / 模型毫无意义 / 结果完全不可靠 / 不足为凭…). Honest limitations
  (样本量有限, 结果可能不完全可靠) and legitimate simulated-data statements are NOT flagged.
- **`llm-buzzword-en`** (llm_associated, low): density rule for common-but-AI-flavored adjectives
  (robust/crucial/substantially/exhibits/tailored/interplay/imperative, ≥5 & ≥1.0/1k words).
  Term usages (robust regression) are explicitly exempted.
- **`cn-buzzword-density`** (llm_associated, low): high-bar density rule for abstract nouns
  (机制/支撑/动态/稳健/范式/拓扑/耦合/协同/维度/全流程/精细化/解耦, ≥10 & ≥3.0/1k chars) so domain
  terminology (耦合机理 in geoscience manuscripts) is not false-positived.
- **Word-list merges** (density gates unchanged): EN transition list gains consequently/thus/hence/
  accordingly/thereby/to this end/notably/importantly/specifically/this matters/this motivates;
  CN connective list gains 进一步/由此可见/鉴于/毫无疑问/特别地/有鉴于此/也就是说.
- **`writing_rules` brief** gains a new section「局限性与学术自信」: self-defeating zero-tolerance,
  limitation rewrite formula (objective boundary + future direction), a claim-verb calibration
  table (modelled/simulated ≠ observed/measured; suggested/indicated < demonstrated/established),
  and the ESR discipline boundary (never delete real evidence gaps for "confidence").
- **`SKILL.md`** (repo root): standalone static skill export of the discipline guide for agents
  running outside DSH (Codex / Claude Code / Antigravity), mirroring the ko5.6sol distribution shape.

### Tests

- 136 → 149 assertions: TP/TN for the 的-chain, average sentence length (en/zh), self-defeating
  disclaimers, buzzword densities (en/zh, incl. domain-term TN), and merged word lists.

## [0.6.1] - 2026-08-16

### Fixed

- **Scholarship Lock duplicate-entity diff**: `diffScholarship` now uses multiset diff instead of `Set`-based diff, so changing one occurrence among repeated identical values (e.g. two `5 mm` → one `5 mm` + one `6 mm`) is correctly reported as `5 mm → 6 mm`, and removing one duplicate citation is reported as a removal.
- **Config robustness**: `projectResidueTerms: undefined` in plugin config no longer crashes `apply()`; it now falls back to the default project term list.
- **Docs/security metadata**: `SECURITY.md` now lists `0.6.x` as supported; publish workflow comment no longer claims the npm package name is still unclaimed.

### Tests

- 134 → 136 assertions: duplicate-number change and duplicate citation removal cases for Scholarship Lock.

## [0.6.0] - 2026-08-15

### Added — Academic-writing quality guard (position upgrade)

Position shift: from an "AI-style linter" to a guard that protects **research facts, author style,
and writing quality** while an agent edits a paper. All still local regex/statistics — zero network,
zero LLM.

- **Scholarship Lock 🔴**: `writing_audit` gains the `original` argument (text before polishing).
  Compares research entities between before/after — numbers with units, percentages, p-values,
  confidence intervals, `\cite`/`\ref` keys, Figure/Table numbers, DOI — and reports changes as
  HIGH ("language polishing must not change 87.3% → 89.1%"). Citation/ref removal is flagged too.
- **Defensive saturation (hedge density)**: `hedge-density-en` / `hedge-density-zh` — density rules
  with a new `sentence` unit (≥5 hedges and ≥300/1k sentences). Catches "a caveat on every
  conclusion" as a whole behavior instead of one keyword.
- **Hedge stacking**: `may potentially suggest` / `could possibly indicate` / Chinese 或许可能 —
  one claim wrapped in multiple layers of insurance. ("may well be" is NOT flagged.)
- **Overlong + clause-stacked sentences**: `overlong-sentence-en` (>35 words and ≥3 clause markers
  which/that/while/because…) and `overlong-sentence-zh` (>80 chars and ≥5 commas and ≥3 connectives) —
  implemented via rule `counter` + threshold, fully deterministic.
- **Restatement loops**: `restatement-loop` — same-paragraph sentence pairs with token-cosine ≥0.72
  whose later sentence adds no new evidence (number/citation/entity) → "possible restatement loop".
  Zero-LLM cosine via word tokens (EN) / character 2-grams (ZH).
- **Author Style Profile**: new `writing_style_profile` tool (learn from `filePath`/`learnDir` of the
  author's previous .md/.tex/.txt) producing a JSON profile (sentence-length median/std, paragraph
  median, em-dash/hedge/connective density); `writing_audit`'s `styleProfile` argument flags
  sentence-length drift from the author's historical distribution.
- **Strong claim without evidence anchor**: `claim-evidence-proximity` — prove/establish/confirm/
  guarantee with no number/statistic/table/figure citation within ±120 chars → "check for an anchor",
  not a verdict.
- **Consecutive sentence-initial connectives**: `connective-overuse` — ≥3 consecutive sentences
  starting with Moreover/Furthermore/Additionally/However… in one paragraph.
- **Unicode math symbols**: `format-unicode-math` — ₁₂₃ ²³ α β × − characters in prose (LaTeX
  workflow "tell"): suggest math mode; low severity with a note that α diversity etc. is fine.
- `rulesBrief` cheat sheet extended with a v0.6 section (Scholarship Lock, defensive saturation,
  sentence splitting, restatement, style profile, LaTeX format).

### Changed

- `splitSentences` sentence splitter (EN/ZH mixed; half-width period only splits before a capital
  or CJK char so "Fig. 3", "et al. (2020)", "e.g." survive).
- Density rules support `unit: 'sentence'` denominators.
- Fingerprint version bumped to 4 (new rule set); state baselines rebuilt once.
- Tool descriptions updated (`writing_audit` now documents `original` and `styleProfile`).

### Tests

- 105 → 134 assertions: Scholarship Lock TP/TN (changed percent / removed cite / pure-wording TN),
  hedge density & stacking, overlong EN/ZH, restatement loop, style-profile drift, Unicode symbols,
  claim-evidence anchor, connective overuse, sentence splitter, cosine, profile math.

## [0.5.2] - 2026-08-15

### Fixed

- **Incremental-lint fingerprint instability (P0)**: paragraph-level fingerprints previously used
  the ±60/80-char context snippet, so editing *other* words in the same paragraph turned an
  unfixed issue into a false "resolved+added" pair and re-injected it on every write. Fingerprints
  now use the matched text itself (`ruleId::matchText`) — stable under unrelated edits, and only
  disappear when the issue is actually fixed. State fingerprint version bumped to 3 (old baselines
  are rebuilt once).
- **`maxAutoInjectPerTurn` silently degraded to a per-agent lifetime cap (P0)**: `ToolExecution`
  has no `turn` field, so `exec.turn ?? -1` was always `-1` and the per-turn injection counter
  never reset — in long paper-writing sessions, new issues stopped being injected after the first
  two notifications. The counter is now reset at `agent/turn-stopping` (the real DSH turn boundary).
- **`isPaperFile` substring false positives**: paths like `newspaper-notes.md`, `synthesis-draft.md`,
  `coverage-report.md`, `paperwork.md` were treated as paper files and auto-audited. English hints
  now use character-boundary matching.
- **`detectDocumentProfile` inconsistency**: `revision_notes.md` / `Supplementary_revision_notes.md`
  fell to `unknown` (English `revision/revised` missing from the manuscript regex), `reviewer2_comments.md`
  and `reviewer 2 comments.md` fell to `unknown`, `my_notes.md` / `draft_notes.md` fell to `unknown`.
  All are now classified correctly; `revision_response.md` → `rebuttal`.
- **`we-have-changed` missed "we have now updated" / "we now have also corrected"** (the optional
  group matched only one adverb).
- **`rule-of-three` was case-sensitive**: "Clear, Concise, and Compelling" at sentence start was missed.
- **Incremental state write failures were silently swallowed** (`queueSave` `.catch(() => {})`);
  state loss then caused full re-injection on every write with no way to diagnose. Failures now
  surface through `ctx.logger.warn`.
- **Same-paragraph duplicate hits were under-reported**: a paragraph with 3 occurrences of a rule
  pattern produced only 1 hit; the scan loop now continues within the paragraph (still capped by
  `maxHits`), using a cloned `g`-flagged regex so the shared `rule.pattern.lastIndex` is never mutated.
- **References swallowed the Appendix**: everything after the References heading was classified as
  `reference`; an Appendix / Supplementary section (starting with a heading) after References is now
  scanned again.

### Changed

- `writing_audit` gains a `projectResidueTerms` parameter (temporary per-call project vocabulary),
  matching what the rule message already told users ("可通过 writing_audit 的 projectResidueTerms 维护").
- Section detection now derives the base heading level from the first section-named heading, so
  `# Title` + `## Introduction/## Methods/## Results` layouts (common Markdown structure) support
  cross-section detection correctly; sub-headings under a top-level section still don't split it.
- Plugin version is single-sourced in `src/rules.ts` (`PLUGIN_VERSION`) and reused by the state file,
  tool descriptions, and the rules cheat sheet instead of three hard-coded copies.
- Developer-process residue removed from code comments (the "GPT P0/P1" markers); technical notes kept.

### Tests

- 68 → 105 assertions: new coverage for `isPaperFile` word boundaries, profile detection edge cases
  (`reviewer2_comments` / `my_notes` / `revision_notes` / `revision_response`), fingerprint stability
  under same-paragraph edits (the P0 regression), multiple hits per paragraph, `# Title` + `## Sections`
  base-level detection, Appendix-after-References scanning, `we have now updated`, and capitalized
  rule-of-three.

### Infrastructure

- Added GitHub Actions CI (`.github/workflows/ci.yml`): build + full test suite on push / PR.
- Added npm publish workflow (`.github/workflows/publish.yml`), tag-triggered (`v*`), needs the
  `NPM_TOKEN` secret.
- Added `repository` / `homepage` / `bugs` / `packageManager` / `engines` metadata to `package.json`.
- Full English README (previously one-third of the Chinese version), real `writing_audit` output demo
  in both READMEs, CI badge; removed the author's machine-local install path from the README.
- Published to npm as `dsh-plugin-writing-guard@0.5.2`.

## [0.5.1] - 2026-08-15

### Fixed

- Single-line `$$...$$` math no longer swallows the following prose.
- Density-rule fingerprints are now stable across denominator changes (`aggregate::ruleId`);
  previously 4/3200 → 4/3300 was misread as resolved+added.
- LaTeX `\cite` / `\ref` / `\label` argument keys are dropped entirely (keys are not prose).
- Heading hierarchy: sub-headings under a top-level section are no longer counted as separate
  sections for the cross-section limitation rule.
- `stateFile` empty string now falls back to the default path instead of silently disabling persistence.
- Auto-audit cap only limits notifications, never tracking; resolved-only changes stay quiet until
  the next "added" summary (single confirmation only when everything is cleared).

## [0.5.0] - 2026-08-15

### Added

- Incremental lint: fingerprint diff with persisted per-file state
  (`~/.dsh/plugins/dsh-plugin-writing-guard/state.json`); only new/resolved issues are injected.
- Mode presets (`conservative` / `balanced` / `strict`) overriding the auto-audit minimum severity.

## [0.4.0] - 2026-08-15

### Added

- Segment pipeline preprocessing: typed segments (prose/heading/reference/code/math/table); rules
  declare which kinds they scan; references/code/math/URLs no longer pollute prose stats or density.
- Section detection (Introduction/Methods/Results/…) and the cross-section
  `limitations-across-sections` rule (flagged only across ≥3 top-level sections).

## [0.3.0] - 2026-08-15

### Added

- Document profiles (`manuscript` / `rebuttal` / `cover_letter` / `review` / `notes` / `unknown`)
  with profile-scoped rules ("as requested" is normal in a rebuttal, residue in a manuscript).
- Confidence + evidence on every rule; report shows severity and confidence.
- Chinese density rules (per-CJK-char) with the double gate (minCount + perK).

### Fixed

- Exporting `Config` crashed cordis schema validation (`~standard`); config is now an internal
  constant merged with defaults.

## [0.2.0] - 2026-08-15

### Added

- Initial release: AI writing-tell linter for DSH (`writing_audit` / `writing_rules`), auto-audit
  on paper-file writes, local regex rules (revision residue, defensive writing, rhetorical
  patterns, LLM-associated vocabulary, style and formatting).
