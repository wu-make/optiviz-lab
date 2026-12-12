import type { CityNode, Language, TspAlgoId, TspMapId, TspStepSnapshot } from '../types';
import { SeededRNG } from './rng';

/** Normalized geographic layout of 22 major Chinese cities (great for demos & math modeling!) */
const CHINA_22_CITIES: CityNode[] = [
  { x: 0.72, y: 0.28, name: '北京' },
  { x: 0.75, y: 0.33, name: '天津' },
  { x: 0.88, y: 0.14, name: '哈尔滨' },
  { x: 0.83, y: 0.24, name: '沈阳' },
  { x: 0.84, y: 0.56, name: '上海' },
  { x: 0.81, y: 0.60, name: '杭州' },
  { x: 0.78, y: 0.54, name: '南京' },
  { x: 0.74, y: 0.42, name: '济南' },
  { x: 0.67, y: 0.47, name: '郑州' },
  { x: 0.68, y: 0.59, name: '武汉' },
  { x: 0.66, y: 0.68, name: '长沙' },
  { x: 0.71, y: 0.83, name: '广州' },
  { x: 0.74, y: 0.86, name: '深圳' },
  { x: 0.81, y: 0.73, name: '福州' },
  { x: 0.56, y: 0.50, name: '西安' },
  { x: 0.48, y: 0.60, name: '成都' },
  { x: 0.54, y: 0.64, name: '重庆' },
  { x: 0.46, y: 0.78, name: '昆明' },
  { x: 0.46, y: 0.45, name: '兰州' },
  { x: 0.21, y: 0.26, name: '乌鲁木齐' },
  { x: 0.24, y: 0.65, name: '拉萨' },
  { x: 0.61, y: 0.85, name: '南宁' },
];

export function generateTspMap(mapId: TspMapId, seed = 42): CityNode[] {
  const rng = new SeededRNG(seed);
  if (mapId === 'china22') {
    return CHINA_22_CITIES.map((c) => ({ ...c }));
  }
  if (mapId === 'ring-trap') {
    // Concentric double ring (classic TSP trap where greedy crosses between rings)
    const pts: CityNode[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      pts.push({ x: 0.5 + Math.cos(a) * 0.38, y: 0.5 + Math.sin(a) * 0.36 });
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      pts.push({ x: 0.5 + Math.cos(a) * 0.17, y: 0.5 + Math.sin(a) * 0.16 });
    }
    return pts;
  }
  if (mapId === 'clusters') {
    const centers = [
      [0.22, 0.25],
      [0.78, 0.24],
      [0.5, 0.52],
      [0.24, 0.78],
      [0.78, 0.78],
    ];
    const pts: CityNode[] = [];
    for (const [cx, cy] of centers) {
      for (let i = 0; i < 6; i++) {
        pts.push({
          x: Math.max(0.06, Math.min(0.94, cx + rng.range(-0.09, 0.09))),
          y: Math.max(0.08, Math.min(0.92, cy + rng.range(-0.09, 0.09))),
        });
      }
    }
    return pts;
  }
  const pts: CityNode[] = [];
  for (let i = 0; i < 28; i++) {
    pts.push({ x: rng.range(0.08, 0.92), y: rng.range(0.1, 0.9) });
  }
  return pts;
}

export function tourLength(tour: number[], dist: number[][]): number {
  let len = 0;
  const n = tour.length;
  for (let i = 0; i < n; i++) {
    len += dist[tour[i]][tour[(i + 1) % n]];
  }
  return len;
}

function twoOptReverse(tour: number[], i: number, j: number): number[] {
  const next = [...tour];
  let l = i;
  let r = j;
  while (l < r) {
    const tmp = next[l];
    next[l] = next[r];
    next[r] = tmp;
    l++;
    r--;
  }
  return next;
}

export class TspOptimizer {
  public readonly algoId: TspAlgoId;
  private cities: CityNode[];
  private dist: number[][];
  private params: Record<string, number>;
  private rng: SeededRNG;

