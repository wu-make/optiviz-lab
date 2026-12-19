import type { AnyAlgoId, FailurePreset, Language, ParamSpec, StageId } from './types';

export interface AlgoSpec {
  id: AnyAlgoId;
  stage: StageId;
  shortName: string;
  name: Record<Language, string>;
  family: Record<Language, string>;
  tagline: Record<Language, string>;
  inspiration: Record<Language, string>;
  formulaLatex: string;
  params: ParamSpec[];
  tuningTip: Record<Language, string>;
  pros: Record<Language, string>;
  cons: Record<Language, string>;
}

export const ALGO_SPECS: Record<AnyAlgoId, AlgoSpec> = {
  // ===== Stage 1: 3D Continuous Landscape Optimization (8 Algorithms) =====
  pso: {
    id: 'pso',
    stage: 'landscape-3d',
    shortName: 'PSO',
    name: { zh: '粒子群算法 (PSO)', en: 'Particle Swarm (PSO)' },
    family: { zh: '群体智能', en: 'Swarm Intelligence' },
    tagline: {
      zh: '每只鸟同时受「惯性 + 自己历史最优 + 全群最优」三股力牵引飞行',
      en: 'Each particle flies under Inertia + personal pBest + global gBest forces',
    },
    inspiration: {
      zh: '受鸟群觅食启发（Kennedy & Eberhart, 1995）。粒子记住自己去过最低的山谷 pBest，也听从全群发现的最低谷 gBest，通过速度矢量叠加快速俯冲收敛。',
      en: 'Inspired by bird flocking (Kennedy & Eberhart, 1995). Each particle balances its own momentum, personal memory pBest, and swarm leader gBest.',
    },
    formulaLatex: 'v_i^{t+1} = w v_i^t + c_1 r_1 (p_i - x_i^t) + c_2 r_2 (g - x_i^t)',
    params: [
      { key: 'popSize', label: { zh: '粒子数量', en: 'Swarm Size' }, min: 10, max: 80, step: 2, defaultValue: 32, hint: { zh: '粒子越多覆盖越广，但每代计算量越大', en: 'More particles improve coverage at higher NFE cost' } },
      { key: 'w', label: { zh: '惯性权重 w', en: 'Inertia w' }, min: 0.2, max: 1.25, step: 0.02, defaultValue: 0.72, hint: { zh: 'w > 1 会发散震荡；0.4~0.8 平衡全局探索与局部收敛', en: 'w > 1 causes divergence; 0.4–0.8 balances exploration/exploitation' } },
      { key: 'c1', label: { zh: '个体认知 c₁', en: 'Cognitive c₁' }, min: 0, max: 3.0, step: 0.1, defaultValue: 1.5, hint: { zh: '越大越相信自己历史最优 pBest', en: 'Pull strength toward personal best pBest' } },
      { key: 'c2', label: { zh: '社会协同 c₂', en: 'Social c₂' }, min: 0, max: 3.0, step: 0.1, defaultValue: 1.5, hint: { zh: '越大全群越快向 gBest 聚拢（过大易早熟）', en: 'Pull strength toward swarm leader gBest' } },
    ],
    tuningTip: {
      zh: '观察 3D 视口中 0 号粒子的三色箭头：蓝=惯性、绿=pBest、金=gBest。调大 w 到 1.18 可直观看到「过冲震荡」翻车。',
      en: 'Watch the 3 color arrows on Particle #0: Blue=Inertia, Green=pBest, Gold=gBest. Try w=1.18 to see overshoot oscillation.',
    },
    pros: { zh: '收敛极快、参数少、无梯度要求', en: 'Very fast convergence, few hyperparameters, derivative-free' },
    cons: { zh: '高维多峰地形易早熟陷入局部极小', en: 'Can prematurely converge on rugged multimodal landscapes' },
  },

  ga: {
    id: 'ga',
    stage: 'landscape-3d',
    shortName: 'GA',
    name: { zh: '遗传算法 (GA)', en: 'Genetic Algorithm (GA)' },
    family: { zh: '进化计算', en: 'Evolutionary' },
    tagline: {
      zh: '物竞天择：锦标赛择优 → 基因交叉繁衍 → 高斯变异跳坑 + 精英保留',
      en: 'Natural selection: Tournament → Crossover → Gaussian Mutation + Elitism',
    },
    inspiration: {
      zh: '模拟达尔文自然选择（Holland, 1975）。适应度更好的个体有更大概率成为父母，杂交重组优良基因，并靠小概率变异维持多样性。',
      en: 'Models Darwinian evolution (Holland, 1975). Fitter parents recombine traits while mutation injects novelty to escape local optima.',
    },
    formulaLatex: 'x_{\\text{child}} = \\alpha x_{p1} + (1-\\alpha) x_{p2} + \\mathcal{N}(0, \\sigma^2)\\cdot\\mathbb{I}_{p_m}',
    params: [
      { key: 'popSize', label: { zh: '种群规模', en: 'Population Size' }, min: 12, max: 80, step: 2, defaultValue: 36, hint: { zh: '更大种群保留更多基因多样性', en: 'Larger population sustains genetic diversity' } },
      { key: 'pc', label: { zh: '交叉概率 pc', en: 'Crossover pc' }, min: 0.1, max: 1.0, step: 0.05, defaultValue: 0.85, hint: { zh: '控制父母基因混合的频率', en: 'Probability of blending two selected parents' } },
      { key: 'pm', label: { zh: '变异概率 pm', en: 'Mutation pm' }, min: 0.0, max: 0.8, step: 0.02, defaultValue: 0.2, hint: { zh: '设为 0 会导致近亲繁殖早熟停滞', en: 'Setting pm=0 leads to premature stagnation' } },
      { key: 'mutSigma', label: { zh: '变异幅度 σ', en: 'Mutation σ' }, min: 0.02, max: 0.35, step: 0.01, defaultValue: 0.12, hint: { zh: '控制高斯扰动的跳跃尺度', en: 'Gaussian perturbation scale relative to domain' } },
    ],
    tuningTip: {
      zh: '3D 地形中金色为精英个体，粉色为变异子代并连线展示其父母基因来源。把 pm 设为 0 可复现经典「早熟收敛」。',
      en: 'Gold dots are elites; pink dots are mutated offspring linked to their parents. Set pm=0 to witness premature convergence.',
    },
    pros: { zh: '全局搜索鲁棒，天然兼容离散/混合变量', en: 'Robust global search, works on discrete/mixed variables' },
    cons: { zh: '局部精细打磨较慢，算子设计影响大', en: 'Slower local fine-tuning compared to gradient/DE methods' },
  },

  sa: {
    id: 'sa',
    stage: 'landscape-3d',
    shortName: 'SA',
    name: { zh: '模拟退火 (SA)', en: 'Simulated Annealing (SA)' },
    family: { zh: '物理启发', en: 'Physics-Based' },
    tagline: {
      zh: '高温时敢往「更差的高处」跳以逃离局部坑，降温后稳步滑落至谷底',
      en: 'Accepts uphill moves at high T to escape traps, then freezes into the global valley',
    },
    inspiration: {
      zh: '源于金属退火工艺（Kirkpatrick, 1983）。根据 Metropolis 准则，即使新解更差（ΔE > 0），仍以概率 P = exp(-ΔE/T) 接受，赋予单点搜索翻越山脊的能力。',
      en: 'Inspired by metallurgical annealing (Kirkpatrick, 1983). Metropolis criterion accepts worse moves with probability P = exp(-ΔE/T).',
    },
    formulaLatex: 'P(\\text{accept}) = \\min\\!\\left(1,\\; e^{-\\Delta E / T}\\right), \\quad T_{k+1} = \\alpha T_k',
    params: [
      { key: 't0', label: { zh: '初始温度 T₀', en: 'Initial Temp T₀' }, min: 2, max: 100, step: 1, defaultValue: 35, hint: { zh: '越高前期越敢接受差解到处乱跳', en: 'Higher T₀ permits bolder uphill escapes early on' } },
      { key: 'alpha', label: { zh: '降温系数 α', en: 'Cooling α' }, min: 0.75, max: 0.995, step: 0.005, defaultValue: 0.96, hint: { zh: '越接近 1 降温越慢、越容易找到全局最优', en: 'Closer to 1 cools slower and improves global accuracy' } },
      { key: 'stepScale', label: { zh: '扰动步长', en: 'Step Scale' }, min: 0.05, max: 0.4, step: 0.01, defaultValue: 0.18, hint: { zh: '每次邻域试探的相对跨度', en: 'Relative proposal jump radius' } },
    ],
    tuningTip: {
      zh: '观察热力光环由红变蓝以及顶部实时 P = exp(-ΔE/T) 读数！若 α 调低至 0.80，金属会“淬火冻死”在第一个局部坑里。',
      en: 'Watch the thermal halo cool from crimson to blue plus live Metropolis probability! α=0.80 causes quenching in a local trap.',
    },
    pros: { zh: '理论保证渐近全局最优，单点内存占用极低', en: 'Asymptotic global convergence guarantee, minimal memory' },
    cons: { zh: '降温计划敏感，单点迭代所需步数较多', en: 'Sensitive to cooling schedule; sequential trajectory' },
  },

  afsa: {
    id: 'afsa',
    stage: 'landscape-3d',
    shortName: 'AFSA',
    name: { zh: '人工鱼群算法 (AFSA)', en: 'Artificial Fish Swarm (AFSA)' },
    family: { zh: '群体智能', en: 'Swarm Intelligence' },
    tagline: {
      zh: '鱼群在感知视野 Visual 内自主切换：追尾、聚群、觅食、防拥挤扩散',
      en: 'Fish switch autonomously inside Visual radius: Follow, Swarm, Forage, Avoid Crowding',
    },
    inspiration: {
      zh: '李晓磊等 (2002) 提出。每条鱼只观察视野半径 Visual 内的同伴与食物浓度：优先追随最优邻居(追尾)或游向中心(聚群)，但同伴太挤(拥挤度 δ)时会主动分散防扎堆。',
      en: 'Proposed by Li et al. (2002). Each fish senses neighbors inside Visual radius, executing Follow, Swarm, or Forage while crowding factor δ prevents collapse.',
    },
    formulaLatex: 'x_i^{t+1} = x_i^t + \\text{rand}\\cdot \\text{Step}\\cdot \\frac{x_{\\text{target}} - x_i^t}{\\|x_{\\text{target}} - x_i^t\\|}',
    params: [
      { key: 'popSize', label: { zh: '鱼群数量', en: 'School Size' }, min: 10, max: 60, step: 2, defaultValue: 28, hint: { zh: '鱼群规模', en: 'Number of artificial fish' } },
      { key: 'visual', label: { zh: '感知视野 Visual', en: 'Visual Radius' }, min: 0.06, max: 0.5, step: 0.02, defaultValue: 0.25, hint: { zh: '3D 视口中 0 号鱼的蓝色视野圈半径', en: 'Blue perception ring radius around Fish #0' } },
      { key: 'step', label: { zh: '移动步长 Step', en: 'Swim Step' }, min: 0.03, max: 0.3, step: 0.01, defaultValue: 0.12, hint: { zh: '单次游动最大距离，过大易在谷底震荡', en: 'Max movement distance per swim action' } },
      { key: 'delta', label: { zh: '拥挤度因子 δ', en: 'Crowding δ' }, min: 0.15, max: 0.95, step: 0.05, defaultValue: 0.65, hint: { zh: '限制局部区域鱼群过度拥挤，防止扎堆局部最优', en: 'Prevents excessive crowding inside a local optimum' } },
      { key: 'tryNum', label: { zh: '觅食试探次数', en: 'Forage Tries' }, min: 2, max: 12, step: 1, defaultValue: 5, hint: { zh: '视野内随机试探寻找更好位置的次数', en: 'Random trials inside Visual circle before random swim' } },
    ],
    tuningTip: {
      zh: '看 0 号鱼周围的青色感知圈以及不同颜色（绿=追尾、黄=聚群、蓝=觅食）！拥挤度 δ 越小，鱼群越会保持散开探索多峰。',
      en: 'Observe the cyan Visual circle on Fish #0 and behavior colors (Green=Follow, Gold=Swarm, Blue=Forage).',
    },
    pros: { zh: '对初值不敏感、自带拥挤度防早熟机制', en: 'Insensitive to initialization; crowding factor resists premature collapse' },
    cons: { zh: '后期固定 Step 易在最优解附近轻微抖动', en: 'Fixed step size can jitter slightly near the exact optimum' },
  },

  de: {
    id: 'de',
    stage: 'landscape-3d',
    shortName: 'DE',
    name: { zh: '差分进化 (DE)', en: 'Differential Evolution (DE)' },
    family: { zh: '进化计算', en: 'Evolutionary' },
    tagline: {
      zh: '用群体任意两者的向量差 F(x_r2 - x_r3) 自动缩放步长，连续优化王者',
      en: 'Self-adapts mutation step via population difference vector F(x_r2 - x_r3)',
    },
    inspiration: {
      zh: 'Storn & Price (1997) 提出。不依赖固定分布，而是用种群中两个随机个体的差值作为变异方向：早期分散时步子大，后期收敛时步子自动变细！',
      en: 'Storn & Price (1997). Uses scaled vector differences between individuals so search step automatically shrinks as the population converges.',
    },
    formulaLatex: 'v_i = x_{r_1} + F\\,(x_{r_2} - x_{r_3}), \\quad x_i^{t+1} = \\arg\\min\\{f(x_i^t),\\, f(u_i)\\}',
    params: [
      { key: 'popSize', label: { zh: '种群规模', en: 'Population Size' }, min: 10, max: 80, step: 2, defaultValue: 32, hint: { zh: '至少 4 个体，通常取 20~50', en: 'Population size (typically 20–50)' } },
      { key: 'F', label: { zh: '缩放因子 F', en: 'Scale Factor F' }, min: 0.1, max: 1.5, step: 0.05, defaultValue: 0.65, hint: { zh: '控制差分向量放大倍数，常用 0.5~0.8', en: 'Differential vector scaling (commonly 0.5–0.8)' } },
      { key: 'CR', label: { zh: '交叉率 CR', en: 'Crossover CR' }, min: 0.1, max: 1.0, step: 0.05, defaultValue: 0.85, hint: { zh: '决定试验向量继承变异分量的比例', en: 'Probability of inheriting mutated coordinates' } },
    ],
    tuningTip: {
      zh: '3D 视口中洋红线为差分向量 (x_r2 - x_r3)，黄线为叠加后的变异跳跃。DE 在 Rosenbrock 狭长香蕉谷和 Rastrigin 上极强！',
      en: 'Magenta line shows (x_r2 - x_r3) and gold line shows the base-to-mutant jump. DE excels on Rosenbrock & Rastrigin!',
    },
    pros: { zh: '连续黑盒优化精度极高、自适应尺度、极稳健', en: 'Top-tier accuracy on continuous black-box functions, self-scaling' },
    cons: { zh: '对高维非可分问题需合理调 CR', en: 'CR needs tuning for strongly non-separable high-D landscapes' },
  },

  gwo: {
    id: 'gwo',
    stage: 'landscape-3d',
    shortName: 'GWO',
    name: { zh: '灰狼优化算法 (GWO)', en: 'Grey Wolf Optimizer (GWO)' },
    family: { zh: '群体智能', en: 'Swarm Intelligence' },
    tagline: {
      zh: '严密狼群等级：前三头狼 α、β、δ 围成包围三角，引领 ω 狼群合围猎物',
      en: 'Social hierarchy: Top 3 wolves α, β, δ form an encircling triangle guiding ω wolves',
    },
    inspiration: {
      zh: 'Mirjalili et al. (2014) 提出。模拟灰狼社会等级与协作围猎：随着收敛因子 a 从 2 线性降至 0，前半程 |A|>1 鼓励散开搜索，后半程 |A|<1 强力向 αβδ 中心合围。',
      en: 'Mirjalili et al. (2014). Linear decay of a from 2→0 smoothly transitions the pack from global exploration (|A|>1) to encircling exploitation (|A|<1).',
    },
    formulaLatex: 'X^{t+1} = \\frac{X_1(\\alpha) + X_2(\\beta) + X_3(\\delta)}{3}, \\quad \\vec{A} = 2a\\vec{r}_1 - a',
    params: [
      { key: 'popSize', label: { zh: '狼群数量', en: 'Pack Size' }, min: 10, max: 80, step: 2, defaultValue: 32, hint: { zh: '狼群总规模（含 αβδ 三头狼）', en: 'Total wolves in the pack' } },
      { key: 'maxIter', label: { zh: '退火周期 maxIter', en: 'Decay Horizon' }, min: 40, max: 250, step: 10, defaultValue: 120, hint: { zh: '控制系数 a 从 2 降到 0 的步数', en: 'Iterations for coefficient a to decay 2 → 0' } },
    ],
    tuningTip: {
      zh: '3D 视口中金色/橙色/紫色点分别是 α/β/δ 三头狼，黄色包围三角会一步步压缩套牢全局最优！几乎无需调参，国赛/美赛热门算法。',
      en: 'Gold/Orange/Purple nodes mark α/β/δ leaders forming the yellow triangle. Virtually parameter-free and hugely popular in competitions.',
    },
    pros: { zh: '几乎零超参、收敛平滑、代码极简', en: 'Virtually hyperparameter-free, smooth convergence, simple code' },
    cons: { zh: '如果最优解远离原点，原点偏置效应可能减弱性能', en: 'Slight center-bias when true optimum is far from origin (e.g. Schwefel)' },
  },

  woa: {
    id: 'woa',
    stage: 'landscape-3d',
    shortName: 'WOA',
    name: { zh: '鲸鱼优化算法 (WOA)', en: 'Whale Optimization (WOA)' },
    family: { zh: '群体智能', en: 'Swarm Intelligence' },
    tagline: {
      zh: '模仿座头鲸「螺旋气泡网」捕食：一半概率收缩包围，一半对数螺旋突袭',
      en: 'Mimics humpback whale bubble-net hunting via shrinking encirclement & log-spiral attack',
    },
    inspiration: {
      zh: 'Mirjalili & Lewis (2016) 提出。座头鲸会沿对数螺旋线吐出气泡网围困鱼群，算法以 50% 概率执行螺旋逼近，50% 概率收缩包围或随机游弋。',
      en: 'Mirjalili & Lewis (2016). Alternates 50/50 between logarithmic spiral bubble-net movement and shrinking encirclement/random search.',
    },
    formulaLatex: 'X^{t+1} = \\begin{cases} X^* - A\\cdot D & p < 0.5 \\\\ D\'\\,e^{bl}\\cos(2\\pi l) + X^* & p \\ge 0.5 \\end{cases}',
    params: [
      { key: 'popSize', label: { zh: '鲸群数量', en: 'Pod Size' }, min: 10, max: 80, step: 2, defaultValue: 32, hint: { zh: '座头鲸个体数量', en: 'Number of search whales' } },
      { key: 'maxIter', label: { zh: '收缩周期 maxIter', en: 'Decay Horizon' }, min: 40, max: 250, step: 10, defaultValue: 120, hint: { zh: '控制参数 a 线性衰减步数', en: 'Iterations for a to decay 2 → 0' } },
      { key: 'b', label: { zh: '螺旋系数 b', en: 'Spiral Constant b' }, min: 0.2, max: 2.5, step: 0.1, defaultValue: 1.0, hint: { zh: '定义对数气泡网螺旋的紧致程度', en: 'Controls tightness of the logarithmic spiral' } },
    ],
    tuningTip: {
      zh: '开启慢放(0.5x)可以看到座头鲸的螺旋轨迹向最优谷底盘旋俯冲。',
      en: 'Use slow-motion (0.5x) to watch logarithmic spiral trails converging toward the global minimum.',
    },
    pros: { zh: '探索与开发切换自然，局部螺旋开发能力强', en: 'Natural exploration-exploitation switching with strong spiral local search' },
    cons: { zh: '高维多峰地形多样性衰减较快', en: 'Diversity drops quickly on deceptive multimodal surfaces' },
  },

  abc: {
    id: 'abc',
    stage: 'landscape-3d',
    shortName: 'ABC',
    name: { zh: '人工蜂群算法 (ABC)', en: 'Artificial Bee Colony (ABC)' },
    family: { zh: '群体智能', en: 'Swarm Intelligence' },
    tagline: {
      zh: '采蜜蜂局部开发 + 观察蜂轮盘赌跟随 + 侦察蜂放弃枯竭蜜源重启探索',
      en: 'Employed local search + Roulette Onlookers + Scouts abandoning exhausted food sources',
    },
    inspiration: {
      zh: 'Karaboga (2005) 提出。最有特色的是「弃源侦察」机制：某个蜜源连续 limit 代无改善就会被判为枯竭，直接派侦察蜂随机重采，天生不怕卡死在局部坑！',
      en: 'Karaboga (2005). Uniquely features an abandonment limit: stagnant food sources are discarded and respawned by Scout bees to escape traps.',
    },
    formulaLatex: 'v_{ij} = x_{ij} + \\phi_{ij}(x_{ij} - x_{kj}), \\quad p_i = \\frac{\\text{fit}_i}{\\sum_m \\text{fit}_m}',
    params: [
      { key: 'popSize', label: { zh: '蜜源数量', en: 'Food Sources' }, min: 10, max: 70, step: 2, defaultValue: 32, hint: { zh: '采蜜蜂与蜜源数量', en: 'Number of employed bees / food sources' } },
      { key: 'limit', label: { zh: '弃源阈值 limit', en: 'Abandon Limit' }, min: 4, max: 40, step: 1, defaultValue: 14, hint: { zh: '连续多少次未改进就派出红色侦察蜂重新探索', en: 'Stagnation threshold triggering red Scout bee respawn' } },
    ],
    tuningTip: {
      zh: '注意地形上突然闪现的红色球——那就是触发 limit 弃源后飞往新区域的侦察蜂(Scout)！',
      en: 'Watch for flashing red spheres — those are Scout bees abandoning stagnant traps after hitting `limit`!',
    },
    pros: { zh: '侦察蜂机制防卡死极强，在 Schwefel 等欺骗地形表现亮眼', en: 'Scout abandonment excels at escaping deceptive local traps like Schwefel' },
    cons: { zh: '每次只扰动单维，高维收敛速度偏温和', en: 'Single-dimension update gives gentler convergence speed' },
  },

  // ===== Stage 2: 2D TSP City Routing (4 Algorithms) =====
  aco: {
    id: 'aco',
    stage: 'tsp-2d',
    shortName: 'ACO',
    name: { zh: '蚁群算法 (ACO)', en: 'Ant Colony (ACO)' },
    family: { zh: '群体智能 · 组合优化', en: 'Swarm · Combinatorial' },
    tagline: {
      zh: '短路径信息素正反馈越积越亮，长路径随挥发率 ρ 逐渐消散',
      en: 'Positive feedback brightens pheromone trails on short tours while long paths evaporate',
    },
    inspiration: {
      zh: 'Dorigo (1992) 受真实蚂蚁觅食启发。蚂蚁选择下一座城市由「历史信息素 τ^α」和「距离倒数 η^β」共同加权决定，更短的回路获得更高信息素沉积。',
      en: 'Dorigo (1992). Ants choose next cities via pheromone τ^α times visibility (1/d)^β, reinforcing shorter closed tours.',
    },
    formulaLatex: 'P_{ij}^k = \\frac{\\tau_{ij}^\\alpha\\,\\eta_{ij}^\\beta}{\\sum_{u\\notin \\text{tabu}} \\tau_{iu}^\\alpha\\,\\eta_{iu}^\\beta}, \\quad \\tau_{ij} \\leftarrow (1-\\rho)\\tau_{ij} + \\Delta\\tau_{ij}',
    params: [
      { key: 'ants', label: { zh: '蚂蚁数量', en: 'Ant Count' }, min: 8, max: 60, step: 2, defaultValue: 28, hint: { zh: '每轮派出的蚂蚁总数', en: 'Ants constructing tours per iteration' } },
      { key: 'alpha', label: { zh: '信息素权重 α', en: 'Pheromone α' }, min: 0.2, max: 4.0, step: 0.1, defaultValue: 1.2, hint: { zh: '过大易盲从早期次优路径', en: 'Too large locks onto early suboptimal loops' } },
      { key: 'beta', label: { zh: '距离启发 β', en: 'Heuristic β' }, min: 0.5, max: 6.0, step: 0.2, defaultValue: 3.0, hint: { zh: '越大蚂蚁越贪心挑最近城市', en: 'Stronger preference for closer cities' } },
      { key: 'rho', label: { zh: '挥发率 ρ', en: 'Evaporation ρ' }, min: 0.02, max: 0.85, step: 0.02, defaultValue: 0.3, hint: { zh: '太小会导致旧信息素散不掉，陷入局部回路', en: 'Too low prevents forgetting early poor trails' } },
    ],
    tuningTip: {
      zh: '画布上的金色发光网络就是实时信息素矩阵 τ！左键点击空白处可随时加新城市，右键可删城市。',
      en: 'The glowing gold network visualizes live pheromone τ! Left-click canvas to add cities, right-click a city to remove.',
    },
    pros: { zh: '正反馈构造解极契合图路径/排班问题，鲁棒性强', en: 'Natural graph-construction paradigm for routing & scheduling' },
    cons: { zh: 'O(N²) 构造较慢，α/ρ 搭配不当易停滞', en: 'O(N²) per ant; poor α/ρ tuning causes trail lock-in' },
  },

  'ga-tsp': {
    id: 'ga-tsp',
    stage: 'tsp-2d',
    shortName: 'GA-TSP',
    name: { zh: '遗传算法 (GA-TSP)', en: 'Genetic TSP (OX + 2-opt)' },
    family: { zh: '进化计算 · 组合优化', en: 'Evolutionary · Combinatorial' },
    tagline: {
      zh: '顺序交叉(OX)拼接合法城市基因，2-opt 片段倒位变异瞬间解开交叉边',
      en: 'Order Crossover preserves valid permutations; 2-opt inversion untangles crossings',
    },
    inspiration: {
      zh: '把城市访问顺序视为染色体排列。普通交叉会产生重复城市，因此采用顺序交叉 (OX) 保留父代片段，再配合 2-opt 倒位变异消除路径交叉。',
      en: 'Encodes tours as permutations. Order Crossover (OX) prevents duplicate cities while 2-opt reversal untangles crossings.',
    },
    formulaLatex: '\\text{OX}(P_1, P_2) \\xrightarrow{\\;p_m\\;} \\text{Reverse}(c[a..b])',
    params: [
      { key: 'popSize', label: { zh: '种群规模', en: 'Population Size' }, min: 16, max: 100, step: 4, defaultValue: 40, hint: { zh: '每代维护的候选路线数量', en: 'Candidate tours maintained each generation' } },
      { key: 'pm', label: { zh: '2-opt 变异率 pm', en: '2-opt Mutation pm' }, min: 0.0, max: 0.9, step: 0.05, defaultValue: 0.25, hint: { zh: '倒位变异对解开交叉路线极其有效', en: 'Segment reversal probability to untangle crossings' } },
    ],
    tuningTip: {
      zh: '在 PK 模式里把 ACO 与 GA-TSP 放在中国 22 城上同台竞速，看谁先把华北—华东—华南—西南大环线理顺！',
      en: 'Race ACO vs GA-TSP on China 22 Cities in Arena PK mode to compare pheromone convergence vs crossover.',
    },
    pros: { zh: '易于并行，OX+2-opt 组合收敛又快又稳', en: 'Parallel-friendly; OX + 2-opt converges fast and cleanly' },
    cons: { zh: '编码与交叉算子需针对离散约束专门设计', en: 'Requires permutation-safe crossover operators' },
  },

  'sa-tsp': {
    id: 'sa-tsp',
    stage: 'tsp-2d',
    shortName: 'SA-TSP',
    name: { zh: '模拟退火 (SA-TSP)', en: 'Simulated Annealing TSP' },
    family: { zh: '物理启发 · 组合优化', en: 'Physics · Combinatorial' },
    tagline: {
      zh: '不断随机翻转 2-opt 路径片段，高温允许暂时变长以拆掉大交叉结',
      en: 'Applies random 2-opt reversals; accepts worse tours at high T to escape tangled loops',
    },
    inspiration: {
      zh: '通过 2-opt 邻域翻转将任意两段交叉的边拆开重连。高温允许尝试“先绕远再抄近路”，低温精细打磨最短回路。',
      en: 'Uses 2-opt reversal neighborhoods with Metropolis acceptance to untangle global crossings before cooling.',
    },
    formulaLatex: '\\Delta L = L(\\text{2opt}(T)) - L(T), \\quad P = e^{-\\Delta L / T}',
    params: [
      { key: 't0', label: { zh: '初始温度 T₀', en: 'Initial Temp T₀' }, min: 0.05, max: 1.5, step: 0.05, defaultValue: 0.35, hint: { zh: '与归一化地图路径长度匹配的温度尺度', en: 'Initial temperature scaled to normalized map length' } },
      { key: 'cooling', label: { zh: '降温率', en: 'Cooling Rate' }, min: 0.9, max: 0.996, step: 0.002, defaultValue: 0.968, hint: { zh: '越接近 1 降温越平滑，最终路线越短', en: 'Slower cooling yields shorter final tours' } },
    ],
    tuningTip: {
      zh: '橙色高亮边表示刚刚被 2-opt 翻转重连的边！SA-TSP 代码不到 20 行却常常能跑出极佳路线。',
      en: 'Amber edges highlight freshly accepted 2-opt swaps! Often achieves near-optimal tours with minimal compute.',
    },
    pros: { zh: '实现极简、单次迭代速度飞快、质量极高', en: 'Ultra-fast iterations, concise implementation, strong solution quality' },
    cons: { zh: '单轨迹搜索，初温 T₀ 需要与距离量纲匹配', en: 'T₀ must match the scale of problem edge lengths' },
  },

  'ts-tsp': {
    id: 'ts-tsp',
    stage: 'tsp-2d',
    shortName: 'Tabu',
    name: { zh: '禁忌搜索 (Tabu Search)', en: 'Tabu Search (TS-TSP)' },
    family: { zh: '局部搜索 · 记忆启发', en: 'Memory-Based Local Search' },
    tagline: {
      zh: '记录“禁忌表”阻止刚走过的边立刻反悔兜圈，破禁准则允许刷新历史最优',
      en: 'Tabu tenure forbids cycling back to recent moves while aspiration overrides for new bests',
    },
    inspiration: {
      zh: 'Glover (1986) 提出。赋予局部搜索「短期记忆」：刚执行过的 2-opt 交换在未来 tenure 步内被禁止撤销，迫使算法主动爬出局部极小；但如果某步直接刷新全局最优，则触发破禁准则放行！',
      en: 'Glover (1986). Short-term tabu memory blocks recent reversals for `tenure` steps to escape local optima, overridden by aspiration criteria.',
    },
    formulaLatex: 's^{t+1} = \\arg\\min_{s\' \\in N(s^t) \\setminus \\mathcal{T} \\cup \\mathcal{A}} L(s\')',
    params: [
      { key: 'tenure', label: { zh: '禁忌长度 Tenure', en: 'Tabu Tenure' }, min: 3, max: 35, step: 1, defaultValue: 12, hint: { zh: '刚移动的边被锁定的步数；太短易循环，太长限制探索', en: 'Steps a move stays forbidden; too short cycles, too long restricts search' } },
    ],
    tuningTip: {
      zh: '工业物流/车辆路径规划(VRP)最常用的实战算法之一！对比 SA-TSP，禁忌搜索不靠赌概率而靠记忆跳坑。',
      en: 'A workhorse in industrial logistics & VRP! Escapes local optima via deterministic memory rather than random temperature.',
    },
    pros: { zh: '极适合组合调度与路径优化，几乎无随机废步', en: 'Superb for combinatorial routing/scheduling with purposeful moves' },
    cons: { zh: '邻域规模大时评估成本上升，禁忌长度需调优', en: 'Neighborhood evaluation scales with N² unless sampled' },
  },

  // ===== Stage 3: 2D Grid Obstacle Pathfinding (4 Algorithms) =====
  astar: {
    id: 'astar',
    stage: 'grid-2d',
    shortName: 'A*',
    name: { zh: 'A* 启发式寻路', en: 'A* Pathfinding' },
    family: { zh: '图搜索 · 启发式', en: 'Heuristic Graph Search' },
    tagline: {
      zh: '同时权衡「已走代价 g(n) + 预估剩余距离 h(n)」，又快又保证最短路',
      en: 'Balances exact cost-so-far g(n) + admissible heuristic h(n) for fast optimal paths',
    },
    inspiration: {
      zh: 'Hart, Nilsson & Raphael (1968) 为 Shakey 机器人发明。只要启发函数 h(n) 不高估真实距离（如欧氏距离），A* 就能在大幅减少扩展格子的同时严格保证找到最短路径！',
      en: 'Invented for Shakey the robot (1968). With admissible heuristic h(n) ≤ h*(n), A* guarantees the shortest path while slashing node expansions.',
    },
    formulaLatex: 'f(n) = g(n) + w\\cdot h(n), \\quad h(n) = \\sqrt{(x-x_g)^2 + (y-y_g)^2}',
    params: [
      { key: 'hWeight', label: { zh: '启发权重 w', en: 'Heuristic Weight w' }, min: 0.0, max: 3.0, step: 0.1, defaultValue: 1.0, hint: { zh: 'w=0 退化为 Dijkstra；w=1 严格最优；w>1 变成加权 A* 更快但可能略绕', en: 'w=0 is Dijkstra; w=1 is exact optimal; w>1 trades optimality for speed' } },
    ],
    tuningTip: {
      zh: '强烈建议开启「双算法 PK 擂台」，左侧 A* 右侧 Dijkstra 同屏跑 U 型墙，亲眼看扩展节点数差距有多震撼！',
      en: 'Toggle Arena PK mode to race A* vs Dijkstra side-by-side on the U-Trap and compare explored cells!',
    },
    pros: { zh: 'w=1 时严格最优且扩展极少，游戏/机器人导航基石', en: 'Guaranteed optimal (w=1) with minimal expansions; robotics/game standard' },
    cons: { zh: '高维连续机械臂空间网格划分会遭遇维度灾难', en: 'Grid discretization suffers curse of dimensionality in high-DOF spaces' },
  },

  dijkstra: {
    id: 'dijkstra',
    stage: 'grid-2d',
    shortName: 'Dijkstra',
    name: { zh: 'Dijkstra 最短路算法', en: 'Dijkstra Shortest Path' },
    family: { zh: '图搜索 · 精确算法', en: 'Exact Graph Search' },
    tagline: {
      zh: '像水波一样从起点向四周均匀扩散，盲目探索但永远保证全局最短路',
      en: 'Expands uniformly like a ripple in all directions — guaranteed optimal without heuristic',
    },
    inspiration: {
      zh: 'Edsger Dijkstra (1956) 提出。不使用任何终点方向先验（相当于 A* 中 h=0），每次只挑当前离起点最近 g(n) 的节点扩展，因此会扫遍四周无用区域。',
      en: 'Edsger Dijkstra (1956). Equivalent to A* with h(n)=0: explores strictly by cost-from-start g(n), guaranteeing optimality at higher expansion cost.',
    },
    formulaLatex: 'f(n) = g(n) = \\min_{u \\in \\text{pred}(n)}\\big(g(u) + c(u, n)\\big)',
    params: [],
    tuningTip: {
      zh: '拖动起终点或鼠标画墙实时重算！观察水波状蓝色扩展区与 A* 定向波束的对比。',
      en: 'Drag S/G markers or paint walls directly on the grid! Compare its circular wavefront against A*.',
    },
    pros: { zh: '绝对精确最优，无需构造启发函数，一次可得单源全图最短路', en: 'Always exact optimal, no heuristic needed, computes full single-source tree' },
    cons: { zh: '无方向感，在开阔地图上会扩展大量远离终点的节点', en: 'Uninformed wavefront wastes expansions away from the goal' },
  },

  gbfs: {
    id: 'gbfs',
    stage: 'grid-2d',
    shortName: 'GBFS',
    name: { zh: '贪心最佳优先 (GBFS)', en: 'Greedy Best-First (GBFS)' },
    family: { zh: '图搜索 · 贪心启发', en: 'Greedy Heuristic Search' },
    tagline: {
      zh: '只看终点距离 h(n)、完全无视已走路程 g(n)：无障碍时极快，遇 U 型墙立刻翻车',
      en: 'Follows h(n) blindly ignoring g(n): lightning fast in open space, trapped by concave U-walls',
    },
    inspiration: {
      zh: '只按离终点的直线距离排序。面对朝向终点的凹形 U 型障碍时，会一头扎进死胡同撞满一圈墙再绕出，且绕出的路径往往不是最短的！',
      en: 'Sorts frontier solely by distance to goal h(n). Dives straight into concave U-traps and often yields suboptimal detours.',
    },
    formulaLatex: 'f(n) = h(n) = \\sqrt{(x-x_g)^2 + (y-y_g)^2}',
    params: [
      { key: 'hWeight', label: { zh: '启发尺度', en: 'Heuristic Scale' }, min: 0.5, max: 2.0, step: 0.1, defaultValue: 1.0, hint: { zh: '单调缩放不改变相对排序', en: 'Monotonic scale on Euclidean h(n)' } },
    ],
    tuningTip: {
      zh: '这是理解为什么 A* 必须加上 g(n) 的最佳反面教材！在 U 型陷阱地图看它与 A* 的路径长度对比。',
      en: 'Best counterexample showing why A* needs g(n)! Compare its path length vs A* on the U-Trap.',
    },
    pros: { zh: '在稀疏/凸障碍环境中扩展极少、速度飞快', en: 'Blazingly fast with tiny frontier in open/convex environments' },
    cons: { zh: '不保证最优解，遇凹形障碍易盲目撞壁绕远路', en: 'Not optimal; dives straight into concave dead-ends' },
  },

  'rrt-star': {
    id: 'rrt-star',
    stage: 'grid-2d',
    shortName: 'RRT*',
    name: { zh: 'RRT* 渐近最优采样树', en: 'RRT* Optimal Sampling Tree' },
    family: { zh: '连续运动规划 · 采样', en: 'Sampling-Based Motion Planning' },
    tagline: {
      zh: '在连续空间随机生长探索树并不断重布线 (Rewire) 拉直路径，机器人运动规划核心',
      en: 'Grows a continuous random tree and rewires nearby branches to asymptotically straighten paths',
    },
    inspiration: {
      zh: 'Karaman & Frazzoli (2011) 提出。不同于离散网格，RRT* 直接在连续坐标采样并做碰撞检测，每次接入新节点都会检查重布线半径内的邻居，将折线不断优化拉直，广泛用于机械臂和自动驾驶规划！',
      en: 'Karaman & Frazzoli (2011). Samples continuous space without grids and rewires neighboring nodes within `rewireRadius` to guarantee asymptotic optimality.',
    },
    formulaLatex: 'x_{\\text{parent}} = \\arg\\min_{v \\in \\mathcal{N}(x_{\\text{new}}, r)} \\big(\\text{cost}(v) + \\|x_{\\text{new}} - v\\|\\big)',
    params: [
      { key: 'maxNodes', label: { zh: '最大采样节点', en: 'Max Tree Nodes' }, min: 200, max: 1000, step: 50, defaultValue: 560, hint: { zh: '节点越多，重布线优化后的路径越趋近直线最优', en: 'More samples yield progressively straighter rewired paths' } },
      { key: 'stepSize', label: { zh: '树枝步长 Step', en: 'Branch Step' }, min: 0.8, max: 3.5, step: 0.1, defaultValue: 2.0, hint: { zh: '每次树干延伸的长度', en: 'Extension length per tree step' } },
      { key: 'rewireRadius', label: { zh: '重布线半径 r', en: 'Rewire Radius' }, min: 1.5, max: 6.5, step: 0.2, defaultValue: 3.8, hint: { zh: '在多大范围内检查是否有更短父节点', en: 'Neighborhood radius checked for lower-cost rewiring' } },
      { key: 'goalBias', label: { zh: '终点偏置率', en: 'Goal Bias' }, min: 0.02, max: 0.35, step: 0.02, defaultValue: 0.14, hint: { zh: '直接朝终点采样的概率，加速连通', en: 'Probability of sampling the goal directly' } },
    ],
    tuningTip: {
      zh: '连到终点后别急着暂停——继续播放几秒，你能亲眼看到黄色的折线因为 Rewire 重布线被一点点「绷直」！',
      en: 'Keep watching after the first yellow path appears — Rewiring actively pulls and straightens the route!',
    },
    pros: { zh: '无需离散网格，天然扩展至 6/7 自由度机械臂高维空间', en: 'Grid-free; scales cleanly to 6/7-DOF robot arms & autonomous vehicles' },
    cons: { zh: '窄通道采样概率较低，结果具有概率随机性', en: 'Narrow passages require more samples; stochastic trajectories' },
  },
  // ===== Stage 4: Deep Learning 3D Gradient Optimizers (4 Algorithms) =====
  sgd: {
    id: 'sgd',
    stage: 'gradient-3d',
    shortName: 'SGD',
    name: { zh: '随机梯度下降 (SGD)', en: 'Vanilla SGD' },
    family: { zh: '深度学习 · 一阶梯度', en: 'Deep Learning · 1st-Order' },
    tagline: {
      zh: '每步纯粹沿当前最陡下坡方向迈步：在狭长峡谷里左右剧烈撞墙震荡',
      en: 'Pure negative gradient step — zig-zags violently across steep canyon walls',
    },
    inspiration: {
      zh: '神经网络训练最基础的优化器。因为各维度共用同一个学习率 η 且没有动量记忆，遇到曲率差异大的狭长峡谷 (Ravine) 时，陡坡方向剧烈震荡而平缓方向龟速爬行。',
      en: 'Foundational neural network optimizer. Shares a single learning rate across all axes with no inertia, causing severe zig-zagging in narrow ravines.',
    },
    formulaLatex: '\\theta_{t+1} = \\theta_t - \\eta\\,\\nabla f(\\theta_t)',
    params: [
      { key: 'lr', label: { zh: '学习率 η', en: 'Learning Rate η' }, min: 0.04, max: 0.55, step: 0.02, defaultValue: 0.24, hint: { zh: '调大到 0.45+ 可直观看到 SGD 在峡谷壁上剧烈发散震荡', en: 'Raise to 0.45+ to watch SGD violently zig-zag across canyon walls' } },
      { key: 'beta1', label: { zh: '动量衰减 β₁', en: 'Momentum β₁' }, min: 0.5, max: 0.98, step: 0.02, defaultValue: 0.88, hint: { zh: '用于同场竞速的 Momentum / Adam 一阶动量', en: 'First-moment decay used by Momentum & Adam' } },
      { key: 'beta2', label: { zh: '二阶衰减 β₂', en: 'RMS Decay β₂' }, min: 0.7, max: 0.995, step: 0.01, defaultValue: 0.96, hint: { zh: '用于同场竞速的 RMSProp / Adam 自适应缩放', en: 'Second-moment decay used by RMSProp & Adam' } },
    ],
    tuningTip: {
      zh: '默认开启「4 球同场竞速」：红球 SGD、橙球 Momentum、紫球 RMSProp、青球 Adam 从同一起点滚下！按住 Shift 点击 3D 曲面任意位置可重设 4 球起点！',
      en: 'All-4 Race active: Red=SGD, Amber=Momentum, Violet=RMSProp, Cyan=Adam! Shift+Click anywhere on the 3D surface to drop all 4 balls from a new spot.',
    },
    pros: { zh: '原理极简、内存零开销、泛化性能稳健', en: 'Zero extra state memory, strong generalization' },
    cons: { zh: '狭长峡谷易震荡、鞍点附近梯度接近 0 易卡死', en: 'Zig-zags in ravines and stalls near flat saddle points' },
  },

  momentum: {
    id: 'momentum',
    stage: 'gradient-3d',
    shortName: 'Momentum',
    name: { zh: '动量加速法 (Momentum)', en: 'Heavy-Ball Momentum' },
    family: { zh: '深度学习 · 动量惯性', en: 'Deep Learning · Inertia' },
    tagline: {
      zh: '给下坡滚球加上物理惯性：抵消左右震荡，顺着峡谷纵深加速俯冲',
      en: 'Adds physical inertia to dampen lateral zig-zagging and accelerate along valleys',
    },
    inspiration: {
      zh: 'Polyak (1964) 提出。像真实重球滚下山坡一样累积历史梯度速度 v_t：垂直于峡谷的震荡分量正负相消，而沿谷底向前的分量不断叠加加速，还能借惯性冲过鞍点！',
      en: 'Polyak (1964). Accumulates velocity v_t so opposing canyon oscillations cancel out while consistent downhill directions accelerate past saddles.',
    },
    formulaLatex: 'v_t = \\beta_1 v_{t-1} + \\nabla f(\\theta_t), \\quad \\theta_{t+1} = \\theta_t - \\eta v_t',
    params: [
      { key: 'lr', label: { zh: '学习率 η', en: 'Learning Rate η' }, min: 0.04, max: 0.55, step: 0.02, defaultValue: 0.24, hint: { zh: '基础步长尺度', en: 'Base step size' } },
      { key: 'beta1', label: { zh: '动量系数 β₁', en: 'Momentum β₁' }, min: 0.5, max: 0.98, step: 0.02, defaultValue: 0.88, hint: { zh: '越接近 1 惯性越大（常用 0.9），过大容易冲过谷底回荡', en: 'Higher β₁ adds stronger inertia (typically 0.9)' } },
      { key: 'beta2', label: { zh: '二阶衰减 β₂', en: 'RMS Decay β₂' }, min: 0.7, max: 0.995, step: 0.01, defaultValue: 0.96, hint: { zh: '供同场 RMSProp / Adam 使用', en: 'Second-moment decay for RMSProp/Adam' } },
    ],
    tuningTip: {
      zh: '看橙球在谷底的冲刺与轻微过冲回摆——那就是物理惯性 β₁ 的直观体现！',
      en: 'Watch the amber ball accelerate through the ravine and slightly overshoot before settling — pure inertia!',
    },
    pros: { zh: '显著抑制震荡、能凭惯性冲过局部鞍点', en: 'Dampens oscillation and escapes flat saddle points' },
    cons: { zh: '各维度仍共享统一学习率，惯性过大可能过冲', en: 'Still shares one learning rate across axes; can overshoot' },
  },

  rmsprop: {
    id: 'rmsprop',
    stage: 'gradient-3d',
    shortName: 'RMSProp',
    name: { zh: '自适应步长 (RMSProp)', en: 'RMSProp Optimizer' },
    family: { zh: '深度学习 · 自适应', en: 'Deep Learning · Adaptive' },
    tagline: {
      zh: '陡坡方向自动刹车缩小步长，平缓方向自动踩油门放大步长',
      en: 'Automatically shrinks steps on steep axes and boosts steps on flat axes',
    },
    inspiration: {
      zh: 'Geoffrey Hinton 提出。维护每个参数梯度平方的指数移动平均 s_t，并用 1/√s_t 缩放该维度学习率——因此狭长峡谷的陡壁方向立刻被“拉平”，几乎零震荡！',
      en: 'Proposed by Geoffrey Hinton. Normalizes each coordinate by root-mean-square gradient √s_t, immediately taming steep ravine walls.',
    },
    formulaLatex: 's_t = \\beta_2 s_{t-1} + (1-\\beta_2) g_t^2, \\quad \\theta_{t+1} = \\theta_t - \\frac{\\eta}{\\sqrt{s_t}+\\epsilon} g_t',
    params: [
      { key: 'lr', label: { zh: '学习率 η', en: 'Learning Rate η' }, min: 0.04, max: 0.55, step: 0.02, defaultValue: 0.24, hint: { zh: '全局基础学习率', en: 'Base learning rate' } },
      { key: 'beta1', label: { zh: '动量系数 β₁', en: 'Momentum β₁' }, min: 0.5, max: 0.98, step: 0.02, defaultValue: 0.88, hint: { zh: '供同场 Momentum / Adam 使用', en: 'First-moment decay for Momentum/Adam' } },
      { key: 'beta2', label: { zh: '二阶衰减 β₂', en: 'RMS Decay β₂' }, min: 0.7, max: 0.995, step: 0.01, defaultValue: 0.96, hint: { zh: '控制梯度平方平滑窗口长度', en: 'Smoothing factor for squared gradients' } },
    ],
    tuningTip: {
      zh: '对比红球 (SGD) 与紫球 (RMSProp) 在狭长峡谷上的轨迹：红球疯狂之字形抖动，紫球却像装了减震器一样稳稳切入中心！',
      en: 'Compare Red (SGD) vs Violet (RMSProp) on Ravine: SGD zig-zags wildly while RMSProp slices smoothly into the trough.',
    },
    pros: { zh: '逐维自适应步长，极擅处理非平稳与病态曲率', en: 'Per-parameter adaptive scaling tames ill-conditioned curvatures' },
    cons: { zh: '缺少一阶动量，后期收敛不如 Adam 顺滑', en: 'Lacks first-moment inertia compared to Adam' },
  },

  adam: {
    id: 'adam',
    stage: 'gradient-3d',
    shortName: 'Adam',
    name: { zh: '自适应矩估计 (Adam)', en: 'Adam Optimizer' },
    family: { zh: '深度学习 · 现代主力', en: 'Deep Learning · Modern Default' },
    tagline: {
      zh: '集大成者：同时融合 Momentum 动量加速 + RMSProp 自适应步长 + 偏差修正',
      en: 'Combines Momentum inertia + RMSProp per-axis scaling + bias correction',
    },
    inspiration: {
      zh: 'Kingma & Ba (2015) 提出，如今大模型与深度学习的默认主力优化器。同时追踪梯度的一阶矩 m_t（方向惯性）与二阶矩 v_t（各维曲率缩放），并做冷启动偏差修正，在峡谷、鞍点、香蕉谷上全面领先！',
      en: 'Kingma & Ba (2015), the standard deep learning optimizer. Tracks bias-corrected 1st & 2nd gradient moments to conquer ravines and saddles.',
    },
    formulaLatex: '\\hat{m}_t = \\frac{m_t}{1-\\beta_1^t},\\; \\hat{v}_t = \\frac{v_t}{1-\\beta_2^t},\\; \\theta_{t+1} = \\theta_t - \\frac{\\eta\\,\\hat{m}_t}{\\sqrt{\\hat{v}_t}+\\epsilon}',
    params: [
      { key: 'lr', label: { zh: '学习率 η', en: 'Learning Rate η' }, min: 0.04, max: 0.55, step: 0.02, defaultValue: 0.24, hint: { zh: '全局学习率', en: 'Global learning rate' } },
      { key: 'beta1', label: { zh: '一阶矩 β₁', en: 'First Moment β₁' }, min: 0.5, max: 0.98, step: 0.02, defaultValue: 0.88, hint: { zh: '控制梯度方向惯性记忆', en: 'Exponential decay for mean gradient' } },
      { key: 'beta2', label: { zh: '二阶矩 β₂', en: 'Second Moment β₂' }, min: 0.7, max: 0.995, step: 0.01, defaultValue: 0.96, hint: { zh: '控制梯度平方方差缩放', en: 'Exponential decay for squared gradient' } },
    ],
    tuningTip: {
      zh: '切换到「经典鞍点逃逸 (Saddle)」地形，看青球 Adam 如何轻松摆脱鞍点滑入深谷，而 SGD 滞留在山脊！',
      en: 'Switch to Hyperbolic Saddle Point to watch Cyan Adam glide off the ridge into the basin!',
    },
    pros: { zh: '开箱即用、收敛快、自适应抗曲率差异，现代 AI 首选', en: 'Fast out-of-the-box convergence across rugged deep loss landscapes' },
    cons: { zh: '需存储 m/v 两份状态，极少场景下泛化略逊于精调 SGD+Momentum', en: '2x optimizer state memory; occasionally needs weight decay (AdamW)' },
  },
};

