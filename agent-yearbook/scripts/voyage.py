"""Bind a single poem and its traveller to an entire self-contained edition."""

import poems

# Start with the layout selected by the existing editor. Never change a fact,
# the order of the spreads, or the coordinates of a sample to suit a style.
PREFERRED = {
    "cover": "mineral",
    "fleet": "paper",
    "orbit": "geometry",
    "leaves": "ascii",
    "hours": "oil",
    "months": "wood",
    "voices": "comic",
    "petals": "wash",
    "moon": "ink",
    "curl": "wood",
    "lights": "ink",
    "rift": "geometry",
    "coda": "line",
}
# Seven general treatments cover even a custom seven-page selection without
# the fan. Paper needs the actual cut paths and is reserved for the fan.
MEDIA = ("wood", "wash", "comic", "ink", "oil", "ascii", "geometry")

# Use the poem's identity rather than isolated characters. For example, 月 is not
# the subject of every poem containing it, and 飞花 needn't become a bird.
CAST = {
    "junk": (
        "红帆小舟",
        """light-boat cloud-sail beigu-sail tianmen-mount star-river-dream
             yangzhou-meeting parting-song golden-sail lotus-boats ferry-night river-launch
             clear-boat jade-channel""",
    ),
    "crane": ("飞鸟", "autumn-crane egrets-willow rainy-sail wind-terrain sunset-heron"),
    "bird": (
        "飞鸟",
        """spring-birds jiangnan-spring chuzhou-stream spring-dawn returning-birds
             roc-wind ravine-song cloud-flight morning-temple plum-road returning-swallow swallow-yard""",
    ),
    "moon": (
        "明月",
        """pine-moon river-moon-tide lake-autumn autumn-boat eyebrow-moon moon-cup
             jade-plate far-moon moon-reflection silver-stream shared-moon spring-crossing
             bamboo-lute early-travel moon-door steady-path""",
    ),
    "hill": (
        "浮山",
        """mount-tai feilai-peak willow-village jingmen spring-lake han-river
             autumn-thicket solitary-cloud waterfall-galaxy mountain-sunset west-wall two-mountains
             green-cliffs autumn-valley du-visit""",
    ),
    "cloud": (
        "流云",
        """zhongnan-cloud northern-wind mist-lake pond-mirror cloud-path
              purple-mist pine-cloud rolling-cloud""",
    ),
    "drop": (
        "水珠",
        """calming-rain spring-night-rain west-lake-rain lotus-breeze pebbles
             river-east west-flow stone-path canopy apricot-rain green-city lucky-clover""",
    ),
    "leaf": (
        "一片叶",
        """bamboo-rock ode-to-willow autumn-maple ginkgo-autumn bamboo-song deer-enclosure
             scented-trail sunny-slope late-pomegranate silver-zigzag green-trees mulberry thread""",
    ),
    "blossom": (
        "一朵花",
        """plum-fragrance spring-day jiangnan-dawn pear-snow plum-leaf flowers-door
                shallow-water apricot-tip spring-ripples begonia chinese-crabapple sweet-osmanthus
                plum-snow forest-peach warm-breeze spring-flurry late-spring peach-smile new-year-fountain
                spring-grove peach-rain hibiscus peony garden-peach ink-plum fallen-blossoms""",
    ),
    "lotus": ("荷花", "lotus-wind lotus-red lotus-child green-lotus"),
    "kite": ("纸鸢", "village-kite"),
    "butterfly": ("蝴蝶", "butterflies-orioles yellow-butterfly"),
    "star": ("星光", "nine-bends bright-river mountain-stars bamboo-fireflies"),
    "lantern": ("一盏灯", "lantern-night book-lamp spring-colors"),
    "cup": ("一只杯盏", "wine-snow bamboo-cook"),
    "vase": ("玉壶", "south-gate"),
    "bridge": ("桥", "autumn-waters misty-bridge"),
    "seed": ("红豆", "red-peas"),
    "sun": ("落日", "sand-smoke river-evening"),
    "flake": ("雪花", "white-snow clouds-rising snow-hills"),
    "duck": ("水鸟", "peach-river south-wind"),
    "tower": ("小楼", "stork-tower clear-stream lake-window crane-tower"),
}
BY_ID = {pid: role for role, (_, ids) in CAST.items() for pid in ids.split()}

NAMES = {
    "egrets-willow": "白鹭",
    "rainy-sail": "白鹭",
    "autumn-crane": "白鹤",
    "wind-terrain": "飞鸿",
    "sunset-heron": "孤鹜",
    "bamboo-fireflies": "流萤",
    "peach-river": "小鸭",
    "south-wind": "鸳鸯",
    "spring-night-rain": "一滴雨",
}


def illuminate(entry):
    source = poems.lookup(entry["id"])
    lines = source["lines"]
    # Preserve the source's punctuation, including unequal lines of ci poems.
    index = next(i for i, row in enumerate(lines) if entry["excerpt"] in row)
    start = min(index - index % 2, len(lines) - 2)
    entry["couplet"] = "".join(lines[start : start + 2])
    role = BY_ID[source["id"]]
    entry["traveller"] = role
    entry["subject"] = NAMES.get(source["id"], CAST[role][0])


def bind(script):
    """One mobile motif per poem, one medium per spread, including short reports."""
    for entry in (script["poem"], *script["library"]):
        illuminate(entry)
    pages = script["scenes"]
    pending = []
    used = set()
    # Keep the two numeric plots continuous. Reserve dedicated plates first,
    # then assign alternatives without mutating the editor's reading order.
    fixed = ("hours", "months", "orbit", "leaves", "petals", "voices", "moon")
    for page in sorted(pages, key=lambda item: item["art"] not in fixed):
        style = PREFERRED[page["art"]]
        if style in used:
            pending.append(page)
        else:
            page["medium"] = style
            used.add(style)
    spare = (style for style in MEDIA if style not in used)
    for page in pending:
        page["medium"] = next(spare)
    script["edition"] = "multiverse"
