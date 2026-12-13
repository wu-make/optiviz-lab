# OptiViz-Lab

[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-0ea5e9?style=flat-square)](https://wu-make.github.io/optiviz-lab/)
[![Algorithms](https://img.shields.io/badge/Algorithms-17_Families_%2F_20_Modes-10b981?style=flat-square)](#-algorithm-coverage)
[![Zero Install](https://img.shields.io/badge/Runtime-100%25_Client--Side_WebGL-f59e0b?style=flat-square)](#-quick-start)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate?style=flat-square)](LICENSE)

[中文文档 (README_CN.md)](./README_CN.md) · [**Launch Interactive Lab →**](https://wu-make.github.io/optiviz-lab/)

**OptiViz-Lab** is an interactive, zero-install browser workbench for understanding how metaheuristic optimization, swarm intelligence, and pathfinding algorithms actually move, converge, and fail.

Instead of staring at abstract dots or dry code logs, **every algorithm comes alive as its true biological or physical counterpart** at 60 FPS — **real 6-legged ants** crawling out of an ant nest while secreting glowing golden pheromones, **biological organisms undergoing Darwinian selection with a live DNA chromosome crossover & mutation microscope**, **flapping 3D bird flocks (PSO)**, **swimming koi fish (AFSA)**, **striped buzzing honeybees (ABC)**, **bubble-net humpback whales (WOA)**, **hunting wolf packs (GWO)**, a **molten sparking annealing furnace (SA)**, and **autonomous LiDAR rovers** navigating obstacles — all backed by deterministic math kernels and 1-click runnable **Python (NumPy)** / **MATLAB (`.m`)** code export.

![OptiViz-Lab 3D PSO Landscape Preview](docs/preview.png)

---

## Try It Live (Direct Deep-Links)

No installation, backend, or API keys required — everything runs locally in your browser:

- **🐜 Classic Ant Double-Bridge Experiment (Click Short Bridge to Drop Boulder!)**: [Open Live](https://wu-make.github.io/optiviz-lab/?stage=tsp-2d&algo=aco&tspMap=double-bridge)
- **⚡ Deep Learning 4-Ball 3D Race (SGD vs Momentum vs RMSProp vs Adam)**: [Open Live](https://wu-make.github.io/optiviz-lab/?stage=gradient-3d&algo=adam&surface=ravine)
- **🧬 3D Biology Lab · Genetic Algorithm (GA) 4-Beat Story Mode & DNA Crossover**: [Open Live](https://wu-make.github.io/optiviz-lab/?stage=landscape-3d&algo=ga&landscape=rastrigin&ga4beat=1)
- **🐝 3D Ecological Stage · Striped Bees (ABC) & Blooming/Wilting 3D Flowers**: [Open Live](https://wu-make.github.io/optiviz-lab/?stage=landscape-3d&algo=abc&landscape=rastrigin)
- **2D Grid Arena · Autonomous Rovers A\* vs Dijkstra on Concave U-Trap**: [Open Live](https://wu-make.github.io/optiviz-lab/?stage=grid-2d&algo=astar&algoB=dijkstra&arena=1&grid=u-trap)

---

## Visual Tour

| Ant Double-Bridge Experiment (Dynamic Boulder Rerouting) | Deep Learning 4-Ball Race: SGD vs Momentum vs RMSProp vs Adam |
| :---: | :---: |
| ![Ant Double-Bridge Experiment](docs/double_bridge.png) | ![Deep Learning 4-Ball Race](docs/dl_gradient.png) |

| Biological GA: 4-Beat Story Mode + Live DNA Crossover Lab | 3D Ecological Stage: Striped Bees & Blooming Nectar Flowers |
| :---: | :---: |
| ![Biological GA DNA Lab](docs/ga_bio.png) | ![3D Bees & Blooming Flowers](docs/eco_bees.png) |

| 2D TSP: 28 Real Crawling Ants on China 22 Cities | 2D Grid Split Arena: Autonomous Rovers A* (335) vs Dijkstra (794) |
| :---: | :---: |
| ![TSP ACO Crawling Ants](docs/tsp_aco.png) | ![Grid Split Arena](docs/grid_arena.png) |

---

## Algorithm Coverage

OptiViz-Lab implements **13 distinct algorithmic families (16 interactive modes)** across three physical problem stages, each backed by deterministic `SeededRNG` kernels (not faked animations):

### Stage 1 — 3D Continuous Landscape Optimization
Benchmarks: `Rastrigin`, `Ackley`, `Rosenbrock`, `Sphere`, `Schwefel` — plus interactive **click-to-sculpt** tools to drop custom pits or raise peaks directly on the 3D mesh.

| Algorithm | Family | On-Canvas Mechanistic Overlay | Typical Strength |
| :--- | :--- | :--- | :--- |
| **PSO** (Particle Swarm) | Swarm | 3-vector arrows on Particle #0: Inertia (blue), Cognitive `pBest` (green), Social `gBest` (gold) | Fast continuous convergence, minimal tuning |
| **GA** (Real-Coded Genetic) | Evolutionary | Elite gold markers + pink mutated offspring linked to parent coordinates | Robust global coverage, mixed-variable friendly |
| **SA** (Simulated Annealing) | Physics | Cooling thermal halo (red → blue), jump vector, live Metropolis $P = e^{-\Delta E/T}$ readout | Escaping local optima with O(1) memory |
| **AFSA** (Artificial Fish Swarm) | Swarm | Cyan `Visual` perception circle + live Follow / Swarm / Forage / Random behavior tag | Crowding factor $\delta$ prevents swarm collapse |
| **DE** (Differential Evolution) | Evolutionary | Live difference vector $(x_{r2} - x_{r3})$ & base-to-mutant jump triangle | Self-adapting step scale; excels on Rosenbrock/Rastrigin |
| **GWO** (Grey Wolf Optimizer) | Swarm | Live $\alpha / \beta / \delta$ leadership encircling triangle guiding $\omega$ wolves | Nearly parameter-free smooth convergence |
| **WOA** (Whale Optimization) | Swarm | Shrinking encirclement & logarithmic bubble-net spiral trajectories | Natural exploration-to-exploitation transition |
| **ABC** (Artificial Bee Colony) | Swarm | Employed/Onlooker recruitment + flashing red Scout bees respawning after `limit` | Strong trap-escape on deceptive landscapes (Schwefel) |

### Stage 2 — 2D Traveling Salesman Problem (TSP)
Maps: `China 22 Cities`, `Double Ring Trap (24)`, `5 Clusters (30)`, `Random (28)` — left-click anywhere to add cities, right-click a city to remove it.

| Algorithm | Mechanism Visualized | Typical Strength |
| :--- | :--- | :--- |
| **ACO** (Ant Colony) | Real-time glowing gold pheromone matrix $\tau_{ij}$ + distance visibility $\eta_{ij}$ | Graph-construction positive feedback |
| **GA-TSP** | Order Crossover (OX) permutation recombination + 2-opt segment inversion | Fast parallel crossing removal |
| **SA-TSP** | 2-opt edge reversals (amber highlight) + Metropolis cooling | Simple, very low cost per step |
| **Tabu Search (TS-TSP)** | Short-term tabu edge tenure memory + aspiration criterion override | Industrial VRP/routing staple with no random cycling |

### Stage 3 — 2D Grid Pathfinding & Continuous Motion Planning
Presets: `Concave U-Trap`, `Multi-Corridor Maze`, `S-Curve Slalom`, `Random Obstacles` — drag to paint/erase walls and drag `S`/`G` markers live.

| Algorithm | Objective Function | Verified Benchmark on U-Trap (`38×24`) |
| :--- | :--- | :--- |
| **A\*** | $f(n) = g(n) + w\cdot h(n)$ | Optimal length `36.21`, **335** nodes expanded (**57.8% fewer** than Dijkstra) |
| **Dijkstra** | $f(n) = g(n)$ | Optimal length `36.21`, **794** nodes expanded (uniform ripple wavefront) |
| **GBFS** (Greedy Best-First) | $f(n) = h(n)$ | Suboptimal length `39.73` — dives into concave pocket before detouring |
| **RRT\*** | Continuous tree + neighborhood Rewire | Grid-free asymptotically optimal tree straightening (robotics standard) |

---

## Key Features

- **1-Click Failure-Mode Lab**: Reproduce 6 textbook pitfalls in one click — SA quenching too fast ($\alpha=0.78$), PSO inertia overshoot ($w=1.2$), GA zero-mutation premature convergence ($p_m=0$), ACO pheromone lock-in ($\rho=0.03$), GBFS concave U-trap detour vs A\*, and AFSA blind stride ($\text{Visual} < \text{Step}$).
- **Arena PK Race**: Compare any two algorithms side-by-side on identical 3D surfaces, TSP city sets, or split-screen Grid maps with synchronized random seeds and live dual convergence curves.
- **KaTeX Principle Cards & Live Step Narration**: Every step narrates *why* agents moved, paired with rendered LaTeX update equations, parameter tuning guides, and pros/trade-offs (Chinese & English toggle).
- **1-Click WebM Video Recorder + Paper-Ready CSV & PNG Export**: Click `🎥 Rec 5s` to capture a 5-second `.webm` demo directly from any 3D/2D stage for PPT slides or social videos, or export `.csv` telemetry & 2x High-DPI `.png` convergence charts.
- **Runnable Python & MATLAB Exporter**: Click `</> Code` to copy or download a standalone `.py` (NumPy) or `.m` (MATLAB) script pre-filled with your active hyperparameters, benchmark function / city coordinates, and seed.

---

## Local Development & Verification

```bash
git clone https://github.com/wu-make/optiviz-lab.git
cd optiviz-lab
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

Run the automated verification suite (checks convergence & seed determinism across all 8 continuous algorithms, 4 TSP solvers, 4 pathfinding algorithms including A\* vs Dijkstra optimality invariants, and compiles/executes exported Python scripts):

```bash
node --input-type=module -e "import { createServer } from 'vite'; const s = await createServer({ server: { middlewareMode: true }, appType: 'custom' }); try { await s.ssrLoadModule('/scripts/verify-all.ts'); } finally { await s.close(); }"
```

---

## Tech Stack

- **TypeScript + Vite** — strict typed kernels & fast static bundling
- **Three.js (WebGL)** — 3D topographic surface meshing, raycast terrain sculpting, mechanistic vector overlays
- **HTML5 2D Canvas** — High-DPI TSP pheromone renderer, split-screen Grid / RRT\* planner, zero-dependency convergence plotter
- **KaTeX** — crisp mathematical typesetting in-browser

## License

MIT © [wu-make](https://github.com/wu-make)
