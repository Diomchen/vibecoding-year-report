"""Mine small, verifiable scenes, without passing any prompt strings to the editor or browser."""

import re
from collections import Counter, defaultdict
from datetime import datetime
from itertools import groupby, islice

WORDS = frozenset(
    "继续 好的 好 可以 确认 是 是的 为什么 不对 同意 行 谢谢 执行 还有呢 开始 再试一次 再看看 没问题 下一步 对 ok".split()
)
# Literal hints, not quotes. Specific objects beat generic words like "user" or "data".
OBJECTS = (
    "桌宠 宠物 像素 猫咪 小狗 趴下 睡觉 走路 待机 摸鱼 表情 眨眼 可爱 动画 动效 音效 配乐 音乐 荷花 莲叶 古诗 年度报告 年度回顾 年终总结 "
    "小游戏 拼图 海报 头像 壁纸 日历 便签 天气 笔记 字体 乱码 图表 仪表盘 看板 原型 配色 图标 "
    "小数点 四舍五入 小数 精度 优惠券 余额 运费 部分退款 退款 退货 实付 对账 金额 发票 红冲 开票 "
    "历史数据 导入 导出 Excel PDF 打印 下载 预览 模板 订单号 订单 清洗 核对 差额 不一致 拆分 舍入 取消 审批 报销 付款 收款 工作流 "
    "重试 超时 断点 回滚 定时任务 自动化 定时 提醒 失败 重复 通知 消息卡片 钉钉 邮件 日志 "
    "单元测试 回归测试 测试用例 测试 上线 部署 迁移 兼容 分支 合并 冲突 缓存 并发 接口 权限 数据库 "
    "演示稿 课件 课程 论文 参考文献 翻译 文档 说明书 旅行 路线 食谱 录音 播客 字幕 视频 剪辑 排版 设计稿 交互 故事 分享 丝滑 难看 图片 效果图 好看"
).split()
STARTS = (
    "不错不错 挺好的 很好 不错 可以了 可以的 可以啊 好的 谢谢 辛苦了 太好了 终于 "
    "另外 还有 然后 以及 哦对了 对了 顺便 再来 再帮我 继续 再看看 再次 重新 "
    "等一下 等等 先别 先不要 暂时不 算了 停一下 不对 不是 我的意思是 还是不行 为什么 怎么又 "
    "我觉得 我感觉 我发现 我希望 我想 我看了一下 我有一个想法 能不能 要不 如果 假如 "
    "帮我 麻烦 请问 请你 看看 看一下 这个 现在 目前 直接 先看 仔细 详细 深入".split()
)
OPENING = re.compile("^(?:" + "|".join(sorted(STARTS, key=len, reverse=True)) + ")")


def plain_reply(msg):
    return msg.lower().strip(" .。，、！!？?~\n")


def clean(msg):
    return re.sub(r"```.*?(?:```|$)|https?://\S+|(?:/Users/|/home/|[A-Z]:\\)\S+", " ", msg, flags=re.S)[:800]


def hints(text):
    lower = text.casefold()
    hits = [x for x in OBJECTS if x.casefold() in lower]
    return [x for x in hits if not any(x != k and x in k for k in hits)]


