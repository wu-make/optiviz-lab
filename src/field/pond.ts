import { SeededRNG } from '../core/rng';
import { type Point, clamp, distance } from './colony';

export interface Fish extends Point {
  angle: number; speed: number; phase: number; food: number; size: number; neighbours: number;
  mode: 'wander' | 'forage' | 'school' | 'follow' | 'avoid';
  target?: Point;
}
export class Pond {
  rng: SeededRNG;
  fish: Fish[] = [];
  flakes: Point[] = [];
  ripples: (Point & { t: number })[] = [];
  focus = 0;
  sight = 145;
  crowd = 4;
  time = 0;
  supplied = 0;
  constructor(seed: number) {
    const r = this.rng = new SeededRNG(seed);
    for (let i = 0; i < 26; i++) this.fish.push({
      x: r.range(98, 902), y: r.range(86, 514), size: r.range(0.72, 1.14),
      angle: r.range(-Math.PI, Math.PI), phase: i, speed: 50, food: 0,
      mode: 'wander', neighbours: 0
    });
    this.feed({ x: 323, y: 149 });
    this.feed({ x: 787, y: 411 });
  }
  feed(p: Point) {
    this.ripples.push({ ...p, t: this.time });
    for (let i = 0; i < 22 && this.flakes.length < 220; i++) {
      const a = this.rng.next() * 6.283, d = this.rng.range(4, 52);
      this.flakes.push({ x: clamp(p.x + d * Math.cos(a), 42, 958), y: clamp(p.y + d * Math.sin(a), 42, 558) });
      this.supplied++;
    }
  }
  tick(dt: number) {
    this.time += dt;
    this.ripples = this.ripples.filter(w => this.time - w.t < 1.4);
    const counts = this.fish.map(f => this.flakes.filter(b => distance(f, b) < this.sight * 0.6).length);
    const decisions = this.fish.map(f => {
      const near = this.fish.filter(g => g !== f && distance(f, g) <= this.sight);
      f.neighbours = near.length;
      let dx = 0, dy = 0;
      for (const g of near) {
        const d = distance(f, g);
        const amt = Math.max(0, 37 - d) / (d || 1);
        dx += (f.x - g.x) * amt;
        dy += (f.y - g.y) * amt;
      }
      const visible = this.flakes.filter(b => distance(f, b) <= this.sight);
      const best = near.reduce((a, b) => counts[this.fish.indexOf(b)] > counts[this.fish.indexOf(a)] ? b : a, f);
      f.target = undefined;
      if (Math.hypot(dx, dy) > 4) {
        f.mode = 'avoid';
      } else if (visible.length && near.filter(g => distance(f, g) < 64).length < this.crowd) {
        f.target = visible.reduce((a, b) => distance(f, a) < distance(f, b) ? a : b);
        f.mode = 'forage';
      } else if (best !== f && near.length <= this.crowd * 2) {
        f.mode = 'follow';
        f.target = { x: best.x, y: best.y };
      } else if (near.length && near.length < this.crowd) {
        f.mode = 'school';
        f.target = { x: near.reduce((s, n) => s + n.x + 45 * Math.cos(n.angle), 0) / near.length,
          y: near.reduce((s, n) => s + n.y + 45 * Math.sin(n.angle), 0) / near.length };
      } else {
        f.mode = 'wander';
        const a = f.angle + this.rng.range(-0.55, 0.55);
        dx = Math.cos(a); dy = Math.sin(a);
      }
      if (f.target) { dx = f.target.x - f.x; dy = f.target.y - f.y; }
      let a = Math.atan2(dy, dx);
      if ((f.x < 60 && Math.cos(a) < 0) || (f.x > 940 && Math.cos(a) > 0) ||
          (f.y < 60 && Math.sin(a) < 0) || (f.y > 540 && Math.sin(a) > 0)) {
        a = Math.atan2(300 - f.y, 500 - f.x);
      }
      return a;
    });
    this.fish.forEach((f, i) => {
      const da = decisions[i] - f.angle;
      f.angle += clamp(Math.atan2(Math.sin(da), Math.cos(da)), -4.8 * dt, 4.8 * dt);
      f.speed += ((f.mode === 'forage' ? 94 : f.mode === 'follow' ? 80 : 51) - f.speed) * dt * 3;
      f.phase += dt * f.speed * 0.14;
      f.x = clamp(f.x + Math.cos(f.angle) * f.speed * dt, 24, 976);
      f.y = clamp(f.y + Math.sin(f.angle) * f.speed * dt, 24, 576);
      const mouth = { x: f.x + 18 * f.size * Math.cos(f.angle), y: f.y + 18 * f.size * Math.sin(f.angle) };
      const eaten = this.flakes.findIndex(p => distance(p, mouth) < 12);
      if (eaten >= 0) {
        this.ripples.push({ ...this.flakes.splice(eaten, 1)[0], t: this.time });
        f.food++;
      }
    });
  }
}
