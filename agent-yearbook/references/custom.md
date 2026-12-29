# 自由创作模式

适用于指定库外诗词、要求完全自绘或修改既有分镜源码。原有五份输入及装订命令继续可用。已有年报只改用户指定的部分。

1. 用入口里的 `plan` 生成精简证据表，依据 [脚本约定](content-director.md) 写 `script.json`。计量以 [sources.md](sources.md) 为准。消息、会话、状态和共现词分开表述。
2. 按 [诗画基点](aesthetic-seed.md) 制作内部 `aesthetic-seed.html`，复用所选诗句及色盘。需要配色或形状算法时查 [配色](poster-design-system.md) 和 [算法](poster-algorithms.md)。
3. 按 [画面接口](visual-director.md) 编写 `scenes.html`、`scenes.css`、`scenes.js`。必要时参考 [叙事](visual-dramaturgy.md) 和 [转场](cinematography.md)。脚本条数、顺序和 DOM 对齐，按一幕一件事排字。避免在画布上再写正文。
4. 以入口中的变量装订。

```sh
python3 "$Y" assemble --brief "$B" --script "$OUT/script.json" \
  --seed "$OUT/aesthetic-seed.html" --scenes-html "$OUT/scenes.html" \
  --scenes-css "$OUT/scenes.css" --scenes-js "$OUT/scenes.js" --out "$OUT/年报.html"
```

实际检查各幕正反面和交互。`proof.py` 只对默认流程执行完整交互测试。自由稿须单独验证自定义元素和海报。仅将单文件 HTML 和所需海报交给读者。
