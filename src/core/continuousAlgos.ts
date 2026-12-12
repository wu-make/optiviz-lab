import type {
  Agent2D,
  ContinuousAlgoId,
  ContinuousOverlay,
  ContinuousStepSnapshot,
  LandscapeId,
  Language,
} from '../types';
import { LANDSCAPES, evaluateLandscape, type CustomBump } from './landscapes';
import { SeededRNG } from './rng';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function computeDiversity(agents: Agent2D[], span: number): number {
  if (agents.length <= 1) return 0;
  let mx = 0;
  let my = 0;
  for (const a of agents) {
    mx += a.x;
    my += a.y;
  }
  mx /= agents.length;
  my /= agents.length;
  let sumD = 0;
  for (const a of agents) {
    sumD += Math.hypot(a.x - mx, a.y - my);
  }
  const avgDist = sumD / agents.length;
  return Number(clamp((avgDist / (span * 0.42)) * 100, 0, 100).toFixed(1));
}

export class ContinuousOptimizer {
  public readonly algoId: ContinuousAlgoId;
  private landscapeId: LandscapeId;
  private bumps: CustomBump[];
  private params: Record<string, number>;
  private rng: SeededRNG;

  private lo: number;
  private hi: number;
  private span: number;

  private iteration = 0;
  private nfe = 0;
  private agents: Agent2D[] = [];
  private bestX = 0;
  private bestY = 0;
  private bestFit = Infinity;
  private overlay: ContinuousOverlay = {};
  private narration: Record<Language, string> = { zh: '已初始化种群', en: 'Population initialized' };

  // Algorithm-specific internal state
  private saTemp = 40;
  private saT0 = 40;
  private saCurX = 0;
  private saCurY = 0;
  private saCurFit = Infinity;
  private saTrail: Array<[number, number]> = [];
  private abcTrials: number[] = [];

  constructor(
    algoId: ContinuousAlgoId,
    landscapeId: LandscapeId,
    params: Record<string, number>,
    seed: number,
    bumps: CustomBump[] = []
  ) {
    this.algoId = algoId;
    this.landscapeId = landscapeId;
    this.params = { ...params };
    this.bumps = bumps;
    this.rng = new SeededRNG(seed);

    const spec = LANDSCAPES[landscapeId];
    this.lo = spec.bounds[0];
    this.hi = spec.bounds[1];
    this.span = this.hi - this.lo;

    this.initPopulation();
  }

  private evalFit(x: number, y: number): number {
    this.nfe++;
    return evaluateLandscape(this.landscapeId, x, y, this.bumps);
  }

  private initPopulation(): void {
    const popSize = this.algoId === 'sa' ? 1 : Math.max(8, Math.round(this.params.popSize ?? 32));
    this.agents = [];
    this.abcTrials = new Array(popSize).fill(0);
    this.bestFit = Infinity;

    for (let i = 0; i < popSize; i++) {
      // For SA, start deliberately away from origin so escape journey is super clear
      const x =
        this.algoId === 'sa'
          ? this.lo + this.span * (0.14 + this.rng.next() * 0.22)
          : this.rng.range(this.lo, this.hi);
      const y =
        this.algoId === 'sa'
          ? this.lo + this.span * (0.68 + this.rng.next() * 0.2)
          : this.rng.range(this.lo, this.hi);
      const f = this.evalFit(x, y);
      const vScale = this.span * 0.08;
      const ag: Agent2D = {
        x,
        y,
        fitness: f,
        vx: this.rng.range(-vScale, vScale),
        vy: this.rng.range(-vScale, vScale),
        pBestX: x,
        pBestY: y,
        pBestFit: f,
        trail: [[x, y]],
      };
      this.agents.push(ag);
      if (f < this.bestFit) {
        this.bestFit = f;
        this.bestX = x;
        this.bestY = y;
      }
    }

    if (this.algoId === 'sa') {
      this.saT0 = this.params.t0 ?? 35;
      this.saTemp = this.saT0;
      this.saCurX = this.agents[0].x;
      this.saCurY = this.agents[0].y;
      this.saCurFit = this.agents[0].fitness;
      this.saTrail = [[this.saCurX, this.saCurY]];
    }

    this.narration = {
      zh: `初始化完成：${popSize} 个个体均匀散布在搜索空间，当前最优 f = ${this.bestFit.toFixed(4)}`,
      en: `Initialized ${popSize} agent(s) across search domain. Current best f = ${this.bestFit.toFixed(4)}`,
    };
  }

