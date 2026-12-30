import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { getBeamTexture, getGlowTexture, hdr } from './textures';
import { buildWeaponProp, RIG_LAYER, type WeaponId } from './weapons';

/**
 * Wet-floor shader for the Reflector pass. The reflector renders the scene
 * mirrored at low resolution; this shader keeps only the refracted pools: a
 * procedural puddle field, a sharp shoreline, rain rings and a short vertical
 * smear so neon streaks run down the wet asphalt. Output is additive HDR.
 */
const WET_SHADER = {
  name: 'WetFloorShader',
  uniforms: {
    color: { value: null as THREE.Color | null },
    tDiffuse: { value: null as THREE.Texture | null },
    textureMatrix: { value: null as THREE.Matrix4 | null },
    uTime: { value: 0 },
    uWet: { value: 1 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    varying vec2 vLocal;
    void main() {
      vUv = textureMatrix * vec4( position, 1.0 );
      vLocal = uv;
      vWorld = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uWet;
    varying vec4 vUv;
    varying vec3 vWorld;
    varying vec2 vLocal;
    float hash21( vec2 p ) {
      p = fract( p * vec2( 123.34, 456.21 ) );
      p += dot( p, p + 45.32 );
      return fract( p.x * p.y );
    }
    float vnoise( vec2 p ) {
      vec2 i = floor( p );
      vec2 f = fract( p );
      f = f * f * ( 3.0 - 2.0 * f );
      float a = hash21( i );
      float b = hash21( i + vec2( 1.0, 0.0 ) );
      float c = hash21( i + vec2( 0.0, 1.0 ) );
      float d = hash21( i + vec2( 1.0, 1.0 ) );
      return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
    }
    float fbm( vec2 p ) {
      float s = 0.0;
      float a = 0.5;
      for ( int i = 0; i < 4; i++ ) {
        s += a * vnoise( p );
        p = p * 2.03 + vec2( 11.7, 5.3 );
        a *= 0.5;
      }
      return s;
    }
    void main() {
      vec2 p = vWorld.xz;
      float n = fbm( p * 0.42 + vec2( 2.3, 8.1 ) ) + 0.22 * fbm( p * 1.7 + vec2( 5.0, 1.0 ) );
      float edge = smoothstep( 0.0, 0.1, vLocal.x ) * smoothstep( 1.0, 0.9, vLocal.x ) * smoothstep( 0.0, 0.1, vLocal.y ) * smoothstep( 1.0, 0.9, vLocal.y );
      float wet = smoothstep( 0.6, 0.8, n ) * edge * uWet;
      vec2 uv = vUv.xy / max( 0.0001, vUv.w );
      float r1 = sin( p.x * 7.0 + uTime * 4.6 ) + sin( p.y * 9.0 - uTime * 3.9 ) + sin( ( p.x + p.y ) * 13.0 + uTime * 6.3 );
      uv += vec2( r1 * 0.0011, r1 * 0.0007 );
      vec3 refl = texture2D( tDiffuse, uv ).rgb;
      refl += texture2D( tDiffuse, uv + vec2( 0.0, 0.012 ) ).rgb * 0.35;
      refl /= 1.35;
      gl_FragColor = vec4( refl * color, wet );
    }`,
};

export type GateId = 'A' | 'B' | 'C';

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface GateNode {
  id: GateId;
  group: THREE.Group;
  barrier: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  collider: AABB;
  open: boolean;
  amount: number;
  height: number;
}

export interface RackNode {
  id: 'rifle' | 'shotgun';
  group: THREE.Group;
  weapon: THREE.Group;
  ring: THREE.Mesh;
  stripMat: THREE.MeshBasicMaterial;
  state: 'hidden' | 'ready' | 'taken';
  pos: THREE.Vector3;
}

export interface ShardNode {
  id: string;
  index: number;
  group: THREE.Group;
  crystal: THREE.Mesh;
  sprite: THREE.Sprite;
  ring: THREE.Mesh;
  light: THREE.PointLight;
  collected: boolean;
  baseY: number;
  pos: THREE.Vector3;
}

interface Surface {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  rough: THREE.CanvasTexture;
}

interface WorldMats {
  floorCryo: THREE.MeshStandardMaterial;
  wallCryo: THREE.MeshStandardMaterial;
  ceil: THREE.MeshStandardMaterial;
  corridorFloor: THREE.MeshStandardMaterial;
  corridorWall: THREE.MeshStandardMaterial;
  floorOrchard: THREE.MeshStandardMaterial;
  wallOrchard: THREE.MeshStandardMaterial;
  floorCore: THREE.MeshStandardMaterial;
  wallCore: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  metalTrim: THREE.MeshStandardMaterial;
  hazard: THREE.MeshBasicMaterial;
  soil: THREE.MeshStandardMaterial;
  root: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  glowCyan: THREE.MeshBasicMaterial;
  glowOrange: THREE.MeshBasicMaterial;
  glowWhite: THREE.MeshBasicMaterial;
  podGlass: THREE.MeshPhysicalMaterial;
  suitPod: THREE.MeshStandardMaterial;
  bone: THREE.MeshStandardMaterial;
}

interface SolidOpts {
  parent?: THREE.Object3D;
  ray?: boolean;
  cast?: boolean;
  recv?: boolean;
  collider?: AABB;
  rx?: number;
  ry?: number;
  rz?: number;
}

const AREAS: AABB[] = [
  { minX: -11.25, maxX: 11.25, minZ: -11.45, maxZ: 13.25 }, // Cryo Deck
  { minX: -2.75, maxX: 2.75, minZ: -17.05, maxZ: -11.0 }, // Corridor A
  { minX: -10.25, maxX: 10.25, minZ: -41.25, maxZ: -16.85 }, // Orchard
  { minX: -2.75, maxX: 2.75, minZ: -50.85, maxZ: -41.0 }, // Corridor B
];
const CORE = { cx: 0, cz: -60.8, r: 10.9 };

function inAreas(x: number, z: number): boolean {
  for (const a of AREAS) {
    if (x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ) return true;
  }
  const dx = x - CORE.cx;
  const dz = z - CORE.cz;
  return dx * dx + dz * dz <= CORE.r * CORE.r;
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSurface(seed: number, base: string, base2: string, line: string, tiles: number): Surface {
  const S = 512;
  const rnd = mulberry(seed);
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  const t = S / tiles;
  // Per-tile tint variation
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      g.fillStyle = base2;
      g.globalAlpha = 0.12 + rnd() * 0.3;
      g.fillRect(tx * t, ty * t, t, t);
    }
  }
  g.globalAlpha = 1;
  const glow = g.createLinearGradient(0, 0, S, S);
  glow.addColorStop(0, 'rgba(255,255,255,0.07)');
  glow.addColorStop(0.5, 'rgba(255,255,255,0)');
  glow.addColorStop(1, 'rgba(0,0,0,0.2)');
  g.fillStyle = glow;
  g.fillRect(0, 0, S, S);
  // Fine grain
  for (let i = 0; i < 6500; i++) {
    const v = rnd() > 0.5 ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${0.025 + rnd() * 0.05})`;
    g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  // Grime clouds
  for (let i = 0; i < 16; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 30 + rnd() * 110;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(0,0,0,${0.1 + rnd() * 0.2})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Scratches
  g.lineWidth = 1;
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = `rgba(${rnd() > 0.7 ? '200,220,235' : '0,0,0'},${0.05 + rnd() * 0.13})`;
    const x = rnd() * S;
    const y = rnd() * S;
    const l = 8 + rnd() * 60;
    const a = rnd() * Math.PI;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  // Panel grooves with bevel highlight
  for (let i = 0; i <= tiles; i++) {
    const p = Math.round(i * t) + 0.5;
    g.fillStyle = line;
    g.fillRect(p - 2, 0, 4, S);
    g.fillRect(0, p - 2, S, 4);
    g.fillStyle = 'rgba(255,255,255,0.10)';
    g.fillRect(p + 2, 0, 1.5, S);
    g.fillRect(0, p + 2, S, 1.5);
  }
  // Rivets
  g.fillStyle = 'rgba(0,0,0,0.55)';
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      for (const [ox, oy] of [
        [0.08, 0.08],
        [0.92, 0.08],
        [0.08, 0.92],
        [0.92, 0.92],
      ]) {
        const x = (tx + ox) * t;
        const y = (ty + oy) * t;
        g.beginPath();
        g.arc(x, y, 2.6, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.16)';
        g.beginPath();
        g.arc(x - 0.7, y - 0.7, 1.1, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(0,0,0,0.55)';
      }
    }
  }

  // Bump map
  const bc = document.createElement('canvas');
  bc.width = bc.height = S;
  const bg = bc.getContext('2d')!;
  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, S, S);
  for (let i = 0; i < 5000; i++) {
    const v = 100 + Math.floor(rnd() * 60);
    bg.fillStyle = `rgb(${v},${v},${v})`;
    bg.fillRect(rnd() * S, rnd() * S, 2, 2);
  }
  for (let i = 0; i <= tiles; i++) {
    const p = Math.round(i * t);
    bg.fillStyle = '#181818';
    bg.fillRect(p - 2, 0, 4, S);
    bg.fillRect(0, p - 2, S, 4);
    bg.fillStyle = '#b0b0b0';
    bg.fillRect(p + 2, 0, 2, S);
    bg.fillRect(0, p + 2, S, 2);
  }
  bg.fillStyle = '#d0d0d0';
  for (let i = 0; i < 90; i++) bg.fillRect(rnd() * S, rnd() * S, 1.5, 6 + rnd() * 24);

  // Roughness map
  const rc = document.createElement('canvas');
  rc.width = rc.height = S;
  const rg = rc.getContext('2d')!;
  rg.fillStyle = '#7a7a7a';
  rg.fillRect(0, 0, S, S);
  for (let i = 0; i < 45; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 18 + rnd() * 70;
    const gr = rg.createRadialGradient(x, y, 0, x, y, r);
    const v = rnd() > 0.5 ? 255 : 30;
    gr.addColorStop(0, `rgba(${v},${v},${v},0.38)`);
    gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
    rg.fillStyle = gr;
    rg.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 1600; i++) {
    const v = 40 + Math.floor(rnd() * 200);
    rg.fillStyle = `rgba(${v},${v},${v},0.22)`;
    rg.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 4, 1 + rnd() * 4);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(bc);
  const rough = new THREE.CanvasTexture(rc);
  for (const tx of [map, bump, rough]) {
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.anisotropy = 8;
  }
  return { map, bump, rough };
}

function tiled(tex: THREE.Texture, rx: number, ry: number): THREE.Texture {
  const c = tex.clone();
  c.wrapS = c.wrapT = THREE.RepeatWrapping;
  c.repeat.set(rx, ry);
  c.needsUpdate = true;
  return c;
}

function matFrom(surf: Surface, rx: number, ry: number, rough = 0.95, metal = 0.78, env = 1.0, color = 0xffffff): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    map: tiled(surf.map, rx, ry),
    bumpMap: tiled(surf.bump, rx, ry),
    bumpScale: 0.035,
    roughnessMap: tiled(surf.rough, rx, ry),
    roughness: rough,
    metalness: metal,
    envMapIntensity: env,
  });
}

/** Dark stone / ash texture for the Orchard, generated procedurally. */
function makeOrganicSurface(seed: number): Surface {
  const s = makeSurface(seed, '#2a1c18', '#3a241d', '#0a0606', 4);
  return s;
}

