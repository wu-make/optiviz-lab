import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ContinuousStepSnapshot, LandscapeId } from '../types';
import { LANDSCAPES, evaluateLandscape, type CustomBump } from '../core/landscapes';

function heightToColor(t01: number, out: THREE.Color): void {
  const t = Math.max(0, Math.min(1, t01));
  // Scientific perceptual ramp: deep indigo -> teal -> emerald -> amber -> coral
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

export class Landscape3DView {
  public readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private container: HTMLElement;

  private terrainGroup = new THREE.Group();
  private agentsGroup = new THREE.Group();
  private overlayGroup = new THREE.Group();
  private terrainMesh: THREE.Mesh | null = null;

  private landscapeId: LandscapeId = 'rastrigin';
  private bumps: CustomBump[] = [];
  private minZ = 0;
  private maxZ = 1;
  private readonly worldHalf = 3.2;
  private readonly maxWorldHeight = 2.1;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  public terrainTool: 'orbit' | 'pit' | 'peak' = 'orbit';
  public onTerrainBumpAdded?: (bump: CustomBump) => void;

  // Shared reusable geometries/materials to avoid per-frame allocations
  private readonly sphereGeom = new THREE.SphereGeometry(0.075, 14, 14);
  private readonly bestGeom = new THREE.OctahedronGeometry(0.12, 0);

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(container.clientWidth || 760, container.clientHeight || 560);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x080d18);
    this.camera = new THREE.PerspectiveCamera(
      45,
      (container.clientWidth || 760) / Math.max(1, container.clientHeight || 560),
      0.1,
      40
    );
    this.camera.position.set(5.4, 5.2, 5.8);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 0.7, 0);
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 16;

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 1.15);
    const dir = new THREE.DirectionalLight(0xffffff, 1.45);
    dir.position.set(5, 9, 6);
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rim.position.set(-6, 4, -5);
    this.scene.add(hemi, dir, rim);

    const grid = new THREE.GridHelper(7.4, 16, 0x26354d, 0x162033);
    grid.position.y = -0.04;
    this.scene.add(grid);

    this.scene.add(this.terrainGroup, this.agentsGroup, this.overlayGroup);
    this.rebuildTerrain('rastrigin', []);

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('resize', this.resize);
  }

  private domainToWorld(x: number, y: number, fVal?: number): THREE.Vector3 {
    const spec = LANDSCAPES[this.landscapeId];
    const [lo, hi] = spec.bounds;
    const span = hi - lo;
    const wx = ((x - lo) / span - 0.5) * 2 * this.worldHalf;
    const wz = ((y - lo) / span - 0.5) * 2 * this.worldHalf;
    const val = fVal ?? evaluateLandscape(this.landscapeId, x, y, this.bumps);
    const normH = (val - this.minZ) / Math.max(1e-5, this.maxZ - this.minZ);
    const wy = Math.max(0, Math.min(1.1, normH)) * this.maxWorldHeight;
    return new THREE.Vector3(wx, wy, wz);
  }

  private worldToDomain(wx: number, wz: number): [number, number] {
    const spec = LANDSCAPES[this.landscapeId];
    const [lo, hi] = spec.bounds;
    const span = hi - lo;
    const x = ((wx / (2 * this.worldHalf)) + 0.5) * span + lo;
    const y = ((wz / (2 * this.worldHalf)) + 0.5) * span + lo;
    return [Math.max(lo, Math.min(hi, x)), Math.max(lo, Math.min(hi, y))];
  }

  public rebuildTerrain(landscapeId: LandscapeId, bumps: CustomBump[]): void {
    this.landscapeId = landscapeId;
    this.bumps = bumps;

    this.disposeGroup(this.terrainGroup);
    const spec = LANDSCAPES[landscapeId];
    const [lo, hi] = spec.bounds;
    const seg = 76;
    const geom = new THREE.PlaneGeometry(this.worldHalf * 2, this.worldHalf * 2, seg, seg);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position as THREE.BufferAttribute;
    const vals = new Float32Array(pos.count);
    let minV = Infinity;
    let maxV = -Infinity;

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      const [dx, dy] = this.worldToDomain(wx, wz);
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
      pos.setY(i, t * this.maxWorldHeight);
      heightToColor(t, c);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.12,
      side: THREE.DoubleSide,
    });
    this.terrainMesh = new THREE.Mesh(geom, mat);
    this.terrainGroup.add(this.terrainMesh);

    // Subtle dark topographic wireframe overlay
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
    this.terrainGroup.add(wire);

    // True analytical global optimum golden beacon (when no custom bumps)
    if (bumps.length === 0) {
      const [ox, oy] = spec.globalOpt;
      const optW = this.domainToWorld(ox, oy);
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.016, 0.016, 2.35, 10),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.55 })
      );
      pillar.position.set(optW.x, optW.y + 1.15, optW.z);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.14, 0.2, 24),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(optW.x, optW.y + 0.04, optW.z);
      this.terrainGroup.add(pillar, ring);
    }

    // Silence unused variable check for bounds
    void lo;
    void hi;
  }

  public updateSnapshots(snapA: ContinuousStepSnapshot, snapB?: ContinuousStepSnapshot | null): void {
    this.disposeGroup(this.agentsGroup, true);
    this.disposeGroup(this.overlayGroup);

    this.renderSwarm(snapA, 0x38bdf8, 0x10b981, true);
    if (snapB) {
      this.renderSwarm(snapB, 0xf43f5e, 0xf59e0b, false);
    }
    this.renderMechanisticOverlay(snapA);
  }

  private renderSwarm(
    snap: ContinuousStepSnapshot,
    primaryHex: number,
    bestHex: number,
    roleColoring: boolean
  ): void {
    const rolePalette: Record<string, number> = {
      alpha: 0xfacc15,
      beta: 0xf97316,
      delta: 0xa855f7,
      scout: 0xf43f5e,
      onlooker: 0x10b981,
      elite: 0xfacc15,
      mutated: 0xf472b6,
      escape: 0xf97316,
      follow: 0x10b981,
      swarm: 0xfacc15,
      forage: 0x38bdf8,
    };

    for (let i = 0; i < snap.agents.length; i++) {
      const a = snap.agents[i];
      const pos = this.domainToWorld(a.x, a.y, a.fitness);
      pos.y += roleColoring ? 0.085 : 0.125;

      const colorHex =
        roleColoring && a.role && rolePalette[a.role] ? rolePalette[a.role] : primaryHex;
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: i === 0 ? 1.15 : 0.6,
        roughness: 0.2,
      });
      const m = new THREE.Mesh(this.sphereGeom, mat);
      m.position.copy(pos);
      if (i === 0) m.scale.setScalar(1.35);
      this.agentsGroup.add(m);

      // Render smooth trail for SA or top agents
      if (a.trail && a.trail.length >= 2 && (snap.agents.length === 1 || i < 10)) {
        const pts = a.trail.map(([tx, ty]) => {
          const p = this.domainToWorld(tx, ty);
          p.y += 0.06;
          return p;
        });
        const tGeom = new THREE.BufferGeometry().setFromPoints(pts);
        const tLine = new THREE.Line(
          tGeom,
          new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: snap.agents.length === 1 ? 0.9 : 0.45 })
        );
        this.overlayGroup.add(tLine);
      }
    }

    // Current best marker diamond
    const bestPos = this.domainToWorld(snap.bestX, snap.bestY, snap.bestFitness);
    bestPos.y += 0.24;
    const bestMat = new THREE.MeshStandardMaterial({
      color: bestHex,
      emissive: bestHex,
      emissiveIntensity: 1.3,
      roughness: 0.15,
    });
    const bestMesh = new THREE.Mesh(this.bestGeom, bestMat);
    bestMesh.position.copy(bestPos);
    this.agentsGroup.add(bestMesh);
  }

  private renderMechanisticOverlay(snap: ContinuousStepSnapshot): void {
    const ov = snap.overlay;
    const spec = LANDSCAPES[this.landscapeId];
    const span = spec.bounds[1] - spec.bounds[0];
    const worldPerDomain = (this.worldHalf * 2) / span;

    // 1. PSO 3-Force Arrows (Inertia=Blue, Cognitive=Emerald, Social=Gold)
    if (ov.psoVectors) {
      const { origin, inertia, cognitive, social } = ov.psoVectors;
      const origW = this.domainToWorld(origin[0], origin[1]);
      origW.y += 0.14;
      const addVec = (v: [number, number], color: number) => {
        const vx = v[0] * worldPerDomain * 1.4;
        const vz = v[1] * worldPerDomain * 1.4;
        const len = Math.hypot(vx, vz);
        if (len < 0.05) return;
        const dir = new THREE.Vector3(vx, 0, vz).normalize();
        const arrow = new THREE.ArrowHelper(dir, origW, Math.min(1.6, len), color, 0.14, 0.08);
        this.overlayGroup.add(arrow);
      };
      addVec(inertia, 0x38bdf8);
      addVec(cognitive, 0x10b981);
      addVec(social, 0xfacc15);
    }

    // 2. AFSA Visual Perception Circle & Step Circle
    if (ov.afsaState) {
      const cW = this.domainToWorld(ov.afsaState.center[0], ov.afsaState.center[1]);
      const visR = Math.max(0.15, ov.afsaState.visualRadius * worldPerDomain);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(visR - 0.03, visR, 40),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(cW.x, cW.y + 0.12, cW.z);
      this.overlayGroup.add(ring);
    }

    // 3. GWO Alpha/Beta/Delta Leadership Triangle
    if (ov.gwoLeaders && ov.gwoLeaders.length === 3) {
      const pts = ov.gwoLeaders.map((l) => {
        const p = this.domainToWorld(l.x, l.y);
        p.y += 0.15;
        return p;
      });
      pts.push(pts[0].clone());
      const tri = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0xfacc15 })
      );
      this.overlayGroup.add(tri);
    }

    // 4. DE Differential Vector Triangle (r2->r3 and base->mutant)
    if (ov.deVector) {
      const pBase = this.domainToWorld(ov.deVector.base[0], ov.deVector.base[1]).add(new THREE.Vector3(0, 0.14, 0));
      const pR2 = this.domainToWorld(ov.deVector.r2[0], ov.deVector.r2[1]).add(new THREE.Vector3(0, 0.14, 0));
      const pR3 = this.domainToWorld(ov.deVector.r3[0], ov.deVector.r3[1]).add(new THREE.Vector3(0, 0.14, 0));
      const pMut = this.domainToWorld(ov.deVector.mutant[0], ov.deVector.mutant[1]).add(new THREE.Vector3(0, 0.14, 0));
      this.overlayGroup.add(
        new THREE.Line(new THREE.BufferGeometry().setFromPoints([pR3, pR2]), new THREE.LineBasicMaterial({ color: 0xf472b6 })),
        new THREE.Line(new THREE.BufferGeometry().setFromPoints([pBase, pMut]), new THREE.LineBasicMaterial({ color: 0xfacc15 }))
      );
    }

    // 5. SA Thermal Halo + Candidate Jump Line
    if (ov.saState && snap.agents[0]) {
      const curW = this.domainToWorld(snap.agents[0].x, snap.agents[0].y);
      const candW = this.domainToWorld(ov.saState.candidate[0], ov.saState.candidate[1]);
      const tRatio = Math.max(0, Math.min(1, ov.saState.temperature / Math.max(0.01, ov.saState.t0)));
      const haloColor = new THREE.Color().setHSL(0.58 * (1 - tRatio), 0.92, 0.55);
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.18, 0.28 + tRatio * 0.35, 32),
        new THREE.MeshBasicMaterial({ color: haloColor, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.set(curW.x, curW.y + 0.12, curW.z);
      this.overlayGroup.add(halo);

      const jumpLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          curW.clone().add(new THREE.Vector3(0, 0.12, 0)),
          candW.clone().add(new THREE.Vector3(0, 0.12, 0)),
        ]),
        new THREE.LineBasicMaterial({ color: ov.saState.accepted ? 0x10b981 : 0xf43f5e })
      );
      this.overlayGroup.add(jumpLine);
    }

    // 6. GA Parent Crossover & Mutation Microscope lines
    if (ov.gaMicroscope) {
      const pA = this.domainToWorld(ov.gaMicroscope.parentA[0], ov.gaMicroscope.parentA[1]).add(new THREE.Vector3(0, 0.14, 0));
      const pB = this.domainToWorld(ov.gaMicroscope.parentB[0], ov.gaMicroscope.parentB[1]).add(new THREE.Vector3(0, 0.14, 0));
      const ch = this.domainToWorld(ov.gaMicroscope.child[0], ov.gaMicroscope.child[1]).add(new THREE.Vector3(0, 0.16, 0));
      const col = ov.gaMicroscope.mutated ? 0xf472b6 : 0x10b981;
      this.overlayGroup.add(
        new THREE.Line(new THREE.BufferGeometry().setFromPoints([pA, ch]), new THREE.LineBasicMaterial({ color: col })),
        new THREE.Line(new THREE.BufferGeometry().setFromPoints([pB, ch]), new THREE.LineBasicMaterial({ color: col }))
      );
    }
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.terrainTool === 'orbit' || !this.terrainMesh || e.button !== 0) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObject(this.terrainMesh);
    if (hits.length > 0) {
      const pt = hits[0].point;
      const [dx, dy] = this.worldToDomain(pt.x, pt.z);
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

  public renderFrame(): void {
    this.controls.enabled = this.terrainTool === 'orbit';
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  public setVisible(visible: boolean): void {
    this.renderer.domElement.style.display = visible ? 'block' : 'none';
    if (visible) this.resize();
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
      if (!keepSharedGeoms && m.geometry && m.geometry !== this.sphereGeom && m.geometry !== this.bestGeom) {
        m.geometry.dispose();
      }
      if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
      else if (m.material) m.material.dispose();
    });
    group.clear();
  }
}
