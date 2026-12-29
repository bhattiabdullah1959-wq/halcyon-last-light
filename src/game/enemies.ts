import * as THREE from 'three';
import { getGlowTexture, hdr } from './textures';

export type EnemyKind = 'husk' | 'warden' | 'cantor';

export interface EnemyModel {
  kind: EnemyKind;
  group: THREE.Group;
  hitMeshes: THREE.Mesh[];
  weakMesh?: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshBasicMaterial;
  eyeMat: THREE.MeshBasicMaterial;
  coreSprite: THREE.Sprite;
  coreMesh: THREE.Mesh;
  parts: Record<string, THREE.Object3D>;
}

const glowTex = () => getGlowTexture();

function organicMat(color = 0x1c1116, emissive = 0x2a0b08, ei = 0.6): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.56, metalness: 0.16, emissive, emissiveIntensity: ei, envMapIntensity: 0.7 });
}

function boneMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x8f7f6e, roughness: 0.5, metalness: 0.35, envMapIntensity: 1.0 });
}

function metalMat(color = 0x20252c): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.34, metalness: 0.9, envMapIntensity: 1.3 });
}

function glowMat(hex: number, intensity = 2.8): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: hdr(hex, intensity), toneMapped: false });
}

function sprite(hex: number, intensity: number, scale: number): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({
    map: glowTex(),
    color: hdr(hex, intensity),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const s = new THREE.Sprite(mat);
  s.scale.setScalar(scale);
  return s;
}

function sphereGeo(radius: number, ws: number, hs: number, jitter: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(radius, ws, hs);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const rnd = (x: number, y: number, z: number) => {
    const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.19) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = 1 + (rnd(x, y, z) * 2 - 1) * jitter;
    pos.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}

function mesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  shadows = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = shadows;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

function boneCone(parent: THREE.Object3D, mat: THREE.Material, r: number, h: number, x: number, y: number, z: number, rx: number, ry: number, rz: number): THREE.Mesh {
  const m = mesh(parent, new THREE.ConeGeometry(r, h, 5), mat, x, y, z, rx, ry, rz);
  return m;
}

// ---------------------------------------------------------------------------
// HUSK — fast melee infected
// ---------------------------------------------------------------------------

export function buildHusk(): EnemyModel {
  const group = new THREE.Group();
  const bodyMat = organicMat(0x24141a, 0x3a0d08, 0.7);
  const coreMat = glowMat(0xff5b2a, 3.4);
  const eyeMat = glowMat(0xffb45a, 3.8);
  const hitMeshes: THREE.Mesh[] = [];

  // Torso and shoulders
  const torso = mesh(group, sphereGeo(0.47, 16, 12, 0.2, 1.7), bodyMat, 0, 1.18, 0);
  torso.scale.set(0.92, 1.28, 0.72);
  hitMeshes.push(torso);
  for (const s of [-1, 1]) {
    const sh = mesh(group, sphereGeo(0.28, 12, 8, 0.25, 3 + s), bodyMat, s * 0.46, 1.48, 0.02);
    sh.scale.set(1.1, 0.95, 1.0);
    hitMeshes.push(sh);
    // Bone spurs on shoulders
    boneCone(group, boneMat(), 0.095, 0.72, s * 0.58, 1.92, -0.06, -0.22, 0, s * -0.48);
    boneCone(group, boneMat(), 0.06, 0.45, s * 0.35, 1.78, 0.02, -0.12, 0, s * -0.2);
  }
  // Head
  const head = mesh(group, sphereGeo(0.24, 12, 10, 0.16, 5.2), bodyMat, 0, 1.86, 0.12);
  head.scale.set(0.95, 1.08, 1.12);
  hitMeshes.push(head);
  // Jaw
  const jaw = mesh(group, new THREE.ConeGeometry(0.13, 0.3, 6), bodyMat, 0, 1.72, 0.3, Math.PI * 0.9, 0, 0);
  jaw.scale.set(1.25, 1, 0.7);
  // Core in the chest
  const coreMesh = mesh(group, new THREE.SphereGeometry(0.13, 12, 10), coreMat, 0, 1.3, 0.35, 0, 0, 0, false);
  coreMesh.scale.set(1, 1.3, 0.55);
  mesh(group, new THREE.TorusGeometry(0.17, 0.045, 7, 20), bodyMat, 0, 1.3, 0.34, 0, 0, 0, false);
  const coreSprite = sprite(0xff6a2e, 1.9, 0.95);
  coreSprite.position.set(0, 1.3, 0.46);
  group.add(coreSprite);
  // Eyes
  for (const s of [-1, 1]) {
    mesh(group, new THREE.SphereGeometry(0.04, 8, 6), eyeMat, s * 0.085, 1.9, 0.32, 0, 0, 0, false);
  }
  const eyeGlow = sprite(0xffa050, 1.5, 0.55);
  eyeGlow.position.set(0, 1.9, 0.36);
  group.add(eyeGlow);
  // Extra glowing growths on the back and ribs
  for (const [x, y, z, r] of [
    [-0.26, 1.55, -0.25, 0.06],
    [0.18, 1.42, -0.3, 0.05],
    [0.3, 1.12, -0.2, 0.045],
  ] as const) {
    mesh(group, new THREE.SphereGeometry(r, 8, 6), coreMat, x, y, z, 0, 0, 0, false);
  }

  // Arms (pivot at shoulders, reaching forward)
  const makeArm = (side: number): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.48, 1.46, 0.04);
    mesh(arm, new THREE.CapsuleGeometry(0.095, 0.46, 4, 8), bodyMat, side * 0.06, -0.12, 0.28, 1.12, 0, side * -0.08);
    mesh(arm, new THREE.CapsuleGeometry(0.072, 0.46, 4, 8), bodyMat, side * 0.05, -0.22, 0.66, 1.42, 0, 0);
    for (let i = -1; i <= 1; i++) {
      boneCone(arm, boneMat(), 0.03, 0.36, side * 0.05 + i * 0.055, -0.24, 1.0, Math.PI / 2 + 0.12, 0, i * -0.12);
    }
    group.add(arm);
    return arm;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // Legs
  for (const s of [-1, 1]) {
    mesh(group, new THREE.CapsuleGeometry(0.115, 0.5, 4, 8), bodyMat, s * 0.22, 0.5, 0.0, 0.22, 0, s * 0.12);
    mesh(group, new THREE.CapsuleGeometry(0.085, 0.36, 4, 8), bodyMat, s * 0.25, 0.19, 0.1, -0.12, 0, 0);
    mesh(group, new THREE.BoxGeometry(0.17, 0.08, 0.34), bodyMat, s * 0.25, 0.045, 0.16);
  }

  return { kind: 'husk', group, hitMeshes, bodyMat, coreMat, eyeMat, coreSprite, coreMesh, parts: { armL, armR, eyeGlow, jaw } };
}

