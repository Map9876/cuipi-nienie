# 啊捏 · Squish Lab

# 啊捏 · Squish Lab

网页端「电子脆皮捏捏乐」原型：暖色纸面影棚 + 6 款独立造型物品 + 独立透明褶皱袋 + XPBD 软体形变 + 裂纹夹心。

- 流心咸鸭蛋、海盐薄巧、黄油菠萝包、爆浆荷包蛋、黑巧甜甜圈、黄油牛角包：每款都有独立几何、表面纹理、脆壳裂纹与夹心颜色。
- 黄油牛角包使用真实低模 `assets/croissant_front.bin` 与烘焙贴图 `assets/croissant_0.webp` 采样顶点色，保留层次酥皮。
- 塑料袋是包围物体的独立袋体网格（带褶皱、封口与透明雾面），不是贴在物体表面的透明膜。

## 运行

```sh
python3 -m http.server 8765
```

打开 http://127.0.0.1:8765/ 。左键拖拽压捏，右键旋转视角，滚轮缩放；下方切换物品、透明袋开关、夹心开关与重捏。

## 资产与管线

- 混元 3D 高模 `1,999,936` 面 / 低模 `64,184` 面。低模作为渲染表面，高模提取 2048 PBR 贴图并压缩为 1024 WebP。
- 低模清理后 `32,093` 顶点、`64,184` 三角面；`2,807` 物理笼节点、`39,010` XPBD 距离约束、4 就近蒙皮权重。
- 每帧：拓扑粗化笼 XPBD（网格边 + 二面角弯曲 + 体积守恒 + 塑性屈服）→ 4-bone LBS 顶点位移与实时法线重算 → 塑料袋跟随 → 两 pass 渲染（不透明本体 + 袋体雾面折射）。
- 裂纹与夹心由实时拓扑应变驱动：压捏处的局部形变决定裂纹位置和夹心露出，不再用中心放大的圆形遮罩。
- 高模拓扑有大量开放壳与 UV seam 重复顶点，不能直接做实时碰撞，详见 `assets/croissant.json` 的 `topologyNote`。

## 渲染

原生 WebGL2 + GLSL：GGX 高光、解析 studio softbox IBL、wrap diffuse / SSS 近似、micro shadowing、薄膜干涉、屏幕空间折射、应力裂纹、ACES 色调映射。

本仓库是 **WebGL2 网页原型**，不是 UE5 工程；UE5/Chaos/路径追踪迁移路径见 `docs/RESEARCH.md`。

## 构建工具

`tools_prepare.py`（低模清理/中心化/归一化）、`tools_uv.py`（圆柱展开）、`tools_cage.py` 与 `tools_cage_prune.py`（笼与蒙皮权重）用于从原始 GLB 生成 `assets/croissant.*`。

## 许可与参考

见 `THIRD_PARTY_NOTICES.md` 与 `docs/RESEARCH.md`。
