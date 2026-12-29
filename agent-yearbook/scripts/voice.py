"""Pair an observed habit with an exception. No personality tests or inferred motives."""

# These are independent opening words. The pair says nothing about chronology.
PAIRS = (
    (
        "为什么",
        "如果",
        "好奇心往哪儿走",
        "换个方向",
        "答案到手，你好像还想拆开看看。",
        "一个追着问来路，一个惦记着别的走法。",
    ),
    (
        "帮我",
        "我的意思是",
        "谁来拿主意",
        "另一个开头",
        "你很乐意把笔递出去。",
        "讲到自己的意思，笔还得握在手里。",
    ),
    ("直接", "详细", "长话还是短说", "也有长话", "有些开场自带快进键。", "也有些时候，你想听个明白。"),
    ("我发现", "能不能", "发现以后呢", "换个问法", "你会指出自己看到的东西。", "也会为一种可能性打听打听。"),
    ("继续", "等一下", "谁管快慢", "换个速度", "话里自带一个播放键。", "暂停键也在你手里。"),
    ("我觉得", "我希望", "眼前和心里", "还有一面", "愿意讲讲眼前的感受。", "也肯说出心里想要的样子。"),
    (
        "先看",
        "再看看",
        "再多看一眼",
        "再翻一面",
        "先看，是给问题一点时间。",
        "再看，是给自己一次改主意的机会。",
    ),
    ("我想", "能不能", "主意是怎么来的", "还有个问法", "你先替想法开了口。", "再问问现实，肯不肯让路。"),
    ("为什么", "不对", "这题还没完", "再听一句", "看样子，光有答案还不够。", "肯问，也肯把心里的问号说出来。"),
    ("帮我", "还有", "先说一件事", "然后呢", "开头就把来意摆在桌上。", "这两个字后面，往往还有活儿。"),
    ("看看", "如果", "看一眼，再想想", "换个开头", "眼前的东西，先看清楚。", "再给还没发生的事挪个位置。"),
    ("现在", "如果", "此刻和另一种可能", "还有个词", "先看手边这一件。", "再让念头往远处跑一跑。"),
)
# These are readings of two recurring expressions. Neither their order nor an
# outcome is known. Let stronger, directly adjacent evidence take precedence.
OPENING_PORTRAITS = {
    ("帮我", "我的意思是"): "你肯把活儿交出去，却舍不得把话说含糊。跟你搭档，我会把草稿也给你看一眼。",
    ("直接", "详细"): "你对篇幅的要求，得看开头。跟你搭档，我会先把结论摆上桌，推导也留在手边。",
    ("我发现", "能不能"): "你好像很难只当个旁观者。眼里有个细节，嘴上就多了一种问法。",
    ("继续", "等一下"): "你会催人往前走，也会开口叫停。跟你搭档，油门和刹车都得好使。",
    ("我觉得", "我希望"): "你有个让搭档省心的习惯。眼前哪里让你有感觉，心里又想要什么，你都肯亲口说。",
    ("我想", "能不能"): "你会把念头摆到桌面上，也记得给现实留把椅子。想象力和分寸感都挺有发言权。",
    ("先看", "再看看"): "你肯给第一眼留个商量的余地。拿东西给你看，我会把第二版也放在手边。",
}
COVERS = {
    ("直接", "详细"): (
        "说来话长",
        "跟你说话，该长话短说，还是从头讲起？",
        "详略",
        "答案写在前面，",
        "缘由留在手边。",
    ),
    ("帮我", "我的意思是"): (
        "笔在谁手里",
        "说了「帮我」，这支笔就算交出去了吗？",
        "执笔",
        "你替我起个头。",
        "意思，我自己来讲。",
    ),
    ("我想", "能不能"): ("想了再问", "一个想法，怎么开口试试水？", "试", "先说我想。", "也问一句能不能。"),
    ("我觉得", "我希望"): ("心里的样子", "说起眼前的事，你还会提起什么？", "愿", "看着眼前。", "想着心里。"),
    ("继续", "等一下"): ("快慢之间", "对话往前走，谁管快慢？", "节奏", "去和留，", "我都能开口。"),
}
PIVOTS = ("不对", "还是不行", "等一下", "先别", "暂时不")


