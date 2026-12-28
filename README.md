# 啊捏 · Squish Lab

网页端「捏胶玩具」原型：白色影棚 + 独立塑料袋 + 牛角包实体 + XPBD 软体形变 + 高模烘焙 PBR 贴图 + 材质预设。

塑料袋是包围物体的独立袋体网格（带褶皱、封口与乳白雾面），不是贴在牛角包表面的透明膜；牛角包本体保持不透明。

## 运行

```sh
python3 -m http.server 8765
```

打开 http://127.0.0.1:8765/ 。左键拖拽压捏，右键旋转视角，滚轮缩放；下方切换材质、塑料外包装与粘液夹心、粘液量与裂纹/损伤。

## 资产与管线

- 混元 3D 高模 `1,999,936` 面 / 低模 `64,184` 面。低模作为渲染表面，高模提取 2048 PBR 贴图并压缩为 1024 WebP。
- 低模清理后 `32,093` 顶点、`64,184` 三角面；`2,807` 物理笼节点、`39,010` XPBD 距离约束、4 就近蒙皮权重。
- 每帧：XPBD 笼求解（隔帧 30Hz）→ 4-bone LBS 顶点位移 → 独立塑料袋顶点跟随 → 两 pass 渲染（不透明本体 + 袋体雾面折射）。
- 高模拓扑有大量开放壳与 UV seam 重复顶点，不能直接做实时碰撞，详见 `assets/croissant.json` 的 `topologyNote`。

## 渲染

原生 WebGL2 + GLSL：GGX 高光、解析 studio softbox IBL、wrap diffuse / SSS 近似、micro shadowing、薄膜干涉、屏幕空间折射、应力裂纹、ACES 色调映射。

本仓库是 **WebGL2 网页原型**，不是 UE5 工程；UE5/Chaos/路径追踪迁移路径见 `docs/RESEARCH.md`。

## 构建工具

`tools_prepare.py`（低模清理/中心化/归一化）、`tools_uv.py`（圆柱展开）、`tools_cage.py` 与 `tools_cage_prune.py`（笼与蒙皮权重）用于从原始 GLB 生成 `assets/croissant.*`。

## 许可与参考

见 `THIRD_PARTY_NOTICES.md` 与 `docs/RESEARCH.md`。
