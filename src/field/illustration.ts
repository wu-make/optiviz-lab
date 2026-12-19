import { SeededRNG } from '../core/rng';
import { type Point, type Rock, rocks } from './colony';
import type { Evolution } from './evolution';

export type Ctx = CanvasRenderingContext2D;
export const tau = Math.PI * 2;
export function oval(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, angle = 0) {
  c.beginPath(); c.ellipse(x, y, rx, ry, angle, 0, tau); c.fillStyle = fill; c.fill();
}
export function line(c: Ctx, x: number, y: number, u: number, v: number, color: string, width = 1) {
  c.strokeStyle = color; c.lineWidth = width;
  c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke();
}
export function shape(c: Ctx, path: string, fill: string | CanvasGradient, outline?: string, width = 1) {
  const p = new Path2D(path);
  c.fillStyle = fill; c.fill(p);
  if (outline) { c.lineWidth = width; c.strokeStyle = outline; c.stroke(p); }
}
export function glow(c: Ctx, x: number, y: number, radius: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color); g.addColorStop(1, color.slice(0, 7) + '00');
  oval(c, x, y, radius, radius, g);
}
function leaf(c: Ctx, x: number, y: number, a: number, length: number, light: boolean) {
  c.save(); c.translate(x, y); c.rotate(a); c.scale(length / 60, length / 60);
  shape(c, 'M0,0 Q24,-25 60,0 Q28,28 0,0', light ? '#7b9946' : '#306042', '#172e2755');
  shape(c, 'M0,0 Q24,-25 60,0 Q32,-2 0,0', light ? '#abc45f' : '#538049');
  line(c, 0, 0, 55, -0.6, '#e5ec9990', 0.8);
  for (let i = 1; i <= 5; i++) {
    line(c, i * 8, 0, i * 8 + 8, -9 + Math.abs(i - 3), '#e0edaa59', 0.7);
    line(c, i * 8, 0, i * 8 + 10, 10 - Math.abs(i - 3), '#172d3438', 0.7);
  }
  c.restore();
}
function fern(c: Ctx, x: number, y: number, a: number, size: number) {
  c.save(); c.translate(x, y); c.rotate(a); c.scale(size, size);
  for (let j = 0; j < 14; j++) for (const side of [-1, 1]) {
    leaf(c, 7 * j, -0.002 * j ** 3, side * (1.2 - j * 0.04) - j * 0.017, 30 - j * 1.4, j > 8);
  }
  line(c, 0, 0, 93, -4, '#b3ce73', 1.2);
  c.restore();
}
export function stone(c: Ctx, rock: Rock, seed: number) {
  const r = new SeededRNG(seed), { x, y, r: size } = rock;
  c.save(); c.translate(x, y); c.scale(size / 50, size / 50);
  glow(c, 7, 14, 66, '#29190bcc');
  const points: [number, number][] = [];
  for (let i = 0; i < 11; i++) {
    const a = (i + 0.4) / 11 * tau, radius = r.range(45, 54);
    points.push([Math.cos(a) * radius, Math.sin(a) * radius]);
  }
  const outline = 'M' + points.join(' L') + 'Z';
  c.save(); c.translate(1, 5); shape(c, outline, '#473728'); c.restore();
  shape(c, outline, '#716757');
  const faces = ['#736d60', '#615b53', '#535351', '#777365', '#928572', '#b0a48a', '#cac0a4', '#e4d4b5', '#aea48d', '#918876', '#737064'];
  const top = points.map(([x, y]) => [x * r.range(0.55, 0.8) - 5, y * r.range(0.48, 0.72) - 10]);
  for (let i = 0; i < 11; i++) {
    const j = (i + 1) % 11;
    shape(c, `M${points[i]}L${points[j]}L${top[j]}L${top[i]}Z`, faces[i], faces[i], 0.6);
  }
  shape(c, 'M' + top.join(' L') + 'Z', '#ada38e');
  shape(c, `M${top[5]} L${top[6]} L${top[7]} L${top[8]} L8,-8 Z`, '#c2b79e');
  for (let j = 0; j < 116; j++) {
    const a = r.next() * tau, d = 40 * Math.sqrt(r.next());
    oval(c, Math.cos(a) * d, Math.sin(a) * d, r.range(0.4, 2), 0.7, j % 2 ? '#463b2d3d' : '#fdf3de59', -0.6);
  }
  c.restore();
}

