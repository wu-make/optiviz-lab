import type { GradientAlgoId, GradientBallState, GradientStepSnapshot, GradientSurfaceId, Language } from '../types';

export interface GradientSurfaceSpec {
  id: GradientSurfaceId;
  name: Record<Language, string>;
  bounds: [number, number];
  defaultStart: [number, number];
  formulaLatex: string;
  eval: (x: number, y: number) => number;
  grad: (x: number, y: number) => [number, number];
}

export const GRADIENT_SURFACES: Record<GradientSurfaceId, GradientSurfaceSpec> = {
  ravine: {
    id: 'ravine',
    name: { zh: '病态狭长峡谷 (Ravine)', en: 'Ill-Conditioned Ravine' },
    bounds: [-4, 4],
    defaultStart: [-3.3, 2.2],
    formulaLatex: 'f(x,y) = 0.08x^2 + 1.8y^2',
    eval: (x, y) => 0.08 * x * x + 1.8 * y * y,
    grad: (x, y) => [0.16 * x, 3.6 * y],
  },
  saddle: {
    id: 'saddle',
    name: { zh: '经典鞍点逃逸 (Saddle)', en: 'Hyperbolic Saddle Point' },
    bounds: [-2.6, 2.6],
    defaultStart: [-1.85, 0.14],
    formulaLatex: 'f(x,y) = x^2 - y^2 + 0.12(x^4 + y^4) + 2.2',
    eval: (x, y) => x * x - y * y + 0.12 * (x ** 4 + y ** 4) + 2.2,
    grad: (x, y) => [2 * x + 0.48 * x ** 3, -2 * y + 0.48 * y ** 3],
  },
  rosenbrock: {
    id: 'rosenbrock',
    name: { zh: 'Rosenbrock 香蕉谷', en: 'Rosenbrock Banana Valley' },
    bounds: [-2.1, 2.1],
    defaultStart: [-1.55, 1.45],
    formulaLatex: 'f(x,y) = \\frac{1}{10}\\big((1-x)^2 + 18(y-x^2)^2\\big)',
    eval: (x, y) => 0.1 * ((1 - x) ** 2 + 18 * (y - x * x) ** 2),
    grad: (x, y) => [
      0.1 * (-2 * (1 - x) - 72 * x * (y - x * x)),
      0.1 * (36 * (y - x * x)),
    ],
  },
  beale: {
    id: 'beale',
    name: { zh: '非对称平缓盆地 (Beale)', en: 'Asymmetric Sloped Basin' },
    bounds: [-3.5, 3.5],
    defaultStart: [-2.8, -2.2],
    formulaLatex: 'f(x,y) = 0.2(x-1.2)^2 + 0.05(y-0.8)^4 + 0.4\\sin(x)y',
    eval: (x, y) =>
      0.2 * (x - 1.2) ** 2 + 0.05 * (y - 0.8) ** 4 + 0.35 * Math.sin(x) * y + 2.2,
    grad: (x, y) => [
      0.4 * (x - 1.2) + 0.35 * Math.cos(x) * y,
      0.2 * (y - 0.8) ** 3 + 0.35 * Math.sin(x),
    ],
  },
};

export const GRADIENT_COLORS: Record<GradientAlgoId, { hex: number; css: string; label: string }> = {
  sgd: { hex: 0xf43f5e, css: '#f43f5e', label: 'SGD' },
  momentum: { hex: 0xf59e0b, css: '#f59e0b', label: 'Momentum' },
  rmsprop: { hex: 0xa855f7, css: '#a855f7', label: 'RMSProp' },
  adam: { hex: 0x38bdf8, css: '#38bdf8', label: 'Adam' },
};

interface InternalOptState {
  id: GradientAlgoId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  mx: number;
  my: number;
  sx: number;
  sy: number;
  trail: Array<[number, number]>;
}

/**
 * Exact analytical 4-Way Deep Learning Optimizer Racer (SGD vs Momentum vs RMSProp vs Adam).
 */
export class GradientRaceEngine {
  private surfaceId: GradientSurfaceId;
  private params: Record<string, number>;
  private activeIds: GradientAlgoId[];
  private iteration = 0;
  private states: InternalOptState[] = [];
  private startPos: [number, number];

  constructor(
    surfaceId: GradientSurfaceId,
    activeIds: GradientAlgoId[],
    params: Record<string, number>,
    customStart?: [number, number]
  ) {
    this.surfaceId = surfaceId;
    this.activeIds = activeIds;
    this.params = { ...params };
    this.startPos = customStart ? [...customStart] : [...GRADIENT_SURFACES[surfaceId].defaultStart];
    this.reset();
  }

