import { ContinuousOptimizer } from '../src/core/continuousAlgos';
import { TspOptimizer, generateTspMap } from '../src/core/tspAlgos';
import { DoubleBridgeSimulation } from '../src/core/doubleBridge';
import { GridPathfinder, createGridPreset } from '../src/core/gridAlgos';
import { GradientRaceEngine } from '../src/core/gradientAlgos';
import { generateRunnableCode } from '../src/core/codeExporter';
import { ALGO_SPECS, FAILURE_PRESETS } from '../src/i18n';
import type { AnyAlgoId, ContinuousAlgoId, GridAlgoId, TspAlgoId } from '../src/types';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function defaults(id: AnyAlgoId): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of ALGO_SPECS[id].params) out[p.key] = p.defaultValue;
  return out;
}

console.log('=== 1. Verifying 8 Continuous Algorithms (Convergence + Determinism) ===');
const contIds: ContinuousAlgoId[] = ['pso', 'ga', 'sa', 'afsa', 'de', 'gwo', 'woa', 'abc'];
for (const id of contIds) {
  const params = defaults(id);
  const steps = id === 'sa' ? 180 : 60;

  // Test Sphere convergence
  const optS1 = new ContinuousOptimizer(id, 'sphere', params, 42);
  const initSphere = optS1.getSnapshot().bestFitness;
  for (let i = 0; i < steps; i++) optS1.step();
  const finalSphere = optS1.getSnapshot().bestFitness;

  // Determinism check (same seed => exact same final fitness)
  const optS2 = new ContinuousOptimizer(id, 'sphere', params, 42);
  for (let i = 0; i < steps; i++) optS2.step();
  assert(
    Math.abs(finalSphere - optS2.getSnapshot().bestFitness) < 1e-12,
    `${id} determinism failed on sphere`
  );
  assert(
    finalSphere < initSphere && finalSphere < 1.5,
    `${id} failed to converge on sphere: init=${initSphere.toFixed(4)} final=${finalSphere.toFixed(4)}`
  );

  // Test Rastrigin improvement
  const optR = new ContinuousOptimizer(id, 'rastrigin', params, 77);
  const initRast = optR.getSnapshot().bestFitness;
  for (let i = 0; i < steps; i++) optR.step();
  const finalRast = optR.getSnapshot().bestFitness;
  assert(
    finalRast <= initRast,
    `${id} regressed on rastrigin: init=${initRast.toFixed(4)} final=${finalRast.toFixed(4)}`
  );

  console.log(
    `  [PASS] ${id.toUpperCase().padEnd(5)} | Sphere: ${initSphere.toFixed(3)} -> ${finalSphere.toFixed(5)} | Rastrigin: ${initRast.toFixed(2)} -> ${finalRast.toFixed(3)}`
  );
}

console.log('\n=== 2. Verifying 4 TSP Algorithms on China 22 Cities ===');
const cities = generateTspMap('china22', 42);
const tspIds: TspAlgoId[] = ['aco', 'ga-tsp', 'sa-tsp', 'ts-tsp'];
for (const id of tspIds) {
  const opt = new TspOptimizer(id, cities, defaults(id), 42);
  const initL = opt.getSnapshot().bestLength;
  for (let i = 0; i < 80; i++) opt.step();
  const finalSnap = opt.getSnapshot();
  assert(finalSnap.bestTour.length === cities.length, `${id} invalid tour length`);
  assert(new Set(finalSnap.bestTour).size === cities.length, `${id} duplicate city in tour`);
  assert(
    finalSnap.bestLength < initL * 0.72,
    `${id} insufficient TSP improvement: ${initL.toFixed(3)} -> ${finalSnap.bestLength.toFixed(3)}`
  );
  console.log(
    `  [PASS] ${id.toUpperCase().padEnd(7)} | China22: ${initL.toFixed(3)} -> ${finalSnap.bestLength.toFixed(3)} (NFE=${finalSnap.nfe})`
  );
}

console.log('\n=== 3. Verifying 4 Grid Pathfinding Algorithms on U-Trap ===');
const world = createGridPreset('u-trap', 38, 24, 42);
const gridIds: GridAlgoId[] = ['astar', 'dijkstra', 'gbfs', 'rrt-star'];
const gridResults: Record<string, { visited: number; len: number }> = {};

for (const id of gridIds) {
  const pf = new GridPathfinder(id, world, defaults(id), 42);
  let snap = pf.getSnapshot();
  for (let i = 0; i < 400 && !snap.done; i++) {
    snap = pf.step(6);
  }
  assert(snap.found, `${id} failed to find a path on u-trap`);
  assert(snap.path.length >= 2, `${id} path empty`);
  // Verify every waypoint avoids walls
  for (const [cx, cy] of snap.path) {
    const c = Math.floor(cx);
    const r = Math.floor(cy);
    assert(world.walls[r * world.cols + c] === 0, `${id} path collided with wall at (${c},${r})`);
  }
  gridResults[id] = { visited: snap.visitedCount, len: snap.pathLength };
  console.log(
    `  [PASS] ${id.toUpperCase().padEnd(8)} | Found path L=${snap.pathLength.toFixed(2)}, Expanded=${snap.visitedCount}`
  );
}

