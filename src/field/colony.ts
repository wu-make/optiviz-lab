import { SeededRNG } from '../core/rng';

export type Point = { x: number; y: number };
export type Rock = Point & { r: number };
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const rocks: Rock[] = [
  { x: 465, y: 246, r: 65 }, { x: 520, y: 322, r: 48 }, { x: 430, y: 313, r: 29 },
  { x: 668, y: 420, r: 36 }, { x: 310, y: 460, r: 38 }, { x: 685, y: 110, r: 26 }
];
export function intersects(a: Point, b: Point, s: Rock) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = clamp(((s.x - a.x) * dx + (s.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(a.x + t * dx - s.x, a.y + t * dy - s.y) < s.r + 5;
}

interface Node extends Point { links: Trail[]; stock: number }
interface Trail { from: Node; to: Node; length: number; scent: number }
export interface Forager extends Point {
  node: Node; next: Node; speed: number; angle: number; stride: number; load: boolean; returning: boolean;
  memory: Node[]; mode: 'scout' | 'follow' | 'smell' | 'carry' | 'detour' | 'home';
  options?: { to: Point; probability: number }[];
  amount: number; trips: number; wait: number;
}

// A walkable mesh, not a precomputed route. Outbound ants inspect only adjacent
// edges and food in smell range. A laden ant retraces its own loop-erased walk.
export class Colony {
  rng: SeededRNG;
  nest: Node;
  cells: Node[] = [];
  food: Node[] = [];
  ants: Forager[] = [];
  trails = new Set<Trail>();
  stone?: Rock;
  delivered = 0;
  supplied = 0;
  reroutes = 0;
  time = 0;
  sensitivity = 1.65;
  halfLife = 7;

  constructor(seed: number) {
    const r = this.rng = new SeededRNG(seed);
    const grid = new Map<number, Node>();
    for (let row = 1; row < 24; row++) for (let col = 1; col < 40; col++) {
      const n: Node = { x: col * 25 + r.range(-5, 5), y: row * 25 + r.range(-5, 5), links: [], stock: 0 };
      if (rocks.some(s => intersects(n, n, s))) continue;
      grid.set(row * 50 + col, n);
      this.cells.push(n);
    }
    for (const [index, from] of grid) for (const d of [-51, -50, -49, -1, 1, 49, 50, 51]) {
      const to = grid.get(index + d);
      if (to && !rocks.some(s => intersects(from, to, s))) {
        from.links.push({ from, to, length: distance(from, to), scent: 0 });
      }
    }
    this.nest = grid.get(12 * 50 + 7)!;
    this.addFood({ x: 773, y: 177 }, 96);
    this.addFood({ x: 806, y: 451 }, 115);
    this.addFood({ x: 377, y: 115 }, 45);
    for (let i = 0; i < 84; i++) this.ants.push({
      x: this.nest.x, y: this.nest.y, node: this.nest, next: this.nest, speed: r.range(82, 117),
      angle: r.range(-Math.PI, Math.PI), stride: i, load: false, returning: false, memory: [this.nest],
      mode: 'scout', amount: 0, trips: 0, wait: i * 0.032
    });
  }

  addFood(p: Point, count = 36) {
    const n = this.cells.reduce((best, cell) => distance(p, best) < distance(p, cell) ? best : cell);
    if (distance(n, p) > 24 || distance(n, this.nest) < 88 || (this.stone && distance(n, this.stone) < 82)) return false;
    const site = this.food.find(f => distance(n, f) < 60) ?? n;
    if (!site.stock) this.food.push(site);
    site.stock += count;
    this.supplied += count;
    return true;
  }

  placeStone(p: Point) {
    if (distance(p, this.nest) < 92 || this.food.some(f => distance(p, f) < 82) ||
        rocks.some(s => distance(p, s) < s.r + 60)) return false;
    this.stone = { ...p, r: 46 };
    for (const edge of this.trails) if (intersects(edge.from, edge.to, this.stone)) {
      edge.scent = 0;
      this.trails.delete(edge);
    }
    // Retreat along a segment already in progress. No discontinuous relocation.
    for (const a of this.ants) if (intersects(a, a.next, this.stone)) {
      a.next = a.node;
      a.options = undefined;
    }
    return true;
  }

  clearTrails() {
    for (const e of this.trails) e.scent = 0;
    this.trails.clear();
  }

  private open(n: Node) {
    const s = this.stone;
    if (!s) return n.links;
    // A newly placed rock can cover a node. Always allow an escape outwards.
    if (distance(n, s) < s.r + 5) return n.links.filter(e => distance(e.to, s) > distance(n, s));
    return n.links.filter(e => !intersects(n, e.to, s));
  }

  // Repair just the severed section of an individual's remembered route.
  // Destination is a waypoint previously walked, never a food oracle.
  private reconnect(a: Forager) {
    const start = a.node, s = this.stone!;
    let i = a.memory.length - 2;
    while (i > 0 && distance(a.memory[i], s) < s.r + 5) i--;
    const target = a.memory[i], queue = [start], prev = new Map<Node, Node>([[start, start]]);
    for (let q = 0; q < queue.length && !prev.has(target); q++) {
      for (const { to } of this.open(queue[q])) if (!prev.has(to)) {
        prev.set(to, queue[q]);
        queue.push(to);
      }
    }
    if (!prev.has(target)) return;
    a.memory.length = i + 1;
    for (let v = target; v !== start;) {
      v = prev.get(v)!;
      a.memory.push(v);
    }
    this.reroutes++;
    a.mode = 'detour';
  }

  private decide(a: Forager) {
    const n = a.node;
    a.options = undefined;
    if (a.returning && n === this.nest) {
      if (a.load) { this.delivered++; a.trips++; }
      a.returning = false;
      a.load = false;
      a.memory = [n];
      a.wait = 0.22;
      a.angle += Math.PI;
    }
    if (!a.load && n.stock) {
      if (--n.stock === 0) this.food.splice(this.food.indexOf(n), 1);
      a.load = true;
      a.returning = true;
      a.wait = 0.25;
      a.amount = Math.min(2.5, 24 / a.memory.length);
    }
    const available = this.open(n);
    if (a.memory.length > 35) a.returning = true;
    if (a.returning) {
      a.mode = a.load ? 'carry' : 'home';
      if (this.stone && !available.some(e => e.to === a.memory.at(-2))) this.reconnect(a);
      a.next = a.memory.at(-2) ?? n;
      return;
    }
    if (!available.length) return;
    const nearby = this.food.filter(f => distance(n, f) <= 103);
    const explore = this.rng.next() < 0.065;
    const options = available.map(edge => {
      const to = edge.to;
      const turn = Math.atan2(to.y - n.y, to.x - n.x) - a.angle;
      const fresh = a.memory.slice(-12).includes(to) ? 0.035 : 1;
      const smell = nearby.reduce((v, f) => Math.max(v, (distance(n, f) - distance(to, f)) / 11), 0);
      const scent = explore ? 0 : edge.scent;
      const weight = fresh * Math.exp(2.55 * Math.cos(turn) + smell) *
        Math.pow(1 + scent * 4.4, this.sensitivity) * (to.stock ? 200 : 1) / edge.length;
      return { to, weight, scent, smell };
    });
    const total = options.reduce((t, e) => t + e.weight, 0);
    a.options = options.map(({to, weight}) => ({to, probability: weight / total}));
    let draw = this.rng.next() * total;
    const choice = options.find(e => (draw -= e.weight) <= 0) ?? options[0];
    a.next = choice.to;
    a.mode = choice.smell ? 'smell' : choice.scent && this.sensitivity ? 'follow' : 'scout';
  }

  tick(dt: number) {
    this.time += dt;
    const fade = 2 ** (-dt / this.halfLife);
    for (const edge of this.trails) if ((edge.scent *= fade) < 0.015) {
      edge.scent = 0;
      this.trails.delete(edge);
    }
    for (const a of this.ants) {
      if (a.wait > 0) { a.wait -= dt; continue; }
      const d = distance(a, a.next);
      if (d > 0) {
        const move = Math.min(d, a.speed * dt);
        a.angle = Math.atan2(a.next.y - a.y, a.next.x - a.x);
        a.x += Math.cos(a.angle) * move;
        a.y += Math.sin(a.angle) * move;
        a.stride += move * 0.29;
        if (move < d) continue;
      }
      if (a.node !== a.next) {
        if (a.returning) {
          const e = a.next.links.find(e => e.to === a.node);
          if (a.load && e && !(this.stone && intersects(e.from, e.to, this.stone))) {
            e.scent = Math.min(14, e.scent + a.amount);
            this.trails.add(e);
          }
          a.memory.pop();
        } else {
          // Remove loops and take a shortcut only if a direct edge exists.
          const i = a.memory.findIndex(v => v === a.next || this.open(v).some(e => e.to === a.next));
          if (i >= 0) a.memory.length = i + 1;
          if (a.memory.at(-1) !== a.next) a.memory.push(a.next);
        }
        a.node = a.next;
      }
      a.x = a.node.x;
      a.y = a.node.y;
      this.decide(a);
    }
  }
}
