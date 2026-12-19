import 'katex/dist/katex.min.css';
import katex from 'katex';
import './style.css';

import type {
  AnyAlgoId,
  CityNode,
  ContinuousAlgoId,
  ContinuousStepSnapshot,
  FailurePreset,
  GradientAlgoId,
  GradientStepSnapshot,
  GradientSurfaceId,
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
import { DoubleBridgeSimulation, type DoubleBridgeSnapshot } from './core/doubleBridge';
import { GridPathfinder, createGridPreset, type GridPresetId, type GridWorld } from './core/gridAlgos';
import { GRADIENT_SURFACES, GradientRaceEngine } from './core/gradientAlgos';
import { generateRunnableCode, type CodeTargetLang } from './core/codeExporter';
import { CanvasVideoRecorder } from './core/mediaExporter';
import { Landscape3DView } from './viz/Landscape3DView';
import { TspCanvasView } from './viz/TspCanvasView';
import { GridCanvasView } from './viz/GridCanvasView';
import { MetricsChart } from './viz/MetricsChart';
import { ALGO_SPECS, FAILURE_PRESETS, STAGE_ALGOS, TEXT } from './i18n';
import { BEGINNER_NOTES } from './notes';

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
  private gradSurfaceId: GradientSurfaceId = 'ravine';
  private gradCustomStart: [number, number] | undefined = undefined;

  // GA 4-Beat Teaching Mode state (0=Evaluate, 1=Selection, 2=Crossover, 3=Mutation)
  private ga4BeatEnabled = false;
  private gaBeatIndex = 0;

  // Active solver instances & latest snapshots
  private contA: ContinuousOptimizer | null = null;
  private contB: ContinuousOptimizer | null = null;
  private snapContA: ContinuousStepSnapshot | null = null;
  private snapContB: ContinuousStepSnapshot | null = null;

  private tspA: TspOptimizer | null = null;
  private tspB: TspOptimizer | null = null;
  private snapTspA: TspStepSnapshot | null = null;
  private snapTspB: TspStepSnapshot | null = null;

  private bridgeSim: DoubleBridgeSimulation | null = null;
  private snapBridge: DoubleBridgeSnapshot | null = null;
  private bridgeChartTick = 0;

  private gridA: GridPathfinder | null = null;
  private gridB: GridPathfinder | null = null;
  private snapGridA: GridStepSnapshot | null = null;
  private snapGridB: GridStepSnapshot | null = null;

  private gradEngine: GradientRaceEngine | null = null;
  private snapGrad: GradientStepSnapshot | null = null;

  // Playback & Media Recorder state
  private playing = true;
  private speed = 1;
  private lastStepTime = 0;
  private lastFrameTime = performance.now();
  private codeLang: CodeTargetLang = 'python';
  private recorder = new CanvasVideoRecorder();
  private noteFontScale = 1;

  // Views
  private view3d: Landscape3DView;
  private viewTsp: TspCanvasView;
  private viewGrid: GridCanvasView;
  private chart: MetricsChart;

  constructor() {
    document.getElementById('app')!.classList.add('ready');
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
    this.view3d.onGradientStartPicked = (x, y) => {
      this.gradCustomStart = [x, y];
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
    this.viewTsp.onToggleBridgeStone = () => {
      if (!this.bridgeSim) return;
      this.bridgeSim.toggleShortBridgeBlock();
      this.snapBridge = this.bridgeSim.getSnapshot();
      this.syncBridgeStoneBtn();
      this.viewTsp.updateBridgeData(this.snapBridge);
      this.updateHUD();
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
    if (tspParam && ['double-bridge', 'china22', 'ring-trap', 'clusters', 'random30'].includes(tspParam)) {
      this.tspMapId = tspParam;
      if (tspParam !== 'double-bridge') this.cities = generateTspMap(tspParam, this.seed);
    }

    const gridParam = q.get('grid') as GridPresetId | null;
    if (gridParam && ['u-trap', 'maze', 'slalom', 'random'].includes(gridParam)) {
      this.gridPresetId = gridParam;
      this.gridWorld = createGridPreset(gridParam, 38, 24, this.seed);
    }

    const surfParam = q.get('surface') as GradientSurfaceId | null;
    if (surfParam && GRADIENT_SURFACES[surfParam]) {
      this.gradSurfaceId = surfParam;
    }

    if (q.get('ga4beat') === '1') this.ga4BeatEnabled = true;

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
      this.syncStageUI();
      this.syncBridgeStoneBtn();
      this.renderCurrentStage();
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
        if (this.tspMapId === 'double-bridge') {
          this.algoA = 'aco';
          this.paramsA = defaultParamsFor('aco');
          this.arenaMode = false;
        } else {
          this.cities = generateTspMap(this.tspMapId, this.seed);
        }
        this.syncStageUI();
      } else if (this.stage === 'gradient-3d') {
        this.gradSurfaceId = val as GradientSurfaceId;
        this.gradCustomStart = undefined;
        this.view3d.rebuildGradientSurface(this.gradSurfaceId);
        this.updateProblemFormula();
      } else {
        this.gridPresetId = val as GridPresetId;
        this.gridWorld = createGridPreset(this.gridPresetId, 38, 24, this.seed);
      }
      this.hideFailureBanner();
      this.resetSolvers();
    });

    // Double-Bridge Stone Blocker button
    document.getElementById('btn-bridge-stone')!.addEventListener('click', () => {
      this.viewTsp.onToggleBridgeStone?.();
    });

    // GA 4-Beat Teaching Mode toggle
    document.getElementById('btn-ga-4beat')!.addEventListener('click', () => {
      this.ga4BeatEnabled = !this.ga4BeatEnabled;
      this.gaBeatIndex = 0;
      document.getElementById('btn-ga-4beat')!.classList.toggle('active-toggle', this.ga4BeatEnabled);
      this.renderCurrentStage();
      this.updateHUD();
    });

    // P2 Exports: CSV, High-DPI Chart PNG, and 5-Second Canvas WebM Video Recording
    document.getElementById('btn-export-csv')!.addEventListener('click', () => {
      this.chart.exportCSV(`optiviz_${this.stage}_${this.algoA}_seed${this.seed}.csv`);
    });

    document.getElementById('btn-export-png')!.addEventListener('click', () => {
      const title = `OptiViz-Lab | ${ALGO_SPECS[this.algoA].shortName} (${this.stage})`;
      this.chart.exportPNG(`optiviz_${this.stage}_${this.algoA}_chart.png`, this.arenaMode, title);
    });

    document.getElementById('note-font-dec')!.addEventListener('click', () => this.changeNoteFont(-0.1));
    document.getElementById('note-font-inc')!.addEventListener('click', () => this.changeNoteFont(0.1));
    document.getElementById('note-font-reset')!.addEventListener('click', () => {
      this.noteFontScale = 1;
      this.renderLearningNotes();
    });

    document.getElementById('btn-record-video')!.addEventListener('click', () => {
      const recBtn = document.getElementById('btn-record-video')!;
      if (this.recorder.isRecording()) {
        this.recorder.stop();
        return;
      }
      const activeCanvas =
        this.stage === 'landscape-3d' || this.stage === 'gradient-3d'
          ? this.view3d.renderer.domElement
          : this.stage === 'tsp-2d'
            ? this.viewTsp.canvas
            : this.viewGrid.canvas;
      this.playing = true;
      this.updatePlayButton();
      const ok = this.recorder.start(
        activeCanvas,
        5,
        `optiviz_${this.stage}_${this.algoA}.webm`,
        (remain) => {
          recBtn.classList.add('recording');
          recBtn.textContent = `● REC ${remain}s`;
        },
        () => {
          recBtn.classList.remove('recording');
          recBtn.textContent = TEXT[this.lang].recordBtn;
        }
      );
      if (!ok) {
        recBtn.textContent = 'WebM N/A';
        setTimeout(() => (recBtn.textContent = TEXT[this.lang].recordBtn), 1600);
      }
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
      const back = document.getElementById('field-link') as HTMLAnchorElement;
      const url = new URL(back.href);
      url.searchParams.set('seed', String(this.seed));
      back.href = url.href;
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

    const is3d = this.stage === 'landscape-3d' || this.stage === 'gradient-3d';
    const natural = ({ aco:'ants', ga:'moths', 'ga-tsp':'moths', afsa:'fish', sa:'heat', 'sa-tsp':'heat' } as Record<string,string>)[this.algoA] ?? 'ants';
    const fieldLink = document.getElementById('field-link') as HTMLAnchorElement;
    fieldLink.href = `?lab=${natural}&lang=${this.lang}&seed=${this.seed}`;
    fieldLink.textContent = this.lang === 'zh' ? '← 自然实验' : '← Nature lab';
    const isBridge = this.stage === 'tsp-2d' && this.tspMapId === 'double-bridge';

    if (isBridge) {
      this.arenaMode = false;
      if (this.algoA !== 'aco') { this.algoA = 'aco'; this.paramsA = defaultParamsFor('aco'); }
    }
    (document.getElementById('btn-mode-arena') as HTMLButtonElement).disabled = isBridge;
    this.view3d.setVisible(is3d);
    this.viewTsp.setVisible(this.stage === 'tsp-2d');
    this.viewGrid.setVisible(this.stage === 'grid-2d');

    document.getElementById('tools-3d')!.classList.toggle('hidden', this.stage !== 'landscape-3d');
    document.getElementById('hint-tsp')!.classList.toggle('hidden', this.stage !== 'tsp-2d' || isBridge);
    document.getElementById('tools-bridge')!.classList.toggle('hidden', !isBridge);
    document.getElementById('hint-grad')!.classList.toggle('hidden', this.stage !== 'gradient-3d');
    document.getElementById('tools-grid')!.classList.toggle('hidden', this.stage !== 'grid-2d');
    document.getElementById('problem-formula')!.classList.toggle('hidden', !is3d);

    const ga4Btn = document.getElementById('btn-ga-4beat')!;
    ga4Btn.classList.toggle('hidden', !(this.stage === 'landscape-3d' && this.algoA === 'ga'));
    ga4Btn.classList.toggle('active-toggle', this.ga4BeatEnabled);

    this.syncModeUI();
    this.renderAlgoSelectors();
    this.renderProblemOptions();
    this.renderParamsUI();
    this.renderFailurePresets();
    this.renderPrincipleCard();
    if (this.stage === 'landscape-3d') {
      this.view3d.rebuildTerrain(this.landscapeId, this.customBumps);
    } else if (this.stage === 'gradient-3d') {
      this.view3d.rebuildGradientSurface(this.gradSurfaceId);
    }
  }

  private syncBridgeStoneBtn(): void {
    const btn = document.getElementById('btn-bridge-stone')!;
    btn.textContent = this.bridgeSim?.shortBlocked
      ? TEXT[this.lang].unblockShortBtn
      : TEXT[this.lang].blockShortBtn;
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
          if (this.stage === 'tsp-2d' && id !== 'aco' && this.tspMapId === 'double-bridge') {
            this.tspMapId = 'china22';
            this.cities = generateTspMap('china22', this.seed);
          }
          this.hideFailureBanner();
          this.syncStageUI();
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
    } else if (this.stage === 'gradient-3d') {
      (Object.keys(GRADIENT_SURFACES) as GradientSurfaceId[]).forEach((id) => {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = GRADIENT_SURFACES[id].name[this.lang];
        opt.selected = id === this.gradSurfaceId;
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
    if (this.stage === 'gradient-3d') {
      renderLatex(el, GRADIENT_SURFACES[this.gradSurfaceId].formulaLatex);
    } else {
      renderLatex(el, LANDSCAPES[this.landscapeId].formulaLatex);
    }
  }

  private renderParamsUI(): void {
    const container = document.getElementById('params-container')!;
    container.innerHTML = '';
    const specs = ALGO_SPECS[this.algoA].params.filter(p => this.stage !== 'tsp-2d' || this.tspMapId !== 'double-bridge' || p.key !== 'beta');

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
    const bridge = this.stage === 'tsp-2d' && this.tspMapId === 'double-bridge';
    for (const id of ['btn-open-export','btn-open-export-2']) {
      document.getElementById(id)!.classList.toggle('hidden',bridge);
    }
    if (bridge) {
      const text = (id: string, zh: string, en: string) => {
        document.getElementById(id)!.textContent = this.lang === 'zh' ? zh : en;
      };
      text('card-name','双桥觅食实验','Two-bridge foraging');
      text('card-tagline','每次带糖抵巢才强化返程路线','Deliveries reinforce the return route');
      text('card-family','群体行为','Colony');
      renderLatex(document.getElementById('card-formula')!, String.raw`p_i=\frac{(\tau_i+0.25)^\alpha}{\sum_j(\tau_j+0.25)^\alpha}`);
      text('card-inspiration','蚂蚁从巢口分流。在两端按信息素抽签选桥。短桥通行用时较少，带糖回巢会强化该路线。','Ants choose at both ends. The faster path can accumulate scent sooner through successful deliveries.');
      text('card-tuning','点击短桥放石，观察空载、负重两种折返。失败的蚂蚁回到出发端才削弱这条路的信号。','Block the upper bridge. An interrupted trip weakens the trail only after the ant returns to its departure point.');
      text('card-pros','可观察正反馈与改道','Feedback and rerouting');
      text('card-cons','两条固定路线，长度按示意图折算','Two fixed routes drawn schematically');
      this.renderLearningNotes();
      return;
    }
    document.getElementById('card-name')!.textContent = spec.name[this.lang];
    document.getElementById('card-tagline')!.textContent = spec.tagline[this.lang];
    document.getElementById('card-family')!.textContent = spec.family[this.lang];
    renderLatex(document.getElementById('card-formula')!, spec.formulaLatex);
    document.getElementById('card-inspiration')!.textContent = spec.inspiration[this.lang];
    document.getElementById('card-tuning')!.textContent = spec.tuningTip[this.lang];
    document.getElementById('card-pros')!.textContent = spec.pros[this.lang];
    document.getElementById('card-cons')!.textContent = spec.cons[this.lang];
    this.renderLearningNotes();
  }

  private changeNoteFont(delta: number): void {
    this.noteFontScale = Math.max(0.85, Math.min(1.45, this.noteFontScale + delta));
    this.renderLearningNotes();
  }

  private renderLearningNotes(): void {
    const root = document.getElementById('learning-notes')!;
    const content = document.getElementById('learning-notes-content')!;
    const bridgeNotes = this.stage === 'tsp-2d' && this.tspMapId === 'double-bridge';
    const baseNote = BEGINNER_NOTES[this.algoA];
    const note = bridgeNotes
      ? {
          ...baseNote,
          question: {
            zh: '两条桥都能走，蚂蚁为什么会偏向短桥？',
            en: 'If both bridges work, why do ants prefer the short bridge?',
          },
          plain: {
            zh: '蚂蚁从巢口分流，走到方糖再返回。成功带糖回巢的路线会得到更多信息素。短桥往返更快，所以在同样时间里更容易积累优势。',
            en: 'Ants split from the nest, reach sugar and return. A successful delivery reinforces its route. The short bridge completes round trips sooner, so it gains an advantage.',
          },
          mechanism: {
            zh: '两座桥在路口按信息素概率选择。蚂蚁抵达方糖后才算拿到货，回到巢里才强化路线。放置巨石后，正在接近障碍的蚂蚁会折返，无法把这段路当作成功路线。',
            en: 'At each junction, bridge choice is weighted by pheromone. An ant must reach sugar and return to the nest before reinforcing a route. A boulder makes approaching ants turn back, so the blocked crossing is not reinforced.',
          },
          watch: {
            zh: '先看短桥信息素和蚂蚁占比逐渐上升，再点击短桥或按钮放巨石，观察长桥重新接管蚁流。',
            en: 'Watch short-bridge pheromone and traffic rise, then block it with the bridge or button and watch the long bridge take over.',
          },
          caveat: {
            zh: '双桥画面是 Deneubourg 经典实验的教学化固定路线模型。它展示正反馈和改道，不等同于真实蚁巢的完整三维生态。',
            en: 'The double-bridge scene is a teaching model of the classic Deneubourg experiment. It shows feedback and rerouting, not a full 3D ant-colony ecology.',
          },
        }
      : baseNote;
    if (!note) return;

    const escapeHtml = (text: string): string =>
      text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch);
    const text = (value: Record<Language, string>): string => escapeHtml(value[this.lang]);
    const stageIntro: Record<StageId, Record<Language, string>> = {
      'landscape-3d': {
        zh: '舞台把一个二维答案空间抬高成 3D 地形。越低的地方代表目标函数值越小，算法要让个体走向低谷。',
        en: 'The stage lifts a 2D answer space into a 3D landscape. Lower terrain means a smaller objective value, so the search moves toward valleys.',
      },
      'tsp-2d': {
        zh: '舞台里的城市是节点，连线是候选路线。这里的“好”通常表示总路程更短。',
        en: 'Cities are nodes and lines are candidate tours. Here, “better” usually means a shorter total route.',
      },
      'grid-2d': {
        zh: '舞台里的每个小格是一个状态。机器人要在不穿过墙的前提下从 S 到 G。',
        en: 'Each cell is a state. The robot must reach G from S without crossing walls.',
      },
      'gradient-3d': {
        zh: '四个小球从同一类损失曲面出发。球的位置代表参数，球的高度代表损失，目标是滚到低处。',
        en: 'Four balls start on the same loss surface. Position represents parameters, height represents loss, and the goal is to roll downhill.',
      },
    };
    const glossary = note.glossary
      .map(([term, zhMeaning, enMeaning]) => `<dt>${escapeHtml(term)}</dt><dd>${escapeHtml(this.lang === 'zh' ? zhMeaning : enMeaning)}</dd>`)
      .join('');

    root.style.setProperty('--note-size', `${(12 * this.noteFontScale).toFixed(1)}px`);
    document.getElementById('note-font-reset')!.textContent = `${Math.round(this.noteFontScale * 100)}%`;
    content.innerHTML = `
      <div class="learning-note-lead">
        <strong>${text(note.question)}</strong>
        <span>${escapeHtml(stageIntro[this.stage][this.lang])}</span>
      </div>
      <details open>
        <summary>${this.lang === 'zh' ? '先用一句话理解' : 'First, in one sentence'}</summary>
        <div class="learning-note-body"><p>${text(note.plain)}</p></div>
      </details>
      <details open>
        <summary>${this.lang === 'zh' ? '画面怎样对应算法' : 'How the scene maps to the algorithm'}</summary>
        <div class="learning-note-body"><p>${text(note.mechanism)}</p><p><b>${this.lang === 'zh' ? '观察重点' : 'Watch for'}</b> · ${text(note.watch)}</p></div>
      </details>
      <details>
        <summary>${this.lang === 'zh' ? '术语小词典' : 'Mini glossary'}</summary>
        <div class="learning-note-body"><dl class="learning-glossary">${glossary}</dl></div>
      </details>
      <details>
        <summary>${this.lang === 'zh' ? '模型边界与容易误解的地方' : 'Model boundary and common misconception'}</summary>
        <div class="learning-note-body"><p class="learning-note-caveat">${text(note.caveat)}</p></div>
      </details>
    `;
  }

  private renderChartLegend(): void {
    const el = document.getElementById('chart-legend')!;
    if (this.stage === 'gradient-3d') {
      el.innerHTML = `
        <span class="legend-item"><span class="legend-swatch" style="background:#f43f5e"></span>SGD</span>
        <span class="legend-item"><span class="legend-swatch" style="background:#f59e0b"></span>Mom</span>
        <span class="legend-item"><span class="legend-swatch" style="background:#a855f7"></span>RMS</span>
        <span class="legend-item"><span class="legend-swatch" style="background:#38bdf8"></span>Adam</span>
      `;
    } else if (this.stage === 'tsp-2d' && this.tspMapId === 'double-bridge') {
      el.innerHTML = `
        <span class="legend-item"><span class="legend-swatch" style="background:#38bdf8"></span>${this.lang === 'zh' ? '短桥%' : 'Short%'}</span>
        <span class="legend-item"><span class="legend-swatch" style="background:#f43f5e"></span>${this.lang === 'zh' ? '长桥%' : 'Long%'}</span>
      `;
    } else if (this.arenaMode) {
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
    this.gaBeatIndex = 0;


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
    } else if (this.stage === 'tsp-2d' && this.tspMapId === 'double-bridge') {
      this.bridgeSim = new DoubleBridgeSimulation(this.paramsA, this.seed);
      this.snapBridge = this.bridgeSim.getSnapshot();
      this.bridgeChartTick = 0;
      this.syncBridgeStoneBtn();
      this.chart.push({ iter: 0, bestA: this.snapBridge.shortRatio, bestB: this.snapBridge.longRatio }, true);
    } else if (this.stage === 'tsp-2d') {
      this.bridgeSim = null;
      this.snapBridge = null;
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
    } else if (this.stage === 'gradient-3d') {
      const racers: GradientAlgoId[] = ['sgd', 'momentum', 'rmsprop', 'adam'];
      this.gradEngine = new GradientRaceEngine(this.gradSurfaceId, racers, this.paramsA, this.gradCustomStart);
      this.snapGrad = this.gradEngine.getSnapshot();
      const multi: Record<string, number> = {};
      for (const b of this.snapGrad.balls) multi[b.id] = b.loss;
      this.chart.push({ iter: 0, bestA: multi.adam ?? 0, multi }, false);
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
      // GA 4-Beat Story Mode: step through Evaluate -> Selection -> Crossover -> Mutation before advancing generation!
      if (this.algoA === 'ga' && this.ga4BeatEnabled && render) {
        this.gaBeatIndex = this.snapContA?.iteration ? (this.gaBeatIndex + 1) % 4 : 0;
        if (this.gaBeatIndex !== 0 && this.snapContA && this.snapContA.iteration > 0) {
          this.renderCurrentStage();
          this.updateHUD();
          return;
        }
      }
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
    } else if (this.stage === 'tsp-2d' && this.tspMapId === 'double-bridge' && this.bridgeSim) {
      this.snapBridge = this.bridgeSim.tick(0.35);
      this.chart.push({ iter: this.snapBridge.iteration, bestA: this.snapBridge.shortRatio, bestB: this.snapBridge.longRatio }, true);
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
    } else if (this.stage === 'gradient-3d' && this.gradEngine) {
      this.snapGrad = this.gradEngine.step();
      const multi: Record<string, number> = {};
      for (const b of this.snapGrad.balls) multi[b.id] = b.loss;
      this.chart.push({ iter: this.snapGrad.iteration, bestA: multi.adam ?? 0, multi }, false);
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
    const stepMs = this.stage === 'landscape-3d' ? Math.round(250 / this.speed) : Math.round(140 / this.speed);
    if (this.stage === 'landscape-3d' && this.snapContA) {
      this.view3d.updateSnapshots(
        this.algoA as ContinuousAlgoId,
        this.snapContA,
        this.arenaMode ? (this.algoB as ContinuousAlgoId) : null,
        this.snapContB,
        stepMs,
        this.algoA === 'ga' && this.ga4BeatEnabled ? this.gaBeatIndex : null
      );
    } else if (this.stage === 'gradient-3d' && this.snapGrad) {
      this.view3d.updateGradientSnapshot(this.snapGrad, stepMs);
    } else if (this.stage === 'tsp-2d' && this.tspMapId === 'double-bridge' && this.snapBridge) {
      this.viewTsp.updateBridgeData(this.snapBridge);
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
          `<span class="mech-tag"><span class="mech-dot" style="background:#f472b6"></span>${gm.mutated ? (this.lang === 'zh' ? '⚡ 基因突变' : '⚡ Mutated') : gm.alpha === null ? (this.lang === 'zh' ? '复制 P1' : 'Copy P1') : (this.lang === 'zh' ? '亲代混合' : 'Blend')}</span>`;

        const coords = (v: [number, number]) => `(${v[0].toFixed(3)}, ${v[1].toFixed(3)})`;
        const row = (label: string, point: [number, number], extra: string) =>
          `<div class="dna-row"><span class="dna-label">${label}</span><code>${coords(point)}</code><span class="dna-fit-tag">${extra}</span></div>`;
        const mixing = gm.alpha === null ? (this.lang === 'zh' ? '复制 P1' : 'Copy P1') : `α = ${gm.alpha.toFixed(3)}`;
        bioWidget.classList.remove('hidden');
        bioWidget.innerHTML = `
          <div class="bio-widget-head">
            <span>${this.lang === 'zh' ? '实数编码 · 亲代混合与高斯变异' : 'Real-valued crossover and Gaussian mutation'}</span>
            <span class="bio-widget-sub">${mixing}</span>
          </div>
          <div class="dna-rows">
            ${row('P1', gm.parentA, 'f = ' + gm.parentAFit.toFixed(3))}
            ${row('P2', gm.parentB, 'f = ' + gm.parentBFit.toFixed(3))}
            ${row(this.lang === 'zh' ? '混合后' : 'Blend', gm.blended, gm.mutated ? (this.lang === 'zh' ? '触发变异' : 'Mutated') : (this.lang === 'zh' ? '无变异' : 'Unchanged'))}
            ${row(this.lang === 'zh' ? '子代' : 'Child', gm.child, 'f = ' + gm.childFit.toFixed(3))}
          </div>
          ${
            this.ga4BeatEnabled
              ? `<div class="ga-beat-strip">
                  <span class="ga-beat-pill ${this.gaBeatIndex === 0 ? 'active' : ''}">${this.lang === 'zh' ? '① 评估适应度' : '1. Evaluate'}</span>
                  <span class="ga-beat-pill ${this.gaBeatIndex === 1 ? 'active' : ''}">${this.lang === 'zh' ? '② 适者生存淘汰' : '2. Selection'}</span>
                  <span class="ga-beat-pill ${this.gaBeatIndex === 2 ? 'active' : ''}">${this.lang === 'zh' ? '③ 混合或复制' : '3. Blend or copy'}</span>
                  <span class="ga-beat-pill ${this.gaBeatIndex === 3 ? 'active' : ''}">${this.lang === 'zh' ? '④ 变异判定' : '4. Mutation check'}</span>
                </div>`
              : ''
          }
        `;
      }
    } else if (this.stage === 'gradient-3d' && this.snapGrad) {
      narrationEl.textContent = this.snapGrad.narration[this.lang];
      hud.innerHTML =
        pill(t.iterLabel, String(this.snapGrad.iteration)) +
        this.snapGrad.balls
          .map((b) =>
            pill(
              b.id.toUpperCase(),
              b.loss.toFixed(4),
              b.id === 'adam' ? 'cyan' : b.id === 'sgd' ? 'rose' : b.id === 'momentum' ? 'gold' : 'emerald'
            )
          )
          .join('');
      mech.classList.remove('hidden');
      mech.innerHTML =
        `<span class="mech-tag"><span class="mech-dot" style="background:#f43f5e"></span>SGD</span>` +
        `<span class="mech-tag"><span class="mech-dot" style="background:#f59e0b"></span>Momentum</span>` +
        `<span class="mech-tag"><span class="mech-dot" style="background:#a855f7"></span>RMSProp</span>` +
        `<span class="mech-tag"><span class="mech-dot" style="background:#38bdf8"></span>Adam</span>`;
    } else if (this.stage === 'tsp-2d' && this.tspMapId === 'double-bridge' && this.snapBridge) {
      const sb = this.snapBridge;
      narrationEl.textContent = sb.narration[this.lang];
      hud.innerHTML =
        pill(this.lang === 'zh' ? '短桥蚁流' : 'Short Bridge', `${sb.shortRatio.toFixed(0)}%`, 'cyan') +
        pill(this.lang === 'zh' ? '长桥蚁流' : 'Long Bridge', `${sb.longRatio.toFixed(0)}%`, 'rose') +
        pill('τ Short', sb.tauShort.toFixed(2), 'gold') +
        pill(this.lang === 'zh' ? '已搬方糖' : 'Sugar', String(sb.sugarCollected), 'emerald');
      mech.classList.remove('hidden');
      mech.innerHTML = `<span class="mech-tag"><span class="mech-dot" style="background:#facc15"></span>${this.lang === 'zh' ? '点击短桥可放巨石堵路测试蚁群重路由!' : 'Click Short Bridge to drop a boulder & watch rerouting!'}</span>`;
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
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) * 0.001));
    this.lastFrameTime = now;

    if (this.playing) {
      if (this.stage === 'tsp-2d' && this.tspMapId === 'double-bridge' && this.bridgeSim) {
        // Continuous real-time 60 FPS ant physics for Double-Bridge Experiment
        this.snapBridge = this.bridgeSim.tick(dt * this.speed);
        this.viewTsp.updateBridgeData(this.snapBridge);
        this.bridgeChartTick++;
        if (this.bridgeChartTick % 12 === 0) {
          this.chart.push(
            { iter: Math.round(this.bridgeChartTick / 12), bestA: this.snapBridge.shortRatio, bestB: this.snapBridge.longRatio },
            true
          );
          this.updateHUD();
        }
      } else {
        const baseMs =
          this.stage === 'grid-2d'
            ? 50
            : this.stage === 'gradient-3d'
              ? 135
              : this.stage === 'tsp-2d'
                ? 280
                : this.algoA === 'ga' && this.ga4BeatEnabled
                  ? 560
                  : 250;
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
    }

    // Continuous 60 FPS living bio/physics animation across all 4 stages!
    if (this.stage === 'landscape-3d' || this.stage === 'gradient-3d') {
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
