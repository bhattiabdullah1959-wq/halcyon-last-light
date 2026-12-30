import * as THREE from 'three';
import { getFlashTexture, hdr } from './textures';

export type WeaponId = 'pistol' | 'rifle' | 'shotgun';

export interface WeaponDef {
  id: WeaponId;
  slot: number;
  name: string;
  code: string;
  blurb: string;
  magSize: number;
  reserveStart: number;
  reserveMax: number;
  damage: number;
  rpm: number;
  auto: boolean;
  pellets: number;
  spreadHip: number;
  spreadAds: number;
  reloadTime: number;
  range: number;
  kick: number;
  pitchKick: number;
  accent: number;
  tracer: number;
}

export const WEAPON_DEFS: Record<WeaponId, WeaponDef> = {
  pistol: {
    id: 'pistol',
    slot: 0,
    name: 'VK-7 ARC PISTOL',
    code: 'SIDEARM',
    blurb: 'Accurate semi-auto. Never runs dry for long.',
    magSize: 12,
    reserveStart: 60,
    reserveMax: 144,
    damage: 38,
    rpm: 310,
    auto: false,
    pellets: 1,
    spreadHip: 0.006,
    spreadAds: 0.0015,
    reloadTime: 1.0,
    range: 90,
    kick: 0.055,
    pitchKick: 0.045,
    accent: 0x7fe7ff,
    tracer: 0xffd9a8,
  },
  rifle: {
    id: 'rifle',
    slot: 1,
    name: 'MR-9 MIRAGE',
    code: 'PULSE RIFLE',
    blurb: 'Full-auto. Fast, hungry, made for corridors.',
    magSize: 30,
    reserveStart: 90,
    reserveMax: 270,
    damage: 20,
    rpm: 620,
    auto: true,
    pellets: 1,
    spreadHip: 0.014,
    spreadAds: 0.0035,
    reloadTime: 1.65,
    range: 100,
    kick: 0.028,
    pitchKick: 0.022,
    accent: 0x7fe7ff,
    tracer: 0xbfe9ff,
  },
  shotgun: {
    id: 'shotgun',
    slot: 2,
    name: 'BREACHER 12',
    code: 'SCATTERGUN',
    blurb: 'Nine pellets. Point blank is a promise.',
    magSize: 6,
    reserveStart: 18,
    reserveMax: 60,
    damage: 13,
    rpm: 92,
    auto: false,
    pellets: 9,
    spreadHip: 0.07,
    spreadAds: 0.048,
    reloadTime: 1.9,
    range: 38,
    kick: 0.12,
    pitchKick: 0.085,
    accent: 0xff8a3d,
    tracer: 0xffc27a,
  },
};

export const WEAPON_ORDER: WeaponId[] = ['pistol', 'rifle', 'shotgun'];

export interface WeaponModel {
  id: WeaponId;
  group: THREE.Group;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  adsPos: THREE.Vector3;
  adsRot: THREE.Euler;
  muzzle: THREE.Vector3;
  flash: THREE.Group;
  flashMat: THREE.MeshBasicMaterial;
  slide?: THREE.Mesh;
  pump?: THREE.Mesh;
}

interface Mats {
  metal: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  polymer: THREE.MeshStandardMaterial;
  glove: THREE.MeshStandardMaterial;
  suit: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  hazard: THREE.MeshStandardMaterial;
  cyan: THREE.MeshBasicMaterial;
  orange: THREE.MeshBasicMaterial;
  glass: THREE.MeshBasicMaterial;
}

/** The rig lives on this layer so the floor reflection pass skips it. */
export const RIG_LAYER = 2;

let hazardCache: THREE.CanvasTexture | null = null;

/** Worn amber-and-black hazard stripes for ID tabs welded onto each weapon. */
function hazardTexture(): THREE.CanvasTexture {
  if (hazardCache) return hazardCache;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#d9962a';
    g.fillRect(0, 0, 64, 32);
    g.fillStyle = '#14181d';
    for (let i = -32; i < 80; i += 16) {
      g.beginPath();
      g.moveTo(i, 32);
      g.lineTo(i + 8, 32);
      g.lineTo(i + 40, 0);
      g.lineTo(i + 32, 0);
      g.closePath();
      g.fill();
    }
    // Scuffs and a chipped corner so the tab reads as painted metal, not vector art.
    g.fillStyle = 'rgba(14, 17, 21, 0.4)';
    g.fillRect(6, 22, 22, 3);
    g.fillRect(38, 8, 16, 2);
    g.fillStyle = '#2c343c';
    g.fillRect(56, 26, 8, 6);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  hazardCache = t;
  return t;
}

