import * as THREE from 'three';
import type { ContinuousAlgoId } from '../types';

export interface AnimatedBioActor {
  root: THREE.Group;
  animate: (timeSec: number, phase: number, tempRatio?: number) => void;
}

// Shared low-poly geometries (never disposed per-frame, zero GC churn!)
const G = {
  birdBody: new THREE.ConeGeometry(0.055, 0.22, 7),
  birdWing: new THREE.BoxGeometry(0.22, 0.014, 0.095),
  birdTail: new THREE.BoxGeometry(0.08, 0.012, 0.08),
  birdBeak: new THREE.ConeGeometry(0.022, 0.065, 5),

  fishBody: new THREE.SphereGeometry(0.08, 10, 8),
  fishTail: new THREE.ConeGeometry(0.065, 0.11, 4),
  fishFin: new THREE.BoxGeometry(0.015, 0.065, 0.07),

  beeBand: new THREE.CylinderGeometry(0.052, 0.052, 0.036, 10),
  beeHead: new THREE.SphereGeometry(0.044, 8, 8),
  beeWing: new THREE.SphereGeometry(0.065, 8, 6),

  wolfBody: new THREE.BoxGeometry(0.11, 0.09, 0.22),
  wolfHead: new THREE.BoxGeometry(0.085, 0.08, 0.105),
  wolfSnout: new THREE.ConeGeometry(0.032, 0.075, 5),
  wolfEar: new THREE.ConeGeometry(0.022, 0.055, 4),
  wolfTail: new THREE.ConeGeometry(0.026, 0.13, 5),

  whaleBody: new THREE.SphereGeometry(0.105, 12, 10),
  whaleFlipper: new THREE.BoxGeometry(0.22, 0.016, 0.075),
  whaleFluke: new THREE.BoxGeometry(0.17, 0.014, 0.075),
  bubble: new THREE.SphereGeometry(0.026, 7, 7),

  cellCore: new THREE.IcosahedronGeometry(0.062, 1),
  cellShell: new THREE.SphereGeometry(0.105, 12, 10),
  cellRing: new THREE.TorusGeometry(0.085, 0.014, 6, 18),
  crownRing: new THREE.TorusGeometry(0.11, 0.018, 6, 18),

  saCore: new THREE.SphereGeometry(0.14, 16, 14),
  saSpark: new THREE.OctahedronGeometry(0.024, 0),

  deDart: new THREE.ConeGeometry(0.075, 0.24, 4),
  deWing: new THREE.BoxGeometry(0.20, 0.014, 0.10),
};

// Orient cones along +Z (forward heading)
G.birdBody.rotateX(Math.PI / 2);
G.birdBeak.rotateX(Math.PI / 2);
G.wolfSnout.rotateX(Math.PI / 2);
G.wolfTail.rotateX(-Math.PI / 2);
G.deDart.rotateX(Math.PI / 2);

/**
 * Factory creating unmistakable, articulated 3D biological & physical entities
 * for each optimization algorithm.
 */