function makeScreenTexture(title: string, lines: string[], status: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#050b10';
  g.fillRect(0, 0, 512, 256);
  g.strokeStyle = 'rgba(140,220,255,0.4)';
  g.lineWidth = 4;
  g.strokeRect(10, 10, 492, 236);
  g.fillStyle = 'rgba(140,220,255,0.08)';
  for (let y = 16; y < 248; y += 8) g.fillRect(12, y, 488, 2);
  g.fillStyle = '#d8f4ff';
  g.font = '700 40px "Barlow Condensed", "Arial Narrow", sans-serif';
  g.fillText(title, 30, 62);
  g.fillStyle = 'rgba(160,225,255,0.85)';
  g.font = '500 21px "IBM Plex Mono", monospace';
  lines.forEach((ln, i) => g.fillText(ln, 30, 104 + i * 30));
  g.fillStyle = '#ffb066';
  g.font = '600 24px "IBM Plex Mono", monospace';
  g.fillText(status, 30, 222);
  g.fillStyle = '#ffb066';
  g.fillRect(30, 230, 120, 4);
  g.fillRect(360, 30, 110, 8);
  g.fillRect(380, 44, 70, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function makeSkyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const rnd = mulberry(991);
  const bg = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  bg.addColorStop(0, '#0d1f2b');
  bg.addColorStop(0.55, '#061018');
  bg.addColorStop(1, '#020509');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 512);
  for (const [x, y, r, col] of [
    [160, 200, 170, 'rgba(255,110,50,0.18)'],
    [360, 300, 170, 'rgba(40,220,200,0.12)'],
    [260, 120, 130, 'rgba(90,130,255,0.1)'],
  ] as const) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, col);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 512, 512);
  }
  for (let i = 0; i < 340; i++) {
    const x = rnd() * 512;
    const y = rnd() * 512;
    const r = rnd() > 0.93 ? 1.8 : 0.9;
    g.fillStyle = `rgba(${210 + Math.floor(rnd() * 45)},${225 + Math.floor(rnd() * 30)},255,${0.35 + rnd() * 0.65})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Glowing neon sign texture: thick glow, hot white core, optional sub-line. Transparent background. */
function makeNeonTexture(text: string, sub: string, color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 384;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 1024, 384);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // Tube frame with cut corners
  const frame = (): void => {
    g.beginPath();
    g.moveTo(54, 26);
    g.lineTo(970, 26);
    g.lineTo(998, 54);
    g.lineTo(998, 330);
    g.lineTo(970, 358);
    g.lineTo(54, 358);
    g.lineTo(26, 330);
    g.lineTo(26, 54);
    g.closePath();
  };
  g.save();
  frame();
  g.strokeStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 28;
  g.lineWidth = 10;
  g.globalAlpha = 0.85;
  g.stroke();
  g.restore();
  g.save();
  frame();
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.lineWidth = 3;
  g.stroke();
  g.restore();
  // Main text, fitted to the frame
  let size = sub ? 150 : 190;
  const family = '"Barlow Condensed", "Arial Narrow", Impact, sans-serif';
  g.font = `800 ${size}px ${family}`;
  const tw = g.measureText(text).width;
  if (tw > 860) {
    size = Math.floor(size * (860 / tw));
    g.font = `800 ${size}px ${family}`;
  }
  const ty = sub ? 162 : 190;
  for (let i = 0; i < 3; i++) {
    g.save();
    g.font = `800 ${size}px ${family}`;
    g.fillStyle = color;
    g.shadowColor = color;
    g.shadowBlur = 40;
    g.globalAlpha = 0.32;
    g.fillText(text, 512, ty);
    g.restore();
  }
  g.save();
  g.font = `800 ${size}px ${family}`;
  g.fillStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 8;
  g.fillText(text, 512, ty);
  g.restore();
  g.save();
  g.font = `800 ${size}px ${family}`;
  g.fillStyle = 'rgba(255,255,255,0.86)';
  g.fillText(text, 512, ty);
  g.restore();
  if (sub) {
    g.save();
    g.font = '600 42px "IBM Plex Mono", monospace';
    g.textAlign = 'center';
    g.fillStyle = 'rgba(255,255,255,0.84)';
    g.shadowColor = color;
    g.shadowBlur = 14;
    g.fillText(sub, 512, 304);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export interface WorldQuality {
  shadow: boolean;
  shadowSize: number;
  shadowRadius: number;
  lights: 'all' | 'some';
  beams: boolean;
  dust: boolean;
  decor: boolean;
  /** Wet-floor reflection pass. */
  reflections: boolean;
  /** Rain (Orchard) and rising embers (Core). */
  weather: boolean;
}

/**
 * The whole ark: Cryo Deck 09, the Orchard, the Choir Core and the two corridors that join them.
 * Everything is generated in code. No model or texture files are loaded.
 */
export class World {
  readonly group = new THREE.Group();
  readonly colliders: AABB[] = [];
  readonly raycast: THREE.Object3D[] = [];
  readonly gates = {} as Record<GateId, GateNode>;
  readonly shards: ShardNode[] = [];
  readonly racks = {} as Record<'rifle' | 'shotgun', RackNode>;

  private scene: THREE.Scene;
  private mats!: WorldMats;
  private flickerMats: THREE.MeshBasicMaterial[] = [];
  private flickerPhase: number[] = [];
  private dust: { points: THREE.Points; speed: number; baseY: number; phase: number }[] = [];
  private planetMat!: THREE.ShaderMaterial;
  private relayScreen!: THREE.MeshBasicMaterial;
  private relayRing!: THREE.MeshBasicMaterial;
  private heart!: THREE.Group;
  private heartCore!: THREE.Mesh;
  private heartLight!: THREE.PointLight;
  private coreConsoleMat!: THREE.MeshBasicMaterial;
  private coreConduitMats: THREE.MeshBasicMaterial[] = [];
  private coreRingMats: THREE.MeshBasicMaterial[] = [];
  private fogTargetColor = new THREE.Color(0x06131c);
  private fogTargetDensity = 0.017;
  private zoneIndex = 0;
  private time = 0;
  private beamsGroup = new THREE.Group();
  private detailGroup = new THREE.Group();
  private pointLights: { light: THREE.PointLight; key: boolean }[] = [];
  private neonMats: { mat: THREE.MeshBasicMaterial; hex: number | null; base: number; phase: number }[] = [];
  private heroSpot: THREE.SpotLight | null = null;
  private heroZone = -1;
  private quality: WorldQuality | null = null;
  private camera: THREE.Camera | null;
  private reflectors: { mesh: Reflector; zone: number; mat: THREE.ShaderMaterial }[] = [];
  private rain: THREE.LineSegments | null = null;
  private rainPos: Float32Array | null = null;
  private rainSeed: Float32Array | null = null;
  private rainCount = 0;
  private embers: THREE.Points | null = null;
  private emberPos: Float32Array | null = null;
  private emberSeed: Float32Array | null = null;
  private emberCount = 0;
  private fogScale = 1;
  private puddleMat: THREE.MeshStandardMaterial | null = null;
  /** Where rain and embers wrap around: the player's eye position. */
  readonly weatherFocus = new THREE.Vector3(0, 1.7, 9.5);

  constructor(scene: THREE.Scene, anisotropy: number, camera: THREE.Camera | null = null) {
    this.scene = scene;
    this.camera = camera;
    (THREE.Texture as unknown as { DEFAULT_ANISOTROPY?: number }).DEFAULT_ANISOTROPY = anisotropy;
    this.group.name = 'world';
    scene.add(this.group);
    this.mats = this.makeMats();
    this.beamsGroup.name = 'fx-beams';
    this.detailGroup.name = 'fx-detail';
    this.group.add(this.beamsGroup, this.detailGroup);
    this.buildLights();
    this.buildCryo();
    this.buildOrchard();
    this.buildCore();
    this.buildCorridors();
    this.buildDecor();
    this.buildDust();
    this.buildReflections();
    this.buildWeather();
    scene.fog = new THREE.FogExp2(this.fogTargetColor.getHex(), this.fogTargetDensity);
  }

  // ------------------------------------------------------------------ public API

  canStand(x: number, z: number, r = 0.36): boolean {
    if (!inAreas(x, z)) return false;
    for (const b of this.colliders) {
      if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) return false;
    }
    for (const id of ['A', 'B', 'C'] as GateId[]) {
      const gate = this.gates[id];
      if (!gate || gate.open) continue;
      const b = gate.collider;
      if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) return false;
    }
    return true;
  }

  /** For flying enemies and projectiles: areas + closed gates only, not floor props. */
  canFly(x: number, z: number, r = 0.4): boolean {
    if (!inAreas(x, z)) return false;
    for (const id of ['A', 'B', 'C'] as GateId[]) {
      const gate = this.gates[id];
      if (!gate || gate.open) continue;
      const b = gate.collider;
      if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) return false;
    }
    return true;
  }

  /** True if a projectile should burst here. */
  isSolidPoint(x: number, z: number): boolean {
    if (!inAreas(x, z)) return true;
    for (const b of this.colliders) {
      if (x > b.minX - 0.12 && x < b.maxX + 0.12 && z > b.minZ - 0.12 && z < b.maxZ + 0.12) return true;
    }
    for (const id of ['A', 'B', 'C'] as GateId[]) {
      const gate = this.gates[id];
      if (!gate || gate.open) continue;
      const b = gate.collider;
      if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) return true;
    }
    return false;
  }

  getZoneAt(z: number): number {
    if (z > -11.5) return 0;
    if (z > -41.5) return 1;
    return 2;
  }

  setZone(zone: number, instant = false): void {
    this.zoneIndex = zone;
    const zones = [
      { color: 0x06131c, density: 0.0155 },
      { color: 0x170c09, density: 0.0205 },
      { color: 0x1a0807, density: 0.026 },
    ];
    const z = zones[zone] ?? zones[0];
    this.fogTargetColor.setHex(z.color);
    this.fogTargetDensity = z.density;
    if (instant && this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.fogTargetColor);
      this.scene.fog.density = this.fogTargetDensity * this.fogScale;
    }
  }

  /** Fog density multiplier from the settings panel (0..1.5). */
  setFogScale(scale: number): void {
    this.fogScale = Math.max(0, Math.min(1.5, scale));
  }

  setGate(id: GateId, open: boolean): void {
    const g = this.gates[id];
    if (g) g.open = open;
  }

  setRelayActive(active: boolean): void {
    if (!this.relayScreen) return;
    if (active) {
      this.relayScreen.color.setRGB(0.55, 1.65, 2.0);
      this.relayRing.color.copy(hdr(0x6fe8ff, 2.2));
    } else {
      this.relayScreen.color.setRGB(1.6, 0.5, 0.22);
      this.relayRing.color.copy(hdr(0xff6a2e, 1.6));
    }
  }

  setRackState(id: 'rifle' | 'shotgun', state: 'hidden' | 'ready' | 'taken'): void {
    const r = this.racks[id];
    if (!r) return;
    r.state = state;
    r.weapon.visible = state === 'ready';
    r.ring.visible = state === 'ready';
    const color = id === 'rifle' ? 0x6fe8ff : 0xff8a3d;
    if (state === 'ready') r.stripMat.color.copy(hdr(color, 2.6));
    else if (state === 'taken') r.stripMat.color.copy(hdr(0x555c62, 0.55));
    else r.stripMat.color.copy(hdr(color, 0.24));
    const glowSp = r.group.getObjectByName('rack-glow') as THREE.Sprite | undefined;
    if (glowSp) (glowSp.material as THREE.SpriteMaterial).color.copy(hdr(color, state === 'ready' ? 1.15 : 0.18));
  }

  setShardCollected(id: string, collected: boolean): void {
    const s = this.shards.find((n) => n.id === id);
    if (!s) return;
    s.collected = collected;
    s.crystal.visible = !collected;
    s.sprite.visible = !collected;
    s.ring.visible = !collected;
    s.light.intensity = collected ? 0 : 2.4;
  }

  setCoreConsoleReady(ready: boolean): void {
    if (!this.coreConsoleMat) return;
    if (ready) {
      this.coreConsoleMat.color.setRGB(1.55, 1.5, 1.45);
      for (const m of this.coreConduitMats) m.color.copy(hdr(0xdff8ff, 2.0));
    } else {
      this.coreConsoleMat.color.setRGB(1.7, 0.55, 0.24);
      for (const m of this.coreConduitMats) m.color.copy(hdr(0xff5a24, 2.0));
    }
  }

  get coreConsolePos(): THREE.Vector3 {
    return new THREE.Vector3(0, 1.25, -69.95);
  }

  get relayPos(): THREE.Vector3 {
    return new THREE.Vector3(-5.2, 1.25, -2.95);
  }

  update(dt: number, time: number): void {
    this.time = time;
    if (this.zoneIndex !== this.heroZone) this.applyHeroZone(this.zoneIndex);
    // Neon sign tubes breathe, and one in five flickers hard.
    for (const n of this.neonMats) {
      let f = 0.9 + 0.1 * Math.sin(time * 9.0 + n.phase) * Math.sin(time * 2.3 + n.phase * 1.7);
      if (n.phase > 9 && Math.sin(time * 0.9 + n.phase * 4.0) > 0.97) f *= 0.45 + 0.4 * Math.abs(Math.sin(time * 47));
      if (n.hex !== null) n.mat.color.copy(hdr(n.hex, n.base * f));
      else n.mat.color.setRGB(n.base * f, n.base * f, n.base * f);
    }
    // Fog blending
    if (this.scene.fog instanceof THREE.FogExp2) {
      const k = 1 - Math.exp(-dt * 1.6);
      this.scene.fog.color.lerp(this.fogTargetColor, k);
      const targetDensity = this.fogTargetDensity * this.fogScale;
      this.scene.fog.density += (targetDensity - this.scene.fog.density) * k;
    }
    // Planet window
    if (this.planetMat) this.planetMat.uniforms.uTime.value = time;
    // Gates slide up into their housings
    for (const id of ['A', 'B', 'C'] as GateId[]) {
      const g = this.gates[id];
      if (!g) continue;
      const target = g.open ? 1 : 0;
      g.amount += (target - g.amount) * (1 - Math.exp(-dt * 5.5));
      if (Math.abs(target - g.amount) < 0.002) g.amount = target;
      const k = g.amount;
      g.barrier.scale.y = 1 - k * 0.985 + 0.015;
      g.barrier.position.y = (g.height / 2) * (1 - k * 0.985) + k * (g.height + 0.08);
      g.mat.uniforms.uTime.value = time;
      g.mat.uniforms.uOpacity.value = 1 - k * 0.9;
    }
    // Flickering cryo tubes
    for (let i = 0; i < this.flickerMats.length; i++) {
      const ph = this.flickerPhase[i];
      let f = 0.86 + 0.14 * Math.sin(time * 7.3 + ph) * Math.sin(time * 1.9 + ph * 2.1);
      const tick = Math.sin(time * 0.7 + ph * 5.0);
      if (tick > 0.985) f *= 0.3 + 0.5 * Math.abs(Math.sin(time * 60));
      this.flickerMats[i].color.copy(hdr(0xa6f2ff, 2.2 * f));
    }
    // Shards float and spin
    for (const s of this.shards) {
      if (s.collected) continue;
      s.crystal.rotation.y = time * 1.1 + s.index;
      s.crystal.rotation.x = Math.sin(time * 0.9 + s.index) * 0.25;
      s.crystal.position.y = s.baseY + Math.sin(time * 1.8 + s.index) * 0.08;
      s.sprite.position.y = s.crystal.position.y;
      s.ring.rotation.z = time * 0.5 + s.index;
    }
    // Racks
    for (const key of ['rifle', 'shotgun'] as const) {
      const r = this.racks[key];
      if (!r || r.state !== 'ready') continue;
      r.weapon.position.y = 1.92 + Math.sin(time * 1.6) * 0.05;
      r.ring.rotation.z = time * 0.7;
      r.stripMat.color.copy(hdr(key === 'rifle' ? 0x6fe8ff : 0xff8a3d, 2.1 + 0.7 * Math.sin(time * 3.2)));
    }
    // Relay halo
    if (this.relayRing) {
      const mesh = this.relayRing;
      void mesh;
    }
    // Choir heart pulse
    if (this.heart) {
      const beat = 0.72 + 0.18 * Math.pow(Math.abs(Math.sin(time * 1.25)), 3) + 0.1 * Math.sin(time * 3.1);
      this.heart.rotation.y = time * 0.07;
      this.heart.scale.setScalar(0.98 + 0.025 * Math.sin(time * 2.5));
      this.heartCore.scale.setScalar(0.9 + 0.2 * Math.abs(Math.sin(time * 1.25)));
      this.heartLight.intensity = 66 * beat;
      for (const m of this.coreRingMats) {
        const p = 0.7 + 0.3 * Math.abs(Math.sin(time * 1.25 + 0.5));
        m.opacity = 0.34 * p;
      }
    }
    // Dust drift
    for (const d of this.dust) {
      d.points.rotation.y += dt * d.speed;
      d.points.position.y = d.baseY + Math.sin(time * 0.22 + d.phase) * 0.16;
    }
    this.updateWeather(dt, time);
  }

  // ------------------------------------------------------------------ helpers

  private glow(hex: number, intensity = 2.2): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({ color: hdr(hex, intensity), toneMapped: false });
  }

  private box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, o: SolidOpts = {}): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    if (o.rx || o.ry || o.rz) mesh.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    mesh.castShadow = o.cast !== false;
    mesh.receiveShadow = o.recv !== false;
    (o.parent ?? this.group).add(mesh);
    if (o.ray !== false) this.raycast.push(mesh);
    if (o.collider) this.colliders.push(o.collider);
    return mesh;
  }

  private cyl(rt: number, rb: number, h: number, seg: number, mat: THREE.Material, x: number, y: number, z: number, o: SolidOpts & { open?: boolean; thetaStart?: number; thetaLength?: number } = {}): THREE.Mesh {
    const geo = new THREE.CylinderGeometry(rt, rb, h, seg, 1, o.open ?? false, o.thetaStart ?? 0, o.thetaLength ?? Math.PI * 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (o.rx || o.ry || o.rz) mesh.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    mesh.castShadow = o.cast !== false;
    mesh.receiveShadow = o.recv !== false;
    (o.parent ?? this.group).add(mesh);
    if (o.ray !== false) this.raycast.push(mesh);
    if (o.collider) this.colliders.push(o.collider);
    return mesh;
  }

  private tube(points: [number, number, number][], radius: number, mat: THREE.Material, seg = 20, radial = 7, parent: THREE.Object3D = this.group): THREE.Mesh {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, radius, radial, false), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    parent.add(mesh);
    return mesh;
  }

  private beam(x: number, topY: number, z: number, height: number, radiusTop: number, radiusBottom: number, color: number, opacity: number, tiltX = 0, tiltZ = 0): THREE.Mesh {
    const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 32, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      map: getBeamTexture(),
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, topY - height / 2, z);
    mesh.rotation.x = tiltX;
    mesh.rotation.z = tiltZ;
    mesh.renderOrder = 3;
    this.beamsGroup.add(mesh);
    return mesh;
  }

  private pointLight(hex: number, intensity: number, distance: number, x: number, y: number, z: number, key = false): THREE.PointLight {
    const l = new THREE.PointLight(hex, intensity, distance, 2);
    l.position.set(x, y, z);
    this.group.add(l);
    this.pointLights.push({ light: l, key });
    return l;
  }

  /** Apply a quality tier: lights, shadow map, beams, dust and decor visibility. */
  applyQuality(q: WorldQuality): void {
    this.quality = q;
    this.beamsGroup.visible = q.beams;
    this.detailGroup.visible = q.decor;
    for (const d of this.dust) d.points.visible = q.dust;
    for (const p of this.pointLights) p.light.visible = q.lights === 'all' || p.key;
    const hero = this.heroSpot;
    if (hero) {
      hero.castShadow = q.shadow;
      hero.shadow.radius = q.shadowRadius;
      const size = Math.max(256, q.shadowSize);
      if (hero.shadow.mapSize.x !== size) {
        hero.shadow.mapSize.set(size, size);
        hero.shadow.map?.dispose();
        hero.shadow.map = null;
      }
      hero.shadow.needsUpdate = true;
    }
    if (this.puddleMat) {
      this.puddleMat.opacity = q.reflections ? 0.78 : 0.55;
      this.puddleMat.roughness = q.reflections ? 0.04 : 0.06;
    }
    this.updateReflectorVisibility();
  }

  /** Only the reflector of the current zone is drawn (and re-rendered) each frame. */
  private updateReflectorVisibility(): void {
    const on = !!this.quality?.reflections;
    for (const r of this.reflectors) r.mesh.visible = on && this.zoneIndex === r.zone;
  }

  /** Move the single hero shadow spotlight to the zone the player is in. */
  private applyHeroZone(zone: number): void {
    this.heroZone = zone;
    this.updateReflectorVisibility();
    const s = this.heroSpot;
    if (!s) return;
    if (zone === 0) {
      s.position.set(0, 9.0, -0.4);
      s.target.position.set(0, 0, -0.4);
      s.color.setHex(0xbfe0ff);
      s.intensity = 84;
      s.angle = 1.02;
      s.distance = 34;
    } else if (zone === 1) {
      s.position.set(0, 9.55, -29.2);
      s.target.position.set(0, 0, -29.2);
      s.color.setHex(0xffb070);
      s.intensity = 112;
      s.angle = 1.08;
      s.distance = 34;
    } else {
      s.position.set(0, 9.4, -62.4);
      s.target.position.set(0, 0, -63.2);
      s.color.setHex(0xff9a60);
      s.intensity = 104;
      s.angle = 1.1;
      s.distance = 36;
    }
    s.target.updateMatrixWorld();
  }

  // ------------------------------------------------------------------ materials

  private makeMats(): WorldMats {
    const cryoFloor = makeSurface(11, '#1b2b36', '#2c404d', '#070d12', 4);
    const cryoWall = makeSurface(23, '#18242e', '#263640', '#060a0f', 4);
    const corridor = makeSurface(37, '#1a222a', '#27333d', '#070a0e', 4);
    const orchardFloor = makeSurface(51, '#2b1e19', '#3b2820', '#0b0706', 4);
    const orchardWall = makeOrganicSurface(67);
    const coreFloor = makeSurface(71, '#1b1214', '#2e1a19', '#080405', 6);
    const coreWall = makeSurface(83, '#1d1417', '#301c1b', '#080405', 4);

    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x12181e, metalness: 0.9, roughness: 0.42, envMapIntensity: 1.1 });
    const metalTrim = new THREE.MeshStandardMaterial({ color: 0x2a3138, metalness: 0.95, roughness: 0.3, envMapIntensity: 1.4 });
    const soil = new THREE.MeshStandardMaterial({ color: 0x24150f, roughness: 0.95, metalness: 0.02 });
    const root = new THREE.MeshStandardMaterial({ color: 0x2a1917, roughness: 0.7, metalness: 0.08, emissive: 0x170503, emissiveIntensity: 0.55, envMapIntensity: 0.5 });
    const stone = new THREE.MeshStandardMaterial({ color: 0x2d2422, roughness: 0.7, metalness: 0.18, envMapIntensity: 0.7 });
    const suitPod = new THREE.MeshStandardMaterial({ color: 0x0d1319, roughness: 0.6, metalness: 0.3, emissive: 0x0f4a5c, emissiveIntensity: 0.75 });
    const podGlass = new THREE.MeshPhysicalMaterial({
      color: 0x8fdcf2,
      roughness: 0.06,
      metalness: 0.05,
      transparent: true,
      opacity: 0.2,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.7,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const bone = new THREE.MeshStandardMaterial({ color: 0x8d7d6a, roughness: 0.58, metalness: 0.2, envMapIntensity: 0.7 });

    return {
      floorCryo: matFrom(cryoFloor, 6, 6.6, 0.55, 0.6, 0.3),
      wallCryo: matFrom(cryoWall, 5.5, 2.2, 0.92, 0.72, 1.0),
      ceil: new THREE.MeshStandardMaterial({ color: 0x0b1117, metalness: 0.7, roughness: 0.6, envMapIntensity: 0.6 }),
      corridorFloor: matFrom(corridor, 2.2, 2.8, 0.55, 0.6, 0.3),
      corridorWall: matFrom(corridor, 2.2, 1.4, 0.9, 0.75, 1.0),
      floorOrchard: matFrom(orchardFloor, 6, 6.6, 0.62, 0.42, 0.3),
      wallOrchard: matFrom(orchardWall, 5.5, 2.4, 0.92, 0.35, 0.55, 0xb9a89c),
      floorCore: matFrom(coreFloor, 5, 5, 0.5, 0.65, 0.3),
      wallCore: matFrom(coreWall, 6, 2.2, 0.85, 0.7, 0.9),
      darkMetal,
      metalTrim,
      hazard: this.glow(0xff7a2e, 1.9),
      soil,
      root,
      stone,
      glowCyan: this.glow(0x8feaff, 2.1),
      glowOrange: this.glow(0xff6b2c, 2.3),
      glowWhite: this.glow(0xe6f6ff, 2.0),
      podGlass,
      suitPod,
      bone,
    };
  }

  // ------------------------------------------------------------------ lights

  private buildLights(): void {
    const hemi = new THREE.HemisphereLight(0x5d86a5, 0x0a0808, 0.4);
    this.group.add(hemi);
    const dir = new THREE.DirectionalLight(0xffa268, 1.45);
    dir.position.set(6, 8.5, -17);
    dir.target.position.set(0, 0.5, 4);
    this.group.add(dir, dir.target);

    // Key lights stay on in LOW. Accent lights turn off there to save shader work.
    this.pointLight(0x58c8ff, 26, 14, -5.9, 4.4, 2.0, true);
    this.pointLight(0x58c8ff, 26, 14, 5.9, 4.4, 2.0, true);

    this.pointLight(0xff7a3a, 62, 23, 0, 8.0, -29.2, true);
    this.pointLight(0x36f0c0, 28, 13, -6.8, 2.9, -34.4, false);
    this.pointLight(0xff8a45, 26, 13, 6.4, 2.7, -23.6, false);

    this.heartLight = this.pointLight(0xff5a22, 66, 28, 0, 7.7, -64.2, true);
    this.pointLight(0xff6a3a, 24, 17, 0, 4.4, -55.0, true);

    // Neon accent fills (balanced and cinematic only).
    this.pointLight(0xff4fa3, 24, 24, 0, 7.4, 0.5, false);
    this.pointLight(0x9fffe0, 22, 17, 0, 7.8, -37.2, false);
    this.pointLight(0xffc27a, 22, 22, 0, 8.6, -56.4, false);

    // Hero spotlight that casts the world shadows. It moves to the zone the
    // player is in, so only one world shadow map is rendered at a time.
    const hero = new THREE.SpotLight(0xbfe0ff, 84, 34, 1.02, 0.72, 1.8);
    hero.castShadow = true;
    hero.shadow.mapSize.set(1024, 1024);
    hero.shadow.camera.near = 1.0;
    hero.shadow.camera.far = 27;
    hero.shadow.bias = -0.0007;
    hero.shadow.normalBias = 0.04;
    hero.position.set(6, 9.0, -0.4);
    hero.target.position.set(0, 0, -0.4);
    this.group.add(hero, hero.target);
    this.heroSpot = hero;
    this.heroZone = -1;
  }

  // ------------------------------------------------------------------ Cryo Deck 09

  private buildCryo(): void {
    const m = this.mats;
    // Floor, ceiling, side walls, back wall
    this.box(23.6, 0.3, 25.85, m.floorCryo, 0, -0.15, 0.95, { cast: false });
    this.box(23.6, 0.3, 25.85, m.ceil, 0, 9.5, 0.95, { cast: false, recv: false });
    this.box(0.45, 9.5, 25.85, m.wallCryo, -11.9, 4.75, 0.95);
    this.box(0.45, 9.5, 25.85, m.wallCryo, 11.9, 4.75, 0.95);
    this.box(23.6, 9.5, 0.45, m.wallCryo, 0, 4.75, 13.95);

    // North wall with a wide observation window above the doorway
    const zN = -12.15;
    const wallNorth = m.wallCryo;
    this.box(3.4, 9.6, 0.5, wallNorth, -10.3, 4.8, zN);
    this.box(3.4, 9.6, 0.5, wallNorth, 10.3, 4.8, zN);
    this.box(5.7, 4.7, 0.5, wallNorth, -5.75, 2.35, zN);
    this.box(5.7, 4.7, 0.5, wallNorth, 5.75, 2.35, zN);
    this.box(5.8, 0.5, 0.5, wallNorth, 0, 4.45, zN);
    this.box(17.6, 0.9, 0.5, wallNorth, 0, 9.25, zN);

    // Planet window
    this.planetMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
        float fbm(vec2 p){ float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++){ v += a * vnoise(p); p = p * 2.03 + vec2(11.3, 7.7); a *= 0.5; } return v; }
        void main(){
          vec2 uv = vUv;
          vec2 p = (uv - 0.5) * vec2(2.5, 1.0);
          float n = fbm(p * 2.2 + vec2(0.0, uTime * 0.006));
          vec3 col = mix(vec3(0.004, 0.010, 0.020), vec3(0.018, 0.065, 0.085), smoothstep(0.42, 0.82, n));
          col += vec3(0.22, 0.07, 0.02) * smoothstep(0.60, 0.95, fbm(p * 1.3 + vec2(3.1, uTime * 0.004)));
          // Stars
          vec2 gp = uv * vec2(190.0, 80.0);
          vec2 gi = floor(gp); vec2 gf = fract(gp) - 0.5;
          float rnd = hash21(gi);
          float star = step(0.984, rnd) * smoothstep(0.17, 0.0, length(gf + (vec2(hash21(gi + 1.3), hash21(gi + 3.7)) - 0.5) * 0.55));
          star *= 0.65 + 0.35 * sin(uTime * 2.0 + rnd * 70.0);
          col += vec3(0.75, 0.9, 1.0) * star * 2.2;
          // Ringed ember planet
          vec2 pc = vec2(0.42, 0.0);
          float pr = 0.27;
          vec2 q = p - pc;
          float d = length(q);
          float bands = sin(q.y * 34.0 + q.x * 5.0 + vnoise(q * 6.0 + uTime * 0.01) * 4.0);
          vec3 pcol = mix(vec3(0.26, 0.055, 0.018), vec3(1.05, 0.42, 0.12), 0.5 + 0.5 * bands);
          float continents = fbm(q * 4.0 + vec2(1.7, 0.3));
          pcol = mix(pcol, vec3(0.5, 0.14, 0.04), smoothstep(0.5, 0.76, continents) * 0.7);
          float limb = pow(max(0.0, 1.0 - d / pr), 1.6);
          pcol += vec3(1.35, 0.5, 0.15) * limb * 0.55;
          float lightSide = smoothstep(-0.26, 0.2, q.x * 0.55 - q.y * 0.45 + 0.22);
          pcol *= mix(0.03, 1.0, lightSide);
          float mask = smoothstep(pr, pr - 0.006, d);
          col = mix(col, pcol, mask);
          col += vec3(1.15, 0.42, 0.12) * pow(max(0.0, 1.0 - abs(d - pr) / 0.05), 2.2) * 0.9;
          float ringD = abs(d - 0.42 - 0.035 * sin(atan(q.y, q.x) * 2.0));
          float ringMask = smoothstep(0.022, 0.0, ringD) * step(pr + 0.02, d) * (0.55 + 0.45 * step(0.5, fract(d * 28.0)));
          col += vec3(0.85, 0.4, 0.18) * ringMask * 0.8;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const glassPlane = new THREE.Mesh(new THREE.PlaneGeometry(25, 10), this.planetMat);
    glassPlane.position.set(0, 6.35, -13.4);
    glassPlane.name = 'planet-window';
    this.group.add(glassPlane);

    // Window frame and mullions
    for (const x of [-8.7, -2.95, 2.95, 8.7]) {
      this.box(0.24, 4.3, 0.45, m.darkMetal, x, 6.75, -12.0);
    }
    for (const y of [4.66, 8.84]) this.box(17.6, 0.24, 0.45, m.darkMetal, 0, y, -12.0);
    this.box(17.7, 0.07, 0.1, m.glowCyan, 0, 4.85, -11.76, { ray: false, cast: false, recv: false });
    this.box(17.7, 0.07, 0.1, m.glowCyan, 0, 8.66, -11.76, { ray: false, cast: false, recv: false });

    // Door frame
    for (const s of [-1, 1]) {
      this.box(0.34, 4.25, 0.5, m.metalTrim, s * 3.08, 2.12, -11.95);
      this.box(0.08, 3.2, 0.1, m.hazard, s * 2.9, 1.7, -11.68, { ray: false, cast: false, recv: false });
    }
    this.box(6.5, 0.36, 0.5, m.metalTrim, 0, 4.32, -11.95);
    this.gates.A = this.makeGate('A', new THREE.Vector3(0, 0, -11.75), 5.8, 4.12, 0x6fe8ff);

    // Pillars and cyan wall strips
    for (let i = 0; i < 7; i++) {
      const z = 11.6 - i * 3.72;
      for (const s of [-1, 1]) {
        this.box(0.42, 9.4, 0.6, m.metalTrim, s * 11.6, 4.7, z);
        this.box(0.06, 6.2, 0.1, m.hazard, s * 11.34, 4.9, z, { ray: false, cast: false, recv: false });
      }
    }
    for (const s of [-1, 1]) {
      this.box(0.06, 0.12, 23.8, m.glowCyan, s * 11.6, 7.1, 1.0, { ray: false, cast: false, recv: false });
      this.box(0.06, 0.06, 23.8, m.glowCyan, s * 11.6, 2.2, 1.0, { ray: false, cast: false, recv: false });
    }

    // Ceiling trusses, hanging lights and pipes
    for (let i = 0; i < 7; i++) {
      const z = 12.0 - i * 4.0;
      this.box(23.4, 0.4, 0.5, m.darkMetal, 0, 9.05, z, { cast: false });
    }
    for (const z of [10.0, 6.0, 2.0, -2.0, -6.0, -10.0]) {
      for (const s of [-1, 1]) {
        this.box(0.035, 0.55, 0.035, m.darkMetal, s * 4.0, 8.65, z, { ray: false, cast: false });
        const barMat = this.glow(0xa6f2ff, 2.0);
        const bar = this.box(4.4, 0.08, 0.22, barMat, s * 4.0, 8.34, z, { ray: false, cast: false, recv: false });
        if ((z === 6.0 && s === 1) || (z === -6.0 && s === -1)) {
          this.flickerMats.push(barMat);
          this.flickerPhase.push(z * 0.7 + s);
        }
        void bar;
      }
    }
    for (const s of [-1, 1]) {
      this.cyl(0.13, 0.13, 25.4, 10, m.darkMetal, s * 10.9, 8.55, 0.95, { rx: Math.PI / 2, cast: false });
      this.cyl(0.075, 0.075, 25.4, 8, m.metalTrim, s * 10.55, 8.3, 0.95, { rx: Math.PI / 2, cast: false });
    }

    // Cryo pods
    const podZ = [9.1, 6.1, 3.1, 0.1, -2.9, -5.9];
    for (const s of [-1, 1]) {
      podZ.forEach((z, i) => this.makePod(s, z, i));
    }

    // Cover crates
    for (const [x, z, w, d] of [
      [3.0, -1.7, 1.5, 1.2],
      [-2.9, 5.4, 1.4, 1.2],
    ] as const) {
      this.box(w, 1.1, d, m.metalTrim, x, 0.55, z, { collider: { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 } });
      this.box(w + 0.03, 0.09, d + 0.03, this.polymerCrate(), x, 0.86, z, { ray: false });
      this.box(w * 0.7, 0.05, 0.04, this.glow(0x8feaff, 1.8), x, 0.55, z + d / 2 + 0.02, { ray: false, cast: false, recv: false });
    }

    // Relay console
    const relay = new THREE.Group();
    relay.position.set(-5.2, 0, -3.0);
    this.group.add(relay);
    this.box(0.95, 1.08, 0.68, m.darkMetal, 0, 0.54, 0, {
      parent: relay,
      collider: { minX: -5.68, maxX: -4.72, minZ: -3.36, maxZ: -2.64 },
    });
    this.box(1.02, 0.12, 0.74, m.metalTrim, 0, 1.05, 0.02, { parent: relay, rx: -0.42 });
    this.relayScreen = new THREE.MeshBasicMaterial({
      map: makeScreenTexture('CRYO RELAY', ['DECK 09 // LINK DOWN', 'GRID OFFLINE'], 'REPAIR REQUIRED'),
      color: new THREE.Color().setRGB(1.6, 0.5, 0.22),
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.39), this.relayScreen);
    screen.position.set(0, 1.17, 0.17);
    screen.rotation.x = -0.42;
    relay.add(screen);
    this.relayRing = this.glow(0xff6a2e, 1.6);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.018, 8, 36), this.relayRing);
    ring.position.set(0, 1.75, 0);
    ring.rotation.x = Math.PI / 2;
    relay.add(ring);
    this.box(0.06, 0.06, 0.06, this.glow(0xff6a2e, 2.0), 0, 1.48, 0, { parent: relay, ray: false, cast: false, recv: false });
    this.box(0.9, 0.02, 0.6, this.polymerCrate(), 0, 0.03, 0, { parent: relay, ray: false });

    this.racks.rifle = this.makeRack('rifle', new THREE.Vector3(6.4, 0, -8.8), -Math.PI / 2);
    this.shards.push(this.makeShard('intake', 1, 4.6, 11.0));

    // Overhead atmosphere: two cyan shafts.
    this.beam(-4.2, 8.3, -0.2, 8.3, 0.35, 2.6, 0x58d8ff, 0.06);
    this.beam(4.2, 8.3, 5.8, 8.3, 0.35, 2.8, 0x58d8ff, 0.055);
  }

  private makePod(side: number, z: number, index: number): void {
    const m = this.mats;
    const g = new THREE.Group();
    const x = side * 8.9;
    g.position.set(x, 0, z);
    this.group.add(g);
    this.box(1.42, 0.6, 1.98, m.darkMetal, 0, 0.3, 0, {
      parent: g,
      collider: { minX: x - 0.71, maxX: x + 0.71, minZ: z - 0.99, maxZ: z + 0.99 },
    });
    this.box(1.48, 0.08, 2.04, m.metalTrim, 0, 0.63, 0, { parent: g, ray: false });
    this.box(1.42, 0.42, 1.98, m.metalTrim, 0, 3.62, 0, { parent: g });
    this.box(1.2, 0.08, 1.7, m.darkMetal, 0, 3.86, 0, { parent: g, ray: false });
    // Caps
    this.cyl(0.68, 0.68, 0.22, 20, m.metalTrim, 0, 0.78, 0, { parent: g, ray: false });
    this.cyl(0.68, 0.68, 0.22, 20, m.metalTrim, 0, 3.32, 0, { parent: g, ray: false });
    // Glass tube
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.57, 0.57, 2.5, 22, 1, true), m.podGlass);
    glass.position.set(0, 2.05, 0);
    glass.renderOrder = 2;
    g.add(glass);
    // Rim glow lines top and bottom
    const rimMat = this.glow(0x6fe8ff, 1.9);
    for (const y of [0.95, 3.16]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.018, 6, 28), rimMat);
      rim.position.set(0, y, 0);
      rim.rotation.x = Math.PI / 2;
      g.add(rim);
    }
    // Sleeping body
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.15, 6, 10), m.suitPod);
    body.position.set(0, 2.05, 0);
    body.castShadow = true;
    g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), m.suitPod);
    head.position.set(0, 2.96, 0);
    g.add(head);
    // Glowing strips on the aisle-facing side
    const inX = -side * 0.725;
    this.box(0.035, 0.09, 0.95, rimMat, inX, 0.38, 0, { parent: g, ray: false, cast: false, recv: false });
    this.box(0.035, 0.2, 0.42, rimMat, inX, 3.62, 0, { parent: g, ray: false, cast: false, recv: false });
    this.box(0.04, 0.045, 0.6, this.glow(0xff7a2e, 1.7), inX, 3.86, 0.35, { parent: g, ray: false, cast: false, recv: false });
    void index;
  }

  // ------------------------------------------------------------------ Orchard

  private buildOrchard(): void {
    const m = this.mats;
    const floorMat = m.floorOrchard;
    this.box(23.4, 0.3, 25.9, floorMat, 0, -0.15, -29.25, { cast: false });
    this.box(23.4, 0.3, 25.9, this.polymerCrate(), 0, 10.35, -29.25, { cast: false, recv: false });

    // Outer walls
    this.box(0.5, 10.2, 25.9, m.wallOrchard, -11.15, 5.1, -29.25);
    this.box(0.5, 10.2, 25.9, m.wallOrchard, 11.15, 5.1, -29.25);
    // North and south walls, built around real 5.8 m wide door openings (x -2.9 .. 2.9, y 0 .. 4.4)
    for (const z of [-41.9, -16.6]) {
      this.box(8.5, 10.2, 0.5, m.wallOrchard, -7.15, 5.1, z);
      this.box(8.5, 10.2, 0.5, m.wallOrchard, 7.15, 5.1, z);
      this.box(5.8, 5.8, 0.5, m.wallOrchard, 0, 7.3, z);
    }
    for (const z of [-16.35, -42.15]) {
      for (const s of [-1, 1]) {
        this.box(0.34, 4.5, 0.62, m.metalTrim, s * 3.1, 2.25, z);
        this.box(0.06, 3.5, 0.1, m.hazard, s * 2.93, 1.8, z + (z < -20 ? 0.34 : -0.34), { ray: false, cast: false, recv: false });
      }
      this.box(6.56, 0.36, 0.62, m.metalTrim, 0, 4.5, z);
    }

    // Ceiling beams
    for (const z of [-39.5, -34.5, -29.2, -23.9, -19.0]) {
      this.box(22.4, 0.42, 0.5, m.darkMetal, 0, 9.95, z, { cast: false, ray: false });
    }

    // Oculus to the stars
    const skyMat = new THREE.MeshBasicMaterial({ map: makeSkyTexture(), toneMapped: false, color: new THREE.Color().setRGB(1.1, 1.15, 1.2) });
    const sky = new THREE.Mesh(new THREE.CircleGeometry(3.15, 56), skyMat);
    sky.position.set(0, 10.08, -29.2);
    sky.rotation.x = Math.PI / 2;
    this.group.add(sky);
    const frame = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.24, 12, 64), m.darkMetal);
    frame.position.set(0, 9.96, -29.2);
    frame.rotation.x = Math.PI / 2;
    this.group.add(frame);
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(2.95, 0.06, 8, 64), this.glow(0xff7a3a, 2.0));
    innerRing.position.set(0, 9.82, -29.2);
    innerRing.rotation.x = Math.PI / 2;
    this.group.add(innerRing);
    // Ribs radiating from the oculus across the ceiling
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      this.box(0.26, 0.34, 7.0, m.darkMetal, Math.sin(a) * 6.5, 9.96, -29.2 + Math.cos(a) * 6.5, { ry: a, cast: false, ray: false });
    }

    // Light shafts
    this.beam(0, 9.85, -29.2, 9.9, 1.0, 4.6, 0xff7b3a, 0.13);
    this.beam(-6.4, 9.9, -34.5, 9.9, 0.5, 2.6, 0x38e8c0, 0.06);
    this.beam(6.4, 9.9, -23.5, 9.9, 0.5, 2.4, 0xff8f45, 0.065);

    // The central root-tree
    this.box(3.8, 0.55, 3.8, m.stone, 0, 0.275, -29.0, {
      collider: { minX: -1.95, maxX: 1.95, minZ: -30.95, maxZ: -27.05 },
    });
    this.box(4.0, 0.14, 4.0, m.soil, 0, 0.6, -29.0, { ray: false });
    for (let k = 0; k < 5; k++) {
      const pts: [number, number, number][] = [];
      const baseA = (k / 5) * Math.PI * 2;
      for (let s = 0; s <= 7; s++) {
        const y = 0.15 + s * 1.42;
        const a = baseA + s * 0.55;
        const r = 0.62 + s * 0.055 + Math.sin(s * 1.7 + k) * 0.16;
        pts.push([Math.cos(a) * r, y, -29.0 + Math.sin(a) * r]);
      }
      this.tube(pts, 0.34, m.root, 30, 8);
      const vein: [number, number, number][] = pts.map(([x, y, z]) => [x * 1.35, y, -29.0 + (z + 29.0) * 1.35]);
      this.tube(vein, 0.038, this.glow(0xff6a2c, 1.8), 26, 5);
    }
    // Top roots fanning into the ceiling
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.4;
      this.tube(
        [
          [Math.cos(a) * 0.6, 9.2, -29.0 + Math.sin(a) * 0.6],
          [Math.cos(a) * 2.0, 9.6, -29.0 + Math.sin(a) * 2.0],
          [Math.cos(a) * 4.4, 10.0, -29.0 + Math.sin(a) * 4.4],
        ],
        0.2,
        m.root,
        14,
        7,
      );
    }
    // Floor roots radiating out
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.3;
      const r1 = 2.2 + (k % 3) * 0.5;
      const r2 = 4.3 + (k % 2) * 1.0;
      this.tube(
        [
          [Math.cos(a) * 1.5, 0.4, -29.0 + Math.sin(a) * 1.5],
          [Math.cos(a + 0.2) * r1, 0.14, -29.0 + Math.sin(a + 0.2) * r1],
          [Math.cos(a + 0.35) * r2, 0.1, -29.0 + Math.sin(a + 0.35) * r2],
        ],
        0.19,
        m.root,
        16,
        7,
      );
    }
    // Glowing growths on the trunk
    const growthMat = this.glow(0xff7a32, 2.5);
    const growthTeal = this.glow(0x4ff5ce, 2.2);
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4;
      const y = 1.3 + (i % 7) * 1.0;
      const r = 0.72 + (i % 3) * 0.1;
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.07 + (i % 3) * 0.035, 8, 6), i % 4 === 0 ? growthTeal : growthMat);
      s.position.set(Math.cos(a) * r, y, -29.0 + Math.sin(a) * r);
      this.group.add(s);
    }
    const heartGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: getGlowTexture(), color: hdr(0xff7a35, 1.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    );
    heartGlow.position.set(0, 5.0, -29.0);
    heartGlow.scale.setScalar(5.5);
    this.group.add(heartGlow);

    // Hanging vines and pod-fruits
    const rnd = mulberry(777);
    for (let i = 0; i < 24; i++) {
      const x = -9.5 + rnd() * 19;
      const z = -40 + rnd() * 22;
      if (Math.abs(x) < 2.2 && z > -31.5 && z < -26.5) continue;
      const len = 1.6 + rnd() * 3.8;
      const sway = (rnd() - 0.5) * 1.6;
      const pts: [number, number, number][] = [
        [x, 10.0, z],
        [x + sway * 0.3, 10.0 - len * 0.45, z + sway * 0.2],
        [x + sway * 0.6, 10.0 - len * 0.75, z - sway * 0.2],
        [x + sway, 10.0 - len, z + sway * 0.1],
      ];
      this.tube(pts, 0.045 + rnd() * 0.05, m.root, 12, 5);
      if (rnd() > 0.55) {
        const pod = new THREE.Mesh(new THREE.SphereGeometry(0.14 + rnd() * 0.1, 10, 8), rnd() > 0.5 ? growthMat : growthTeal);
        pod.position.set(pts[3][0], pts[3][1] - 0.12, pts[3][2]);
        pod.scale.y = 1.5;
        this.group.add(pod);
        const sp = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: getGlowTexture(), color: rnd() > 0.5 ? hdr(0xff7a35, 1.1) : hdr(0x40f0c8, 1.0), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
        );
        sp.position.copy(pod.position);
        sp.scale.setScalar(1.3);
        this.group.add(sp);
      }
    }

    // Roots crawling over the walls
    const wallRoots: [number, number, number][][] = [
      [
        [-10.82, 0.1, -18.0],
        [-10.7, 2.8, -22.0],
        [-10.75, 1.0, -27.0],
        [-10.65, 5.2, -32.0],
        [-10.8, 0.1, -39.5],
      ],
      [
        [10.82, 0.1, -40.0],
        [10.7, 3.0, -36.0],
        [10.75, 1.2, -30.5],
        [10.65, 4.6, -25.5],
        [10.82, 0.1, -18.5],
      ],
      [
        [-8.0, 10.0, -41.55],
        [-4.0, 8.3, -41.6],
        [-1.0, 9.0, -41.65],
        [2.5, 7.2, -41.6],
        [6.5, 9.2, -41.55],
        [9.0, 7.0, -41.5],
      ],
    ];
    for (const pts of wallRoots) this.tube(pts, 0.34, m.root, 36, 8);
    for (const pts of wallRoots) this.tube(pts.map(([x, y, z]) => [x * 0.985, y + 0.12, z * 0.985 + (z < -40 ? 0.15 : 0)]), 0.045, this.glow(0xff6a2c, 1.6), 32, 5);

    // Wall sconces
    for (const s of [-1, 1]) {
      for (const z of [-37.0, -29.0, -21.0]) {
        this.box(0.90, 0.16, 0.12, m.darkMetal, s * 10.86, 6.3, z, { ray: false, cast: false });
        this.box(0.75, 0.07, 0.06, this.glow(0xff7a3a, 2.0), s * 10.78, 6.3, z, { ray: false, cast: false, recv: false });
      }
    }

    // Cover planters
    const planters: [number, number][] = [
      [-6.3, -22.5],
      [6.2, -24.0],
      [-5.8, -35.2],
      [6.2, -34.2],
    ];
    planters.forEach(([px, pz], idx) => this.makePlanter(px, pz, idx));

    this.racks.shotgun = this.makeRack('shotgun', new THREE.Vector3(-6.8, 0, -39.2), Math.PI / 2);
    this.shards.push(this.makeShard('garden', 2, 8.4, -19.8));

    // Small floor lights near the gate
    this.box(0.1, 0.04, 5.2, this.glow(0xff7a36, 1.4), 0, 0.02, -38.0, { ray: false, cast: false, recv: false });
  }

  private makePlanter(x: number, z: number, idx: number): void {
    const m = this.mats;
    const half = 1.08;
    this.box(2.16, 0.92, 2.16, m.stone, x, 0.46, z, {
      collider: { minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half },
    });
    this.box(2.26, 0.12, 2.26, m.metalTrim, x, 0.96, z, { ray: false });
    this.box(1.86, 0.08, 1.86, m.soil, x, 1.02, z, { ray: false });
    this.box(2.2, 0.06, 2.2, this.glow(0xff7a30, 1.3), x, 0.16, z, { ray: false, cast: false, recv: false });
    // Root tuft
    for (let k = 0; k < 3; k++) {
      const a = k * 2.2 + idx;
      this.tube(
        [
          [x + Math.cos(a) * 0.25, 1.0, z + Math.sin(a) * 0.25],
          [x + Math.cos(a + 0.7) * 0.5, 1.8, z + Math.sin(a + 0.7) * 0.5],
          [x + Math.cos(a + 1.2) * 0.35, 2.5, z + Math.sin(a + 1.2) * 0.35],
        ],
        0.16,
        m.root,
        12,
        7,
      );
    }
    // Glowing crown bloom
    const mat = idx % 2 === 0 ? this.glow(0xff7a30, 2.5) : this.glow(0x45f2ca, 2.3);
    for (let k = 0; k < 6; k++) {
      const a = k * 1.1 + idx;
      const r = 0.2 + (k % 3) * 0.18;
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.09 + (k % 2) * 0.04, 8, 6), mat);
      s.position.set(x + Math.cos(a) * r, 1.45 + (k % 3) * 0.24, z + Math.sin(a) * r);
      this.group.add(s);
    }
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color: idx % 2 === 0 ? hdr(0xff7a30, 1.2) : hdr(0x45f2ca, 1.1),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    sp.position.set(x, 1.7, z);
    sp.scale.setScalar(2.4);
    this.group.add(sp);
  }

  // ------------------------------------------------------------------ Choir Core

  private buildCore(): void {
    const m = this.mats;
    const cz = -60.8;
    // Floor disc
    const floor = new THREE.Mesh(new THREE.CircleGeometry(11.75, 72), matFrom(makeSurface(71, '#1b1214', '#2e1a19', '#080405', 1), 6, 6, 0.27, 0.9, 1.35));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, cz);
    floor.receiveShadow = true;
    this.group.add(floor);
    this.raycast.push(floor);

    // Concentric floor rings
    const ringColors = [0xff5a24, 0xff7a36, 0xff8a45];
    for (let i = 0; i < 3; i++) {
      const r = 2.6 + i * 2.55;
      const mat = new THREE.MeshBasicMaterial({ color: hdr(ringColors[i], 1.6), transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.04, r + 0.04, 96), mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(0, 0.025, cz);
      this.group.add(ring);
      this.coreRingMats.push(mat);
    }
    // Radial inlay spokes
    const spokeMat = new THREE.MeshBasicMaterial({ color: hdr(0xff6a2c, 1.0), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      if (Math.cos(a) > 0.9) continue;
      const spoke = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 9.5), spokeMat);
      spoke.rotation.x = -Math.PI / 2;
      spoke.rotation.z = a;
      spoke.position.set(-Math.sin(a) * 5.4, 0.022, cz - Math.cos(a) * 5.4);
      this.group.add(spoke);
    }

    // Outer wall, ceiling, crown ring
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(11.75, 11.75, 10, 72, 1, true),
      matFrom(makeSurface(83, '#1d1417', '#301c1b', '#080405', 4), 6, 2.2, 0.85, 0.7, 0.9),
    );
    (wall.material as THREE.MeshStandardMaterial).side = THREE.BackSide;
    wall.position.set(0, 5, cz);
    wall.receiveShadow = true;
    this.group.add(wall);
    this.raycast.push(wall);
    const ceiling = new THREE.Mesh(new THREE.CircleGeometry(11.75, 72), this.polymerCrate());
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, 10.05, cz);
    this.group.add(ceiling);
    const crownRing = new THREE.Mesh(new THREE.TorusGeometry(11.42, 0.26, 10, 96), m.darkMetal);
    crownRing.rotation.x = Math.PI / 2;
    crownRing.position.set(0, 9.72, cz);
    this.group.add(crownRing);
    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(11.62, 0.16, 8, 96), m.metalTrim);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.set(0, 0.1, cz);
    this.group.add(baseRing);

    // Wall ribs and molten light strips
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      if (Math.cos(a) > 0.9) continue;
      const x = Math.sin(a) * 11.42;
      const z = cz + Math.cos(a) * 11.42;
      this.box(0.6, 10, 0.8, m.darkMetal, x, 5, z, { ry: a, ray: false, cast: false });
      const x2 = Math.sin(a) * 11.06;
      const z2 = cz + Math.cos(a) * 11.06;
      this.box(0.07, 7.8, 0.07, this.glow(0xff6028, 1.9), x2, 5.2, z2, { ry: a, ray: false, cast: false });
      this.box(0.4, 0.12, 0.72, m.glowOrange, x2, 1.15, z2, { ry: a, ray: false, cast: false });
    }

    // Suspended Choir heart
    this.heart = new THREE.Group();
    this.heart.position.set(0, 8.25, -64.2);
    this.group.add(this.heart);
    const heartMat = new THREE.MeshStandardMaterial({ color: 0x3a1118, roughness: 0.5, metalness: 0.25, emissive: 0x7a160a, emissiveIntensity: 0.9, envMapIntensity: 0.8 });
    const lobes: [number, number, number, number][] = [
      [0, 0, 0, 1.35],
      [1.0, 0.25, 0.2, 0.85],
      [-1.05, 0.1, -0.1, 0.9],
      [0.35, 0.75, -0.2, 0.8],
      [-0.4, -0.65, 0.25, 0.85],
      [0.55, -0.55, -0.45, 0.7],
      [-0.7, 0.45, 0.55, 0.65],
      [0.15, 0.1, 0.95, 0.72],
      [0.15, 0.15, -0.95, 0.78],
    ];
    for (const [x, y, z, r] of lobes) {
      const lobe = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), heartMat);
      lobe.position.set(x, y, z);
      lobe.scale.set(1, 1.1, 0.95);
      lobe.castShadow = true;
      this.heart.add(lobe);
    }
    this.heartCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 2), this.glow(0xff7a32, 3.0));
    this.heartCore.position.set(0, -0.1, 0.9);
    this.heart.add(this.heartCore);
    const heartHaloMat = this.glow(0xff6a2c, 1.5);
    for (const [r, rx, rz] of [
      [2.25, 0.7, 0.3],
      [2.9, -0.5, 0.9],
    ] as const) {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(r, 0.045, 8, 64), heartHaloMat);
      halo.rotation.set(rx, 0, rz);
      halo.position.y = 0.1;
      this.heart.add(halo);
    }
    const heartSp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: getGlowTexture(), color: hdr(0xff6a2c, 1.7), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    );
    heartSp.position.set(0, -0.1, 1.4);
    heartSp.scale.setScalar(6.5);
    this.heart.add(heartSp);
    // Tendons to the ceiling
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const p0: [number, number, number] = [Math.cos(a) * 0.9, -0.5, -64.2 + Math.sin(a) * 0.8];
      const p1: [number, number, number] = [Math.cos(a) * 1.6, 1.1, -64.2 + Math.sin(a) * 1.4];
      const p2: [number, number, number] = [Math.cos(a) * 3.0, 1.85, -64.2 + Math.sin(a) * 2.6];
      this.tube([p0, p1, p2], 0.22, m.root, 16, 8);
    }

    // Cover pylons
    for (const s of [-1, 1]) {
      const px = s * 5.4;
      const pz = -55.4;
      this.box(1.65, 2.6, 1.65, m.darkMetal, px, 1.3, pz, { collider: { minX: px - 0.84, maxX: px + 0.84, minZ: pz - 0.84, maxZ: pz + 0.84 } });
      this.box(1.85, 0.24, 1.85, m.metalTrim, px, 2.62, pz);
      this.box(1.4, 0.25, 1.4, m.stone, px, 2.86, pz, { ray: false });
      for (const sy of [-1, 1]) {
        this.box(0.08, 1.9, 0.09, this.glow(0xff6a2c, 2.0), px, 1.35, pz + sy * 0.84, { ray: false, cast: false, recv: false });
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.04, 8, 36), this.glow(0xff8a45, 1.8));
      ring.position.set(px, 3.4, pz);
      ring.rotation.x = Math.PI / 2;
      this.group.add(ring);
    }

    // Core console
    const con = new THREE.Group();
    con.position.set(0, 0, -70.15);
    this.group.add(con);
    this.box(1.9, 1.0, 0.7, m.darkMetal, 0, 0.5, 0, {
      parent: con,
      collider: { minX: -0.98, maxX: 0.98, minZ: -70.53, maxZ: -69.76 },
    });
    this.box(2.0, 0.14, 0.86, m.metalTrim, 0, 1.04, 0.06, { parent: con, rx: -0.5 });
    this.coreConsoleMat = new THREE.MeshBasicMaterial({
      map: makeScreenTexture('CHOIR CORE', ['CANTOR // SILENT', '63,000 MINDS WAITING', 'DECISION PENDING'], 'ACCESS GRANTED'),
      color: new THREE.Color().setRGB(1.7, 0.55, 0.24),
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 0.52), this.coreConsoleMat);
    scr.position.set(0, 1.22, 0.27);
    scr.rotation.x = -0.5;
    con.add(scr);
    // Reactor conduit column behind the console
    this.box(2.6, 10, 0.9, m.darkMetal, 0, 5, -71.75);
    this.box(3.2, 0.5, 1.2, m.metalTrim, 0, 0.25, -71.55);
    this.box(3.2, 0.5, 1.2, m.metalTrim, 0, 7.6, -71.55);
    for (const [x, h] of [
      [-0.75, 6.2],
      [0, 7.2],
      [0.75, 6.2],
    ] as const) {
      const mat = this.glow(0xff5a24, 2.0);
      this.coreConduitMats.push(mat);
      this.cyl(0.11, 0.11, h, 12, mat, x, 4.4, -71.2, { ray: false, cast: false, recv: false });
    }
    const conRing = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.05, 8, 48), this.glow(0xff7a35, 1.8));
    conRing.position.set(0, 8.1, -71.15);
    this.group.add(conRing);

    this.shards.push(this.makeShard('diagnostic', 3, -6.9, -52.9));
    this.setCoreConsoleReady(false);

    // Gate C at the mouth of the core
    this.gates.C = this.makeGate('C', new THREE.Vector3(0, 0, -49.95), 5.8, 4.35, 0xff6a2c);
  }

  // ------------------------------------------------------------------ corridors, racks, shards, gates

  private buildCorridors(): void {
    const m = this.mats;
    // Corridor A: z -11.5 .. -16.5
    this.box(6.8, 0.3, 5.4, m.corridorFloor, 0, -0.15, -14.0, { cast: false });
    this.box(0.45, 4.65, 5.4, m.corridorWall, -3.35, 2.32, -14.0);
    this.box(0.45, 4.65, 5.4, m.corridorWall, 3.35, 2.32, -14.0);
    this.box(6.8, 0.3, 5.4, this.polymerCrate(), 0, 4.7, -14.0, { cast: false });
    for (let i = 0; i < 3; i++) {
      const z = -12.6 - i * 1.45;
      this.box(0.16, 4.5, 0.32, m.metalTrim, -3.16, 2.25, z);
      this.box(0.16, 4.5, 0.32, m.metalTrim, 3.16, 2.25, z);
      this.box(6.5, 0.28, 0.32, m.metalTrim, 0, 4.46, z);
      this.box(0.06, 2.8, 0.07, this.glow(0x6fe8ff, 1.6), -3.06, 2.2, z, { ray: false, cast: false, recv: false });
      this.box(0.06, 2.8, 0.07, this.glow(0x6fe8ff, 1.6), 3.06, 2.2, z, { ray: false, cast: false, recv: false });
      this.box(3.4, 0.07, 0.14, this.glow(0xb6f2ff, 1.8), 0, 4.4, z, { ray: false, cast: false, recv: false });
    }
    this.box(0.08, 0.03, 4.4, this.glow(0x6fe8ff, 1.2), 0, 0.02, -14.0, { ray: false, cast: false, recv: false });

    // Corridor B: z -41.5 .. -50.2
    this.box(6.8, 0.3, 8.9, matFrom(makeSurface(37, '#1a222a', '#27333d', '#070a0e', 4), 2.2, 3.6, 0.4, 0.84, 1.15), 0, -0.15, -45.75, { cast: false });
    this.box(0.45, 4.65, 8.9, matFrom(makeSurface(37, '#1a222a', '#27333d', '#070a0e', 4), 3.4, 1.5, 0.9, 0.75, 1.0), -3.35, 2.32, -45.75);
    this.box(0.45, 4.65, 8.9, matFrom(makeSurface(37, '#1a222a', '#27333d', '#070a0e', 4), 3.4, 1.5, 0.9, 0.75, 1.0), 3.35, 2.32, -45.75);
    this.box(6.8, 0.3, 8.9, this.polymerCrate(), 0, 4.7, -45.75, { cast: false });
    for (let i = 0; i < 5; i++) {
      const z = -42.5 - i * 1.85;
      this.box(0.2, 4.5, 0.36, m.metalTrim, -3.14, 2.25, z);
      this.box(0.2, 4.5, 0.36, m.metalTrim, 3.14, 2.25, z);
      this.box(6.5, 0.3, 0.36, m.metalTrim, 0, 4.45, z);
      const c = i % 2 === 0 ? 0xff6a2c : 0xff9a45;
      this.box(0.07, 2.9, 0.08, this.glow(c, 1.7), -3.0, 2.2, z, { ray: false, cast: false, recv: false });
      this.box(0.07, 2.9, 0.08, this.glow(c, 1.7), 3.0, 2.2, z, { ray: false, cast: false, recv: false });
      this.box(0.9, 0.06, 0.12, this.glow(c, 1.9), 0, 4.37, z, { ray: false, cast: false, recv: false });
    }
    this.box(0.08, 0.03, 8.2, this.glow(0xff7a36, 1.3), 0, 0.02, -45.85, { ray: false, cast: false, recv: false });

    // Gates B and C
    this.gates.B = this.makeGate('B', new THREE.Vector3(0, 0, -41.75), 5.8, 4.3, 0xff6a2c);
    for (const s of [-1, 1]) {
      this.box(0.34, 4.35, 0.55, m.metalTrim, s * 3.08, 2.17, -41.62);
      this.box(0.08, 3.2, 0.1, m.hazard, s * 2.9, 1.7, -41.34, { ray: false, cast: false, recv: false });
    }
    this.box(6.5, 0.36, 0.55, m.metalTrim, 0, 4.42, -41.62);
    for (const s of [-1, 1]) {
      this.box(0.34, 4.4, 0.55, m.metalTrim, s * 3.08, 2.2, -49.82);
      this.box(0.08, 3.3, 0.1, m.hazard, s * 2.9, 1.75, -49.54, { ray: false, cast: false, recv: false });
    }
    this.box(6.5, 0.36, 0.55, m.metalTrim, 0, 4.45, -49.82);
  }

  private makeGate(id: GateId, pos: THREE.Vector3, width: number, height: number, color: number): GateNode {
    const m = this.mats;
    const g = new THREE.Group();
    g.position.copy(pos);
    this.group.add(g);
    // Housing and side rails
    this.box(width + 0.5, 0.34, 0.6, m.metalTrim, 0, height + 0.17, 0, { parent: g });
    this.box(width + 0.1, 0.08, 0.14, m.glowOrange, 0, height - 0.04, 0.3, { parent: g, ray: false, cast: false, recv: false });
    for (const s of [-1, 1]) {
      this.box(0.2, height, 0.42, m.darkMetal, s * (width / 2 + 0.08), height / 2, 0, { parent: g });
      this.box(0.05, height - 0.3, 0.07, this.glow(color, 1.8), s * (width / 2 - 0.06), height / 2, 0.24, { parent: g, ray: false, cast: false, recv: false });
    }
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: hdr(color, 1.8) },
        uOpacity: { value: 1 },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        void main(){
          float x = vUv.x; float y = vUv.y;
          float edge = smoothstep(0.0, 0.06, x) * smoothstep(1.0, 0.94, x);
          float bars = smoothstep(0.62, 1.0, sin(y * 58.0 - uTime * 3.0) * 0.5 + 0.5);
          float fine = smoothstep(0.86, 1.0, sin(y * 170.0 + uTime * 5.0) * 0.5 + 0.5);
          float cell = step(0.82, hash(floor(vec2(x * 8.0, y * 12.0 + uTime * 0.4))));
          float pulse = 0.75 + 0.25 * sin(uTime * 2.4 + y * 4.0);
          float a = (0.08 + bars * 0.34 + fine * 0.22 + cell * 0.1) * edge * pulse;
          vec3 col = uColor * (0.55 + bars * 0.9 + fine * 0.5);
          gl_FragColor = vec4(col, a * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const barrier = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
    barrier.position.set(0, height / 2, 0);
    barrier.renderOrder = 4;
    g.add(barrier);
    const node: GateNode = {
      id,
      group: g,
      barrier,
      mat,
      collider: { minX: -3.15, maxX: 3.15, minZ: pos.z - 0.34, maxZ: pos.z + 0.34 },
      open: false,
      amount: 0,
      height,
    };
    return node;
  }

  private makeRack(id: 'rifle' | 'shotgun', pos: THREE.Vector3, rotY: number): RackNode {
    const m = this.mats;
    const g = new THREE.Group();
    g.position.copy(pos);
    g.rotation.y = rotY;
    this.group.add(g);
    const color = id === 'rifle' ? 0x6fe8ff : 0xff8a3d;
    const stripMat = this.glow(color, 0.24);
    // Pedestal + backboard (local front is +Z)
    this.box(1.4, 0.8, 0.7, m.darkMetal, 0, 0.4, 0, {
      parent: g,
      collider: { minX: pos.x - 0.55, maxX: pos.x + 0.55, minZ: pos.z - 0.55, maxZ: pos.z + 0.55 },
    });
    this.box(1.5, 0.1, 0.8, m.metalTrim, 0, 0.85, 0, { parent: g });
    this.box(1.55, 1.8, 0.14, m.metalTrim, 0, 1.85, -0.3, { parent: g });
    this.box(1.4, 0.07, 0.08, stripMat, 0, 2.74, -0.22, { parent: g, ray: false, cast: false, recv: false });
    this.box(0.07, 1.55, 0.08, stripMat, -0.7, 1.95, -0.22, { parent: g, ray: false, cast: false, recv: false });
    this.box(0.07, 1.55, 0.08, stripMat, 0.7, 1.95, -0.22, { parent: g, ray: false, cast: false, recv: false });
    this.box(1.2, 0.06, 0.08, stripMat, 0, 1.06, -0.22, { parent: g, ray: false, cast: false, recv: false });
    // Weapon display
    const weapon = buildWeaponProp(id);
    weapon.rotation.y = Math.PI / 2;
    weapon.position.set(0.3, 1.92, -0.08);
    weapon.scale.setScalar(1.08);
    weapon.visible = false;
    g.add(weapon);
    const ringMat = this.glow(color, 2.0);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.025, 8, 40), ringMat);
    ring.position.set(0, 1.9, -0.06);
    ring.visible = false;
    g.add(ring);
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: getGlowTexture(), color: hdr(color, 0.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    );
    sp.position.set(0, 1.95, -0.02);
    sp.scale.setScalar(2.2);
    sp.name = 'rack-glow';
    g.add(sp);
    void m;
    return { id, group: g, weapon, ring, stripMat, state: 'hidden', pos: pos.clone() };
  }

  private makeShard(id: string, index: number, x: number, z: number): ShardNode {
    const m = this.mats;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    this.group.add(g);
    this.cyl(0.27, 0.34, 0.82, 10, m.darkMetal, 0, 0.41, 0, {
      parent: g,
      collider: { minX: x - 0.36, maxX: x + 0.36, minZ: z - 0.36, maxZ: z + 0.36 },
    });
    this.cyl(0.36, 0.36, 0.08, 12, m.metalTrim, 0, 0.85, 0, { parent: g, ray: false });
    this.box(0.36, 0.035, 0.06, this.glow(0xff8a45, 2.1), 0, 0.5, 0.3, { parent: g, ray: false, cast: false, recv: false });
    const baseY = 1.36;
    const crystalMat = this.glow(0xffa04a, 2.6);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.19, 0), crystalMat);
    crystal.position.set(0, baseY, 0);
    crystal.scale.y = 1.35;
    g.add(crystal);
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: getGlowTexture(), color: hdr(0xff8a3d, 1.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    );
    sp.position.set(0, baseY, 0);
    sp.scale.setScalar(1.5);
    g.add(sp);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.016, 6, 32), crystalMat);
    ring.position.set(0, baseY, 0);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    const light = new THREE.PointLight(0xff8a3d, 2.4, 3.4, 2);
    light.position.set(0, baseY + 0.1, 0.25);
    g.add(light);
    return { id, index, group: g, crystal, sprite: sp, ring, light, collected: false, baseY, pos: new THREE.Vector3(x, baseY, z) };
  }

  private polymerCrate(): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color: 0x0a0f14, metalness: 0.7, roughness: 0.62, envMapIntensity: 0.7 });
  }

  // ------------------------------------------------------------------ decor

  /** Additive neon sign plane (registered for the tube flicker). */
  private neonSign(text: string, sub: string, css: string, x: number, y: number, z: number, rotY: number, w: number, h: number, gain = 1.4): void {
    const mat = new THREE.MeshBasicMaterial({
      map: makeNeonTexture(text, sub, css),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    mat.color.setRGB(gain, gain, gain);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.renderOrder = 2;
    this.detailGroup.add(mesh);
    this.neonMats.push({ mat, hex: null, base: gain, phase: 1.3 + this.neonMats.length * 2.9 });
  }

  /**
   * Extra detail for the top two tiers: neon signage, sagging cables and vines,
   * wet-floor puddle decals and coloured accent tubes. All of it lives in one
   * group that LOW hides in a single step.
   */
  private buildDecor(): void {
    const m = this.mats;
    const d = this.detailGroup;
    const neonStrip = (hex: number, intensity: number): THREE.MeshBasicMaterial => {
      const mat = new THREE.MeshBasicMaterial({ color: hdr(hex, intensity), toneMapped: false });
      this.neonMats.push({ mat, hex, base: intensity, phase: 4.0 + this.neonMats.length * 3.7 });
      return mat;
    };

    // ---- Cryo Deck neon (mounted between the wall pillars) ----
    this.neonSign('HALCYON', 'ARK // ORISON DEEP SYSTEMS', '#5fe6ff', -11.62, 5.95, 6.02, Math.PI / 2, 2.9, 1.09, 1.25);
    this.neonSign('CRYO 09', 'BAY 114 // STABLE', '#ff9a4d', -11.62, 5.95, -5.14, Math.PI / 2, 2.9, 1.09, 1.25);
    this.neonSign('STAY AWAKE', 'THEY HEAR YOU', '#ff4fa3', 11.62, 5.95, 2.30, -Math.PI / 2, 2.9, 1.09, 1.3);
    this.neonSign('NO SIGNAL', 'DECK 09 // OFFLINE', '#ff4636', 11.62, 5.95, -8.86, -Math.PI / 2, 2.9, 1.09, 1.2);
    this.neonSign('LAST LIGHT', 'HALCYON // 19 YEARS', '#5fe6ff', 5.2, 7.5, 13.68, Math.PI, 4.2, 1.58, 1.15);
    this.neonSign('OPEN PODS', 'SHE IS WAITING', '#ff4fa3', -5.2, 7.5, 13.68, Math.PI, 4.2, 1.58, 1.1);
    for (const [x, z] of [[-8.9, 4.2], [8.9, -6.6], [-8.9, -9.4], [8.9, 9.0]] as const) {
      this.box(3.0, 0.055, 0.14, neonStrip(0xff4fa3, 1.5), x, 8.3, z, { parent: d, ray: false, cast: false, recv: false });
    }

    // ---- Corridors: coloured accent tubes ----
    this.box(0.06, 0.1, 4.0, neonStrip(0xff4fa3, 1.6), -3.06, 3.4, -14.0, { parent: d, ray: false, cast: false, recv: false });
    this.box(0.06, 0.1, 6.2, neonStrip(0x5fe6ff, 1.5), 3.06, 3.5, -45.8, { parent: d, ray: false, cast: false, recv: false });

    // ---- Orchard signage on the grow walls ----
    this.neonSign('THE ORCHARD', 'SOMETHING GROWS', '#ffb04d', -10.86, 6.9, -29.2, Math.PI / 2, 4.4, 1.65, 1.05);
    this.neonSign('STAY AWAKE', 'NINETEEN YEARS', '#ff4fa3', 10.86, 6.9, -34.0, -Math.PI / 2, 4.2, 1.58, 1.0);
    this.neonSign('HALCYON', 'WE REMEMBER YOU', '#7fe9ff', 10.86, 6.9, -22.8, -Math.PI / 2, 3.8, 1.43, 0.95);

    // ---- Choir Core signage around the ring ----
    const cz = -60.8;
    const coreSigns: [number, string, string, string, number][] = [
      [0.62, 'THE CHOIR', 'WE STAYED AWAKE', '#ff4fa3', 0.85],
      [-0.68, 'SING', 'NINETEEN YEARS', '#ffb04d', 0.85],
      [2.25, 'HALCYON', 'NO MORE SLEEP', '#7fe9ff', 0.8],
      [-2.3, 'NO EXIT', 'ORISON // 19.04', '#ff4636', 0.8],
    ];
    for (const [a, title, sub, css, gain] of coreSigns) {
      this.neonSign(title, sub, css, Math.sin(a) * 10.95, 7.2, cz + Math.cos(a) * 10.95, a + Math.PI, 4.0, 1.5, gain);
    }

    // ---- Sagging ceiling cables: Cryo, corridors ----
    const cable = (pts: [number, number, number][], r: number): void => {
      this.tube(pts, r, m.darkMetal, 18, 5, d);
    };
    for (const z of [10.4, 2.2, -5.8]) {
      cable([[-9.4, 8.9, z], [-6.2, 8.42, z - 0.7], [-2.4, 8.86, z], [2.2, 8.5, z - 0.6], [6.6, 8.9, z - 0.2], [9.6, 8.72, z - 0.8]], 0.045);
      cable([[-8.8, 8.86, z + 0.5], [-3.0, 8.62, z + 0.3], [3.4, 8.78, z + 0.4], [8.9, 8.6, z + 0.2]], 0.03);
    }
    cable([[-2.3, 4.42, -11.7], [-2.05, 4.12, -12.9], [-2.35, 4.3, -14.2], [-2.0, 4.06, -15.4], [-2.3, 4.4, -16.3]], 0.035);
    cable([[2.3, 4.42, -11.7], [2.0, 4.2, -13.2], [2.35, 4.32, -14.6], [2.1, 4.1, -15.8], [2.3, 4.4, -16.3]], 0.03);
    cable([[-1.7, 4.44, -11.8], [-1.5, 4.26, -13.6], [-1.75, 4.4, -14.7], [-1.55, 4.22, -16.2]], 0.025);
    cable([[-2.3, 4.42, -41.9], [-2.0, 4.1, -43.4], [-2.35, 4.3, -45.0], [-2.05, 4.05, -46.6], [-2.3, 4.4, -49.9]], 0.04);
    cable([[2.3, 4.42, -41.9], [2.0, 4.18, -44.0], [2.35, 4.32, -46.0], [2.05, 4.08, -47.8], [2.3, 4.4, -49.9]], 0.03);

    // ---- Orchard: hanging vines with glowing seed tips ----
    for (const [x, z, len] of [[-7.2, -23.4, 2.6], [7.0, -25.8, 3.1], [-6.6, -34.4, 2.9], [6.8, -36.4, 2.4], [-9.2, -29.6, 2.2], [9.3, -30.6, 2.5]] as const) {
      this.tube([[x, 9.9, z], [x + 0.35, 9.9 - len * 0.45, z + 0.2], [x - 0.2, 9.9 - len * 0.8, z - 0.15], [x + 0.15, 9.9 - len, z + 0.1]], 0.065, m.root, 16, 6, d);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), neonStrip(0xff7a3a, 1.8));
      tip.position.set(x + 0.15, 9.9 - len - 0.05, z + 0.1);
      d.add(tip);
    }

    // ---- Core: drooping power trunks from the crown ----
    for (const a of [0.9, -0.9, 2.0, -2.0, 2.75, -2.75]) {
      cable(
        [
          [Math.sin(a) * 6.4, 9.9, cz + Math.cos(a) * 6.4],
          [Math.sin(a) * 8.2, 9.0, cz + Math.cos(a) * 8.2],
          [Math.sin(a) * 10.2, 7.6, cz + Math.cos(a) * 10.2],
          [Math.sin(a) * 11.0, 6.0, cz + Math.cos(a) * 11.0],
        ],
        0.07,
      );
    }

    // ---- Wet-floor puddle decals ----
    const puddleMat = new THREE.MeshStandardMaterial({
      color: 0x060b10,
      metalness: 0.55,
      roughness: 0.06,
      envMapIntensity: 1.5,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const puddleGeo = new THREE.CircleGeometry(1, 28);
    const puddles: [number, number, number, number, number][] = [
      [2.4, 3.0, 1.7, 0.85, 0.4], [-3.6, -6.0, 1.25, 0.7, -0.3], [6.2, -2.4, 1.05, 0.5, 0.8], [-6.6, 7.2, 0.95, 0.5, 0.2],
      [0.3, -14.2, 1.05, 0.62, 0.1],
      [-0.4, -45.2, 1.15, 0.7, -0.2], [0.6, -47.9, 0.85, 0.55, 0.5],
      [3.8, -25.2, 1.35, 0.72, 0.7], [-4.4, -33.6, 1.2, 0.62, -0.4], [4.6, -36.4, 1.05, 0.55, 0.3],
      [3.6, -57.4, 1.3, 0.75, 0.5], [-4.2, -63.8, 1.2, 0.66, -0.5], [1.8, -67.0, 1.0, 0.6, 0.2],
    ];
    this.puddleMat = puddleMat;
    for (const [x, z, sx, sz, rot] of puddles) {
      const p = new THREE.Mesh(puddleGeo, puddleMat);
      p.rotation.x = -Math.PI / 2;
      p.rotation.z = rot;
      p.position.set(x, 0.014, z);
      p.scale.set(sx, sz, 1);
      d.add(p);
    }
  }

  // ------------------------------------------------------------------ wet floor

  /**
   * One mirror plane per zone, rendered at 384x216 into an HDR target and
   * composited additively by WET_SHADER. The rig sits on RIG_LAYER so the
   * first-person weapon never shows up in a puddle.
   */
  private buildReflections(): void {
    const defs: { zone: number; w: number; h: number; x: number; z: number }[] = [
      { zone: 0, w: 23, h: 25, x: 0, z: 1.0 },
      { zone: 1, w: 21, h: 21, x: 0, z: -30.5 },
      { zone: 2, w: 20, h: 18.5, x: 0, z: -60.8 },
    ];
    for (const def of defs) {
      const refl = new Reflector(new THREE.PlaneGeometry(def.w, def.h), {
        textureWidth: 384,
        textureHeight: 216,
        clipBias: 0.004,
        multisample: 0,
        shader: WET_SHADER,
      });
      refl.name = `wet-floor-${def.zone}`;
      refl.rotation.x = -Math.PI / 2;
      refl.position.set(def.x, 0.012, def.z);
      refl.renderOrder = 1;
      const mat = refl.material as THREE.ShaderMaterial;
      mat.transparent = true;
      mat.blending = THREE.AdditiveBlending;
      mat.depthWrite = false;
      mat.toneMapped = false;
      mat.uniforms.color.value?.setRGB(1.5, 1.58, 1.72);
      mat.uniforms.uWet.value = 1;
      if (this.camera) refl.getReflectionCamera(this.camera).layers.disable(RIG_LAYER);
      refl.visible = false;
      this.group.add(refl);
      this.reflectors.push({ mesh: refl, zone: def.zone, mat });
    }
  }

  // ------------------------------------------------------------------ weather

  /**
   * Two long-lived particle systems: irrigation rain over the Orchard and slow
   * embers over the Choir Core. Both wrap around weatherFocus, so they follow
   * the player without sliding with the camera.
   */
  private buildWeather(): void {
    // Rain: line segments, one per drop, 9.6 m tall column around the Orchard.
    const drops = 820;
    const rnd = mulberry(4242);
    this.rainCount = drops;
    this.rainPos = new Float32Array(drops * 6);
    this.rainSeed = new Float32Array(drops * 3);
    for (let i = 0; i < drops; i++) {
      const x = (rnd() * 2 - 1) * 12.5;
      const y = 0.2 + rnd() * 9.2;
      const z = -30.2 + (rnd() * 2 - 1) * 11.5;
      const len = 0.34 + rnd() * 0.38;
      const o = i * 6;
      this.rainPos[o] = x;
      this.rainPos[o + 1] = y;
      this.rainPos[o + 2] = z;
      this.rainPos[o + 3] = x;
      this.rainPos[o + 4] = y - len;
      this.rainPos[o + 5] = z;
      this.rainSeed[i * 3] = 11 + rnd() * 7;
      this.rainSeed[i * 3 + 1] = rnd() * 6.283;
      this.rainSeed[i * 3 + 2] = len;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: hdr(0xc4e9ff, 0.95),
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.rain = new THREE.LineSegments(rainGeo, rainMat);
    this.rain.name = 'fx-rain';
    this.rain.frustumCulled = false;
    this.rain.renderOrder = 3;
    this.rain.visible = false;
    this.group.add(this.rain);

    // Embers: slow orange motes drifting up through the Core.
    const motes = 170;
    const rnd2 = mulberry(9091);
    this.emberCount = motes;
    this.emberPos = new Float32Array(motes * 3);
    this.emberSeed = new Float32Array(motes * 2);
    for (let i = 0; i < motes; i++) {
      this.emberPos[i * 3] = (rnd2() * 2 - 1) * 10.5;
      this.emberPos[i * 3 + 1] = 0.15 + rnd2() * 9.0;
      this.emberPos[i * 3 + 2] = -60.8 + (rnd2() * 2 - 1) * 9.0;
      this.emberSeed[i * 2] = 0.22 + rnd2() * 0.5;
      this.emberSeed[i * 2 + 1] = rnd2() * 6.283;
    }
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(this.emberPos, 3));
    const emberMat = new THREE.PointsMaterial({
      color: hdr(0xffa25a, 2.1),
      size: 0.072,
      map: getGlowTexture(),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: false,
    });
    this.embers = new THREE.Points(emberGeo, emberMat);
    this.embers.name = 'fx-embers';
    this.embers.frustumCulled = false;
    this.embers.renderOrder = 2;
    this.embers.visible = false;
    this.group.add(this.embers);
  }

  private updateWeather(dt: number, time: number): void {
    const on = !!this.quality?.weather;
    const f = this.weatherFocus;
    if (this.rain) {
      const onRain = on && this.zoneIndex === 1;
      this.rain.visible = onRain;
      if (onRain && this.rainPos && this.rainSeed) {
        const pos = this.rainPos;
        const seed = this.rainSeed;
        const wind = 1.0 + Math.sin(time * 0.35) * 1.2;
        for (let i = 0; i < this.rainCount; i++) {
          const o = i * 6;
          const s = i * 3;
          let x = pos[o] + (wind + Math.sin(time * 1.7 + seed[s + 1]) * 0.6) * dt;
          let y = pos[o + 1] - seed[s] * dt;
          let z = pos[o + 2];
          if (y < 0.03) y += 9.6;
          if (x < f.x - 12.5) x += 25;
          else if (x > f.x + 12.5) x -= 25;
          if (z < f.z - 11.5) z += 23;
          else if (z > f.z + 11.5) z -= 23;
          const len = seed[s + 2];
          pos[o] = x;
          pos[o + 1] = y;
          pos[o + 2] = z;
          pos[o + 3] = x - wind * 0.035;
          pos[o + 4] = y - len;
          pos[o + 5] = z;
        }
        (this.rain.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      }
    }
    if (this.embers) {
      const onEmbers = on && this.zoneIndex === 2;
      this.embers.visible = onEmbers;
      if (onEmbers && this.emberPos && this.emberSeed) {
        const pos = this.emberPos;
        const seed = this.emberSeed;
        for (let i = 0; i < this.emberCount; i++) {
          const o = i * 3;
          const s = i * 2;
          let x = pos[o] + Math.sin(time * 0.8 + seed[s + 1]) * 0.42 * dt;
          let y = pos[o + 1] + seed[s] * dt;
          let z = pos[o + 2] + Math.cos(time * 0.6 + seed[s + 1] * 1.7) * 0.3 * dt;
          if (y > 9.2) y -= 9.0;
          if (x < f.x - 10.5) x += 21;
          else if (x > f.x + 10.5) x -= 21;
          if (z < f.z - 9) z += 18;
          else if (z > f.z + 9) z -= 18;
          pos[o] = x;
          pos[o + 1] = y;
          pos[o + 2] = z;
        }
        (this.embers.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      }
    }
  }

  // ------------------------------------------------------------------ dust

  private buildDust(): void {
    const make = (count: number, color: number, size: number, r: number, h: number, center: THREE.Vector3, speed: number, opacity: number): void => {
      const rnd = mulberry(Math.floor(center.z * 31 + 999));
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        pos[i * 3] = (rnd() * 2 - 1) * r;
        pos[i * 3 + 1] = rnd() * h;
        pos[i * 3 + 2] = (rnd() * 2 - 1) * r;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        color,
        size,
        map: getGlowTexture(),
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        toneMapped: false,
      });
      const points = new THREE.Points(geo, mat);
      points.position.copy(center);
      points.frustumCulled = false;
      this.group.add(points);
      this.dust.push({ points, speed, baseY: center.y, phase: rnd() * 6 });
    };
    make(230, 0x8fe6ff, 0.055, 10.5, 8, new THREE.Vector3(0, 0.4, 1), 0.008, 0.38);
    make(260, 0xffa060, 0.07, 10.0, 8.5, new THREE.Vector3(0, 0.4, -29.2), -0.006, 0.34);
    make(240, 0xff7a45, 0.065, 10.2, 8.5, new THREE.Vector3(0, 0.4, -60.8), 0.012, 0.42);
    make(90, 0xffc080, 0.1, 5.5, 5, new THREE.Vector3(0, 0.6, -64.2), -0.02, 0.3);
  }
}