function border(c: Ctx, r: SeededRNG, density: number) {
  for (let i = 0; i < density; i++) {
    const edge = i % 6, horizontal = edge < 4;
    const x = horizontal ? r.range(-10, 1010) : edge === 4 ? 0 : 1000;
    const y = horizontal ? edge < 2 ? -8 : 608 : r.range(0, 600);
    const a = (horizontal ? edge < 2 ? Math.PI / 2 : -Math.PI / 2 : edge === 4 ? 0 : Math.PI) + r.range(-1.2, 1.2);
    const size = r.range(0.32, 1.13);
    glow(c, x + 5, y + 8, size * 112, '#0e221dda');
    if (i % 6 === 2 || i % 9 === 0) fern(c, x, y, a, size);
    else for (let j = 0; j < 6; j++) {
      leaf(c, x, y, a + j * 1.05, r.range(38, 86) * size, j % 3 === 0);
    }
  }
}

export function ground(c: Ctx, nest: Point) {
  const r = new SeededRNG(827);
  c.fillStyle = '#b99661'; c.fillRect(0, 0, 1000, 600);
  for (let i = 0; i < 140; i++) {
    glow(c, r.next() * 1000, r.next() * 600, r.range(28, 186), ['#fff5b95c', '#7c4f2055', '#bd6f3155', '#ffc66a4a'][i % 4]);
  }
  for (let i = 0; i < 20000; i++) {
    const x = r.next() * 1000, y = r.next() * 600, s = r.next() ** 6 * 2.2 + 0.25;
    oval(c, x, y, s, s * 0.66, i % 2 ? '#5b392228' : '#fff1bc40', r.next() * 3);
  }
  for (let i = 0; i < 125; i++) {
    const x = r.next() * 1000, y = r.next() * 600, size = r.range(1.4, 5);
    oval(c, x + 1, y + 1.8, size, 0.7 * size, '#51382c70', -0.5);
    oval(c, x, y, size, 0.7 * size, i % 2 ? '#ae8157' : '#dac093', -0.5);
    oval(c, x - 0.7, y - 1.3, size * 0.72, 0.3 * size, '#ffefc078', -0.5);
  }
  for (let i = 0; i < 20; i++) {
    const a = r.next() * tau, x = 500 + 455 * Math.cos(a), y = 300 + 258 * Math.sin(a);
    leaf(c, x, y, a + 1.3, 42, true); leaf(c, x, y, a - 1, 32, false);
  }
  border(c, r, 99);
  for (const [i, rock] of rocks.entries()) {
    stone(c, rock, i + 13);
    for (let j = 0; j < 4; j++) leaf(c, rock.x - rock.r * 0.7, rock.y + rock.r * 0.7, j * 1.2, 16 + j * 3, j % 2 === 0);
  }
  c.save(); c.translate(nest.x, nest.y);
  glow(c, 1, 7, 76, '#462916db');
  for (let j = 0; j < 530; j++) {
    const d = r.range(20, 59), a = r.next() * tau, w = r.range(1, 6);
    const x = d * Math.cos(a), y = d * Math.sin(a) * 0.84;
    oval(c, x, y + 1.7, w, w * 0.67, '#683c21', a);
    oval(c, x, y, w, w * 0.67, ['#90542a', '#ad6435', '#db9952', '#c68942'][j % 4], a);
  }
  oval(c, 0, -1, 27, 21, '#5d361f');
  oval(c, 0, -4, 23, 18, '#2c1811');
  oval(c, 0, -6, 17, 13, '#160f0b');
  c.restore();
  for (let j = 0; j < 22; j++) {
    const x = r.next() * 1000, y = j % 2 ? r.next() * 35 : 600 - r.next() * 38;
    for (let k = 0; k < 6; k++) oval(c, x + Math.cos(k * tau / 6) * 6, y + Math.sin(k * tau / 6) * 6, 5.8, 3, '#fff2c8', k * tau / 6);
    oval(c, x, y, 4, 4, '#ffb02e');
  }
}

