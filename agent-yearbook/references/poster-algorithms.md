# 新东方主义 p5.js 动态算法与物理原语（源自 `neo-orientalism-poster`）

本文件收录 6 套经过验证的高表现力 `p5.js` 算法原语，用于 `$OUT/aesthetic-seed.html` 的生成艺术实现，并可直接延续至 `$OUT/scenes.js` 的 7–9 幕年报舞台。按所选古诗意象择优组合，**切忌每首诗都套用同一套粒子运动**。

---

## 1. 空间哈希网格（`SpatialGrid`）

用于 `O(1)` 均摊复杂度的局部邻域碰撞检测，让动态主角（飞鸟、清风、流萤、孤舟、溪流、纸鸢）与上百个静态场域节点（松针、梅苞、柳芽、星辰、波点、春泥）即时发生诗意触发：

```js
class SpatialGrid {
  constructor(cellSize = 48) {
    this.cellSize = Math.max(16, cellSize);
    this.cells = new Map();
  }
  _key(cx, cy) { return `${cx},${cy}`; }
  clear() { this.cells.clear(); }
  insert(item) {
    const key = this._key(Math.floor(item.x / this.cellSize), Math.floor(item.y / this.cellSize));
    let bucket = this.cells.get(key);
    if (!bucket) { bucket = []; this.cells.set(key, bucket); }
    bucket.push(item);
  }
  query(x, y, radius) {
    const out = [];
    const minCx = Math.floor((x - radius) / this.cellSize), maxCx = Math.floor((x + radius) / this.cellSize);
    const minCy = Math.floor((y - radius) / this.cellSize), maxCy = Math.floor((y + radius) / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = this.cells.get(this._key(cx, cy));
        if (bucket) for (let i = 0; i < bucket.length; i++) out.push(bucket[i]);
      }
    }
    return out;
  }
}
```

---

## 2. 弹簧阻尼呼吸场节点（物理拨开与柔韧回位）

让星辰、梅苞、柳芽、花簇、云点既有 `p.noise` 驱动的有机微呼吸，又能被主角或鼠标轻轻推开/点亮，再柔韧地荡回原位：

```js
update(t) {
  const nX = p.noise(this.homeX * 0.005, this.homeY * 0.005, t * 0.5);
  const nY = p.noise(this.homeX * 0.005 + 31.7, this.homeY * 0.005 + 17.3, t * 0.5);
  const targetX = this.homeX + (nX - 0.5) * 22;
  const targetY = this.homeY + (nY - 0.5) * 22;

  this.vx += (targetX - this.x) * 0.045;
  this.vy += (targetY - this.y) * 0.045;
  this.vx *= 0.86;
  this.vy *= 0.86;
  this.x += this.vx;
  this.y += this.vy;
}
```

---

## 3. 灵动 Boids 群集（正弦冲刺 ＋ 摆尾/振翅 ＋ 渐隐尾迹）

适合飞莺、归鸟、孤鹤、流萤、群鱼等灵性群集。在标准 Reynolds 分离 / 对齐 / 凝聚之外，叠加三处决定生命感的细节：
- 柔和柏林噪声环境流场：`p5.Vector.fromAngle(p.noise(x * 0.004, y * 0.004, t * 0.4) * p.TWO_PI * 2)`；
- 柔和边界转向力（绝不硬反弹）；
- 正弦速度脉冲（`surge = 1 + 0.22 * Math.sin(t * 3.2 + phase)`）与垂直摆动/振翅，配合二次衰减尾迹 `alpha = ratio * ratio`。

---

## 4. 障碍流体绕流（清泉石上流 / 风绕墨岩）

适合溪流、瀑布、烟雨、穿过林石或山峰的气流粒子：

```js
for (const st of stones) {
  const dx = this.x - st.x;
  const dy = this.y - st.y;
  const dist = Math.hypot(dx, dy) || 1;
  const safeR = st.radius + 14;
  if (dist < safeR) {
    const overlap = (safeR - dist) / safeR;
    desiredVx += (dx / dist) * overlap * 4.5;
    desiredVy += (dy / dist) * overlap * 5.2;
  }
}
```

---

## 5. 实时波纹水面镜像（水天一色 / 渔火倒影）

