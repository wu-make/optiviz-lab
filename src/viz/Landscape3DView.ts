import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type {
  ContinuousAlgoId,
  ContinuousStepSnapshot,
  GradientStepSnapshot,
  GradientSurfaceId,
  LandscapeId,
} from '../types';
import { LANDSCAPES, evaluateLandscape, type CustomBump } from '../core/landscapes';
import { GRADIENT_SURFACES } from '../core/gradientAlgos';
import { createBioActor, type AnimatedBioActor } from './BioModels3D';

function heightToColor(t01: number, out: THREE.Color): void {
  const t = Math.max(0, Math.min(1, t01));
  if (t < 0.25) {
    out.setRGB(0.08 + t * 0.15, 0.14 + t * 1.4, 0.34 + t * 1.6);
  } else if (t < 0.55) {
    const u = (t - 0.25) / 0.3;
    out.setRGB(0.12 + u * 0.25, 0.49 + u * 0.32, 0.74 - u * 0.28);
  } else if (t < 0.8) {
    const u = (t - 0.55) / 0.25;
    out.setRGB(0.37 + u * 0.58, 0.81 - u * 0.14, 0.46 - u * 0.32);
  } else {
    const u = (t - 0.8) / 0.2;
    out.setRGB(0.95, 0.67 - u * 0.38, 0.14 + u * 0.18);
  }
}

interface TrackedActor {
  actor: AnimatedBioActor;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  heading: number;
  phase: number;
  hoverLift: number;
  isSA: boolean;
}

interface TrackedBall {
  mesh: THREE.Mesh;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
}

export class Landscape3DView {
  public readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private container: HTMLElement;

  private terrainGroup = new THREE.Group();
  private ecoGroup = new THREE.Group();
  private agentsGroup = new THREE.Group();
  private overlayGroup = new THREE.Group();
  private terrainMesh: THREE.Mesh | null = null;
  private waterMesh: THREE.Mesh | null = null;

  private mode: 'metaheuristic' | 'gradient' = 'metaheuristic';
  private landscapeId: LandscapeId = 'rastrigin';
  private gradientSurfaceId: GradientSurfaceId = 'ravine';
  private bumps: CustomBump[] = [];
  private minZ = 0;
  private maxZ = 1;
  private readonly worldHalf = 3.2;
  private readonly maxWorldHeight = 2.1;
  private terrainClarity = false;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  public terrainTool: 'orbit' | 'pit' | 'peak' = 'orbit';
  public onTerrainBumpAdded?: (bump: CustomBump) => void;
  public onGradientStartPicked?: (x: number, y: number) => void;

  // Smooth 60 FPS animated bio-actor & DL ball tracking
  private trackedActors: TrackedActor[] = [];
  private trackedBalls: TrackedBall[] = [];
  private prevCoordsA: Array<[number, number]> = [];
  private prevCoordsB: Array<[number, number]> = [];
  private prevBallCoords: Record<string, [number, number]> = {};
  private interpStartMs = 0;
  private interpDurationMs = 150;
  private lastSaTempRatio = 0.8;

