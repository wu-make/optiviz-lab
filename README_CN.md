# OptiViz-Lab · 可视化交互式算法原理实验室

[![在线体验](https://img.shields.io/badge/在线体验-GitHub_Pages-0ea5e9?style=flat-square)](https://wu-make.github.io/optiviz-lab/)
[![算法覆盖](https://img.shields.io/badge/算法覆盖-17大家族_%2F_20种模式-10b981?style=flat-square)](#-完整算法清单)
[![零安装](https://img.shields.io/badge/运行方式-纯浏览器_WebGL_零后端-f59e0b?style=flat-square)](#-本地开发与自动化验证)
[![MIT License](https://img.shields.io/badge/License-MIT-slate?style=flat-square)](LICENSE)

[English Documentation (README.md)](./README.md) · [**立即打开在线实验室 →**](https://wu-make.github.io/optiviz-lab/)

**OptiViz-Lab** 是一个零安装、纯浏览器运行的主流优化与寻路算法交互式可视化实验室，面向算法初学者、数学建模参赛者、高校教学与科研开发。

它不再只是枯燥的“光点与折线收敛演示”，而是以 **60 FPS 实景仿生/物理演播引擎** 还原每个算法的真实灵感来源——**从蚁巢出发的 28 只六足真实工蚁**沿着路径爬行并分泌金色信息素滴、**带 DNA 染色体剪刀交叉与闪电基因突变显影台的生物遗传演化**、**展翅飞翔的 3D 鸟群 (PSO)**、**摆尾游动的 3D 锦鲤 (AFSA)**、**黄黑条纹振翅蜜蜂 (ABC)**、**吐出上升气泡网的座头鲸 (WOA)**、**头狼 $\alpha\beta\delta$ 围猎狼群 (GWO)**、**飞溅火花的熔融金属退火炉 (SA)**，以及**搭载激光雷达灯束的自动巡检机器人小车**——同时底层依然保持 100% 真实确定性数学内核，支持一键导出 **Python (NumPy) / MATLAB (`.m`)** 可运行源码。

![OptiViz-Lab 3D 粒子群原理可视化](docs/preview.png)

---

## 精选场景直达（点开即玩）

纯前端静态站点，无需安装环境或注册登录，手机与电脑浏览器均可直开：

- **🐜 蚁群经典双桥实验（点击短桥放巨石堵路，看蚁群实时重新开路！）**：[点击体验](https://wu-make.github.io/optiviz-lab/?stage=tsp-2d&algo=aco&tspMap=double-bridge)
- **⚡ 深度学习 3D 四球滚球擂台 (`SGD` vs `Momentum` vs `RMSProp` vs `Adam`)**：[点击体验](https://wu-make.github.io/optiviz-lab/?stage=gradient-3d&algo=adam&surface=ravine)
- **🧬 遗传算法四拍分幕教学 + 实时 DNA 染色体交叉突变台**：[点击体验](https://wu-make.github.io/optiviz-lab/?stage=landscape-3d&algo=ga&landscape=rastrigin&ga4beat=1)
- **🐝 3D 生态舞台 · 黄黑条纹蜜蜂 (ABC) 与开花/凋谢 3D 花朵蜜源**：[点击体验](https://wu-make.github.io/optiviz-lab/?stage=landscape-3d&algo=abc&landscape=rastrigin)
- **🤖 2D 栅格巡检 PK · A\* vs Dijkstra 自动小车同屏破解 U 型陷阱**：[点击体验](https://wu-make.github.io/optiviz-lab/?stage=grid-2d&algo=astar&algoB=dijkstra&arena=1&grid=u-trap)

---

## 实机仿生演播一览

| 蚁群经典双桥实验：蚁巢 ↔ 短桥/长桥 ↔ 方糖（支持巨石堵桥测试） | 深度学习 4 球 3D 滚球擂台：SGD vs Momentum vs RMSProp vs Adam |
| :---: | :---: |
| ![蚁群双桥实验](docs/double_bridge.png) | ![深度学习4球擂台](docs/dl_gradient.png) |

| 遗传算法 (GA)：四拍分幕教学 + 实时 DNA 染色体交叉突变台 | 3D 生态舞台：条纹振翅蜜蜂与开花/凋谢 3D 花朵蜜源 |
| :---: | :---: |
| ![遗传算法生物DNA显影台](docs/ga_bio.png) | ![3D蜂群与花朵蜜源](docs/eco_bees.png) |

| 2D 中国 22 城 TSP：28 只真实六足工蚁爬行并分泌金色信息素 | 2D 栅格分屏 PK：立体障碍墙 + 自动巡检小车 A* (335格) vs Dijkstra (794格) |
| :---: | :---: |
| ![蚁群真实蚂蚁爬行](docs/tsp_aco.png) | ![栅格分屏对比](docs/grid_arena.png) |

---

## 完整算法清单

共实现 **13 个经典算法家族（16 种交互模式）**，全部基于确定性 `SeededRNG` 真实数学内核驱动，支持任意随机种子 100% 复现：

### 舞台一：3D 连续函数地形优化（8 种算法）
内置 5 大标准测试函数：`Rastrigin`（多峰陷阱）、`Ackley`（陡峭深渊）、`Rosenbrock`（狭长香蕉谷）、`Sphere`（单峰基准）、`Schwefel`（强欺骗性远端最优），并支持 **鼠标点击 3D 地形实时挖深坑 / 造山峰**！

| 算法 | 所属类别 | 视口原理解剖叠加层 | 核心特点 |
| :--- | :--- | :--- | :--- |
| **粒子群 (PSO)** | 群体智能 | 0 号粒子三色力矢量箭头：惯性(蓝) + 个体记忆 `pBest`(绿) + 群体最优 `gBest`(金) | 收敛极快、参数极少 |
| **遗传算法 (GA)** | 进化计算 | 金色精英保留 + 粉色变异子代与父代连线显微镜 | 全局稳健，适合离散/混合变量 |
| **模拟退火 (SA)** | 物理启发 | 红→蓝热力光环、试探跳跃线、实时 $P = e^{-\Delta E/T}$ 接受概率 HUD | 单点 O(1) 内存、可跳出局部坑 |
| **人工鱼群 (AFSA)** | 群体智能 | 青色感知视野圈 `Visual` + 实时追尾 / 聚群 / 觅食 / 随机游动状态 | 自带拥挤度因子 $\delta$ 防扎堆早熟 |
| **差分进化 (DE)** | 进化计算 | 实时差分向量 $(x_{r2}-x_{r3})$ 与基向量变异三角形 | 步长自适应缩放，连续优化精度王者 |
| **灰狼优化 (GWO)** | 群体智能 | $\alpha / \beta / \delta$ 三头狼实时包围三角牵引 $\omega$ 狼群 | 几乎零超参，数模竞赛热门 |
| **鲸鱼优化 (WOA)** | 群体智能 | 收缩包围与对数螺旋气泡网捕食轨迹 | 探索与开发自然切换 |
| **人工蜂群 (ABC)** | 群体智能 | 采蜜蜂/观察蜂轮盘赌跟随 + 触发 `limit` 弃源的红色侦察蜂 | 弃源重启机制极擅破解欺骗地形 |

### 舞台二：2D 旅行商路径规划 TSP（4 种算法）
内置 `中国 22 城实景`、`双环陷阱 (24城)`、`五集群分布 (30城)`、`随机分布 (28城)` —— **左键画布随时加城市，右键已有城市删除**。

| 算法 | 核心可视化亮点 | 适用场景 |
| :--- | :--- | :--- |
| **蚁群算法 (ACO)** | 实时金色信息素矩阵热力网 $\tau_{ij}$ 与正反馈收敛 | 路径规划、排班与图组合优化 |
| **遗传算法 (GA-TSP)** | 顺序交叉 (OX) 合法排列重组 + 2-opt 片段倒位解交叉 | 并行全局组合搜索 |
| **模拟退火 (SA-TSP)** | 2-opt 随机边翻转（橙色高亮）+ Metropolis 降温 | 实现极简、单步飞快 |
| **禁忌搜索 (Tabu Search)** | 短期禁忌表锁定近期移动 + 破禁准则刷新最优 | 物流配送 / VRP 工业实战利器 |

### 舞台三：2D 栅格障碍寻路与连续运动规划（4 种算法）
内置 `经典 U 型凹墙陷阱`、`多通道迷宫`、`S 型连续绕障`、`随机障碍群` —— **鼠标拖拽自由画墙/擦墙，拖拽绿 `S` / 红 `G` 实时移位重算**。

| 算法 | 评估公式 | U 型陷阱 (`38×24`) 实测结果 |
| :--- | :--- | :--- |
| **A\* 启发式寻路** | $f(n) = g(n) + w\cdot h(n)$ | 最短路径 `36.21`，仅扩展 **335 格**（比 Dijkstra 节省 **57.8%** 算力） |
| **Dijkstra 最短路** | $f(n) = g(n)$ | 最短路径 `36.21`，水波式扩散 **794 格** |
| **贪心最佳优先 (GBFS)** | $f(n) = h(n)$ | 路径 `39.73`（非最优）—— 一头扎进 U 型凹槽后被迫绕远 |
| **RRT\* 渐近最优采样树** | 连续空间随机树 + 邻域重布线 Rewire | 无需网格，持续重布线拉直路径（机械臂/自动驾驶规划核心） |

---

## 核心特色设计

1. **1 键复现「经典翻车实验室」**：内置 6 个典型调参误区（退火降温过快淬火冻死、PSO 惯性过大过冲震荡、GA 零变异早熟停滞、蚁群挥发过慢死锁劣质环路、GBFS 撞 U 型墙绕远对比 A\*、鱼群视野小于步长瞎撞），点击即可亲眼看到“为什么书上说不能这么调参”。
2. **双算法 PK 擂台**：任意两个同类算法同场竞技，共享完全一致的地形、城市、障碍与随机种子，实时绘制双色收敛曲线与领先指标。
3. **KaTeX 数学原理速查卡 + 实时分步解说**：右侧实时用自然语言解说本步算法决策，并附带清晰排版的核心公式、自然灵感、调参指南与优缺点对比，支持一键中/英文切换。
4. **一键录屏 (`.webm`) + 论文级数据导出 (`.csv` / 高清 `.png`) + 源码导出**：支持在任意 3D/2D 舞台一键录制 5 秒高清演示视频直接贴入 PPT 或短视频；支持导出全过程 `.csv` 收敛数据、2x 高清收敛曲线 `.png`，以及同步当前参数与 Seed 的独立 `.py`（NumPy）或 `.m`（MATLAB）源码。

---

## 本地开发与自动化验证

```bash
git clone https://github.com/wu-make/optiviz-lab.git
cd optiviz-lab
npm install
npm run dev
```

生产构建：

```bash
npm run build
```

运行全算法自动化测试（验证全部 8 个连续算法收敛性与随机种子确定性、4 个 TSP 算法路径优化、4 个栅格寻路算法无碰撞与 A\* 最优性定理，并对全部 16 份导出的 Python 脚本执行 `py_compile` 语法检查与真实运行）：

```bash
node --input-type=module -e "import { createServer } from 'vite'; const s = await createServer({ server: { middlewareMode: true }, appType: 'custom' }); try { await s.ssrLoadModule('/scripts/verify-all.ts'); } finally { await s.close(); }"
```

## 开源协议

基于 [MIT License](./LICENSE) 开源，欢迎 Star、Fork 及用于课程演示或数学建模学习。