  public step(): ContinuousStepSnapshot {
    this.iteration++;
    this.overlay = {};

    switch (this.algoId) {
      case 'pso':
        this.stepPSO();
        break;
      case 'ga':
        this.stepGA();
        break;
      case 'sa':
        this.stepSA();
        break;
      case 'afsa':
        this.stepAFSA();
        break;
      case 'de':
        this.stepDE();
        break;
      case 'gwo':
        this.stepGWO();
        break;
      case 'woa':
        this.stepWOA();
        break;
      case 'abc':
        this.stepABC();
        break;
    }

    return this.getSnapshot();
  }

  private pushTrail(ag: Agent2D, maxLen = 14): void {
    if (!ag.trail) ag.trail = [];
    ag.trail.push([ag.x, ag.y]);
    if (ag.trail.length > maxLen) ag.trail.shift();
  }

  /** 1. Particle Swarm Optimization (PSO) */
  private stepPSO(): void {
    const w = this.params.w ?? 0.72;
    const c1 = this.params.c1 ?? 1.5;
    const c2 = this.params.c2 ?? 1.5;
    const vMax = this.span * 0.22;

    for (let i = 0; i < this.agents.length; i++) {
      const p = this.agents[i];
      const r1 = this.rng.next();
      const r2 = this.rng.next();

      const inX = w * (p.vx ?? 0);
      const inY = w * (p.vy ?? 0);
      const cogX = c1 * r1 * ((p.pBestX ?? p.x) - p.x);
      const cogY = c1 * r1 * ((p.pBestY ?? p.y) - p.y);
      const socX = c2 * r2 * (this.bestX - p.x);
      const socY = c2 * r2 * (this.bestY - p.y);

      if (i === 0) {
        this.overlay.psoVectors = {
          origin: [p.x, p.y],
          inertia: [inX, inY],
          cognitive: [cogX, cogY],
          social: [socX, socY],
        };
      }

      p.vx = clamp(inX + cogX + socX, -vMax, vMax);
      p.vy = clamp(inY + cogY + socY, -vMax, vMax);
      p.x = clamp(p.x + p.vx, this.lo, this.hi);
      p.y = clamp(p.y + p.vy, this.lo, this.hi);
      p.fitness = this.evalFit(p.x, p.y);
      this.pushTrail(p, 12);

      if (p.fitness < (p.pBestFit ?? Infinity)) {
        p.pBestFit = p.fitness;
        p.pBestX = p.x;
        p.pBestY = p.y;
      }
      if (p.fitness < this.bestFit) {
        this.bestFit = p.fitness;
        this.bestX = p.x;
        this.bestY = p.y;
      }
    }

    this.narration = {
      zh: `第 ${this.iteration} 代 [PSO]：粒子在惯性(蓝)、个体记忆 pBest(绿)、群体最优 gBest(金) 三力合成下飞行，最优 f = ${this.bestFit.toFixed(4)}`,
      en: `Iter ${this.iteration} [PSO]: Particles update via inertia (blue) + cognitive pBest (green) + social gBest (gold). Best f = ${this.bestFit.toFixed(4)}`,
    };
  }

