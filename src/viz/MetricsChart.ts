export interface MetricPoint {
  iter: number;
  bestA: number;
  meanA?: number;
  diversityA?: number;
  bestB?: number;
  /** Optional multi-series map for 4-Way DL Gradient Race (e.g. sgd, momentum, rmsprop, adam) */
  multi?: Record<string, number>;
}

const MULTI_COLORS: Record<string, string> = {
  sgd: '#f43f5e',
  momentum: '#f59e0b',
  rmsprop: '#a855f7',
  adam: '#38bdf8',
};

/**
 * Zero-dependency High-DPI Canvas scientific convergence & diversity curve plotter
 * with built-in CSV and High-DPI PNG export for papers & presentations.
 */
export class MetricsChart {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private history: MetricPoint[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  public clear(): void {
    this.history = [];
    this.render(false);
  }

  public push(pt: MetricPoint, arenaMode: boolean): void {
    this.history.push(pt);
    if (this.history.length > 400) this.history.shift();
    this.render(arenaMode);
  }

  public getHistory(): MetricPoint[] {
    return this.history;
  }

  public render(arenaMode: boolean): void {
    const w = this.canvas.clientWidth || 300;
    const h = this.canvas.clientHeight || 140;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.drawToContext(this.ctx, w, h, dpr, arenaMode);
  }

  private drawToContext(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dpr: number,
    arenaMode: boolean,
    exportTitle?: string
  ): void {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, w, h);

    const padL = 40;
    const padR = 12;
    const padT = exportTitle ? 28 : 16;
    const padB = 20;
    const pw = Math.max(10, w - padL - padR);
    const ph = Math.max(10, h - padT - padB);

    if (exportTitle) {
      ctx.fillStyle = '#f1f5f9';
      ctx.font = '700 12px "Inter", "PingFang SC", sans-serif';
      ctx.fillText(exportTitle, padL, 17);
    }

    // Horizontal grid
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const y = padT + (ph * i) / 3;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
    }

    if (this.history.length < 2) {
      ctx.fillStyle = '#64748b';
      ctx.font = '11px "JetBrains Mono", monospace';
      ctx.fillText('Press Play or Step to plot convergence', padL + 8, padT + ph / 2);
      return;
    }

    const isMulti = Boolean(this.history[0].multi);
    let minY = Infinity;
    let maxY = -Infinity;

    for (const p of this.history) {
      if (isMulti && p.multi) {
        for (const v of Object.values(p.multi)) {
          if (Number.isFinite(v)) {
            minY = Math.min(minY, v);
            maxY = Math.max(maxY, v);
          }
        }
      } else {
        if (Number.isFinite(p.bestA)) {
          minY = Math.min(minY, p.bestA);
          maxY = Math.max(maxY, p.bestA);
        }
        if (!arenaMode && p.meanA !== undefined && Number.isFinite(p.meanA)) {
          maxY = Math.max(maxY, Math.min(p.meanA, Math.max(10, p.bestA * 4 + 15)));
        }
        if (arenaMode && p.bestB !== undefined && Number.isFinite(p.bestB)) {
          minY = Math.min(minY, p.bestB);
          maxY = Math.max(maxY, p.bestB);
        }
      }
    }
    if (!Number.isFinite(minY) || !Number.isFinite(maxY)) return;
    if (maxY - minY < 1e-4) maxY = minY + 1;

    const toX = (idx: number) => padL + (idx / (this.history.length - 1)) * pw;
    const toY = (val: number) => {
      const clamped = Math.max(minY, Math.min(maxY, val));
      return padT + ph - ((clamped - minY) / (maxY - minY)) * ph;
    };

    if (isMulti && this.history[0].multi) {
      const keys = Object.keys(this.history[0].multi);
      for (const k of keys) {
        ctx.strokeStyle = MULTI_COLORS[k] ?? '#38bdf8';
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        this.history.forEach((p, idx) => {
          const val = p.multi?.[k];
          if (val === undefined) return;
          const x = toX(idx);
          const y = toY(val);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }
    } else {
      if (!arenaMode) {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
        ctx.beginPath();
        ctx.moveTo(toX(0), padT + ph);
        this.history.forEach((p, idx) => {
          const d = (p.diversityA ?? 0) / 100;
          ctx.lineTo(toX(idx), padT + ph - d * ph);
        });
        ctx.lineTo(toX(this.history.length - 1), padT + ph);
        ctx.closePath();
        ctx.fill();

        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        this.history.forEach((p, idx) => {
          if (p.meanA === undefined) return;
          const x = toX(idx);
          const y = toY(p.meanA);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();
      }

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      this.history.forEach((p, idx) => {
        const x = toX(idx);
        const y = toY(p.bestA);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      if (arenaMode) {
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        this.history.forEach((p, idx) => {
          if (p.bestB === undefined) return;
          const x = toX(idx);
          const y = toY(p.bestB);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillText(maxY.toFixed(1), 3, padT + 4);
    ctx.fillText(minY.toFixed(1), 3, padT + ph);
    ctx.fillText(`Iter ${this.history[this.history.length - 1].iter}`, w - 62, h - 5);
  }

  /** Export clean publication-ready CSV of convergence telemetry */
  public exportCSV(filename: string): void {
    if (this.history.length === 0) return;
    const isMulti = Boolean(this.history[0].multi);
    let csv = '';
    if (isMulti && this.history[0].multi) {
      const keys = Object.keys(this.history[0].multi);
      csv = `iteration,${keys.join(',')}\n`;
      for (const p of this.history) {
        csv += `${p.iter},${keys.map((k) => (p.multi?.[k] ?? '').toString()).join(',')}\n`;
      }
    } else {
      csv = 'iteration,best_A,mean_A,diversity_A,best_B\n';
      for (const p of this.history) {
        csv += `${p.iter},${p.bestA.toFixed(6)},${p.meanA?.toFixed(6) ?? ''},${p.diversityA?.toFixed(2) ?? ''},${p.bestB?.toFixed(6) ?? ''}\n`;
      }
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  /** Export 2x High-DPI standalone PNG of the convergence curve for PPT / LaTeX papers */
  public exportPNG(filename: string, arenaMode: boolean, title: string): void {
    const off = document.createElement('canvas');
    const w = 720;
    const h = 340;
    const dpr = 2;
    off.width = w * dpr;
    off.height = h * dpr;
    const ctx = off.getContext('2d')!;
    this.drawToContext(ctx, w, h, dpr, arenaMode, title);
    const a = document.createElement('a');
    a.href = off.toDataURL('image/png');
    a.download = filename;
    a.click();
  }
}
