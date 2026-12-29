# 本机记录、计数口径与补充导入

默认只探测下列约定路径，不搜索任意磁盘、不访问账号、云端与凭据。探测到目录不代表本年度有对话；不同版本、清理历史、加密或其他设备都可能造成缺口。支持的是**记录格式**，不是对某产品全部版本的保证。`--home` 可以把扫描根指向用户指定的备份目录，此时不采用环境变量。压缩的 DeepSeek Harness 记录需要 Python 3.14 的 `compression.zstd` 或 PATH 中的 `zstd`；均不可用时其他工具仍会统计。

| 来源 | 相对主目录的约定路径和处理 |
| --- | --- |
| Codex | `~/.codex` 或 `CODEX_HOME`。优先 `state_*.sqlite` 的同年用量和 `thread_history_*.sqlite` 的用户项。用 `sessions`、`archived_sessions` 下 JSONL 补缺；最后尝试 `history.jsonl`、线程首条记录。不会将快照再加在逐次用量上。状态表能识别有效线程时，只从历史库读取这些线程。排除可辨认的子代理和系统消息。若 `thread_turns` 有有序的轮次状态，还会提取下文的插曲。 |
| Claude Code | `~/.claude` 或 `CLAUDE_CONFIG_DIR`。按会话优先 `history.jsonl`；`projects/*/*.jsonl` 补用户消息、按回复标识去重用量，跳过可识别的工具结果和旁支。 |
| DeepSeek Harness | `.dsh/sessions/**/session*.jsonl[.zstd 或 .zst]`。同会话优先 v4，读用户来源与助手用量。 |
| WorkBuddy / CodeBuddy | `.workbuddy-ai/projects/*/*.jsonl`、`.codebuddy/projects/*/*.jsonl`。提取 `user_query`，排除标为非新请求的包装消息。 |
| Hermes / OpenCode | `.hermes/state.db`、`.local/share/opencode/opencode.db`。只读 SQLite，排除能识别的子任务。 |
| Pi / OpenClaw | `.pi/agent/sessions/**/*.jsonl`、`.openclaw/agents/*/sessions/*.jsonl`。按用户角色和用量字段读取。 |
| Antigravity | `.gemini/antigravity/brain/*/.system_generated/logs/transcript*.jsonl`，优先完整记录。 |
| Gemini CLI / Qwen Code | `.gemini/tmp/*/chats/session-*.json`、`.qwen/tmp/*/chats/session-*.json`。 |
| Copilot CLI / Cursor | `.copilot/session-state/*/events.jsonl`、`.cursor/projects/*/agent-transcripts/**/*.jsonl`。仅消息，缺时间戳不按文件修改日补猜。 |

## 从摘要到年报

默认运行 `plan` 选材，模型仅在需要改稿时读取 `notes.json` 与 `edit.json`。事实表含范围、可供选择的细节、统计口径与允许加引号的词，仍可能识别个人。希望数据全程留在本地时直接用 `publish` 自动出稿，勿把事实表读入外部模型。

`publish` 只装入阅读所需的统计、文案、所选页的互动数据和内置诗目。未知工具用「工具 1」等序号显示。工具超过 32 款时，保留前 31 款，将其余汇总，消息合计不变。侧写和短笺属于编辑感想。它们只在 HTML 内出现，分享海报保留年度字和两行落款。仍需检查敏感内容。自由创作和兼容模式装入的统计较多，须另行核对。

## 口径