function makeMats(): Mats {
  return {
    metal: new THREE.MeshStandardMaterial({ color: 0x323f4b, metalness: 0.88, roughness: 0.42, envMapIntensity: 1.8 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x10161d, metalness: 0.68, roughness: 0.56, envMapIntensity: 1.4 }),
    polymer: new THREE.MeshStandardMaterial({ color: 0x11151a, metalness: 0.15, roughness: 0.84, envMapIntensity: 1.1 }),
    glove: new THREE.MeshStandardMaterial({ color: 0x1b1c1e, metalness: 0.1, roughness: 0.8, envMapIntensity: 1.0 }),
    suit: new THREE.MeshStandardMaterial({ color: 0x131b23, metalness: 0.25, roughness: 0.74, envMapIntensity: 1.0 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8b98a4, metalness: 0.95, roughness: 0.28, envMapIntensity: 2.0 }),
    hazard: new THREE.MeshStandardMaterial({ map: hazardTexture(), metalness: 0.25, roughness: 0.62, envMapIntensity: 0.9 }),
    cyan: new THREE.MeshBasicMaterial({ color: hdr(0x7fe7ff, 2.4), toneMapped: false }),
    orange: new THREE.MeshBasicMaterial({ color: hdr(0xff7a2e, 2.6), toneMapped: false }),
    glass: new THREE.MeshBasicMaterial({
      color: hdr(0x7fe7ff, 0.55),
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    }),
  };
}

function box(parent: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function cyl(parent: THREE.Object3D, rt: number, rb: number, len: number, mat: THREE.Material, x: number, y: number, z: number, seg = 16): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, len, seg), mat);
  m.position.set(x, y, z);
  m.rotation.x = Math.PI / 2;
  parent.add(m);
  return m;
}

function sphere(parent: THREE.Object3D, r: number, mat: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}

function bolt(parent: THREE.Object3D, mat: THREE.Material, x: number, y: number, z: number, axis: 'y' | 'x' = 'y'): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.012, 6), mat);
  m.position.set(x, y, z);
  if (axis === 'x') m.rotation.z = Math.PI / 2;
  parent.add(m);
  return m;
}

function addRightArm(g: THREE.Group, m: Mats, gx: number, gy: number, gz: number, rx = -0.2): void {
  // Glove wrapped around the grip.
  sphere(g, 0.058, m.glove, gx + 0.008, gy, gz, 0.92, 1.55, 1.05).rotation.x = rx;
  box(g, 0.095, 0.035, 0.08, m.cyan, gx + 0.03, gy - 0.005, gz + 0.01, rx, 0, 0);
  // Armoured knuckle plates and a steel plate across the back of the hand.
  for (let i = 0; i < 3; i++) box(g, 0.022, 0.038, 0.024, m.dark, gx + 0.052, gy + 0.02 - i * 0.004, gz - 0.036 + i * 0.03, rx, 0, 0);
  box(g, 0.012, 0.06, 0.08, m.steel, gx + 0.058, gy - 0.012, gz + 0.012, rx, 0, 0);
  // Forearm dropping out of the bottom-right of the frame.
  box(g, 0.086, 0.09, 0.46, m.suit, gx + 0.075, gy - 0.14, gz + 0.24, 0.6, -0.12, -0.08);
  box(g, 0.092, 0.03, 0.42, m.dark, gx + 0.079, gy - 0.155, gz + 0.25, 0.6, -0.12, -0.08);
  // Cuff band, emergency tab and a wrist terminal that glows against the suit.
  box(g, 0.094, 0.038, 0.026, m.orange, gx + 0.072, gy - 0.128, gz + 0.172, 0.6, -0.12, -0.08);
  box(g, 0.034, 0.06, 0.1, m.dark, gx + 0.088, gy - 0.09, gz + 0.118, 0.55, -0.12, -0.08);
  box(g, 0.008, 0.024, 0.06, m.cyan, gx + 0.106, gy - 0.082, gz + 0.113, 0.55, -0.12, -0.08);
  box(g, 0.096, 0.1, 0.11, m.glove, gx + 0.038, gy - 0.075, gz + 0.1, 0.55, -0.1, -0.05);
}