  /** 2. Real-Coded Genetic Algorithm (GA: Tournament + Blend Crossover + Gaussian Mutation + Elitism) */
  private stepGA(): void {
    const pc = this.params.pc ?? 0.85;
    const pm = this.params.pm ?? 0.2;
    const mutSigma = (this.params.mutSigma ?? 0.12) * this.span;
    const n = this.agents.length;

    const sorted = [...this.agents].sort((a, b) => a.fitness - b.fitness);
    const nextPop: Agent2D[] = [];

    // Elitism: preserve top 2 individuals; record weakest 4 eliminated by natural selection
    for (let e = 0; e < Math.min(2, n); e++) {
      nextPop.push({ ...sorted[e], role: 'elite', trail: [...(sorted[e].trail ?? [])] });
    }
    const eliminated: Array<[number, number]> = sorted
      .slice(Math.max(2, n - 4))
      .map((ag) => [ag.x, ag.y]);

    const encodeChromosome = (x: number, y: number): string => {
      const qx = Math.max(0, Math.min(63, Math.round(((x - this.lo) / this.span) * 63)));
      const qy = Math.max(0, Math.min(63, Math.round(((y - this.lo) / this.span) * 63)));
      return qx.toString(2).padStart(6, '0') + qy.toString(2).padStart(6, '0');
    };

    const tournament = (): Agent2D => {
      const a = this.agents[this.rng.int(0, n - 1)];
      const b = this.agents[this.rng.int(0, n - 1)];
      const c = this.agents[this.rng.int(0, n - 1)];
      return a.fitness <= b.fitness && a.fitness <= c.fitness
        ? a
        : b.fitness <= c.fitness
          ? b
          : c;
    };

    let sampleMicroscope: ContinuousOverlay['gaMicroscope'] | undefined;

    while (nextPop.length < n) {
      const p1 = tournament();
      const p2 = tournament();
      let cx = p1.x;
      let cy = p1.y;
      if (this.rng.next() < pc) {
        const alpha = this.rng.range(-0.15, 1.15);
        cx = clamp(alpha * p1.x + (1 - alpha) * p2.x, this.lo, this.hi);
        cy = clamp(alpha * p1.y + (1 - alpha) * p2.y, this.lo, this.hi);
      }
      let mutated = false;
      if (this.rng.next() < pm) {
        cx = clamp(cx + this.rng.gaussian() * mutSigma, this.lo, this.hi);
        cy = clamp(cy + this.rng.gaussian() * mutSigma, this.lo, this.hi);
        mutated = true;
      }
      const f = this.evalFit(cx, cy);
      const child: Agent2D = {
        x: cx,
        y: cy,
        fitness: f,
        role: mutated ? 'mutated' : 'crossover',
        trail: [[p1.x, p1.y], [cx, cy]],
      };
      if (!sampleMicroscope) {
        const pABits = encodeChromosome(p1.x, p1.y);
        const pBBits = encodeChromosome(p2.x, p2.y);
        const cBits = encodeChromosome(cx, cy);
        const cutIndex = 6;
        // Identify a bit position that differs from straightforward crossover to highlight mutation
        let mutBit = -1;
        if (mutated) {
          for (let bi = 0; bi < cBits.length; bi++) {
            const expected = bi < cutIndex ? pABits[bi] : pBBits[bi];
            if (cBits[bi] !== expected) {
              mutBit = bi;
              break;
            }
          }
          if (mutBit === -1) mutBit = 9;
        }
        sampleMicroscope = {
          parentA: [p1.x, p1.y],
          parentB: [p2.x, p2.y],
          child: [cx, cy],
          mutated,
          parentABits: pABits,
          parentBBits: pBBits,
          childBits: cBits,
          cutIndex,
          mutatedBitIndex: mutBit,
          parentAFit: p1.fitness,
          parentBFit: p2.fitness,
          childFit: f,
          eliminated,
        };
      }
      nextPop.push(child);
      if (f < this.bestFit) {
        this.bestFit = f;
        this.bestX = cx;
        this.bestY = cy;
      }
    }

    this.agents = nextPop;
    this.overlay.gaMicroscope = sampleMicroscope;
    this.narration = {
      zh: `第 ${this.iteration} 代 [GA]：锦标赛择优 → 基因交叉(pc=${pc.toFixed(2)}) → 高斯变异(pm=${pm.toFixed(2)}) + 保留前 2 名精英，最优 f = ${this.bestFit.toFixed(4)}`,
      en: `Gen ${this.iteration} [GA]: Tournament selection → blend crossover (pc=${pc.toFixed(2)}) → mutation (pm=${pm.toFixed(2)}) + elitism. Best f = ${this.bestFit.toFixed(4)}`,
    };
  }

