# vibecoding-year-report

**年度回声 · 瞬息版**　把你和 AI 搭档的一年，做成一本能翻、能玩、能离线收藏的中文年报。可以在 Claude Code、Codex 里使用，也可以只用 Python 生成。

这是从 v6.0.0 分出的创意分支 `multiverse-voyage`，版本为 `6.1.0-voyage.1`。保留了原来的留白、阅读顺序和数据交互。每页只用一种画法，换页时整幅画一起换。

[试读样例](#试读样例) · [安装技能](#安装技能) · [用自己的记录](#用自己的记录) · [换诗和改稿](#换诗和改稿) · [导出海报](#导出海报) · [版本记录](CHANGELOG.md)

![《顺便一提》九幕试读。同一叶红帆走过剪纸、几何、字符画、油画、漫画、水彩与月下水墨，回到江上](docs/images/voyage.webp)

**轻舟已过万重山。** 翻到第四幕，小舟的帆由几行字符撑起，连数字也成了方格。再翻一页，船已在暖色的山脊上，时间像用笔写在画布上。等月亮升起，「顺便」两个字也换成了行草。

一首诗陪你读到最后。把下面命令里的 `--poem 早发白帝城` 换成 `--poem 相思`，再翻一次，看看那颗红豆去了哪儿。

一次聊天里，有人用「顺便」起了个头。往下数，同一段对话里又来了六条消息。

> 你挺会给小事留地方。跟你搭档的人听见「顺便」，大概得先把椅子拉回来。

年报会找这样的细节。你说完「好」，下一句通常是什么？一件事隔了几天又被提起？有些习惯适合拿来开个玩笑，有些适合写进最后那封信。记录太少时，故事会短一点，只有一条消息时不作性格判断。

## 试读样例

上面的图出自仓库自带的虚构样例。用 **Python 3.9+** 和系统时区数据即可生成。演示只读取刚生成的测试文件，无需模型、API Key 或本机聊天记录。

在 macOS 或 Linux 终端中下载瞬息版。已有这个分支的读者直接进入仓库根目录。

```sh
git clone --branch multiverse-voyage https://github.com/Diomchen/vibecoding-year-report.git
cd vibecoding-year-report
```

```sh
umask 077
mkdir -p output
DEMO="$(mktemp -d "$PWD/output/demo.XXXXXXXX")"
Y=agent-yearbook/scripts/yearbook.py
python3 tests/folio_fixtures.py editor "$DEMO/messages.jsonl"
python3 "$Y" collect --only-extra --extra "$DEMO/messages.jsonl" \
  --year 2024 --tz Asia/Shanghai --out "$DEMO/brief.json"
python3 "$Y" plan --brief "$DEMO/brief.json" --poem 早发白帝城 \
  --out "$DEMO/edit.json" --notes "$DEMO/notes.json"
python3 "$Y" publish --brief "$DEMO/brief.json" --edit "$DEMO/edit.json" \
  --out "$DEMO/yearbook.html"
```

用浏览器打开最后打印的 `yearbook.html` 路径。样例覆盖 17 天、60 条用户消息和 2 个工具，能翻到 9 幕。换个口味，可以把 `editor` 改为 `curious`、`director`、`nocturne`、`automation` 或 `tiny`，重新运行整段。样例年份固定为 2024。

**在《顺便一提》的第五幕，试着把鼠标沿山脊挪一挪。** 小舟会跟着光点走，时段和消息数一起变。移开就回到原来的读数，点一下可以选定。第八幕点「后面还有多少句」，就能知道那句「顺便」到底有多长。

**想对照 v6.0.0 的排版**，在同一个终端中用原稿再印一份。这个分支的 `publish` 默认使用 `--edition multiverse`，两版共用一份摘要和短稿。

```sh
python3 "$Y" publish --brief "$DEMO/brief.json" --edit "$DEMO/edit.json" \
  --edition classic --out "$DEMO/classic.html"
```

| 想做的事 | 怎么操作 |
| --- | --- |
| 翻到下一幕或回到上一幕 | 滚轮、上下方向键，手机上下滑动 |
| 看这一页的另一面 | 点页面里的文字按钮，或用左右方向键翻面、切换读数 |
| 换一首诗 | 封面点「换首诗」，点旁边的左箭头可撤销。题签、主角、画面和海报一起换 |
| 读信 | 材料足够时，终章有「给你的信」。按 Esc 返回 |
| 减少动画 | 在系统里开启「减少动态效果」，仍可翻页、切换读数和保存海报 |

## 安装技能

技能入口是 [agent-yearbook/SKILL.md](agent-yearbook/SKILL.md)。保留整个 `agent-yearbook` 目录，脚本、字体和离线素材都在里面。

| 使用环境 | 安装后应能找到 | 新会话中的入口 |
| --- | --- | --- |
| Claude Code，含已接入 DeepSeek 的环境 | `~/.claude/skills/agent-yearbook/SKILL.md` | `/agent-yearbook` |
| Codex | `~/.codex/skills/agent-yearbook/SKILL.md` | `$agent-yearbook` |
| 只用命令行 | 仓库中的 `agent-yearbook/scripts/yearbook.py` | 无需安装技能 |

**从源码使用**　下面以 Claude Code 为例。从仓库根目录运行，在 Codex 中使用时把第一行改为 `SKILLS="$HOME/.codex/skills"`。两端都用就分别执行一次。

```sh
SKILLS="$HOME/.claude/skills"
mkdir -p "$SKILLS"
if [ -e "$SKILLS/agent-yearbook" ] || [ -L "$SKILLS/agent-yearbook" ]; then
  ls -ld "$SKILLS/agent-yearbook"
else
  ln -s "$PWD/agent-yearbook" "$SKILLS/agent-yearbook"
fi
```

已有同名目录时，命令只显示位置。软链接会跟随本地仓库更新，移动仓库后需要重新指向新位置。

**打包带走**　运行 `python3 tools/package.py` 会在 `output/` 下生成 `agent-yearbook.zip` 和内容相同的 `.skill` 文件。把 ZIP 里的 `agent-yearbook` 目录放入对应的 `skills/`。已有旧版时先另存，再检查目录有没有嵌套两层。安装包不含个人年报。

## 用自己的记录

先决定让哪些材料进入模型。**可以完全在本机生成**，也可以让当前模型参与选材和写作。无论哪条路径，阅读成品只需能运行 JavaScript 的浏览器。

| 文件 | 里面有什么 | 如何保管 |
| --- | --- | --- |
| 原始记录、`messages.jsonl` | 消息正文、时间和会话信息 | 留在本机 |
| `brief.json` | 按年份汇总的统计、主题、日期和行为线索 | 留在本机，可反复用来改稿 |
| `notes.json`、`edit.json` | 精简事实、可引用的词、选页和短稿 | 远程模型参与改稿时会看到这些内容，仍可能识别个人 |
| HTML、校样、海报 | 读者实际看到的文字、画面和数字 | HTML 含私人细节。分享前检查年度字、落款和统计 |

### 在 Claude Code 或 Codex 中说一句

把下面的路径换成你的文件。第一条只使用指定导出，第二条复用已有摘要，第三条才读取本机默认目录。

```text
/agent-yearbook 只分析 ./messages.jsonl 中 2026 年的记录，按上海时区统计。全程在本机自动出版，不把统计、短稿和截图交给模型。
```

```text
/agent-yearbook 用 ./brief.json 做一份中文交互年报，不重新采集。挑一件跟我搭档才会懂的趣事，写写我做事的脾气。结尾留一句看得懂、值得回味的话。给我 HTML 和隐藏数字的海报。
```

```text
$agent-yearbook 读取我今年的本机 AI 协作记录，用《春江花月夜》做一本年报。看看我说完「好」以后发生了什么。没有证据就换个故事。
```

**Claude Code + DeepSeek**　沿用 Claude Code 当前配置。已经接入 DeepSeek 时使用同一个 `/agent-yearbook` 命令，无需在技能里写密钥或切换供应商。`plan` 整理可写的事实，模型编辑短稿，`publish` 从原摘要取数、检查引语和日期、绘图排版。只支持文本的模型也可以接收两份小文件，返回完整短稿后在本机出版。这里复用的是写作方法和校验规则，不涉及模型权重训练。若客户端只显示模型别名，不能据此确认底层模型。

### 在终端里全程本地生成

在仓库根目录准备一个新目录。以下命令以 2026 年、上海时区为例，按自己的记录修改。

```sh
umask 077
mkdir -p output
OUT="$(mktemp -d "$PWD/output/yearbook.XXXXXXXX")"
Y=agent-yearbook/scripts/yearbook.py
B="$OUT/brief.json"
```

下面三种来源**选一种**，在同一个终端里继续。

**已有摘要**，直接指向它。

```sh
B="$PWD/brief.json"
```

**已有导出**，只读你指定的文件。`--only-extra` 会关闭本机历史目录扫描。

```sh
python3 "$Y" collect --only-extra --extra "$PWD/messages.jsonl" \
  --year 2026 --tz Asia/Shanghai --out "$B"
```

**希望采集本机记录**，再运行这一条。工具会查看约定目录中的 Codex、Claude Code、DeepSeek Harness、Cursor 等来源。不同工具能提供的时间和用量各不相同，详见[来源、JSONL 格式与统计口径](agent-yearbook/references/sources.md)。

```sh
python3 "$Y" collect --year 2026 --tz Asia/Shanghai --out "$B"
```

选好来源后，一条命令出成品。省略 `--edit` 时，程序自动选材、写稿和排版。

```sh
python3 "$Y" publish --brief "$B" --out "$OUT/自动版.html"
```

## 换诗和改稿

想自己挑故事或让模型润色，可以沿用上面的 `Y`、`B` 和 `OUT`。`plan` 会写入指定文件，已有满意的短稿时直接跳到 `publish`。

```sh
python3 "$Y" plan --brief "$B" --world any \
  --notes "$OUT/notes.json" --out "$OUT/edit.json"
```

- **选诗组**　江潮 `tide`、山岚 `ridge`、花雨 `bloom`，每组 50 首。默认按选材匹配诗组，再从中抽诗。`--world any` 从全部 150 首里抽。封面和终章沿用这一组的基调，内页依据所选故事安排画法。
- **跟着诗读**　诗库配有 22 类意象。《早发白帝城》带来一叶小舟，《问刘十九》带来一只杯盏。短稿只需写人和事，出版时程序会为标题、数字、正文、纸色、插画和图表配好每一页的样式。
- **指定或排除**　把 `--world any` 换成 `--poem 春江花月夜` 可固定题签。`--exclude 小池` 可重复传入。用 `python3 "$Y" inspire --count all --json` 查看诗库。阅读时临时换诗，重开 HTML 会恢复出版时的选择。
- **写出这个人**　对照 `notes.json`，只改 `edit.json`。保留所选页的证据 `id`，数字交给程序。`portrait` 写一笔性格，`letter` 把两三件小事串起来。动机和因果留给自己复读。[看短稿示例](agent-yearbook/references/editing.md)。
- **重新出版**　同一份摘要可以印出多版，给不同版本换个文件名。已有整套自绘场景时，参见[自由创作与旧稿兼容](agent-yearbook/references/custom.md)。

```sh
python3 "$Y" publish --brief "$B" --edit "$OUT/edit.json" --out "$OUT/年报.html"
```

## 导出海报

在封面或终章点右上角的「年度字」。在预览图上划一笔，或点「清除光迹」恢复原图。取消勾选「在海报上显示年度数字」后保存，即可得到一张 **1080 × 1620** 的 PNG。性格侧写和给你的信留在 HTML 里。

要自动检查桌面与手机排版，同时导出两个版本的 PNG，可在安装了 Playwright 和 Chromium、Chrome 或 Edge 的 Python 环境中运行。下面使用刚才改稿后的文件，自动版请换成对应的 HTML 文件名。

```sh
python3 agent-yearbook/scripts/proof.py "$OUT/年报.html" \
  --screens "$OUT/校样" --png "$OUT/年度关键字.png" \
  --share-png "$OUT/年度关键字-不含统计.png"
```

## 常见问题

**没有读到记录怎么办？** 先核对年份和时区。导出文件用 UTF-8 JSONL，每行一个事件，含 `agent`、`session`、`timestamp`、`role`，用户行再加 `text`。没有时间戳的消息不会用文件修改时间补算。若系统缺少时区数据，可在当前 Python 环境安装 `tzdata`。

**为什么没有某一页或那封信？** 页面随材料变化。只有少量记录、缺少下一句或缺少轮次状态时，部分故事会省去。统计中没有可见用量，也不能据此推断用量为零。

**怎么检查自己没有误传？** 把记录、摘要、短稿和成品放在 `output/`。仓库默认忽略这个目录。对外分享优先使用复核过的海报，分发技能用 `tools/package.py` 生成的 ZIP。

## 开发与验证

单元测试和场景组合测试使用虚构数据，在仓库根目录运行。

```sh
python3 -m unittest discover -s tests -q
python3 tests/folio_variants.py
python3 tools/package.py
```

<details>
<summary>检查全部诗目、鼠标跟随、移动端布局与安装包</summary>

在独立环境中安装浏览器测试依赖。已有可用环境时可以跳过前四行。`check_claude.py` 要求输出目录尚未创建，重复执行时换一个目录名。

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tests/folio_smoke.py --all-poems
python3 tests/folio_pointer.py
python3 tests/folio_voyage.py
python3 tools/check_claude.py editor --out output/test-local --proof
```

</details>

<details>
<summary>用虚构样例重录 README 动图和无声短片</summary>

沿用上面的浏览器测试环境，另装两项录制依赖。录制只截取离线样书，结果在 `output/preview/`。只要动图可在最后一行加 `--webp-only`。

```sh
python3 -m pip install pillow imageio-ffmpeg
python3 tools/preview_voyage.py --width 1600
```

</details>

<details>
<summary>可选的 Claude Code 实测与本地回放，实测可能计费</summary>

先运行 `python3 tools/package.py`。第一条命令使用 Claude Code 已配置的模型处理虚构数据，在临时目录加载技能并禁用文件和命令工具。`run.json` 记录模型别名和技能加载检查结果。第二条命令复用同一组虚构数据的改稿，无需再调用模型。请勿将真实记录换进测试提示。

```sh
python3 tools/check_claude.py editor --out output/test-live --live --mode slash --proof
python3 tools/check_claude.py editor --out output/test-replay \
  --replay output/test-live/revised.json --proof
```

</details>

[技能说明](agent-yearbook/SKILL.md) · [数据来源](agent-yearbook/references/sources.md) · [写作示例](agent-yearbook/references/editing.md) · [字体和素材署名](agent-yearbook/assets/credits.txt) · [更新日志](CHANGELOG.md)
