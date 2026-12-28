# 第三方资产与参考说明

## 用户提供的 3D 资产

- `assets/models/high_*.glb`、`assets/models/low_*.glb`：由 Issue 附件提供（混元 3D 生成）。原始 GLB 不入库；本项目仅提交预处理后的轻量运行时资产 `assets/croissant.*`。

## 参考项目（仅参考思路，未复制代码或品牌素材）

- `https://github.com/AhoStudio/cuipi-nienie` — PolyForm Noncommercial License 1.0.0；参考了 XPBD 软体笼、LBS 蒙皮、薄膜包装的架构思路。
- `https://github.com/Lone3m-tech/prism-holo-pack` — MIT；仅参考卡包包装/全息视觉效果思路，未使用其品牌图片或 GPL-3.0 代码。
- `https://cnb.cool/v5.0/blender-anyimage`、`https://cnb.cool/kfc50/idol--image-to-3d-model/-/issues/39` — 3D 资产生成链路参考。
- `https://b23.tv/zjAmLD3`、`https://hgrp.pages.dev` — 自研 vanilla TypeScript WebGPU 渲染路线参考。

## 论文

调研归档见 `research/papers.json`、`research/papers.md`、`research/selected_papers.json`；筛选与经典论文补全脚本见 `research/harvest.py`、`research/canon.py`。具体实现遵循常规 PBD/XPBD、LBS、GGX、thin-film interference 与 SSS 近似公式。

## 运行依赖

- 浏览器：支持 WebGL2 的 Chrome / Edge。
- 无 npm 运行时依赖；`puppeteer-core` 仅用于本地自动化截图验证，不计入工程依赖。
