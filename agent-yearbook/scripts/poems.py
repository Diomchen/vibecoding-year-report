"""Public-domain classical Chinese poetry bank and scene selection.

Supports both curated default readings (for deterministic drafts and legacy stories)
and free classical poem objects aligned to each report's unique aesthetic seed.
"""

import random
import re

import verses

# Legacy default readings per scene (used as deterministic fallbacks).
READINGS = {
    "江南": ("汉乐府", ["江南可采莲，", "莲叶何田田。", "鱼戏莲叶间。"], 2),
    "小池": ("宋 · 杨万里", ["小荷才露尖尖角，", "早有蜻蜓立上头。"], 0),
    "晓出净慈寺送林子方": ("宋 · 杨万里", ["接天莲叶无穷碧，", "映日荷花别样红。"], 0),
    "山亭夏日": ("唐 · 高骈", ["绿树阴浓夏日长，", "楼台倒影入池塘。"], 0),
    "竹里馆": ("唐 · 王维", ["独坐幽篁里，", "弹琴复长啸。"], 0),
    "题西林壁": ("宋 · 苏轼", ["横看成岭侧成峰，", "远近高低各不同。"], 0),
    "望天门山": ("唐 · 李白", ["两岸青山相对出，", "孤帆一片日边来。"], 1),
    "终南别业": ("唐 · 王维", ["行到水穷处，", "坐看云起时。"], 1),
    "游山西村": ("宋 · 陆游", ["山重水复疑无路，", "柳暗花明又一村。"], 0),
    "春夜喜雨": ("唐 · 杜甫", ["野径云俱黑，", "江船火独明。"], 1),
    "早发白帝城": ("唐 · 李白", ["两岸猿声啼不住，", "轻舟已过万重山。"], 1),
    "次北固山下": ("唐 · 王湾", ["潮平两岸阔，", "风正一帆悬。"], 1),
    "谒金门·风乍起": ("南唐 · 冯延巳", ["风乍起，", "吹皱一池春水。"], 1),
    "惠崇春江晚景·其一": ("宋 · 苏轼", ["竹外桃花三两枝，", "春江水暖鸭先知。"], 1),
    "题张司业诗": ("宋 · 王安石", ["看似寻常最奇崛，", "成如容易却艰辛。"], 0),
    "题诗后": ("唐 · 贾岛", ["两句三年得，", "一吟双泪流。"], 0),
    "问刘十九": ("唐 · 白居易", ["晚来天欲雪，", "能饮一杯无？"], 0),
    "送杜少府之任蜀州": ("唐 · 王勃", ["海内存知己，", "天涯若比邻。"], 0),
    "再游玄都观": ("唐 · 刘禹锡", ["种桃道士归何处，", "前度刘郎今又来。"], 1),
}

SCENE_BOOK = {
    "cover": ("江南", "小池", "晓出净慈寺送林子方"),
    "days": ("小池", "江南", "晓出净慈寺送林子方"),
    "agents": ("送杜少府之任蜀州", "次北固山下"),
    "hours": ("山亭夏日", "竹里馆"),
    "projects": ("题西林壁", "望天门山"),
    "returning": ("再游玄都观", "题诗后"),
    "interrupted": ("终南别业", "游山西村"),
    "failed": ("春夜喜雨",),
    "tokens": ("早发白帝城", "次北固山下"),
    "reply": ("谒金门·风乍起",),
    "questions": ("惠崇春江晚景·其一",),
    "pet": ("竹里馆", "小池"),
    "style": ("题张司业诗", "题诗后"),
    "letter": ("问刘十九",),
}

