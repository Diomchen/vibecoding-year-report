---
name: agent-yearbook
metadata:
  version: "6.0.0"
description: 用本机 AI 协作记录、指定导出文件或已有摘要，制作中文交互年报、AI Wrapped 和年度关键字海报。适用于个人 AI 使用回顾，不用于普通工作总结、代码评审或费用结算。
---

# 年度回声

给读者一份能认出自己的离线年报。找出一句只有这份记录才接得上的开场，最后再回应它。用中文写。

## 取材

用本技能目录下的 `scripts/yearbook.py`，Python 3.9+。Claude Code 的技能目录是 `${CLAUDE_SKILL_DIR}`，其他环境从当前 SKILL.md 定位。下面用 `Y` 代表脚本绝对路径，`OUT` 代表新建的私有工作目录，`B` 代表摘要路径。命令跨终端时复用实际路径。

- 用户已提供 `brief.json`，直接用它。仅改稿、改画面或测试时不扫描本机。
- 用户只给了 JSONL，用 `collect --only-extra --extra "指定文件"`。仅在用户希望分析本机记录时运行本地采集。默认当前年和本机时区，按用户要求加 `--year` 或 `--tz`。来源、导入、口径和缺失数据见 [sources.md](references/sources.md)。
- 原文、完整摘要、路径和账号留在本地。创建目录前执行 `umask 077`。事实表仍有个人统计和小事，模型编辑会让当前模型看到它们。若用户要求数据全程留在本机，直接运行 `python3 "$Y" publish --brief "$B" --out "$OUT/年报.html"`，模型不读取统计、短稿、成品或截图。无可核验记录就说明缺口。

```sh
# 仅在需要采集时执行，并按上文限定来源
python3 "$Y" collect --out "$OUT/brief.json"
```

## 选材、改稿、出版

默认走同一条流程，Claude Code + DeepSeek 也只需编辑一个小 JSON。工具负责数字、单位、插图、转场、移动排版与海报。

```sh
python3 "$Y" plan --brief "$B" --out "$OUT/edit.json" --notes "$OUT/notes.json"
```

只读 `notes.json` 和 `edit.json`。已有短稿就直接续改，避免重新运行 plan 覆盖。把改好的内容写回 `edit.json`。

1. **写人。** 选一个能认出这位读者的小矛盾。找两件事支撑它，例如说话时惜字，追起细节来又很有耐心。开场出一道小谜题，终章用自己的话回答。正常选 5–7 个内页，材料少就用短版。
2. **给故事留一点笑声。** 用一句话写出和这个人搭档的现场感。拿具体的用词或时机开个善意的玩笑。给反面留个意外。找一个动作，顺着它想深一层，用日常话说出来就收住。看 [短稿示例](references/editing.md)。
3. 保留稿中已有的 `poem` 与 `world`，除非用户要换。画风可选 `tide` 江潮、`ridge` 山岚、`bloom` 花雨。`title` 3–6 字，`opening` 4–36 字，`keyword` 1–2 个汉字，`ending` 是两句话的数组，每句 2–14 字，会印在分享图上。
4. `pages` 里每项保留已有证据 `id`。`title` 2–12 字。可加正面补句 `line`，可在 `afterAllowed` 里的页加翻面补句 `after`，各 2–23 字。正文和互动由程序排。数字交给程序，引号只用所选片段中出现且属于 `quoteWords` 的原词。删掉某页时一并复核引用。日期只写有记录的月日。
5. 证据足够时写 `portrait`，用 8–48 字描一笔读者的性格，既写本事，也写跟他搭档得留心什么。可附 `letter`，用两三段文字把不同幕里的小事串起来，每段 8–64 字，总共不超过 156 字。两者仅在年报中展示。孤立的一条记录不足以判断性格。
6. 复读首尾与每页两面。两个词独立出现不能写成先后，提到的事未必做完。自动任务标主体，不从记录空白猜睡眠、工时或心情。删掉人格测评、通用夸奖和没有根据的对白。不要新增 `body` 等字段。校验报错时修短稿，不改摘要或渲染器。

```sh
python3 "$Y" publish --brief "$B" --edit "$OUT/edit.json" --out "$OUT/年报.html"
```

## 换诗和重印

- 诗库有 150 首。每次 plan 都会从匹配的画风中抽一首写进短稿。加 `--world any` 从全部 150 首随机选，再由诗确定画风。也可用 `--poem "春江花月夜"` 或重复加 `--exclude "上次的题名"`。从库里指定一首可直接走默认流程。查看备选用 `python3 "$Y" inspire --count 5 --json`，可加 `--world ridge` 或改为 `--count all`。
- 封面「换首诗」在本地轮换诗与画，左箭头返回，分享海报跟随当前选择。重开恢复短稿。要固定新选择就修改短稿里的 `poem` 和 `world` 再出版。现有统计不会因换诗改变。

## 检查和交付

用带 Playwright 的 Python 运行同目录的 `proof.py`。它在离线浏览器检查各幕、交互、减少动态效果、海报和导出。截图只留本地。视觉可用时复看首尾、转场和密集页。文本模型只按检测结果报告，不能声称看过图片。

```sh
python3 "$(dirname "$Y")/proof.py" "$OUT/年报.html" --screens "$OUT/校样" --png "$OUT/年度关键字.png" \
  --share-png "$OUT/年度关键字-不含统计.png"
```

找不到 Playwright 时优先用已有的虚拟环境。如需另配，在单独虚拟环境运行 `python -m pip install playwright`，没有本机 Chrome 或 Edge 再运行 `python -m playwright install chromium`。也可手动用现有浏览器复核并说明未验证项。交付可打开的 HTML 和用户需要的 PNG，简述记录范围和已知缺口。HTML 含个人统计、侧写和可能的短笺。外分享先看隐藏统计的海报。保留工作文件供重编。

仅当用户指定库外诗作或要求完全自绘的分镜时，按 [自由创作模式](references/custom.md) 走原有 `assemble` 接口。