function addLeftArm(g: THREE.Group, m: Mats, x: number, y: number, z: number): void {
  // Forearm reaching in from the lower left to the handguard.
  box(g, 0.082, 0.085, 0.48, m.suit, x - 0.1, y - 0.115, z + 0.24, 0.58, 0.32, 0.3);
  box(g, 0.088, 0.028, 0.44, m.dark, x - 0.105, y - 0.135, z + 0.245, 0.58, 0.32, 0.3);
  // Cuff band with a suit status light, then the support hand.
  box(g, 0.09, 0.036, 0.026, m.dark, x - 0.082, y - 0.112, z + 0.168, 0.58, 0.32, 0.3);
  box(g, 0.014, 0.018, 0.04, m.cyan, x - 0.064, y - 0.09, z + 0.168, 0.58, 0.32, 0.3);
  sphere(g, 0.055, m.glove, x - 0.012, y, z + 0.02, 1.25, 0.9, 1.25);
  box(g, 0.09, 0.03, 0.07, m.orange, x - 0.012, y - 0.008, z + 0.02, 0, 0.3, 0);
  box(g, 0.066, 0.016, 0.03, m.steel, x - 0.012, y + 0.036, z + 0.02, 0, 0.3, 0);
}

function addFlash(g: THREE.Group, color: number): { flash: THREE.Group; mat: THREE.MeshBasicMaterial } {
  const flash = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    map: getFlashTexture(),
    color: hdr(color, 3.2),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const a = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), mat);
  a.renderOrder = 20;
  const b = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.1), mat);
  b.position.z = -0.02;
  b.renderOrder = 20;
  flash.add(a, b);
  flash.visible = false;
  g.add(flash);
  return { flash, mat };
}

interface Built {
  group: THREE.Group;
  muzzle: THREE.Vector3;
  flash: THREE.Group;
  flashMat: THREE.MeshBasicMaterial;
  slide?: THREE.Mesh;
  pump?: THREE.Mesh;
}

function buildPistol(m: Mats, withHands: boolean): Built {
  const g = new THREE.Group();
  // Slide and rail
  box(g, 0.076, 0.088, 0.36, m.metal, 0, 0.075, -0.17);
  box(g, 0.042, 0.02, 0.28, m.dark, 0, 0.128, -0.17);
  // Rear serrations
  for (let i = 0; i < 4; i++) box(g, 0.079, 0.07, 0.008, m.dark, 0, 0.075, -0.02 - i * 0.02);
  // Compensator housing
  box(g, 0.084, 0.068, 0.1, m.dark, 0, 0.078, -0.375);
  box(g, 0.01, 0.016, 0.075, m.cyan, -0.043, 0.1, -0.375);
  box(g, 0.01, 0.016, 0.075, m.cyan, 0.043, 0.1, -0.375);
  cyl(g, 0.021, 0.021, 0.06, m.dark, 0, 0.076, -0.41, 12);
  // Frame
  box(g, 0.066, 0.05, 0.25, m.dark, 0, 0.024, -0.12);
  // Trigger guard
  box(g, 0.014, 0.012, 0.09, m.dark, 0, -0.038, -0.075);
  box(g, 0.012, 0.05, 0.012, m.dark, 0, -0.014, -0.116);
  box(g, 0.012, 0.045, 0.012, m.metal, 0, -0.015, -0.075, 0.25, 0, 0);
  // Grip
  box(g, 0.07, 0.19, 0.085, m.polymer, 0, -0.07, 0.035, -0.22);
  box(g, 0.074, 0.02, 0.075, m.orange, 0, -0.105, 0.055, -0.22);
  box(g, 0.077, 0.022, 0.105, m.dark, 0, -0.172, 0.058, -0.22);
  // Grip panel lines, steel butt plate and the hazard tab on the slide.
  box(g, 0.073, 0.012, 0.076, m.dark, 0, -0.042, 0.049, -0.22);
  box(g, 0.073, 0.012, 0.076, m.dark, 0, -0.14, 0.068, -0.22);
  box(g, 0.058, 0.024, 0.012, m.steel, 0, -0.19, 0.083, -0.22);
  box(g, 0.004, 0.036, 0.085, m.hazard, -0.039, 0.056, -0.12);
  box(g, 0.004, 0.036, 0.085, m.hazard, 0.039, 0.056, -0.12);
  // Ejection port with the barrel hood showing through it.
  box(g, 0.006, 0.03, 0.085, m.dark, 0.0395, 0.092, -0.115);
  box(g, 0.004, 0.016, 0.06, m.steel, 0.042, 0.092, -0.115);
  // Front cocking serrations.
  for (let i = 0; i < 3; i++) box(g, 0.08, 0.062, 0.008, m.dark, 0, 0.075, -0.3 - i * 0.018);
  for (const z of [-0.03, -0.2]) {
    bolt(g, m.steel, -0.035, 0.028, z, 'x');
    bolt(g, m.steel, 0.035, 0.028, z, 'x');
  }
  // Sights (glowing dots)
  box(g, 0.012, 0.016, 0.02, m.dark, -0.026, 0.142, 0.0);
  box(g, 0.012, 0.016, 0.02, m.dark, 0.026, 0.142, 0.0);
  box(g, 0.008, 0.012, 0.02, m.dark, 0, 0.144, -0.345);
  sphere(g, 0.007, m.cyan, -0.026, 0.15, 0.002);
  sphere(g, 0.007, m.cyan, 0.026, 0.15, 0.002);
  sphere(g, 0.007, m.cyan, 0, 0.152, -0.345);
  if (withHands) addRightArm(g, m, 0, -0.075, 0.04);
  const f = addFlash(g, 0xffb45a);
  f.flash.position.set(0, 0.076, -0.45);
  return { group: g, muzzle: new THREE.Vector3(0, 0.076, -0.45), flash: f.flash, flashMat: f.mat, slide: g.children[0] as THREE.Mesh };
}