  /** 3. Simulated Annealing (SA) */
  private stepSA(): void {
    const alpha = this.params.alpha ?? 0.96;
    const stepScale = (this.params.stepScale ?? 0.18) * this.span;
    const tempRatio = clamp(this.saTemp / Math.max(0.01, this.saT0), 0.04, 1);
    const curStep = stepScale * (0.2 + 0.8 * Math.sqrt(tempRatio));

    const candX = clamp(this.saCurX + this.rng.gaussian() * curStep, this.lo, this.hi);
    const candY = clamp(this.saCurY + this.rng.gaussian() * curStep, this.lo, this.hi);
    const candFit = this.evalFit(candX, candY);

    const deltaE = candFit - this.saCurFit;
    const wasWorse = deltaE > 0;
    const acceptProb = wasWorse ? Math.exp(-deltaE / Math.max(1e-6, this.saTemp)) : 1.0;
    const accepted = !wasWorse || this.rng.next() < acceptProb;

    if (accepted) {
      this.saCurX = candX;
      this.saCurY = candY;
      this.saCurFit = candFit;
      this.saTrail.push([candX, candY]);
      if (this.saTrail.length > 90) this.saTrail.shift();
      if (candFit < this.bestFit) {
        this.bestFit = candFit;
        this.bestX = candX;
        this.bestY = candY;
      }
    }

    this.agents = [
      {
        x: this.saCurX,
        y: this.saCurY,
        fitness: this.saCurFit,
        role: accepted && wasWorse ? 'escape' : accepted ? 'improve' : 'reject',
        trail: [...this.saTrail],
      },
    ];

    this.overlay.saState = {
      temperature: this.saTemp,
      t0: this.saT0,
      deltaE,
      acceptProb,
      accepted,
      wasWorse,
      candidate: [candX, candY],
    };

    const actionZh = !wasWorse
      ? '发现更优解，直接接受'
      : accepted
        ? `较差解(ΔE=+${deltaE.toFixed(2)})，以 P=${(acceptProb * 100).toFixed(1)}% 概率接受「跳出局部坑」!`
        : `较差解(ΔE=+${deltaE.toFixed(2)})，P=${(acceptProb * 100).toFixed(1)}% 掷骰拒绝`;
    const actionEn = !wasWorse
      ? 'Better neighbor found — accepted'
      : accepted
        ? `Uphill move (ΔE=+${deltaE.toFixed(2)}) ACCEPTED with P=${(acceptProb * 100).toFixed(1)}% to escape local pit!`
        : `Uphill move (ΔE=+${deltaE.toFixed(2)}) rejected (P=${(acceptProb * 100).toFixed(1)}%)`;

    this.narration = {
      zh: `第 ${this.iteration} 步 [SA · T=${this.saTemp.toFixed(2)}]：${actionZh}`,
      en: `Step ${this.iteration} [SA · T=${this.saTemp.toFixed(2)}]: ${actionEn}`,
    };

    this.saTemp = Math.max(0.01, this.saTemp * alpha);
  }

