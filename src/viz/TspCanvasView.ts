import type { CityNode, TspAlgoId, TspStepSnapshot } from '../types';
import type { DoubleBridgeSnapshot } from '../core/doubleBridge';

interface CrawlingAnt {
  tour: number[];
  segIndex: number;
  segT: number;
  speed: number;
  legPhase: number;
  pending?: number[];
}

interface ForgeSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

export class TspCanvasView {
  public readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private container: HTMLElement;

  private algoId: TspAlgoId = 'aco';
  private cities: CityNode[] = [];
  private lastSnapA: TspStepSnapshot | null = null;
  private lastSnapB: TspStepSnapshot | null = null;
  private bridgeSnap: DoubleBridgeSnapshot | null = null;

  // Living 60 FPS animated colony & forge sparks
  private ants: CrawlingAnt[] = [];
  private sparks: ForgeSpark[] = [];
  private lastAnimMs = performance.now();

  public onAddCity?: (x: number, y: number) => void;
  public onRemoveCity?: (index: number) => void;
  public onToggleBridgeStone?: () => void;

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
    if ((this.cities.length > 0 || this.bridgeSnap) && this.canvas.style.display !== 'none') {
      this.renderFrame(performance.now());
    }
  };

  /** Render live Deneubourg Double-Bridge Experiment snapshot */
  public updateBridgeData(snap: DoubleBridgeSnapshot | null): void {
    this.bridgeSnap = snap;
    if (snap) this.renderFrame(performance.now(), false);
  }

  /** Called whenever a discrete solver step occurs (updates real ant routes & forge sparks) */
  public updateData(
    algoId: TspAlgoId,
    cities: CityNode[],
    snapA: TspStepSnapshot | null,
    snapB?: TspStepSnapshot | null
  ): void {
    this.bridgeSnap = null;
    const resetColony = this.algoId !== algoId || this.cities.length !== cities.length || (snapA?.iteration ?? 0) === 0;
    this.algoId = algoId;
    this.cities = cities;
    this.lastSnapA = snapA;
    this.lastSnapB = snapB ?? null;

    if (algoId === 'aco' && snapA) {
      const tours = snapA.antTours ?? [];
      const count = Math.min(28, tours.length);
      if (resetColony || this.ants.length !== count) {
        this.ants = Array.from({ length: count }, (_, i) => {
          const tour = tours[i % tours.length] ?? snapA.bestTour;
          const n = Math.max(1, tour.length);
          // Evenly stagger initial positions across edges so colony looks immediately bustling
          const totalPos = (i / count) * n;
          return {
            tour: [...tour],
            segIndex: Math.floor(totalPos) % n,
            segT: totalPos - Math.floor(totalPos),
            speed: 1.55 + (i % 5) * 0.22,
            legPhase: i * 1.3,

          };
        });
      } else {
        // Seamlessly update each ant's route to follow latest ACO pheromone decisions
        for (let i = 0; i < this.ants.length; i++) {
          const nextTour = tours[i % tours.length];
          if (nextTour && nextTour.length === cities.length) {
            this.ants[i].pending = [...nextTour];
          }
        }
      }
    } else if (algoId !== 'aco') {
      this.ants = [];
    }

    // Spawn glowing molten sparks when SA-TSP accepts a 2-opt forge swap
    if (algoId === 'sa-tsp' && snapA?.highlightEdges && snapA.highlightEdges.length > 0) {
      const w = this.container.clientWidth || 760;
      const h = Math.max(1, this.container.clientHeight || 560);
      const toPx = this.makeMapper(w, h);
      for (const [u, v] of snapA.highlightEdges) {
        if (!cities[u] || !cities[v]) continue;
        const [x1, y1] = toPx(cities[u]);
        const [x2, y2] = toPx(cities[v]);
        const mx = (x1 + x2) * 0.5;
        const my = (y1 + y2) * 0.5;
        for (let s = 0; s < 6; s++) {
          const ang = (s / 6) * Math.PI * 2 + Math.random();
          const spd = 28 + Math.random() * 65;
          this.sparks.push({ x: mx, y: my, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 1.0 });
        }
      }
      if (this.sparks.length > 70) this.sparks.splice(0, this.sparks.length - 70);
    }

    this.renderFrame(performance.now());
  }

  private makeMapper(w: number, h: number): (c: CityNode) => [number, number] {
    const hasDnaBar = this.algoId === 'ga-tsp' && Boolean(this.lastSnapA?.gaTspEvent);
    const padX = 32;
    const padTop = 76;
    const padBot = hasDnaBar ? 156 : 72;
    return (c: CityNode) => [
      padX + c.x * Math.max(10, w - padX * 2),
      padTop + c.y * Math.max(10, h - padTop - padBot),
    ];
  }

  /** Continuous 60 FPS frame renderer so ants actually crawl, legs move, pheromones pulse */
  public renderFrame(nowMs: number, animateMotion = true): void {
    if (this.canvas.style.display === 'none') return;
    if (this.bridgeSnap) {
      this.renderDoubleBridge(nowMs, this.bridgeSnap);
      return;
    }
    if (this.cities.length === 0) return;

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastAnimMs) * 0.001));
    this.lastAnimMs = nowMs;

    const w = this.container.clientWidth || 760;
    const h = Math.max(1, this.container.clientHeight || 560);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const snapA = this.lastSnapA;
    const snapB = this.lastSnapB;
    const cities = this.cities;
    const toPx = this.makeMapper(w, h);

    // 1. Atmospheric background tailored to metaphor (warm earthy soil for ACO, forge tint for SA, lab dark otherwise)
    if (this.algoId === 'aco') {
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      bg.addColorStop(0, '#131722');
      bg.addColorStop(1, '#080c14');
      ctx.fillStyle = bg;
    } else if (this.algoId === 'sa-tsp' && snapA?.temperature !== undefined) {
      const heat = Math.min(1, snapA.temperature / 0.35);
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 30, w * 0.5, h * 0.5, Math.max(w, h) * 0.7);
      bg.addColorStop(0, `rgba(${Math.round(28 + heat * 45)}, ${Math.round(16 + heat * 12)}, 22, 1)`);
      bg.addColorStop(1, '#080d18');
      ctx.fillStyle = bg;
    } else {
      ctx.fillStyle = '#080d18';
    }
    ctx.fillRect(0, 0, w, h);

    // Subtle cartographic grid
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.22)';
    ctx.lineWidth = 1;
    const gridStep = 44;
    ctx.beginPath();
    for (let x = gridStep; x < w; x += gridStep) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = gridStep; y < h; y += gridStep) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    // 2. ACO Pheromone glowing scent highway (golden amber organic glow)
    if (snapA?.pheromone) {
      const tau = snapA.pheromone;
      const n = cities.length;
      const pulse = 0.92 + Math.sin(nowMs * 0.004) * 0.08;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const strength = tau[i]?.[j] ?? 0;
          if (strength < 0.06) continue;
          const [x1, y1] = toPx(cities[i]);
          const [x2, y2] = toPx(cities[j]);
          // Outer soft scent diffusion halo
          ctx.strokeStyle = `rgba(250, 204, 21, ${(strength * 0.28 * pulse).toFixed(3)})`;
          ctx.lineWidth = 4 + strength * 11;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          // Core bright pheromone trail
          ctx.strokeStyle = `rgba(253, 224, 71, ${(strength * 0.78).toFixed(3)})`;
          ctx.lineWidth = 1.0 + strength * 4.2;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }
    }

    // 3. Arena Opponent B best tour (dashed rose)
    if (snapB && snapB.bestTour.length > 1) {
      ctx.save();
      ctx.setLineDash([7, 6]);
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.88)';
      ctx.lineWidth = 2.6;
      this.strokeTour(ctx, cities, snapB.bestTour, toPx);
      ctx.restore();
    }

    // 4. Primary Algo A current tour & best tour
    if (snapA && snapA.currentTour.length > 1 && this.algoId !== 'aco') {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.26)';
      ctx.lineWidth = 1.4;
      this.strokeTour(ctx, cities, snapA.currentTour, toPx);
    }

    if (snapA && snapA.bestTour.length > 1) {
      ctx.save();
      let tourColor = '#38bdf8';
      if (this.algoId === 'sa-tsp' && snapA.temperature !== undefined) {
        const heat = Math.min(1, snapA.temperature / 0.35);
        tourColor = heat > 0.45 ? '#fb923c' : '#38bdf8';
      }
      ctx.shadowColor = tourColor;
      ctx.shadowBlur = this.algoId === 'aco' ? 6 : 10;
      ctx.strokeStyle = this.algoId === 'aco' ? 'rgba(56, 189, 248, 0.65)' : tourColor;
      ctx.lineWidth = this.algoId === 'aco' ? 2.2 : 3.0;
      this.strokeTour(ctx, cities, snapA.bestTour, toPx);
      ctx.restore();
    }

    // 5. Tabu Search locked edges with real crimson prohibition badges
    if (this.algoId === 'ts-tsp' && snapA?.tabuEdges) {
      for (const [a, b] of snapA.tabuEdges.slice(0, 10)) {
        if (!cities[a] || !cities[b]) continue;
        const [x1, y1] = toPx(cities[a]);
        const [x2, y2] = toPx(cities[b]);
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();

        const mx = (x1 + x2) * 0.5;
        const my = (y1 + y2) * 0.5;
        ctx.fillStyle = '#991b1b';
        ctx.beginPath();
        ctx.arc(mx, my, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(mx - 4, my - 4);
        ctx.lineTo(mx + 4, my + 4);
        ctx.stroke();
      }
    }

    // 6. Highlight freshly swapped 2-opt edges + molten sparks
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

    if (this.sparks.length > 0) {
      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const sp = this.sparks[i];
        if (animateMotion) {
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.life -= dt * 1.9;
        }
        if (sp.life <= 0) {
          this.sparks.splice(i, 1);
          continue;
        }
        ctx.fillStyle = `rgba(253, 224, 71, ${sp.life.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 2.5 * sp.life, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 7. Render Cities (Ant Nest mound + Sugar/Food Stations in ACO mode!)
    ctx.font = '600 11px "Inter", "PingFang SC", sans-serif';
    cities.forEach((city, idx) => {
      const [cx, cy] = toPx(city);
      if (this.algoId === 'aco' && idx === 0) {
        // Organic Ant Nest Mound (蚁巢)
        const nestGlow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 22);
        nestGlow.addColorStop(0, 'rgba(217, 119, 6, 0.72)');
        nestGlow.addColorStop(0.55, 'rgba(146, 64, 14, 0.35)');
        nestGlow.addColorStop(1, 'rgba(146, 64, 14, 0)');
        ctx.fillStyle = nestGlow;
        ctx.beginPath();
        ctx.arc(cx, cy, 22, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#92400e';
        ctx.beginPath();
        ctx.arc(cx, cy, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Burrow entrance hole
        ctx.fillStyle = '#1c1008';
        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (this.algoId === 'aco') {
        // Golden Food / Sugar Station
        ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
        ctx.beginPath();
        ctx.arc(cx, cy, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(cx, cy, 4.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        ctx.fillStyle = idx === 0 ? '#10b981' : '#f8fafc';
        ctx.beginPath();
        ctx.arc(cx, cy, idx === 0 ? 6.5 : 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      const label =
        this.algoId === 'aco' && idx === 0
          ? `${city.name ?? '1'} (蚁巢)`
          : (city.name ?? String(idx + 1));
      ctx.fillStyle = idx === 0 && this.algoId === 'aco' ? '#fde68a' : 'rgba(226, 232, 240, 0.92)';
      ctx.fillText(label, cx + 10, cy + 4);
    });

    // 8. REAL 6-LEGGED CRAWLING ANTS WITH ANTENNAE & PHEROMONE DROPLETS!
    if (this.algoId === 'aco' && this.ants.length > 0) {
      for (const ant of this.ants) {
        const n = ant.tour.length;
        if (n < 2) continue;

        if (animateMotion) {
          const u = ant.tour[ant.segIndex % n];
          const v = ant.tour[(ant.segIndex + 1) % n];
          if (cities[u] && cities[v]) {
            const [x1, y1] = toPx(cities[u]);
            const [x2, y2] = toPx(cities[v]);
            const edgePx = Math.max(20, Math.hypot(x2 - x1, y2 - y1));
            // Real physical crawling speed (~115 px/sec along actual roads)
            ant.segT += ((ant.speed * 68) / edgePx) * dt;
            ant.legPhase += dt * 26;
            if (ant.segT >= 1) {
              ant.segT -= 1;
              ant.segIndex = (ant.segIndex + 1) % n;
              // Change tours only at the shared city. Never teleport between edges.
              if (ant.pending) {
                const index = ant.pending.indexOf(v);
                if (index >= 0) { ant.tour = ant.pending; ant.segIndex = index; }
                ant.pending = undefined;
              }
            }
          }
        }

        const u = ant.tour[ant.segIndex % n];
        const v = ant.tour[(ant.segIndex + 1) % n];
        if (!cities[u] || !cities[v]) continue;
        const [x1, y1] = toPx(cities[u]);
        const [x2, y2] = toPx(cities[v]);
        const ax = x1 + (x2 - x1) * ant.segT;
        const ay = y1 + (y2 - y1) * ant.segT;
        const ang = Math.atan2(y2 - y1, x2 - x1);

        // Fresh pheromone droplets secreted directly behind the crawling ant
        for (let d = 1; d <= 3; d++) {
          const dx = ax - Math.cos(ang) * (d * 5.5);
          const dy = ay - Math.sin(ang) * (d * 5.5);
          ctx.fillStyle = `rgba(250, 204, 21, ${(0.55 - d * 0.14).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(dx, dy, 2.2 - d * 0.4, 0, Math.PI * 2);
          ctx.fill();
        }

        this.drawArticulatedAnt(ctx, ax, ay, ang, ant.legPhase, false);
      }
    }

    // 9. GA-TSP Biological DNA Chromosome Order-Crossover Ribbon!
    if (this.algoId === 'ga-tsp' && snapA?.gaTspEvent) {
      this.drawGaChromosomeStrip(ctx, w, h, snapA.gaTspEvent);
    }
  }

  /** Draws an unmistakable, top-down articulated 6-legged ant with wiggling antennae & food crumb */
  private drawArticulatedAnt(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    phase: number,
    carryingFood: boolean
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // 6 alternating articulated walking legs
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 1.25;
    const legOffsets = [-2.5, 0.2, 2.8];
    for (let i = 0; i < 3; i++) {
      const lx = legOffsets[i];
      const swing = Math.sin(phase + i * 2.1) * 2.2;
      // Left leg
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx - 1 + swing, -6.5);
      ctx.stroke();
      // Right leg
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx - 1 - swing, 6.5);
      ctx.stroke();
    }

    // 2 curved sniffing antennae in front of head
    const antWig = Math.sin(phase * 0.8) * 1.4;
    ctx.strokeStyle = '#fdba74';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(5.8, -1.0);
    ctx.quadraticCurveTo(9.5, -4.5 + antWig, 11.8, -3.5 + antWig);
    ctx.moveTo(5.8, 1.0);
    ctx.quadraticCurveTo(9.5, 4.5 - antWig, 11.8, 3.5 - antWig);
    ctx.stroke();

    // 3 biological segments: Gaster (abdomen) + Thorax + Head
    ctx.fillStyle = '#ea580c';
    ctx.strokeStyle = '#1c0a00';
    ctx.lineWidth = 0.9;

    // Abdomen (back)
    ctx.beginPath();
    ctx.ellipse(-5.2, 0, 3.8, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Thorax (middle)
    ctx.fillStyle = '#c2410c';
    ctx.beginPath();
    ctx.ellipse(0.4, 0, 2.6, 1.9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Head (front)
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.ellipse(5.0, 0, 2.3, 2.0, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tiny golden food/sugar crumb carried in mandibles
    if (carryingFood) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(8.2, 0, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /** Renders a crisp Biological DNA Order-Crossover Chromosome Panel right on the GA-TSP stage */
  private drawGaChromosomeStrip(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    ev: NonNullable<TspStepSnapshot['gaTspEvent']>
  ): void {
    const boxW = Math.min(w - 28, 690);
    const boxH = 82;
    const bx = (w - boxW) * 0.5;
    const by = h - 148;

    ctx.save();
    ctx.fillStyle = 'rgba(7, 11, 20, 0.9)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 9);
    ctx.fill();
    ctx.stroke();

    const maxGenes = Math.min(ev.child.length, 16);
    const leftPad = bx + 68;
    const availW = boxW - 84;
    const cellW = Math.min(34, availW / Math.max(1, maxGenes));

    const drawRow = (label: string, genes: number[], y: number, highlightWindow: boolean, isChild: boolean) => {
      ctx.font = '600 10px "JetBrains Mono", "PingFang SC", sans-serif';
      ctx.fillStyle = isChild ? '#38bdf8' : '#94a3b8';
      ctx.fillText(label, bx + 10, y + 11);

      for (let i = 0; i < maxGenes; i++) {
        const g = genes[i];
        const gx = leftPad + i * cellW;
        const inCut = i >= ev.cutStart && i <= ev.cutEnd;
        const hue = (g * 47) % 360;

        ctx.fillStyle = `hsla(${hue}, 78%, 48%, ${inCut ? 0.95 : 0.45})`;
        ctx.beginPath();
        ctx.roundRect(gx + 1, y, cellW - 3, 15, 3);
        ctx.fill();

        if (highlightWindow && inCut) {
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        } else if (isChild && ev.mutated && ev.mutA !== undefined && ev.mutB !== undefined && i >= ev.mutA && i <= ev.mutB) {
          ctx.strokeStyle = '#f472b6';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }

        ctx.fillStyle = '#fff';
        ctx.font = '700 9.5px "JetBrains Mono", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(g + 1), gx + cellW * 0.5, y + 11);
        ctx.textAlign = 'start';
      }
    };

    drawRow('父代 P1', ev.parentA, by + 9, true, false);
    drawRow('母代 P2', ev.parentB, by + 33, false, false);
    drawRow(ev.mutated ? '子代 ⚡变异' : '子代 交叉', ev.child, by + 57, true, true);
    ctx.restore();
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
    if (this.bridgeSnap) {
      const t = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.16) / 0.68;
      const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
      if (t > 0 && t < 1 && Math.abs(relY - (0.48 - 0.34 * t * (1 - t))) * rect.height < 32) {
        this.onToggleBridgeStone?.();
      }
      return;
    }
    const hasDnaBar = this.algoId === 'ga-tsp' && Boolean(this.lastSnapA?.gaTspEvent);
    const padX = 32;
    const padTop = 76;
    const padBot = hasDnaBar ? 156 : 72;
    const nx = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left - padX) / Math.max(1, rect.width - padX * 2)));
    const ny = Math.max(0.06, Math.min(0.94, (e.clientY - rect.top - padTop) / Math.max(1, rect.height - padTop - padBot)));
    this.onAddCity?.(nx, ny);
  };

  private handleRightClick = (e: MouseEvent): void => {
    e.preventDefault();
    if (this.bridgeSnap) return;
    const rect = this.canvas.getBoundingClientRect();
    const hasDnaBar = this.algoId === 'ga-tsp' && Boolean(this.lastSnapA?.gaTspEvent);
    const padX = 32;
    const padTop = 76;
    const padBot = hasDnaBar ? 156 : 72;
    const nx = (e.clientX - rect.left - padX) / Math.max(1, rect.width - padX * 2);
    const ny = (e.clientY - rect.top - padTop) / Math.max(1, rect.height - padTop - padBot);
    let bestIdx = -1;
    let bestD = 0.045;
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

  /** Renders the iconic Deneubourg Ant Colony Double-Bridge Experiment (Nest <-> Short/Long Bridges <-> Sugar Cube) */
  private renderDoubleBridge(nowMs: number, snap: DoubleBridgeSnapshot): void {
    const w = this.container.clientWidth || 760;
    const h = Math.max(1, this.container.clientHeight || 560);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Rich dark soil + shimmering river stream down the center chasm
    ctx.fillStyle = '#0a101d';
    ctx.fillRect(0, 0, w, h);

    const riverGrad = ctx.createLinearGradient(w * 0.25, 0, w * 0.75, 0);
    riverGrad.addColorStop(0, 'rgba(14, 116, 144, 0)');
    riverGrad.addColorStop(0.5, 'rgba(14, 116, 144, 0.22)');
    riverGrad.addColorStop(1, 'rgba(14, 116, 144, 0)');
    ctx.fillStyle = riverGrad;
    ctx.fillRect(w * 0.24, 60, w * 0.52, h - 120);

    // Animated subtle water ripples in the chasm
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 1.2;
    for (let r = 0; r < 8; r++) {
      const rx = w * 0.36 + r * (w * 0.04);
      const ry = ((nowMs * 0.03 + r * 70) % (h - 140)) + 70;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.quadraticCurveTo(rx + 6, ry + 14, rx, ry + 28);
      ctx.stroke();
    }

    const nestX = w * 0.16;
    const foodX = w * 0.84;
    const midY = h * 0.48;

    // Quadratic bezier bridge geometry: Short Upper Bridge vs Long Lower Bridge
    const shortCtrlX = w * 0.5;
    const shortCtrlY = midY - h * 0.17;
    const longCtrlX = w * 0.5;
    const longCtrlY = midY + h * 0.42;

    const evalQuad = (t: number, cx: number, cy: number): [number, number, number] => {
      const mt = 1 - t;
      const x = mt * mt * nestX + 2 * mt * t * cx + t * t * foodX;
      const y = mt * mt * midY + 2 * mt * t * cy + t * t * midY;
      const dx = 2 * mt * (cx - nestX) + 2 * t * (foodX - cx);
      const dy = 2 * mt * (cy - midY) + 2 * t * (midY - cy);
      return [x, y, Math.atan2(dy, dx)];
    };

    const drawBridge = (cx: number, cy: number, tau: number, label: string, ratio: number, blocked: boolean) => {
      // Base bridge deck
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 28;
      ctx.beginPath();
      ctx.moveTo(nestX, midY);
      ctx.quadraticCurveTo(cx, cy, foodX, midY);
      ctx.stroke();

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 22;
      ctx.stroke();

      // Golden pheromone scent ribbon proportional to tau
      const normTau = Math.min(1, tau / 8.5);
      if (normTau > 0.04) {
        ctx.strokeStyle = `rgba(250, 204, 21, ${(0.18 + normTau * 0.72).toFixed(3)})`;
        ctx.shadowColor = '#facc15';
        ctx.shadowBlur = 10 * normTau;
        ctx.lineWidth = 3 + normTau * 14;
        ctx.stroke();
      }
      ctx.restore();

      // Label pill at bridge apex
      const [ax, ay] = evalQuad(0.5, cx, cy);
      const labelY = cy < midY ? ay - 26 : ay + 28;
      ctx.font = '700 12px "JetBrains Mono", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = blocked ? '#fca5a5' : '#fde68a';
      ctx.fillText(`${label}  ·  ${ratio.toFixed(0)}%  (τ=${tau.toFixed(2)})`, ax, labelY);
      ctx.textAlign = 'start';

      // Draw physical boulder stone if Short Bridge is blocked!
      if (blocked) {
        ctx.save();
        ctx.translate(ax, ay);
        ctx.fillStyle = '#475569';
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-18, 6);
        ctx.lineTo(-14, -14);
        ctx.lineTo(4, -18);
        ctx.lineTo(18, -6);
        ctx.lineTo(15, 13);
        ctx.lineTo(-8, 15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fecaca';
        ctx.font = '700 11px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🪨 巨石封路', 0, 4);
        ctx.textAlign = 'start';
        ctx.restore();
      }
    };

    drawBridge(shortCtrlX, shortCtrlY, snap.tauShort, '短桥 Short (1.0x)', snap.shortRatio, snap.shortBlocked);
    drawBridge(longCtrlX, longCtrlY, snap.tauLong, '长桥 Long (2.1x)', snap.longRatio, false);

    // Draw Left Ant Nest Mound (蚁巢)
    const nestGlow = ctx.createRadialGradient(nestX, midY, 8, nestX, midY, 44);
    nestGlow.addColorStop(0, 'rgba(217, 119, 6, 0.72)');
    nestGlow.addColorStop(1, 'rgba(146, 64, 14, 0)');
    ctx.fillStyle = nestGlow;
    ctx.beginPath();
    ctx.arc(nestX, midY, 44, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.arc(nestX, midY, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#1c1008';
    ctx.beginPath();
    ctx.arc(nestX, midY, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.font = '700 13px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('蚁巢 Nest', nestX, midY + 42);

    // Draw Right Sugar Cube Pile (方糖堆)
    const sugarGlow = ctx.createRadialGradient(foodX, midY, 6, foodX, midY, 42);
    sugarGlow.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
    sugarGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = sugarGlow;
    ctx.beginPath();
    ctx.arc(foodX, midY, 42, 0, Math.PI * 2);
    ctx.fill();

    // Cute stacked white/cream sugar cubes
    const cubes: Array<[number, number]> = [[-13, -4], [2, -4], [-6, -17]];
    for (const [ox, oy] of cubes) {
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(foodX + ox, midY + oy, 15, 14, 3);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#bae6fd';
    ctx.fillText(`方糖食物 (已搬 ${snap.sugarCollected})`, foodX, midY + 38);
    ctx.textAlign = 'start';

    // Draw all 36+ real crawling 6-legged ants along both bridges!
    for (const ant of snap.ants) {
      const cx = ant.branch === 'short' ? shortCtrlX : longCtrlX;
      const cy = ant.branch === 'short' ? shortCtrlY : longCtrlY;
      const [ax, ay, baseAng] = evalQuad(ant.progress, cx, cy);
      const ang = ant.returning ? baseAng + Math.PI : baseAng;
      // Subtle lane offset so outgoing & returning ants don't overlap
      const laneOff = 6;
      const lx = ax + Math.cos(ang + Math.PI / 2) * laneOff;
      const ly = ay + Math.sin(ang + Math.PI / 2) * laneOff;
      this.drawArticulatedAnt(ctx, lx, ly, ang, ant.legPhase, ant.carrying);
    }
  }
}
