# 自绘模式的诗画基点

仅用于 `assemble`。常规 `plan` 与 `publish` 已包含构图和插画。若有短稿、指定诗或用户给定的画稿，沿用它们。

`$OUT/aesthetic-seed.html` 是整份年报的**美学与设计语言出发点**。它在写文案和渲染年报之前独立完成，只留在内部工作目录 `$OUT/`，不嵌入成品，也不发给最终读者。

本阶段直接遵循 **`neo-orientalism-poster`（新东方主义 / 文人现代主义数字诗学海报）** 创作体系：先从一首积极向上的传世古诗词出发，完成一幅博物馆级 3:4 交互动态海报，再用它的视角、三色、观念几何原语与物理算法长出整份年报。

---

## 1. 随机抽取积极向上的古诗词

尚未定诗时，从 150 首内置诗词中随机抽取一首，避开最近用过的诗目。

```sh
python3 "$Y" inspire --exclude "上一次用过的诗名"
```

用户指定了某句诗时，以用户指定的那句为准。**绝不继承任何固定默认母题**（无论是鱼、莲、荷叶，还是纸鸢、风眼、点描云）：每首诗都必须从它自己的意象、视角和物理规律重新出发。

---

## 2. 四步诗意转译（遵循 `neo-orientalism-poster` 体系）

若当前环境已安装 `neo-orientalism-poster` Skill，可直接参考其 `examples/` 与方法论；同时本 Skill 已内置完整离线参考，务必先读两份设计文档再写代码：

- **色彩、六大视角与排版规范** → 见 [poster-design-system.md](poster-design-system.md)
- **六套 p5.js 物理算法与空间网格骨架** → 见 [poster-algorithms.md](poster-algorithms.md)

动笔前在内部完成以下 4 项转译（不必写成独立报告，直接体现进代码与隐藏 manifest）：

1. **视角与留白（Perspective & Composition）**：从 6 大中国画视角原型中选出最贴合本诗的一种——*俯视散点*、*平远大留白*、*高远上下呼应*、*镜面无界对称*、*平远斜枝*、*仰视长空*——规划 **30%–45% 连续安静留白**（尤其左上主标题区）。
2. **静 / 动意象拆解（Static Field vs. Dynamic Protagonist）**：将诗意拆为「静 / 场域元素」（松针、溪石、枯枝、垂柳、星河、秋水、山脊等）与「动 / 灵性主角」（清泉、孤鹜、轻舟、早莺、归鸟、流萤、清风、纸鸢等），全部抽象为扁平、半透明、带柔光晕的极简几何原语，**严禁具象写实或贴纸剪贴画**。
3. **东方三色体系（Eastern Tri-Color Palette）**：匹配 1 种低饱和纸底（温润宣纸、霜白、雨霁青瓷，或磁青/深湖夜宣）＋ 1 种高辨识度主意象色（半透明叠印层次）＋ 1 种克制的点睛主角色（`<10%` 面积，用于主角或触发态）。
4. **有机动效与诗意交互（Organic Motion & Trigger Feedback）**：
   - 环境呼吸：用 `p.noise(x, y, t)` 驱动自然起伏、水纹、星闪或微风；
   - 主体运动：按意象特性从 [poster-algorithms.md](poster-algorithms.md) 选用匹配算法（Boids 群集、障碍绕流、弹簧阻尼、实时波纹倒影、多节风带或噪声流场）；
   - 触发反馈：用 `SpatialGrid` 或邻域检测，让动态主角经过静态场域时产生诗意变化（拨开、点亮、绽放、起涟漪、荡波纹），同时支持**鼠标移动引导**与**鼠标点击触发**。

---

## 3. 从离线海报骨架起步

可用命令直接生成已内联离线 `p5.min.js` 的 3:4 博物馆级海报骨架（改写自 `neo-orientalism-poster/resources/poster-shell.html`），再往其中填入本次诗意排版与 `p5.js` 算法：

```sh
python3 "$Y" seed-shell --out "$OUT/aesthetic-seed.html"
```