# Original illustrated notes. A prose excerpt remains selectable by title for old editions.
_ORIGINAL = (
    {
        "id": "autumn-crane",
        "name": "秋词·其一",
        "author": "唐 · 刘禹锡",
        "lines": ["晴空一鹤排云上，", "便引诗情到碧霄。"],
        "excerpt": "晴空一鹤排云上",
        "imagery": "晴空层云、排云孤鹤与碧霄流光",
        "perspective": "高远层叠",
        "palette": "宣纸白 ＋ 青黛云岚 ＋ 朱丹鹤顶",
    },
    {
        "id": "spring-birds",
        "name": "钱塘湖春行",
        "author": "唐 · 白居易",
        "lines": ["几处早莺争暖树，", "谁家新燕啄春泥。"],
        "excerpt": "几处早莺争暖树",
        "imagery": "高远垂柳暖树、鹅黄早莺与黛墨新燕",
        "perspective": "高远垂落 ＋ 平远春堤",
        "palette": "暖宣纸白 ＋ 嫩柳青绿 ＋ 鹅黄点睛",
    },
    {
        "id": "egrets-willow",
        "name": "绝句",
        "author": "唐 · 杜甫",
        "lines": ["两个黄鹂鸣翠柳，", "一行白鹭上青天。"],
        "excerpt": "一行白鹭上青天",
        "imagery": "翠柳丝阵、青天云痕与斜飞白鹭",
        "perspective": "平远对角流势",
        "palette": "绢帛米白 ＋ 石青翠柳 ＋ 鹅黄鸣点",
    },
    {
        "id": "plum-fragrance",
        "name": "梅花",
        "author": "宋 · 王安石",
        "lines": ["墙角数枝梅，", "凌寒独自开。", "遥知不是雪，", "为有暗香来。"],
        "excerpt": "凌寒独自开",
        "imagery": "枯墨斜枝、清霜流雪与破寒暗香红梅",
        "perspective": "折枝斜探",
        "palette": "冷霜宣白 ＋ 冰青墨韵 ＋ 胭脂红梅",
    },
    {
        "id": "cloud-sail",
        "name": "行路难·其一",
        "author": "唐 · 李白",
        "lines": ["长风破浪会有时，", "直挂云帆济沧海。"],
        "excerpt": "直挂云帆济沧海",
        "imagery": "沧海细浪阵、长风流场与破浪云帆",
        "perspective": "平远海势",
        "palette": "月白宣纸 ＋ 沧海黛蓝 ＋ 朝阳朱赤",
    },
    {
        "id": "light-boat",
        "name": "早发白帝城",
        "author": "唐 · 李白",
        "lines": ["两岸猿声啼不住，", "轻舟已过万重山。"],
        "excerpt": "轻舟已过万重山",
        "imagery": "深远青绿重山、急湍流线与穿峡轻舟",
        "perspective": "深远层叠",
        "palette": "温润米宣 ＋ 青绿山岚 ＋ 曙红舟影",
    },
    {
        "id": "mount-tai",
        "name": "望岳",
        "author": "唐 · 杜甫",
        "lines": ["会当凌绝顶，", "一览众山小。"],
        "excerpt": "会当凌绝顶",
        "imagery": "点描群峰叠嶂、山间升云与绝顶晨光",
        "perspective": "高远深叠",
        "palette": "暖灰宣纸 ＋ 苍黛墨山 ＋ 旭日鎏金",
    },
    {
        "id": "stork-tower",
        "name": "登鹳雀楼",
        "author": "唐 · 王之涣",
        "lines": ["欲穷千里目，", "更上一层楼。"],
        "excerpt": "更上一层楼",
        "imagery": "千里大河波线、远山余晖与阶梯光环",
        "perspective": "平远高眺",
        "palette": "素绢暖白 ＋ 赭石远山 ＋ 夕阳琥珀",
    },
    {
        "id": "beigu-sail",
        "name": "次北固山下",
        "author": "唐 · 王湾",
        "lines": ["潮平两岸阔，", "风正一帆悬。"],
        "excerpt": "风正一帆悬",
        "imagery": "阔远潮平水纹、正风流场与一叶悬帆",
        "perspective": "平远开阔",
        "palette": "宣纸月白 ＋ 烟青江水 ＋ 晨曦珊瑚",
    },
    {
        "id": "bamboo-rock",
        "name": "竹石",
        "author": "清 · 郑燮",
        "lines": ["千磨万击还坚劲，", "任尔东西南北风。"],
        "excerpt": "千磨万击还坚劲",
        "imagery": "直立修竹细线阵、点描青石与四面清风流萤",
        "perspective": "高远直立",
        "palette": "淡茶宣白 ＋ 苍竹墨绿 ＋ 萤火暖金",
    },
    {
        "id": "calming-rain",
        "name": "定风波·莫听穿林打叶声",
        "author": "宋 · 苏轼",
        "lines": ["竹杖芒鞋轻胜马，", "谁怕？一蓑烟雨任平生。"],
        "excerpt": "一蓑烟雨任平生",
        "imagery": "斜飞烟雨微粒、疏竹点叶与拨云透晴光晕",
        "perspective": "对角斜雨流势",
        "palette": "烟灰绢底 ＋ 松烟石青 ＋ 晴阳暖橙",
    },
    {
        "id": "spring-night-rain",
        "name": "春夜喜雨",
        "author": "唐 · 杜甫",
        "lines": ["随风潜入夜，", "润物细无声。"],
        "excerpt": "润物细无声",
        "imagery": "无声斜丝春雨、润泽涟漪与微光嫩芽点阵",
        "perspective": "高远细垂",
        "palette": "温润米灰 ＋ 嫩苔青灰 ＋ 初芽杏黄",
    },
    {
        "id": "ode-to-willow",
        "name": "咏柳",
        "author": "唐 · 贺知章",
        "lines": ["碧玉妆成一树高，", "万条垂下绿丝绦。"],
        "excerpt": "万条垂下绿丝绦",
        "imagery": "垂直碧玉丝绦、风中嫩芽与流风金光",
        "perspective": "高远垂落",
        "palette": "素宣米白 ＋ 碧玉嫩绿 ＋ 春风鹅黄",
    },
    {
        "id": "spring-day",
        "name": "春日",
        "author": "宋 · 朱熹",
        "lines": ["等闲识得东风面，", "万紫千红总是春。"],
        "excerpt": "等闲识得东风面",
        "imagery": "东风流线场、散点花簇与遇风绽放的春色晕",
        "perspective": "俯视散点",
        "palette": "暖米宣纸 ＋ 淡青草色 ＋ 柔粉朱绯",
    },
    {
        "id": "village-kite",
        "name": "村居",
        "author": "清 · 高鼎",
        "lines": ["草长莺飞二月天，", "拂堤杨柳醉春烟。", "儿童散学归来早，", "忙趁东风放纸鸢。"],
        "excerpt": "忙趁东风放纸鸢",
        "imagery": "二月春烟、拂堤柳线、散学后的斜阳与一线东风纸鸢",
        "perspective": "平远斜升",
        "palette": "暖宣纸白 ＋ 东风青碧 ＋ 朱砂纸鸢",
    },
    {
        "id": "peach-river",
        "name": "惠崇春江晚景·其一",
        "author": "宋 · 苏轼",
        "lines": ["竹外桃花三两枝，", "春江水暖鸭先知。"],
        "excerpt": "春江水暖鸭先知",
        "imagery": "斜竹细线、散点桃花瓣与春江暖波流迹",
        "perspective": "平远对角流势",
        "palette": "温润宣白 ＋ 春江碧青 ＋ 桃花柔绯",
    },
    {
        "id": "pine-moon",
        "name": "山居秋暝",
        "author": "唐 · 王维",
        "lines": ["明月松间照，", "清泉石上流。"],
        "excerpt": "明月松间照",
        "imagery": "几何松针扇、明月柔光晕与绕石清泉流体粒子",
        "perspective": "高远上下呼应",
        "palette": "雨霁青瓷 `#E4EBE7` ＋ 松烟墨绿 `#2F5247` ＋ 明月素白/秋印赭金",
    },
    {
        "id": "lantern-night",
        "name": "青玉案·元夕",
        "author": "宋 · 辛弃疾",
        "lines": ["东风夜放花千树，", "更吹落、星如雨。"],
        "excerpt": "东风夜放花千树",
        "imagery": "千树光点簇、东风星雨落迹与灯火暖晕",
        "perspective": "高远星落",
        "palette": "温灰玉宣 ＋ 黛青远色 ＋ 暖金灯火",
    },
    {
        "id": "autumn-maple",
        "name": "山行",
        "author": "唐 · 杜牧",
        "lines": ["停车坐爱枫林晚，", "霜叶红于二月花。"],
        "excerpt": "霜叶红于二月花",
        "imagery": "寒山石径斜线、霜红枫叶点描与秋风飘叶涟漪",
        "perspective": "深远对角",
        "palette": "暖灰宣纸 ＋ 霜红茜朱 ＋ 暖阳杏金",
    },
    {
        "id": "tianmen-mount",
        "name": "望天门山",
        "author": "唐 · 李白",
        "lines": ["两岸青山相对出，", "孤帆一片日边来。"],
        "excerpt": "孤帆一片日边来",
        "imagery": "左右对出青峰、江心细浪与日边轻帆",
        "perspective": "深远对称开阖",
        "palette": "素宣暖白 ＋ 石青青绿 ＋ 朝阳朱砂",
    },
    {
        "id": "feilai-peak",
        "name": "登飞来峰",
        "author": "宋 · 王安石",
        "lines": ["不畏浮云遮望眼，", "自缘身在最高层。"],
        "excerpt": "不畏浮云遮望眼",
        "imagery": "流动点描浮云层、登高几何环与破云晨光",
        "perspective": "高远穿云",
        "palette": "月白宣纸 ＋ 烟岚青灰 ＋ 旭日金橙",
    },
    {
        "id": "ginkgo-autumn",
        "name": "苏幕遮·怀旧",
        "author": "宋 · 范仲淹",
        "lines": ["碧云天，", "黄叶地，", "秋色连波，", "波上寒烟翠。"],
        "excerpt": "秋色连波",
        "imagery": "碧云散点、飘飞银杏黄叶与连波翠烟纹",
        "perspective": "平远横展",
        "palette": "温润米宣 ＋ 寒烟碧翠 ＋ 银杏秋黄",
    },
    {
        "id": "willow-village",
        "name": "游山西村",
        "author": "宋 · 陆游",
        "lines": ["山重水复疑无路，", "柳暗花明又一村。"],
        "excerpt": "柳暗花明又一村",
        "imagery": "叠嶂山弧、曲折水线与忽逢光晕的明花簇",
        "perspective": "深远曲折",
        "palette": "宣纸米白 ＋ 黛绿柳色 ＋ 明花珊瑚",
    },
    {
        "id": "zhongnan-cloud",
        "name": "终南别业",
        "author": "唐 · 王维",
        "lines": ["行到水穷处，", "坐看云起时。"],
        "excerpt": "坐看云起时",
        "imagery": "渐止清流细线与由下而上舒展的点描生云",
        "perspective": "高远升云",
        "palette": "云白宣纸 ＋ 远山石青 ＋ 霞微暖赭",
    },
    {
        "id": "west-lake-rain",
        "name": "饮湖上初晴后雨",
        "author": "宋 · 苏轼",
        "lines": ["水光潋滟晴方好，", "山色空蒙雨亦奇。"],
        "excerpt": "水光潋滟晴方好",
        "imagery": "潋滟波光点阵、空蒙远山晕与晴雨流风",
        "perspective": "平远湖山",
        "palette": "柔白绢底 ＋ 空蒙湖青 ＋ 晴光暖金",
    },
    {
        "id": "jiangnan-dawn",
        "name": "忆江南",
        "author": "唐 · 白居易",
        "lines": ["日出江花红胜火，", "春来江水绿如蓝。"],
        "excerpt": "春来江水绿如蓝",
        "imagery": "蓝绿交融春江流线、朝阳微晕与岸边江花点",
        "perspective": "平远对角流势",
        "palette": "暖白宣纸 ＋ 靛蓝江绿 ＋ 日出朱红",
    },
    {
        "id": "jiangnan-spring",
        "name": "江南春",
        "author": "唐 · 杜牧",
        "lines": ["千里莺啼绿映红，", "水村山郭酒旗风。"],
        "excerpt": "千里莺啼绿映红",
        "imagery": "绿林红点散阵、穿林飞莺与清脆声波圆环",
        "perspective": "俯视散点",
        "palette": "温宣米白 ＋ 春山翠绿 ＋ 映日桃红",
    },
    {
        "id": "chuzhou-stream",
        "name": "滁州西涧",
        "author": "唐 · 韦应物",
        "lines": ["独怜幽草涧边生，", "上有黄鹂深树鸣。"],
        "excerpt": "上有黄鹂深树鸣",
        "imagery": "深树翠影、幽草细线与金羽黄鹂鸣声涟漪",
        "perspective": "高远溪涧",
        "palette": "暖灰素宣 ＋ 幽草松绿 ＋ 黄鹂明金",
    },
    {
        "id": "spring-dawn",
        "name": "春晓",
        "author": "唐 · 孟浩然",
        "lines": ["春眠不觉晓，", "处处闻啼鸟。", "夜来风雨声，", "花落知多少。"],
        "excerpt": "处处闻啼鸟",
        "imagery": "晨光轻雾、花瓣雨流场与啼鸟声波同心圆",
        "perspective": "俯视散点",
        "palette": "晨雾暖白 ＋ 淡黛晨青 ＋ 落英柔粉",
    },
    {
        "id": "pear-snow",
        "name": "白雪歌送武判官归京",
        "author": "唐 · 岑参",
        "lines": ["忽如一夜春风来，", "千树万树梨花开。"],
        "excerpt": "千树万树梨花开",
        "imagery": "素枝几何线阵、随风雪粒与触枝盛开的梨花光晕",
        "perspective": "斜风折枝",
        "palette": "冷玉宣纸 ＋ 霜青墨灰 ＋ 晴曦暖金",
    },
    {
        "id": "returning-birds",
        "name": "饮酒·其五",
        "author": "东晋 · 陶渊明",
        "lines": ["山气日夕佳，", "飞鸟相与还。"],
        "excerpt": "飞鸟相与还",
        "imagery": "暮岚远山层叠、东篱点描菊影与结伴归鸟 Boids",
        "perspective": "平远山岚",
        "palette": "暖米宣纸 ＋ 远山黛绿 ＋ 东篱菊金",
    },
    {
        "id": "river-moon-tide",
        "name": "春江花月夜",
        "author": "唐 · 张若虚",
        "lines": ["春江潮水连海平，", "海上明月共潮生。"],
        "excerpt": "海上明月共潮生",
        "imagery": "平远江潮细纹、生月缺口同心环与月光波粒",
        "perspective": "平远海月",
        "palette": "月白绢底 ＋ 潮青黛蓝 ＋ 明月鎏金",
    },
    {
        "id": "roc-wind",
        "name": "渔家傲·天接云涛连晓雾",
        "author": "宋 · 李清照",
        "lines": ["九万里风鹏正举。", "风休住，", "蓬舟吹取三山去。"],
        "excerpt": "九万里风鹏正举",
        "imagery": "壮阔云涛流线、晓雾点阵与乘风大翼弧影",
        "perspective": "深远对角流势",
        "palette": "晓雾暖白 ＋ 云涛石青 ＋ 破晓朱橙",
    },
    {
        "id": "sunset-heron",
        "name": "滕王阁序",
        "author": "唐 · 王勃",
        "lines": ["落霞与孤鹜齐飞，", "秋水共长天一色。"],
        "excerpt": "落霞与孤鹜齐飞",
        "imagery": "水天无界霞光渐变、流霞点描与带实时秋水波纹倒影的孤鹜",
        "perspective": "镜面无界对称",
        "palette": "霞水渐变 `#DDE2E6`↔`#F2DFD0` ＋ 落霞珊瑚 `#DE624C` ＋ 玄青孤鹜 `#1E222B`",
    },
    {
        "id": "butterflies-orioles",
        "name": "江畔独步寻花·其六",
        "author": "唐 · 杜甫",
        "lines": ["留连戏蝶时时舞，", "自在娇莺恰恰啼。"],
        "excerpt": "自在娇莺恰恰啼",
        "imagery": "繁花散点簇、双弧戏蝶与鸣声生环的娇莺",
        "perspective": "俯视散点",
        "palette": "米白宣纸 ＋ 枝叶嫩青 ＋ 娇莺杏黄",
    },
    {
        "id": "bamboo-fireflies",
        "name": "秋夕",
        "author": "唐 · 杜牧",
        "lines": ["银烛秋光冷画屏，", "轻罗小扇扑流萤。"],
        "excerpt": "轻罗小扇扑流萤",
        "imagery": "修竹屏影细线、轻风微澜与游曳点亮的流萤群",
        "perspective": "高远垂影",
        "palette": "冷玉宣白 ＋ 苍竹石青 ＋ 流萤琥珀",
    },
    {
        "id": "star-river-dream",
        "name": "题龙阳县青草湖",
        "author": "元 · 唐温如",
        "lines": ["醉后不知天在水，", "满船清梦压星河。"],
        "excerpt": "满船清梦压星河",
        "imagery": "无界星河星尘场、拨开星辰的孤舟与鎏金清梦余波",
        "perspective": "俯视散点",
        "palette": "深湖黛蓝 `#0F1726` ＋ 星辉天青 `#88B4DC` ＋ 清梦鎏金 `#F0C878`",
    },
    {
        "id": "lotus-breeze",
        "name": "小池",
        "author": "宋 · 杨万里",
        "lines": ["泉眼无声惜细流，", "树阴照水爱晴柔。"],
        "excerpt": "泉眼无声惜细流",
        "imagery": "细流涌泉同心纹、晴柔树影斑与微停蜻蜓光点",
        "perspective": "俯视散点",
        "palette": "素白宣纸 ＋ 晴柔松青 ＋ 蜻蜓朱点",
    },
)