def contrast(starts, total):
    """Find two repeatedly observed ways to begin a message."""
    for a, b, title, action, *_ in PAIRS:
        if not all(k in starts for k in (a, b)):
            continue
        x, y = (starts[k].get("count", 0) for k in (a, b))
        if any(type(n) is not int or n < 0 for n in (x, y)) or x + y > total:
            raise ValueError("开头用词与消息合计不一致")
        if min(x, y) >= 3:
            return dict(names=[a, b], values=[x, y], title=title, action=action)
    return None


def next_line(seq, word, after, total):
    """Use only the next human entry in the same conversation."""
    if word not in ("ok", "好的", "可以", "好", "没问题", "是的", "同意"):
        return None
    entry = seq.get(word, {})
    actions = entry.get("nextLead", {})
    counts = list(actions.values()) + list(entry.get("nextWord", {}).values())
    if any(type(n) is not int or n < 0 for n in counts) or sum(counts) > after:
        raise ValueError("紧接短答的开头和短答数超过了有下文的次数")
    if after < 5 or after * 2 < total:
        return None
    for lead in (*PIVOTS, "为什么", "顺便"):
        count = actions.get(lead, 0)
        if count:
            return dict(word=lead, count=count)
    return None


def reading(choices, selected):
    """Only draw on the pages the reader will see."""
    pages = {k: choices[k] for k in selected}
    suggestions = {}
    profile = {}

    def annotate(key, **values):
        if key in pages:
            suggestions.setdefault(key, {}).update(values)

    r = pages.get("reply")
    lead = pages.get("aside", {}).get("hero")
    aside, work = pages.get("margin", {}).get("names", ["", ""])
    pair = pages.get("voices", {}).get("names", [])
    if r and r.get("counter"):
        word = r["names"][0]
        next_word = r["counter"]["word"]
        if next_word in PIVOTS and r["counter"]["count"] >= 2:
            profile.update(
                title="点头以后",
                opening=f"你这人好商量吗？单看「{word}」，很容易猜错。",
                keyword="主见",
                ending=["拿得定主意，", "也改得了主意。"],
                portrait=f"你挺好商量，也没那么好糊弄。跟你搭档，最难猜的是哪句「{word}」才算收工。",
            )
            annotate(
                "reply",
                title="句号拐了个弯",
                line=f"你的「{word}」，读起来更像个逗号。",
                after="刚点过的头，随时可以摇回来。",
            )
        elif next_word in PIVOTS:
            annotate("reply", title="有个小例外", after="光靠这一回，可猜不出你的脾气。")
        elif next_word == "为什么":
            profile.update(
                title="点头之后",
                keyword="问",
                opening=f"「{word}」后面，能不能接个问号？",
                ending=["我听见了。", "也想听听理由。"],
                portrait=f"你看起来很好说话，可「{word}」后面还跟得上「为什么」。理由也得一块儿递过来。",
            )
        else:
            annotate("reply", after="话都快说完了，又冒出个小尾巴。")
    if pair:
        intro = next(q for q in PAIRS if q[:2] == tuple(pair))
        annotate("voices", line=intro[4], after=intro[5])
        if not profile and pair == ["为什么", "如果"]:
            profile["portrait"] = "你有两种好奇。一种非要弄清眼前这件事，另一种连还没发生的事都想试一试。"
        if tuple(pair) in OPENING_PORTRAITS:
            profile.setdefault("portrait", OPENING_PORTRAITS[tuple(pair)])
    if "portrait" not in profile and "restart" in pages:
        profile["portrait"] = "被打断以后，你把同一句话又发了一遍。你那点不肯罢休的劲儿，倒是很省字。"
    if (
        "portrait" not in profile
        and lead in ("顺便", "哦对了", "还有", "另外")
        and pages["aside"]["values"][0] >= 4
    ):
        profile["portrait"] = f"你挺会给小事留地方。跟你搭档的人听见「{lead}」，大概得先把椅子拉回来。"
    if r and "reply" not in suggestions and r["values"][1] >= 5:
        word = r["names"][0]
        n, den = r["values"]
        if n * 4 >= 3 * den:
            if word in ("再看看", "再试一次", "不对", "为什么"):
                annotate("reply", line="这几个字一出来，刚才的答案又得过一关。")
            elif word in ("继续", "下一步", "开始", "执行"):
                annotate("reply", line="像是给对话装了个随手够得着的播放键。")
            else:
                annotate("reply", line=f"你的「{word}」后面，适合跟个逗号。")
            profile.setdefault(
                "portrait", f"你省字，却不省下文。看见「{word}」先别急着收笔，这一页多半还写得下。"
            )
        elif n * 4 <= den:
            annotate("reply", line="有些对话，收尾只占一小行。")
            if word in ("谢谢", "好的", "好", "OK", "没问题"):
                profile.setdefault(
                    "portrait", f"你收尾挺干脆。跟你搭档，读到「{word}」就该懂得把剩下的空白留给你。"
                )
    if aside:
        profile.setdefault(
            "portrait", f"你会惦记「{work}」，也记得给「{aside}」留个位置。光看前一个词，差点把你想得太严肃。"
        )
    if "pair" in pages and "streak" in pages and pages["pair"]["values"][0] >= 4:
        profile.setdefault(
            "portrait", "你会在不同日子把两个词摆回同一行。比起一时来劲，你好像更擅长过几天还记得。"
        )
    if "return" in pages and pages["return"]["values"][1] >= 3:
        profile.setdefault("portrait", "日历翻得比对话快。你倒不介意从旧页接着写，隔了几天的上文也接得住。")
    if "restart" in pages:
        annotate("restart", title="看来中断没听懂", line="有时坚持很短。把刚才的话，再说一遍。")
    elif "return" in pages:
        annotate("return", after="日历往前走，话可以从原地接着说。")
    elif "long" in pages:
        annotate("long", after="对话里最长的那一段，也许是空白。")
    if aside == "桌宠" and "「待机」" in pages["margin"]["fact"]:
        annotate("margin", title="较真也有可爱的一面", line="连它发呆的样子，你都惦记着。")
    if lead == "哦对了" and "「年度报告」" in pages["aside"]["fact"]:
        annotate("aside", title="这几个字可不简单", line="巧了，年报自己也来客串了。")
    elif lead == "顺便" and pages["aside"]["values"][0] >= 5:
        annotate("aside", title="听着像句收尾", after="这句顺便，够另起一页了。")
    if len(selected) < 2:
        profile.pop("portrait", None)
    note = letter(pages)
    if note and len(selected) >= 2:
        profile["letter"] = note
    return profile, suggestions