  /** 4. Artificial Fish Swarm Algorithm (AFSA: Prey/Forage, Swarm, Follow, Random) */
  private stepAFSA(): void {
    const visual = (this.params.visual ?? 0.25) * this.span;
    const stepLen = (this.params.step ?? 0.12) * this.span;
    const delta = this.params.delta ?? 0.65;
    const tryNum = Math.max(2, Math.round(this.params.tryNum ?? 5));
    const n = this.agents.length;

    let inspectedBehavior: 'forage' | 'swarm' | 'follow' | 'random' = 'forage';

    for (let i = 0; i < n; i++) {
      const fish = this.agents[i];

      // Gather neighbors inside Visual radius
      let nf = 0;
      let cx = 0;
      let cy = 0;
      let bestNb: Agent2D | null = null;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const nb = this.agents[j];
        if (Math.hypot(nb.x - fish.x, nb.y - fish.y) <= visual) {
          nf++;
          cx += nb.x;
          cy += nb.y;
          if (!bestNb || nb.fitness < bestNb.fitness) bestNb = nb;
        }
      }

      let moved = false;
      let behavior: 'forage' | 'swarm' | 'follow' | 'random' = 'random';

      // 1. Follow best neighbor if not overcrowded
      if (bestNb && nf > 0 && bestNb.fitness < fish.fitness && nf / n < delta) {
        const d = Math.max(1e-6, Math.hypot(bestNb.x - fish.x, bestNb.y - fish.y));
        const r = this.rng.next();
        fish.x = clamp(fish.x + ((bestNb.x - fish.x) / d) * stepLen * r, this.lo, this.hi);
        fish.y = clamp(fish.y + ((bestNb.y - fish.y) / d) * stepLen * r, this.lo, this.hi);
        behavior = 'follow';
        moved = true;
      }

      // 2. Swarm toward center of visual neighborhood if center is better & not crowded
      if (!moved && nf > 0 && nf / n < delta) {
        const mx = cx / nf;
        const my = cy / nf;
        const centerFit = this.evalFit(mx, my);
        if (centerFit < fish.fitness) {
          const d = Math.max(1e-6, Math.hypot(mx - fish.x, my - fish.y));
          const r = this.rng.next();
          fish.x = clamp(fish.x + ((mx - fish.x) / d) * stepLen * r, this.lo, this.hi);
          fish.y = clamp(fish.y + ((my - fish.y) / d) * stepLen * r, this.lo, this.hi);
          behavior = 'swarm';
          moved = true;
        }
      }

      // 3. Prey / Forage: sample up to tryNum points inside Visual circle
      if (!moved) {
        for (let t = 0; t < tryNum; t++) {
          const ang = this.rng.range(0, Math.PI * 2);
          const rad = this.rng.next() * visual;
          const tx = clamp(fish.x + Math.cos(ang) * rad, this.lo, this.hi);
          const ty = clamp(fish.y + Math.sin(ang) * rad, this.lo, this.hi);
          const tf = this.evalFit(tx, ty);
          if (tf < fish.fitness) {
            const d = Math.max(1e-6, Math.hypot(tx - fish.x, ty - fish.y));
            const r = this.rng.next();
            fish.x = clamp(fish.x + ((tx - fish.x) / d) * stepLen * r, this.lo, this.hi);
            fish.y = clamp(fish.y + ((ty - fish.y) / d) * stepLen * r, this.lo, this.hi);
            behavior = 'forage';
            moved = true;
            break;
          }
        }
      }

      // 4. Random swim fallback
      if (!moved) {
        const ang = this.rng.range(0, Math.PI * 2);
        fish.x = clamp(fish.x + Math.cos(ang) * stepLen * 0.65, this.lo, this.hi);
        fish.y = clamp(fish.y + Math.sin(ang) * stepLen * 0.65, this.lo, this.hi);
        behavior = 'random';
      }

      fish.role = behavior;
      fish.fitness = this.evalFit(fish.x, fish.y);
      this.pushTrail(fish, 10);

      if (i === 0) inspectedBehavior = behavior;
      if (fish.fitness < this.bestFit) {
        this.bestFit = fish.fitness;
        this.bestX = fish.x;
        this.bestY = fish.y;
      }
    }

    this.overlay.afsaState = {
      center: [this.agents[0].x, this.agents[0].y],
      visualRadius: visual,
      stepRadius: stepLen,
      behavior: inspectedBehavior,
    };

