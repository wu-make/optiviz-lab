import 'katex/dist/katex.min.css';
import katex from 'katex';
import './style.css';

import type {
  AnyAlgoId,
  CityNode,
  ContinuousAlgoId,
  ContinuousStepSnapshot,
  FailurePreset,
  GridAlgoId,
  GridStepSnapshot,
  LandscapeId,
  Language,
  StageId,
  TspAlgoId,
  TspMapId,
  TspStepSnapshot,
} from './types';
import { LANDSCAPES, type CustomBump } from './core/landscapes';
import { ContinuousOptimizer } from './core/continuousAlgos';
import { TspOptimizer, generateTspMap } from './core/tspAlgos';
import { GridPathfinder, createGridPreset, type GridPresetId, type GridWorld } from './core/gridAlgos';
import { generateRunnableCode, type CodeTargetLang } from './core/codeExporter';
import { Landscape3DView } from './viz/Landscape3DView';
import { TspCanvasView } from './viz/TspCanvasView';
import { GridCanvasView } from './viz/GridCanvasView';
import { MetricsChart } from './viz/MetricsChart';
import { ALGO_SPECS, FAILURE_PRESETS, STAGE_ALGOS, TEXT } from './i18n';

function defaultParamsFor(algoId: AnyAlgoId): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of ALGO_SPECS[algoId].params) {
    out[p.key] = p.defaultValue;
  }
  return out;
}

function renderLatex(el: HTMLElement, latex: string): void {
  try {
    katex.render(latex, el, { throwOnError: false, displayMode: false });
  } catch {
    el.textContent = latex;
  }
}

class OptiVizApp {
  private lang: Language = 'zh';
  private stage: StageId = 'landscape-3d';
  private arenaMode = false;
  private algoA: AnyAlgoId = 'pso';
  private algoB: AnyAlgoId = 'gwo';
  private paramsA: Record<string, number> = defaultParamsFor('pso');
  private seed = 42;

  // Stage-specific problem states
  private landscapeId: LandscapeId = 'rastrigin';
  private customBumps: CustomBump[] = [];
  private tspMapId: TspMapId = 'china22';
  private cities: CityNode[] = generateTspMap('china22', 42);
  private gridPresetId: GridPresetId = 'u-trap';
  private gridWorld: GridWorld = createGridPreset('u-trap', 38, 24, 42);

  // Active solver instances & latest snapshots
  private contA: ContinuousOptimizer | null = null;
  private contB: ContinuousOptimizer | null = null;
  private snapContA: ContinuousStepSnapshot | null = null;
  private snapContB: ContinuousStepSnapshot | null = null;

  private tspA: TspOptimizer | null = null;
  private tspB: TspOptimizer | null = null;
  private snapTspA: TspStepSnapshot | null = null;
  private snapTspB: TspStepSnapshot | null = null;

  private gridA: GridPathfinder | null = null;
  private gridB: GridPathfinder | null = null;
  private snapGridA: GridStepSnapshot | null = null;
  private snapGridB: GridStepSnapshot | null = null;

  // Playback state
  private playing = true;
  private speed = 1;
  private lastStepTime = 0;
  private codeLang: CodeTargetLang = 'python';

  // Views
  private view3d: Landscape3DView;
  private viewTsp: TspCanvasView;
  private viewGrid: GridCanvasView;
  private chart: MetricsChart;

  constructor() {
    const stageContainer = document.getElementById('stage-container')!;
    this.view3d = new Landscape3DView(stageContainer);
    this.viewTsp = new TspCanvasView(stageContainer);
    this.viewGrid = new GridCanvasView(stageContainer);
    this.chart = new MetricsChart(document.getElementById('metrics-canvas') as HTMLCanvasElement);

    // Interactive stage hooks
    this.view3d.onTerrainBumpAdded = (bump) => {
      this.customBumps.push(bump);
      this.view3d.rebuildTerrain(this.landscapeId, this.customBumps);
      this.resetSolvers();
    };
    this.viewTsp.onAddCity = (x, y) => {
      this.cities.push({ x, y, name: `C${this.cities.length + 1}` });
      this.resetSolvers();
    };
    this.viewTsp.onRemoveCity = (idx) => {
      this.cities.splice(idx, 1);
      this.resetSolvers();
    };
    this.viewGrid.onWorldEdited = () => {
      this.resetSolvers();
    };

    const urlSteps = this.parseUrlQuery();
    this.bindUI();
    this.applyLanguage();
    this.syncStageUI();
    this.resetSolvers();

    if (urlSteps > 0) {
      this.playing = false;
      for (let i = 0; i < urlSteps; i++) {
        this.stepOnce(false);
      }
      this.renderCurrentStage();
      this.updateHUD();
      this.updatePlayButton();
    } else {
      // Seed 1 initial step so overlays & chart are alive immediately
      this.stepOnce(true);
    }

    requestAnimationFrame(this.loop);
  }