export function tone(v: number, offset = 0) {
  return `hsl(${32 + 8 * v} ${18 - 6 * v}% ${17 + 69 * v + offset}%)`;
}
export function bark(c: Ctx, sim: Evolution) {
  const r = new SeededRNG(315);
  for (let y = 0; y < 600; y += 5) for (let x = 0; x < 1000; x += 5) {
    c.fillStyle = tone(sim.backdrop({ x, y })); c.fillRect(x, y, 5, 5);
  }
  c.lineCap = 'round';
  for (let i = 0; i < 1450; i++) {
    const x = r.range(-25, 1025), y = r.range(-125, 580), w = r.range(1, 13), len = r.range(6, 190);
    c.beginPath(); c.moveTo(x, y);
    for (let j = 0; j < len; j += 7) c.lineTo(x + 7 * Math.sin(j / 43 + y / 43 + x / 102) + r.range(-2, 2), y + j);
    c.lineWidth = w; c.strokeStyle = i % 2 ? '#160d091c' : '#fff9d317'; c.stroke();
    c.lineWidth = w * 0.18; c.strokeStyle = i % 4 ? '#170e0b32' : '#fff5ba4d'; c.stroke();
  }
  for (let i = 0; i < 280; i++) {
    const x = r.next() * 1000, y = r.next() * 600, d = r.range(4, 38);
    for (let j = 0; j < 27; j++) {
      const a = r.next() * tau, k = r.next() * d;
      oval(c, x + Math.cos(a) * k, y + Math.sin(a) * k, r.range(0.6, 5), r.range(1, 4),
        sim.pale ? '#606c502a' : '#9eaf7950');
    }
  }
  for (let i = 0; i < 10500; i++) oval(c, r.next() * 1000, r.next() * 600, 0.85, r.next() * 2, i % 2 ? '#16160e35' : '#fff2ca3d');
  border(c, r, 31);
}

export function water(c: Ctx) {
  const r = new SeededRNG(342);
  const grad = c.createLinearGradient(0, 0, 450, 610);
  grad.addColorStop(0, '#226e71'); grad.addColorStop(0.53, '#0b434f'); grad.addColorStop(1, '#082735');
  c.fillStyle = grad; c.fillRect(0, 0, 1000, 600);
  for (let i = 0; i < 550; i++) {
    const x = r.next() * 1000, y = r.next() * 600, s = r.range(1, 26);
    oval(c, x, y, s, s * 0.73, i % 3 ? '#8ae8c412' : '#000e1d2c', r.next() * 4);
  }
  for (let i = 0; i < 66; i++) {
    const a = r.next() * tau, x = 500 + Math.cos(a) * 481, y = 300 + Math.sin(a) * 285, s = r.range(12, 60);
    c.save(); c.translate(x, y); c.rotate(a); c.scale(s / 50, s / 50);
    oval(c, 4, 7, 51, 50, '#001f285d');
    shape(c, 'M0,0 L-49,-10 A50 50 0 1 1 -48,14 Z', i % 2 ? '#457f50' : '#688e4b', '#aac77585', 1.4);
    for (let j = -7; j <= 7; j++) line(c, 0, 0, 48 * Math.cos(j * 0.38), 48 * Math.sin(j * 0.38), '#cde68945', 0.85);
    if (i % 11 === 3) {
      for (let j = 0; j < 14; j++) {
        const ang = j * tau / 14;
        oval(c, Math.cos(ang) * 15, Math.sin(ang) * 15, 17, 6, j % 2 ? '#ffa7b3' : '#ffe3dd', ang);
      }
      oval(c, 0, 0, 8, 8, '#ffce51');
    }
    c.restore();
  }
}
