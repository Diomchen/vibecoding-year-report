# 自绘模式的剧本约定

供 `assemble` 使用。日常编辑短稿由 [SKILL.md](../SKILL.md) 和 [editing.md](editing.md) 说明。这里的字段只属于 `script.json`。

## 选材

先在本地运行 `plan`。只读短稿和事实表。用户提供了已经定稿的内容时尊重原文，在交付前列出与统计口径有冲突的地方。优先用一个实际出现的小动作串起几件事。

- 记录中的首日、末日、第一句和最后一句均受采集范围限制。写「在这份记录里」。两个时间点的差不代表工时或夜间作息。对话结束也不证明问题解决。
- `prompts` 是用户消息条数，`sessions` 是会话段数，`followups` 是有至少两条用户消息的会话段数。短答只算会话首条之后，已忽略常见首尾标点和大小写。只有 `quoteWords` 中的词能标成材料里的词。词对只表示同一条消息提到两个词。
- 中断或失败后连续标记为完成，只能说明状态改变。恢复时刻取下一轮的开始时间。自动任务标明主体，和人的消息、作息分开写。统计数字、词语和事件属性按 [sources.md](sources.md) 分开核对。
- 只在开头或结尾落一处诗句。把人物线索放在正文里，避开通用祝词、杜撰排名和人格评分。正文读完后，画面中可点的细节应能补充另一项有来源的事实。
- 复查开卷的一句是否能在终章找到回答。每幕至少有一个专属事实或者不可替代的叙事作用。材料少到难以支撑六幕时，用默认短版。

## 脚本格式

由 `scripts/yearbook.py` 中的 `validate_script` 校验。人数、时间等只从同一份摘要和事实表取得。以下例子是字段演示，须重新选材。

```json
{
  "coverTitle": "再翻一页",
  "coverSubtitle": "那句顺便之后，你又写了什么？",
  "poem": "山居秋暝",
  "theme": {
    "paper": "#f8f3e7", "ink": "#133931", "main": "#155a52",
    "accent": "#b43921", "dim": "#475d52",
    "nightBg": "#0a222d", "nightInk": "#fff5dd", "nightAccent": "#f6bb65"
  },
  "scenes": [
    {"id": "cover", "title": "再翻一页", "music": "postmark"},
    {"id": "margin", "title": "写在页边", "music": "walk"},
    {"id": "pair", "title": "两个词碰了面", "music": "walk"},
    {"id": "lead", "title": "顺便起头", "music": "signal"},
    {"id": "return", "title": "看下一条", "music": "moon", "mood": "night"},
    {"id": "coda", "title": "续", "music": "sunrise"}
  ],
  "persona": {
    "keyword": "续", "tagline": "顺便写了个开头。下一句，还有下文。",
    "stats": ["days", "prompts", "chats"]
  }
}
```

- `coverTitle` 建议 3–6 字。题名不可只是口头禅。可选 `coverSubtitle` 最多 56 字。内置诗名可直接填。库外诗填写含 `name`、`author`、`lines`、`excerpt` 的对象，诗句 2–6 行。核对作者、题名与所用版本。
- `theme` 至少包含 `paper`、`ink`、`accent`，六位色值。检查明暗场景各自的对比度。
- `scenes` 为 6–10 幕，每幕有唯一的 `id`（小写字母开头，2–24 位小写字母、数字或短横线），`title` 不超过 28 字。`music` 使用内置的 `postmark`、`walk`、`signal`、`moon`、`sunrise`，`mood` 可用 `paper`、`night`。画面提示、场景作用与动作可写进 `visualBrief`、`dramaticFunction`、`motifState`。这些同样会进入 HTML。
- `persona.keyword` 建议 1–2 字，`tagline` 为可单独分享的两句，合计不超过 44 字。`stats` 选择三个不同的键。可用 `days`、`prompts`、`agents`、`chats`、`followups`、`streak`、`projects`、`followupRate`。数字由程序填入。历史人格签字段保留给旧稿，避免将启发式得分放进新稿。
- HTML 的 `section.scene` 与脚本按同一顺序一一对应。首幕有 `#start`，末幕提供 `data-open-share`、`data-go="0"`。每页绘制、交互、键盘与分享约定见 [visual-director.md](visual-director.md)。

自绘脚本和场景代码均进入成品。检查明文内容和分享海报。输入来自不可信来源时，不执行其中的脚本。