INSPIRATIONS = verses.bank(_ORIGINAL)
_PROSE = dict(next(p for p in _ORIGINAL if p["id"] == "sunset-heron"), world="tide", effect="flight")
LIBRARY = {k: p for p in (*INSPIRATIONS, _PROSE) for k in (p["id"], p["name"])}

BAD_TEXT = re.compile(r"[<>\r\n]|https?://|/Users/|/home/|sk-[\w-]{12,}")


def lookup(name):
    if not isinstance(name, str) or name not in LIBRARY:
        raise ValueError("未找到这首诗，请用 inspire --count all --json 查看诗名或 id")
    return LIBRARY[name]


def inspire(count=1, exclude=(), world=None):
    """Draw distinct verse entries. Never silently return excluded works."""
    if world and world not in verses.PLATES:
        raise ValueError("画面请选择 tide、ridge 或 bloom")
    excluded = {s.strip() for s in exclude if s and s.strip()}
    pool = [
        item
        for item in INSPIRATIONS
        if (not world or item["world"] == world) and item["name"] not in excluded and item["id"] not in excluded
    ]
    n = len(pool) if count == "all" else int(count)
    if n < 1 and count != "all":
        raise ValueError("抽取数量应为正整数或 all")
    return random.SystemRandom().sample(pool, min(n, len(pool)))


