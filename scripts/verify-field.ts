import assert from 'node:assert/strict';
import { Colony, distance, rocks } from '../src/field/colony';
import { Evolution, traits } from '../src/field/evolution';
import { Pond } from '../src/field/pond';
import { Anneal, pair, spacing } from '../src/field/anneal';
import { DoubleBridgeSimulation } from '../src/core/doubleBridge';
import { ContinuousOptimizer } from '../src/core/continuousAlgos';

const dt = 1/30;
const seeds = [2, 16, 42, 77];
function traces(seed: number, sensitivity: number) {
  const s = new Colony(seed);
  s.sensitivity = sensitivity;
  for (let k = 0; k < 1800; k++) {
    if (k === 300) assert(s.placeStone({ x: 298, y: 202 }));
    if (k === 910) s.stone = undefined;
    if (k === 1200) assert(s.addFood({ x: 197, y: 473 }));
    const before = s.ants.map(a => ({x: a.x, y: a.y, trips: a.trips, load: a.load}));
    s.tick(dt);
    assert.equal(s.delivered + s.food.reduce((n, f) => n + f.stock,0) +
      s.ants.filter(a => a.load).length, s.supplied);
    s.ants.forEach((a, i) => {
      assert(distance(before[i], a) <= a.speed * dt + 1e-7, 'ant teleported');
      if (a.options) {
        assert(Math.abs(a.options.reduce((sum,o) => sum + o.probability,0)-1) < 1e-9);
        assert(a.options.some(o => o.to === a.next));
      }
      if (a.trips > before[i].trips) assert(before[i].load && a.node === s.nest);
      if (k % 5 === 0) assert(rocks.every(r => distance(a, r) > r.r), 'crossed rock');
      if (s.stone && k > 340) assert(distance(a,s.stone) >= s.stone.r, 'entered obstruction');
    });
  }
  assert(s.delivered > 0 && s.trails.size > 0);
  const edges = s.trails.size;
  s.clearTrails();
  assert(s.cells.every(n => n.links.every(e => e.scent === 0)));
  return [s.delivered, s.reroutes, edges];
}
for (const seed of seeds) {
  const data = traces(seed, 1.65);
  assert(data[1] > 0);
  if (seed === 42) {
    assert.deepEqual(data, traces(seed, 1.65));
    assert.notDeepEqual(data, traces(seed, 0));
  }
  console.log('Ants',seed,'[delivered, rerouted, active links]',data);
}

const bridge = new DoubleBridgeSimulation({ ants: 40, alpha: 1.8, rho: 0.2 }, 42);
const initial = bridge.getSnapshot();
assert(initial.ants.every(a => !a.carrying && a.progress === 0));
let last = initial;
for (let i = 0; i < 1700; i++) {
  if (i === 29 || i === 303 || i === 702) bridge.toggleShortBridgeBlock();
  const next = bridge.tick(dt);
  let arrivals = 0;
  next.ants.forEach((a,j) => {
    const prev = last.ants[j];
    assert(Math.abs(a.progress - prev.progress) < 0.017);
    if (prev.branch !== a.branch) assert(a.progress === 1 || a.progress === 0);
    if (prev.carrying && !a.carrying) {
      assert.equal(a.progress,0);
      arrivals++;
    }
    if (!prev.carrying && a.carrying) assert.equal(a.progress,1);
  });
  assert.equal(next.sugarCollected - last.sugarCollected, arrivals);
  last = next;
}
assert(last.sugarCollected > 0 && last.longRatio > 85);
assert(initial.ants.every(a => !a.carrying && a.progress === 0));
console.log('Bridge: continuous movement, cargo invariant, rerouting passed');

for (const seed of seeds) {
  const s = new Evolution(seed);
  const original = s.meanShade;
  for (let g = 1; g <= 18; g++) {
    if (g === 9) {
      assert(s.meanShade < original);
      s.pale = true;
    }
    const parents = s.moths;
    while (s.generation === g) s.tick();
    assert.equal(s.lastSurvivors.length, 15);
    assert.equal(s.moths.length, 24);
    for (const child of s.moths) {
      const f = child.family!;
      for (const p of [f.a, f.b]) {
        assert(s.lastSurvivors.includes(p.id));
        assert(parents.some(m => m.id === p.id && !m.eaten && p.genes === m.genes));
      }
      assert.notEqual(f.a.id, f.b.id);
      const inherited = f.a.genes.slice(0,f.cut) + f.b.genes.slice(f.cut);
      assert.equal(inherited,f.inherited);
      assert.equal(child.genes, [...inherited].map((b,i) => f.flips.includes(i) ? String(1-Number(b)) : b).join(''));
      assert.equal(child.shade, traits(child.genes).shade);
    }
  }
  assert(s.meanShade > original);
  console.log('Moths', seed, 'initial / dark bark / pale bark', [original,s.history[8],s.meanShade].map(v => v.toFixed(3)));
}
const noFlip = new Evolution(42);
noFlip.mutation = 0;
while (noFlip.generation === 1) noFlip.tick();
assert(noFlip.moths.every(m => m.genes === m.family!.inherited));
const ga = new ContinuousOptimizer('ga','sphere',{pc:0,pm:0,popSize:25},42);
const sample = ga.step().overlay.gaMicroscope!;
assert.equal(sample.alpha,null);
assert.deepEqual(sample.parentA,sample.blended);
assert.deepEqual(sample.blended,sample.child);

const p = new Pond(28);
for (let i = 0; i < 720; i++) {
  if (i % 130 === 129) p.feed({x:300,y:340});
  p.tick(dt);
  assert.equal(p.fish.reduce((n,f) => n + f.food,0) + p.flakes.length,p.supplied);
  assert(p.fish.every(f => f.x >= 24 && f.y >= 24 && f.x <= 976 && f.y <= 576));
}
assert(p.supplied > p.flakes.length);
console.log('Pond: food conservation, bounds and feeding passed');
assert.equal(pair({x:0,y:0},{x:spacing,y:0}),-1);
const hot = new Anneal(42), cold = new Anneal(42);
hot.cooling = cold.cooling = 0;
cold.temperature = 0.012;
for (let i = 0; i < 520; i++) {
  for (const sim of [hot,cold]) {
    sim.tick(dt);
    const m = sim.last;
    assert.equal(m.accepted,m.roll < m.chance);
    assert(Math.abs(sim.totalEnergy() - sim.energy) < 1e-7);
  }
}
assert(hot.acceptedUp / hot.uphill > cold.acceptedUp / cold.uphill);
console.log('Annealing: Metropolis acceptance and incremental energy passed');
