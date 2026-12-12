export interface MetricPoint {
  iter: number;
  bestA: number;
  meanA?: number;
  diversityA?: number;
  bestB?: number;
}

/**
 * Zero-dependency High-DPI Canvas scientific convergence & diversity curve plotter.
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

  public render(arenaMode: boolean): void {
    const w = this.canvas.clientWidth || 300;
    const h = this.canvas.clientHeight || 140;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, w, h);

    const padL = 36;
    const padR = 10;
    const padT = 16;
    const padB = 20;
    const pw = Math.max(10, w - padL - padR);
    const ph = Math.max(10, h - padT - padB);

    // Subtle horizontal grid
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

    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of this.history) {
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
    if (!Number.isFinite(minY) || !Number.isFinite(maxY)) return;
    if (maxY - minY < 1e-4) maxY = minY + 1;

    const toX = (idx: number) => padL + (idx / (this.history.length - 1)) * pw;
    const toY = (val: number) => {
      const clamped = Math.max(minY, Math.min(maxY, val));
      return padT + ph - ((clamped - minY) / (maxY - minY)) * ph;
    };

    // Subtle Diversity % area fill in Single mode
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

      // Mean Fitness dashed amber line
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

    // Algo A Best Curve (Cyan)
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

    // Arena Algo B Best Curve (Rose)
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

    // Y-axis min/max labels
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillText(maxY.toFixed(1), 3, padT + 4);
    ctx.fillText(minY.toFixed(1), 3, padT + ph);
    ctx.fillText(`Iter ${this.history[this.history.length - 1].iter}`, w - 60, h - 5);
  }
}