结构要点：
- **深色画廊展台 ＋ 3:4 纸面海报**（`width: min(92vw, 600px)`，`600 × 800` 逻辑画布 + `p.pixelDensity(2)`）；
- **顶部极简工具栏**：`暂停 / 继续`、贴合本诗的专属触发按钮（如「松风拂月」「长风送霞」「惊梦推舟」「骤雪催梅」）、`重塑意境`、`保存当前帧 PNG`（合成纸底与画布导出）；
- **双层虚实结构**：底层 `z-index: 1` 瑞士—东方双语九宫格微排版 ＋ 极细宋体中文主标题；上层 `z-index: 2` 透明 `p5.js` 画布（每帧 `p.clear()`），让生成图形自然穿梭、轻遮文字；
- **纯离线与无障碍**：只使用本地内联 `p5.min.js`，不引用任何外部 CDN 或网络字体；`prefers-reduced-motion` 下渲染完整静态构图后 `p.noLoop()`。

---

## 4. 隐藏交接 Manifest（`yearbook-seed`）

在 `<body>` 末尾保留一段不展示的 JSON，供后续 `script.json`、`scenes.css`、`scenes.js` 承接。**校验只强制 `schema`、`story.subject.name` 与 `visual` 对象存在**，其余字段均为可选灵感记录：

```html
<script id="yearbook-seed" type="application/json">
{
  "schema": "agent-yearbook-seed/v1",
  "story": {
    "background": "故事发生的环境",
    "emotion": "整卷的情绪温度",
    "thesis": "这一年真正发生了什么",
    "subject": {
      "name": "本次写意主象",
      "symbolism": "它为什么能当这一年的主象",
      "motion": "它在画面中如何运动"
    },
    "object": {"name": "主体面对的年度客体", "role": "它在故事里的作用"},
    "arc": [
      {"id": "opening", "scene": "开场", "emotion": "情绪", "action": "动作"},
      {"id": "tension", "scene": "张力", "emotion": "情绪", "action": "动作"},
      {"id": "turn", "scene": "转折", "emotion": "情绪", "action": "动作"},
      {"id": "return", "scene": "回信", "emotion": "情绪", "action": "动作"}
    ]
  },
  "visual": {
    "perspectiveArchetype": "如：高远上下呼应 / 镜面无界对称 / 俯视散点",
    "algorithmFamily": "如：障碍流体绕流 + 弹簧阻尼 / 实时水面镜像 + Perlin流场",
    "viewpoint": "中国画视角 + 留白区 + 密集区",
    "negativeSpace": "连续留白的具体位置与比例（30%–45%）",
    "geometry": "静/场域原语 + 动/灵性原语（扁平半透明柔晕几何，严禁写实）",
    "palette": "纸底 + 主意象色 + 点睛色（占比低于一成，避免在 JSON 文本中使用尖括号）",
    "motion": "p.noise 环境呼吸 + 主体运动算法 + 空间网格碰撞后的诗意变化",
    "concreteSubjects": ["本次写意主象"],
    "cursorSubject": "本次写意主象",
    "interaction": {
      "cursor": "本次写意主象",
      "feedback": "指针移动与点击分别触发什么诗意反馈"
    }
  }
}
</script>
```

---

## 5. 反模板与完成度自检

- [ ] 抽到了新的积极古诗，未复用上一份年报的母题、构图或色盘（无固定莲池/纸鸢套路）。
- [ ] 全图保留 **30%–45% 连续呼吸留白**，主标题周围安静通透；文字全部紧扣本诗，无占位符残留。
- [ ] `p5.js` 画布透明（`p.clear()`），动态图形与底层瑞士双语排版真正虚实叠印。
- [ ] 全部采用柔光晕叠印的观念几何原语，有真实的视觉重量与主次层次，无具象剪贴画。
- [ ] 选用的视角原型与物理算法贴合诗意，含 `p.noise`、邻域碰撞或流体/镜像物理、鼠标移动与点击双交互。
- [ ] 离线直接打开无网络请求、无控制台报错；`prefers-reduced-motion` 下呈完整静帧；只留在 `$OUT/`，不发给用户。
