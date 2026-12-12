import type { GridStepSnapshot } from '../types';
import type { GridWorld } from '../core/gridAlgos';

export class GridCanvasView {
  public readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private container: HTMLElement;

  private world: GridWorld | null = null;
  private lastSnapA: GridStepSnapshot | null = null;
  private lastSnapB: GridStepSnapshot | null = null;
  private lastLabelA?: string;
  private lastLabelB?: string;
  private dragMode: 'none' | 'wall' | 'erase' | 'start' | 'goal' = 'none';
  private arenaSplit = false;

  public onWorldEdited?: () => void;

  constructor(container: HTMLElement) {
    this.container = container;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'stage-canvas';
    this.canvas.style.display = 'none';
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;

    this.canvas.addEventListener('pointerdown', this.handleDown);
    this.canvas.addEventListener('pointermove', this.handleMove);
    window.addEventListener('pointerup', () => (this.dragMode = 'none'));
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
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
    if (this.world && this.canvas.style.display !== 'none') {
      this.render(this.world, this.lastSnapA, this.lastSnapB, this.lastLabelA, this.lastLabelB);
    }
  };

  public render(
    world: GridWorld,
    snapA: GridStepSnapshot | null,
    snapB?: GridStepSnapshot | null,
    labelA?: string,
    labelB?: string
  ): void {
    this.world = world;
    this.lastSnapA = snapA;
    this.lastSnapB = snapB ?? null;
    this.lastLabelA = labelA;
    this.lastLabelB = labelB;
    this.arenaSplit = Boolean(snapB);

    const w = this.container.clientWidth || 760;
    const h = Math.max(1, this.container.clientHeight || 560);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#080d18';
    ctx.fillRect(0, 0, w, h);

    if (snapB) {
      // Side-by-side split Arena view shifted cleanly below top HUD pills!
      const halfW = (w - 24) / 2;
      this.drawSinglePanel(ctx, world, snapA, 8, 84, halfW, h - 148, '#38bdf8', labelA ?? 'Algo A');
      this.drawSinglePanel(ctx, world, snapB, halfW + 16, 84, halfW, h - 148, '#f43f5e', labelB ?? 'Algo B');
    } else {
      this.drawSinglePanel(ctx, world, snapA, 16, 74, w - 32, h - 138, '#38bdf8');
    }
  }

  private drawSinglePanel(
    ctx: CanvasRenderingContext2D,
    world: GridWorld,
    snap: GridStepSnapshot | null,
    ox: number,
    oy: number,
    pw: number,
    ph: number,
    accent: string,
    title?: string
  ): void {
    const { cols, rows, walls, start, goal } = world;
    const cell = Math.min(pw / cols, ph / rows);
    const gridW = cell * cols;
    const gridH = cell * rows;
    const gx = ox + (pw - gridW) / 2;
    const gy = oy + (ph - gridH) / 2;

    if (title) {
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.fillStyle = accent;
      ctx.fillText(
        `${title}  ·  Visited: ${snap?.visitedCount ?? 0}  ·  Len: ${snap?.found ? snap.pathLength.toFixed(1) : '--'}`,
        gx,
        oy - 8
      );
    }

    // Cells
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const x = gx + c * cell;
        const y = gy + r * cell;

        if (walls[idx] === 1) {
          ctx.fillStyle = '#334155';
        } else if (snap?.cellStates) {
          const st = snap.cellStates[idx];
          ctx.fillStyle =
            st === 2
              ? 'rgba(56, 189, 248, 0.22)'
              : st === 1
                ? 'rgba(16, 185, 129, 0.45)'
                : '#0d1424';
        } else {
          ctx.fillStyle = '#0d1424';
        }

        ctx.fillRect(x + 0.5, y + 0.5, Math.max(1, cell - 1), Math.max(1, cell - 1));
      }
    }

    // RRT* Exploration Tree
    if (snap?.rrtNodes && snap.rrtNodes.length > 1) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 1; i < snap.rrtNodes.length; i++) {
        const node = snap.rrtNodes[i];
        const par = snap.rrtNodes[node.parent];
        if (!par) continue;
        ctx.moveTo(gx + par.x * cell, gy + par.y * cell);
        ctx.lineTo(gx + node.x * cell, gy + node.y * cell);
      }
      ctx.stroke();
    }

    // Optimal Path
    if (snap && snap.path.length >= 2) {
      ctx.save();
      ctx.strokeStyle = '#facc15';
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 8;
      ctx.lineWidth = Math.max(2.5, cell * 0.24);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      snap.path.forEach(([pc, pr], idx) => {
        const px = gx + pc * cell;
        const py = gy + pr * cell;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Start (Emerald) & Goal (Rose) markers
    const drawMarker = (c: number, r: number, color: string, letter: string) => {
      const mx = gx + (c + 0.5) * cell;
      const my = gy + (r + 0.5) * cell;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(mx, my, cell * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#070b14';
      ctx.font = `700 ${Math.max(9, Math.round(cell * 0.5))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(letter, mx, my + 0.5);
      ctx.textAlign = 'start';
      ctx.textBaseline = 'alphabetic';
    };

    drawMarker(start[0], start[1], '#10b981', 'S');
    drawMarker(goal[0], goal[1], '#f43f5e', 'G');
  }

  private pointerToCell(e: PointerEvent): [number, number] | null {
    if (!this.world || this.arenaSplit) return null;
    const rect = this.canvas.getBoundingClientRect();
    const pw = rect.width - 32;
    const ph = rect.height - 138;
    const cell = Math.min(pw / this.world.cols, ph / this.world.rows);
    const gx = 16 + (pw - cell * this.world.cols) / 2;
    const gy = 74 + (ph - cell * this.world.rows) / 2;
    const c = Math.floor((e.clientX - rect.left - gx) / cell);
    const r = Math.floor((e.clientY - rect.top - gy) / cell);
    if (c < 0 || c >= this.world.cols || r < 0 || r >= this.world.rows) return null;
    return [c, r];
  }

  private handleDown = (e: PointerEvent): void => {
    const cell = this.pointerToCell(e);
    if (!cell || !this.world) return;
    const [c, r] = cell;
    if (c === this.world.start[0] && r === this.world.start[1]) {
      this.dragMode = 'start';
      return;
    }
    if (c === this.world.goal[0] && r === this.world.goal[1]) {
      this.dragMode = 'goal';
      return;
    }
    this.dragMode = e.button === 2 || this.world.walls[r * this.world.cols + c] === 1 ? 'erase' : 'wall';
    this.applyDrag(c, r);
  };

  private handleMove = (e: PointerEvent): void => {
    if (this.dragMode === 'none') return;
    const cell = this.pointerToCell(e);
    if (!cell) return;
    this.applyDrag(cell[0], cell[1]);
  };

  private applyDrag(c: number, r: number): void {
    if (!this.world) return;
    const { cols, walls, start, goal } = this.world;
    if (this.dragMode === 'start') {
      if (c === goal[0] && r === goal[1]) return;
      walls[r * cols + c] = 0;
      this.world.start = [c, r];
    } else if (this.dragMode === 'goal') {
      if (c === start[0] && r === start[1]) return;
      walls[r * cols + c] = 0;
      this.world.goal = [c, r];
    } else if (this.dragMode === 'wall') {
      if ((c === start[0] && r === start[1]) || (c === goal[0] && r === goal[1])) return;
      walls[r * cols + c] = 1;
    } else if (this.dragMode === 'erase') {
      walls[r * cols + c] = 0;
    }
    this.onWorldEdited?.();
  }
}
