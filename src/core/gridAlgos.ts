import type { GridAlgoId, GridStepSnapshot, Language, RrtNode } from '../types';
import { SeededRNG } from './rng';

export type GridPresetId = 'u-trap' | 'maze' | 'slalom' | 'random';

export interface GridWorld {
  cols: number;
  rows: number;
  walls: Uint8Array; // 1 = obstacle, 0 = free
  start: [number, number]; // [col, row]
  goal: [number, number]; // [col, row]
}

export function createGridPreset(preset: GridPresetId, cols = 38, rows = 24, seed = 42): GridWorld {
  const walls = new Uint8Array(cols * rows);
  const setWall = (c: number, r: number) => {
    if (c >= 0 && c < cols && r >= 0 && r < rows) walls[r * cols + c] = 1;
  };
  const start: [number, number] = [4, Math.floor(rows / 2)];
  const goal: [number, number] = [cols - 5, Math.floor(rows / 2)];

  if (preset === 'u-trap') {
    // Classic concave U-shaped obstacle: exposes Greedy Best-First trap vs A* optimality!
    const wallCol = Math.floor(cols * 0.56);
    for (let r = 4; r <= rows - 5; r++) setWall(wallCol, r);
    for (let c = Math.floor(cols * 0.34); c <= wallCol; c++) {
      setWall(c, 4);
      setWall(c, rows - 5);
    }
    // Secondary baffle near goal
    for (let r = 8; r <= rows - 9; r++) setWall(Math.floor(cols * 0.76), r);
  } else if (preset === 'slalom') {
    for (let r = 0; r < rows - 5; r++) setWall(11, r);
    for (let r = 5; r < rows; r++) setWall(19, r);
    for (let r = 0; r < rows - 5; r++) setWall(27, r);
  } else if (preset === 'maze') {
    const rng = new SeededRNG(seed);
    // Clean corridor pillars
    for (let c = 2; c < cols - 2; c += 4) {
      const gap1 = rng.int(2, Math.floor(rows / 2) - 1);
      const gap2 = rng.int(Math.floor(rows / 2) + 1, rows - 3);
      for (let r = 1; r < rows - 1; r++) {
        if (Math.abs(r - gap1) <= 1 || Math.abs(r - gap2) <= 1) continue;
        setWall(c, r);
      }
    }
  } else {
    const rng = new SeededRNG(seed);
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        if (Math.hypot(c - start[0], r - start[1]) < 3) continue;
        if (Math.hypot(c - goal[0], r - goal[1]) < 3) continue;
        if (rng.next() < 0.27) setWall(c, r);
      }
    }
  }

  walls[start[1] * cols + start[0]] = 0;
  walls[goal[1] * cols + goal[0]] = 0;
  return { cols, rows, walls, start, goal };
}

export class GridPathfinder {
  public readonly algoId: GridAlgoId;
  private world: GridWorld;
  private params: Record<string, number>;
  private rng: SeededRNG;

  private iteration = 0;
  private visitedCount = 0;
  private found = false;
  private done = false;
  private path: Array<[number, number]> = [];
  private pathLength = 0;
  private narration: Record<Language, string> = { zh: '等待开始寻路', en: 'Ready to search' };

  // Discrete search (A*, Dijkstra, GBFS) state
  private cellStates: Uint8Array;
  private gScore: Float64Array;
  private fScore: Float64Array;
  private parent: Int32Array;
  private openList: number[] = [];

  // RRT* state
  private rrtNodes: RrtNode[] = [];
  private bestGoalNodeIdx = -1;

  constructor(algoId: GridAlgoId, world: GridWorld, params: Record<string, number>, seed = 42) {
    this.algoId = algoId;
    this.world = world;
    this.params = { ...params };
    this.rng = new SeededRNG(seed);

    const total = world.cols * world.rows;
    this.cellStates = new Uint8Array(total);
    this.gScore = new Float64Array(total).fill(Infinity);
    this.fScore = new Float64Array(total).fill(Infinity);
    this.parent = new Int32Array(total).fill(-1);

    if (algoId === 'rrt-star') {
      this.rrtNodes = [{ x: world.start[0] + 0.5, y: world.start[1] + 0.5, parent: -1, cost: 0 }];
    } else {
      const sIdx = world.start[1] * world.cols + world.start[0];
      this.gScore[sIdx] = 0;
      this.fScore[sIdx] = this.heuristic(world.start[0], world.start[1]);
      this.cellStates[sIdx] = 1;
      this.openList.push(sIdx);
    }
  }

  private heuristic(c: number, r: number): number {
    const dx = Math.abs(c - this.world.goal[0]);
    const dy = Math.abs(r - this.world.goal[1]);
    if (this.algoId === 'dijkstra') return 0;
    const w = this.params.hWeight ?? 1.0;
    return w * Math.hypot(dx, dy);
  }

