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
  private editNotified = false;
  private arenaSplit = false;

  public onWorldEdited?: () => void;
  public onWorldWillEdit?: () => void;

  constructor(container: HTMLElement) {
    this.container = container;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'stage-canvas';
    this.canvas.style.display = 'none';
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;

    this.canvas.addEventListener('pointerdown', this.handleDown);
    this.canvas.addEventListener('pointermove', this.handleMove);
    window.addEventListener('pointerup', () => { this.dragMode = 'none'; this.editNotified = false; });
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
      this.renderFrame(performance.now());
    }
  };

  public updateData(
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
    this.renderFrame(performance.now());
  }

  public renderFrame(nowMs: number): void {
    if (this.canvas.style.display === 'none' || !this.world) return;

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

    if (this.lastSnapB) {
      const halfW = (w - 24) / 2;
      this.drawSinglePanel(ctx, this.world, this.lastSnapA, 8, 84, halfW, h - 148, '#38bdf8', nowMs, this.lastLabelA ?? 'Algo A');
      this.drawSinglePanel(ctx, this.world, this.lastSnapB, halfW + 16, 84, halfW, h - 148, '#f43f5e', nowMs, this.lastLabelB ?? 'Algo B');
    } else {
      this.drawSinglePanel(ctx, this.world, this.lastSnapA, 16, 74, w - 32, h - 138, '#38bdf8', nowMs);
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
    nowMs: number,
    title?: string
  ): void {
    const { cols, rows, walls, start, goal } = world;
    const cell = Math.min(pw / cols, ph / rows);
    const gridW = cell * cols;
    const gridH = cell * rows;
    const gx = ox + (pw - gridW) / 2;
    const gy = oy + (ph - gridH) / 2;
    const pulse = 0.55 + Math.sin(nowMs * 0.006) * 0.2;

    if (title) {
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.fillStyle = accent;
      ctx.fillText(
        `${title}  ·  Visited: ${snap?.visitedCount ?? 0}  ·  Len: ${snap?.found ? snap.pathLength.toFixed(1) : '--'}`,
        gx,
        oy - 8
      );
    }

    // Cells + Beveled 3D Architectural Obstacle Bricks
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const x = gx + c * cell;
        const y = gy + r * cell;
        const sz = Math.max(1, cell - 1);

        if (walls[idx] === 1) {
          // Physical raised wall block with top-left highlight & dark mortar seam
          ctx.fillStyle = '#334155';
          ctx.fillRect(x + 0.5, y + 0.5, sz, sz);
          ctx.fillStyle = '#475569';
          ctx.fillRect(x + 0.5, y + 0.5, sz, Math.max(1.5, sz * 0.24));
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(x + 0.5, y + sz - Math.max(1.5, sz * 0.2), sz, Math.max(1.5, sz * 0.2));
        } else if (snap?.cellStates) {
          const st = snap.cellStates[idx];
          if (st === 2) {
            ctx.fillStyle = 'rgba(56, 189, 248, 0.21)';
          } else if (st === 1) {
            ctx.fillStyle = `rgba(16, 185, 129, ${(pulse * 0.72).toFixed(2)})`;
          } else {
            ctx.fillStyle = '#0d1424';
          }
          ctx.fillRect(x + 0.5, y + 0.5, sz, sz);
        } else {
          ctx.fillStyle = '#0d1424';
          ctx.fillRect(x + 0.5, y + 0.5, sz, sz);
        }
      }
    }

    // RRT* Continuous Exploration Vine / Tree
    if (snap?.rrtNodes && snap.rrtNodes.length > 1) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.58)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (let i = 1; i < snap.rrtNodes.length; i++) {
        const node = snap.rrtNodes[i];
        const par = snap.rrtNodes[node.parent];
        if (!par) continue;
        ctx.moveTo(gx + par.x * cell, gy + par.y * cell);
        ctx.lineTo(gx + node.x * cell, gy + node.y * cell);
      }
      ctx.stroke();

      // Tiny sample joints
      ctx.fillStyle = 'rgba(125, 211, 252, 0.65)';
      for (let i = 1; i < snap.rrtNodes.length; i += 2) {
        const node = snap.rrtNodes[i];
        ctx.beginPath();
        ctx.arc(gx + node.x * cell, gy + node.y * cell, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Glowing Optimal Route
    if (snap && snap.path.length >= 2) {
      ctx.save();
      ctx.strokeStyle = '#facc15';
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 9;
      ctx.lineWidth = Math.max(2.6, cell * 0.24);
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

    // Start Home Base Pad (Emerald) & Target Flag Beacon (Rose)
    this.drawBaseMarker(ctx, gx + (start[0] + 0.5) * cell, gy + (start[1] + 0.5) * cell, cell, '#10b981', 'S');
    this.drawFlagMarker(ctx, gx + (goal[0] + 0.5) * cell, gy + (goal[1] + 0.5) * cell, cell);

    // Living Autonomous Exploration Rover patrolling along the optimal route (or scanning at Start)
    if (snap && snap.found && snap.path.length >= 2) {
      const totalSegs = snap.path.length - 1;
      const tPos = ((nowMs * 0.0022) % totalSegs);
      const segIdx = Math.floor(tPos);
      const frac = tPos - segIdx;
      const p0 = snap.path[segIdx];
      const p1 = snap.path[Math.min(totalSegs, segIdx + 1)];
      const rx = gx + (p0[0] + (p1[0] - p0[0]) * frac) * cell;
      const ry = gy + (p0[1] + (p1[1] - p0[1]) * frac) * cell;
      const ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
      this.drawRover(ctx, rx, ry, ang, cell, accent);
    } else {
      // Radar scanner idling at Start ready to deploy
      const sx = gx + (start[0] + 0.5) * cell;
      const sy = gy + (start[1] + 0.5) * cell;
      this.drawRover(ctx, sx, sy, 0, cell, accent);
    }
  }

  private drawBaseMarker(
    ctx: CanvasRenderingContext2D,
    mx: number,
    my: number,
    cell: number,
    color: string,
    letter: string
  ): void {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(mx, my, cell * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#070b14';
    ctx.font = `700 ${Math.max(9, Math.round(cell * 0.48))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, mx, my + 0.5);
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
  }

  private drawFlagMarker(ctx: CanvasRenderingContext2D, mx: number, my: number, cell: number): void {
    const r = cell * 0.44;
    ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
    ctx.beginPath();
    ctx.arc(mx, my, r * 1.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.fill();

    // Crisp target flag icon
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(1.3, cell * 0.09);
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.28, my + r * 0.45);
    ctx.lineTo(mx - r * 0.28, my - r * 0.48);
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.24, my - r * 0.48);
    ctx.lineTo(mx + r * 0.5, my - r * 0.2);
    ctx.lineTo(mx - r * 0.24, my + r * 0.08);
    ctx.closePath();
    ctx.fill();
  }

  /** Draws an autonomous exploration rover with glowing LiDAR dome & forward headlight cone */
  private drawRover(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    cell: number,
    accent: string
  ): void {
    const s = Math.max(8, cell * 0.62);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Forward LiDAR / headlight beam cone
    const cone = ctx.createLinearGradient(0, 0, s * 2.2, 0);
    cone.addColorStop(0, 'rgba(250, 204, 21, 0.45)');
    cone.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(s * 0.4, 0);
    ctx.lineTo(s * 2.2, -s * 0.85);
    ctx.lineTo(s * 2.2, s * 0.85);
    ctx.closePath();
    ctx.fill();

    // Dual rover wheels / treads
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-s * 0.52, -s * 0.54, s * 1.04, s * 0.22);
    ctx.fillRect(-s * 0.52, s * 0.32, s * 1.04, s * 0.22);

    // Rover chassis
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-s * 0.46, -s * 0.36, s * 0.96, s * 0.72, 3);
    ctx.fill();
    ctx.stroke();

    // Glowing LiDAR sensor turret
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(s * 0.06, 0, s * 0.22, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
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
    this.editNotified = false;
    this.onWorldWillEdit?.();
    this.editNotified = true;
    this.applyDrag(c, r);
  };

  private handleMove = (e: PointerEvent): void => {
    if (this.dragMode === 'none') return;
    if (!this.editNotified) {
      this.onWorldWillEdit?.();
      this.editNotified = true;
    }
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
