import { SeededRNG } from '../core/rng';
import { type Point, distance } from './colony';

export const spacing = 46;
// Reduced units. Pair energy has minimum -1 at the equilibrium separation.
export function pair(a: Point, b: Point) {
  const q = spacing ** 2 / Math.max(1, (a.x - b.x) ** 2 + (a.y - b.y) ** 2);
  const u = q * q * q;
  return u * (u - 2);
}
export class Anneal {
  rng: SeededRNG;
  atoms: Point[] = [];
  temperature = 1.65;
  cooling = 0.16;
  moves = 0;
  uphill = 0;
  acceptedUp = 0;
  energy = 0;
  time = 0;
  last = { i: 0, delta: 0, chance: 1, accepted: true, roll: 0, from: { x: 0, y: 0 }, to: { x: 0, y: 0 } };
  constructor(seed: number) {
    this.rng = new SeededRNG(seed);
    while (this.atoms.length < 119) {
      const a = { x: this.rng.range(42, 958), y: this.rng.range(42, 558) };
      if (this.atoms.every(b => distance(a, b) > 40)) this.atoms.push(a);
    }
    this.energy = this.totalEnergy();
  }
  totalEnergy() {
    let sum = 0;
    this.atoms.forEach((a, i) => { for (let j = 0; j < i; j++) sum += pair(a, this.atoms[j]); });
    return sum;
  }
  tick(dt: number) {
    this.time += dt;
    this.temperature = Math.max(0.012, this.temperature * Math.exp(-this.cooling * dt));
    const step = 2 + 15 * Math.sqrt(this.temperature);
    for (let k = 0; k < 56; k++) {
      const i = this.rng.int(0, this.atoms.length - 1), from = this.atoms[i];
      const to = { x: from.x + this.rng.range(-step, step), y: from.y + this.rng.range(-step, step) };
      if (to.x < 38 || to.x > 962 || to.y < 38 || to.y > 562) continue;
      let delta = 0;
      for (const b of this.atoms) if (b !== from) delta += pair(to, b) - pair(from, b);
      const chance = delta <= 0 ? 1 : Math.exp(-delta / this.temperature);
      const roll = this.rng.next(), accepted = roll < chance;
      if (delta > 0) { this.uphill++; if (accepted) this.acceptedUp++; }
      if (accepted) { this.atoms[i] = to; this.energy += delta; }
      this.moves++;
      this.last = { i, from, to, chance, roll, delta, accepted };
    }
  }
}