  private iteration = 0;
  private nfe = 0;
  private bestTour: number[] = [];
  private bestLen = Infinity;
  private currentTour: number[] = [];
  private currentLen = Infinity;
  private meanLen = Infinity;
  private diversity = 100;
  private highlightEdges: Array<[number, number]> = [];
  private narration: Record<Language, string> = { zh: '已加载城市地图', en: 'City map loaded' };

  // ACO state
  private tau: number[][] = [];
  private lastAntTours: number[][] = [];
  // GA-TSP population
  private gaPop: Array<{ tour: number[]; len: number }> = [];
  private lastGaEvent: TspStepSnapshot['gaTspEvent'] = undefined;
  // SA-TSP state
  private saTemp = 1.0;
  private lastAcceptProb = 1.0;
  // Tabu Search state
  private tabuMap = new Map<string, number>();

  constructor(
    algoId: TspAlgoId,
    cities: CityNode[],
    params: Record<string, number>,
    seed: number
  ) {
    this.algoId = algoId;
    this.cities = cities;
    this.params = { ...params };
    this.rng = new SeededRNG(seed);

    const n = cities.length;
    this.dist = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) =>
        Math.hypot(cities[i].x - cities[j].x, cities[i].y - cities[j].y)
      )
    );

    this.init();
  }

  private evalTour(t: number[]): number {
    this.nfe++;
    return tourLength(t, this.dist);
  }

  private init(): void {
    const n = this.cities.length;
    const base = Array.from({ length: n }, (_, i) => i);
    this.currentTour = this.rng.shuffle([...base]);
    this.currentLen = this.evalTour(this.currentTour);
    this.bestTour = [...this.currentTour];
    this.bestLen = this.currentLen;
    this.meanLen = this.currentLen;

    if (this.algoId === 'aco') {
      this.tau = Array.from({ length: n }, () => new Array(n).fill(1.0));
    } else if (this.algoId === 'ga-tsp') {
      const popSize = Math.max(12, Math.round(this.params.popSize ?? 40));
      this.gaPop = [];
      for (let i = 0; i < popSize; i++) {
        const t = this.rng.shuffle([...base]);
        const len = this.evalTour(t);
        this.gaPop.push({ tour: t, len });
        if (len < this.bestLen) {
          this.bestLen = len;
          this.bestTour = [...t];
        }
      }
      this.currentTour = [...this.bestTour];
      this.currentLen = this.bestLen;
    } else if (this.algoId === 'sa-tsp') {
      this.saTemp = this.params.t0 ?? 0.6;
    } else {
      this.tabuMap.clear();
    }

    this.narration = {
      zh: `共 ${n} 座城市，初始路径长度 L = ${this.bestLen.toFixed(3)}`,
      en: `${n} cities loaded. Initial tour length L = ${this.bestLen.toFixed(3)}`,
    };
  }

  public step(): TspStepSnapshot {
    this.iteration++;
    this.highlightEdges = [];

    if (this.algoId === 'aco') this.stepACO();
    else if (this.algoId === 'ga-tsp') this.stepGA();
    else if (this.algoId === 'sa-tsp') this.stepSA();
    else this.stepTabu();

    return this.getSnapshot();
  }

  /** 1. Ant Colony Optimization (ACO with pheromone deposit & evaporation) */
  private stepACO(): void {
    const n = this.cities.length;
    const numAnts = Math.max(8, Math.round(this.params.ants ?? 28));
    const alpha = this.params.alpha ?? 1.2;
    const beta = this.params.beta ?? 3.0;
    const rho = this.params.rho ?? 0.3;
    const Q = 2.0;

    const tours: Array<{ tour: number[]; len: number }> = [];
    let lenSum = 0;
    let iterBest = { tour: this.bestTour, len: Infinity };

    for (let k = 0; k < numAnts; k++) {
      const start = this.rng.int(0, n - 1);
      const visited = new Uint8Array(n);
      const tour = [start];
      visited[start] = 1;

      for (let s = 1; s < n; s++) {
        const cur = tour[s - 1];
        let probSum = 0;
        const probs = new Float64Array(n);
        for (let nxt = 0; nxt < n; nxt++) {
          if (visited[nxt]) continue;
          const d = Math.max(1e-4, this.dist[cur][nxt]);
          const val = Math.pow(this.tau[cur][nxt], alpha) * Math.pow(1 / d, beta);
          probs[nxt] = val;
          probSum += val;
        }

        let r = this.rng.next() * probSum;
        let chosen = -1;
        for (let nxt = 0; nxt < n; nxt++) {
          if (visited[nxt]) continue;
          r -= probs[nxt];
          if (r <= 0) {
            chosen = nxt;
            break;
          }
        }
        if (chosen === -1) {
          chosen = visited.indexOf(0);
        }
        visited[chosen] = 1;
        tour.push(chosen);
      }

      const len = this.evalTour(tour);
      lenSum += len;
      tours.push({ tour, len });
      if (len < iterBest.len) iterBest = { tour, len };
      if (len < this.bestLen) {
        this.bestLen = len;
        this.bestTour = [...tour];
      }
    }

    // Pheromone evaporation
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        this.tau[i][j] = Math.max(0.05, this.tau[i][j] * (1 - rho));
      }
    }

    // Ant pheromone deposit + elitist boost
    for (const { tour, len } of tours) {
      const dep = Q / Math.max(1e-4, len);
      for (let i = 0; i < n; i++) {
        const a = tour[i];
        const b = tour[(i + 1) % n];
        this.tau[a][b] += dep;
        this.tau[b][a] += dep;
      }
    }
    const eliteDep = (2.0 * Q) / Math.max(1e-4, this.bestLen);
    for (let i = 0; i < n; i++) {
      const a = this.bestTour[i];
      const b = this.bestTour[(i + 1) % n];
      this.tau[a][b] += eliteDep;
      this.tau[b][a] += eliteDep;
    }

    this.currentTour = iterBest.tour;
    this.currentLen = iterBest.len;
    this.lastAntTours = tours.map((t) => t.tour);
    this.meanLen = lenSum / numAnts;
    this.diversity = Number(Math.min(100, ((this.meanLen - this.bestLen) / Math.max(0.01, this.bestLen)) * 180).toFixed(1));

    this.narration = {
      zh: `第 ${this.iteration} 轮 [蚁群 ACO]：${numAnts} 只蚂蚁依据信息素(α=${alpha.toFixed(1)})与距离启发(β=${beta.toFixed(1)})寻路并正反馈加强短路径，最优 L = ${this.bestLen.toFixed(3)}`,
      en: `Iter ${this.iteration} [ACO]: ${numAnts} ants traverse via pheromone (α=${alpha.toFixed(1)}) & heuristic (β=${beta.toFixed(1)}). Best L = ${this.bestLen.toFixed(3)}`,
    };
  }

  /** 2. Order-Crossover Genetic Algorithm for TSP (GA-TSP) */
  private stepGA(): void {
    const n = this.cities.length;
    const popSize = this.gaPop.length;
    const pm = this.params.pm ?? 0.25;

    this.gaPop.sort((a, b) => a.len - b.len);
    const nextPop = [
      { tour: [...this.gaPop[0].tour], len: this.gaPop[0].len },
      { tour: [...this.gaPop[1].tour], len: this.gaPop[1].len },
    ];

    const pickParent = (): number[] => {
      const a = this.gaPop[this.rng.int(0, popSize - 1)];
      const b = this.gaPop[this.rng.int(0, popSize - 1)];
      return a.len <= b.len ? a.tour : b.tour;
    };

    const orderCrossover = (p1: number[], p2: number[]): { child: number[]; cutStart: number; cutEnd: number } => {
      const i = this.rng.int(0, n - 2);
      const j = this.rng.int(i + 1, n - 1);
      const child = new Array<number>(n).fill(-1);
      const used = new Uint8Array(n);
      for (let k = i; k <= j; k++) {
        child[k] = p1[k];
        used[p1[k]] = 1;
      }
      let ptr = (j + 1) % n;
      for (let k = 0; k < n; k++) {
        const gene = p2[(j + 1 + k) % n];
        if (!used[gene]) {
          child[ptr] = gene;
          ptr = (ptr + 1) % n;
        }
      }
      return { child, cutStart: i, cutEnd: j };
    };

    let lenSum = nextPop[0].len + nextPop[1].len;
    this.lastGaEvent = undefined;
    while (nextPop.length < popSize) {
      const p1 = pickParent();
      const p2 = pickParent();
      const oxRes = orderCrossover(p1, p2);
      let child = oxRes.child;
      let mutated = false;
      let mutA: number | undefined;
      let mutB: number | undefined;
      if (this.rng.next() < pm) {
        // 2-opt segment inversion mutation
        const a = this.rng.int(0, n - 2);
        const b = this.rng.int(a + 1, n - 1);
        child = twoOptReverse(child, a, b);
        mutated = true;
        mutA = a;
        mutB = b;
      }
      if (!this.lastGaEvent) {
        this.lastGaEvent = {
          parentA: [...p1],
          parentB: [...p2],
          child: [...child],
          cutStart: oxRes.cutStart,
          cutEnd: oxRes.cutEnd,
          mutated,
          mutA,
          mutB,
        };
      }
      const len = this.evalTour(child);
      lenSum += len;
      nextPop.push({ tour: child, len });
      if (len < this.bestLen) {
        this.bestLen = len;
        this.bestTour = [...child];
      }
    }

    this.gaPop = nextPop;
    this.gaPop.sort((a, b) => a.len - b.len);
    this.currentTour = [...this.gaPop[0].tour];
    this.currentLen = this.gaPop[0].len;
    this.meanLen = lenSum / popSize;
    this.diversity = Number(Math.min(100, ((this.meanLen - this.bestLen) / Math.max(0.01, this.bestLen)) * 200).toFixed(1));

    this.narration = {
      zh: `第 ${this.iteration} 代 [遗传 GA-TSP]：顺序交叉(OX)保留合法城市序列，2-opt 片段倒位变异解开交叉边，最优 L = ${this.bestLen.toFixed(3)}`,
      en: `Gen ${this.iteration} [GA-TSP]: Order Crossover (OX) + 2-opt inversion mutation untangles tour crossings. Best L = ${this.bestLen.toFixed(3)}`,
    };
  }

  /** 3. Simulated Annealing for TSP (2-opt neighborhood) */
  private stepSA(): void {
    const n = this.cities.length;
    const cooling = this.params.cooling ?? 0.985;
    const innerSteps = 12;

    let acceptedCount = 0;
    for (let s = 0; s < innerSteps; s++) {
      const i = this.rng.int(0, n - 2);
      const j = this.rng.int(i + 1, n - 1);
      const cand = twoOptReverse(this.currentTour, i, j);
      const candLen = this.evalTour(cand);
      const dE = candLen - this.currentLen;
      const prob = dE <= 0 ? 1 : Math.exp(-dE / Math.max(1e-6, this.saTemp));
      this.lastAcceptProb = prob;

      if (dE <= 0 || this.rng.next() < prob) {
        this.currentTour = cand;
        this.currentLen = candLen;
        this.highlightEdges = [
          [cand[i], cand[(i - 1 + n) % n]],
          [cand[j], cand[(j + 1) % n]],
        ];
        acceptedCount++;
        if (candLen < this.bestLen) {
          this.bestLen = candLen;
          this.bestTour = [...cand];
        }
      }
    }

    this.meanLen = this.currentLen;
    this.diversity = Number(Math.min(100, (this.saTemp / Math.max(0.01, this.params.t0 ?? 0.6)) * 100).toFixed(1));
    this.narration = {
      zh: `第 ${this.iteration} 轮 [退火 SA-TSP · T=${this.saTemp.toFixed(4)}]：随机 2-opt 翻转本轮接受 ${acceptedCount}/${innerSteps} 次，最优 L = ${this.bestLen.toFixed(3)}`,
      en: `Step ${this.iteration} [SA-TSP · T=${this.saTemp.toFixed(4)}]: Accepted ${acceptedCount}/${innerSteps} 2-opt reversals. Best L = ${this.bestLen.toFixed(3)}`,
    };
    this.saTemp = Math.max(0.0005, this.saTemp * cooling);
  }

  /** 4. Tabu Search for TSP (Deterministic 2-opt neighborhood + Tabu Tenure + Aspiration) */
  private stepTabu(): void {
    const n = this.cities.length;
    const tenure = Math.max(3, Math.round(this.params.tenure ?? 12));

    let bestMove: { i: number; j: number; tour: number[]; len: number; key: string } | null = null;
    const samplePairs = Math.min(80, (n * (n - 1)) / 2);

    for (let k = 0; k < samplePairs; k++) {
      const i = this.rng.int(0, n - 2);
      const j = this.rng.int(i + 1, n - 1);
      const a = this.currentTour[i];
      const b = this.currentTour[j];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      const tabuUntil = this.tabuMap.get(key) ?? -1;
      const isTabu = tabuUntil > this.iteration;

      const cand = twoOptReverse(this.currentTour, i, j);
      const candLen = this.evalTour(cand);

      // Aspiration criterion: override tabu if strictly improves global best!
      if (isTabu && candLen >= this.bestLen) continue;
      if (!bestMove || candLen < bestMove.len) {
        bestMove = { i, j, tour: cand, len: candLen, key };
      }
    }

    if (bestMove) {
      this.currentTour = bestMove.tour;
      this.currentLen = bestMove.len;
      this.tabuMap.set(bestMove.key, this.iteration + tenure);
      this.highlightEdges = [
        [bestMove.tour[bestMove.i], bestMove.tour[bestMove.j]],
      ];
      if (bestMove.len < this.bestLen) {
        this.bestLen = bestMove.len;
        this.bestTour = [...bestMove.tour];
      }
    }

    // Prune expired tabu entries
    for (const [k, exp] of this.tabuMap.entries()) {
      if (exp <= this.iteration) this.tabuMap.delete(k);
    }

    this.meanLen = this.currentLen;
    this.diversity = Number(Math.min(100, (this.tabuMap.size / Math.max(1, tenure)) * 100).toFixed(1));
    this.narration = {
      zh: `第 ${this.iteration} 步 [禁忌搜索 TS]：遍历 2-opt 邻域择优移动，当前禁忌表锁定 ${this.tabuMap.size} 条边防止兜圈（满足破禁准则可突破），最优 L = ${this.bestLen.toFixed(3)}`,
      en: `Step ${this.iteration} [Tabu Search]: Best non-tabu 2-opt move (${this.tabuMap.size} edges locked in tabu list; aspiration active). Best L = ${this.bestLen.toFixed(3)}`,
    };
  }

  public getSnapshot(): TspStepSnapshot {
    let normTau: number[][] | undefined;
    if (this.algoId === 'aco' && this.tau.length > 0) {
      let maxT = 1e-6;
      for (const row of this.tau) {
        for (const v of row) if (v > maxT) maxT = v;
      }
      normTau = this.tau.map((row) => row.map((v) => v / maxT));
    }

    let tabuEdges: Array<[number, number]> | undefined;
    if (this.algoId === 'ts-tsp') {
      tabuEdges = [];
      for (const k of this.tabuMap.keys()) {
        const [aStr, bStr] = k.split('-');
        tabuEdges.push([Number(aStr), Number(bStr)]);
      }
    }

    return {
      iteration: this.iteration,
      nfe: this.nfe,
      bestTour: this.bestTour,
      bestLength: this.bestLen,
      currentTour: this.currentTour,
      currentLength: this.currentLen,
      meanLength: this.meanLen,
      diversity: this.diversity,
      pheromone: normTau,
      antTours: this.algoId === 'aco' ? this.lastAntTours : undefined,
      gaTspEvent: this.algoId === 'ga-tsp' ? this.lastGaEvent : undefined,
      tabuEdges,
      highlightEdges: this.highlightEdges,
      temperature: this.algoId === 'sa-tsp' ? this.saTemp : undefined,
      acceptProb: this.algoId === 'sa-tsp' ? this.lastAcceptProb : undefined,
      narration: this.narration,
    };
  }
}