  private readonly bestGeom = new THREE.OctahedronGeometry(0.13, 0);
  private readonly ghostGeom = new THREE.SphereGeometry(0.068, 10, 8);
  private readonly dlBallGeom = new THREE.SphereGeometry(0.135, 20, 16);
  private readonly stemGeom = new THREE.CylinderGeometry(0.015, 0.018, 0.2, 6);
  private readonly petalGeom = new THREE.SphereGeometry(0.048, 8, 6);
  private readonly pollenGeom = new THREE.SphereGeometry(0.04, 8, 8);

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(container.clientWidth || 760, container.clientHeight || 560);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x080d18);
    this.camera = new THREE.PerspectiveCamera(
      45,
      (container.clientWidth || 760) / Math.max(1, container.clientHeight || 560),
      0.1,
      40
    );
    this.camera.position.set(5.3, 5.1, 5.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 0.72, 0);
    this.controls.minDistance = 2.8;
    this.controls.maxDistance = 16;

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 1.25);
    const dir = new THREE.DirectionalLight(0xffffff, 1.5);
    dir.position.set(5, 9, 6);
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rim.position.set(-6, 4, -5);
    this.scene.add(hemi, dir, rim);

    const grid = new THREE.GridHelper(7.4, 16, 0x26354d, 0x162033);
    grid.position.y = -0.04;
    this.scene.add(grid);

    this.scene.add(this.terrainGroup, this.ecoGroup, this.agentsGroup, this.overlayGroup);
    this.rebuildTerrain('rastrigin', []);

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('resize', this.resize);
  }

  private getActiveBounds(): [number, number] {
    return this.mode === 'gradient'
      ? GRADIENT_SURFACES[this.gradientSurfaceId].bounds
      : LANDSCAPES[this.landscapeId].bounds;
  }

  private evalActiveSurface(x: number, y: number): number {
    return this.mode === 'gradient'
      ? GRADIENT_SURFACES[this.gradientSurfaceId].eval(x, y)
      : evaluateLandscape(this.landscapeId, x, y, this.bumps);
  }

  private domainToWorld(x: number, y: number, fVal?: number): THREE.Vector3 {
    const [lo, hi] = this.getActiveBounds();
    const span = hi - lo;
    const wx = ((x - lo) / span - 0.5) * 2 * this.worldHalf;
    const wz = ((y - lo) / span - 0.5) * 2 * this.worldHalf;
    const val = fVal ?? this.evalActiveSurface(x, y);
    const normH = (val - this.minZ) / Math.max(1e-5, this.maxZ - this.minZ);
    const heightScale = this.terrainClarity ? this.maxWorldHeight * 0.62 : this.maxWorldHeight;
    const wy = Math.max(0, Math.min(1.12, normH)) * heightScale;
    return new THREE.Vector3(wx, wy, wz);
  }

  private worldToDomain(wx: number, wz: number): [number, number] {
    const [lo, hi] = this.getActiveBounds();
    const span = hi - lo;
    const x = (wx / (2 * this.worldHalf) + 0.5) * span + lo;
    const y = (wz / (2 * this.worldHalf) + 0.5) * span + lo;
    return [Math.max(lo, Math.min(hi, x)), Math.max(lo, Math.min(hi, y))];
  }

  public rebuildTerrain(landscapeId: LandscapeId, bumps: CustomBump[]): void {
    this.mode = 'metaheuristic';
    this.landscapeId = landscapeId;
    this.bumps = bumps;
    this.prevCoordsA = [];
    this.prevCoordsB = [];
    this.trackedBalls = [];
    this.prevBallCoords = {};

    this.disposeGroup(this.terrainGroup);
    const spec = LANDSCAPES[landscapeId];
    const seg = 76;
    const geom = new THREE.PlaneGeometry(this.worldHalf * 2, this.worldHalf * 2, seg, seg);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position as THREE.BufferAttribute;
    const vals = new Float32Array(pos.count);
    let minV = Infinity;
    let maxV = -Infinity;

    for (let i = 0; i < pos.count; i++) {
      const [dx, dy] = this.worldToDomain(pos.getX(i), pos.getZ(i));
      const v = evaluateLandscape(landscapeId, dx, dy, bumps);
      vals[i] = v;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }

    this.minZ = minV;
    this.maxZ = Math.max(minV + 0.01, maxV);

    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const t = (vals[i] - this.minZ) / (this.maxZ - this.minZ);
      pos.setY(i, t * (this.terrainClarity ? this.maxWorldHeight * 0.62 : this.maxWorldHeight));
      heightToColor(t, c);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.44,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    this.terrainMesh = new THREE.Mesh(geom, mat);
    this.terrainGroup.add(this.terrainMesh);

    const wire = new THREE.Mesh(
      geom,
      new THREE.MeshBasicMaterial({
        color: 0x0f172a,
        wireframe: true,
        transparent: true,
        opacity: 0.14,
      })
    );
    wire.position.y = 0.004;
    wire.visible = !this.terrainClarity;
    this.terrainGroup.add(wire);

    // Golden Food/Optimum Beacon at analytical global optimum
    if (bumps.length === 0) {
      const [ox, oy] = spec.globalOpt;
      const optW = this.domainToWorld(ox, oy);
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.016, 0.016, 2.35, 10),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.55 })
      );
      pillar.position.set(optW.x, optW.y + 1.15, optW.z);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.15, 0.22, 24),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(optW.x, optW.y + 0.04, optW.z);
      this.terrainGroup.add(pillar, ring);
    }
  }

  /** Builds a 3D Deep Learning Loss Surface (Ravine, Saddle, Rosenbrock, Beale) for the 4-Ball Optimizer Race */
  public rebuildGradientSurface(surfaceId: GradientSurfaceId): void {
    this.mode = 'gradient';
    this.gradientSurfaceId = surfaceId;
    this.trackedActors = [];
    this.trackedBalls = [];
    this.prevBallCoords = {};
    this.disposeGroup(this.ecoGroup);
    this.waterMesh = null;

    this.disposeGroup(this.terrainGroup);
    const seg = 72;
    const geom = new THREE.PlaneGeometry(this.worldHalf * 2, this.worldHalf * 2, seg, seg);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position as THREE.BufferAttribute;
    const vals = new Float32Array(pos.count);
    let minV = Infinity;
    let maxV = -Infinity;

    for (let i = 0; i < pos.count; i++) {
      const [dx, dy] = this.worldToDomain(pos.getX(i), pos.getZ(i));
      const v = GRADIENT_SURFACES[surfaceId].eval(dx, dy);
      vals[i] = v;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }

    this.minZ = minV;
    this.maxZ = Math.max(minV + 0.01, maxV);

    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const t = (vals[i] - this.minZ) / (this.maxZ - this.minZ);
      pos.setY(i, t * (this.terrainClarity ? this.maxWorldHeight * 0.62 : this.maxWorldHeight));
      // Distinct deep-learning contour palette: deep midnight -> cobalt -> teal -> amber-coral
      heightToColor(t, c);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    this.terrainMesh = new THREE.Mesh(
      geom,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.36,
        metalness: 0.14,
        side: THREE.DoubleSide,
      })
    );
    this.terrainGroup.add(this.terrainMesh);

    const wire = new THREE.Mesh(
      geom,
      new THREE.MeshBasicMaterial({
        color: 0x0f172a,
        wireframe: true,
        transparent: true,
        opacity: 0.16,
      })
    );
    wire.position.y = 0.004;
    wire.visible = !this.terrainClarity;
    this.terrainGroup.add(wire);
  }

  public updateGradientSnapshot(snap: GradientStepSnapshot, stepDurationMs = 150): void {
    this.disposeGroup(this.agentsGroup, true);
    this.disposeGroup(this.overlayGroup);
    this.trackedActors = [];
    this.trackedBalls = [];
    this.interpStartMs = performance.now();
    this.interpDurationMs = Math.max(60, Math.min(320, stepDurationMs));

    for (let idx = 0; idx < snap.balls.length; idx++) {
      const b = snap.balls[idx];
      const toPos = this.domainToWorld(b.x, b.y, b.loss);
      toPos.y += 0.15 + idx * 0.012; // subtle vertical separation when stacked at start

      const prev = this.prevBallCoords[b.id];
      const fromPos = prev
        ? this.domainToWorld(prev[0], prev[1]).add(new THREE.Vector3(0, 0.15 + idx * 0.012, 0))
        : toPos.clone();

      const mat = new THREE.MeshStandardMaterial({
        color: b.colorHex,
        emissive: b.colorHex,
        emissiveIntensity: 0.72,
        roughness: 0.15,
        metalness: 0.5,
      });
      const mesh = new THREE.Mesh(this.dlBallGeom, mat);
      this.promoteToForeground(mesh);
      mesh.position.copy(fromPos);
      this.agentsGroup.add(mesh);

      this.trackedBalls.push({ mesh, fromPos, toPos });
      this.prevBallCoords[b.id] = [b.x, b.y];

      // Glowing colored trajectory ribbon
      if (b.trail.length >= 2) {
        const pts = b.trail.map(([tx, ty]) => {
          const p = this.domainToWorld(tx, ty);
          p.y += 0.065 + idx * 0.008;
          return p;
        });
        this.overlayGroup.add(
          new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(pts),
            new THREE.LineBasicMaterial({ color: b.colorHex, transparent: true, opacity: 0.92 })
          )
        );
      }
    }
    this.promoteToForeground(this.overlayGroup);
  }

  public updateSnapshots(
    algoA: ContinuousAlgoId,
    snapA: ContinuousStepSnapshot,
    algoB?: ContinuousAlgoId | null,
    snapB?: ContinuousStepSnapshot | null,
    stepDurationMs = 150,
    gaBeat: number | null = null
  ): void {
    this.disposeGroup(this.agentsGroup, true);
    this.disposeGroup(this.overlayGroup);
    this.trackedActors = [];
    this.trackedBalls = [];
    this.interpStartMs = performance.now();
    this.interpDurationMs = Math.max(70, Math.min(480, stepDurationMs));

    if (snapA.overlay.saState) {
      this.lastSaTempRatio = snapA.overlay.saState.temperature / Math.max(0.01, snapA.overlay.saState.t0);
    }

    this.syncEcoProps(algoA, snapA);

    this.spawnBioSwarm(algoA, snapA, this.prevCoordsA, 0x38bdf8, 0x10b981, true);
    this.prevCoordsA = snapA.agents.map((a) => [a.x, a.y]);

    if (algoB && snapB) {
      this.spawnBioSwarm(algoB, snapB, this.prevCoordsB, 0xf43f5e, 0xf59e0b, false);
      this.prevCoordsB = snapB.agents.map((a) => [a.x, a.y]);
    } else {
      this.prevCoordsB = [];
    }

    this.renderMechanisticOverlay(snapA, gaBeat);
    this.promoteToForeground(this.agentsGroup);
    this.promoteToForeground(this.overlayGroup);
  }

  /** Renders algorithm-specific 3D ecological props: shimmering water plane (AFSA/WOA) & blooming/wilting flowers (ABC) */
  private syncEcoProps(algoA: ContinuousAlgoId, snapA: ContinuousStepSnapshot): void {
    const wantsWater = algoA === 'afsa' || algoA === 'woa';
    const wantsFlowers = algoA === 'abc';

    if (!wantsWater && this.waterMesh) {
      this.disposeGroup(this.ecoGroup);
      this.waterMesh = null;
    }

    if (wantsWater && !this.waterMesh) {
      this.disposeGroup(this.ecoGroup);
      const waterGeom = new THREE.PlaneGeometry(this.worldHalf * 2.02, this.worldHalf * 2.02, 22, 22);
      waterGeom.rotateX(-Math.PI / 2);
      const waterMat = new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        emissive: 0x0369a1,
        emissiveIntensity: 0.22,
        transparent: true,
        opacity: 0.28,
        roughness: 0.12,
        metalness: 0.35,
        side: THREE.DoubleSide,
      });
      this.waterMesh = new THREE.Mesh(waterGeom, waterMat);
      this.waterMesh.position.y = 0.48;
      this.ecoGroup.add(this.waterMesh);
    }

    if (wantsFlowers) {
      this.disposeGroup(this.ecoGroup, true);
      this.waterMesh = null;
      const petalPalette = [0xf472b6, 0xfacc15, 0xa855f7, 0x38bdf8, 0xfb923c];
      const stemMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 });
      const pollenMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.7,
      });

      // Spawn 3D flowers at global best + top nectar food sources (wilted brown if scout abandoned!)
      const flowerSpots = snapA.agents.slice(0, 10);
      flowerSpots.forEach((ag, idx) => {
        const p = this.domainToWorld(ag.x, ag.y, ag.fitness);
        const wilted = ag.role === 'scout';
        const fGroup = new THREE.Group();
        fGroup.position.set(p.x, p.y + 0.02, p.z);
        if (wilted) fGroup.rotation.z = 0.55;

        const stem = new THREE.Mesh(this.stemGeom, stemMat);
        stem.position.y = 0.1;
        fGroup.add(stem);

        const pColor = wilted ? 0x64748b : petalPalette[idx % petalPalette.length];
        const petalMat = new THREE.MeshStandardMaterial({
          color: pColor,
          emissive: pColor,
          emissiveIntensity: wilted ? 0.05 : 0.4,
          roughness: 0.3,
        });
        for (let k = 0; k < 5; k++) {
          const ang = (k / 5) * Math.PI * 2;
          const petal = new THREE.Mesh(this.petalGeom, petalMat);
          petal.scale.set(1.25, 0.38, 0.85);
          petal.position.set(Math.cos(ang) * 0.068, 0.2, Math.sin(ang) * 0.068);
          petal.rotation.y = -ang;
          fGroup.add(petal);
        }
        const center = new THREE.Mesh(this.pollenGeom, pollenMat);
        center.position.y = 0.21;
        fGroup.add(center);
        this.ecoGroup.add(fGroup);
      });
    } else if (!wantsWater) {
      this.disposeGroup(this.ecoGroup, true);
    }
  }

  private spawnBioSwarm(
    algoId: ContinuousAlgoId,
    snap: ContinuousStepSnapshot,
    prevCoords: Array<[number, number]>,
    primaryHex: number,
    bestHex: number,
    isPrimary: boolean
  ): void {
    const hoverBase =
      algoId === 'pso' || algoId === 'abc' ? 0.22 : algoId === 'woa' ? 0.18 : 0.14;
    const hoverLift = hoverBase + (isPrimary ? 0 : 0.06);

    for (let i = 0; i < snap.agents.length; i++) {
      const a = snap.agents[i];
      const toPos = this.domainToWorld(a.x, a.y, a.fitness);
      toPos.y += hoverLift;

      let fromPos = toPos.clone();
      if (prevCoords[i]) {
        fromPos = this.domainToWorld(prevCoords[i][0], prevCoords[i][1]);
        fromPos.y += hoverLift;
      }

      // Compute living heading orientation along movement / velocity vector
      let heading = 0;
      const moveX = toPos.x - fromPos.x;
      const moveZ = toPos.z - fromPos.z;
      if (Math.hypot(moveX, moveZ) > 0.01) {
        heading = Math.atan2(moveX, moveZ);
      } else if (a.vx !== undefined && a.vy !== undefined && Math.hypot(a.vx, a.vy) > 1e-4) {
        heading = Math.atan2(a.vx, a.vy);
      } else {
        const bestW = this.domainToWorld(snap.bestX, snap.bestY, snap.bestFitness);
        heading = Math.atan2(bestW.x - toPos.x, bestW.z - toPos.z);
      }

      const scaleMult = i === 0 && isPrimary && algoId !== 'sa' ? 1.28 : 1.02;
      const actor = createBioActor(algoId, primaryHex, isPrimary ? a.role : undefined, scaleMult);
      this.promoteToForeground(actor.root);
      actor.root.position.copy(fromPos);
      actor.root.rotation.y = heading;
      this.agentsGroup.add(actor.root);

      this.trackedActors.push({
        actor,
        fromPos,
        toPos,
        heading,
        phase: i * 1.17 + (isPrimary ? 0 : 3.1),
        hoverLift,
        isSA: algoId === 'sa',
      });

      // Smooth trail ribbons for SA or top actors
      if (a.trail && a.trail.length >= 2 && (snap.agents.length === 1 || i < 8)) {
        const pts = a.trail.map(([tx, ty]) => {
          const p = this.domainToWorld(tx, ty);
          p.y += 0.07;
          return p;
        });
        const tLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({
            color: algoId === 'sa' ? 0xf97316 : primaryHex,
            transparent: true,
            opacity: snap.agents.length === 1 ? 0.92 : 0.4,
          })
        );
        this.overlayGroup.add(tLine);
      }
    }

    // Current best marker diamond
    const bestPos = this.domainToWorld(snap.bestX, snap.bestY, snap.bestFitness);
    bestPos.y += 0.32;
    const bestMesh = new THREE.Mesh(
      this.bestGeom,
      new THREE.MeshStandardMaterial({
        color: bestHex,
        emissive: bestHex,
        emissiveIntensity: 1.25,
        roughness: 0.15,
      })
    );
    bestMesh.position.copy(bestPos);
    this.promoteToForeground(bestMesh);
    this.agentsGroup.add(bestMesh);
  }

  private renderMechanisticOverlay(snap: ContinuousStepSnapshot, gaBeat: number | null = null): void {
    const ov = snap.overlay;
    const spec = LANDSCAPES[this.landscapeId];
    const span = spec.bounds[1] - spec.bounds[0];
    const worldPerDomain = (this.worldHalf * 2) / span;

    // 1. PSO 3-Force Arrows (Inertia=Blue, Cognitive=Emerald, Social=Gold)
    if (ov.psoVectors) {
      const { origin, inertia, cognitive, social } = ov.psoVectors;
      const origW = this.domainToWorld(origin[0], origin[1]);
      origW.y += 0.25;
      const addVec = (v: [number, number], color: number) => {
        const vx = v[0] * worldPerDomain * 1.45;
        const vz = v[1] * worldPerDomain * 1.45;
        const len = Math.hypot(vx, vz);
        if (len < 0.06) return;
        const dir = new THREE.Vector3(vx, 0, vz).normalize();
        const arrow = new THREE.ArrowHelper(dir, origW, Math.min(1.65, len), color, 0.16, 0.09);
        this.overlayGroup.add(arrow);
      };
      addVec(inertia, 0x38bdf8);
      addVec(cognitive, 0x10b981);
      addVec(social, 0xfacc15);
    }

    // 2. AFSA Water-Ripple Sonar Perception Rings
    if (ov.afsaState) {
      const cW = this.domainToWorld(ov.afsaState.center[0], ov.afsaState.center[1]);
      const visR = Math.max(0.18, ov.afsaState.visualRadius * worldPerDomain);
      for (const frac of [1.0, 0.65]) {
        const r = visR * frac;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(r - 0.032, r, 42),
          new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: frac === 1.0 ? 0.78 : 0.35,
          })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(cW.x, cW.y + 0.14, cW.z);
        this.overlayGroup.add(ring);
      }
    }

    // 3. GWO Alpha/Beta/Delta Hunting Triangle
    if (ov.gwoLeaders && ov.gwoLeaders.length === 3) {
      const pts = ov.gwoLeaders.map((l) => {
        const p = this.domainToWorld(l.x, l.y);
        p.y += 0.18;
        return p;
      });
      pts.push(pts[0].clone());
      this.overlayGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: 0xfacc15 })
        )
      );
    }

    // 4. DE Differential Vector Triangle
    if (ov.deVector) {
      const pBase = this.domainToWorld(ov.deVector.base[0], ov.deVector.base[1]).add(new THREE.Vector3(0, 0.18, 0));
      const pR2 = this.domainToWorld(ov.deVector.r2[0], ov.deVector.r2[1]).add(new THREE.Vector3(0, 0.18, 0));
      const pR3 = this.domainToWorld(ov.deVector.r3[0], ov.deVector.r3[1]).add(new THREE.Vector3(0, 0.18, 0));
      const pMut = this.domainToWorld(ov.deVector.mutant[0], ov.deVector.mutant[1]).add(new THREE.Vector3(0, 0.18, 0));
      this.overlayGroup.add(
        new THREE.Line(new THREE.BufferGeometry().setFromPoints([pR3, pR2]), new THREE.LineBasicMaterial({ color: 0xf472b6 })),
        new THREE.Line(new THREE.BufferGeometry().setFromPoints([pBase, pMut]), new THREE.LineBasicMaterial({ color: 0xfacc15 }))
      );
    }

    // 5. SA Thermal Halo + Candidate Parabolic Jump Arc
    if (ov.saState && snap.agents[0]) {
      const curW = this.domainToWorld(snap.agents[0].x, snap.agents[0].y);
      const candW = this.domainToWorld(ov.saState.candidate[0], ov.saState.candidate[1]);
      const tRatio = Math.max(0, Math.min(1, ov.saState.temperature / Math.max(0.01, ov.saState.t0)));
      const haloColor = new THREE.Color().setHSL(0.58 * (1 - tRatio), 0.95, 0.56);
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.22, 0.34 + tRatio * 0.42, 36),
        new THREE.MeshBasicMaterial({ color: haloColor, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.set(curW.x, curW.y + 0.12, curW.z);
      this.overlayGroup.add(halo);

      // Curved arc showing uphill thermal leap
      const mid = curW.clone().lerp(candW, 0.5);
      mid.y = Math.max(curW.y, candW.y) + 0.45;
      const curve = new THREE.QuadraticBezierCurve3(
        curW.clone().add(new THREE.Vector3(0, 0.15, 0)),
        mid,
        candW.clone().add(new THREE.Vector3(0, 0.15, 0))
      );
      this.overlayGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(curve.getPoints(16)),
          new THREE.LineBasicMaterial({ color: ov.saState.accepted ? 0x10b981 : 0xf43f5e })
        )
      );
    }

    // 6. GA Biological Breeding Arcs + Eliminated Weakling Ghost Cells
    if (ov.gaMicroscope) {
      const pA = this.domainToWorld(ov.gaMicroscope.parentA[0], ov.gaMicroscope.parentA[1]).add(new THREE.Vector3(0, 0.16, 0));
      const pB = this.domainToWorld(ov.gaMicroscope.parentB[0], ov.gaMicroscope.parentB[1]).add(new THREE.Vector3(0, 0.16, 0));
      const ch = this.domainToWorld(ov.gaMicroscope.child[0], ov.gaMicroscope.child[1]).add(new THREE.Vector3(0, 0.18, 0));
      const col = ov.gaMicroscope.mutated ? 0xf472b6 : 0x10b981;

      const addArc = (from: THREE.Vector3, to: THREE.Vector3, arcCol: number) => {
        const mid = from.clone().lerp(to, 0.5);
        mid.y = Math.max(from.y, to.y) + 0.38;
        const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
        this.overlayGroup.add(
          new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(curve.getPoints(14)),
            new THREE.LineBasicMaterial({ color: arcCol })
          )
        );
      };
      const { blended, alpha, mutated } = ov.gaMicroscope;
      const mix = this.domainToWorld(blended[0], blended[1]).add(new THREE.Vector3(0, 0.18, 0));
      if ((gaBeat === null || gaBeat >= 2) && alpha !== null) {
        addArc(pA, mix, 0x38bdf8);
        addArc(pB, mix, 0x10b981);
      }
      if ((gaBeat === null || gaBeat === 3) && mutated) addArc(mix, ch, col);

      // Translucent faded ghost cells marking natural-selection eliminated weaklings (bright crimson in GA Beat 2!)
      const highlightElim = gaBeat === 1;
      const ghostMat = new THREE.MeshBasicMaterial({
        color: highlightElim ? 0xf43f5e : 0x64748b,
        transparent: true,
        opacity: highlightElim ? 0.85 : 0.32,
        wireframe: !highlightElim,
      });
      for (const [ex, ey] of ov.gaMicroscope.eliminated) {
        const gPos = this.domainToWorld(ex, ey);
        const ghost = new THREE.Mesh(this.ghostGeom, ghostMat);
        ghost.position.set(gPos.x, gPos.y + 0.12, gPos.z);
        if (highlightElim) ghost.scale.setScalar(1.45);
        this.overlayGroup.add(ghost);
      }

      // Expanding neon-magenta mutation burst ring during GA Beat 4
      if (gaBeat === 3 && ov.gaMicroscope.mutated) {
        const mutRing = new THREE.Mesh(
          new THREE.RingGeometry(0.18, 0.28, 28),
          new THREE.MeshBasicMaterial({ color: 0xf472b6, side: THREE.DoubleSide })
        );
        mutRing.rotation.x = -Math.PI / 2;
        mutRing.position.set(ch.x, ch.y, ch.z);
        this.overlayGroup.add(mutRing);
      }
    }
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (!this.terrainMesh || e.button !== 0) return;
    if (this.mode === 'metaheuristic' && this.terrainTool === 'orbit') return;
    // In gradient mode, Shift+Click or Pit tool drops all 4 rolling balls at the clicked spot!
    if (this.mode === 'gradient' && this.terrainTool === 'orbit' && !e.shiftKey) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObject(this.terrainMesh);
    if (hits.length > 0) {
      const pt = hits[0].point;
      const [dx, dy] = this.worldToDomain(pt.x, pt.z);
      if (this.mode === 'gradient') {
        this.onGradientStartPicked?.(dx, dy);
        return;
      }
      const span = LANDSCAPES[this.landscapeId].bounds[1] - LANDSCAPES[this.landscapeId].bounds[0];
      const ampBase = Math.max(8, (this.maxZ - this.minZ) * 0.45);
      this.onTerrainBumpAdded?.({
        x: dx,
        y: dy,
        amplitude: this.terrainTool === 'pit' ? -ampBase : ampBase,
        sigma: span * 0.085,
      });
    }
  };

  public renderFrame(nowMs = performance.now()): void {
    const timeSec = nowMs * 0.001;
    const rawT = (nowMs - this.interpStartMs) / this.interpDurationMs;
    const alpha = Math.max(0, Math.min(1, rawT));
    const ease = 1 - Math.pow(1 - alpha, 3);

    for (const item of this.trackedActors) {
      item.actor.root.position.lerpVectors(item.fromPos, item.toPos, ease);
      if (item.isSA && alpha < 1) {
        item.actor.root.position.y += Math.sin(alpha * Math.PI) * 0.25;
      }
      item.actor.animate(timeSec, item.phase, this.lastSaTempRatio);
    }

    for (const ball of this.trackedBalls) {
      ball.mesh.position.lerpVectors(ball.fromPos, ball.toPos, ease);
      ball.mesh.rotation.x += 0.04;
      ball.mesh.rotation.z += 0.03;
    }

    // Gentle live ripples on the 3D water surface for AFSA / WOA
    if (this.waterMesh) {
      const pos = this.waterMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i);
        const wz = pos.getZ(i);
        pos.setY(i, Math.sin(wx * 1.6 + timeSec * 2.4) * 0.035 + Math.cos(wz * 1.4 + timeSec * 1.9) * 0.03);
      }
      pos.needsUpdate = true;
    }

    this.controls.enabled = this.terrainTool === 'orbit';
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  public setVisible(visible: boolean): void {
    this.renderer.domElement.style.display = visible ? 'block' : 'none';
    if (visible) this.resize();
  }

  public setTerrainClarity(enabled: boolean): void {
    this.terrainClarity = enabled;
    if (this.mode === 'gradient') this.rebuildGradientSurface(this.gradientSurfaceId);
    else this.rebuildTerrain(this.landscapeId, this.bumps);
  }

  public resize = (): void => {
    const w = this.container.clientWidth || 760;
    const h = Math.max(1, this.container.clientHeight || 560);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private disposeGroup(group: THREE.Group, keepSharedGeoms = false): void {
    group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (
        !keepSharedGeoms &&
        m.geometry &&
        m.geometry !== this.bestGeom &&
        m.geometry !== this.ghostGeom &&
        m.geometry !== this.dlBallGeom &&
        m.geometry !== this.stemGeom &&
        m.geometry !== this.petalGeom &&
        m.geometry !== this.pollenGeom
      ) {
        m.geometry.dispose();
      }
      if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
      else if (m.material) m.material.dispose();
    });
    group.clear();
  }

  private promoteToForeground(object: THREE.Object3D): void {
    object.renderOrder = 30;
    object.traverse((child) => {
      child.renderOrder = 30;
      const mesh = child as THREE.Mesh;
      if (!mesh.material) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        material.depthTest = false;
        material.depthWrite = false;
      }
    });
  }
}