export const STAGE_ALGOS: Record<StageId, AnyAlgoId[]> = {
  'landscape-3d': ['pso', 'ga', 'sa', 'afsa', 'de', 'gwo', 'woa', 'abc'],
  'tsp-2d': ['aco', 'ga-tsp', 'sa-tsp', 'ts-tsp'],
  'grid-2d': ['astar', 'dijkstra', 'gbfs', 'rrt-star'],
  'gradient-3d': ['adam', 'sgd', 'momentum', 'rmsprop'],
};

/** 6 Classic Failure-Mode ("翻车实验室") 1-click presets so users understand WHY parameters matter */
export const FAILURE_PRESETS: FailurePreset[] = [
  {
    id: 'sa-quench',
    stage: 'landscape-3d',
    algo: 'sa',
    landscape: 'rastrigin',
    params: { t0: 15, alpha: 0.78, stepScale: 0.14 },
    title: { zh: '退火降温太快 → 冻死在局部坑', en: 'SA Cooling Too Fast → Frozen in Local Trap' },
    explanation: {
      zh: '把 α 压低到 0.78 后温度几步就归零，Metropolis 跳出概率瞬间消失，粒子直接淬火冻死在第一个次优小坑里。',
      en: 'With α=0.78, temperature collapses before escaping Rastrigin ripples, quenching the solver into a shallow trap.',
    },
  },
  {
    id: 'pso-explode',
    stage: 'landscape-3d',
    algo: 'pso',
    landscape: 'ackley',
    params: { popSize: 32, w: 1.2, c1: 1.5, c2: 1.5 },
    title: { zh: 'PSO 惯性过大 (w=1.2) → 粒子过冲震荡', en: 'PSO Excess Inertia (w=1.2) → Overshoot Divergence' },
    explanation: {
      zh: '惯性权重 w > 1 时速度持续自我放大，粒子在山谷上方反复来回冲过头，迟迟无法落地收敛。',
      en: 'When w > 1, velocity amplifies itself every step — particles repeatedly overshoot the basin instead of settling.',
    },
  },
  {
    id: 'ga-no-mut',
    stage: 'landscape-3d',
    algo: 'ga',
    landscape: 'schwefel',
    params: { popSize: 24, pc: 0.9, pm: 0.0, mutSigma: 0.1 },
    title: { zh: '遗传零变异 (pm=0) → 近亲早熟停滞', en: 'GA Zero Mutation (pm=0) → Premature Stagnation' },
    explanation: {
      zh: '关闭变异后种群基因只能在初始凸包内混合，多样性归零，在欺骗性 Schwefel 地形上永远跨不过去真最优！',
      en: 'Without mutation, diversity collapses to 0% and Schwefel’s deceptive valley traps the entire population.',
    },
  },
  {
    id: 'aco-lockin',
    stage: 'tsp-2d',
    algo: 'aco',
    tspMap: 'ring-trap',
    params: { ants: 24, alpha: 3.6, beta: 1.0, rho: 0.03 },
    title: { zh: '蚁群挥发过慢 (ρ=0.03) → 死锁劣质环路', en: 'ACO Slow Evaporation (ρ=0.03) → Suboptimal Lock-In' },
    explanation: {
      zh: 'α 过大且挥发率 ρ 极低时，早期随机走出的交叉路线信息素散不掉，后续蚂蚁全被错误正反馈带偏。',
      en: 'High α with tiny ρ=0.03 prevents bad early trails from fading, trapping the colony in a crossed ring loop.',
    },
  },
  {
    id: 'gbfs-utrap',
    stage: 'grid-2d',
    algo: 'gbfs',
    algoB: 'astar',
    gridPreset: 'u-trap',
    params: { hWeight: 1.0 },
    title: { zh: '贪心寻路撞 U 型墙 vs A* 最优绕行', en: 'GBFS Concave U-Trap Detour vs Optimal A*' },
    explanation: {
      zh: '开启双算法 PK：左侧 GBFS 盲目奔向终点一头扎进 U 型凹槽且路径并非最短；右侧 A* 兼顾 g(n) 稳稳找出严格最短路！',
      en: 'Arena PK: Left GBFS dives blindly into the concave U-pocket yielding a suboptimal detour, while Right A* guarantees the shortest path.',
    },
  },
  {
    id: 'afsa-blind',
    stage: 'landscape-3d',
    algo: 'afsa',
    landscape: 'rosenbrock',
    params: { popSize: 28, visual: 0.06, step: 0.28, delta: 0.85, tryNum: 3 },
    title: { zh: '鱼群视野过小步子太大 → 瞎游乱撞', en: 'AFSA Tiny Visual + Huge Step → Blind Overshoot' },
    explanation: {
      zh: 'Visual 视野比 Step 步长还小，鱼群看不清香蕉谷地势又一步迈过头，无法稳定沿狭长峡谷下行。',
      en: 'When Visual < Step, fish cannot perceive Rosenbrock’s narrow curved valley and constantly leap across the ridge.',
    },
  },
];

