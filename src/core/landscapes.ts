import type { LandscapeId, Language } from '../types';

export interface CustomBump {
  x: number;
  y: number;
  /** Negative = deep trap/valley, Positive = barrier mountain */
  amplitude: number;
  sigma: number;
}

export interface LandscapeSpec {
  id: LandscapeId;
  name: Record<Language, string>;
  bounds: [number, number];
  globalOpt: [number, number];
  globalMinVal: number;
  zScale: number;
  formulaLatex: string;
  difficulty: Record<Language, string>;
  evaluateRaw: (x: number, y: number) => number;
}

export const LANDSCAPES: Record<LandscapeId, LandscapeSpec> = {
  rastrigin: {
    id: 'rastrigin',
    name: { zh: 'Rastrigin 多峰陷阱', en: 'Rastrigin (Multi-Modal)' },
    bounds: [-5.12, 5.12],
    globalOpt: [0, 0],
    globalMinVal: 0,
    zScale: 0.045,
    formulaLatex: String.raw`f(x,y) = 20 + x^2 + y^2 - 10(\cos 2\pi x + \cos 2\pi y)`,
    difficulty: {
      zh: '密布数十个局部极小陷阱，最考验算法“跳出局部最优”的能力',
      en: 'Packed with dozens of local minima traps — tests global escape capability',
    },
    evaluateRaw: (x, y) =>
      20 + x * x - 10 * Math.cos(2 * Math.PI * x) + y * y - 10 * Math.cos(2 * Math.PI * y),
  },
  ackley: {
    id: 'ackley',
    name: { zh: 'Ackley 陡峭漏斗', en: 'Ackley (Steep Funnel)' },
    bounds: [-5, 5],
    globalOpt: [0, 0],
    globalMinVal: 0,
    zScale: 0.16,
    formulaLatex: String.raw`f(x,y) = -20e^{-0.2\sqrt{\frac{x^2+y^2}{2}}} - e^{\frac{\cos 2\pi x + \cos 2\pi y}{2}} + 20 + e`,
    difficulty: {
      zh: '外围平坦起伏、中心陡峭深井，考验宏观探索与局部精搜切换',
      en: 'Nearly flat rippled outer plateau with a deep central funnel',
    },
    evaluateRaw: (x, y) => {
      const t1 = -20 * Math.exp(-0.2 * Math.sqrt(0.5 * (x * x + y * y)));
      const t2 = -Math.exp(0.5 * (Math.cos(2 * Math.PI * x) + Math.cos(2 * Math.PI * y)));
      return t1 + t2 + 20 + Math.E;
    },
  },
  rosenbrock: {
    id: 'rosenbrock',
    name: { zh: 'Rosenbrock 香蕉峡谷', en: 'Rosenbrock (Narrow Valley)' },
    bounds: [-2.2, 2.2],
    globalOpt: [1, 1],
    globalMinVal: 0,
    zScale: 0.0045,
    formulaLatex: String.raw`f(x,y) = (1-x)^2 + 100(y - x^2)^2`,
    difficulty: {
      zh: '极狭窄弯曲山谷，极易找到峡谷但极难沿谷底精准爬到 (1, 1)',
      en: 'Narrow curved parabolic valley — easy to enter, hard to converge along floor',
    },
    evaluateRaw: (x, y) => {
      const a = 1 - x;
      const b = y - x * x;
      return a * a + 100 * b * b;
    },
  },
  sphere: {
    id: 'sphere',
    name: { zh: 'Sphere 经典单峰碗面', en: 'Sphere (Convex Bowl)' },
    bounds: [-5, 5],
    globalOpt: [0, 0],
    globalMinVal: 0,
    zScale: 0.06,
    formulaLatex: String.raw`f(x,y) = x^2 + y^2`,
    difficulty: {
      zh: '最纯粹的凸函数基准，适合新手对比各算法纯粹的收敛速度',
      en: 'Smooth unimodal convex bowl — clean baseline for raw convergence speed',
    },
    evaluateRaw: (x, y) => x * x + y * y,
  },
  schwefel: {
    id: 'schwefel',
    name: { zh: 'Schwefel 欺骗性深渊', en: 'Schwefel (Deceptive)' },
    bounds: [-5, 5],
    globalOpt: [4.2097, 4.2097],
    globalMinVal: 0,
    zScale: 0.015,
    formulaLatex: String.raw`f(x,y) = 837.97 - \sum_{i} 100 x_i \sin\sqrt{|100 x_i|}`,
    difficulty: {
      zh: '全局最优藏在右上角角落，次优陷阱远在相反象限，极易欺骗早熟算法',
      en: 'Deceptive landscape where the second-best pit lies far from the true corner optimum',
    },
    evaluateRaw: (x, y) => {
      const sx = x * 100;
      const sy = y * 100;
      const v =
        418.9829 * 2 -
        sx * Math.sin(Math.sqrt(Math.abs(sx))) -
        sy * Math.sin(Math.sqrt(Math.abs(sy)));
      return Math.max(0, v * 0.12);
    },
  },
};

export function evaluateLandscape(
  id: LandscapeId,
  x: number,
  y: number,
  bumps: CustomBump[] = []
): number {
  let val = LANDSCAPES[id].evaluateRaw(x, y);
  for (const b of bumps) {
    const dx = x - b.x;
    const dy = y - b.y;
    const d2 = dx * dx + dy * dy;
    val += b.amplitude * Math.exp(-d2 / (2 * b.sigma * b.sigma));
  }
  return val;
}