适合「落霞与孤鹜齐飞，秋水共长天一色」「海上明月共潮生」「江枫渔火」等水天对称意象：
- 以 `horizonY`（约 `0.55 H`）为轴计算镜像纵坐标：`ry = horizonY + (horizonY - y) * 0.88`；
- 用柏林噪声施加水平波纹错位：`shift = (p.noise(seed, ry * 0.03, t * 1.0) - 0.5) * (14 + dy * 0.12)`；
- 将倒影纵向压缩为 `0.4–0.78×`，透明度衰减至天上本体的 `45%–55%`。

---

## 6. 东方清风物理引擎（`Wind` —— 旋度噪声 × 行进阵风 × Verlet 柔丝 × 落瓣空气动力学）

古诗里极高频出现风（清风拂柳、落花随风、春风纸鸢、苇草轻摇、云卷云舒、细雨斜织）。**严禁用单一频率 `sin(t * 2)` 机械来回摆动，也严禁速度过快导致画面焦躁**！剧场外壳已内置全局 `Wind` 引擎（位于 `assets/mineral.js`），直接调用即可获得**丝绸般轻柔、永不机械循环**的东方风场：

1. **无散度 2D 旋度噪声（Curl Noise）＋ 间歇行进阵风场（`Wind.createField`）**：
   - 风不是恒定吹的，而是「**起微风 → 阵风波前自左向右拂过画面 → 缓缓归于宁静 → 隔 8–18 秒换一缕角度再起**」的非周期呼吸。
   - 指针滑过时调用 `field.stir(x, y, vx, vy)`，在风场里留下会缓缓消散的柔和涡流尾迹：
   ```js
   const wind = Wind.createField({ angle: -0.14, strength: 10, gustStrength: 22, curlStrength: 14, waveSpeed: 46 });
   // 每帧推进：wind.step(dt);
   // 任意点采样风速与当前阵风强度 [vx, vy, gust]：const [wx, wy, gust] = wind.sample(x, y, t);
   ```
2. **耦合 Verlet 柔性丝绦（`Wind.createFilament`）**：
   - 适合柳丝、竹梢、苇草、风筝长尾、篆烟、流光丝带。根部沉稳、梢部柔顺（二次弯曲权重 $u^2$），阵风波前掠过时产生真实的先后相位差与轻柔回荡，彻底告别僵硬直线：
   ```js
   const silk = Wind.createFilament(rootX, rootY, 12, 16, { restAngle: Math.PI * 0.5, stiffness: 0.05, damping: 0.92, drag: 0.2 });
   // 每帧更新：const pts = silk.update(wind, t, dt); // 返回 [{x, y}, ...] 用二次贝塞尔绘制极细墨丝
   ```
3. **空气动力学轻飘粒子（`Wind.stepDrifter`）**：
   - 适合落花、飞絮、松粉、雪片、微尘、流萤：轻重力 ＋ 旋度微风 ＋ 非周期侧向滑翔升力 ＋ 慢速限幅（`maxSpeed: 18–32 px/s`），在风歇时缓缓悬停、风起时轻盈滑行，绝不原地转死圈：
   ```js
   Wind.stepDrifter(petal, wind, t, dt, { w: W, h: H, pad: 36 });
   ```
4. **轻柔慢节奏铁律（Silk-Slow Tempo）**：
   - 粒子移动速度严格控制在 **8–30 px/s**，呼吸频率控制在 **0.35–0.9 rad/s**（7–18 秒一次完整吐纳），光点跟随阻尼用 `1 - Math.exp(-dt * 2.2)` 丝滑滑行；
   - **禁止**高频振翅（如 `wing += dt * 9`）、机械节拍器（如每 1.3 秒必放一次波纹）与单频正弦死循环——让画面像宣纸上缓慢洇开的一口气，越看越松弛、越灵动。

---

## 7. 在年报 `scenes.js` 中直接绑定 `#pool` 画布的离线 p5.js 骨架

将前置海报的 `p5.js` 物理代码带入年报 `scenes.js` 时，务必把现有 `#pool` 画布作为第 4 参数传给 `createCanvas`，并由统一同步循环托管 `redraw()`（确保诗笺截图、`prefers-reduced-motion` 静帧冻结和弹层节能全部成立）：

```js
const p5Inst = new p5((p) => {
  p.setup = () => {
    p.pixelDensity(dpr);
    p.createCanvas(W, H, p.P2D, pool); // 直接绘制在 #pool，不额外创建第二个 canvas
    p.noLoop();                        // 由 requestAnimationFrame 统一调度，reduced-motion 下完全静止
    initWorld(p);
  };
  p.draw = () => {
    p.clear();
    renderActiveScene(p, currentDt);
  };
});
```