  private lineCollisionFree(x0: number, y0: number, x1: number, y1: number): boolean {
    const steps = Math.max(4, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 4));
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const c = Math.floor(x0 + (x1 - x0) * u);
      const r = Math.floor(y0 + (y1 - y0) * u);
      if (c < 0 || c >= this.world.cols || r < 0 || r >= this.world.rows) return false;
      if (this.world.walls[r * this.world.cols + c] === 1) return false;
    }
    return true;
  }

  public step(batch = 4): GridStepSnapshot {
    if (this.done) return this.getSnapshot();
    for (let b = 0; b < batch && !this.done; b++) {
      this.iteration++;
      if (this.algoId === 'rrt-star') this.stepRrtStar();
      else this.stepGridGraph();
    }
    return this.getSnapshot();
  }

  private stepGridGraph(): void {
    const { cols, rows, walls, goal } = this.world;
    const goalIdx = goal[1] * cols + goal[0];

    if (this.openList.length === 0) {
      this.done = true;
      this.narration = { zh: '未找到可行路径（起点与终点被障碍完全隔断）', en: 'No path found — blocked by obstacles' };
      return;
    }

    // Pop node with lowest fScore
    let bestPos = 0;
    for (let i = 1; i < this.openList.length; i++) {
      if (this.fScore[this.openList[i]] < this.fScore[this.openList[bestPos]]) {
        bestPos = i;
      }
    }
    const cur = this.openList.splice(bestPos, 1)[0];
    if (this.cellStates[cur] === 2) return;
    this.cellStates[cur] = 2;
    this.visitedCount++;

    if (cur === goalIdx) {
      this.found = true;
      this.done = true;
      this.reconstructGridPath(cur);
      this.narration = {
        zh: `寻路成功！[${this.algoId.toUpperCase()}] 共扩展 ${this.visitedCount} 个节点，路径长度 = ${this.pathLength.toFixed(2)}`,
        en: `Goal reached! [${this.algoId.toUpperCase()}] expanded ${this.visitedCount} nodes, path length = ${this.pathLength.toFixed(2)}`,
      };
      return;
    }

    const cc = cur % cols;
    const cr = Math.floor(cur / cols);
    const dirs: Array<[number, number, number]> = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, -1, Math.SQRT2],
    ];

    for (const [dc, dr, stepCost] of dirs) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const nIdx = nr * cols + nc;
      if (walls[nIdx] === 1 || this.cellStates[nIdx] === 2) continue;
      // Prevent diagonal corner-cutting through walls
      if (dc !== 0 && dr !== 0) {
        if (walls[cr * cols + nc] === 1 || walls[nr * cols + cc] === 1) continue;
      }

      const tentativeG = this.gScore[cur] + stepCost;
      if (tentativeG < this.gScore[nIdx]) {
        this.parent[nIdx] = cur;
        this.gScore[nIdx] = tentativeG;
        const h = this.heuristic(nc, nr);
        this.fScore[nIdx] = this.algoId === 'gbfs' ? h : tentativeG + h;
        if (this.cellStates[nIdx] !== 1) {
          this.cellStates[nIdx] = 1;
          this.openList.push(nIdx);
        }
      }
    }

    this.narration = {
      zh: `[${this.algoId.toUpperCase()}] 已探索 ${this.visitedCount} 格，待探索前沿 ${this.openList.length} 格`,
      en: `[${this.algoId.toUpperCase()}] Explored ${this.visitedCount} cells, frontier size ${this.openList.length}`,
    };
  }

  private reconstructGridPath(endIdx: number): void {
    const cols = this.world.cols;
    const pts: Array<[number, number]> = [];
    let cur = endIdx;
    while (cur !== -1) {
      pts.push([(cur % cols) + 0.5, Math.floor(cur / cols) + 0.5]);
      cur = this.parent[cur];
    }
    pts.reverse();
    this.path = pts;
    this.pathLength = this.gScore[endIdx];
  }

  private stepRrtStar(): void {
    const maxNodes = Math.round(this.params.maxNodes ?? 560);
    const stepSize = this.params.stepSize ?? 2.0;
    const rewireRadius = this.params.rewireRadius ?? 3.8;
    const goalBias = this.params.goalBias ?? 0.14;

    if (this.rrtNodes.length >= maxNodes) {
      this.done = true;
      return;
    }

    const gx = this.world.goal[0] + 0.5;
    const gy = this.world.goal[1] + 0.5;

    const sx = this.rng.next() < goalBias ? gx : this.rng.range(0.5, this.world.cols - 0.5);
    const sy = this.rng.next() < goalBias ? gy : this.rng.range(0.5, this.world.rows - 0.5);

    // Find nearest node
    let nearestIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < this.rrtNodes.length; i++) {
      const d = Math.hypot(this.rrtNodes[i].x - sx, this.rrtNodes[i].y - sy);
      if (d < bestD) {
        bestD = d;
        nearestIdx = i;
      }
    }

    const near = this.rrtNodes[nearestIdx];
    const dist = Math.max(1e-5, bestD);
    const ratio = Math.min(1, stepSize / dist);
    const nx = near.x + (sx - near.x) * ratio;
    const ny = near.y + (sy - near.y) * ratio;

    if (!this.lineCollisionFree(near.x, near.y, nx, ny)) return;

    // Choose lowest-cost parent within rewireRadius
    let bestParent = nearestIdx;
    let bestCost = near.cost + Math.hypot(nx - near.x, ny - near.y);
    const neighbors: number[] = [];

    for (let i = 0; i < this.rrtNodes.length; i++) {
      const nd = Math.hypot(this.rrtNodes[i].x - nx, this.rrtNodes[i].y - ny);
      if (nd <= rewireRadius) {
        neighbors.push(i);
        const c = this.rrtNodes[i].cost + nd;
        if (c < bestCost && this.lineCollisionFree(this.rrtNodes[i].x, this.rrtNodes[i].y, nx, ny)) {
          bestCost = c;
          bestParent = i;
        }
      }
    }

    const newIdx = this.rrtNodes.length;
    this.rrtNodes.push({ x: nx, y: ny, parent: bestParent, cost: bestCost });
    this.visitedCount = this.rrtNodes.length;

    // Rewire nearby nodes if routing through newIdx lowers their cost
    for (const nbIdx of neighbors) {
      const nb = this.rrtNodes[nbIdx];
      const nd = Math.hypot(nb.x - nx, nb.y - ny);
      const newNbCost = bestCost + nd;
      if (newNbCost + 1e-6 < nb.cost && this.lineCollisionFree(nx, ny, nb.x, nb.y)) {
        const delta = nb.cost - newNbCost;
        nb.parent = newIdx;
        nb.cost = newNbCost;
        // Propagate cost reduction to descendants so tree costs stay exact
        const stack = [nbIdx];
        while (stack.length > 0) {
          const pIdx = stack.pop()!;
          for (let k = 1; k < this.rrtNodes.length; k++) {
            if (this.rrtNodes[k].parent === pIdx) {
              this.rrtNodes[k].cost = Math.max(0, this.rrtNodes[k].cost - delta);
              stack.push(k);
            }
          }
        }
      }
    }

    // Check direct collision-free goal connection
    const dGoal = Math.hypot(nx - gx, ny - gy);
    if (dGoal <= stepSize * 2.4 && this.lineCollisionFree(nx, ny, gx, gy)) {
      const totalCost = bestCost + dGoal;
      if (this.bestGoalNodeIdx === -1 || totalCost < this.pathLength) {
        this.found = true;
        this.bestGoalNodeIdx = newIdx;
      }
    }

    if (this.bestGoalNodeIdx !== -1) {
      // Rebuild latest rewired path to goal
      const pts: Array<[number, number]> = [[gx, gy]];
      let cur = this.bestGoalNodeIdx;
      let guard = 0;
      while (cur !== -1 && guard++ < 1000) {
        pts.push([this.rrtNodes[cur].x, this.rrtNodes[cur].y]);
        cur = this.rrtNodes[cur].parent;
      }
      pts.reverse();
      this.path = pts;
      let len = 0;
      for (let i = 1; i < pts.length; i++) {
        len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      }
      this.pathLength = len;
    }

    this.narration = {
      zh: `[RRT*] 已采样 ${this.rrtNodes.length}/${maxNodes} 节点并持续重布线(Rewire)优化，${this.found ? `当前最短路径 L = ${this.pathLength.toFixed(2)}` : '向终点探索中...'}`,
      en: `[RRT*] Sampled ${this.rrtNodes.length}/${maxNodes} nodes with rewiring. ${this.found ? `Current best L = ${this.pathLength.toFixed(2)}` : 'Exploring toward goal...'}`,
    };
  }

  public getSnapshot(): GridStepSnapshot {
    return {
      iteration: this.iteration,
      visitedCount: this.visitedCount,
      openCount: this.algoId === 'rrt-star' ? this.rrtNodes.length : this.openList.length,
      pathLength: this.pathLength,
      found: this.found,
      done: this.done,
      cellStates: this.algoId === 'rrt-star' ? undefined : this.cellStates,
      path: this.path,
      rrtNodes: this.algoId === 'rrt-star' ? this.rrtNodes : undefined,
      narration: this.narration,
    };
  }
}