function buildRifle(m: Mats, withHands: boolean): Built {
  const g = new THREE.Group();
  // Receiver
  box(g, 0.072, 0.098, 0.42, m.metal, 0, 0.06, -0.1);
  box(g, 0.05, 0.028, 0.3, m.dark, 0, 0.122, -0.06);
  box(g, 0.074, 0.04, 0.12, m.polymer, 0, 0.035, -0.28);
  // Ejection port glow
  box(g, 0.008, 0.022, 0.075, m.cyan, 0.038, 0.075, -0.08);
  // Handguard
  box(g, 0.068, 0.08, 0.34, m.dark, 0, 0.068, -0.43);
  for (let i = 0; i < 4; i++) {
    const z = -0.31 - i * 0.075;
    box(g, 0.072, 0.012, 0.04, m.cyan, 0, 0.068, z);
    box(g, 0.074, 0.03, 0.012, m.polymer, 0, 0.068, z - 0.028);
  }
  // Barrel + muzzle brake
  cyl(g, 0.017, 0.017, 0.28, m.metal, 0, 0.07, -0.74, 12);
  box(g, 0.054, 0.052, 0.1, m.dark, 0, 0.07, -0.89);
  box(g, 0.058, 0.014, 0.02, m.cyan, 0, 0.07, -0.935);
  // Stock
  box(g, 0.056, 0.1, 0.26, m.polymer, 0, 0.035, 0.26);
  box(g, 0.05, 0.032, 0.18, m.dark, 0, 0.098, 0.25);
  box(g, 0.07, 0.15, 0.036, m.dark, 0, 0.012, 0.4);
  box(g, 0.074, 0.02, 0.03, m.cyan, 0, 0.06, 0.41);
  // Grip and trigger
  box(g, 0.058, 0.17, 0.078, m.polymer, 0, -0.075, 0.07, -0.22);
  box(g, 0.014, 0.012, 0.1, m.dark, 0, -0.04, -0.02);
  box(g, 0.012, 0.05, 0.012, m.dark, 0, -0.015, -0.06);
  box(g, 0.012, 0.05, 0.012, m.metal, 0, -0.015, -0.01, 0.3, 0, 0);
  // Magazine
  box(g, 0.056, 0.18, 0.11, m.dark, 0, -0.075, -0.12, 0.16);
  box(g, 0.06, 0.018, 0.09, m.cyan, 0, -0.115, -0.1, 0.16);
  box(g, 0.06, 0.014, 0.1, m.steel, 0, -0.164, -0.134, 0.16);
  // Top rail teeth in front of the sight, hex bolts on the handguard.
  for (let i = 0; i < 6; i++) box(g, 0.056, 0.01, 0.02, m.dark, 0, 0.14, -0.196 - i * 0.042);
  for (const z of [-0.31, -0.41, -0.51]) {
    bolt(g, m.steel, -0.037, 0.042, z, 'x');
    bolt(g, m.steel, 0.037, 0.042, z, 'x');
  }
  // Hazard plates on the receiver, a serial plate and the charging handle.
  box(g, 0.004, 0.034, 0.1, m.hazard, -0.038, 0.048, 0.02);
  box(g, 0.004, 0.034, 0.1, m.hazard, 0.038, 0.048, 0.02);
  box(g, 0.004, 0.018, 0.07, m.steel, 0.0375, 0.05, -0.17);
  box(g, 0.034, 0.018, 0.05, m.steel, 0.052, 0.1, -0.12);
  box(g, 0.018, 0.032, 0.022, m.steel, 0.07, 0.1, -0.12);
  // Cheek pad and ribbed butt pad on the stock.
  box(g, 0.058, 0.014, 0.16, m.dark, 0, 0.09, 0.27);
  for (let i = 0; i < 3; i++) box(g, 0.064, 0.018, 0.01, m.polymer, 0, 0.07 - i * 0.045, 0.42);
  bolt(g, m.steel, -0.03, 0.04, 0.32, 'x');
  bolt(g, m.steel, 0.03, 0.04, 0.32, 'x');
  // Holo sight
  box(g, 0.06, 0.022, 0.12, m.dark, 0, 0.142, -0.08);
  box(g, 0.014, 0.08, 0.09, m.metal, -0.039, 0.185, -0.08);
  box(g, 0.014, 0.08, 0.09, m.metal, 0.039, 0.185, -0.08);
  box(g, 0.092, 0.014, 0.09, m.metal, 0, 0.228, -0.08);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.062), m.glass);
  glass.position.set(0, 0.184, -0.078);
  g.add(glass);
  box(g, 0.013, 0.013, 0.006, m.cyan, 0, 0.184, -0.073);
  box(g, 0.004, 0.03, 0.004, m.cyan, 0, 0.184, -0.073, 0, 0, 0);
  if (withHands) {
    addRightArm(g, m, 0, -0.075, 0.07);
    addLeftArm(g, m, -0.012, -0.01, -0.42);
  }
  const f = addFlash(g, 0x9fe6ff);
  f.flash.position.set(0, 0.07, -0.975);
  return { group: g, muzzle: new THREE.Vector3(0, 0.07, -0.975), flash: f.flash, flashMat: f.mat };
}