  private parseUrlQuery(): number {
    const q = new URLSearchParams(window.location.search);
    const langParam = q.get('lang');
    if (langParam === 'en' || langParam === 'zh') this.lang = langParam;

    const stageParam = q.get('stage') as StageId | null;
    if (stageParam && STAGE_ALGOS[stageParam]) {
      this.stage = stageParam;
      this.algoA = STAGE_ALGOS[stageParam][0];
      this.algoB = STAGE_ALGOS[stageParam][1] ?? STAGE_ALGOS[stageParam][0];
    }

    const algoParam = q.get('algo') as AnyAlgoId | null;
    if (algoParam && ALGO_SPECS[algoParam] && ALGO_SPECS[algoParam].stage === this.stage) {
      this.algoA = algoParam;
    }

    const algoBParam = q.get('algoB') as AnyAlgoId | null;
    if (algoBParam && ALGO_SPECS[algoBParam] && ALGO_SPECS[algoBParam].stage === this.stage) {
      this.algoB = algoBParam;
    }

    if (q.get('arena') === '1') this.arenaMode = true;
    if (q.get('paused') === '1') this.playing = false;

    const seedParam = Number(q.get('seed'));
    if (Number.isFinite(seedParam) && seedParam >= 1) this.seed = Math.round(seedParam);

    const lsParam = q.get('landscape') as LandscapeId | null;
    if (lsParam && LANDSCAPES[lsParam]) this.landscapeId = lsParam;

    const tspParam = q.get('tspMap') as TspMapId | null;
    if (tspParam && ['china22', 'ring-trap', 'clusters', 'random30'].includes(tspParam)) {
      this.tspMapId = tspParam;
      this.cities = generateTspMap(tspParam, this.seed);
    }

    const gridParam = q.get('grid') as GridPresetId | null;
    if (gridParam && ['u-trap', 'maze', 'slalom', 'random'].includes(gridParam)) {
      this.gridPresetId = gridParam;
      this.gridWorld = createGridPreset(gridParam, 38, 24, this.seed);
    }

    this.paramsA = defaultParamsFor(this.algoA);
    const stepsParam = Number(q.get('steps'));
    return Number.isFinite(stepsParam) && stepsParam > 0 ? Math.min(400, Math.round(stepsParam)) : 0;
  }

