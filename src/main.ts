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

function encodeShareState(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeShareState<T>(raw: string | null): T | undefined {
  if (!raw) return undefined;
  try {
    const normalized = raw.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    return undefined;
  }
}

interface SavedExperiment {
  label: string;
  url: string;
  savedAt: number;
  name?: string;
  state?: Record<string, unknown>;
}

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character] ?? character));
}

interface BenchmarkResult {
  seed: number;
  value: number;
}

interface BenchmarkRun {
  stage: StageId;
  algo: AnyAlgoId;
  metric: string;
  results: BenchmarkResult[];
  mean: number;
  std: number;
  min: number;
  max: number;
  createdAt: number;
}

interface SweepResult {
  value: number;
  mean: number;
  std: number;
}

interface EditSnapshot {
  customBumps: CustomBump[];
  cities: CityNode[];
  gridWorld: GridWorld;
  gradCustomStart?: [number, number];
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
  private bridgeShortBlocked = false;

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
  private playingBeforeRecording = false;
  private noteFontScale = 1;
  private beginnerMode = false;
  private terrainClarity = false;
  private timelineMax = 120;
  private recentExperiments: SavedExperiment[] = [];
  private presentationMode = false;
  private installPrompt: InstallPromptEvent | null = null;
  private completedLessons = new Set<string>();
  private benchmarkRunning = false;
  private stageBenchmarkRunning = false;
  private sweepRunning = false;
  private lastSweepResults: SweepResult[] = [];
  private undoStack: EditSnapshot[] = [];
  private redoStack: EditSnapshot[] = [];
  private benchmarkRuns: BenchmarkRun[] = [];
  private lastBenchmarkResults: BenchmarkResult[] = [];
  private reportNotes = '';
  private highContrast = false;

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
      this.pushEditHistory();
      this.customBumps.push(bump);
      this.view3d.rebuildTerrain(this.landscapeId, this.customBumps);
      this.resetSolvers();
    };
    this.view3d.onGradientStartPicked = (x, y) => {
      this.pushEditHistory();
      this.gradCustomStart = [x, y];
      this.resetSolvers();
    };
    this.viewTsp.onAddCity = (x, y) => {
      this.pushEditHistory();
      this.cities.push({ x, y, name: `C${this.cities.length + 1}` });
      this.resetSolvers();
    };
    this.viewTsp.onRemoveCity = (idx) => {
      this.pushEditHistory();
      this.cities.splice(idx, 1);
      this.resetSolvers();
    };
    this.viewTsp.onToggleBridgeStone = () => {
      if (!this.bridgeSim) return;
      this.bridgeSim.toggleShortBridgeBlock();
      this.bridgeShortBlocked = this.bridgeSim.shortBlocked;
      this.snapBridge = this.bridgeSim.getSnapshot();
      this.syncBridgeStoneBtn();
      this.viewTsp.updateBridgeData(this.snapBridge);
      this.updateHUD();
      this.syncShareUrl();
    };
    this.viewGrid.onWorldEdited = () => {
      this.resetSolvers();
    };
    this.viewGrid.onWorldWillEdit = () => {
      this.pushEditHistory();
    };

    const urlSteps = this.parseUrlQuery();
    this.view3d.setTerrainClarity(this.terrainClarity);
    this.loadHistory();
    this.loadLessonProgress();
    this.loadBenchmarkHistory();
    this.bindUI();
    this.applyLanguage();
    this.syncStageUI();
    this.syncSessionButtons();
    this.resetSolvers();

    if (urlSteps > 0) {
      this.playing = false;
      for (let i = 0; i < urlSteps; i++) {
        this.stepOnce(false);
      }
      this.renderCurrentStage();
      this.updateHUD();
      this.updatePlayButton();
      this.syncTimelineUI();
      this.syncShareUrl();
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
    if (q.get('beginner') === '1') this.beginnerMode = true;
    if (q.get('clarity') === '1') this.terrainClarity = true;
    if (q.get('present') === '1') this.presentationMode = true;
    if (q.get('contrast') === '1') this.highContrast = true;
    else {
      try { this.highContrast = localStorage.getItem('optiviz.highContrast') === '1'; } catch { this.highContrast = false; }
    }
    if (q.get('bridge') === '1') this.bridgeShortBlocked = true;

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
    const encodedParams = decodeShareState<Record<string, unknown>>(q.get('p'));
    if (encodedParams) {
      for (const key of Object.keys(this.paramsA)) {
        const value = Number(encodedParams[key]);
        if (Number.isFinite(value)) this.paramsA[key] = value;
      }
    }

    const encodedBumps = decodeShareState<unknown>(q.get('bumps'));
    if (Array.isArray(encodedBumps)) {
      this.customBumps = encodedBumps.filter((b): b is CustomBump => {
        if (!b || typeof b !== 'object') return false;
        const item = b as Record<string, unknown>;
        return ['x', 'y', 'amplitude', 'sigma'].every((key) => Number.isFinite(Number(item[key])));
      }).map((b) => ({ x: Number(b.x), y: Number(b.y), amplitude: Number(b.amplitude), sigma: Number(b.sigma) }));
    }

    const encodedCities = decodeShareState<unknown>(q.get('cities'));
    if (Array.isArray(encodedCities) && encodedCities.length >= 4) {
      const nextCities = encodedCities.filter((city): city is CityNode => {
        if (!city || typeof city !== 'object') return false;
        const item = city as Record<string, unknown>;
        return Number.isFinite(Number(item.x)) && Number.isFinite(Number(item.y));
      }).map((city) => ({ x: Number(city.x), y: Number(city.y), name: typeof city.name === 'string' ? city.name : undefined }));
      if (nextCities.length >= 4) this.cities = nextCities;
    }

    const encodedWalls = decodeShareState<unknown>(q.get('walls'));
    const encodedStart = decodeShareState<unknown>(q.get('gs'));
    const encodedGoal = decodeShareState<unknown>(q.get('gg'));
    if (Array.isArray(encodedWalls) && encodedWalls.length === this.gridWorld.walls.length) {
      this.gridWorld.walls.set(encodedWalls.map((value) => Number(value) ? 1 : 0));
    }
    if (Array.isArray(encodedStart) && encodedStart.length === 2 && encodedStart.every((v) => Number.isFinite(Number(v)))) {
      this.gridWorld.start = [Math.round(Number(encodedStart[0])), Math.round(Number(encodedStart[1]))];
    }
    if (Array.isArray(encodedGoal) && encodedGoal.length === 2 && encodedGoal.every((v) => Number.isFinite(Number(v)))) {
      this.gridWorld.goal = [Math.round(Number(encodedGoal[0])), Math.round(Number(encodedGoal[1]))];
    }

    const encodedGradStart = decodeShareState<unknown>(q.get('start'));
    if (Array.isArray(encodedGradStart) && encodedGradStart.length === 2 && encodedGradStart.every((v) => Number.isFinite(Number(v)))) {
      this.gradCustomStart = [Number(encodedGradStart[0]), Number(encodedGradStart[1])];
    }
    const stepsParam = Number(q.get('steps'));
    if (Number.isFinite(stepsParam) && stepsParam > 0) this.timelineMax = Math.max(this.timelineMax, Math.min(400, Math.round(stepsParam)));
    return Number.isFinite(stepsParam) && stepsParam > 0 ? Math.min(400, Math.round(stepsParam)) : 0;
  }

  private bindUI(): void {
    const timeline = document.getElementById('timeline-range') as HTMLInputElement;
    timeline.max = String(this.timelineMax);
    timeline.addEventListener('input', () => {
      const output = document.getElementById('timeline-readout');
      if (output) output.textContent = `${Math.round(Number(timeline.value))} / ${this.timelineMax}`;
    });
    timeline.addEventListener('change', () => this.seekTimeline(Number(timeline.value)));

    document.getElementById('btn-shortcuts')!.addEventListener('click', () => {
      const help = document.getElementById('keyboard-help')!;
      help.classList.toggle('hidden');
      this.renderShortcutHelp();
    });
    document.getElementById('btn-undo-edit')!.addEventListener('click', () => this.undoEdit());
    document.getElementById('btn-redo-edit')!.addEventListener('click', () => this.redoEdit());

    document.getElementById('btn-open-report')!.addEventListener('click', () => {
      this.loadReportNote();
      const notes = document.getElementById('report-notes') as HTMLTextAreaElement | null;
      if (notes) notes.value = this.reportNotes;
      this.renderReport();
      document.getElementById('report-modal')!.classList.remove('hidden');
      this.recordCurrentExperiment();
    });
    document.getElementById('btn-close-report')!.addEventListener('click', () => {
      document.getElementById('report-modal')!.classList.add('hidden');
    });
    document.getElementById('report-modal')!.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) document.getElementById('report-modal')!.classList.add('hidden');
    });
    document.getElementById('btn-copy-report')!.addEventListener('click', () => {
      void this.copyReport();
    });
    document.getElementById('btn-download-report')!.addEventListener('click', () => this.downloadReport());
    document.getElementById('btn-download-json')!.addEventListener('click', () => this.downloadJson());

    document.getElementById('btn-presentation')!.addEventListener('click', () => {
      this.presentationMode = !this.presentationMode;
      this.syncPresentationMode();
      this.syncShareUrl();
    });
    document.getElementById('btn-exit-presentation')!.addEventListener('click', () => {
      this.presentationMode = false;
      this.syncPresentationMode();
      this.syncShareUrl();
    });

    document.getElementById('btn-history')!.addEventListener('click', () => {
      const popover = document.getElementById('history-popover')!;
      popover.classList.toggle('hidden');
      this.renderHistoryPopover();
    });
    document.getElementById('import-history-input')!.addEventListener('change', (event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (!file) return;
      void file.text().then((text) => {
        try {
          this.importHistory(JSON.parse(text));
        } catch {
          window.alert(TEXT[this.lang].historyImportError);
        }
        (event.target as HTMLInputElement).value = '';
      });
    });

    document.getElementById('btn-open-lessons')!.addEventListener('click', () => {
      this.renderLessons();
      document.getElementById('lessons-modal')!.classList.remove('hidden');
    });
    document.getElementById('btn-close-lessons')!.addEventListener('click', () => {
      document.getElementById('lessons-modal')!.classList.add('hidden');
    });
    document.getElementById('lessons-modal')!.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) document.getElementById('lessons-modal')!.classList.add('hidden');
    });
    document.getElementById('btn-open-benchmark')!.addEventListener('click', () => {
      document.getElementById('benchmark-modal')!.classList.remove('hidden');
      this.renderSweepControls();
      this.renderBenchmarkEmpty();
    });
    document.getElementById('btn-close-benchmark')!.addEventListener('click', () => {
      document.getElementById('benchmark-modal')!.classList.add('hidden');
    });
    document.getElementById('benchmark-modal')!.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) document.getElementById('benchmark-modal')!.classList.add('hidden');
    });
    document.getElementById('btn-run-benchmark')!.addEventListener('click', () => {
      void this.runBenchmark();
    });
    document.getElementById('btn-run-stage-benchmark')!.addEventListener('click', () => {
      void this.runStageBenchmark();
    });
    document.getElementById('btn-run-sweep')!.addEventListener('click', () => {
      void this.runParameterSweep();
    });
    document.getElementById('btn-export-sweep')!.addEventListener('click', () => this.downloadSweepCsv());
    document.getElementById('btn-export-benchmark')!.addEventListener('click', () => this.downloadBenchmarkCsv());
    document.getElementById('report-notes')!.addEventListener('input', (event) => {
      this.reportNotes = (event.target as HTMLTextAreaElement).value;
      this.persistReportNote();
    });

    document.getElementById('btn-toggle-contrast')!.addEventListener('click', () => {
      this.highContrast = !this.highContrast;
      this.persistContrast();
      this.syncContrastMode();
      this.syncShareUrl();
    });
    document.getElementById('btn-save-session')!.addEventListener('click', () => this.saveSession());
    document.getElementById('btn-restore-session')!.addEventListener('click', () => this.restoreSession());
    document.getElementById('btn-import-json')!.addEventListener('click', () => {
      (document.getElementById('import-json-input') as HTMLInputElement).click();
    });
    document.getElementById('import-json-input')!.addEventListener('change', (event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (!file) return;
      void file.text().then((text) => {
        try {
          this.applyImportedState(JSON.parse(text));
        } catch {
          window.alert(TEXT[this.lang].importJsonError);
        }
        (event.target as HTMLInputElement).value = '';
      });
    });
    document.getElementById('btn-install-app')!.addEventListener('click', () => {
      void this.installApp();
    });
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      this.installPrompt = event as InstallPromptEvent;
      document.getElementById('btn-install-app')?.classList.remove('hidden');
    });
    window.addEventListener('appinstalled', () => {
      this.installPrompt = null;
      document.getElementById('btn-install-app')?.classList.add('hidden');
    });

    window.addEventListener('keydown', (event) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      if (target?.tagName === 'BUTTON' && event.key === ' ') return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) this.redoEdit(); else this.undoEdit();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        this.redoEdit();
        return;
      }
      if (event.key === '?' || (event.key === '/' && event.shiftKey)) {
        event.preventDefault();
        const help = document.getElementById('keyboard-help')!;
        help.classList.toggle('hidden');
        this.renderShortcutHelp();
        return;
      }
      if (event.key === ' ') {
        event.preventDefault();
        this.playing = !this.playing;
        this.updatePlayButton();
        this.syncShareUrl();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        this.playing = false;
        this.updatePlayButton();
        this.stepOnce(true);
        this.syncShareUrl();
      } else if (event.key.toLowerCase() === 'r') {
        event.preventDefault();
        this.resetSolvers();
      } else if (event.key.toLowerCase() === 'b') {
        event.preventDefault();
        this.beginnerMode = !this.beginnerMode;
        this.syncBeginnerMode();
        this.syncShareUrl();
      } else if (event.key.toLowerCase() === 'l') {
        event.preventDefault();
        this.lang = this.lang === 'zh' ? 'en' : 'zh';
        this.applyLanguage();
        this.syncStageUI();
        this.syncBridgeStoneBtn();
        this.renderCurrentStage();
        this.updateHUD();
        this.updatePlayButton();
        this.renderShortcutHelp();
        this.syncShareUrl();
      } else if (event.key.toLowerCase() === 'p') {
        event.preventDefault();
        this.presentationMode = !this.presentationMode;
        this.syncPresentationMode();
        this.syncShareUrl();
      }
    });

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
      this.syncShareUrl();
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
        if (this.tspMapId !== 'double-bridge') this.bridgeShortBlocked = false;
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
      this.syncShareUrl();
    });

    document.getElementById('btn-beginner-mode')!.addEventListener('click', () => {
      this.beginnerMode = !this.beginnerMode;
      this.syncBeginnerMode();
      this.syncShareUrl();
    });

    document.getElementById('btn-share-experiment')!.addEventListener('click', () => {
      void this.copyShareUrl();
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
      this.playingBeforeRecording = this.playing;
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
          this.playing = this.playingBeforeRecording;
          this.updatePlayButton();
          this.syncShareUrl();
        }
      );
      if (!ok) {
        this.playing = this.playingBeforeRecording;
        this.updatePlayButton();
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

    document.getElementById('btn-toggle-3d-clarity')!.addEventListener('click', () => {
      this.terrainClarity = !this.terrainClarity;
      this.view3d.setTerrainClarity(this.terrainClarity);
      this.syncStageUI();
      this.syncShareUrl();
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
      this.syncShareUrl();
    });

    document.getElementById('btn-step')!.addEventListener('click', () => {
      this.playing = false;
      this.updatePlayButton();
      this.stepOnce(true);
      this.syncShareUrl();
    });

    document.getElementById('btn-seek-back-50')!.addEventListener('click', () => this.seekBy(-50));
    document.getElementById('btn-seek-back-10')!.addEventListener('click', () => this.seekBy(-10));
    document.getElementById('btn-seek-forward-10')!.addEventListener('click', () => this.seekBy(10));
    document.getElementById('btn-seek-forward-50')!.addEventListener('click', () => this.seekBy(50));
    document.getElementById('btn-seek-latest')!.addEventListener('click', () => this.seekLatest());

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
    if (nextStage !== 'tsp-2d') this.bridgeShortBlocked = false;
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
    const clarityBtn = document.getElementById('btn-toggle-3d-clarity') as HTMLButtonElement;
    clarityBtn.classList.toggle('hidden', !is3d);
    clarityBtn.classList.toggle('active-toggle', this.terrainClarity);
    clarityBtn.textContent = this.terrainClarity ? TEXT[this.lang].clarityModeOn : TEXT[this.lang].clarityMode;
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
    this.syncBeginnerMode();
    this.syncPresentationMode();
    this.syncContrastMode();
    this.syncEditHistoryUI();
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
    if (!document.getElementById('lessons-modal')?.classList.contains('hidden')) this.renderLessons();
  }

  private applyLanguage(): void {
    const dict = TEXT[this.lang];
    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n!;
      if (dict[key]) el.textContent = dict[key];
    });
    document.querySelectorAll<HTMLElement>('[data-i18n-placeholder]').forEach((el) => {
      const key = el.dataset.i18nPlaceholder!;
      if (dict[key]) el.setAttribute('placeholder', dict[key]);
    });
    document.getElementById('btn-lang')!.textContent = this.lang === 'zh' ? 'EN' : '中文';
    this.renderChartLegend();
  }

  private syncBeginnerMode(): void {
    const app = document.getElementById('app');
    const btn = document.getElementById('btn-beginner-mode') as HTMLButtonElement | null;
    if (!app || !btn) return;
    app.classList.toggle('beginner-mode', this.beginnerMode);
    btn.classList.toggle('active-toggle', this.beginnerMode);
    btn.textContent = this.beginnerMode ? TEXT[this.lang].exitBeginnerMode : TEXT[this.lang].beginnerMode;
    this.renderBeginnerGuide();
  }

  private syncPresentationMode(): void {
    const app = document.getElementById('app');
    const button = document.getElementById('btn-presentation') as HTMLButtonElement | null;
    const exit = document.getElementById('presentation-exit');
    if (!app || !button || !exit) return;
    app.classList.toggle('presentation-mode', this.presentationMode);
    button.classList.toggle('active-toggle', this.presentationMode);
    button.textContent = this.presentationMode ? TEXT[this.lang].exitPresentation : TEXT[this.lang].presentationMode;
    exit.classList.toggle('hidden', !this.presentationMode);
  }

  private syncContrastMode(): void {
    const app = document.getElementById('app');
    const button = document.getElementById('btn-toggle-contrast') as HTMLButtonElement | null;
    if (!app || !button) return;
    app.classList.toggle('high-contrast', this.highContrast);
    button.classList.toggle('active-toggle', this.highContrast);
    button.textContent = this.highContrast ? TEXT[this.lang].exitContrastMode : TEXT[this.lang].contrastMode;
  }

  private captureEditState(): EditSnapshot {
    return {
      customBumps: this.customBumps.map((bump) => ({ ...bump })),
      cities: this.cities.map((city) => ({ ...city })),
      gridWorld: {
        cols: this.gridWorld.cols,
        rows: this.gridWorld.rows,
        walls: new Uint8Array(this.gridWorld.walls),
        start: [...this.gridWorld.start],
        goal: [...this.gridWorld.goal],
      },
      gradCustomStart: this.gradCustomStart ? [...this.gradCustomStart] : undefined,
    };
  }

  private pushEditHistory(): void {
    this.undoStack.push(this.captureEditState());
    if (this.undoStack.length > 30) this.undoStack.shift();
    this.redoStack = [];
    this.syncEditHistoryUI();
  }

  private restoreEditState(snapshot: EditSnapshot): void {
    this.customBumps = snapshot.customBumps.map((bump) => ({ ...bump }));
    this.cities = snapshot.cities.map((city) => ({ ...city }));
    this.gridWorld = {
      cols: snapshot.gridWorld.cols,
      rows: snapshot.gridWorld.rows,
      walls: new Uint8Array(snapshot.gridWorld.walls),
      start: [...snapshot.gridWorld.start],
      goal: [...snapshot.gridWorld.goal],
    };
    this.gradCustomStart = snapshot.gradCustomStart ? [...snapshot.gradCustomStart] : undefined;
    if (this.stage === 'landscape-3d') this.view3d.rebuildTerrain(this.landscapeId, this.customBumps);
    if (this.stage === 'gradient-3d') this.view3d.rebuildGradientSurface(this.gradSurfaceId);
    this.resetSolvers();
    this.syncStageUI();
    this.syncEditHistoryUI();
  }

  private undoEdit(): void {
    const previous = this.undoStack.pop();
    if (!previous) return;
    this.redoStack.push(this.captureEditState());
    this.restoreEditState(previous);
  }

  private redoEdit(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(this.captureEditState());
    this.restoreEditState(next);
  }

  private syncEditHistoryUI(): void {
    const undo = document.getElementById('btn-undo-edit') as HTMLButtonElement | null;
    const redo = document.getElementById('btn-redo-edit') as HTMLButtonElement | null;
    if (undo) undo.disabled = this.undoStack.length === 0;
    if (redo) redo.disabled = this.redoStack.length === 0;
  }

  private renderBeginnerGuide(): void {
    const guide = document.getElementById('beginner-guide');
    if (!guide) return;
    if (!this.beginnerMode) {
      guide.classList.add('hidden');
      guide.innerHTML = '';
      return;
    }
    const steps = this.lang === 'zh'
      ? ['先看画面中的实体和颜色', '点击“单步 +1”，观察它们怎样移动', '调一个参数，再对比下一步的结果']
      : ['Identify the actors and colors in the scene', 'Click “Step +1” and watch one update', 'Change one parameter and compare the next step'];
    guide.classList.remove('hidden');
    guide.innerHTML = `
      <div class="beginner-guide-head"><strong>${this.lang === 'zh' ? '新手模式' : 'Beginner mode'}</strong><button id="btn-guide-close" aria-label="Close">×</button></div>
      <p>${this.lang === 'zh' ? '把一次实验拆成三个容易观察的小动作。' : 'Turn one experiment into three easy-to-follow actions.'}</p>
      <ol>${steps.map((step) => `<li>${step}</li>`).join('')}</ol>
      <button class="beginner-guide-step" id="btn-guide-step">${this.lang === 'zh' ? '现在走一步' : 'Take one step now'}</button>
    `;
    document.getElementById('btn-guide-close')?.addEventListener('click', () => {
      this.beginnerMode = false;
      this.syncBeginnerMode();
      this.syncShareUrl();
    });
    document.getElementById('btn-guide-step')?.addEventListener('click', () => {
      this.playing = false;
      this.updatePlayButton();
      this.stepOnce(true);
    });
  }

  private currentIteration(): number {
    if (this.stage === 'landscape-3d') return this.snapContA?.iteration ?? 0;
    if (this.stage === 'tsp-2d' && this.tspMapId === 'double-bridge') return this.snapBridge?.iteration ?? 0;
    if (this.stage === 'tsp-2d') return this.snapTspA?.iteration ?? 0;
    if (this.stage === 'grid-2d') return this.snapGridA?.iteration ?? 0;
    return this.snapGrad?.iteration ?? 0;
  }

  private syncTimelineUI(): void {
    const input = document.getElementById('timeline-range') as HTMLInputElement | null;
    const output = document.getElementById('timeline-readout');
    if (!input || !output) return;
    const iteration = this.currentIteration();
    if (iteration > this.timelineMax) this.timelineMax = Math.min(400, iteration);
    input.max = String(this.timelineMax);
    const current = Math.min(this.timelineMax, iteration);
    input.value = String(current);
    output.textContent = `${current} / ${this.timelineMax}`;
  }

  private seekTimeline(target: number): void {
    const stepTarget = Math.max(0, Math.min(this.timelineMax, Math.round(target)));
    this.playing = false;
    this.updatePlayButton();
    this.resetSolvers();
    for (let i = 0; i < stepTarget; i++) this.stepOnce(false, false);
    this.renderCurrentStage();
    this.updateHUD();
    this.syncTimelineUI();
    this.syncShareUrl();
  }

  private seekBy(delta: number): void {
    const current = Math.min(this.timelineMax, this.currentIteration());
    const target = Math.max(0, Math.min(400, current + delta));
    if (target > this.timelineMax) this.timelineMax = target;
    this.seekTimeline(target);
  }

  private seekLatest(): void {
    const latest = Math.min(400, this.currentIteration());
    this.timelineMax = Math.max(this.timelineMax, latest);
    this.seekTimeline(latest);
  }

  private renderShortcutHelp(): void {
    const help = document.getElementById('keyboard-help');
    if (!help || help.classList.contains('hidden')) return;
    help.innerHTML = `<strong>${TEXT[this.lang].shortcutsTitle}</strong><span>${TEXT[this.lang].shortcutsBody}</span>`;
  }

  private stageLabel(): string {
    const keys: Record<StageId, string> = {
      'landscape-3d': 'stage3d',
      'tsp-2d': 'stageTsp',
      'grid-2d': 'stageGrid',
      'gradient-3d': 'stageGrad',
    };
    return TEXT[this.lang][keys[this.stage]];
  }

  private reportMetrics(): string[] {
    if (this.stage === 'landscape-3d' && this.snapContA) {
      return [
        `${TEXT[this.lang].bestFit}: ${this.snapContA.bestFitness.toFixed(6)}`,
        `${TEXT[this.lang].meanFit}: ${this.snapContA.meanFitness.toFixed(6)}`,
        `${TEXT[this.lang].diversity}: ${this.snapContA.diversity.toFixed(2)}%`,
        `${TEXT[this.lang].nfeLabel}: ${this.snapContA.nfe}`,
      ];
    }
    if (this.stage === 'tsp-2d' && this.tspMapId === 'double-bridge' && this.snapBridge) {
      return [
        `${this.lang === 'zh' ? '短桥蚁流' : 'Short bridge traffic'}: ${this.snapBridge.shortRatio.toFixed(2)}%`,
        `${this.lang === 'zh' ? '长桥蚁流' : 'Long bridge traffic'}: ${this.snapBridge.longRatio.toFixed(2)}%`,
        `τ short: ${this.snapBridge.tauShort.toFixed(4)}`,
        `${this.lang === 'zh' ? '已搬方糖' : 'Sugar delivered'}: ${this.snapBridge.sugarCollected}`,
      ];
    }
    if (this.stage === 'tsp-2d' && this.snapTspA) {
      return [
        `${this.lang === 'zh' ? '最短路线' : 'Best route'}: ${this.snapTspA.bestLength.toFixed(6)}`,
        `${this.lang === 'zh' ? '当前路线' : 'Current route'}: ${this.snapTspA.currentLength.toFixed(6)}`,
        `${this.lang === 'zh' ? '平均路线' : 'Mean route'}: ${this.snapTspA.meanLength.toFixed(6)}`,
        `${this.lang === 'zh' ? '城市数' : 'Cities'}: ${this.cities.length}`,
      ];
    }
    if (this.stage === 'grid-2d' && this.snapGridA) {
      return [
        `${TEXT[this.lang].visitedLabel}: ${this.snapGridA.visitedCount}`,
        `Open: ${this.snapGridA.openCount}`,
        `${TEXT[this.lang].pathLenLabel}: ${this.snapGridA.found ? this.snapGridA.pathLength.toFixed(4) : '--'}`,
        `${this.lang === 'zh' ? '是否找到' : 'Found'}: ${this.snapGridA.found ? 'yes' : 'no'}`,
      ];
    }
    if (this.snapGrad) {
      return this.snapGrad.balls.map((ball) => `${ball.id.toUpperCase()} loss: ${ball.loss.toFixed(6)}`);
    }
    return [];
  }

  private currentNarration(): string {
    if (this.stage === 'landscape-3d') return this.snapContA?.narration[this.lang] ?? '';
    if (this.stage === 'tsp-2d' && this.tspMapId === 'double-bridge') return this.snapBridge?.narration[this.lang] ?? '';
    if (this.stage === 'tsp-2d') return this.snapTspA?.narration[this.lang] ?? '';
    if (this.stage === 'grid-2d') return this.snapGridA?.narration[this.lang] ?? '';
    return this.snapGrad?.narration[this.lang] ?? '';
  }

  private renderReport(): void {
    const params = ALGO_SPECS[this.algoA].params
      .map((spec) => `- ${spec.label[this.lang]}: ${this.paramsA[spec.key] ?? spec.defaultValue}`)
      .join('\n');
    const report = [
      `# OptiViz-Lab ${this.lang === 'zh' ? '实验报告' : 'Experiment Report'}`,
      '',
      `- ${this.lang === 'zh' ? '生成时间' : 'Generated'}: ${new Date().toISOString()}`,
      `- ${this.lang === 'zh' ? '舞台' : 'Stage'}: ${this.stageLabel()}`,
      `- ${this.lang === 'zh' ? '主算法' : 'Algorithm'}: ${ALGO_SPECS[this.algoA].name[this.lang]}`,
      `- ${this.lang === 'zh' ? '场景' : 'Problem'}: ${this.stage === 'landscape-3d' ? this.landscapeId : this.stage === 'tsp-2d' ? this.tspMapId : this.stage === 'grid-2d' ? this.gridPresetId : this.gradSurfaceId}`,
      `- Seed: ${this.seed}`,
      `- ${this.lang === 'zh' ? '回放步骤' : 'Replay step'}: ${this.currentIteration()}`,
      '',
      `## ${this.lang === 'zh' ? '参数' : 'Parameters'}`,
      params || `- ${TEXT[this.lang].noParams}`,
      '',
      `## ${this.lang === 'zh' ? '当前指标' : 'Current metrics'}`,
      this.reportMetrics().map((line) => `- ${line}`).join('\n'),
      '',
      `## ${this.lang === 'zh' ? '公式与当前操作' : 'Formula and current operation'}`,
      `- ${this.lang === 'zh' ? '公式' : 'Formula'}: ${ALGO_SPECS[this.algoA].formulaLatex}`,
      `- ${this.lang === 'zh' ? '操作' : 'Operation'}: ${document.getElementById('formula-operation')?.textContent ?? ''}`,
      `- ${this.lang === 'zh' ? '解说' : 'Narration'}: ${this.currentNarration()}`,
      '',
      `## ${this.lang === 'zh' ? '实验备注' : 'Experiment notes'}`,
      this.reportNotes || (this.lang === 'zh' ? '暂无备注' : 'No notes yet'),
      '',
      `## ${this.lang === 'zh' ? '复现链接' : 'Replay link'}`,
      this.buildShareUrl(),
    ].join('\n');
    document.getElementById('report-output')!.textContent = report;
  }

  private async copyReport(): Promise<void> {
    const report = document.getElementById('report-output')?.textContent ?? '';
    try {
      await navigator.clipboard.writeText(report);
    } catch {
      const area = document.createElement('textarea');
      area.value = report;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    const btn = document.getElementById('btn-copy-report');
    if (!btn) return;
    const previous = btn.textContent;
    btn.textContent = TEXT[this.lang].reportCopied;
    setTimeout(() => (btn.textContent = previous ?? TEXT[this.lang].copyReport), 1500);
  }

  private downloadReport(): void {
    const report = document.getElementById('report-output')?.textContent ?? '';
    const blob = new Blob([report], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `optiviz_${this.stage}_${this.algoA}_step${this.currentIteration()}_seed${this.seed}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private buildExperimentState(): Record<string, unknown> {
    const problem = this.stage === 'landscape-3d'
      ? this.landscapeId
      : this.stage === 'tsp-2d'
        ? this.tspMapId
        : this.stage === 'grid-2d'
          ? this.gridPresetId
          : this.gradSurfaceId;
    return {
      schema: 'optiviz-lab-experiment-v1',
      generatedAt: new Date().toISOString(),
      stage: this.stage,
      stageLabel: this.stageLabel(),
      algorithm: this.algoA,
      algorithmLabel: ALGO_SPECS[this.algoA].name[this.lang],
      opponent: this.arenaMode ? this.algoB : null,
      arenaMode: this.arenaMode,
      problem,
      seed: this.seed,
      language: this.lang,
      currentStep: this.currentIteration(),
      params: { ...this.paramsA },
      customBumps: this.customBumps.map((bump) => ({ ...bump })),
      cities: this.cities.map((city) => ({ ...city })),
      grid: this.stage === 'grid-2d'
        ? { cols: this.gridWorld.cols, rows: this.gridWorld.rows, walls: Array.from(this.gridWorld.walls), start: this.gridWorld.start, goal: this.gridWorld.goal }
        : null,
      gradientStart: this.gradCustomStart ?? null,
      terrainClarity: this.terrainClarity,
      beginnerMode: this.beginnerMode,
      presentationMode: this.presentationMode,
      highContrast: this.highContrast,
      bridgeShortBlocked: this.bridgeShortBlocked,
      ga4BeatEnabled: this.ga4BeatEnabled,
      speed: this.speed,
      metrics: this.reportMetrics(),
      formula: ALGO_SPECS[this.algoA].formulaLatex,
      currentOperation: document.getElementById('formula-operation')?.textContent ?? '',
      narration: this.currentNarration(),
      notes: this.reportNotes,
      replayUrl: this.buildShareUrl(),
    };
  }

  private downloadJson(): void {
    const json = JSON.stringify(this.buildExperimentState(), null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `optiviz_${this.stage}_${this.algoA}_step${this.currentIteration()}_seed${this.seed}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private saveSession(): void {
    try {
      localStorage.setItem('optiviz.session.v1', JSON.stringify(this.buildExperimentState()));
      this.syncSessionButtons();
    } catch {
      window.alert(TEXT[this.lang].importJsonError);
    }
  }

  private restoreSession(): void {
    try {
      const raw = localStorage.getItem('optiviz.session.v1');
      if (!raw) return;
      this.applyImportedState(JSON.parse(raw));
    } catch {
      window.alert(TEXT[this.lang].importJsonError);
    }
  }

  private syncSessionButtons(): void {
    const restore = document.getElementById('btn-restore-session');
    if (!restore) return;
    let hasSession = false;
    try { hasSession = Boolean(localStorage.getItem('optiviz.session.v1')); } catch { hasSession = false; }
    restore.classList.toggle('hidden', !hasSession);
  }

  private applyImportedState(raw: unknown): void {
    if (!raw || typeof raw !== 'object') throw new Error('invalid state');
    const state = raw as Record<string, unknown>;
    if (state.schema && state.schema !== 'optiviz-lab-experiment-v1') throw new Error('unsupported state schema');
    const stage = state.stage as StageId;
    const algorithm = state.algorithm as AnyAlgoId;
    if (!STAGE_ALGOS[stage] || !ALGO_SPECS[algorithm] || ALGO_SPECS[algorithm].stage !== stage) throw new Error('invalid stage or algorithm');
    if (state.language === 'zh' || state.language === 'en') this.lang = state.language;
    this.stage = stage;
    this.algoA = algorithm;
    const opponent = state.opponent as AnyAlgoId | null;
    this.algoB = opponent && ALGO_SPECS[opponent]?.stage === stage ? opponent : STAGE_ALGOS[stage][1] ?? STAGE_ALGOS[stage][0];
    this.arenaMode = Boolean(state.arenaMode);
    this.seed = Math.max(1, Math.round(Number(state.seed) || 42));
    this.paramsA = defaultParamsFor(this.algoA);
    if (state.params && typeof state.params === 'object') {
      for (const key of Object.keys(this.paramsA)) {
        const value = Number((state.params as Record<string, unknown>)[key]);
        if (Number.isFinite(value)) this.paramsA[key] = value;
      }
    }
    this.beginnerMode = Boolean(state.beginnerMode);
    this.presentationMode = Boolean(state.presentationMode);
    this.terrainClarity = Boolean(state.terrainClarity);
    this.highContrast = Boolean(state.highContrast);
    this.bridgeShortBlocked = Boolean(state.bridgeShortBlocked);
    this.ga4BeatEnabled = Boolean(state.ga4BeatEnabled);
    const importedSpeed = Number(state.speed);
    if (Number.isFinite(importedSpeed)) this.speed = Math.min(16, Math.max(0.25, importedSpeed));
    const importedNotes = typeof state.notes === 'string' ? state.notes : '';
    const problem = String(state.problem ?? '');
    this.landscapeId = 'rastrigin';
    this.tspMapId = 'china22';
    this.gridPresetId = 'u-trap';
    this.gradSurfaceId = 'ravine';
    this.customBumps = [];
    this.cities = generateTspMap('china22', this.seed);
    this.gridWorld = createGridPreset('u-trap', 38, 24, this.seed);
    this.gradCustomStart = undefined;
    if (stage === 'landscape-3d' && LANDSCAPES[problem as LandscapeId]) this.landscapeId = problem as LandscapeId;
    if (stage === 'tsp-2d' && ['double-bridge', 'china22', 'ring-trap', 'clusters', 'random30'].includes(problem)) {
      this.tspMapId = problem as TspMapId;
      if (this.tspMapId !== 'double-bridge') this.cities = generateTspMap(this.tspMapId, this.seed);
    }
    if (stage === 'grid-2d' && ['u-trap', 'maze', 'slalom', 'random'].includes(problem)) this.gridPresetId = problem as GridPresetId;
    if (stage === 'grid-2d') this.gridWorld = createGridPreset(this.gridPresetId, 38, 24, this.seed);
    if (stage === 'gradient-3d' && GRADIENT_SURFACES[problem as GradientSurfaceId]) this.gradSurfaceId = problem as GradientSurfaceId;
    if (Array.isArray(state.customBumps)) {
      this.customBumps = state.customBumps.filter((bump): bump is CustomBump => {
        if (!bump || typeof bump !== 'object') return false;
        const item = bump as Record<string, unknown>;
        return ['x', 'y', 'amplitude', 'sigma'].every((key) => Number.isFinite(Number(item[key])));
      }).map((bump) => ({
        x: Number(bump.x),
        y: Number(bump.y),
        amplitude: Number(bump.amplitude),
        sigma: Number(bump.sigma),
      }));
    }
    if (Array.isArray(state.cities) && state.cities.length >= 4) {
      const importedCities = state.cities.filter((city): city is CityNode => {
        if (!city || typeof city !== 'object') return false;
        const item = city as Record<string, unknown>;
        return Number.isFinite(Number(item.x)) && Number.isFinite(Number(item.y));
      }).map((city) => ({ x: Number(city.x), y: Number(city.y), name: typeof city.name === 'string' ? city.name : undefined }));
      if (importedCities.length >= 4) this.cities = importedCities;
    }
    const grid = state.grid as Record<string, unknown> | null;
    if (grid && Array.isArray(grid.walls) && Number(grid.cols) > 0 && Number(grid.rows) > 0) {
      const cols = Math.round(Number(grid.cols));
      const rows = Math.round(Number(grid.rows));
      const walls = new Uint8Array(grid.walls.map((value) => Number(value) ? 1 : 0));
      if (walls.length === cols * rows) {
        const start = Array.isArray(grid.start) && grid.start.length === 2
          ? [Math.round(Number(grid.start[0])), Math.round(Number(grid.start[1]))] as [number, number]
          : this.gridWorld.start;
        const goal = Array.isArray(grid.goal) && grid.goal.length === 2
          ? [Math.round(Number(grid.goal[0])), Math.round(Number(grid.goal[1]))] as [number, number]
          : this.gridWorld.goal;
        this.gridWorld = { cols, rows, walls, start, goal };
      }
    }
    if (Array.isArray(state.gradientStart) && state.gradientStart.length === 2 && state.gradientStart.every((value) => Number.isFinite(Number(value)))) {
      this.gradCustomStart = [Number(state.gradientStart[0]), Number(state.gradientStart[1])];
    }
    this.reportNotes = importedNotes;
    this.persistReportNote();
    const replaySteps = Math.min(400, Math.max(0, Math.round(Number(state.currentStep) || 0)));
    this.timelineMax = Math.max(this.timelineMax, replaySteps);
    this.playing = false;
    this.applyLanguage();
    this.syncStageUI();
    document.querySelectorAll<HTMLButtonElement>('.speed-pill').forEach((button) => {
      button.classList.toggle('active', Number(button.dataset.speed) === this.speed);
    });
    this.resetSolvers();
    for (let i = 0; i < replaySteps; i++) this.stepOnce(false, false);
    this.renderCurrentStage();
    this.updateHUD();
    this.updatePlayButton();
    this.syncTimelineUI();
    this.syncSessionButtons();
    this.syncShareUrl();
  }

  private normalizeHistory(raw: unknown): SavedExperiment[] {
    if (!Array.isArray(raw)) return [];
    return raw.filter((item): item is Record<string, unknown> => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
      const candidate = item as Record<string, unknown>;
      return typeof candidate.label === 'string' && typeof candidate.url === 'string' && Number.isFinite(Number(candidate.savedAt)) &&
        (candidate.state === undefined || Boolean(candidate.state && typeof candidate.state === 'object' && !Array.isArray(candidate.state)));
    }).map((item) => ({
      label: String(item.label).slice(0, 180),
      url: String(item.url),
      savedAt: Number(item.savedAt),
      name: typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 80) : undefined,
      state: item.state && typeof item.state === 'object' && !Array.isArray(item.state)
        ? item.state as Record<string, unknown>
        : undefined,
    })).slice(0, 5);
  }

  private loadHistory(): void {
    try {
      const raw = localStorage.getItem('optiviz.recentExperiments.v1');
      this.recentExperiments = this.normalizeHistory(raw ? JSON.parse(raw) : []);
    } catch {
      this.recentExperiments = [];
    }
  }

  private persistHistory(): void {
    try {
      localStorage.setItem('optiviz.recentExperiments.v1', JSON.stringify(this.recentExperiments));
    } catch {
      // Private browsing can disable local storage. The current session still works.
    }
  }

  private recordCurrentExperiment(name = ''): void {
    this.loadReportNote();
    const state = this.buildExperimentState();
    const url = String(state.replayUrl ?? this.buildShareUrl());
    const label = `${ALGO_SPECS[this.algoA].shortName} · ${this.stageLabel()} · ${TEXT[this.lang].historyStep} ${this.currentIteration()}`;
    const previous = this.recentExperiments.find((item) => item.url === url);
    const customName = name.trim().slice(0, 80) || previous?.name;
    this.recentExperiments = [{ label, url, savedAt: Date.now(), name: customName, state }, ...this.recentExperiments.filter((item) => item.url !== url)].slice(0, 5);
    this.persistHistory();
    this.renderHistoryPopover();
  }

  private exportHistory(): void {
    const archive = JSON.stringify({ schema: 'optiviz-lab-history-v1', generatedAt: new Date().toISOString(), experiments: this.recentExperiments }, null, 2);
    const blob = new Blob([archive], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `optiviz_history_${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private importHistory(raw: unknown): void {
    const archive = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    const source = archive?.schema === 'optiviz-lab-history-v1' ? archive.experiments : raw;
    const imported = this.normalizeHistory(source);
    if (!imported.length) throw new Error('invalid history archive');
    const merged: SavedExperiment[] = [];
    const seen = new Set<string>();
    for (const item of [...imported, ...this.recentExperiments]) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      merged.push(item);
      if (merged.length === 5) break;
    }
    this.recentExperiments = merged;
    this.persistHistory();
    this.renderHistoryPopover();
  }

  private renderHistoryPopover(): void {
    const popover = document.getElementById('history-popover');
    if (!popover || popover.classList.contains('hidden')) return;
    const rows = this.recentExperiments.length
      ? this.recentExperiments.map((item, index) => `
          <div class="history-item-row">
            <button class="history-item" data-history-index="${index}">
              ${item.name ? `<strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.label)}</span>` : escapeHtml(item.label)}
            </button>
            <button class="history-delete" data-history-delete="${index}" aria-label="${escapeHtml(TEXT[this.lang].historyDelete)}">×</button>
          </div>
        `).join('')
      : `<div class="history-empty">${TEXT[this.lang].historyEmpty}</div>`;
    popover.innerHTML = `
      <div class="history-head"><strong>${TEXT[this.lang].historyTitle}</strong><div class="history-tools"><button class="history-tool" id="btn-export-history">${TEXT[this.lang].historyExport}</button><button class="history-tool" id="btn-import-history">${TEXT[this.lang].historyImport}</button><button class="history-clear" id="btn-clear-history">${TEXT[this.lang].clearHistory}</button></div></div>
      <div class="history-save-row"><input id="history-name-input" class="history-name-input" maxlength="80" placeholder="${escapeHtml(TEXT[this.lang].historyNamePlaceholder)}" /><button class="history-save" id="btn-save-history">＋ ${TEXT[this.lang].saveHistory}</button></div>
      <div class="history-list">${rows}</div>
    `;
    document.getElementById('btn-save-history')?.addEventListener('click', () => {
      const input = document.getElementById('history-name-input') as HTMLInputElement | null;
      this.recordCurrentExperiment(input?.value ?? '');
    });
    document.getElementById('btn-export-history')?.addEventListener('click', () => this.exportHistory());
    document.getElementById('btn-import-history')?.addEventListener('click', () => {
      (document.getElementById('import-history-input') as HTMLInputElement).click();
    });
    document.getElementById('btn-clear-history')?.addEventListener('click', () => {
      this.recentExperiments = [];
      this.persistHistory();
      this.renderHistoryPopover();
    });
    popover.querySelectorAll<HTMLButtonElement>('[data-history-delete]').forEach((button) => {
      button.addEventListener('click', () => {
        const index = Number(button.dataset.historyDelete);
        if (!Number.isInteger(index) || !this.recentExperiments[index]) return;
        this.recentExperiments.splice(index, 1);
        this.persistHistory();
        this.renderHistoryPopover();
      });
    });
    popover.querySelectorAll<HTMLButtonElement>('[data-history-index]').forEach((button) => {
      button.addEventListener('click', () => {
        const item = this.recentExperiments[Number(button.dataset.historyIndex)];
        if (!item) return;
        if (item.state) {
          try {
            this.applyImportedState(item.state);
            popover.classList.add('hidden');
            return;
          } catch {
            // Fall back to the share URL for older or damaged snapshots.
          }
        }
        window.location.href = item.url;
      });
    });
  }

  private renderLessons(): void {
    const root = document.getElementById('lesson-list');
    if (!root) return;
    const base = window.location.pathname;
    const lessons = [
      {
        index: '01',
        title: this.lang === 'zh' ? '蚂蚁双桥：正反馈与改道' : 'Ant double bridge: feedback and rerouting',
        goal: this.lang === 'zh' ? '观察真实蚂蚁在短桥与长桥之间形成偏好，再用巨石测试重路由。' : 'Watch ants form a bridge preference, then block it and observe rerouting.',
        url: `${base}?lab=ants&lang=${this.lang}`,
      },
      {
        index: '02',
        title: this.lang === 'zh' ? '遗传与伪装：选择、交叉、突变' : 'Evolution and camouflage: selection, crossover, mutation',
        goal: this.lang === 'zh' ? '从蛾子的亲代基因看到环境选择如何改变下一代。' : 'See how environmental selection changes the next generation of moths.',
        url: `${base}?lab=moths&lang=${this.lang}`,
      },
      {
        index: '03',
        title: this.lang === 'zh' ? 'GA 3D：实数基因的混合' : 'GA 3D: blending real-valued genes',
        goal: this.lang === 'zh' ? '把生物学叙事和连续函数优化的交叉、变异逐项对应起来。' : 'Map biological crossover and mutation to continuous optimization.',
        url: `${base}?stage=landscape-3d&algo=ga&landscape=rastrigin&ga4beat=1&lang=${this.lang}`,
      },
      {
        index: '04',
        title: this.lang === 'zh' ? 'A* 与 Dijkstra：启发式是否值得' : 'A* vs Dijkstra: why use a heuristic',
        goal: this.lang === 'zh' ? '在同一张 U 型地图上比较最短路径和节点展开数量。' : 'Compare shortest paths and expanded nodes on the same U-trap map.',
        url: `${base}?stage=grid-2d&algo=astar&algoB=dijkstra&arena=1&grid=u-trap&lang=${this.lang}`,
      },
      {
        index: '05',
        title: this.lang === 'zh' ? '梯度滚球：Adam 的自适应步长' : 'Gradient race: Adam adapts its step',
        goal: this.lang === 'zh' ? '在同一损失曲面上观察 SGD、Momentum、RMSProp 和 Adam 的差异。' : 'Compare SGD, Momentum, RMSProp and Adam on one loss surface.',
        url: `${base}?stage=gradient-3d&algo=adam&surface=ravine&lang=${this.lang}`,
      },
    ];
    const progress = document.getElementById('lesson-progress');
    if (progress) progress.textContent = `${this.completedLessons.size} / ${lessons.length}`;
    root.innerHTML = lessons.map((lesson) => `
      <article class="lesson-card ${this.completedLessons.has(lesson.index) ? 'completed' : ''}">
        <span class="lesson-index">${lesson.index}</span>
        <div class="lesson-copy"><strong>${lesson.title}</strong><p><b>${TEXT[this.lang].lessonGoal}</b> · ${lesson.goal}</p></div>
        <div class="lesson-actions"><button class="lesson-done" data-lesson-done="${lesson.index}">${this.completedLessons.has(lesson.index) ? '✓ ' : ''}${this.completedLessons.has(lesson.index) ? TEXT[this.lang].lessonDone : TEXT[this.lang].lessonTodo}</button><a class="lesson-open" data-lesson-open="${lesson.index}" href="${lesson.url}">${TEXT[this.lang].lessonOpen}</a></div>
      </article>
    `).join('');
    root.querySelectorAll<HTMLButtonElement>('[data-lesson-done]').forEach((button) => {
      button.addEventListener('click', () => {
        this.toggleLesson(button.dataset.lessonDone ?? '');
      });
    });
    root.querySelectorAll<HTMLAnchorElement>('[data-lesson-open]').forEach((anchor) => {
      anchor.addEventListener('click', () => {
        this.completedLessons.add(anchor.dataset.lessonOpen ?? '');
        this.persistLessonProgress();
      });
    });
  }

  private loadLessonProgress(): void {
    try {
      const raw = localStorage.getItem('optiviz.completedLessons.v1');
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) this.completedLessons = new Set(parsed.filter((value): value is string => typeof value === 'string'));
    } catch {
      this.completedLessons = new Set();
    }
  }

  private persistLessonProgress(): void {
    try {
      localStorage.setItem('optiviz.completedLessons.v1', JSON.stringify([...this.completedLessons]));
    } catch {
      // Local progress is optional in private browsing.
    }
  }

  private toggleLesson(id: string): void {
    if (this.completedLessons.has(id)) this.completedLessons.delete(id);
    else this.completedLessons.add(id);
    this.persistLessonProgress();
    this.renderLessons();
  }

  private benchmarkMetricName(): string {
    if (this.stage === 'landscape-3d') return this.lang === 'zh' ? '60 步后的最优适应度' : 'Best fitness after 60 steps';
    if (this.stage === 'tsp-2d' && this.tspMapId === 'double-bridge') return this.lang === 'zh' ? '60 步后的短桥蚁流占比' : 'Short-bridge traffic after 60 steps';
    if (this.stage === 'tsp-2d') return this.lang === 'zh' ? '60 步后的最短路线' : 'Best route after 60 steps';
    if (this.stage === 'grid-2d') return this.lang === 'zh' ? '找到路径时的路径长度' : 'Path length when found';
    return this.lang === 'zh' ? '60 步后的损失' : 'Loss after 60 steps';
  }

  private benchmarkOne(seed: number, algoId: AnyAlgoId = this.algoA, paramsOverride: Record<string, number> = this.paramsA): number {
    const steps = 60;
    if (this.stage === 'landscape-3d') {
      const optimizer = new ContinuousOptimizer(algoId as ContinuousAlgoId, this.landscapeId, paramsOverride, seed, this.customBumps);
      let snap = optimizer.getSnapshot();
      for (let i = 0; i < steps; i++) snap = optimizer.step();
      return snap.bestFitness;
    }
    if (this.stage === 'tsp-2d' && this.tspMapId === 'double-bridge') {
      const sim = new DoubleBridgeSimulation(paramsOverride, seed);
      if (this.bridgeShortBlocked) sim.toggleShortBridgeBlock();
      let snap = sim.getSnapshot();
      for (let i = 0; i < steps; i++) snap = sim.tick(0.35);
      return snap.shortRatio;
    }
    if (this.stage === 'tsp-2d') {
      const optimizer = new TspOptimizer(algoId as TspAlgoId, this.cities, paramsOverride, seed);
      let snap = optimizer.getSnapshot();
      for (let i = 0; i < steps; i++) snap = optimizer.step();
      return snap.bestLength;
    }
    if (this.stage === 'grid-2d') {
      const world: GridWorld = {
        cols: this.gridWorld.cols,
        rows: this.gridWorld.rows,
        walls: new Uint8Array(this.gridWorld.walls),
        start: [...this.gridWorld.start],
        goal: [...this.gridWorld.goal],
      };
      const pathfinder = new GridPathfinder(algoId as GridAlgoId, world, paramsOverride, seed);
      let snap = pathfinder.getSnapshot();
      for (let i = 0; i < 120 && !snap.done; i++) snap = pathfinder.step(algoId === 'rrt-star' ? 6 : 4);
      return snap.found ? snap.pathLength : snap.visitedCount;
    }
    const engine = new GradientRaceEngine(this.gradSurfaceId, ['sgd', 'momentum', 'rmsprop', 'adam'], paramsOverride, this.gradCustomStart);
    let snap = engine.getSnapshot();
    for (let i = 0; i < steps; i++) snap = engine.step();
    return snap.balls.find((ball) => ball.id === algoId)?.loss ?? snap.balls.find((ball) => ball.id === 'adam')?.loss ?? 0;
  }

  private renderBenchmarkEmpty(): void {
    const status = document.getElementById('benchmark-status');
    const rows = document.getElementById('benchmark-rows');
    const summary = document.getElementById('benchmark-summary');
    const comparison = document.getElementById('benchmark-comparison');
    const sweep = document.getElementById('sweep-rows');
    if (status) status.textContent = TEXT[this.lang].benchmarkIntro;
    if (rows) rows.innerHTML = '';
    if (summary) summary.innerHTML = '';
    if (comparison) comparison.innerHTML = '';
    if (sweep) sweep.innerHTML = '';
    this.renderBenchmarkHistory();
  }

  private renderSweepControls(): void {
    const select = document.getElementById('sweep-param-select') as HTMLSelectElement | null;
    if (!select) return;
    select.innerHTML = ALGO_SPECS[this.algoA].params.map((param) => `<option value="${param.key}">${param.label[this.lang]}</option>`).join('');
  }

  private async runParameterSweep(): Promise<void> {
    if (this.sweepRunning || this.benchmarkRunning || this.stageBenchmarkRunning) return;
    const select = document.getElementById('sweep-param-select') as HTMLSelectElement | null;
    const key = select?.value;
    const spec = ALGO_SPECS[this.algoA].params.find((param) => param.key === key);
    if (!spec) return;
    this.sweepRunning = true;
    const button = document.getElementById('btn-run-sweep') as HTMLButtonElement | null;
    const status = document.getElementById('benchmark-status');
    const rows = document.getElementById('sweep-rows');
    if (button) button.disabled = true;
    if (status) status.textContent = TEXT[this.lang].sweepRunning;
    if (rows) rows.innerHTML = '';
    const values = Array.from({ length: 5 }, (_, index) => {
      const raw = spec.min + ((spec.max - spec.min) * index) / 4;
      const stepped = Math.round(raw / spec.step) * spec.step;
      return Math.max(spec.min, Math.min(spec.max, Number(stepped.toFixed(6))));
    });
    const results: SweepResult[] = [];
    for (const value of values) {
      const runs: number[] = [];
      for (let offset = 0; offset < 3; offset++) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        const seed = ((this.seed - 1 + offset) % 99999) + 1;
        runs.push(this.benchmarkOne(seed, this.algoA, { ...this.paramsA, [spec.key]: value }));
      }
      const mean = runs.reduce((sum, run) => sum + run, 0) / runs.length;
      const variance = runs.reduce((sum, run) => sum + (run - mean) ** 2, 0) / runs.length;
      results.push({ value, mean, std: Math.sqrt(variance) });
    }
    this.lastSweepResults = results;
    if (rows) rows.innerHTML = results.map((result) => `<tr><td>${result.value}</td><td>${result.mean.toFixed(6)} <small>± ${result.std.toFixed(6)}</small></td></tr>`).join('');
    if (status) status.textContent = `${TEXT[this.lang].sweepParameter} · ${spec.label[this.lang]}`;
    if (button) button.disabled = false;
    this.sweepRunning = false;
  }

  private downloadSweepCsv(): void {
    if (!this.lastSweepResults.length) return;
    const key = (document.getElementById('sweep-param-select') as HTMLSelectElement | null)?.value ?? 'parameter';
    const lines = ['parameter,value,mean,std', ...this.lastSweepResults.map((result) => `${key},${result.value},${result.mean},${result.std}`)];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `optiviz_sweep_${this.stage}_${this.algoA}_${key}_seed${this.seed}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private async runBenchmark(): Promise<void> {
    if (this.benchmarkRunning) return;
    this.benchmarkRunning = true;
    const button = document.getElementById('btn-run-benchmark') as HTMLButtonElement | null;
    const status = document.getElementById('benchmark-status');
    if (button) button.disabled = true;
    if (status) status.textContent = TEXT[this.lang].benchmarkRunning;
    const results: BenchmarkResult[] = [];
    for (let i = 0; i < 5; i++) {
      const nextSeed = ((this.seed - 1 + i) % 99999) + 1;
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      results.push({ seed: nextSeed, value: this.benchmarkOne(nextSeed) });
    }
    const values = results.map((result) => result.value);
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
    const std = Math.sqrt(variance);
    const min = Math.min(...values);
    const max = Math.max(...values);
    this.lastBenchmarkResults = results;
    this.benchmarkRuns = [{ stage: this.stage, algo: this.algoA, metric: this.benchmarkMetricName(), results, mean, std, min, max, createdAt: Date.now() }, ...this.benchmarkRuns].slice(0, 8);
    this.persistBenchmarkHistory();
    const format = (value: number) => value.toFixed(6);
    const rows = document.getElementById('benchmark-rows');
    const summary = document.getElementById('benchmark-summary');
    if (rows) rows.innerHTML = results.map((result) => `<tr><td>${result.seed}</td><td>${format(result.value)}</td></tr>`).join('');
    if (summary) summary.innerHTML = `<div><span>${TEXT[this.lang].benchmarkMetric}</span><strong>${this.benchmarkMetricName()}</strong></div><div><span>${TEXT[this.lang].benchmarkMean}</span><strong>${format(mean)}</strong></div><div><span>${TEXT[this.lang].benchmarkStd}</span><strong>${format(std)}</strong></div><div><span>${TEXT[this.lang].benchmarkRange}</span><strong>${format(min)} – ${format(max)}</strong></div>`;
    if (status) status.textContent = `${TEXT[this.lang].benchmarkMetric} · ${this.algoA.toUpperCase()}`;
    this.renderBenchmarkHistory();
    if (button) button.disabled = false;
    this.benchmarkRunning = false;
  }

  private async runStageBenchmark(): Promise<void> {
    if (this.stageBenchmarkRunning || this.benchmarkRunning) return;
    this.stageBenchmarkRunning = true;
    const button = document.getElementById('btn-run-stage-benchmark') as HTMLButtonElement | null;
    const status = document.getElementById('benchmark-status');
    const comparison = document.getElementById('benchmark-comparison');
    if (button) button.disabled = true;
    if (status) status.textContent = TEXT[this.lang].stageBenchmarkRunning;
    if (comparison) comparison.innerHTML = '';
    const rows: Array<{ algo: AnyAlgoId; mean: number; std: number }> = [];
    const seeds = [0, 1, 2].map((offset) => ((this.seed - 1 + offset) % 99999) + 1);
    for (const algoId of STAGE_ALGOS[this.stage]) {
      const values: number[] = [];
      for (const seed of seeds) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        values.push(this.benchmarkOne(seed, algoId));
      }
      const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
      const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
      rows.push({ algo: algoId, mean, std: Math.sqrt(variance) });
    }
    if (comparison) comparison.innerHTML = rows.map((row) => `<tr><td>${ALGO_SPECS[row.algo].shortName}</td><td>${row.mean.toFixed(6)}</td><td>${row.std.toFixed(6)}</td></tr>`).join('');
    if (status) status.textContent = `${TEXT[this.lang].benchmarkAlgorithm} · ${this.stageLabel()}`;
    if (button) button.disabled = false;
    this.stageBenchmarkRunning = false;
  }

  private renderBenchmarkHistory(): void {
    const root = document.getElementById('benchmark-history');
    if (!root) return;
    if (!this.benchmarkRuns.length) {
      root.innerHTML = `<strong>${TEXT[this.lang].benchmarkHistory}</strong><span>${TEXT[this.lang].benchmarkNoHistory}</span>`;
      return;
    }
    root.innerHTML = `<strong>${TEXT[this.lang].benchmarkHistory}</strong>${this.benchmarkRuns.slice(0, 5).map((run) => `<div><span>${run.algo.toUpperCase()} · ${run.metric}</span><b>μ ${run.mean.toFixed(4)} · σ ${run.std.toFixed(4)}</b></div>`).join('')}`;
  }

  private loadBenchmarkHistory(): void {
    try {
      const raw = localStorage.getItem('optiviz.benchmarkRuns.v1');
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) this.benchmarkRuns = parsed.filter((run): run is BenchmarkRun => run && typeof run.stage === 'string' && typeof run.algo === 'string' && Array.isArray(run.results)).slice(0, 8);
    } catch {
      this.benchmarkRuns = [];
    }
  }

  private persistBenchmarkHistory(): void {
    try {
      localStorage.setItem('optiviz.benchmarkRuns.v1', JSON.stringify(this.benchmarkRuns));
    } catch {
      // Benchmark history is optional in private browsing.
    }
  }

  private downloadBenchmarkCsv(): void {
    if (!this.lastBenchmarkResults.length) return;
    const lines = ['stage,algorithm,metric,seed,value', ...this.lastBenchmarkResults.map((result) => `${this.stage},${this.algoA},"${this.benchmarkMetricName().replace(/"/g, '""')}",${result.seed},${result.value}`)];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `optiviz_benchmark_${this.stage}_${this.algoA}_seed${this.seed}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private reportNoteKey(): string {
    const problem = this.stage === 'landscape-3d' ? this.landscapeId : this.stage === 'tsp-2d' ? this.tspMapId : this.stage === 'grid-2d' ? this.gridPresetId : this.gradSurfaceId;
    return `optiviz.note.v1.${this.stage}.${this.algoA}.${problem}.${this.seed}`;
  }

  private loadReportNote(): void {
    try { this.reportNotes = localStorage.getItem(this.reportNoteKey()) ?? ''; } catch { this.reportNotes = ''; }
  }

  private persistReportNote(): void {
    try { localStorage.setItem(this.reportNoteKey(), this.reportNotes); } catch { /* optional local note */ }
  }

  private persistContrast(): void {
    try { localStorage.setItem('optiviz.highContrast', this.highContrast ? '1' : '0'); } catch { /* optional preference */ }
  }

  private async installApp(): Promise<void> {
    if (!this.installPrompt) return;
    await this.installPrompt.prompt();
    await this.installPrompt.userChoice;
    this.installPrompt = null;
    document.getElementById('btn-install-app')?.classList.add('hidden');
  }

  private buildShareUrl(): string {
    const url = new URL(window.location.href);
    url.search = '';
    const q = url.searchParams;
    q.set('stage', this.stage);
    q.set('algo', this.algoA);
    q.set('algoB', this.algoB);
    q.set('lang', this.lang);
    q.set('seed', String(this.seed));
    q.set('p', encodeShareState(this.paramsA));
    const currentStep = this.currentIteration();
    if (currentStep > 0) q.set('steps', String(currentStep));
    if (this.arenaMode) q.set('arena', '1');
    if (!this.playing) q.set('paused', '1');
    if (this.beginnerMode) q.set('beginner', '1');
    if (this.terrainClarity) q.set('clarity', '1');
    if (this.presentationMode) q.set('present', '1');
    if (this.highContrast) q.set('contrast', '1');
    if (this.ga4BeatEnabled) q.set('ga4beat', '1');

    if (this.stage === 'landscape-3d') {
      q.set('landscape', this.landscapeId);
      if (this.customBumps.length) q.set('bumps', encodeShareState(this.customBumps));
    } else if (this.stage === 'tsp-2d') {
      q.set('tspMap', this.tspMapId);
      if (this.tspMapId !== 'double-bridge') q.set('cities', encodeShareState(this.cities));
      if (this.bridgeShortBlocked) q.set('bridge', '1');
    } else if (this.stage === 'grid-2d') {
      q.set('grid', this.gridPresetId);
      q.set('walls', encodeShareState(Array.from(this.gridWorld.walls)));
      q.set('gs', encodeShareState(this.gridWorld.start));
      q.set('gg', encodeShareState(this.gridWorld.goal));
    } else {
      q.set('surface', this.gradSurfaceId);
      if (this.gradCustomStart) q.set('start', encodeShareState(this.gradCustomStart));
    }
    return url.toString();
  }

  private syncShareUrl(): void {
    try {
      window.history.replaceState(null, '', this.buildShareUrl());
    } catch {
      // History is unavailable in some embedded previews. The copy button still works.
    }
  }

  private async copyShareUrl(): Promise<void> {
    const shareUrl = this.buildShareUrl();
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const area = document.createElement('textarea');
      area.value = shareUrl;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    const btn = document.getElementById('btn-share-experiment');
    if (!btn) return;
    const previous = btn.textContent;
    btn.textContent = TEXT[this.lang].shareCopied;
    setTimeout(() => {
      btn.textContent = previous ?? TEXT[this.lang].shareExperiment;
    }, 1500);
  }

  private updateDynamicFormula(): void {
    const formulaEl = document.getElementById('card-formula');
    const operationEl = document.getElementById('formula-operation');
    if (!formulaEl || !operationEl) return;
    let formula = ALGO_SPECS[this.algoA].formulaLatex;
    let operation = '';
    if (this.stage === 'landscape-3d' && this.snapContA) {
      const ov = this.snapContA.overlay;
      if (ov.gaMicroscope) {
        const gm = ov.gaMicroscope;
        formula = gm.alpha === null
          ? String.raw`x_{child}=x_{p1}+\mathcal{N}(0,\sigma^2)\cdot\mathbb{I}_{p_m}`
          : gm.mutated
            ? String.raw`x_{blend}=\alpha x_{p1}+(1-\alpha)x_{p2},\quad x_{child}=x_{blend}+\mathcal{N}(0,\sigma^2)`
            : String.raw`x_{child}=\alpha x_{p1}+(1-\alpha)x_{p2}`;
        operation = this.lang === 'zh'
          ? `本步：${gm.alpha === null ? '复制亲代 P1' : `α=${gm.alpha.toFixed(3)} 混合亲代`}${gm.mutated ? '，触发高斯变异' : '，未触发变异'}`
          : `This step: ${gm.alpha === null ? 'copy parent P1' : `blend with α=${gm.alpha.toFixed(3)}`}${gm.mutated ? ', Gaussian mutation fired' : ', no mutation'}`;
      } else if (ov.saState) {
        const st = ov.saState;
        formula = String.raw`P(accept)=\min(1,e^{-\Delta E/T})= ${(st.acceptProb).toFixed(3)}`;
        operation = this.lang === 'zh'
          ? `${st.wasWorse ? '候选点更差' : '候选点更优'}，${st.accepted ? '接受' : '拒绝'}这一步`
          : `${st.wasWorse ? 'candidate is worse' : 'candidate is better'}, ${st.accepted ? 'accepted' : 'rejected'}`;
      } else if (ov.psoVectors) {
        operation = this.lang === 'zh' ? '本步由蓝色惯性、绿色 pBest、金色 gBest 三股力合成速度' : 'Velocity combines blue inertia, green pBest and gold gBest';
      } else if (ov.afsaState) {
        formula = String.raw`x_{t+1}=x_t+rand\cdot Step\cdot\frac{x_{target}-x_t}{\|x_{target}-x_t\|}`;
        operation = this.lang === 'zh' ? `0 号鱼本步行为：${ov.afsaState.behavior}` : `Fish #0 behavior: ${ov.afsaState.behavior}`;
      } else if (ov.deVector) {
        formula = String.raw`v=x_{r1}+F(x_{r2}-x_{r3}),\quad u=\operatorname{cross}(x,v)`;
        operation = this.lang === 'zh' ? '洋红差分向量生成试验个体，随后与原个体择优' : 'Difference vector creates a trial, then greedy selection keeps the fitter point';
      } else if (ov.gwoLeaders) {
        formula = String.raw`X_{t+1}=\frac{X_1(\alpha)+X_2(\beta)+X_3(\delta)}{3}`;
        operation = this.lang === 'zh' ? 'α、β、δ 三头狼本步共同收缩包围' : 'The α, β and δ leaders tighten the encirclement';
      }
      if (!operation) {
        operation = this.lang === 'zh'
          ? `${ALGO_SPECS[this.algoA].shortName} 第 ${this.snapContA.iteration} 步：群体根据当前适应度更新位置`
          : `${ALGO_SPECS[this.algoA].shortName} step ${this.snapContA.iteration}: agents update positions from current fitness`;
      }
    } else if (this.stage === 'tsp-2d' && this.tspMapId === 'double-bridge' && this.snapBridge) {
      formula = String.raw`p_i=\frac{(\tau_i+0.25)^\alpha}{\sum_j(\tau_j+0.25)^\alpha}`;
      operation = this.lang === 'zh'
        ? `第 ${this.snapBridge.iteration} 轮：${this.snapBridge.shortBlocked ? '短桥被堵，蚁流改走长桥' : '成功往返强化更快的桥段'}`
        : `Round ${this.snapBridge.iteration}: ${this.snapBridge.shortBlocked ? 'short bridge blocked, traffic reroutes' : 'successful trips reinforce the faster bridge'}`;
    } else if (this.stage === 'tsp-2d' && this.snapTspA) {
      const s = this.snapTspA;
      if (this.tspMapId === 'double-bridge') {
        formula = String.raw`p_i=\frac{(\tau_i+0.25)^\alpha}{\sum_j(\tau_j+0.25)^\alpha}`;
        operation = this.lang === 'zh' ? `第 ${s.iteration} 轮：成功往返的桥段获得更多信息素` : `Round ${s.iteration}: successful round trips reinforce their bridge`;
      } else if (this.algoA === 'aco') {
        formula = String.raw`p_{ij}=\frac{\tau_{ij}^{\alpha}\eta_{ij}^{\beta}}{\sum_k\tau_{ik}^{\alpha}\eta_{ik}^{\beta}}`;
        operation = this.lang === 'zh' ? `第 ${s.iteration} 轮：蚂蚁按信息素与距离概率选下一座城市` : `Round ${s.iteration}: ants choose the next city from pheromone and distance`; 
      } else if (this.algoA === 'ga-tsp' && s.gaTspEvent) {
        const e = s.gaTspEvent;
        formula = String.raw`child=OX(parent_A,parent_B),\quad mutation=2\text{-}opt`;
        operation = this.lang === 'zh' ? `顺序交叉区间 ${e.cutStart + 1}–${e.cutEnd + 1}${e.mutated ? '，并触发 2-opt 变异' : ''}` : `OX segment ${e.cutStart + 1}–${e.cutEnd + 1}${e.mutated ? ', then 2-opt mutation' : ''}`;
      } else if (this.algoA === 'sa-tsp') {
        const p = s.acceptProb ?? 0;
        formula = String.raw`P(accept)=\min(1,e^{-\Delta L/T})=${p.toFixed(3)}`;
        operation = this.lang === 'zh' ? `T=${(s.temperature ?? 0).toFixed(2)}，${p > 0.5 ? '仍保留跳出局部路线的机会' : '更偏向保留短路线'}` : `T=${(s.temperature ?? 0).toFixed(2)}, ${p > 0.5 ? 'still allows uphill escapes' : 'mostly keeps shorter tours'}`;
      } else {
        formula = String.raw`L_{next}=\min(L_{candidate},L_{best\ allowed})`;
        operation = this.lang === 'zh' ? `禁忌边数量：${s.tabuEdges?.length ?? 0}` : `Tabu edges: ${s.tabuEdges?.length ?? 0}`;
      }
    } else if (this.stage === 'grid-2d' && this.snapGridA) {
      formula = this.algoA === 'astar'
        ? String.raw`f(n)=g(n)+h(n)`
        : this.algoA === 'dijkstra'
          ? String.raw`g(v)=\min_{u\in N(v)}[g(u)+w(u,v)]`
          : this.algoA === 'gbfs'
            ? String.raw`priority(n)=h(n)`
            : String.raw`x_{new}=x_{rand}+\lambda\frac{x_{goal}-x_{rand}}{\|x_{goal}-x_{rand}\|}`;
      operation = this.lang === 'zh'
        ? (this.snapGridA.found ? `本步已找到路径，长度 ${this.snapGridA.pathLength.toFixed(1)}` : `本步已展开 ${this.snapGridA.visitedCount} 个节点`)
        : (this.snapGridA.found ? `Path found, length ${this.snapGridA.pathLength.toFixed(1)}` : `${this.snapGridA.visitedCount} nodes expanded`);
    } else if (this.stage === 'gradient-3d' && this.snapGrad) {
      const gradientFormula: Record<GradientAlgoId, string> = {
        sgd: String.raw`\theta_{t+1}=\theta_t-\eta\nabla L`,
        momentum: String.raw`v_t=\mu v_{t-1}-\eta\nabla L,\quad\theta_{t+1}=\theta_t+v_t`,
        rmsprop: String.raw`v_t=\rho v_{t-1}+(1-\rho)g_t^2,\quad\theta_{t+1}=\theta_t-\frac{\eta g_t}{\sqrt{v_t}+\epsilon}`,
        adam: String.raw`m_t=\beta_1m_{t-1}+(1-\beta_1)g_t,\quad\theta_{t+1}=\theta_t-\eta\frac{\hat m_t}{\sqrt{\hat v_t}+\epsilon}`,
      };
      formula = gradientFormula[this.algoA as GradientAlgoId] ?? ALGO_SPECS[this.algoA].formulaLatex;
      operation = this.lang === 'zh' ? `四个球已完成第 ${this.snapGrad.iteration} 次同场更新` : `All four balls completed update ${this.snapGrad.iteration}`;
    }
    renderLatex(formulaEl, formula);
    operationEl.textContent = operation;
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
      input.setAttribute('aria-label', p.label[this.lang]);
      input.setAttribute('aria-valuetext', valSpan.textContent);
      input.addEventListener('input', () => {
        const v = Number(input.value);
        this.paramsA[p.key] = v;
        valSpan.textContent = Number.isInteger(p.step) ? String(Math.round(v)) : v.toFixed(p.step < 0.01 ? 3 : 2);
        input.setAttribute('aria-valuetext', valSpan.textContent);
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
    const formulaOperation = document.getElementById('formula-operation');
    if (formulaOperation) formulaOperation.textContent = '';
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
      if (this.bridgeShortBlocked) this.bridgeSim.toggleShortBridgeBlock();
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
    this.syncTimelineUI();
    this.syncShareUrl();
  }

  private stepOnce(render = true, syncTimeline = true): void {
    if (this.stage === 'landscape-3d' && this.contA) {
      // GA 4-Beat Story Mode: step through Evaluate -> Selection -> Crossover -> Mutation before advancing generation!
      if (this.algoA === 'ga' && this.ga4BeatEnabled && render) {
        this.gaBeatIndex = this.snapContA?.iteration ? (this.gaBeatIndex + 1) % 4 : 0;
        if (this.gaBeatIndex !== 0 && this.snapContA && this.snapContA.iteration > 0) {
          this.renderCurrentStage();
          this.updateHUD();
          this.syncTimelineUI();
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
    if (syncTimeline) this.syncTimelineUI();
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
    this.updateDynamicFormula();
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
