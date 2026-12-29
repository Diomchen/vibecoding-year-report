# 自绘模式的绘制与交互接口

仅供 `assemble`。若用 `publish`，改短稿即可。自绘稿需要一份独立分镜，优先从诗句选一个能延续到终章的动作。用人物细节决定每幕排什么，画面的方向和疏密跟着事件变。

## 舞台

写 `scenes.html`，按 `script.json` 的顺序放置直接子节点 `<section class="scene" data-scene="同一个id">`。每个 id 只出现一次。内页用 `data-mood="night"` 切换明暗。首幕给开卷按钮 `id="start"`。终章提供 `data-open-share` 和 `data-go="0"`。将事实放在可读文本层，画布仅承接图形、显隐和位置反馈。使用原生按钮，鼠标、手指和键盘都有对应动作。

- `scenes.css` 在内置样式之后装入。用 `--serif` 排标题与短句，`--sans` 排正文，`--latin` 只排有字形的数字。百分号和斜线等单位放进独立的 `small.unit`。纸上文字和暗场文字都要清晰。正文以 17–22 像素为起点，小屏实测后调整。
- `#pool` 是静态版画和动态场景。`#glow` 只留给跨幕的领航标记。用 `Mineral.anchorOf(selector, fallback)` 获取当前幕中锚点的中心。给正文留出位置，横屏避开首尾刻度。移动端按实测内容高度重排。检查最长标题、最长补句、翻面和减动状态。
- 构图可以用远景到俯视、疏到密、暖到冷的变化。保留足够纸色，让同一组主色在封面、内页与海报互相呼应。可用弧线、光点、叠印的山体或扇骨表达方向。对比数据时标明单位，让形状与读数共用坐标。

## 离线脚本

`scenes.js` 在内置 p5、Mineral、Theatre 之后装入。用 `const StoryVisuals = …` 定义对象并返回下面三个方法。禁止联网、动态载入代码、内联事件属性和额外脚本标签。先看 `assets/mineral.js` 与 `assets/theatre.js` 的实参。片段是接口示意，自行实现绘制函数。

1. `mount(pool, motion, modal, D, glow)` 建立 `new p5(p => …)` 和 `Mineral.createLeadLayer(glow)`。setup 使用传入的 pool 作为画布，设置像素密度，调用 `lead.resize(pool)`。窗口改变时重新排版和重建缓存。静态版用 `Mineral.drawSculptedPlane`、`drawVolumetricMass` 或 `createGemStamps` 之一表现质地。每个场景都要能单独定位。
2. mount 返回 `{enter, pointer, leave}`。进入 `enter(id, index, dir)` 时切换场景、清除临时预览并返回本次镜头名。首次进入时方向是 0。鼠标移动触发 `pointer(x, y, false, id)`，轻点松手时第三参为 true。将悬停读数和点选读数分开保存。移出或窗口失焦时由 `leave()` 恢复已选值。勿将上下翻页误作点击。对可切换数据提供等效按钮。
3. `renderCard(out, withStats, brushPoints, persona, D)` 在 1080×1620 的 out 上重画海报。装订后 `persona` 等于 `D.script.persona`，其 `stats` 已解析为 `[[数字, 单位], …]`。只在 withStats 为真时绘制统计。不要印上侧写、私信或调试信息。`paintBrush(ctx, pts)` 负责画用户的笔迹，也要处理只有一个点的情况。两种统计状态分别缓存无笔迹的底图，清除后应还原原图。

```js
const lead = Mineral.createLeadLayer(glow);
const camera = Mineral.createCameraTransition();
// 在 enter 内，先记录旧画面。cut 的锚点来自新旧两幕的真实坐标。
if (dir && !motion.matches) camera.capture(pool, { ...cut, dir, fromPaper, toPaper });
// 在 draw 内推进转场，dt 按秒。绘制当前场景的同时更新焦点。
Mineral.smoothCtx(ctx);
if (!motion.matches) camera.step(dt);
camera.render(ctx, width, height, c => { target = drawScene(c, id, dt); });
lead.step(target, dt, motion.matches, drawLead);
```

在减动模式中停止持续帧循环、镜头和装饰性运动。点击、键盘、尺寸变化时直接绘制最终帧。离开减动模式后恢复动画。打开分享窗口时避免让光标影响背后的场景。

## 检查顺序

按 [装订命令](custom.md) 出版。确认页面数量、顺序、动作与剧本一致，再实际试一遍前进、后退、连续跳幕、移出还原和触屏。检查 1440×900、390×844 和短横屏的首尾、每幕点击前后和切换中段。关闭统计后核对导出图片，再画一笔和清除，确认底图复原。
