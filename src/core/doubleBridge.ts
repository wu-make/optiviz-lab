import type { Language } from '../types';
import { SeededRNG } from './rng';

export interface BridgeAnt {
  branch: 'short' | 'long';
  returning: boolean;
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
 * Nest <-> Short Upper Bridge (L=1.0) vs Long Lower Bridge (L=2.05) <-> Sugar Cube!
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
    const count = Math.max(16, Math.min(60, Math.round(this.params.ants ?? 36)));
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
        returning: i % 3 === 0,
        progress: this.rng.next(),
        speed: 0.92 + this.rng.next() * 0.22,
        legPhase: i * 1.4,
      });
    }
  }

  public toggleShortBridgeBlock(): void {
    this.shortBlocked = !this.shortBlocked;
    if (this.shortBlocked) {
      // Ants trapped on the blocked short bridge turn around back to nest/sugar
      for (const a of this.ants) {
        if (a.branch === 'short') {
          a.returning = !a.returning;
        }
      }
    }
  }

  private chooseBranch(): 'short' | 'long' {
    if (this.shortBlocked) return 'long';
    const alpha = Math.max(0.5, this.params.alpha ?? 1.5);
    const wShort = Math.pow(this.tauShort + 0.25, alpha);
    const wLong = Math.pow(this.tauLong + 0.25, alpha);
    const pShort = wShort / (wShort + wLong);
    return this.rng.next() < pShort ? 'short' : 'long';
  }

  /** Advance continuous ant physics + pheromone deposit/evaporation by dtSeconds */
  public tick(dtSeconds: number): DoubleBridgeSnapshot {
    this.iteration++;
    const rho = Math.max(0.02, Math.min(0.6, this.params.rho ?? 0.22));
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

      if (!ant.returning) {
        ant.progress += deltaP;
        // Hit obstacle stone at midpoint of short bridge -> bounce back!
        if (this.shortBlocked && ant.branch === 'short' && ant.progress >= 0.46) {
          ant.returning = true;
          ant.progress = 0.45;
          continue;
        }
        if (ant.progress >= 1.0) {
          ant.progress = 1.0;
          ant.returning = true;
          // Deposit pheromone upon reaching sugar cube
          if (ant.branch === 'short') this.tauShort = Math.min(14, this.tauShort + 0.34);
          else this.tauLong = Math.min(14, this.tauLong + 0.34);
          // Pick return bridge based on pheromone at sugar junction
          ant.branch = this.chooseBranch();
        }
      } else {
        ant.progress -= deltaP;
        if (this.shortBlocked && ant.branch === 'short' && ant.progress <= 0.54) {
          ant.branch = 'long';
          ant.progress = 0.78;
          continue;
        }
        if (ant.progress <= 0.0) {
          ant.progress = 0.0;
          ant.returning = false;
          this.sugarCollected++;
          // Deposit pheromone upon delivering sugar to nest
          if (ant.branch === 'short') this.tauShort = Math.min(14, this.tauShort + 0.46);
          else this.tauLong = Math.min(14, this.tauLong + 0.46);
          ant.branch = this.chooseBranch();
        }
      }
    }

    return this.getSnapshot();
  }

  public getSnapshot(): DoubleBridgeSnapshot {
    const shortCount = this.ants.filter((a) => a.branch === 'short').length;
    const shortRatio = (shortCount / Math.max(1, this.ants.length)) * 100;
    const longRatio = 100 - shortRatio;

    const narration: Record<Language, string> = {
      zh: this.shortBlocked
        ? `🪨 短桥已被巨石堵断！蚂蚁在路口碰壁折返，短桥信息素快速挥发，整支蚁群正自动重新开辟长桥通路（长桥占比 ${longRatio.toFixed(0)}%，已搬回方糖 ${this.sugarCollected} 粒）`
        : `🐜 [经典双桥实验]：初始蚂蚁 50/50 盲目分流，但短桥往返快一倍、单位时间信息素更浓（短桥 τ=${this.tauShort.toFixed(2)} vs 长桥 τ=${this.tauLong.toFixed(2)}），正反馈吸引 ${shortRatio.toFixed(0)}% 蚂蚁汇聚短桥！`,
      en: this.shortBlocked
        ? `🪨 Short bridge BLOCKED by stone! Ants bounce back, short trail evaporates, and the colony dynamically reroutes onto the long bridge (${longRatio.toFixed(0)}% on long bridge, ${this.sugarCollected} sugar delivered).`
        : `🐜 [Double-Bridge Experiment]: Ants split 50/50 initially, but faster round-trips build stronger pheromone on the short bridge (τ=${this.tauShort.toFixed(2)} vs ${this.tauLong.toFixed(2)}), pulling ${shortRatio.toFixed(0)}% of the colony!`,
    };

    return {
      iteration: this.iteration,
      tauShort: this.tauShort,
      tauLong: this.tauLong,
      shortRatio,
      longRatio,
      sugarCollected: this.sugarCollected,
      shortBlocked: this.shortBlocked,
      ants: this.ants,
      narration,
    };
  }
}