// ---------------------------------------------------------------------------
// WARDEN — floating ranged sentinel
// ---------------------------------------------------------------------------

export function buildWarden(): EnemyModel {
  const group = new THREE.Group();
  const bodyMat = metalMat(0x242a33);
  const fleshMat = organicMat(0x1d1217, 0x2c0a07, 0.6);
  const coreMat = glowMat(0xff6a2c, 3.4);
  const eyeMat = glowMat(0xffd28a, 4.0);
  const hitMeshes: THREE.Mesh[] = [];
  const parts: Record<string, THREE.Object3D> = {};

  // Eye shell
  const shell = mesh(group, sphereGeo(0.48, 20, 14, 0.13, 8.3), bodyMat, 0, 0, 0);
  shell.scale.set(1, 0.96, 0.9);
  hitMeshes.push(shell);
  // Armor brow plates
  const brow = mesh(group, new THREE.TorusGeometry(0.5, 0.06, 8, 28, Math.PI * 1.25), fleshMat, 0, 0.02, 0.05, 0, 0, Math.PI * 0.875);
  brow.scale.set(1.05, 1.05, 1);
  parts.brow = brow;
  // Cornea / iris
  const socket = mesh(group, new THREE.TorusGeometry(0.27, 0.05, 10, 28), bodyMat, 0, 0, 0.4, 0, 0, 0, false);
  parts.socket = socket;
  const coreMesh = mesh(group, new THREE.SphereGeometry(0.19, 16, 12), coreMat, 0, 0, 0.41, 0, 0, 0, false);
  coreMesh.scale.z = 0.65;
  hitMeshes.push(coreMesh);
  const pupil = mesh(group, new THREE.SphereGeometry(0.075, 12, 8), eyeMat, 0, 0, 0.54, 0, 0, 0, false);
  pupil.scale.z = 0.5;
  const coreSprite = sprite(0xff7a35, 1.8, 1.25);
  coreSprite.position.set(0, 0, 0.6);
  group.add(coreSprite);

  // Rotating bands
  const haloA = new THREE.Group();
  mesh(haloA, new THREE.TorusGeometry(0.66, 0.05, 8, 36), bodyMat, 0, 0, 0, 0, 0, 0, false);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    mesh(haloA, new THREE.BoxGeometry(0.16, 0.11, 0.1), fleshMat, Math.cos(a) * 0.66, Math.sin(a) * 0.66, 0, 0, 0, 0, false);
    mesh(haloA, new THREE.BoxGeometry(0.06, 0.16, 0.11), coreMat, Math.cos(a + 0.5) * 0.66, Math.sin(a + 0.5) * 0.66, 0, 0, 0, 0, false);
  }
  group.add(haloA);
  parts.haloA = haloA;
  const haloB = new THREE.Group();
  mesh(haloB, new THREE.TorusGeometry(0.82, 0.03, 8, 40), fleshMat, 0, 0, 0, Math.PI / 2, 0, 0, false);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    mesh(haloB, new THREE.BoxGeometry(0.12, 0.3, 0.08), bodyMat, Math.cos(a) * 0.82, 0, Math.sin(a) * 0.82, 0, -a, 0, false);
    mesh(haloB, new THREE.SphereGeometry(0.07, 8, 6), coreMat, Math.cos(a + 1.05) * 0.82, 0, Math.sin(a + 1.05) * 0.82, 0, 0, 0, false);
  }
  group.add(haloB);
  parts.haloB = haloB;

  // Crown spikes and hanging tendrils
  const crown = new THREE.Group();
  for (const [x, rz, h] of [
    [-0.34, 0.5, 0.55],
    [-0.14, 0.22, 0.7],
    [0.14, -0.22, 0.7],
    [0.34, -0.5, 0.55],
  ] as const) {
    boneCone(crown, fleshMat, 0.07, h, x, 0.5 + h * 0.32, -0.12, -0.2, 0, rz);
  }
  group.add(crown);
  parts.crown = crown;
  for (const [x, z, len] of [
    [-0.22, -0.05, 0.6],
    [0.02, -0.16, 0.78],
    [0.24, -0.02, 0.62],
  ] as const) {
    mesh(group, new THREE.CapsuleGeometry(0.028, len, 4, 6), fleshMat, x, -0.52 - len * 0.35, z, 0.16, 0, -x * 0.5, false);
    mesh(group, new THREE.SphereGeometry(0.055, 8, 6), coreMat, x * 1.25, -0.58 - len * 0.75, z + 0.04, 0, 0, 0, false);
  }

  return { kind: 'warden', group, hitMeshes, bodyMat, coreMat, eyeMat, coreSprite, coreMesh, parts };
}

