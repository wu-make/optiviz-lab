export type Language = 'zh' | 'en';

export type StageId = 'landscape-3d' | 'tsp-2d' | 'grid-2d' | 'gradient-3d';

export type ContinuousAlgoId = 'pso' | 'ga' | 'sa' | 'afsa' | 'de' | 'gwo' | 'woa' | 'abc';

export type TspAlgoId = 'aco' | 'ga-tsp' | 'sa-tsp' | 'ts-tsp';

export type GridAlgoId = 'astar' | 'dijkstra' | 'gbfs' | 'rrt-star';

export type GradientAlgoId = 'sgd' | 'momentum' | 'rmsprop' | 'adam';

export type AnyAlgoId = ContinuousAlgoId | TspAlgoId | GridAlgoId | GradientAlgoId;

export type LandscapeId = 'rastrigin' | 'ackley' | 'rosenbrock' | 'sphere' | 'schwefel';

export type GradientSurfaceId = 'ravine' | 'saddle' | 'rosenbrock' | 'beale';

export type TspMapId = 'double-bridge' | 'china22' | 'ring-trap' | 'clusters' | 'random30';

export interface ParamSpec {
  key: string;
  label: Record<Language, string>;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  hint: Record<Language, string>;
}

export interface Agent2D {
  x: number;
  y: number;
  fitness: number;
  vx?: number;
  vy?: number;
  pBestX?: number;
  pBestY?: number;
  pBestFit?: number;
  role?: string; // e.g., 'alpha', 'beta', 'delta', 'omega', 'employed', 'onlooker', 'scout', 'forage', 'swarm', 'follow'
  colorHex?: number;
  trail?: Array<[number, number]>;
}

/** Mechanistic overlay data so users SEE the exact math happening inside each step */
export interface ContinuousOverlay {
  /** PSO 3-vector force diagram on inspected agent 0 */
  psoVectors?: {
    origin: [number, number];
    inertia: [number, number];
    cognitive: [number, number];
    social: [number, number];
  };
  /** SA thermal halo & live Metropolis acceptance state */
  saState?: {
    temperature: number;
    t0: number;
    deltaE: number;
    acceptProb: number;
    accepted: boolean;
    wasWorse: boolean;
    candidate: [number, number];
  };
  /** AFSA perception visual circle & current behavior */
  afsaState?: {
    center: [number, number];
    visualRadius: number;
    stepRadius: number;
    behavior: 'forage' | 'swarm' | 'follow' | 'random';
  };
  /** GWO Alpha / Beta / Delta leadership triangle */
  gwoLeaders?: Array<{ role: 'α' | 'β' | 'δ'; x: number; y: number }>;
  /** DE difference mutation triangle x_r1 + F*(x_r2 - x_r3) */
  deVector?: {
    base: [number, number];
    r2: [number, number];
    r3: [number, number];
    mutant: [number, number];
  };
  /** GA biological parent crossover & DNA chromosome microscope */
  gaMicroscope?: {
    parentA: [number, number];
    parentB: [number, number];
    child: [number, number];
    mutated: boolean;
    parentABits: string;
    parentBBits: string;
    childBits: string;
    cutIndex: number;
    mutatedBitIndex: number; // -1 if no mutation
    parentAFit: number;
    parentBFit: number;
    childFit: number;
    eliminated: Array<[number, number]>;
  };
}

export interface ContinuousStepSnapshot {
  iteration: number;
  nfe: number;
  bestX: number;
  bestY: number;
  bestFitness: number;
  meanFitness: number;
  diversity: number; // 0..100 normalized spatial spread
  agents: Agent2D[];
  overlay: ContinuousOverlay;
  narration: Record<Language, string>;
}

export interface CityNode {
  x: number; // normalized [0.06, 0.94]
  y: number; // normalized [0.08, 0.92]
  name?: string;
}

export interface TspStepSnapshot {
  iteration: number;
  nfe: number;
  bestTour: number[];
  bestLength: number;
  currentTour: number[];
  currentLength: number;
  meanLength: number;
  diversity: number;
  /** NxN normalized pheromone matrix (for ACO glowing trails) */
  pheromone?: number[][];
  /** Individual ant tours from the latest ACO round so real 6-legged ants crawl along them */
  antTours?: number[][];
  /** Live biological chromosome crossover/mutation event for GA-TSP */
  gaTspEvent?: {
    parentA: number[];
    parentB: number[];
    child: number[];
    cutStart: number;
    cutEnd: number;
    mutated: boolean;
    mutA?: number;
    mutB?: number;
  };
  /** Currently locked Tabu edges so padlock icons render directly on forbidden links */
  tabuEdges?: Array<[number, number]>;
  /** Highlighted edges (e.g., 2-opt swapped edges or Tabu edges) */
  highlightEdges?: Array<[number, number]>;
  temperature?: number;
  acceptProb?: number;
  narration: Record<Language, string>;
}

export interface RrtNode {
  x: number;
  y: number;
  parent: number;
  cost: number;
}

export interface GridStepSnapshot {
  iteration: number;
  visitedCount: number;
  openCount: number;
  pathLength: number;
  found: boolean;
  done: boolean;
  /** Grid cells: 0=unvisited, 1=open, 2=closed */
  cellStates?: Uint8Array;
  /** Ordered path in continuous grid coordinates [col+0.5, row+0.5] */
  path: Array<[number, number]>;
  /** RRT* tree nodes */
  rrtNodes?: RrtNode[];
  narration: Record<Language, string>;
}

export interface GradientBallState {
  id: GradientAlgoId;
  x: number;
  y: number;
  loss: number;
  gx: number;
  gy: number;
  colorHex: number;
  colorCss: string;
  trail: Array<[number, number]>;
}

export interface GradientStepSnapshot {
  iteration: number;
  balls: GradientBallState[];
  narration: Record<Language, string>;
}

export interface FailurePreset {
  id: string;
  stage: StageId;
  algo: AnyAlgoId;
  algoB?: AnyAlgoId;
  landscape?: LandscapeId;
  tspMap?: TspMapId;
  gridPreset?: 'u-trap' | 'maze' | 'slalom' | 'random';
  params: Record<string, number>;
  title: Record<Language, string>;
  explanation: Record<Language, string>;
}