function buildShotgun(m: Mats, withHands: boolean): Built {
  const g = new THREE.Group();
  // Receiver
  box(g, 0.088, 0.112, 0.36, m.metal, 0, 0.06, -0.06);
  box(g, 0.092, 0.03, 0.2, m.dark, 0, 0.122, -0.06);
  // Barrel + mag tube
  cyl(g, 0.031, 0.031, 0.58, m.metal, 0, 0.11, -0.5, 16);
  cyl(g, 0.026, 0.026, 0.5, m.dark, 0, 0.052, -0.47, 14);
  cyl(g, 0.022, 0.022, 0.06, m.dark, 0, 0.11, -0.8, 12);
  // Heat shield
  box(g, 0.078, 0.028, 0.3, m.dark, 0, 0.145, -0.48);
  for (let i = 0; i < 5; i++) box(g, 0.082, 0.008, 0.024, m.orange, 0, 0.128, -0.36 - i * 0.055);
  box(g, 0.086, 0.096, 0.045, m.metal, 0, 0.085, -0.745);
  // Pump
  const pump = box(g, 0.094, 0.082, 0.19, m.polymer, 0, 0.024, -0.43);
  for (let i = 0; i < 4; i++) box(pump, 0.1, 0.012, 0.02, m.cyan, 0, 0.02, -0.065 + i * 0.045);
  // Stock
  box(g, 0.062, 0.11, 0.28, m.polymer, 0, 0.03, 0.25);
  box(g, 0.052, 0.03, 0.18, m.dark, 0, 0.092, 0.24);
  box(g, 0.078, 0.16, 0.036, m.dark, 0, 0.008, 0.4);
  box(g, 0.082, 0.02, 0.03, m.orange, 0, 0.075, 0.405);
  // Grip
  box(g, 0.064, 0.17, 0.082, m.polymer, 0, -0.075, 0.08, -0.22);
  box(g, 0.014, 0.012, 0.1, m.dark, 0, -0.04, -0.01);
  box(g, 0.012, 0.05, 0.012, m.metal, 0, -0.015, 0.0, 0.3, 0, 0);
  // Spare shells on the left side of the receiver, held by a steel card.
  for (let i = 0; i < 4; i++) {
    cyl(g, 0.017, 0.017, 0.062, m.orange, -0.057, 0.03 + (i % 2) * 0.06, -0.02 + Math.floor(i / 2) * 0.09, 10);
    cyl(g, 0.018, 0.018, 0.012, m.metal, -0.057, 0.03 + (i % 2) * 0.06, -0.052 + Math.floor(i / 2) * 0.09, 10);
  }
  box(g, 0.01, 0.022, 0.2, m.dark, -0.073, 0.06, 0.015);
  for (const z of [0.005, 0.095]) box(g, 0.012, 0.05, 0.014, m.steel, -0.068, 0.06, z);
  // Hazard tabs on the receiver and stock, hex bolts, barrel clamp.
  box(g, 0.004, 0.05, 0.12, m.hazard, 0.045, 0.04, -0.1);
  box(g, 0.004, 0.05, 0.14, m.hazard, 0.032, 0.045, 0.27);
  box(g, 0.004, 0.05, 0.14, m.hazard, -0.032, 0.045, 0.27);
  bolt(g, m.steel, 0.045, 0.1, -0.2, 'x');
  bolt(g, m.steel, 0.045, 0.1, 0.06, 'x');
  bolt(g, m.steel, -0.045, 0.1, 0.09, 'x');
  bolt(g, m.steel, 0.045, 0.02, 0.06, 'x');
  box(g, 0.076, 0.02, 0.032, m.steel, 0, 0.08, -0.68);
  // Sights
  box(g, 0.014, 0.02, 0.022, m.dark, 0, 0.164, 0.04);
  box(g, 0.012, 0.024, 0.024, m.dark, 0, 0.168, -0.73);
  sphere(g, 0.008, m.orange, 0, 0.174, 0.04);
  sphere(g, 0.008, m.orange, 0, 0.18, -0.73);
  if (withHands) {
    addRightArm(g, m, 0, -0.075, 0.08);
    addLeftArm(g, m, -0.01, -0.018, -0.42);
  }
  const f = addFlash(g, 0xff9a45);
  f.flash.position.set(0, 0.11, -0.86);
  return { group: g, muzzle: new THREE.Vector3(0, 0.11, -0.86), flash: f.flash, flashMat: f.mat, pump };
}