  private bindUI(): void {
    // Stage tabs
    document.querySelectorAll<HTMLButtonElement>('.stage-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextStage = btn.dataset.stage as StageId;
        if (nextStage === this.stage) return;
        this.switchStage(nextStage);
      });
    });

    // Single vs Arena mode
    document.getElementById('btn-mode-single')!.addEventListener('click', () => {
      if (!this.arenaMode) return;
      this.arenaMode = false;
      this.syncModeUI();
      this.resetSolvers();
    });
    document.getElementById('btn-mode-arena')!.addEventListener('click', () => {
      if (this.arenaMode) return;
      this.arenaMode = true;
      if (this.algoB === this.algoA) {
        const pool = STAGE_ALGOS[this.stage];
        this.algoB = pool.find((a) => a !== this.algoA) ?? pool[0];
      }
      this.syncModeUI();
      this.resetSolvers();
    });

    // Language toggle
    document.getElementById('btn-lang')!.addEventListener('click', () => {
      this.lang = this.lang === 'zh' ? 'en' : 'zh';
      this.applyLanguage();
      this.renderAlgoSelectors();
      this.renderProblemOptions();
      this.renderParamsUI();
      this.renderFailurePresets();
      this.renderPrincipleCard();
      this.updateHUD();
      this.updatePlayButton();
    });

    // Problem selector
    document.getElementById('problem-select')!.addEventListener('change', (e) => {
      const val = (e.target as HTMLSelectElement).value;
      if (this.stage === 'landscape-3d') {
        this.landscapeId = val as LandscapeId;
        this.customBumps = [];
        this.view3d.rebuildTerrain(this.landscapeId, this.customBumps);
        this.updateProblemFormula();
      } else if (this.stage === 'tsp-2d') {
        this.tspMapId = val as TspMapId;
        this.cities = generateTspMap(this.tspMapId, this.seed);
      } else {
        this.gridPresetId = val as GridPresetId;
        this.gridWorld = createGridPreset(this.gridPresetId, 38, 24, this.seed);
      }
      this.hideFailureBanner();
      this.resetSolvers();
    });

    // 3D Terrain Tools
    document.querySelectorAll<HTMLButtonElement>('#tools-3d .tool-btn[data-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#tools-3d .tool-btn[data-tool]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.view3d.terrainTool = btn.dataset.tool as 'orbit' | 'pit' | 'peak';
      });
    });

    document.getElementById('btn-clear-bumps')!.addEventListener('click', () => {
      this.customBumps = [];
      this.view3d.rebuildTerrain(this.landscapeId, []);
      this.resetSolvers();
    });

    document.getElementById('btn-clear-walls')!.addEventListener('click', () => {
      this.gridWorld.walls.fill(0);
      this.resetSolvers();
    });

    // Seed input
    const seedInput = document.getElementById('seed-input') as HTMLInputElement;
    seedInput.value = String(this.seed);
    seedInput.addEventListener('change', () => {
      const parsed = Math.max(1, Math.round(Number(seedInput.value) || 42));
      this.seed = parsed;
      seedInput.value = String(parsed);
      if (this.stage === 'tsp-2d' && (this.tspMapId === 'clusters' || this.tspMapId === 'random30')) {
        this.cities = generateTspMap(this.tspMapId, this.seed);
      }
      if (this.stage === 'grid-2d' && (this.gridPresetId === 'maze' || this.gridPresetId === 'random')) {
        this.gridWorld = createGridPreset(this.gridPresetId, 38, 24, this.seed);
      }
      this.resetSolvers();
    });

    // Playback dock
    document.getElementById('btn-play')!.addEventListener('click', () => {
      this.playing = !this.playing;
      this.updatePlayButton();
    });

    document.getElementById('btn-step')!.addEventListener('click', () => {
      this.playing = false;
      this.updatePlayButton();
      this.stepOnce(true);
    });

    document.getElementById('btn-reset')!.addEventListener('click', () => {
      this.resetSolvers();
    });

    document.querySelectorAll<HTMLButtonElement>('.speed-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.speed-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.speed = Number(btn.dataset.speed) || 1;
      });
    });

    document.getElementById('failure-banner-close')!.addEventListener('click', () => this.hideFailureBanner());

    // Code Export Modal
    const openModal = () => {
      document.getElementById('code-modal')!.classList.remove('hidden');
      this.refreshExportCode();
    };
    document.getElementById('btn-open-export')!.addEventListener('click', openModal);
    document.getElementById('btn-open-export-2')!.addEventListener('click', openModal);
    document.getElementById('btn-close-modal')!.addEventListener('click', () => {
      document.getElementById('code-modal')!.classList.add('hidden');
    });
    document.getElementById('code-modal')!.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) {
        document.getElementById('code-modal')!.classList.add('hidden');
      }
    });

    document.querySelectorAll<HTMLButtonElement>('.code-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.code-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        this.codeLang = tab.dataset.codelang as CodeTargetLang;
        this.refreshExportCode();
      });
    });

    document.getElementById('btn-copy-code')!.addEventListener('click', async () => {
      const code = document.getElementById('code-output')!.textContent ?? '';
      try {
        await navigator.clipboard.writeText(code);
        const btn = document.getElementById('btn-copy-code')!;
        const prev = btn.textContent;
        btn.textContent = TEXT[this.lang].copied;
        setTimeout(() => {
          btn.textContent = prev;
        }, 1400);
      } catch {
        // Clipboard fallback ignored silently
      }
    });

    document.getElementById('btn-download-code')!.addEventListener('click', () => {
      const code = document.getElementById('code-output')!.textContent ?? '';
      const ext = this.codeLang === 'python' ? 'py' : 'm';
      const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `optiviz_${this.algoA}_seed${this.seed}.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  private switchStage(nextStage: StageId): void {
    this.stage = nextStage;
    const algos = STAGE_ALGOS[nextStage];
    this.algoA = algos[0];
    this.algoB = algos[1] ?? algos[0];
    this.paramsA = defaultParamsFor(this.algoA);
    this.hideFailureBanner();
    this.syncStageUI();
    this.resetSolvers();
  }

  private syncStageUI(): void {
    document.querySelectorAll<HTMLButtonElement>('.stage-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.stage === this.stage);
    });

    this.view3d.setVisible(this.stage === 'landscape-3d');
    this.viewTsp.setVisible(this.stage === 'tsp-2d');
    this.viewGrid.setVisible(this.stage === 'grid-2d');

    document.getElementById('tools-3d')!.classList.toggle('hidden', this.stage !== 'landscape-3d');
    document.getElementById('hint-tsp')!.classList.toggle('hidden', this.stage !== 'tsp-2d');
    document.getElementById('tools-grid')!.classList.toggle('hidden', this.stage !== 'grid-2d');
    document.getElementById('problem-formula')!.classList.toggle('hidden', this.stage !== 'landscape-3d');

    this.syncModeUI();
    this.renderAlgoSelectors();
    this.renderProblemOptions();
    this.renderParamsUI();
    this.renderFailurePresets();
    this.renderPrincipleCard();
    if (this.stage === 'landscape-3d') {
      this.view3d.rebuildTerrain(this.landscapeId, this.customBumps);
    }
  }

  private syncModeUI(): void {
    const btnSingle = document.getElementById('btn-mode-single')!;
    const btnArena = document.getElementById('btn-mode-arena')!;
    btnSingle.classList.toggle('active', !this.arenaMode);
    btnArena.classList.toggle('arena-active', this.arenaMode);
    btnArena.classList.toggle('active', false);
    document.getElementById('section-algo-b')!.classList.toggle('hidden', !this.arenaMode);
    this.renderChartLegend();
  }

  private applyLanguage(): void {
    const dict = TEXT[this.lang];
    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n!;
      if (dict[key]) el.textContent = dict[key];
    });
    document.getElementById('btn-lang')!.textContent = this.lang === 'zh' ? 'EN' : '中文';
    this.renderChartLegend();
  }

  private renderAlgoSelectors(): void {
    const algos = STAGE_ALGOS[this.stage];
    const gridA = document.getElementById('algo-a-grid')!;
    const gridB = document.getElementById('algo-b-grid')!;
    gridA.innerHTML = '';
    gridB.innerHTML = '';

    for (const id of algos) {
      const spec = ALGO_SPECS[id];
      const mkBtn = (activeClass: string, isSelected: boolean, onClick: () => void) => {
        const b = document.createElement('button');
        b.className = `algo-chip ${isSelected ? activeClass : ''}`;
        const cleanName = spec.name[this.lang].replace(/\s*\([^)]*\)/g, '');
        b.innerHTML = `<span class="chip-code">${spec.shortName}</span><span class="chip-sub">${cleanName}</span>`;
        b.addEventListener('click', onClick);
        return b;
      };

      gridA.appendChild(
        mkBtn('active-a', id === this.algoA, () => {
          this.algoA = id;
          this.paramsA = defaultParamsFor(id);
          this.hideFailureBanner();
          this.renderAlgoSelectors();
          this.renderParamsUI();
          this.renderPrincipleCard();
          this.renderChartLegend();
          this.resetSolvers();
        })
      );

      gridB.appendChild(
        mkBtn('active-b', id === this.algoB, () => {
          this.algoB = id;
          this.renderAlgoSelectors();
          this.renderChartLegend();
          this.resetSolvers();
        })
      );
    }
  }

  private renderProblemOptions(): void {
    const sel = document.getElementById('problem-select') as HTMLSelectElement;
    sel.innerHTML = '';

    if (this.stage === 'landscape-3d') {
      (Object.keys(LANDSCAPES) as LandscapeId[]).forEach((id) => {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = LANDSCAPES[id].name[this.lang];
        opt.selected = id === this.landscapeId;
        sel.appendChild(opt);
      });
      this.updateProblemFormula();
    } else if (this.stage === 'tsp-2d') {
      TEXT[this.lang].tspMaps.split(',').forEach((pair) => {
        const [id, label] = pair.split(':');
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = label;
        opt.selected = id === this.tspMapId;
        sel.appendChild(opt);
      });
    } else {
      TEXT[this.lang].gridPresets.split(',').forEach((pair) => {
        const [id, label] = pair.split(':');
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = label;
        opt.selected = id === this.gridPresetId;
        sel.appendChild(opt);
      });
    }
  }

  private updateProblemFormula(): void {
    const el = document.getElementById('problem-formula')!;
    renderLatex(el, LANDSCAPES[this.landscapeId].formulaLatex);
  }

  private renderParamsUI(): void {
    const container = document.getElementById('params-container')!;
    container.innerHTML = '';
    const specs = ALGO_SPECS[this.algoA].params;

    if (specs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'canvas-hint';
      empty.textContent = TEXT[this.lang].noParams;
      container.appendChild(empty);
      return;
    }

    for (const p of specs) {
      const curVal = this.paramsA[p.key] ?? p.defaultValue;
      const item = document.createElement('div');
      item.className = 'param-item';

      const head = document.createElement('div');
      head.className = 'param-head';
      const label = document.createElement('span');
      label.textContent = p.label[this.lang];
      const valSpan = document.createElement('span');
      valSpan.className = 'param-val';
      valSpan.textContent = Number.isInteger(p.step) ? String(Math.round(curVal)) : curVal.toFixed(p.step < 0.01 ? 3 : 2);
      head.append(label, valSpan);

      const input = document.createElement('input');
      input.type = 'range';
      input.className = 'param-slider';
      input.min = String(p.min);
      input.max = String(p.max);
      input.step = String(p.step);
      input.value = String(curVal);
      input.addEventListener('input', () => {
        const v = Number(input.value);
        this.paramsA[p.key] = v;
        valSpan.textContent = Number.isInteger(p.step) ? String(Math.round(v)) : v.toFixed(p.step < 0.01 ? 3 : 2);
        this.resetSolvers();
      });

      const hint = document.createElement('div');
      hint.className = 'param-hint';
      hint.textContent = p.hint[this.lang];

      item.append(head, input, hint);
      container.appendChild(item);
    }
  }

  private renderFailurePresets(): void {
    const list = document.getElementById('failure-list')!;
    list.innerHTML = '';
    for (const preset of FAILURE_PRESETS) {
      const btn = document.createElement('button');
      btn.className = 'failure-btn';
      btn.textContent = preset.title[this.lang];
      btn.addEventListener('click', () => this.applyFailurePreset(preset));
      list.appendChild(btn);
    }
  }

  private applyFailurePreset(preset: FailurePreset): void {
    this.stage = preset.stage;
    this.algoA = preset.algo;
    this.paramsA = { ...defaultParamsFor(preset.algo), ...preset.params };
    if (preset.algoB) {
      this.arenaMode = true;
      this.algoB = preset.algoB;
    } else {
      this.arenaMode = false;
    }
    if (preset.landscape) {
      this.landscapeId = preset.landscape;
      this.customBumps = [];
    }
    if (preset.tspMap) {
      this.tspMapId = preset.tspMap;
      this.cities = generateTspMap(preset.tspMap, this.seed);
    }
    if (preset.gridPreset) {
      this.gridPresetId = preset.gridPreset;
      this.gridWorld = createGridPreset(preset.gridPreset, 38, 24, this.seed);
    }

    this.syncStageUI();
    this.resetSolvers();
    this.playing = true;
    this.updatePlayButton();

    const banner = document.getElementById('failure-banner')!;
    document.getElementById('failure-banner-title')!.textContent = `⚡ ${preset.title[this.lang]}`;
    document.getElementById('failure-banner-desc')!.textContent = preset.explanation[this.lang];
    banner.classList.remove('hidden');
  }

  private hideFailureBanner(): void {
    document.getElementById('failure-banner')!.classList.add('hidden');
  }

  private renderPrincipleCard(): void {
    const spec = ALGO_SPECS[this.algoA];
    document.getElementById('card-name')!.textContent = spec.name[this.lang];
    document.getElementById('card-tagline')!.textContent = spec.tagline[this.lang];
    document.getElementById('card-family')!.textContent = spec.family[this.lang];
    renderLatex(document.getElementById('card-formula')!, spec.formulaLatex);
    document.getElementById('card-inspiration')!.textContent = spec.inspiration[this.lang];
    document.getElementById('card-tuning')!.textContent = spec.tuningTip[this.lang];
    document.getElementById('card-pros')!.textContent = spec.pros[this.lang];
    document.getElementById('card-cons')!.textContent = spec.cons[this.lang];
  }

  private renderChartLegend(): void {
    const el = document.getElementById('chart-legend')!;
    if (this.arenaMode) {
      el.innerHTML = `
        <span class="legend-item"><span class="legend-swatch" style="background:#38bdf8"></span>${ALGO_SPECS[this.algoA].shortName}</span>
        <span class="legend-item"><span class="legend-swatch" style="background:#f43f5e"></span>${ALGO_SPECS[this.algoB].shortName}</span>
      `;
    } else {
      el.innerHTML = `
        <span class="legend-item"><span class="legend-swatch" style="background:#38bdf8"></span>${TEXT[this.lang].bestFit}</span>
        <span class="legend-item"><span class="legend-swatch" style="background:#f59e0b"></span>${TEXT[this.lang].meanFit}</span>
        <span class="legend-item"><span class="legend-swatch" style="background:#10b981"></span>${TEXT[this.lang].diversity}%</span>
      `;
    }
  }

  private resetSolvers(): void {
    this.chart.clear();

    if (this.stage === 'landscape-3d') {
      this.contA = new ContinuousOptimizer(
        this.algoA as ContinuousAlgoId,
        this.landscapeId,
        this.paramsA,
        this.seed,
        this.customBumps
      );
      this.snapContA = this.contA.getSnapshot();
      if (this.arenaMode) {
        this.contB = new ContinuousOptimizer(
          this.algoB as ContinuousAlgoId,
          this.landscapeId,
          defaultParamsFor(this.algoB),
          this.seed,
          this.customBumps
        );
        this.snapContB = this.contB.getSnapshot();
      } else {
        this.contB = null;
        this.snapContB = null;
      }
      this.chart.push(
        {
          iter: 0,
          bestA: this.snapContA.bestFitness,
          meanA: this.snapContA.meanFitness,
          diversityA: this.snapContA.diversity,
          bestB: this.snapContB?.bestFitness,
        },
        this.arenaMode
      );
    } else if (this.stage === 'tsp-2d') {
      this.tspA = new TspOptimizer(this.algoA as TspAlgoId, this.cities, this.paramsA, this.seed);
      this.snapTspA = this.tspA.getSnapshot();
      if (this.arenaMode) {
        this.tspB = new TspOptimizer(this.algoB as TspAlgoId, this.cities, defaultParamsFor(this.algoB), this.seed);
        this.snapTspB = this.tspB.getSnapshot();
      } else {
        this.tspB = null;
        this.snapTspB = null;
      }
      this.chart.push(
        {
          iter: 0,
          bestA: this.snapTspA.bestLength,
          meanA: this.snapTspA.meanLength,
          diversityA: this.snapTspA.diversity,
          bestB: this.snapTspB?.bestLength,
        },
        this.arenaMode
      );
    } else {
      this.gridA = new GridPathfinder(this.algoA as GridAlgoId, this.gridWorld, this.paramsA, this.seed);
      this.snapGridA = this.gridA.getSnapshot();
      if (this.arenaMode) {
        this.gridB = new GridPathfinder(this.algoB as GridAlgoId, this.gridWorld, defaultParamsFor(this.algoB), this.seed);
        this.snapGridB = this.gridB.getSnapshot();
      } else {
        this.gridB = null;
        this.snapGridB = null;
      }
    }

    this.renderCurrentStage();
    this.updateHUD();
  }

  private stepOnce(render = true): void {
    if (this.stage === 'landscape-3d' && this.contA) {
      this.snapContA = this.contA.step();
      this.snapContB = this.contB ? this.contB.step() : null;
      this.chart.push(
        {
          iter: this.snapContA.iteration,
          bestA: this.snapContA.bestFitness,
          meanA: this.snapContA.meanFitness,
          diversityA: this.snapContA.diversity,
          bestB: this.snapContB?.bestFitness,
        },
        this.arenaMode
      );
    } else if (this.stage === 'tsp-2d' && this.tspA) {
      this.snapTspA = this.tspA.step();
      this.snapTspB = this.tspB ? this.tspB.step() : null;
      this.chart.push(
        {
          iter: this.snapTspA.iteration,
          bestA: this.snapTspA.bestLength,
          meanA: this.snapTspA.meanLength,
          diversityA: this.snapTspA.diversity,
          bestB: this.snapTspB?.bestLength,
        },
        this.arenaMode
      );
    } else if (this.stage === 'grid-2d' && this.gridA) {
      const batch = this.algoA === 'rrt-star' ? 6 : 4;
      this.snapGridA = this.gridA.step(batch);
      this.snapGridB = this.gridB ? this.gridB.step(this.algoB === 'rrt-star' ? 6 : 4) : null;
      this.chart.push(
        {
          iter: this.snapGridA.iteration,
          bestA: this.snapGridA.visitedCount,
          meanA: this.snapGridA.openCount,
          bestB: this.snapGridB?.visitedCount,
        },
        this.arenaMode
      );
    }

    if (render) {
      this.renderCurrentStage();
      this.updateHUD();
    }
  }

  private renderCurrentStage(): void {
    const stepMs = this.stage === 'landscape-3d' ? Math.round(250 / this.speed) : 160;
    if (this.stage === 'landscape-3d' && this.snapContA) {
      this.view3d.updateSnapshots(
        this.algoA as ContinuousAlgoId,
        this.snapContA,
        this.arenaMode ? (this.algoB as ContinuousAlgoId) : null,
        this.snapContB,
        stepMs
      );
    } else if (this.stage === 'tsp-2d') {
      this.viewTsp.updateData(this.algoA as TspAlgoId, this.cities, this.snapTspA, this.snapTspB);
    } else if (this.stage === 'grid-2d') {
      this.viewGrid.updateData(
        this.gridWorld,
        this.snapGridA,
        this.snapGridB,
        ALGO_SPECS[this.algoA].shortName,
        ALGO_SPECS[this.algoB].shortName
      );
    }
  }

  private updateHUD(): void {
    const hud = document.getElementById('hud-metrics')!;
    const mech = document.getElementById('hud-mechanism')!;
    const bioWidget = document.getElementById('bio-stage-widget')!;
    const narrationEl = document.getElementById('narration-box')!;
    const t = TEXT[this.lang];

    const pill = (label: string, val: string, cls = '') =>
      `<div class="hud-pill"><span class="hud-pill-label">${label}</span><span class="hud-pill-value ${cls}">${val}</span></div>`;

    mech.classList.add('hidden');
    mech.innerHTML = '';
    bioWidget.classList.add('hidden');
    bioWidget.innerHTML = '';

    if (this.stage === 'landscape-3d' && this.snapContA) {
      const s = this.snapContA;
      narrationEl.textContent = s.narration[this.lang];

      if (this.arenaMode && this.snapContB) {
        const b = this.snapContB;
        const winText =
          Math.abs(s.bestFitness - b.bestFitness) < 1e-4
            ? t.arenaTie
            : s.bestFitness < b.bestFitness
              ? `${ALGO_SPECS[this.algoA].shortName} (${t.arenaWinA})`
              : `${ALGO_SPECS[this.algoB].shortName} (${t.arenaWinB})`;
        hud.innerHTML =
          pill(t.iterLabel, String(s.iteration)) +
          pill(`${ALGO_SPECS[this.algoA].shortName} Best`, s.bestFitness.toFixed(4), 'cyan') +
          pill(`${ALGO_SPECS[this.algoB].shortName} Best`, b.bestFitness.toFixed(4), 'rose') +
          pill('PK', winText, s.bestFitness <= b.bestFitness ? 'emerald' : 'gold');
      } else {
        hud.innerHTML =
          pill(t.iterLabel, String(s.iteration)) +
          pill(t.bestFit, s.bestFitness.toFixed(4), 'cyan') +
          pill(t.meanFit, s.meanFitness.toFixed(2)) +
          pill(t.diversity, `${s.diversity.toFixed(0)}%`, 'emerald') +
          pill(t.nfeLabel, String(s.nfe));
      }

      // Live Mechanistic Overlay Inspector Pill + Bio-Metaphor Stage Widget
      const ov = s.overlay;
      if (ov.psoVectors) {
        mech.classList.remove('hidden');
        mech.innerHTML =
          `<span class="mech-tag"><span class="mech-dot" style="background:#38bdf8"></span>${this.lang === 'zh' ? '🐦 飞鸟惯性 w·v' : '🐦 Inertia'}</span>` +
          `<span class="mech-tag"><span class="mech-dot" style="background:#10b981"></span>pBest</span>` +
          `<span class="mech-tag"><span class="mech-dot" style="background:#facc15"></span>gBest</span>`;
      } else if (ov.saState) {
        mech.classList.remove('hidden');
        const st = ov.saState;
        const badgeCol = st.accepted ? '#10b981' : '#f43f5e';
        const statusTxt = !st.wasWorse
          ? this.lang === 'zh' ? '更优落谷' : 'IMPROVED'
          : st.accepted
            ? this.lang === 'zh' ? '🔥 热能跳坑成功!' : '🔥 UPHILL ESCAPE!'
            : this.lang === 'zh' ? '掷骰拒绝' : 'REJECTED';
        mech.innerHTML = `<span>T = ${st.temperature.toFixed(2)}</span><span>ΔE = ${st.deltaE >= 0 ? '+' : ''}${st.deltaE.toFixed(2)}</span><span>P = ${(st.acceptProb * 100).toFixed(1)}%</span><span style="color:${badgeCol};font-weight:700">${statusTxt}</span>`;

        // Live Metallurgical Furnace Gauge Widget
        const pct = Math.max(3, Math.min(100, (st.temperature / Math.max(0.01, st.t0)) * 100));
        const phaseTxt =
          pct > 55
            ? this.lang === 'zh' ? '熔融高温期：原子剧烈跃动，高概率翻越山脊' : 'Molten High-T: Vigorous jumps across ridges'
            : pct > 18
              ? this.lang === 'zh' ? '退火降温期：逐步收敛到深谷' : 'Annealing: Settling into deep basins'
              : this.lang === 'zh' ? '结晶凝固期：低能量稳态微调' : 'Crystallizing: Fine-tuning crystal minimum';
        bioWidget.classList.remove('hidden');
        bioWidget.innerHTML = `
          <div class="bio-widget-head">
            <span>🔥 ${this.lang === 'zh' ? '金属退火熔炉实时热力学' : 'Metallurgical Annealing Furnace'}</span>
            <span class="bio-widget-sub">${phaseTxt}</span>
          </div>
          <div class="furnace-bar-wrap"><div class="furnace-bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
          <div class="furnace-meta">
            <span>T = ${st.temperature.toFixed(2)} / ${st.t0.toFixed(0)}</span>
            <span>Metropolis P = exp(-ΔE/T) = ${(st.acceptProb * 100).toFixed(1)}%</span>
            <span style="color:${badgeCol};font-weight:700">${statusTxt}</span>
          </div>
        `;
      } else if (ov.afsaState) {
        mech.classList.remove('hidden');
        mech.innerHTML = `<span class="mech-tag"><span class="mech-dot" style="background:#38bdf8"></span>🐟 Visual=${ov.afsaState.visualRadius.toFixed(2)}</span><span>${this.lang === 'zh' ? '0号鱼行为' : 'Fish #0'}: <b>${ov.afsaState.behavior.toUpperCase()}</b></span>`;
      } else if (ov.gwoLeaders) {
        mech.classList.remove('hidden');
        mech.innerHTML =
          `<span class="mech-tag"><span class="mech-dot" style="background:#facc15"></span>🐺 头狼 α</span>` +
          `<span class="mech-tag"><span class="mech-dot" style="background:#f97316"></span>副狼 β</span>` +
          `<span class="mech-tag"><span class="mech-dot" style="background:#a855f7"></span>哨狼 δ</span>`;
      } else if (ov.deVector) {
        mech.classList.remove('hidden');
        mech.innerHTML =
          `<span class="mech-tag"><span class="mech-dot" style="background:#f472b6"></span>x_r2 - x_r3</span>` +
          `<span class="mech-tag"><span class="mech-dot" style="background:#facc15"></span>x_r1 + F·Δ</span>`;
      } else if (ov.gaMicroscope) {
        const gm = ov.gaMicroscope;
        mech.classList.remove('hidden');
        mech.innerHTML =
          `<span class="mech-tag"><span class="mech-dot" style="background:#facc15"></span>${this.lang === 'zh' ? '👑 精英存活' : '👑 Elite'}</span>` +
          `<span class="mech-tag"><span class="mech-dot" style="background:#64748b"></span>${this.lang === 'zh' ? '💀 自然淘汰' : '💀 Eliminated'}</span>` +
          `<span class="mech-tag"><span class="mech-dot" style="background:#f472b6"></span>${gm.mutated ? (this.lang === 'zh' ? '⚡ 基因突变' : '⚡ Mutated') : (this.lang === 'zh' ? '🧬 染色体交叉' : '🧬 Crossover')}</span>`;

        // Live Biological Genetics DNA Double-Chromosome Lab Panel!
        const renderStrand = (bits: string, mode: 'pA' | 'pB' | 'child') => {
          let html = '';
          for (let i = 0; i < bits.length; i++) {
            if (i === gm.cutIndex) html += `<span class="dna-cut">✂</span>`;
            let cls = 'dna-bit-dim';
            if (mode === 'pA') cls = i < gm.cutIndex ? 'dna-bit-a' : 'dna-bit-dim';
            else if (mode === 'pB') cls = i >= gm.cutIndex ? 'dna-bit-b' : 'dna-bit-dim';
            else {
              cls = i === gm.mutatedBitIndex ? 'dna-bit-mut' : i < gm.cutIndex ? 'dna-bit-a' : 'dna-bit-b';
            }
            html += `<span class="dna-bit ${cls}">${bits[i]}</span>`;
          }
          return html;
        };

        bioWidget.classList.remove('hidden');
        bioWidget.innerHTML = `
          <div class="bio-widget-head">
            <span>🧬 ${this.lang === 'zh' ? '生物遗传演进显微镜 · 适者生存 → 染色体交叉 → 基因突变' : 'Biological Genetics Microscope · Selection → DNA Crossover → Mutation'}</span>
            <span class="bio-widget-sub">${gm.mutated ? (this.lang === 'zh' ? '⚡ 本代触发基因突变!' : '⚡ Gene Mutation Fired!') : (this.lang === 'zh' ? '双亲基因拼接繁衍' : 'Parental DNA Splicing')}</span>
          </div>
          <div class="dna-rows">
            <div class="dna-row">
              <span class="dna-label">${this.lang === 'zh' ? '父代染色体 P1' : 'Parent 1 DNA'}</span>
              <div class="dna-strand">${renderStrand(gm.parentABits, 'pA')}</div>
              <span class="dna-fit-tag">f=${gm.parentAFit.toFixed(2)}</span>
            </div>
            <div class="dna-row">
              <span class="dna-label">${this.lang === 'zh' ? '母代染色体 P2' : 'Parent 2 DNA'}</span>
              <div class="dna-strand">${renderStrand(gm.parentBBits, 'pB')}</div>
              <span class="dna-fit-tag">f=${gm.parentBFit.toFixed(2)}</span>
            </div>
            <div class="dna-row">
              <span class="dna-label" style="color:#38bdf8;font-weight:700">${this.lang === 'zh' ? '新生子代 DNA' : 'Offspring DNA'}</span>
              <div class="dna-strand">${renderStrand(gm.childBits, 'child')}</div>
              <span class="dna-fit-tag" style="color:#10b981;font-weight:700">f=${gm.childFit.toFixed(2)}</span>
            </div>
          </div>
        `;
      }
    } else if (this.stage === 'tsp-2d' && this.snapTspA) {
      const s = this.snapTspA;
      narrationEl.textContent = s.narration[this.lang];

      if (this.arenaMode && this.snapTspB) {
        const b = this.snapTspB;
        hud.innerHTML =
          pill(t.iterLabel, String(s.iteration)) +
          pill(`${ALGO_SPECS[this.algoA].shortName} L`, s.bestLength.toFixed(3), 'cyan') +
          pill(`${ALGO_SPECS[this.algoB].shortName} L`, b.bestLength.toFixed(3), 'rose') +
          pill('PK', s.bestLength <= b.bestLength ? `${ALGO_SPECS[this.algoA].shortName} ★` : `${ALGO_SPECS[this.algoB].shortName} ★`, 'emerald');
      } else {
        hud.innerHTML =
          pill(t.iterLabel, String(s.iteration)) +
          pill(t.pathLenLabel, s.bestLength.toFixed(3), 'cyan') +
          pill(t.meanFit, s.meanLength.toFixed(3)) +
          pill('Cities', String(this.cities.length), 'gold') +
          pill(t.nfeLabel, String(s.nfe));
      }

      if (this.algoA === 'aco') {
        mech.classList.remove('hidden');
        mech.innerHTML =
          `<span class="mech-tag"><span class="mech-dot" style="background:#f97316"></span>${this.lang === 'zh' ? '🐜 实景工蚁觅食' : '🐜 Foraging Ants'}</span>` +
          `<span class="mech-tag"><span class="mech-dot" style="background:#facc15"></span>${this.lang === 'zh' ? '金色信息素正反馈' : 'Gold Pheromone'}</span>`;
      } else if (this.algoA === 'ga-tsp') {
        mech.classList.remove('hidden');
        mech.innerHTML =
          `<span class="mech-tag"><span class="mech-dot" style="background:#38bdf8"></span>${this.lang === 'zh' ? '🧬 染色体顺序交叉(OX)' : '🧬 Order Crossover'}</span>` +
          `<span class="mech-tag"><span class="mech-dot" style="background:#f472b6"></span>${this.lang === 'zh' ? '⚡ 2-opt 倒位变异' : '⚡ 2-opt Inversion'}</span>`;
      } else if (this.algoA === 'ts-tsp') {
        mech.classList.remove('hidden');
        mech.innerHTML =
          `<span class="mech-tag"><span class="mech-dot" style="background:#f43f5e"></span>${this.lang === 'zh' ? '⊘ 红锁 = 禁忌边锁定' : '⊘ Red Lock = Tabu Edge'}</span>`;
      }
    } else if (this.stage === 'grid-2d' && this.snapGridA) {
      const s = this.snapGridA;
      narrationEl.textContent = s.narration[this.lang];

      if (this.arenaMode && this.snapGridB) {
        const b = this.snapGridB;
        hud.innerHTML =
          pill(`${ALGO_SPECS[this.algoA].shortName} ${t.visitedLabel}`, String(s.visitedCount), 'cyan') +
          pill(`${ALGO_SPECS[this.algoA].shortName} L`, s.found ? s.pathLength.toFixed(1) : '--', 'cyan') +
          pill(`${ALGO_SPECS[this.algoB].shortName} ${t.visitedLabel}`, String(b.visitedCount), 'rose') +
          pill(`${ALGO_SPECS[this.algoB].shortName} L`, b.found ? b.pathLength.toFixed(1) : '--', 'rose');
      } else {
        hud.innerHTML =
          pill(t.visitedLabel, String(s.visitedCount), 'cyan') +
          pill('Open', String(s.openCount), 'emerald') +
          pill(t.pathLenLabel, s.found ? s.pathLength.toFixed(2) : '--', 'gold');
      }
    }
  }

  private updatePlayButton(): void {
    const btn = document.getElementById('btn-play')!;
    btn.innerHTML = this.playing
      ? `⏸ <span id="play-label">${TEXT[this.lang].pause}</span>`
      : `▶ <span id="play-label">${TEXT[this.lang].play}</span>`;
  }

  private refreshExportCode(): void {
    const code = generateRunnableCode({
      lang: this.codeLang,
      algoId: this.algoA,
      params: this.paramsA,
      seed: this.seed,
      landscapeId: this.landscapeId,
      cities: this.cities,
    });
    document.getElementById('code-output')!.textContent = code;
  }

  private loop = (now: number): void => {
    if (this.playing) {
      const baseMs = this.stage === 'grid-2d' ? 50 : this.stage === 'tsp-2d' ? 280 : 250;
      const interval = baseMs / this.speed;
      if (now - this.lastStepTime >= interval) {
        this.lastStepTime = now;
        const doneGrid =
          this.stage === 'grid-2d' &&
          this.snapGridA?.done &&
          (!this.arenaMode || this.snapGridB?.done);
        if (!doneGrid) {
          this.stepOnce(true);
        }
      }
    }

    // Continuous 60 FPS living bio/physics animation across all 3 stages!
    if (this.stage === 'landscape-3d') {
      this.view3d.renderFrame(now);
    } else if (this.stage === 'tsp-2d') {
      this.viewTsp.renderFrame(now, this.playing);
    } else if (this.stage === 'grid-2d') {
      this.viewGrid.renderFrame(now);
    }
    requestAnimationFrame(this.loop);
  };
}

new OptiVizApp();