def letter(pages):
    """Make an optional private note from two scenes, without invented quotes or scores."""
    paragraphs = []
    answer = pages.get("reply", {}).get("names", [None])[0]
    voices = pages.get("voices", {}).get("names", [])
    aside, work = pages.get("margin", {}).get("names", ["", ""])
    start = pages.get("aside", {}).get("hero")
    if voices == ["为什么", "如果"]:
        paragraphs.append(
            "下次你来问，我得备两份答案。一份要经得起「为什么」，另一份先别写死，给「如果」留点位置。"
        )
    elif voices == ["帮我", "我的意思是"]:
        paragraphs.append(
            "「帮我」说得很干脆。「我的意思是」又说得很仔细。下次一起动笔，我会先给你看个轮廓，别急着把字写满。"
        )
    elif voices == ["直接", "详细"]:
        paragraphs.append(
            "你的「直接」和「详细」都让我记住了。下次我把答案写在第一行，往下读，才是它怎么来的。"
        )
    elif voices == ["我想", "能不能"]:
        paragraphs.append(
            "我喜欢你把「我想」和「能不能」都挂在嘴边。有的念头，得先让它说完，才知道哪里值得试。"
        )
    elif "restart" in pages and answer in ("下一步", "继续", "再看看", "再试一次"):
        paragraphs.append(f"你给对话续上劲的办法挺省字。看见「{answer}」，就知道椅子先别推回桌子底下。")
    elif start in ("顺便", "哦对了", "还有") and pages["aside"]["values"][0] >= 4:
        paragraphs.append(
            f"我差点把「{start}」当成了收尾。往下翻，才发现这几个字自己就能撑起一小段。你的补充说明，挺有当正文的潜力。"
        )
    elif (
        answer
        and pages["reply"]["values"][0] >= 5
        and pages["reply"]["values"][0] * 2 > pages["reply"]["values"][1]
    ):
        paragraphs.append(
            f"你单独回「{answer}」时很省字，后面却还跟着不少话。那几个字像个折角，提醒人先别把书合上。"
        )
    if aside == "旅行" and work in ("字体", "排版") and "「路线」" in pages["margin"]["fact"]:
        paragraphs.append(
            f"翻过「{work}」那一页，像翻到一张地图。你会留意一行字怎么排，也会说起「旅行」的「路线」。连出门都有了版面。"
        )
    elif aside == "配乐" and work in ("排版", "字体"):
        paragraphs.append(f"一边是「{work}」，一边是「配乐」。我猜让你改一张白纸，你还会问，它安静得合不合适？")
    elif aside == "食谱":
        paragraphs.append(f"读到「{work}」时，我手边放着笔。翻到「食谱」这一页，我忽然觉得，放双筷子也行。")
    elif aside == "桌宠" and "「待机」" in pages["margin"]["fact"] and work == "核对":
        paragraphs.append(
            "我喜欢那只桌宠。做「核对」，总有个对错。可这小家伙闲着的时候，怎么待着才可爱？这就得你自己拿主意了。"
        )
    elif aside:
        paragraphs.append(
            f"光看「{work}」，我差点以为摸清了你的兴趣。再往旁边挪一行，居然还藏着「{aside}」。给你写个简介，可得留点空白。"
        )
    elif "watch" in pages and "restart" in pages:
        paragraphs.append(
            "有点意思。自动任务恢复时，记录里换了个状态。轮到你，重新发了一遍同样的话。有时最值得记下的，是谁又按了一次重试。"
        )
    elif "return" in pages:
        paragraphs.append(
            "翻日历，隔着好几页。翻对话，还是紧挨着的两句话。人有时候就是这样，走出去一阵子，也认得回来接着写的地方。"
            if pages["return"]["values"][1] >= 3
            else "日期换了，下一句还接在原来的地方。日历翻了篇，对话可没说它也要翻篇。"
        )
    elif "restart" in pages:
        paragraphs.append("中断那一下，留在记录里的只是个状态。把刚才那句话再发一遍，才看得见你。")
    if len(paragraphs) < 2:
        return []
    if answer == "OK" and pages["reply"]["values"][0] * 2 > pages["reply"]["values"][1]:
        paragraphs.append(
            "做东西有两种眼力。一种看得出哪里还差一点，另一种看得出哪里已经刚好。偶尔，也让「OK」当回句号。"
        )
    elif start == "顺便" and aside and pages["aside"]["values"][0] >= 4:
        paragraphs.append("正事容易写进日历。那些顺便想起来的小事，往往只有你自己会记得。")
    # A closing line is optional. Never cut a thought mid-sentence to fit the page.
    if len(paragraphs) == 3 and sum(map(len, paragraphs)) > 156:
        paragraphs.pop()
    return paragraphs