- `prompts`：有时间的用户消息，包含简短答复，不等于问号数。`sessions` 按工具与会话 ID 组合计，至少有一条合格消息。`followups` 是有至少两条人类消息的会话数，并不能证明每次都在修正 AI。尽力排除系统通知、自动化及重复镜像，不能识别所有后台注入。首末日和第二句仅指选定年份内可见记录。
- `daily`、`hours`：按所选时区汇总；`days` 为有用户消息的不同日期数。`streak` 是最长连续活跃天数。不以首末消息时差推算工时。`projects` 按工作目录末级名合并，排除部分常见非项目目录，只列消息数前六。使用 `--labels` 后仍会隐去部分敏感模式，不能代替人工检查。
- `tokens`：只累加与当年用户会话关联、可归属该年的正数记录；优先工具报告合计，无合计时尽量相加可见的输入、输出和缓存等，口径因工具而异。`measured` 是有正数用量的会话数，不保证覆盖该会话每次请求。未知不估算，不等于计费、花费或用户亲手写的字数。跨年会话只使用可按时间分开的记录。
- `topics`、`replies` 是本地关键词启发式命中，允许重叠。`markers` 只含日期、工具、同条命中的其他主题，是选材线索而非逐字引语。`short_words` 仅统计非首条消息里单独出现的白名单短答，`seconds` 仅限第二条；忽略英文大小写和首尾常见标点。`commands` 是类似命令的输入数，不等于任务完成数。
- `not_last` 为各独立短答后，在同一工具、同一会话和所选年份内还有至少一条用户消息的次数。不要求下一句也是这个词。`work` 使用固定通用词表，剔除围栏代码、部分路径和网址，取消息前 800 个字符，统计至少出现两次的同条共现。只存受控词对、消息数、不同日期数、不同对话数和首末日期，不保存文件名、对话 ID 或原文。文本可能包含粘贴的材料，因此只作为选题线索。默认仅排入选中的词对。
- `episodes` 只从有明确状态的 Codex 历史表或带 `status` 的导入文件中取样；不代表其他工具没有中断。按同一工具同一会话内的轮次顺序，取连续出现的 `interrupted` 或 `failed`，要求紧接着有 `completed`。`count` 是这次连续异常的长度，`completed` 是随后连续完成的轮数，遇到自动任务与人工轮次切换即截止。`start`、`last`、`resume` 为第一和最后一轮异常、第一轮恢复的开始时间（显示到分钟）。不同状态、无效或跨年时间、尚未结束的轮次阻断统计。单轮异常仅在前后独立短答相同且在白名单内时入选。`echo` 是最后一轮异常和恢复首轮的相同短答，忽略常用标点及大小写。异常各轮及恢复首轮都带心跳标记才设 `automated`；这些标记不计作用户消息。每种状态最多取一个主片段，非全量排名。若另有两轮以上连续中断，且中断首轮和重新完成的首轮都出现词表中的同一主题，可额外收录一段 `episodes.encore` 作为可点开的第二段插曲。不可根据完成状态宣称用户任务成功。自动任务可在最后一个用户消息日之后出现，日期必须在所选年份内。
- 没有工作素材、没有可靠插曲、没有可计用量、短回复最高频次不足两次时分别省略对应场景。`missing` 只说明已探测到但读不到有效记录的来源。`errors` 表示无法读取、无效或跳过的情况，交付时说明影响。不把未识别的工具说成“没用过”。

## 细节提要 `moments`

以同一批本地用户消息为准。只在本机按固定词表提取线索，不再读取助手回答。`subjects` 使用去围栏代码、网址和部分路径后的前 800 字；较长词已命中时略去其内部短词。命中不等于完成某项工作。`starts` 对独立短答之外的消息按最长前缀匹配，取其中后续用户消息最多的一次。`sample.at` 精确到分钟，`later` 和 `end` 属于该次所在的会话。数字不代表请求的因果关系。

- `sequences` 只统计同一工具和会话内、首条之后的独立短答。按时间排序，同时间保留来源顺序。`nextWord` 和 `nextLead` 只看紧接的一条有效用户消息，未命中词表的消息也会切断连续段。`run` 至少两次，显示首尾时刻、条数、出现过的不同分钟数和相邻消息的线索。`sameChatAs` 只比较所选最长段。`returns` 最多保留十对有线索的跨日相邻消息。没有可见用户消息的间隔不能推断是否工作、休息或中断。
- `days`、`hours` 分别存会话数、工具数、短答分布和一条受控样本，优先同一条中的具体搭配。默认年报不装入完整的逐日样本、逐时样本、对话标识或原始记录。兼容的 `render` 会用 `details` 显示少量线索。
- `voices` 对照两种都反复出现过的消息开头。它们互相独立。只有 `nextLead` 或 `nextWord` 能说明同一会话内紧邻的下一条人类消息。即使相邻，也可能在谈不同话题。短词按规则匹配，别把词当成动机、人格或工作成果。

## 补充其他工具

只导入用户指定、来源可靠且与已有记录不重叠的 UTF-8 JSONL。每行是一个事件：

```jsonl
{"agent":"Example","session":"a1","timestamp":"2025-06-10T12:30:00+08:00","role":"user","text":"这张图怎么更好懂？","project":"example"}
{"agent":"Example","session":"a1","timestamp":"2025-06-10T12:30:10+08:00","role":"assistant","tokens":420}
```

`agent` 用工具名，不用账户名；`session` 用稳定的本地标识；`timestamp` 用含时区的 ISO 8601、Unix 秒或毫秒；`project` 可选。`tokens` 是该事件新增的整数用量，**不要传累积快照或同时导入两份镜像**。不需要助手回答正文。用 `collect --only-extra --extra /path/to/export.jsonl --year 2025 --out /private/brief.json` 隔离导入；删除 `--only-extra` 才与本机数据合并。可多次传 `--extra`。


可选：为用户行添加 `"status":"interrupted"`、`"status":"failed"` 或 `"status":"completed"` 来导入轮次结果。此时一条用户行对应一轮，`timestamp` 是该轮开始，文件按轮次顺序排列；未提供状态的用户行会阻断连续片段。助手用量行不算新的轮次。不要在多个文件中重复使用同一会话标识，除非确实为同一会话的有序分卷。