// Verify mathematical optimality invariants:
assert(
  Math.abs(gridResults.astar.len - gridResults.dijkstra.len) < 1e-4,
  `A* (${gridResults.astar.len}) should match Dijkstra optimal length (${gridResults.dijkstra.len})`
);
assert(
  gridResults.astar.visited < gridResults.dijkstra.visited,
  `A* (${gridResults.astar.visited}) should expand strictly fewer nodes than Dijkstra (${gridResults.dijkstra.visited})`
);
console.log(
  `  [PASS] Optimality invariant: A* matches Dijkstra (L=${gridResults.astar.len.toFixed(2)}) with ${((1 - gridResults.astar.visited / gridResults.dijkstra.visited) * 100).toFixed(1)}% fewer node expansions!`
);

console.log('\n=== 4. Verifying Stage 4 Deep Learning Gradient Optimizers (SGD/Momentum/RMSProp/Adam) ===');
const gradEngine = new GradientRaceEngine('ravine', ['sgd', 'momentum', 'rmsprop', 'adam'], {
  lr: 0.24,
  beta1: 0.88,
  beta2: 0.96,
});
const initLoss = gradEngine.getSnapshot().balls[0].loss;
for (let i = 0; i < 80; i++) gradEngine.step();
const gradSnap = gradEngine.getSnapshot();
for (const b of gradSnap.balls) {
  assert(b.loss < initLoss * 0.25, `DL ${b.id} failed to converge on ravine: ${initLoss} -> ${b.loss}`);
  console.log(`  [PASS] DL ${b.id.toUpperCase().padEnd(8)} | Ravine Loss: ${initLoss.toFixed(3)} -> ${b.loss.toFixed(6)}`);
}

console.log('\n=== 5. Verifying Ant Double-Bridge Positive Feedback & Boulder Rerouting ===');
const bridge = new DoubleBridgeSimulation({ ants: 40, alpha: 1.8, rho: 0.2 }, 42);
for (let i = 0; i < 160; i++) bridge.tick(0.25);
const bSnap1 = bridge.getSnapshot();
assert(bSnap1.shortRatio > 65 && bSnap1.tauShort > bSnap1.tauLong, `Short bridge should dominate: short=${bSnap1.shortRatio.toFixed(1)}%`);
console.log(`  [PASS] Double-Bridge emergence: Short=${bSnap1.shortRatio.toFixed(1)}% (τ=${bSnap1.tauShort.toFixed(2)}) vs Long=${bSnap1.longRatio.toFixed(1)}% (τ=${bSnap1.tauLong.toFixed(2)}), Sugar=${bSnap1.sugarCollected}`);

bridge.toggleShortBridgeBlock();
for (let i = 0; i < 120; i++) bridge.tick(0.25);
const bSnap2 = bridge.getSnapshot();
assert(bSnap2.longRatio > 85, `Ants should reroute to Long Bridge when blocked: long=${bSnap2.longRatio.toFixed(1)}%`);
console.log(`  [PASS] Double-Bridge boulder reroute: Long=${bSnap2.longRatio.toFixed(1)}% (τ=${bSnap2.tauLong.toFixed(2)})`);

console.log('\n=== 6. Verifying Failure Presets & All 20 Exported Python Scripts ===');
assert(FAILURE_PRESETS.length >= 6, 'Expected at least 6 failure presets');
const tmpDir = mkdtempSync(join(tmpdir(), 'optiviz-py-'));
try {
  const allAlgos = Object.keys(ALGO_SPECS) as AnyAlgoId[];
  for (const id of allAlgos) {
    const pyCode = generateRunnableCode({
      lang: 'python',
      algoId: id,
      params: defaults(id),
      seed: 42,
      landscapeId: 'rastrigin',
      cities,
    });
    const pyFile = join(tmpDir, `${id.replace(/[^a-z0-9]/gi, '_')}.py`);
    writeFileSync(pyFile, pyCode, 'utf8');
    // Compile-check every single exported Python script!
    execFileSync('python', ['-m', 'py_compile', pyFile], { stdio: 'pipe' });
  }
  console.log(`  [PASS] All ${allAlgos.length} exported Python scripts passed py_compile!`);

  // Actually execute 5 representative exported Python scripts end-to-end!
  for (const runId of ['pso', 'de', 'aco', 'astar', 'adam'] as AnyAlgoId[]) {
    const pyFile = join(tmpDir, `${runId.replace(/[^a-z0-9]/gi, '_')}.py`);
    const out = execFileSync('python', [pyFile], { encoding: 'utf8' }).trim();
    assert(out.includes(`[${runId.toUpperCase()}]`), `Unexpected output for ${runId}: ${out}`);
    console.log(`  [PASS] Executed Python export: ${out}`);
  }
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}

console.log('\nALL OPTIVIZ-LAB CHECKS PASSED!');