// ---------------------------------------------------------------------------
// CANTOR — the Choir's voice (boss)
// ---------------------------------------------------------------------------

export function buildCantor(): EnemyModel {
  const group = new THREE.Group();
  const bodyMat = organicMat(0x2a151a, 0x4a0d08, 0.85);
  const fleshDark = organicMat(0x160d12, 0x240706, 0.55);
  const metal = metalMat(0x2b2a2d);
  const bone = boneMat();
  const coreMat = glowMat(0xff5a24, 3.6);
  const eyeMat = glowMat(0xffc06a, 4.0);
  const hitMeshes: THREE.Mesh[] = [];
  const parts: Record<string, THREE.Object3D> = {};

  // Central body
  const body = mesh(group, sphereGeo(1.06, 24, 18, 0.13, 11.4), bodyMat, 0, 0, 0);
  body.scale.set(1.06, 1.2, 0.88);
  hitMeshes.push(body);

  // Rib-like armor plates wrapping the torso
  for (let i = 0; i < 5; i++) {
    const y = -0.7 + i * 0.36;
    const w = 1.5 - Math.abs(i - 2) * 0.2;
    const rib = mesh(group, new THREE.TorusGeometry(w * 0.55, 0.055, 6, 28, Math.PI), fleshDark, 0, y, 0.12, 0.1, 0, Math.PI, false);
    rib.scale.set(1.0, 0.75, 1);
  }

  // Chest weak point
  const socket = mesh(group, new THREE.TorusGeometry(0.5, 0.12, 10, 32), metal, 0, -0.02, 0.9, 0, 0, 0, false);
  parts.socket = socket;
  mesh(group, new THREE.TorusGeometry(0.36, 0.05, 8, 28), coreMat, 0, -0.02, 1.0, 0, 0, 0, false);
  const coreMesh = mesh(group, sphereGeo(0.34, 16, 12, 0.1, 2.2), coreMat, 0, -0.02, 0.98, 0, 0, 0, false);
  coreMesh.scale.set(1, 1.18, 0.62);
  coreMesh.name = 'weakspot';
  hitMeshes.push(coreMesh);
  const coreSprite = sprite(0xff6a2a, 2.2, 2.4);
  coreSprite.position.set(0, -0.02, 1.3);
  group.add(coreSprite);
  parts.coreSprite = coreSprite;

  // Pale mask with too many eyes
  const mask = mesh(group, sphereGeo(0.4, 16, 12, 0.08, 4.4), bone, 0, 0.78, 0.92);
  mask.scale.set(0.86, 1.2, 0.42);
  hitMeshes.push(mask);
  parts.mask = mask;
  for (const [ex, ey] of [
    [-0.16, 0.94],
    [0.16, 0.94],
    [-0.25, 0.7],
    [0.25, 0.7],
    [0, 0.82],
  ] as const) {
    mesh(group, new THREE.SphereGeometry(0.062, 10, 8), eyeMat, ex, ey, 1.1, 0, 0, 0, false);
  }
  // Vertical mouth slit
  mesh(group, new THREE.BoxGeometry(0.035, 0.34, 0.05), glowMat(0xff4a1e, 2.0), 0, 0.5, 1.08, 0.1, 0, 0, false);
  const eyeGlow = sprite(0xff9a45, 1.6, 1.6);
  eyeGlow.position.set(0, 0.8, 1.2);
  group.add(eyeGlow);
  parts.eyeGlow = eyeGlow;

  // Crown of horns
  const crown = new THREE.Group();
  crown.position.set(0, 1.2, 0.15);
  const hornSpecs: [number, number, number, number, number][] = [
    [-0.72, 0.34, 0.16, 1.9, 0.38],
    [0.72, 0.34, 0.16, 1.9, -0.38],
    [-0.44, 0.5, 0.12, 1.5, 0.6],
    [0.44, 0.5, 0.12, 1.5, -0.6],
    [-0.2, 0.6, 0.09, 1.15, 0.85],
    [0.2, 0.6, 0.09, 1.15, -0.85],
    [0, 0.64, 0.085, 0.95, 0],
  ];
  for (const [x, y, r, h, rz] of hornSpecs) {
    const horn = boneCone(crown, fleshDark, r, h, x + Math.sin(-rz) * h * 0.32, y + Math.cos(rz) * h * 0.38, 0, -0.18, 0, rz);
    horn.castShadow = false;
    const tip = mesh(crown, new THREE.SphereGeometry(r * 0.42, 8, 6), coreMat, x + Math.sin(-rz) * h * 0.66, y + Math.cos(rz) * h * 0.82, 0.04, 0, 0, 0, false);
    tip.scale.setScalar(1);
  }
  group.add(crown);
  parts.crown = crown;

  // Three great rotating halos with rune blocks
  const makeHalo = (radius: number, tube: number, count: number, runeW: number, runeH: number, withGlow: boolean): THREE.Group => {
    const hg = new THREE.Group();
    mesh(hg, new THREE.TorusGeometry(radius, tube, 10, 84), metal, 0, 0, 0, 0, 0, 0, false);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const mat = withGlow && i % 2 === 0 ? coreMat : fleshDark;
      const rune = mesh(hg, new THREE.BoxGeometry(runeW, runeH, tube * 2.2), mat, Math.cos(a) * radius, Math.sin(a) * radius, 0, 0, 0, a + Math.PI / 2, false);
      rune.scale.set(1, 1, 1);
    }
    group.add(hg);
    return hg;
  };
  const haloA = makeHalo(2.05, 0.075, 12, 0.16, 0.3, true);
  haloA.rotation.set(0.42, 0.16, 0.25);
  parts.haloA = haloA;
  const haloB = makeHalo(2.68, 0.05, 16, 0.1, 0.42, true);
  haloB.rotation.set(-0.52, 0.22, 0.1);
  parts.haloB = haloB;
  const haloC = makeHalo(3.3, 0.036, 8, 0.22, 0.22, false);
  haloC.rotation.set(0.14, -0.18, -0.32);
  parts.haloC = haloC;

  // Arms with claws
  const makeArm = (side: number): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 1.02, 0.38, 0.08);
    mesh(arm, new THREE.CapsuleGeometry(0.18, 0.95, 5, 10), bodyMat, side * 0.42, -0.34, 0.28, 0.7, 0, side * 0.82);
    mesh(arm, new THREE.CapsuleGeometry(0.125, 0.95, 5, 10), fleshDark, side * 1.02, -0.78, 0.66, 1.15, 0, side * 0.12);
    for (let i = 0; i < 4; i++) {
      boneCone(arm, bone, 0.052, 0.62 + i * 0.06, side * (1.06 + (i - 1.5) * 0.1), -0.86, 1.32 + i * 0.02, Math.PI / 2 + 0.3, 0, side * (i - 1.5) * -0.08);
    }
    mesh(arm, new THREE.BoxGeometry(0.07, 0.07, 0.7), coreMat, side * 0.68, -0.24, 0.42, 0.55, 0, side * 0.7, false);
    group.add(arm);
    return arm;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);
  parts.armL = armL;
  parts.armR = armR;

  // Robe of hanging tendrils
  const tendrils = new THREE.Group();
  const tendrilMat = organicMat(0x1a1015, 0x2e0906, 0.5);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2;
    const rad = 0.55 + (i % 3) * 0.22;
    const x0 = Math.cos(a) * rad;
    const z0 = Math.sin(a) * rad * 0.8;
    const len = 2.2 + (i % 4) * 0.28;
    const pts = [
      new THREE.Vector3(x0, -0.7, z0),
      new THREE.Vector3(x0 * 1.35, -0.7 - len * 0.35, z0 + Math.sin(i) * 0.25),
      new THREE.Vector3(x0 * 1.1 + Math.sin(i * 2) * 0.25, -0.7 - len * 0.7, z0 * 1.1),
      new THREE.Vector3(x0 * 0.8 + Math.sin(i * 3) * 0.3, -0.7 - len, z0 * 0.85 + Math.cos(i) * 0.2),
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 18, 0.1 - (i % 3) * 0.02, 7, false);
    const tm = new THREE.Mesh(tube, tendrilMat);
    tendrils.add(tm);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), coreMat);
    tip.position.copy(pts[3]);
    tendrils.add(tip);
  }
  group.add(tendrils);
  parts.tendrils = tendrils;

  // Debris caught in its orbit
  const debris = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16 + (i % 3) * 0.08, 0), i % 2 ? fleshDark : bodyMat);
    rock.position.set(Math.cos(a) * (2.2 + (i % 3) * 0.4), Math.sin(a * 2.1) * 1.4, Math.sin(a) * 1.3);
    rock.rotation.set(a, a * 1.7, a * 0.6);
    debris.add(rock);
  }
  group.add(debris);
  parts.debris = debris;

  return { kind: 'cantor', group, hitMeshes, weakMesh: coreMesh, bodyMat, coreMat, eyeMat, coreSprite, coreMesh, parts };
}