  public reset(): void {
    this.iteration = 0;
    const [sx, sy] = this.startPos;
    this.states = this.activeIds.map((id) => ({
      id,
      x: sx,
      y: sy,
      vx: 0,
      vy: 0,
      mx: 0,
      my: 0,
      sx: 0,
      sy: 0,
      trail: [[sx, sy]],
    }));
  }

  public step(): GradientStepSnapshot {
    this.iteration++;
    const surf = GRADIENT_SURFACES[this.surfaceId];
    const [lo, hi] = surf.bounds;
    const lr = this.params.lr ?? 0.24;
    const beta1 = this.params.beta1 ?? 0.88;
    const beta2 = this.params.beta2 ?? 0.96;
    const eps = 1e-6;

    for (const st of this.states) {
      const [rawGx, rawGy] = surf.grad(st.x, st.y);
      // Clip extreme gradients so wild SGD steps stay inside visible 3D arena
      const gNorm = Math.hypot(rawGx, rawGy);
      const scale = gNorm > 16 ? 16 / gNorm : 1;
      const gx = rawGx * scale;
      const gy = rawGy * scale;

      if (st.id === 'sgd') {
        st.x -= lr * gx;
        st.y -= lr * gy;
      } else if (st.id === 'momentum') {
        st.vx = beta1 * st.vx + gx;
        st.vy = beta1 * st.vy + gy;
        st.x -= lr * 0.55 * st.vx;
        st.y -= lr * 0.55 * st.vy;
      } else if (st.id === 'rmsprop') {
        st.sx = beta2 * st.sx + (1 - beta2) * gx * gx;
        st.sy = beta2 * st.sy + (1 - beta2) * gy * gy;
        st.x -= (lr * 0.55 * gx) / (Math.sqrt(st.sx) + eps);
        st.y -= (lr * 0.55 * gy) / (Math.sqrt(st.sy) + eps);
      } else {
        // Adam with exact bias correction
        st.mx = beta1 * st.mx + (1 - beta1) * gx;
        st.my = beta1 * st.my + (1 - beta1) * gy;
        st.sx = beta2 * st.sx + (1 - beta2) * gx * gx;
        st.sy = beta2 * st.sy + (1 - beta2) * gy * gy;
        const mHatX = st.mx / (1 - Math.pow(beta1, this.iteration));
        const mHatY = st.my / (1 - Math.pow(beta1, this.iteration));
        const vHatX = st.sx / (1 - Math.pow(beta2, this.iteration));
        const vHatY = st.sy / (1 - Math.pow(beta2, this.iteration));
        st.x -= (lr * 0.65 * mHatX) / (Math.sqrt(vHatX) + eps);
        st.y -= (lr * 0.65 * mHatY) / (Math.sqrt(vHatY) + eps);
      }

      st.x = Math.max(lo, Math.min(hi, st.x));
      st.y = Math.max(lo, Math.min(hi, st.y));
      st.trail.push([st.x, st.y]);
      if (st.trail.length > 140) st.trail.shift();
    }

    return this.getSnapshot();
  }

  public getSnapshot(): GradientStepSnapshot {
    const surf = GRADIENT_SURFACES[this.surfaceId];
    const balls: GradientBallState[] = this.states.map((st) => {
      const [gx, gy] = surf.grad(st.x, st.y);
      const loss = surf.eval(st.x, st.y);
      return {
        id: st.id,
        x: st.x,
        y: st.y,
        loss,
        gx,
        gy,
        colorHex: GRADIENT_COLORS[st.id].hex,
        colorCss: GRADIENT_COLORS[st.id].css,
        trail: st.trail,
      };
    });

    const sorted = [...balls].sort((a, b) => a.loss - b.loss);
    const leader = sorted[0];
    const narration: Record<Language, string> = {
      zh:
        balls.length > 1
          ? `第 ${this.iteration} 步 [深度学习 4 球擂台]：${leader.id.toUpperCase()} 暂居领先 (Loss=${leader.loss.toFixed(4)})。注意观察 SGD 在陡峭峡谷壁的锯齿震荡 vs Adam 自适应步长平滑滑降！`
          : `第 ${this.iteration} 步 [${leader.id.toUpperCase()}]：沿负梯度方向下降，当前 Loss = ${leader.loss.toFixed(4)}`,
      en:
        balls.length > 1
          ? `Step ${this.iteration} [4-Ball DL Race]: ${leader.id.toUpperCase()} leads (Loss=${leader.loss.toFixed(4)}). Compare SGD canyon zig-zagging vs Adam adaptive descent!`
          : `Step ${this.iteration} [${leader.id.toUpperCase()}]: Descending negative gradient, Loss = ${leader.loss.toFixed(4)}`,
    };

    return { iteration: this.iteration, balls, narration };
  }
}