def _clean_text(value, limit, label):
    if not isinstance(value, str) or not 0 < len(value.strip()) <= limit or BAD_TEXT.search(value):
        raise ValueError(f"{label}为空、过长或含非法字符（上限 {limit} 字）")
    return value.strip()


def _custom_reading(scene, spec):
    if not isinstance(spec, dict):
        raise ValueError(f"{scene} 自定义诗词须为对象")
    name = _clean_text(spec.get("name"), 24, f"{scene} 诗名")
    author = _clean_text(spec.get("author"), 24, f"{scene} 作者")
    raw_lines = spec.get("lines")
    if not isinstance(raw_lines, list) or not 2 <= len(raw_lines) <= 6:
        raise ValueError(f"{scene} 诗句须为 2–6 行的数组")
    lines = [_clean_text(row, 32, f"{scene} 诗句") for row in raw_lines]
    raw_excerpt = spec.get("excerpt") or re.sub(r"[，。！？、；：,.!?;:]+$", "", lines[0])
    excerpt = _clean_text(raw_excerpt, 20, f"{scene} 摘句")
    return dict(name=name, author=author, lines=lines, excerpt=excerpt)


def select_one(choice):
    """Validate the one poem that anchors a story-first report."""
    if isinstance(choice, dict):
        return _custom_reading("全卷", choice)
    if isinstance(choice, str) and choice not in READINGS and choice in LIBRARY:
        return _custom_reading("全卷", LIBRARY[choice])
    if not isinstance(choice, str) or choice not in READINGS:
        raise ValueError("全卷 poem 请从内置诗目中选一首，或提供完整古诗对象")
    author, lines, idx = READINGS[choice]
    return dict(name=choice, author=author, lines=lines, excerpt=lines[idx][:-1])


def select(choices, hours):
    if not isinstance(choices, dict) or set(choices) - set(SCENE_BOOK):
        raise ValueError("诗词须按章节选择")
    selected = {}
    peak = hours.index(max(hours))
    for scene, options in SCENE_BOOK.items():
        if scene in choices and isinstance(choices[scene], dict):
            selected[scene] = _custom_reading(scene, choices[scene])
            continue
        default = options[1] if scene == "hours" and (peak < 6 or peak >= 19) else options[0]
        if scene == "days" and default == selected["cover"]["name"]:
            default = "江南"
        name = choices.get(scene, default)
        if not isinstance(name, str) or name not in options:
            raise ValueError(f"{scene} 请从内置诗目中选一首（{', '.join(options)}），或提供完整古诗对象")
        author, lines, idx = READINGS[name]
        selected[scene] = dict(name=name, author=author, lines=lines, excerpt=lines[idx][:-1])
    return selected