    const behMapZh: Record<string, string> = {
      forage: '觅食行为',
      swarm: '聚群行为',
      follow: '追尾行为',
      random: '随机游动',
    };
    this.narration = {
      zh: `第 ${this.iteration} 代 [鱼群 AFSA]：0号鱼在视野圈(Visual)内执行「${behMapZh[inspectedBehavior]}」，鱼群向食物浓度最高处聚集，最优 f = ${this.bestFit.toFixed(4)}`,
      en: `Iter ${this.iteration} [AFSA]: Fish #0 performs "${inspectedBehavior}" inside its visual circle. Best f = ${this.bestFit.toFixed(4)}`,
    };
  }

  /** 5. Differential Evolution (DE/rand/1/bin) */
  private stepDE(): void {
    const F = this.params.F ?? 0.65;
    const CR = this.params.CR ?? 0.85;
    const n = this.agents.length;

    const nextAgents: Agent2D[] = [];
    for (let i = 0; i < n; i++) {
      // Pick 3 distinct indices != i
      let r1 = this.rng.int(0, n - 1);
      while (r1 === i) r1 = this.rng.int(0, n - 1);
      let r2 = this.rng.int(0, n - 1);
      while (r2 === i || r2 === r1) r2 = this.rng.int(0, n - 1);
      let r3 = this.rng.int(0, n - 1);
      while (r3 === i || r3 === r1 || r3 === r2) r3 = this.rng.int(0, n - 1);

      const a1 = this.agents[r1];
      const a2 = this.agents[r2];
      const a3 = this.agents[r3];
      const cur = this.agents[i];

      const vx = clamp(a1.x + F * (a2.x - a3.x), this.lo, this.hi);
      const vy = clamp(a1.y + F * (a2.y - a3.y), this.lo, this.hi);

      const jRand = this.rng.int(0, 1);
      const ux = this.rng.next() < CR || jRand === 0 ? vx : cur.x;
      const uy = this.rng.next() < CR || jRand === 1 ? vy : cur.y;

      if (i === 0) {
        this.overlay.deVector = {
          base: [a1.x, a1.y],
          r2: [a2.x, a2.y],
          r3: [a3.x, a3.y],
          mutant: [ux, uy],
        };
      }

      const uf = this.evalFit(ux, uy);
      if (uf <= cur.fitness) {
        const updated: Agent2D = { ...cur, x: ux, y: uy, fitness: uf, role: 'improved' };
        this.pushTrail(updated, 10);
        nextAgents.push(updated);
        if (uf < this.bestFit) {
          this.bestFit = uf;
          this.bestX = ux;
          this.bestY = uy;
        }
      } else {
        nextAgents.push({ ...cur, role: 'kept' });
      }
    }
    this.agents = nextAgents;
    this.narration = {
      zh: `第 ${this.iteration} 代 [差分进化 DE]：用个体差分向量 x_r1 + F(x_r2 - x_r3) 生成变异试验解，贪心择优保留，最优 f = ${this.bestFit.toFixed(4)}`,
      en: `Iter ${this.iteration} [DE/rand/1/bin]: Differential vector x_r1 + F(x_r2 - x_r3) with greedy selection. Best f = ${this.bestFit.toFixed(4)}`,
    };
  }

  /** 6. Grey Wolf Optimizer (GWO: Alpha, Beta, Delta leadership encircling) */
  private stepGWO(): void {
    const maxIter = Math.max(40, Math.round(this.params.maxIter ?? 120));
    const a = Math.max(0, 2 * (1 - this.iteration / maxIter));

    const sorted = [...this.agents].sort((u, v) => u.fitness - v.fitness);
    const alpha = sorted[0];
    const beta = sorted[1] ?? sorted[0];
    const delta = sorted[2] ?? beta;

    this.overlay.gwoLeaders = [
      { role: 'α', x: alpha.x, y: alpha.y },
      { role: 'β', x: beta.x, y: beta.y },
      { role: 'δ', x: delta.x, y: delta.y },
    ];

    const alphaCoord = [alpha.x, alpha.y];
    const betaCoord = [beta.x, beta.y];
    const deltaCoord = [delta.x, delta.y];

    for (const wolf of this.agents) {
      if (wolf === alpha) wolf.role = 'alpha';
      else if (wolf === beta) wolf.role = 'beta';
      else if (wolf === delta) wolf.role = 'delta';
      else wolf.role = 'omega';

      const pull = (leader: number[], curVal: number, idx: 0 | 1): number => {
        const A = 2 * a * this.rng.next() - a;
        const C = 2 * this.rng.next();
        const D = Math.abs(C * leader[idx] - curVal);
        return leader[idx] - A * D;
      };

      const nx = (pull(alphaCoord, wolf.x, 0) + pull(betaCoord, wolf.x, 0) + pull(deltaCoord, wolf.x, 0)) / 3;
      const ny = (pull(alphaCoord, wolf.y, 1) + pull(betaCoord, wolf.y, 1) + pull(deltaCoord, wolf.y, 1)) / 3;

      wolf.x = clamp(nx, this.lo, this.hi);
      wolf.y = clamp(ny, this.lo, this.hi);
      wolf.fitness = this.evalFit(wolf.x, wolf.y);
      this.pushTrail(wolf, 10);

      if (wolf.fitness < this.bestFit) {
        this.bestFit = wolf.fitness;
        this.bestX = wolf.x;
        this.bestY = wolf.y;
      }
    }

    this.narration = {
      zh: `第 ${this.iteration} 代 [灰狼 GWO · a=${a.toFixed(2)}]：头狼 α、β、δ 组成包围三角牵引 ω 狼群收缩合围猎物，最优 f = ${this.bestFit.toFixed(4)}`,
      en: `Iter ${this.iteration} [GWO · a=${a.toFixed(2)}]: Alpha, Beta, Delta leaders encircle prey and guide Omega wolves. Best f = ${this.bestFit.toFixed(4)}`,
    };
  }

  /** 7. Whale Optimization Algorithm (WOA: Bubble-Net Spiral + Encircling + Random Search) */
  private stepWOA(): void {
    const maxIter = Math.max(40, Math.round(this.params.maxIter ?? 120));
    const b = this.params.b ?? 1.0;
    const a = Math.max(0, 2 * (1 - this.iteration / maxIter));
    const n = this.agents.length;

    for (const whale of this.agents) {
      const r = this.rng.next();
      const A = 2 * a * r - a;
      const C = 2 * this.rng.next();
      const p = this.rng.next();

      if (p < 0.5) {
        if (Math.abs(A) < 1) {
          // Shrinking encircling prey
          const dx = Math.abs(C * this.bestX - whale.x);
          const dy = Math.abs(C * this.bestY - whale.y);
          whale.x = clamp(this.bestX - A * dx, this.lo, this.hi);
          whale.y = clamp(this.bestY - A * dy, this.lo, this.hi);
          whale.role = 'encircle';
        } else {
          // Exploration toward random whale
          const randW = this.agents[this.rng.int(0, n - 1)];
          const dx = Math.abs(C * randW.x - whale.x);
          const dy = Math.abs(C * randW.y - whale.y);
          whale.x = clamp(randW.x - A * dx, this.lo, this.hi);
          whale.y = clamp(randW.y - A * dy, this.lo, this.hi);
          whale.role = 'explore';
        }
      } else {
        // Logarithmic spiral bubble-net attack
        const l = this.rng.range(-1, 1);
        const dx = Math.abs(this.bestX - whale.x);
        const dy = Math.abs(this.bestY - whale.y);
        const spiral = Math.exp(b * l) * Math.cos(2 * Math.PI * l);
        whale.x = clamp(dx * spiral + this.bestX, this.lo, this.hi);
        whale.y = clamp(dy * spiral + this.bestY, this.lo, this.hi);
        whale.role = 'spiral';
      }

      whale.fitness = this.evalFit(whale.x, whale.y);
      this.pushTrail(whale, 14);
      if (whale.fitness < this.bestFit) {
        this.bestFit = whale.fitness;
        this.bestX = whale.x;
        this.bestY = whale.y;
      }
    }

    this.narration = {
      zh: `第 ${this.iteration} 代 [鲸鱼 WOA · a=${a.toFixed(2)}]：座头鲸交替执行收缩包围与对数螺旋气泡网捕食(b=${b.toFixed(1)})，最优 f = ${this.bestFit.toFixed(4)}`,
      en: `Iter ${this.iteration} [WOA · a=${a.toFixed(2)}]: Alternating shrinking encirclement & logarithmic spiral bubble-net attack. Best f = ${this.bestFit.toFixed(4)}`,
    };
  }

  /** 8. Artificial Bee Colony (ABC: Employed + Onlooker + Scout Abandonment) */
  private stepABC(): void {
    const limit = Math.max(4, Math.round(this.params.limit ?? 14));
    const n = this.agents.length;

    const tryImprove = (i: number, role: string): void => {
      let k = this.rng.int(0, n - 1);
      while (k === i) k = this.rng.int(0, n - 1);
      const bee = this.agents[i];
      const partner = this.agents[k];
      const dim = this.rng.int(0, 1);
      const phi = this.rng.range(-1, 1);
      const nx = dim === 0 ? clamp(bee.x + phi * (bee.x - partner.x), this.lo, this.hi) : bee.x;
      const ny = dim === 1 ? clamp(bee.y + phi * (bee.y - partner.y), this.lo, this.hi) : bee.y;
      const nf = this.evalFit(nx, ny);
      if (nf < bee.fitness) {
        bee.x = nx;
        bee.y = ny;
        bee.fitness = nf;
        bee.role = role;
        this.abcTrials[i] = 0;
        this.pushTrail(bee, 10);
        if (nf < this.bestFit) {
          this.bestFit = nf;
          this.bestX = nx;
          this.bestY = ny;
        }
      } else {
        this.abcTrials[i]++;
      }
    };

    // 1. Employed Bees Phase
    for (let i = 0; i < n; i++) tryImprove(i, 'employed');

    // 2. Onlooker Bees Phase (Roulette selection proportional to nectar quality)
    const scores = this.agents.map((a) => 1 / (1 + Math.max(0, a.fitness)));
    const totalScore = scores.reduce((s, v) => s + v, 0) || 1;
    for (let m = 0; m < n; m++) {
      let r = this.rng.next() * totalScore;
      let chosen = 0;
      for (let i = 0; i < n; i++) {
        r -= scores[i];
        if (r <= 0) {
          chosen = i;
          break;
        }
      }
      tryImprove(chosen, 'onlooker');
    }

    // 3. Scout Bee Phase (abandon exhausted food source exceeding `limit`)
    let scouts = 0;
    for (let i = 0; i < n; i++) {
      if (this.abcTrials[i] >= limit) {
        const bee = this.agents[i];
        bee.x = this.rng.range(this.lo, this.hi);
        bee.y = this.rng.range(this.lo, this.hi);
        bee.fitness = this.evalFit(bee.x, bee.y);
        bee.role = 'scout';
        bee.trail = [[bee.x, bee.y]];
        this.abcTrials[i] = 0;
        scouts++;
        if (bee.fitness < this.bestFit) {
          this.bestFit = bee.fitness;
          this.bestX = bee.x;
          this.bestY = bee.y;
        }
      }
    }

    this.narration = {
      zh: `第 ${this.iteration} 代 [蜂群 ABC]：采蜜蜂局部采蜜 → 观察蜂按花蜜浓度轮盘赌跟随 → 派出 ${scouts} 只侦察蜂放弃枯竭蜜源重新探索，最优 f = ${this.bestFit.toFixed(4)}`,
      en: `Iter ${this.iteration} [ABC]: Employed search → roulette onlooker recruitment → ${scouts} scout(s) replaced exhausted food sources. Best f = ${this.bestFit.toFixed(4)}`,
    };
  }

  public getSnapshot(): ContinuousStepSnapshot {
    const meanFitness =
      this.agents.reduce((s, a) => s + a.fitness, 0) / Math.max(1, this.agents.length);
    return {
      iteration: this.iteration,
      nfe: this.nfe,
      bestX: this.bestX,
      bestY: this.bestY,
      bestFitness: this.bestFit,
      meanFitness,
      diversity: computeDiversity(this.agents, this.span),
      agents: this.agents,
      overlay: this.overlay,
      narration: this.narration,
    };
  }
}
