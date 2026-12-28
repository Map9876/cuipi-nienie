# 啊捏 · Squish Lab

## 在线体验与仓库

- **CNB 仓库（主仓）**：https://cnb.cool/kfc50/nienie
- **GitHub Pages（实时预览）**：https://map9876.github.io/cuipi-nienie/
- **GitHub 镜像仓库**：https://github.com/Map9876/cuipi-nienie

CNB `main` 每次推送都会由 `.cnb.yml` 自动同步到 GitHub 的 `main` 与 `gh-pages` 分支，Pages 站点实时更新。同步配置同时保存在 `gh` 分支，凭据通过 `imports` 从 `kfc50/key` 的 `envs.yml` 注入 `GIT_PASSWORD`。

网页端「捏胶玩具」原型：塑料袋/薄膜外包装 + 粘液夹心 + XPBD 软体形变 + 高模烘焙 PBR 贴图 + 材质预设。

## 运行

```sh
python3 -m http.server 8765
```

打开 http://127.0.0.1:8765/ 。左键拖拽压捏，右键旋转视角，滚轮缩放；下方切换材质、塑料外包装与粘液夹心、粘液量与裂纹/损伤。

## 资产与管线

- 混元 3D 高模 `1,999,936` 面 / 低模 `64,184` 面。低模作为渲染表面，高模提取 2048 PBR 贴图并压缩为 1024 WebP。
- 低模清理后 `32,093` 顶点、`64,184` 三角面；`2,807` 物理笼节点、`39,010` XPBD 距离约束、4 就近蒙皮权重。
- 每帧：XPBD 笼求解 → 4-bone LBS 蒙皮 → 重算平滑法线 → 外扩薄膜袋 → 两 pass 渲染（opaque + 屏幕空间折射/透明层）。
- 高模拓扑有大量开放壳与 UV seam 重复顶点，不能直接做实时碰撞，详见 `assets/croissant.json` 的 `topologyNote`。

## 渲染

原生 WebGL2 + GLSL：GGX 高光、解析 studio softbox IBL、wrap diffuse / SSS 近似、micro shadowing、薄膜干涉、屏幕空间折射、应力裂纹、ACES 色调映射。

本仓库是 **WebGL2 网页原型**，不是 UE5 工程；UE5/Chaos/路径追踪迁移路径见 `docs/RESEARCH.md`。

## 构建工具

`tools_prepare.py`（低模清理/中心化/归一化）、`tools_uv.py`（圆柱展开）、`tools_cage.py` 与 `tools_cage_prune.py`（笼与蒙皮权重）用于从原始 GLB 生成 `assets/croissant.*`。

## 许可与参考

见 `THIRD_PARTY_NOTICES.md` 与 `docs/RESEARCH.md`。
