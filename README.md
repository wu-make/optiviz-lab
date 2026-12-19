# OptiViz-Lab

[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-0ea5e9?style=flat-square)](https://wu-make.github.io/optiviz-lab/)
[![Algorithms](https://img.shields.io/badge/Algorithms-17_Families_%2F_20_Modes-10b981?style=flat-square)](#-algorithm-coverage)
[![Zero Install](https://img.shields.io/badge/Runtime-100%25_Client--Side_WebGL-f59e0b?style=flat-square)](#-quick-start)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate?style=flat-square)](LICENSE)

[中文文档 (README_CN.md)](./README_CN.md) · [**Launch Interactive Lab →**](https://wu-make.github.io/optiviz-lab/)

**OptiViz-Lab** is an interactive, zero-install browser workbench for understanding how metaheuristic optimization, swarm intelligence, and pathfinding algorithms actually move, converge, and fail.

The home page offers four interactive models. Each simulation drives its own animation, event inspector and counters. Open the comparison link to explore the corresponding optimizer in the workbench.

| Experiment | Try this | What drives the result |
| --- | --- | --- |
| Ant trails `?lab=ants` | Add sugar, block a trail or erase the scent. Track a scout to see its last choice probabilities. | 84 workers search locally on a mesh. Loaded ants retrace remembered routes, repair blocked segments and reinforce successful paths. |
| Moth camouflage `?lab=moths` | Change the bark and compare generations. Inspect a family to trace the inherited bits. | Contrast affects predation. Fifteen survivors produce 24 offspring by single-point crossover and independent mutation. The close-up preferentially shows an actual mutation when one occurs. |
| Schooling `?lab=fish` | Feed the koi and change their visual range or crowding threshold. | Nearby food, neighbours and separation drive each fish. Food disappears on contact with a mouth. |
| Annealing `?lab=heat` | Compare gradual cooling, quenching and reheating. | 119 particles move under a 2D Lennard-Jones potential with Metropolis acceptance. Links show near-equilibrium distances. |

These are simplified teaching models. The 12-bit moth genome and predation rates are experimental assumptions. The lab uses a fixed simulation step. Append `&seed=42&paused=1` to start from a reproducible state. Reset preserves experimental parameters.

![Ant foraging](docs/field-ants.png)

![Inheritance and mutation](docs/field-moths.png)

---

## Try It Live (Direct Deep-Links)

No installation, backend, or API keys required — everything runs locally in your browser:

- **🐜 Classic Ant Double-Bridge Experiment (Click Short Bridge to Drop Boulder!)**: [Open Live](https://wu-make.github.io/optiviz-lab/?stage=tsp-2d&algo=aco&tspMap=double-bridge)
- **⚡ Deep Learning 4-Ball 3D Race (SGD vs Momentum vs RMSProp vs Adam)**: [Open Live](https://wu-make.github.io/optiviz-lab/?stage=gradient-3d&algo=adam&surface=ravine)
- **🧬 Real-coded GA · Blending and mutation**: [Open Live](https://wu-make.github.io/optiviz-lab/?stage=landscape-3d&algo=ga&landscape=rastrigin&ga4beat=1)
- **🐝 3D Ecological Stage · Striped Bees (ABC) & Blooming/Wilting 3D Flowers**: [Open Live](https://wu-make.github.io/optiviz-lab/?stage=landscape-3d&algo=abc&landscape=rastrigin)
- **2D Grid Arena · Autonomous Rovers A\* vs Dijkstra on Concave U-Trap**: [Open Live](https://wu-make.github.io/optiviz-lab/?stage=grid-2d&algo=astar&algoB=dijkstra&arena=1&grid=u-trap)

---

## Visual Tour

| Ant Double-Bridge Experiment (Dynamic Boulder Rerouting) | Deep Learning 4-Ball Race: SGD vs Momentum vs RMSProp vs Adam |
| :---: | :---: |
| ![Ant Double-Bridge Experiment](docs/double_bridge.png) | ![Deep Learning 4-Ball Race](docs/dl_gradient.png) |

| Real-coded GA · Parent coordinates and mutation | 3D Ecological Stage: Striped Bees & Blooming Nectar Flowers |
| :---: | :---: |
| ![Real-coded GA](docs/ga-real.png) | ![3D Bees & Blooming Flowers](docs/eco_bees.png) |

| 2D TSP: 28 Real Crawling Ants on China 22 Cities | 2D Grid Split Arena: Autonomous Rovers A* (335) vs Dijkstra (794) |
| :---: | :---: |
| ![TSP ACO Crawling Ants](docs/tsp_aco.png) | ![Grid Split Arena](docs/grid_arena.png) |

---

## Algorithm Coverage

The workbench covers **17 algorithm families in 20 interactive modes** across four stages.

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

### Stage 4 — Gradient optimization

Compare SGD, Momentum, RMSProp and Adam from a shared starting point on a ravine, saddle, Rosenbrock or Beale surface.

---

## Key Features

- **1-Click Failure-Mode Lab**: Reproduce 6 textbook pitfalls in one click — SA quenching too fast ($\alpha=0.78$), PSO inertia overshoot ($w=1.2$), GA zero-mutation premature convergence ($p_m=0$), ACO pheromone lock-in ($\rho=0.03$), GBFS concave U-trap detour vs A\*, and AFSA blind stride ($\text{Visual} < \text{Step}$).
- **Arena PK Race**: Compare any two algorithms side-by-side on identical 3D surfaces, TSP city sets, or split-screen Grid maps with synchronized random seeds and live dual convergence curves.
- **KaTeX Principle Cards & Live Step Narration**: Every step narrates *why* agents moved, paired with rendered LaTeX update equations, parameter tuning guides, and pros/trade-offs (Chinese & English toggle).
- **1-Click WebM Video Recorder + Paper-Ready CSV & PNG Export**: Click `🎥 Rec 5s` to capture a 5-second `.webm` demo directly from any 3D/2D stage for PPT slides or social videos, or export `.csv` telemetry & 2x High-DPI `.png` convergence charts.
- **Runnable Python & MATLAB Exporter**: Click `</> Code` to copy or download a standalone `.py` (NumPy) or `.m` (MATLAB) script pre-filled with your active hyperparameters, benchmark function / city coordinates, and seed.

### Beginner Learning Notes

The right panel now follows the selected algorithm with four expandable sections: a one-sentence explanation, how the scene maps to the update rule, a mini glossary, and the model boundary. `A− / 100% / A+` controls the note size for classroom projection, mobile reading and step-by-step teaching.

The notes distinguish natural inspiration, physical analogy and engineering search. Ants, wolves, whales and bees use corresponding swarm rules. DE, A*, Dijkstra, RRT* and gradient optimizers explicitly state that the animal, tree and rolling-ball scenes are visual explanations of numerical updates.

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

`npm test` also checks that all 20 algorithms have complete beginner notes, then checks resource accounting, continuity, inheritance, environmental selection and particle energy before running the workbench regression suite. Python and NumPy are needed to compile-check all 20 Python exports and execute five of them. `npm run offline` builds a self-contained `dist/OptiViz-Lab.html`.

```bash
npm test
npm run offline
```

---

## Tech Stack

- **TypeScript + Vite** — strict typed kernels & fast static bundling
- **Three.js (WebGL)** — 3D topographic surface meshing, raycast terrain sculpting, mechanistic vector overlays
- **HTML5 2D Canvas** — High-DPI TSP pheromone renderer, split-screen Grid / RRT\* planner, zero-dependency convergence plotter
- **KaTeX** — crisp mathematical typesetting in-browser

## License

MIT © [wu-make](https://github.com/wu-make)
