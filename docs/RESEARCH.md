# 调研与技术路线

## 论文检索

按 Issue 提供的 OpenAlex / arXiv / DBLP / Crossref / Scopus 接口批量检索，原始命中 4386 篇，合并经典论文去重后 4496 篇；下载 60 份 PDF（约 254MB，不入库）。

归档文件：
- `research/papers_all.json` / `research/papers.json` / `research/papers.md`
- `research/selected_papers.json` / `research/todo_pdfs.json`
- `research/harvest.py` / `research/canon.py`

按主题分层：
1. **软体与 XPBD**：Müller et al. PBD、Macklin et al. XPBD、位置约束与 Compliance 参数化、体积/形变保持。
2. **蒙皮与降维**：LBS / DQS、表面笼驱动高分辨率网格、法线与切线重算。
3. **真实感材质**：GGX / Smith / Schlick、thin-film interference（Belcour & Barla）、wrap diffuse / SSS、Specular Occlusion、Micro Shadowing。
4. **包装与折射**：屏幕空间折射、薄膜塑料光泽、皱褶法线与疲劳发白。
5. **引擎迁移**：Chaos 软体/布料、UE5 Substrate、Lumen、Path Tracing 与 Nanite。

## 拓扑测量

| 资产 | 顶点 | 三角面 | 边界边 | 连通分量 | 说明 |
|---|---:|---:|---:|---:|---|
| 高模 GLB | 1,031,559 | 1,999,936 | 63,008 | 87 | UV seam 重复顶点 + 多开放壳，不适合实时碰撞 |
| 低模 GLB | 34,483 | 64,184 | 0（焊接后 4 条非流形边） | 3 | 取最大连通分量 64,180 面并清理退化面 |

处理：移除小碎片、退化面、中心化/归一化；LBS 重建误差 mean `0.00471`、p99 `0.01099`。

## 当前实现边界

- 已实现：WebGL2 实时原型、XPBD 软体笼、薄膜包装、粘液夹心、屏幕空间折射、裂纹/损伤、4 个材质预设、Web Audio 合成音效。
- 未实现：UE5 工程、Chaos 软体、真实多物体独立内部网格（当前共享同一牛角包几何）、真实断裂分离、TAA/超采样、真正路径追踪与高模直接碰撞。

## 若迁移到 UE5

- 用 Chaos Cloth/Soft Body 或自研 XPBD 插件驱动 2,807 节点笼；高分辨率渲染网格经 LBS 蒙皮。
- 塑料袋用 Chaos Cloth + 薄膜材质（Substrate Thin Translucent / Clear Coat + Thin Film），并接入 Lumen 反射/折射。
- 内部填充用体积/粒子或双层网格 + 吸收/散射材质；裂纹用 Stress/Fracture 数据驱动材质与几何断裂。
- 用 Movie Render Queue + Path Tracer 出离线对照；交互版用 TSR + Lumen + Substrate 近似。

## 论文归档索引

完整去重结果（4496 篇）约 7MB，作为本地调研产物保留在工作区但不入库；仓库内保留检索脚本 `harvest.py`、`canon.py` 与本报告中的主题分层结论，便于复现检索。
