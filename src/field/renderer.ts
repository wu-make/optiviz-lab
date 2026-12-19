import { Colony, type Point, distance } from './colony';
import { Evolution } from './evolution';
import { Pond } from './pond';
import { Anneal, spacing } from './anneal';
import { ant, bird, koi, moth } from './animals';
import { type Ctx, bark, glow, ground, line, oval, shape, stone, tau, water } from './illustration';
export type Experiment = Colony | Evolution | Pond | Anneal;

function tag(c: Ctx, x: number, y: number, text: string, color = '#fff6d8') {
  c.font = 'bold 15px "Microsoft YaHei", sans-serif';
  const w = c.measureText(text).width + 25;
  x = Math.max(w / 2 + 5, Math.min(995 - w / 2, x));
  c.fillStyle = '#101c19ed'; c.beginPath(); c.roundRect(x - w / 2, y - 14, w, 28, 8); c.fill();
  c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y + 1);
}
function ring(c: Ctx, p: Point, r: number, color: string, width = 2) {
  c.beginPath(); c.arc(p.x, p.y, r, 0, tau); c.lineWidth = width; c.strokeStyle = color; c.stroke();
}

export class Renderer {
  backdrop = document.createElement('canvas');
  ctx: Ctx;
  scent = true;
  focus = -1;
  en = false;
  constructor(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.backdrop.width = canvas.width = 1600;
    this.backdrop.height = canvas.height = 960;
    this.ctx.scale(1.6, 1.6);
    this.ctx.lineJoin = this.ctx.lineCap = 'round';
  }
  prepare(sim: Experiment) {
    const c = this.backdrop.getContext('2d')!;
    c.setTransform(1.6, 0, 0, 1.6, 0, 0);
    if (sim instanceof Colony) ground(c, sim.nest);
    if (sim instanceof Evolution) bark(c, sim);
    if (sim instanceof Pond) water(c);
    if (sim instanceof Anneal) {
      c.fillStyle = '#101823'; c.fillRect(0, 0, 1000, 600);
      for (let i = 0; i < 1000; i += 25) {
        line(c, i, 0, i, 600, '#89ceff0c'); line(c, 0, i, 1000, i, '#89ceff0c');
      }
      c.strokeStyle = '#51667d'; c.lineWidth = 2; c.beginPath(); c.roundRect(17, 17, 966, 566, 15); c.stroke();
    }
  }
  draw(sim: Experiment) {
    this.ctx.drawImage(this.backdrop, 0, 0, 1000, 600);
    if (sim instanceof Colony) this.colony(sim);
    else if (sim instanceof Evolution) this.evolution(sim);
    else if (sim instanceof Pond) this.pond(sim);
    else this.anneal(sim);
  }
  colony(sim: Colony) {
    const c = this.ctx;
    if (this.scent) {
      for (const { from, to, scent } of sim.trails) {
        const a = Math.min(1, scent / 4);
        c.globalAlpha = Math.min(0.88, scent * 0.39);
        line(c, from.x, from.y, to.x, to.y, '#125e5438', 10 + a * 12);
        line(c, from.x, from.y, to.x, to.y, '#007e697a', 4 + a * 7);
        // Fixed grains belong to the same directed edge as the decision weight.
        for (let i = 0; i < 7; i++) {
          const u = (i + 0.5) / 7;
          const phase = from.x * 0.9 + to.y * 2 + i * 13.7;
          const x = from.x + (to.x - from.x) * u + Math.cos(phase) * 2.6;
          const y = from.y + (to.y - from.y) * u + Math.sin(phase * 2.3) * 2.6;
          oval(c, x, y, 1.1 + a, 1.1 + a, i % 2 ? '#79ffde' : '#d6ffdc');
        }
      }
      c.globalAlpha = 1;
    }
    if (sim.stone) stone(c, sim.stone, 99);
    for (const f of sim.food) {
      const n = Math.min(25, Math.ceil(f.stock / 4));
      glow(c, f.x, f.y + 6, 38, '#66360ac9');
      for (let i = n - 1; i >= 0; i--) {
        const d = Math.sqrt(i) * 5.45;
        c.save(); c.translate(f.x + Math.cos(2.4 * i) * d, f.y + Math.sin(2.4 * i) * d * 0.82);
        c.rotate(Math.cos(i * 13) * 0.42);
        shape(c, 'M-7,-3 L0,-7 L7,-3 L7,4 L0,8 L-7,4Z', '#f8bf57', '#995623', 0.85);
        shape(c, 'M-7,-3 L0,-7 L7,-3 L0,1Z', '#fffbe9');
        shape(c, 'M-7,-3 L0,1 L0,8 L-7,4Z', '#ffe7a6');
        c.restore();
      }
    }
    const selected = sim.ants[this.focus];
    if (selected) {
      c.save(); c.beginPath(); c.moveTo(sim.nest.x, sim.nest.y);
      for (const v of selected.memory) c.lineTo(v.x, v.y);
      c.lineTo(selected.x, selected.y); c.lineWidth = 2.7; c.strokeStyle = '#fff5b7'; c.setLineDash([6, 6]); c.stroke();
      c.restore();
      for (const option of selected.options ?? []) {
        const { to, probability } = option;
        const color = to === selected.next ? '#efff93' : '#163a34';
        line(c, selected.node.x, selected.node.y, to.x, to.y, color, 0.65 + probability * 4);
        oval(c, to.x, to.y, 2 + 6 * probability, 2 + 6 * probability, color);
      }
      ring(c, selected, 21, '#183a33', 5); ring(c, selected, 21, '#e5ff7e', 3);
    }
    for (const a of sim.ants) {
      if (!a.load && a.wait > 0 && a.trips === 0 && a.node === sim.nest) continue;
      c.save(); c.translate(a.x, a.y); c.rotate(a.angle); c.scale(0.91, 0.91);
      ant(c, a.stride, a.load); c.restore();
    }
    tag(c, sim.nest.x, sim.nest.y + 66, this.en ? 'Nest' : '蚁巢', '#befa9b');
    for (const f of sim.food) tag(c, f.x, f.y < 65 ? f.y + 44 : f.y - 44,
      (this.en ? 'Sugar  ' : '方糖  ') + f.stock, '#ffd578');
    if (sim.stone) tag(c, sim.stone.x, sim.stone.y, this.en ? 'Rock' : '路障');
  }
  evolution(sim: Evolution) {
    const c = this.ctx, t = sim.progress;
    sim.moths.forEach((m, i) => {
      if (m.eaten) return;
      c.save(); c.translate(m.x, m.y); c.rotate(m.angle);
      const scale = sim.phase === 'hatch' ? Math.max(0.36, Math.min(1, (t - (i % 6) * 0.05) * 1.55)) : 1;
      c.scale(scale, scale);
      if (scale < 1) oval(c, 0, 0, 20, 34, '#ded0aa');
      const active = sim.phase === 'hatch' || sim.phase === 'breed';
      const wing = 1 - (active ? 0.35 : 0.048) * (1 + Math.sin(t * (active ? 22 : 3) + m.id));
      moth(c, m.genes, wing);
      c.restore();
      if (sim.phase !== 'breed' && i === sim.focus) ring(c, m, 49, '#dbfc8f');
    });
    if (sim.victim) {
      const v = sim.victim, u = Math.min(1, t / 0.75), a = Math.atan2(v.y - sim.from.y, v.x - sim.from.x);
      const x = sim.from.x + (v.x - sim.from.x) * u, y = sim.from.y + (v.y - sim.from.y) * u;
      if (!v.eaten) ring(c, v, 50 - u * 24, '#ffb881', 2.4);
      c.save(); c.translate(x, y); c.rotate(a); c.translate(-35, 0);
      oval(c, 0, 16, 44, 28, '#100c0750'); bird(c, t); c.restore();
    }
    if (sim.phase === 'select') {
      for (const m of sim.survivors) ring(c, m, 46, '#dafa948a', 1.5);
      tag(c, 500, 300, this.en ? '15 survivors will breed' : '15 只幸存者进入繁殖期');
    }
    if (sim.phase === 'breed') {
      const kid = sim.current, f = kid.family!;
      const a = sim.moths.find(m => m.id === f.a.id)!, b = sim.moths.find(m => m.id === f.b.id)!;
      c.fillStyle = '#0c14159e'; c.fillRect(0, 0, 1000, 600);
      const grow = Math.min(1, t * 3);
      for (const [j, m] of [a, b].entries()) {
        const x = m.x + ((j ? 700 : 300) - m.x) * grow, y = m.y + (246 - m.y) * grow;
        const color = j ? '#ffbd78' : '#82e2dc';
        if (t >= 0.33) line(c, x, y + 27, 500, 357, color, 3.5);
        c.save(); c.translate(x, y); c.scale(1 + grow * 1.12, 1 + grow * 1.12); moth(c, m.genes); c.restore();
        tag(c, x, y - 82, (this.en ? 'Parent ' : '亲代 ') + '#' + m.id, color);
      }
      if (t >= 0.33) {
        const growKid = Math.min(1, (t - 0.33) * 3);
        c.save(); c.translate(500, 365); c.scale(2.2 * growKid, 2.2 * growKid);
        moth(c, t < 0.72 ? f.inherited : kid.genes, 0.9 + 0.1 * Math.cos(t * 30)); c.restore();
        tag(c, 500, 451, (this.en ? 'Offspring ' : '子代 ') + '#' + kid.id, '#dbfc8f');
      }
      // The selected loci physically travel from each parent to the offspring.
      if (t >= 0.30) {
        const progress = Math.min(1, (t - 0.30) / 0.4);
        for (let i = 0; i < 12; i++) {
          const left = i < f.cut;
          const source = left ? f.a.genes : f.b.genes;
          const color = left ? '#82e2dc' : '#ffbd78';
          const changed = t >= 0.72 && f.flips.includes(i);
          const chip = (x: number, y: number, bit: string, bg: string) => {
            c.fillStyle = bg; c.beginPath(); c.roundRect(x-9,y-12,18,24,4); c.fill();
            c.fillStyle = '#0c1d1b'; c.font = 'bold 15px Consolas, monospace';
            c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(bit,x,y+1);
          };
          const offset = (i - 5.5) * 21;
          const x = (left ? 300 : 700) + offset;
          chip(x, 114, source[i], color);
          chip(x + ((left ? 200 : -200) + (left ? -4 : 4)) * progress, 114 + 394 * progress,
            changed ? kid.genes[i] : source[i], changed ? '#ffa4d0' : color);
        }
      }
      tag(c, 500, 63, t < 0.33 ? (this.en ? 'Surviving parents' : '幸存亲代配对') : t < 0.72 ?
        (this.en ? 'Crossover after locus ' : '交叉点位于第 ') + f.cut + (this.en ? '' : ' 位之后') :
        (this.en ? 'Mutated loci   ' : '突变位点数   ') + f.flips.length);
    }
  }
  pond(s: Pond) {
    const c = this.ctx;
    for (const w of s.ripples) {
      const t = (s.time - w.t) / 1.4;
      c.globalAlpha = 1 - t; ring(c, w, 4 + 42 * t, '#b7ffed80', 1.5); c.globalAlpha = 1;
    }
    const f = s.fish[s.focus];
    if (this.scent) {
      oval(c, f.x, f.y, s.sight, s.sight, '#b6fc9f0d'); ring(c, f, s.sight, '#c5fdb984', 1.5);
      if (f.target) line(c, f.x, f.y, f.target.x, f.target.y, '#eaffb4', 2);
      ring(c, f, 33, '#d4ff8f', 2.4);
    }
    for (const g of s.fish) {
      c.save(); c.translate(g.x + 8, g.y + 13); c.rotate(g.angle);
      oval(c, 0, 0, 25, 8, '#00132565'); c.restore();
    }
    s.fish.forEach((g, i) => {
      c.save(); c.translate(g.x, g.y); c.rotate(g.angle); c.scale(g.size, g.size);
      koi(c, g.phase, i); c.restore();
    });
    for (const p of s.flakes) oval(c, p.x, p.y, 4, 3, '#ffd169', p.x);
    for (let i = 0; i < 54; i++) {
      const x = (i * 249) % 995, y = (i * 53) % 590, t = s.time * 1.5 + i;
      oval(c, x, y + Math.sin(t) * 6, 5 + Math.sin(t) * 4, 1, '#c2edff63');
    }
  }
  anneal(s: Anneal) {
    const c = this.ctx;
    const heat = s.temperature / 1.65;
    c.globalAlpha = heat; glow(c, 500, 300, 580, '#ff6f244a'); c.globalAlpha = 1;
    for (let i = 0; i < s.atoms.length; i++) {
      const a = s.atoms[i];
      for (let j = 0; j < i; j++) {
        const b = s.atoms[j], d = distance(a, b);
        if (Math.abs(d - spacing) < 6) line(c, a.x, a.y, b.x, b.y, '#6cd5edaa', 3.5);
      }
    }
    for (const p of s.atoms) {
      const g = c.createRadialGradient(p.x - 6, p.y - 6, 1, p.x, p.y, 17);
      const hue = 195 + Math.min(1, heat * 1.8) * 188;
      g.addColorStop(0, '#fffceb'); g.addColorStop(0.32, `hsl(${hue} 89% 72%)`);
      g.addColorStop(0.82, `hsl(${hue} 72% 37%)`); g.addColorStop(1, `hsl(${hue} 77% 63%)`);
      oval(c, p.x, p.y, 17, 17, g);
    }
    if (s.moves) {
      const m = s.last;
      ring(c, s.atoms[m.i], 22, m.accepted ? '#cafa81' : '#ff8d80', 2);
      line(c, m.from.x, m.from.y, m.to.x, m.to.y, '#fff', 2);
    }
  }
}