export const TEXT: Record<Language, Record<string, string>> = {
  zh: {
    subtitle: '可视化交互式算法原理实验室',
    modeSingle: '单算法精讲',
    modeArena: '双算法 PK 擂台',
    stage3d: '3D 地形 (8)',
    stageTsp: '2D 蚁群/TSP (4)',
    stageGrid: '2D 寻路 (4)',
    stageGrad: 'DL 梯度滚球 (4)',
    algoALabel: '主算法 (青色)',
    algoBLabel: 'PK 对手算法 (玫红)',
    problemLabel: '测试场景 / 地形',
    toolLabel: '交互画笔',
    toolOrbit: '旋转视角',
    toolPit: '点地形挖深坑',
    toolPeak: '点地形造山峰',
    clearBumps: '清空自绘地形',
    clearWalls: '清空障碍墙',
    tspHint: '提示：左键画布添加城市，右键已有城市删除',
    gridHint: '提示：左键拖拽画墙/擦墙，拖拽绿 S / 红 G 移位',
    paramsTitle: '超参数实时调节',
    noParams: '该经典算法无需额外超参数（纯确定性最优基准）',
    seedLabel: '随机种子 Seed',
    failureTitle: '1 键复现「经典翻车案例」',
    failurePlaceholder: '选择一个参数误区体验为什么会翻车...',
    play: '播放',
    pause: '暂停',
    step: '单步 +1',
    reset: '重置',
    speedLabel: '速度',
    chartTitle: '收敛曲线',
    narrationTitle: '本步原理解说',
    cardTitle: '算法原理速查卡',
    inspirationLabel: '自然灵感与直觉',
    formulaLabel: '核心数学公式',
    tuningLabel: '观察与调参指南',
    prosLabel: '优势',
    consLabel: '局限',
    exportBtn: '导出可运行代码 (Python / MATLAB)',
    exportTitle: '可运行代码导出（已同步当前参数与 Seed）',
    copyCode: '复制代码',
    copied: '已复制!',
    downloadCode: '下载源码文件',
    close: '关闭',
    bestFit: '当前最优',
    meanFit: '群体均值',
    diversity: '种群多样性',
    iterLabel: '迭代步',
    nfeLabel: '评估次数',
    visitedLabel: '探索节点',
    pathLenLabel: '路径长度',
    arenaWinA: 'A 领先',
    arenaWinB: 'B 领先',
    arenaTie: '打平',
    tspMaps: 'double-bridge:🐜 经典双桥觅食实验 (教科书原型),china22:中国22城实景,ring-trap:双环陷阱 (24城),clusters:五集群分布 (30城),random30:随机分布 (28城)',
    gridPresets: 'u-trap:经典 U 型凹墙陷阱,maze:多通道迷宫走廊,slalom:S 型连续绕障,random:随机障碍群',
    bridgeHint: '提示：点击上方短桥（或下方按钮）放置巨石堵住短桥，看蚁群如何动态重新开辟长桥！',
    blockShortBtn: '🪨 放巨石堵住短桥',
    unblockShortBtn: '✨ 移开短桥巨石',
    ga4BeatBtn: '🎬 四拍分幕教学',
    gradHint: '提示：按住 Shift + 点击 3D 曲面任意位置，重设 4 球统一起点！',
    recordBtn: '🎥 录屏 5s',
    exportCsvBtn: 'CSV',
    exportPngBtn: 'PNG',
    learningNotesTitle: '零基础学习笔记',
    learningNotesSub: '把画面、公式和算法步骤对照起来',
    beginnerMode: '新手模式',
    exitBeginnerMode: '退出新手模式',
    shareExperiment: '复制实验链接',
    shareCopied: '链接已复制',
    clarityMode: '简洁地形',
    clarityModeOn: '恢复地形细节',
    shortcutsButton: '快捷键',
    timelineLabel: '回放步骤',
    shortcutsTitle: '键盘快捷键',
    shortcutsBody: '空格 播放/暂停 · → 单步 +1 · R 重置 · B 新手模式 · L 中英切换 · ? 显示帮助',
  },
  en: {
    subtitle: 'Interactive Visual Algorithm Principle Lab',
    modeSingle: 'Single Deep-Dive',
    modeArena: 'Arena PK Race',
    stage3d: '3D Landscapes (8)',
    stageTsp: '2D Ants/TSP (4)',
    stageGrid: '2D Grid (4)',
    stageGrad: 'DL Gradients (4)',
    algoALabel: 'Algorithm A (Cyan)',
    algoBLabel: 'Arena Opponent B (Rose)',
    problemLabel: 'Benchmark / Map',
    toolLabel: 'Canvas Tool',
    toolOrbit: 'Orbit 3D',
    toolPit: 'Drop Pit',
    toolPeak: 'Raise Peak',
    clearBumps: 'Clear Bumps',
    clearWalls: 'Clear Walls',
    tspHint: 'Tip: Left-click canvas to add a city, right-click city to remove',
    gridHint: 'Tip: Drag to paint/erase walls; drag S or G markers to relocate',
    paramsTitle: 'Live Hyperparameters',
    noParams: 'Zero extra hyperparameters — exact deterministic baseline.',
    seedLabel: 'Random Seed',
    failureTitle: '1-Click "Failure Mode" Lab',
    failurePlaceholder: 'Pick a classic misconfiguration to watch it fail...',
    play: 'Play',
    pause: 'Pause',
    step: 'Step +1',
    reset: 'Reset',
    speedLabel: 'Speed',
    chartTitle: 'Convergence',
    narrationTitle: 'Live Step Narration',
    cardTitle: 'Algorithm Principle Card',
    inspirationLabel: 'Intuition & Origin',
    formulaLabel: 'Core Mathematical Update',
    tuningLabel: 'What to Watch & Tuning Guide',
    prosLabel: 'Strengths',
    consLabel: 'Trade-offs',
    exportBtn: 'Export Runnable Code (Python / MATLAB)',
    exportTitle: 'Runnable Code Export (Synced with Current Params & Seed)',
    copyCode: 'Copy Code',
    copied: 'Copied!',
    downloadCode: 'Download File',
    close: 'Close',
    bestFit: 'Best',
    meanFit: 'Mean',
    diversity: 'Diversity',
    iterLabel: 'Iter',
    nfeLabel: 'NFE',
    visitedLabel: 'Expanded',
    pathLenLabel: 'Path Len',
    arenaWinA: 'A Leads',
    arenaWinB: 'B Leads',
    arenaTie: 'Tied',
    tspMaps: 'double-bridge:🐜 Classic Double-Bridge Experiment,china22:China 22 Cities,ring-trap:Double Ring Trap (24),clusters:5 Clusters (30),random30:Random Scatter (28)',
    gridPresets: 'u-trap:Concave U-Trap,maze:Multi-Corridor Maze,slalom:S-Curve Slalom,random:Random Obstacles',
    bridgeHint: 'Tip: Click the upper Short Bridge (or button below) to drop a boulder and watch ants reroute!',
    blockShortBtn: '🪨 Block Short Bridge',
    unblockShortBtn: '✨ Remove Boulder',
    ga4BeatBtn: '🎬 4-Beat Story Mode',
    gradHint: 'Tip: Shift + Click anywhere on the 3D loss surface to drop all 4 balls from a new start!',
    recordBtn: '🎥 Rec 5s',
    exportCsvBtn: 'CSV',
    exportPngBtn: 'PNG',
    learningNotesTitle: 'Beginner Learning Notes',
    learningNotesSub: 'Match the animation, formula and algorithm steps',
    beginnerMode: 'Beginner mode',
    exitBeginnerMode: 'Exit beginner mode',
    shareExperiment: 'Copy experiment link',
    shareCopied: 'Link copied',
    clarityMode: 'Clear terrain',
    clarityModeOn: 'Restore terrain detail',
    shortcutsButton: 'Keys',
    timelineLabel: 'Replay step',
    shortcutsTitle: 'Keyboard shortcuts',
    shortcutsBody: 'Space play/pause · → step +1 · R reset · B beginner mode · L language · ? help',
  },
};
