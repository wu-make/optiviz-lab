import type { CityNode, TspStepSnapshot } from '../types';

export class TspCanvasView {
  public readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private container: HTMLElement;
  private cities: CityNode[] = [];
  private lastSnapA: TspStepSnapshot | null = null;
  private lastSnapB: TspStepSnapshot | null = null;

  public onAddCity?: (x: number, y: number) => void;
  public onRemoveCity?: (index: number) => void;

  constructor(container: HTMLElement) {
    this.container = container;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'stage-canvas';
    this.canvas.style.display = 'none';
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;

    this.canvas.addEventListener('click', this.handleClick);
    this.canvas.addEventListener('contextmenu', this.handleRightClick);
    window.addEventListener('resize', this.resize);
  }

  public setVisible(visible: boolean): void {
    this.canvas.style.display = visible ? 'block' : 'none';
    if (visible) this.resize();
  }

  public resize = (): void => {
    const w = this.container.clientWidth || 760;
    const h = Math.max(1, this.container.clientHeight || 560);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.cities.length > 0 && this.canvas.style.display !== 'none') {
      this.render(this.cities, this.lastSnapA, this.lastSnapB);
    }
  };

  public render(
    cities: CityNode[],
    snapA: TspStepSnapshot | null,
    snapB?: TspStepSnapshot | null
  ): void {
    this.cities = cities;
    this.lastSnapA = snapA;
    this.lastSnapB = snapB ?? null;
    const w = this.container.clientWidth || 760;
    const h = Math.max(1, this.container.clientHeight || 560);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Deep slate map background + fine cartographic grid
    ctx.fillStyle = '#080d18';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(51, 65, 85, 0.25)';
    ctx.lineWidth = 1;
    const step = 44;
    ctx.beginPath();
    for (let x = step; x < w; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = step; y < h; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    const padX = 28;
    const padTop = 74;
    const padBot = 68;
    const toPx = (c: CityNode): [number, number] => [
      padX + c.x * (w - padX * 2),
      padTop + c.y * (h - padTop - padBot),
    ];

    // 1. ACO Pheromone glowing network heatmap
    if (snapA?.pheromone) {
      const tau = snapA.pheromone;
      const n = cities.length;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const strength = tau[i]?.[j] ?? 0;
          if (strength < 0.08) continue;
          const [x1, y1] = toPx(cities[i]);
          const [x2, y2] = toPx(cities[j]);
          ctx.strokeStyle = `rgba(250, 204, 21, ${(strength * 0.72).toFixed(3)})`;
          ctx.lineWidth = 0.8 + strength * 5.2;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }
    }

    // 2. Arena Opponent B best tour (dashed rose)
    if (snapB && snapB.bestTour.length > 1) {
      ctx.save();
      ctx.setLineDash([7, 6]);
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.85)';
      ctx.lineWidth = 2.6;
      this.strokeTour(ctx, cities, snapB.bestTour, toPx);
      ctx.restore();
    }

    // 3. Primary Algo A current tour (faint) & best tour (glowing cyan)
    if (snapA && snapA.currentTour.length > 1) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1.4;
      this.strokeTour(ctx, cities, snapA.currentTour, toPx);
    }

    if (snapA && snapA.bestTour.length > 1) {
      ctx.save();
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 10;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3.0;
      this.strokeTour(ctx, cities, snapA.bestTour, toPx);
      ctx.restore();
    }

    // 4. Highlight swapped 2-opt or Tabu locked edges
    if (snapA?.highlightEdges) {
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3.5;
      for (const [a, b] of snapA.highlightEdges) {
        if (!cities[a] || !cities[b]) continue;
        const [x1, y1] = toPx(cities[a]);
        const [x2, y2] = toPx(cities[b]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }

    // 5. Render City Nodes & Labels
    ctx.font = '600 11px "Inter", "PingFang SC", sans-serif';
    cities.forEach((city, idx) => {
      const [cx, cy] = toPx(city);
      ctx.fillStyle = idx === 0 ? '#10b981' : '#f8fafc';
      ctx.beginPath();
      ctx.arc(cx, cy, idx === 0 ? 6.5 : 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.stroke();

      const label = city.name ?? String(idx + 1);
      ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
      ctx.fillText(label, cx + 8, cy + 4);
    });
  }

  private strokeTour(
    ctx: CanvasRenderingContext2D,
    cities: CityNode[],
    tour: number[],
    toPx: (c: CityNode) => [number, number]
  ): void {
    ctx.beginPath();
    tour.forEach((idx, pos) => {
      const c = cities[idx];
      if (!c) return;
      const [x, y] = toPx(c);
      if (pos === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    const first = cities[tour[0]];
    if (first) {
      const [fx, fy] = toPx(first);
      ctx.lineTo(fx, fy);
    }
    ctx.stroke();
  }

  private handleClick = (e: MouseEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    const padX = 28;
    const padTop = 74;
    const padBot = 68;
    const nx = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left - padX) / Math.max(1, rect.width - padX * 2)));
    const ny = Math.max(0.06, Math.min(0.94, (e.clientY - rect.top - padTop) / Math.max(1, rect.height - padTop - padBot)));
    this.onAddCity?.(nx, ny);
  };

  private handleRightClick = (e: MouseEvent): void => {
    e.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const padX = 28;
    const padTop = 74;
    const padBot = 68;
    const nx = (e.clientX - rect.left - padX) / Math.max(1, rect.width - padX * 2);
    const ny = (e.clientY - rect.top - padTop) / Math.max(1, rect.height - padTop - padBot);
    let bestIdx = -1;
    let bestD = 0.04;
    this.cities.forEach((c, idx) => {
      const d = Math.hypot(c.x - nx, c.y - ny);
      if (d < bestD) {
        bestD = d;
        bestIdx = idx;
      }
    });
    if (bestIdx !== -1 && this.cities.length > 5) {
      this.onRemoveCity?.(bestIdx);
    }
  };
}