export function createBioActor(
  algoId: ContinuousAlgoId,
  colorHex: number,
  role?: string,
  scaleMult = 1.0
): AnimatedBioActor {
  const root = new THREE.Group();
  root.scale.setScalar(scaleMult);

  if (algoId === 'pso') {
    // 1. Flapping 3D Bird (body + beak + tail + animated wings)
    const bodyMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    const wingMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex).lerp(new THREE.Color(0xffffff), 0.35),
      emissive: colorHex,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.4 });

    const body = new THREE.Mesh(G.birdBody, bodyMat);
    const beak = new THREE.Mesh(G.birdBeak, beakMat);
    beak.position.set(0, 0, 0.13);
    const tail = new THREE.Mesh(G.birdTail, wingMat);
    tail.position.set(0, 0.01, -0.12);
    tail.rotation.x = 0.2;

    const wingPivotL = new THREE.Group();
    wingPivotL.position.set(-0.03, 0.015, 0.01);
    const wingL = new THREE.Mesh(G.birdWing, wingMat);
    wingL.position.set(-0.105, 0, 0);
    wingPivotL.add(wingL);

    const wingPivotR = new THREE.Group();
    wingPivotR.position.set(0.03, 0.015, 0.01);
    const wingR = new THREE.Mesh(G.birdWing, wingMat);
    wingR.position.set(0.105, 0, 0);
    wingPivotR.add(wingR);

    root.add(body, beak, tail, wingPivotL, wingPivotR);

    return {
      root,
      animate: (t, phase) => {
        const flap = Math.sin(t * 14.5 + phase) * 0.62;
        wingPivotL.rotation.z = flap;
        wingPivotR.rotation.z = -flap;
        body.position.y = Math.cos(t * 14.5 + phase) * 0.018;
      },
    };
  }

  if (algoId === 'afsa') {
    // 2. Articulated Swimming Koi Fish (stretched body + dorsal fin + wagging tail)
    const fishColor =
      role === 'follow'
        ? 0x10b981
        : role === 'swarm'
          ? 0xf59e0b
          : role === 'forage'
            ? 0x38bdf8
            : colorHex;
    const bodyMat = new THREE.MeshStandardMaterial({
      color: fishColor,
      emissive: fishColor,
      emissiveIntensity: 0.45,
      roughness: 0.22,
    });
    const finMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: fishColor,
      emissiveIntensity: 0.3,
      transparent: true,
      opacity: 0.9,
    });

    const body = new THREE.Mesh(G.fishBody, bodyMat);
    body.scale.set(0.72, 0.85, 1.65);

    const dorsal = new THREE.Mesh(G.fishFin, finMat);
    dorsal.position.set(0, 0.075, -0.01);

    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0, -0.12);
    const tail = new THREE.Mesh(G.fishTail, finMat);
    tail.rotation.x = Math.PI / 2;
    tail.scale.set(0.42, 1.0, 1.35);
    tail.position.set(0, 0, -0.055);
    tailPivot.add(tail);

    root.add(body, dorsal, tailPivot);

    return {
      root,
      animate: (t, phase) => {
        const wag = Math.sin(t * 13.0 + phase) * 0.52;
        tailPivot.rotation.y = wag;
        body.rotation.y = -wag * 0.16;
      },
    };
  }

  if (algoId === 'abc') {
    // 3. Striped Buzzing Honeybee (yellow/black bands + fast fluttering translucent wings)
    const isScout = role === 'scout';
    const yellowMat = new THREE.MeshStandardMaterial({
      color: isScout ? 0xf43f5e : 0xfacc15,
      emissive: isScout ? 0xf43f5e : 0xf59e0b,
      emissiveIntensity: isScout ? 0.9 : 0.45,
      roughness: 0.3,
    });
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4 });
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0xbae6fd,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.68,
    });

    for (let s = 0; s < 4; s++) {
      const seg = new THREE.Mesh(G.beeBand, s % 2 === 0 ? yellowMat : blackMat);
      seg.rotation.x = Math.PI / 2;
      seg.position.set(0, 0, -0.075 + s * 0.036);
      seg.scale.setScalar(s === 0 || s === 3 ? 0.84 : 1.0);
      root.add(seg);
    }

    const head = new THREE.Mesh(G.beeHead, blackMat);
    head.position.set(0, 0.005, 0.088);
    root.add(head);

    const wL = new THREE.Group();
    wL.position.set(-0.03, 0.045, 0.01);
    const wingMeshL = new THREE.Mesh(G.beeWing, wingMat);
    wingMeshL.scale.set(1.55, 0.16, 0.85);
    wingMeshL.position.set(-0.075, 0, 0);
    wL.add(wingMeshL);

    const wR = new THREE.Group();
    wR.position.set(0.03, 0.045, 0.01);
    const wingMeshR = new THREE.Mesh(G.beeWing, wingMat);
    wingMeshR.scale.set(1.55, 0.16, 0.85);
    wingMeshR.position.set(0.075, 0, 0);
    wR.add(wingMeshR);

    root.add(wL, wR);

    return {
      root,
      animate: (t, phase) => {
        const buzz = Math.sin(t * 38.0 + phase) * 0.72;
        wL.rotation.z = buzz;
        wR.rotation.z = -buzz;
        root.position.y += Math.sin(t * 16.0 + phase) * 0.0001; // micro hover handled by parent
      },
    };
  }

  if (algoId === 'gwo') {
    // 4. Sculpted Hunting Wolf (Alpha gold / Beta amber / Delta violet / Omega pack)
    const isLeader = role === 'alpha' || role === 'beta' || role === 'delta';
    const furColor =
      role === 'alpha'
        ? 0xfacc15
        : role === 'beta'
          ? 0xf97316
          : role === 'delta'
            ? 0xa855f7
            : colorHex;
    const furMat = new THREE.MeshStandardMaterial({
      color: furColor,
      emissive: furColor,
      emissiveIntensity: isLeader ? 0.65 : 0.32,
      roughness: 0.45,
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });

    const body = new THREE.Mesh(G.wolfBody, furMat);
    const head = new THREE.Mesh(G.wolfHead, furMat);
    head.position.set(0, 0.065, 0.11);
    const snout = new THREE.Mesh(G.wolfSnout, darkMat);
    snout.position.set(0, 0.052, 0.185);
    const earL = new THREE.Mesh(G.wolfEar, furMat);
    earL.position.set(-0.028, 0.125, 0.1);
    const earR = new THREE.Mesh(G.wolfEar, furMat);
    earR.position.set(0.028, 0.125, 0.1);

    const tail = new THREE.Mesh(G.wolfTail, furMat);
    tail.position.set(0, 0.02, -0.155);
    tail.rotation.x = 0.45;

    root.add(body, head, snout, earL, earR, tail);
    if (role === 'alpha') {
      root.scale.multiplyScalar(1.38);
      const crest = new THREE.Mesh(
        G.crownRing,
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      crest.rotation.x = Math.PI / 2;
      crest.position.set(0, 0.17, 0.08);
      root.add(crest);
    } else if (role === 'beta' || role === 'delta') {
      root.scale.multiplyScalar(1.18);
    }

    return {
      root,
      animate: (t, phase) => {
        tail.rotation.y = Math.sin(t * 10.0 + phase) * 0.35;
        body.position.y = Math.abs(Math.sin(t * 9.0 + phase)) * 0.02;
      },
    };
  }

  if (algoId === 'woa') {
    // 5. Humpback Whale + Rising 3D Bubble-Net Spheres
    const whaleMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.35,
      roughness: 0.25,
    });
    const finMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.25,
    });
    const bubbleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xbae6fd,
      emissiveIntensity: 0.65,
      transparent: true,
      opacity: 0.72,
    });

    const body = new THREE.Mesh(G.whaleBody, whaleMat);
    body.scale.set(0.75, 0.65, 1.85);
    const flippers = new THREE.Mesh(G.whaleFlipper, finMat);
    flippers.position.set(0, -0.02, 0.04);

    const flukePivot = new THREE.Group();
    flukePivot.position.set(0, 0, -0.17);
    const fluke = new THREE.Mesh(G.whaleFluke, finMat);
    fluke.position.set(0, 0, -0.045);
    flukePivot.add(fluke);

    const bubbles: THREE.Mesh[] = [];
    for (let b = 0; b < 3; b++) {
      const bub = new THREE.Mesh(G.bubble, bubbleMat);
      bub.position.set((b - 1) * 0.07, 0.08 + b * 0.09, -0.05);
      bubbles.push(bub);
      root.add(bub);
    }

    root.add(body, flippers, flukePivot);

    return {
      root,
      animate: (t, phase) => {
        flukePivot.rotation.x = Math.sin(t * 7.5 + phase) * 0.42;
        bubbles.forEach((bub, idx) => {
          const cycle = ((t * 0.9 + phase * 0.2 + idx * 0.33) % 1);
          bub.position.y = 0.05 + cycle * 0.34;
          bub.position.x = Math.sin(cycle * Math.PI * 2 + idx) * 0.06;
          bub.scale.setScalar(0.5 + cycle * 0.7);
        });
      },
    };
  }

  if (algoId === 'ga') {
    // 6. Living Biological Organism / Biomorph Cell (DNA double rings + elite golden crown / mutation aura)
    const isElite = role === 'elite';
    const isMutated = role === 'mutated';
    const coreColor = isElite ? 0xfacc15 : isMutated ? 0xf472b6 : colorHex;

    const coreMat = new THREE.MeshStandardMaterial({
      color: coreColor,
      emissive: coreColor,
      emissiveIntensity: isElite ? 0.95 : 0.65,
      roughness: 0.2,
    });
    const shellMat = new THREE.MeshStandardMaterial({
      color: coreColor,
      emissive: coreColor,
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.34,
      roughness: 0.1,
    });
    const dnaMat = new THREE.MeshBasicMaterial({
      color: isMutated ? 0xfef08a : 0x6ee7b7,
    });

    const core = new THREE.Mesh(G.cellCore, coreMat);
    const shell = new THREE.Mesh(G.cellShell, shellMat);
    const ring1 = new THREE.Mesh(G.cellRing, dnaMat);
    const ring2 = new THREE.Mesh(G.cellRing, dnaMat);
    ring2.rotation.x = Math.PI / 2;

    root.add(core, shell, ring1, ring2);

    if (isElite) {
      const crown = new THREE.Mesh(G.crownRing, new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
      crown.rotation.x = Math.PI / 2;
      crown.position.y = 0.14;
      root.add(crown);
      root.scale.multiplyScalar(1.22);
    }

    return {
      root,
      animate: (t, phase) => {
        ring1.rotation.y = t * 2.4 + phase;
        ring1.rotation.x = t * 1.4;
        ring2.rotation.z = -t * 2.1 + phase;
        const pulse = 1.0 + Math.sin(t * 4.5 + phase) * 0.09;
        shell.scale.setScalar(pulse);
      },
    };
  }

  if (algoId === 'sa') {
    // 7. Incandescent Molten Metal Sphere + Orbiting Thermal Sparks
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xff7b00,
      emissive: 0xff5500,
      emissiveIntensity: 1.5,
      roughness: 0.18,
      metalness: 0.45,
    });
    const core = new THREE.Mesh(G.saCore, coreMat);
    root.add(core);

    const sparks: THREE.Mesh[] = [];
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (let i = 0; i < 8; i++) {
      const sp = new THREE.Mesh(G.saSpark, sparkMat);
      sparks.push(sp);
      root.add(sp);
    }

    return {
      root,
      animate: (t, _phase, tempRatio = 0.7) => {
        const hot = Math.max(0.03, Math.min(1, tempRatio));
        // True blackbody furnace tint: cool steel-blue (0.58) -> red -> orange -> incandescent gold (0.11)
        const col = new THREE.Color().setHSL(0.58 - hot * 0.48, 0.95, 0.52 + hot * 0.18);
        coreMat.color.copy(col);
        coreMat.emissive.copy(col);
        coreMat.emissiveIntensity = 0.5 + hot * 1.4;

        // Thermal atomic jitter at high temperature!
        core.position.set(
          Math.sin(t * 42) * 0.03 * hot,
          Math.cos(t * 37) * 0.03 * hot,
          Math.sin(t * 31) * 0.03 * hot
        );

        sparkMat.color.copy(col).lerp(new THREE.Color(0xffffff), 0.45);
        sparks.forEach((sp, i) => {
          const ang = t * (3 + hot * 11) + (i / sparks.length) * Math.PI * 2;
          const rad = 0.18 + hot * 0.24 + Math.sin(t * 8 + i) * 0.04;
          sp.position.set(
            Math.cos(ang) * rad,
            Math.sin(ang * 1.7 + i) * (0.06 + hot * 0.16),
            Math.sin(ang) * rad
          );
          sp.scale.setScalar(0.35 + hot * 0.95);
        });
      },
    };
  }

  // 8. DE — Sleek 3D Delta-Wing Vector Glider
  const dartMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.55,
    roughness: 0.25,
    metalness: 0.3,
  });
  const dart = new THREE.Mesh(G.deDart, dartMat);
  const wing = new THREE.Mesh(G.deWing, dartMat);
  wing.position.set(0, 0, -0.04);
  root.add(dart, wing);

  return {
    root,
    animate: (t, phase) => {
      root.rotation.z = Math.sin(t * 6.0 + phase) * 0.18;
    },
  };
}