def mine(prompts):
    """Input is sorted, in local time. A 'next' event is the next user message in that chat only."""
    chats, days, hours = defaultdict(list), defaultdict(list), defaultdict(list)
    starts, cues, vocabulary = Counter(), Counter(), defaultdict(list)
    for dt, agent, sid, _, msg in prompts:
        chat = chats[agent, sid]
        plain = plain_reply(msg)
        word = plain if chat and plain in WORDS else None
        text = clean(msg)
        tags = hints(text) if not word else []
        match = OPENING.match(text) if not word else None
        leading = match[0] if match else None
        if leading:
            starts[leading] += 1
        event = dict(at=dt.isoformat(timespec="minutes"), agent=agent, tags=tags, word=word, lead=leading)
        cues.update(tags)
        for tag in tags:
            vocabulary[tag].append(event)
        chat.append(event)
        days[str(dt.date())].append(((agent, sid), event))
        hours[str(dt.hour)].append(((agent, sid), event))

    def score(e):
        # Prefer a distinctive pair in one message to a checklist of unrelated keywords.
        return (len(e["tags"]) in (2, 3), -min((cues[t] for t in e["tags"]), default=10**9))

    def slice_note(entries):
        rows = [e for _, e in entries]
        sample = max(rows, key=score)
        return dict(
            chats=len({key for key, _ in entries}),
            agents=len({e["agent"] for e in rows}),
            sample=sample,
            replies=dict(Counter(e["word"] for e in rows if e["word"])),
        )

    sequences = {}
    returns, openings = [], {}
    run_owner = {}
    for owner_id, rows in enumerate(chats.values()):
        for idx, e in enumerate(rows):
            if e["lead"]:
                lead = e["lead"]
                more = len(rows) - idx - 1
                if lead not in openings or more > openings[lead]["later"]:
                    openings[lead] = dict(sample=e, later=more, end=rows[-1]["at"])
        index = 0
        for word, group in groupby(rows, key=lambda e: e["word"]):
            block = list(group)
            index += len(block)
            if not word:
                continue
            seq = sequences.setdefault(word, dict(byAgent=Counter(), nextWord=Counter(), nextLead=Counter()))
            seq["byAgent"][block[0]["agent"]] += len(block)
            if "first" not in seq or block[0]["at"] < seq["first"]["at"]:
                seq["first"] = block[0]
            best = seq.get("run", {}).get("count", 1)
            if len(block) > best:
                run_owner[word] = owner_id
                before = rows[index - len(block) - 1] if index > len(block) else None
                after = rows[index] if index < len(rows) else None
                seq["run"] = dict(
                    start=block[0]["at"],
                    end=block[-1]["at"],
                    count=len(block),
                    agent=block[0]["agent"],
                    minutes=len({r["at"] for r in block}),
                    before=before,
                    after=after,
                )
        for a, b in zip(rows, islice(rows, 1, None)):
            if a["word"]:
                seq = sequences[a["word"]]
                if b["word"]:
                    seq["nextWord"][b["word"]] += 1
                if b["lead"]:
                    seq["nextLead"][b["lead"]] += 1
            if a["at"][:10] != b["at"][:10] and (a["tags"] or a["word"]) and (b["tags"] or b["word"]):
                returns.append([a, b])
    returns.sort(
        key=lambda pair: datetime.fromisoformat(pair[1]["at"]) - datetime.fromisoformat(pair[0]["at"]),
        reverse=True,
    )
    for word, owner in run_owner.items():
        sequences[word]["run"]["sameChatAs"] = [k for k, v in run_owner.items() if k != word and v == owner]

    def three(rows):
        result = []
        for row in (rows[0], max(rows, key=score), rows[-1]):
            if row not in result:
                result.append(row)
        return result

    return dict(
        days={k: slice_note(v) for k, v in days.items()},
        hours={k: slice_note(v) for k, v in hours.items()},
        starts={k: dict(count=n, **openings[k]) for k, n in starts.most_common()},
        sequences=sequences,
        returns=returns[:10],
        subjects={
            k: dict(count=n, days=len({e["at"][:10] for e in vocabulary[k]}), samples=three(vocabulary[k]))
            for k, n in cues.most_common()
        },
    )


def details(brief):
    """Only a small, vocabulary-limited reminder for each selectable day/hour leaves the brief."""
    data = brief.get("moments", {})
    result = {}
    for scale in ("days", "hours"):
        result[scale] = {}
        for k, item in data.get(scale, {}).items():
            e = item["sample"]
            short = max(item["replies"], key=item["replies"].get, default=None)
            result[scale][k] = dict(
                chats=item["chats"],
                at=e["at"][:16],
                agent=e["agent"],
                tags=[x for x in e["tags"] if x in OBJECTS][:2],
                word=short if short in WORDS else None,
                count=item["replies"].get(short, 0),
            )
    return result
