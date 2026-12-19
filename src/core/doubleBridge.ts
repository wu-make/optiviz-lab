import type { Language } from '../types';
import { SeededRNG } from './rng';

export interface BridgeAnt {
  branch: 'short' | 'long';
  returning: boolean;
  carrying: boolean;
  progress: number; // 0..1 along branch
  speed: number;
  legPhase: number;
}

export interface DoubleBridgeSnapshot {
  iteration: number;
  tauShort: number;
  tauLong: number;
  shortRatio: number; // 0..100 % of ants currently on short bridge
  longRatio: number;
  sugarCollected: number;
  shortBlocked: boolean;
  ants: BridgeAnt[];
  narration: Record<Language, string>;
}

/**
 * Classic Deneubourg (1990) Ant Colony Double-Bridge Experiment:
 * Nest <-> Short Upper Bridge (L=1.0) vs Long Lower Bridge (L=2.08) <-> Sugar Cube!
 * Demonstrates emergent positive feedback AND live dynamic re-routing when a stone blocks the short bridge!
 */
export class DoubleBridgeSimulation {
  private rng: SeededRNG;
  private ants: BridgeAnt[] = [];
  public tauShort = 1.0;
  public tauLong = 1.0;
  public shortBlocked = false;
  public sugarCollected = 0;
  private iteration = 0;
  private params: Record<string, number>;

  constructor(params: Record<string, number>, seed = 42) {
    this.params = { ...params };
    this.rng = new SeededRNG(seed);
    this.init();
  }

  private init(): void {
    const count = Math.max(8, Math.min(60, Math.round(this.params.ants ?? 36)));
    this.tauShort = 1.0;
    this.tauLong = 1.0;
    this.sugarCollected = 0;
    this.iteration = 0;
    this.ants = [];

    for (let i = 0; i < count; i++) {
      // Initial 50/50 split between short & long bridges (zero prior knowledge!)
      const branch: 'short' | 'long' = i % 2 === 0 ? 'short' : 'long';
      this.ants.push({
        branch,
        returning: false,
        carrying: false,
        progress: 0,
        speed: 0.92 + this.rng.next() * 0.22,
        legPhase: i * 1.4,
      });
    }
  }

  public toggleShortBridgeBlock(): void {
    this.shortBlocked = !this.shortBlocked;
    // Only ants that reach the barrier turn back. Those past it keep going.
  }

  private chooseBranch(): 'short' | 'long' {
    const alpha = Math.max(0.2, this.params.alpha ?? 1.5);
    const wShort = Math.pow(this.tauShort + 0.25, alpha);
    const wLong = Math.pow(this.tauLong + 0.25, alpha);
    const pShort = wShort / (wShort + wLong);
    return this.rng.next() < pShort ? 'short' : 'long';
  }

  /** Advance continuous ant physics + pheromone deposit/evaporation by dtSeconds */
  public tick(dtSeconds: number): DoubleBridgeSnapshot {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return this.getSnapshot();
    this.iteration++;
    const steps = Math.ceil(dtSeconds * 30);
    for (let i = 0; i < steps; i++) this.advance(dtSeconds / steps);
    return this.getSnapshot();
  }

  private advance(dtSeconds: number): void {
    const rho = Math.max(0.02, Math.min(0.85, this.params.rho ?? 0.22));
    // Evaporation proportional to time step
    const evap = Math.pow(1 - rho * 0.38, dtSeconds * 4.5);
    this.tauShort = Math.max(0.12, this.tauShort * evap);
    this.tauLong = Math.max(0.12, this.tauLong * evap);

    const shortLenFactor = 1.0;
    const longLenFactor = 2.08;

    for (const ant of this.ants) {
      const lenFactor = ant.branch === 'short' ? shortLenFactor : longLenFactor;
      const deltaP = (ant.speed * 0.42 * dtSeconds) / lenFactor;
      ant.legPhase += dtSeconds * 28;

      const start = ant.progress;
      ant.progress += ant.returning ? -deltaP : deltaP;
      if (this.shortBlocked && ant.branch === 'short' &&
          (ant.returning ? start >= 0.5 && ant.progress <= 0.5 : start <= 0.5 && ant.progress >= 0.5)) {
        ant.progress = ant.returning ? 0.50001 : 0.49999;
        ant.returning = !ant.returning;
        continue;
      }
      if (ant.progress >= 1) {
        ant.progress = 1;
        ant.returning = true;
        // An unsuccessful crossing is noticed only after the ant backtracks.
        if (ant.carrying) this.tauShort = Math.max(0.12, this.tauShort * 0.35);
        ant.carrying = true;
        ant.branch = this.chooseBranch();
      } else if (ant.progress <= 0) {
        ant.progress = 0;
        ant.returning = false;
        if (!ant.carrying) this.tauShort = Math.max(0.12, this.tauShort * 0.35);
        if (ant.carrying) {
          this.sugarCollected++;
          ant.carrying = false;
          if (ant.branch === 'short') this.tauShort = Math.min(14, this.tauShort + 0.67);
          else this.tauLong = Math.min(14, this.tauLong + 0.67);
        }
        ant.branch = this.chooseBranch();
      }
    }
  }

  public getSnapshot(): DoubleBridgeSnapshot {
    const shortCount = this.ants.filter((a) => a.branch === 'short').length;
    const shortRatio = (shortCount / Math.max(1, this.ants.length)) * 100;
    const longRatio = 100 - shortRatio;

    const narration: Record<Language, string> = {
      zh: this.shortBlocked
        ? `🪨 短桥已被巨石堵断！蚂蚁在路口碰壁折返，短桥信息素快速挥发，整支蚁群正自动重新开辟长桥通路（长桥占比 ${longRatio.toFixed(0)}%，已搬回方糖 ${this.sugarCollected} 粒）`
        : `🐜 [经典双桥实验]：蚂蚁从巢口均分出发，带糖抵巢才强化返程路线（短桥 τ=${this.tauShort.toFixed(2)} vs 长桥 τ=${this.tauLong.toFixed(2)}），当前有 ${shortRatio.toFixed(0)}% 蚂蚁在短桥上！`,
      en: this.shortBlocked
        ? `🪨 Short bridge BLOCKED by stone! Ants bounce back, short trail evaporates, and the colony dynamically reroutes onto the long bridge (${longRatio.toFixed(0)}% on long bridge, ${this.sugarCollected} sugar delivered).`
        : `🐜 [Double-Bridge Experiment]: Ants depart evenly. Each delivery reinforces its return path (τ=${this.tauShort.toFixed(2)} vs ${this.tauLong.toFixed(2)}), with ${shortRatio.toFixed(0)}% on the short bridge.`,
    };

    return {
      iteration: this.iteration,
      tauShort: this.tauShort,
      tauLong: this.tauLong,
      shortRatio,
      longRatio,
      sugarCollected: this.sugarCollected,
      shortBlocked: this.shortBlocked,
      ants: this.ants.map(a => ({ ...a })),
      narration,
    };
  }
}