function assemble(id: WeaponId, mats: Mats, withHands: boolean): Built {
  if (id === 'pistol') return buildPistol(mats, withHands);
  if (id === 'rifle') return buildRifle(mats, withHands);
  return buildShotgun(mats, withHands);
}

export interface WeaponRig {
  root: THREE.Group;
  models: Record<WeaponId, WeaponModel>;
}

/** First-person rig. Lives in camera space so it moves with the view. */
export function buildWeaponRig(camera: THREE.Camera): WeaponRig {
  const root = new THREE.Group();
  root.name = 'weapon-rig';
  camera.add(root);
  const mats = makeMats();
  const models = {} as Record<WeaponId, WeaponModel>;
  const base: Record<WeaponId, { pos: [number, number, number]; rot: [number, number, number]; adsPos: [number, number, number]; adsRot: [number, number, number] }> = {
    pistol: { pos: [0.23, -0.195, -0.48], rot: [0.02, 0.075, -0.015], adsPos: [0, -0.142, -0.34], adsRot: [0, 0, 0] },
    rifle: { pos: [0.235, -0.205, -0.47], rot: [0.02, 0.075, -0.02], adsPos: [0, -0.184, -0.3], adsRot: [0, 0, 0] },
    shotgun: { pos: [0.235, -0.195, -0.47], rot: [0.02, 0.07, -0.02], adsPos: [0, -0.168, -0.32], adsRot: [0, 0, 0] },
  };
  for (const id of WEAPON_ORDER) {
    const built = assemble(id, mats, true);
    built.group.visible = false;
    root.add(built.group);
    const b = base[id];
    models[id] = {
      id,
      group: built.group,
      basePos: new THREE.Vector3(...b.pos),
      baseRot: new THREE.Euler(...b.rot),
      adsPos: new THREE.Vector3(...b.adsPos),
      adsRot: new THREE.Euler(...b.adsRot),
      muzzle: built.muzzle,
      flash: built.flash,
      flashMat: built.flashMat,
      slide: built.slide,
      pump: built.pump,
    };
  }
  return { root, models };
}

/** Simplified prop version for armory racks. Faces -Z, origin at the grip. */
export function buildWeaponProp(id: WeaponId): THREE.Group {
  const mats = makeMats();
  const built = assemble(id, mats, false);
  built.group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
    }
  });
  built.flash.visible = false;
  return built.group;
}
