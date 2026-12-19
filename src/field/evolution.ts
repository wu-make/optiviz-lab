import { SeededRNG } from '../core/rng';
import type { Point } from './colony';

export type Moth = Point & {
  id: number; genes: string; shade: number; spots: number; band: number; angle: number;
  eaten: boolean; family?: Family;
};
export type Family = {
  a: Pick<Moth, 'id' | 'genes'>; b: Pick<Moth, 'id' | 'genes'>;
  cut: number; flips: number[]; inherited: string;
};
export const traits = (g: string) => {
  const count = (start: number, end: number) => g.slice(start, end).split('1').length - 1;
  return { shade: count(0, 6) / 6, spots: count(6, 10), band: count(10, 12) };
};

export const phases = ['settle', 'hunt', 'select', 'breed', 'hatch'] as const;
export type Phase = typeof phases[number];
const duration = { settle: 45, hunt: 24, select: 36, breed: 84, hatch: 57 };
const pop = 24;
export class Evolution {
  rng: SeededRNG;
  generation = 1;
  phase: Phase = 'settle';
  frame = 0;
  pale = false;
  pressure = 80;
  mutation = 4;
  moths: Moth[] = [];
  brood: Moth[] = [];
  victim?: Moth;
  from: Point = { x: -80, y: 30 };
  focus = 0;
  history: number[] = [];
  lastSurvivors: number[] = [];
  caught = 0;
  serial = 0;

  constructor(seed: number) {
    const r = this.rng = new SeededRNG(seed);
    for (let i = 0; i < pop; i++) {
      const bias = r.range(0.04, 0.96);
      const genes = Array.from({ length: 12 }, () => r.next() < bias ? '1' : '0').join('');
      this.moths.push(this.create(i, genes));
    }
    this.history.push(this.meanShade);
  }
  get meanShade() { return this.moths.reduce((s, m) => s + m.shade, 0) / pop; }
  get progress() { return this.frame / duration[this.phase]; }
  get current() { return this.phase === 'breed' ? this.brood[this.focus] : this.moths[this.focus]; }
  get survivors() { return this.moths.filter(m => !m.eaten); }

  // Identical habitat signal drives the bark painter and the contrast model.
  backdrop(p: Point) {
    return (this.pale ? 0.82 : 0.18) + 0.055 * Math.cos(p.x / 51 + Math.sin(p.y / 80));
  }

  contrast(m: Moth) {
    return Math.abs(m.shade - this.backdrop(m)) * 0.74 +
      Math.abs(m.spots / 4 - (this.pale ? 0.75 : 0.25)) * 0.16 +
      Math.abs(m.band / 2 - (this.pale ? 0 : 1)) * 0.1;
  }

  private create(index: number, genes: string, family?: Family): Moth {
    const x = 101 + (index % 6) * 159 + this.rng.range(-38, 38);
    const y = 83 + Math.floor(index / 6) * 143 + this.rng.range(-29, 29);
    return { x, y, genes, family, ...traits(genes), id: ++this.serial,
      angle: this.rng.range(-1.2, 1.2), eaten: false };
  }

  private hunt() {
    this.phase = 'hunt';
    const live = this.survivors;
    const weights = live.map(m => Math.exp(this.contrast(m) * this.pressure * 0.085));
    let draw = this.rng.next() * weights.reduce((s, v) => s + v, 0);
    this.victim = live.find((_, i) => (draw -= weights[i]) <= 0) ?? live[0];
  }

  private cross(a: Moth, b: Moth, i: number) {
    const cut = this.rng.int(1, 11);
    const inherited = a.genes.slice(0, cut) + b.genes.slice(cut);
    const flips: number[] = [];
    const genes = [...inherited].map((v, k) => {
      if (this.rng.next() >= this.mutation / 100) return v;
      flips.push(k);
      return v === '0' ? '1' : '0';
    }).join('');
    // Keep only the two parental records, never an unbounded tree.
    const record = ({ id, genes }: Moth) => ({ id, genes });
    return this.create(i, genes, { a: record(a), b: record(b), cut, flips, inherited });
  }

  private breed() {
    const live = this.survivors;
    this.lastSurvivors = live.map(m => m.id);
    this.brood = this.moths.map((_, i) => {
      const j = this.rng.int(0, live.length - 1);
      const k = (j + this.rng.int(1, live.length - 1)) % live.length;
      return this.cross(live[j], live[k], i);
    });
    // Show a real mutation if one occurred. Sampling affects only the camera.
    this.focus = Math.max(0, this.brood.findIndex(m => m.family!.flips.length > 0));
    this.phase = 'breed';
  }

  tick() {
    this.frame++;
    if (this.phase === 'hunt' && this.frame === 18 && this.victim) {
      this.victim.eaten = true;
      this.caught++;
    }
    if (this.frame < duration[this.phase]) return;
    this.frame = 0;
    switch (this.phase) {
      case 'settle': this.hunt(); break;
      case 'hunt':
        this.from = { x: this.victim!.x, y: this.victim!.y };
        this.victim = undefined;
        if (this.caught < 9) this.hunt();
        else this.phase = 'select';
        break;
      case 'select': this.breed(); break;
      case 'breed':
        this.moths = this.brood;
        this.brood = [];
        this.history.push(this.meanShade);
        if (this.history.length > 80) this.history.shift();
        this.generation++;
        this.phase = 'hatch';
        this.caught = 0;
        break;
      case 'hatch': this.from = { x: -80, y: 30 }; this.phase = 'settle'; break;
    }
  }
}
