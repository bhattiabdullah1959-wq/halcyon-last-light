import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { World, type GateId, type ShardNode } from './world';
import { Effects } from './effects';
import { AudioEngine, type Mood } from './audio';
import { RIG_LAYER, WEAPON_DEFS, WEAPON_ORDER, buildWeaponRig, type WeaponDef, type WeaponId, type WeaponRig } from './weapons';
import { buildHusk, buildWarden, buildCantor, type EnemyKind, type EnemyModel } from './enemies';
import { CHAPTERS, SHARDS, ENDINGS, CHOICES, SPEAKER_LABEL, type DialogueLine, type Speaker, type ShardEntry } from './story';
import { getGlowTexture, hdr } from './textures';
import {
  UPGRADES,
  ECHO_MAX,
  ECHO_NAMES,
  ACHIEVEMENTS,
  loadMeta,
  saveMeta,
  purchaseUpgrade,
  grantAchievements,
  upgradeCost,
  upgradeLevel,
  computeRunMods,
  neutralRunMods,
  rollConditions,
  rollBoons,
  computeRunReward,
  echoScaling,
  romanEcho,
  echoName,
  clampRelayEcho,
  isEndlessEcho,
  endlessUnlocked,
  isEchoUnlocked,
  conditionDef,
  conditionName,
  boonDef,
  formatClock,
  formatPlaytime,
  type MetaState,
  type LnMods,
  type RunState,
  type Reward,
  type AchievementDef,
} from './longnight';
import {
  QUALITY_PROFILES,
  SHADOW_SIZES,
  defaultSettings,
  detectQuality,
  isQuality,
  loadQuality,
  loadSettings,
  saveQuality,
  saveSettings,
  type CustomSettings,
  type Quality as QualityLevel,
  type QualityProfile,
} from './quality';

export type Quality = QualityLevel;
export type Mode = 'title' | 'intro' | 'playing' | 'paused' | 'log' | 'dead' | 'choice' | 'ending' | 'relay' | 'boon' | 'runEnd';
type Stage = 'relay' | 'cryoWave' | 'cryoClear' | 'toOrchard' | 'orchardWave' | 'orchardClear' | 'toCore' | 'bossFight' | 'bossDead' | 'choice' | 'ending' | 'lnCryo' | 'lnOrchard' | 'lnAdvance' | 'lnBoss';
type CheckpointStage = 'cryoWave' | 'orchardWave' | 'bossFight';

interface WeaponSlotState {
  owned: boolean;
  mag: number;
  reserve: number;
}
type WeaponsState = Record<WeaponId, WeaponSlotState>;

interface Enemy {
  id: number;
  kind: EnemyKind;
  model: EnemyModel;
  hp: number;
  maxHp: number;
  alive: boolean;
  state: string;
  pos: THREE.Vector3;
  radius: number;
  speed: number;
  seed: number;
  orbitDir: number;
  y0: number;
  stateT: number;
  cooldown: number;
  attackTimer: number;
  attackIndex: number;
  charge: number;
  hitFlash: number;
  deathT: number;
  spawnT: number;
  kx: number;
  kz: number;
  heading: number;
  dyingBurstT: number;
  phase2: boolean;
  summons: { t: number; done: boolean }[];
  summonSaid: boolean;
  orbitAngle: number;
}

interface Projectile {
  mesh: THREE.Mesh;
  sprite: THREE.Sprite;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  damage: number;
  life: number;
}

interface Pickup {
  group: THREE.Group;
  crystal: THREE.Mesh;
  sprite: THREE.Sprite;
  type: 'health' | 'ammo';
  life: number;
  seed: number;
}

interface Checkpoint {
  stage: CheckpointStage;
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  hp: number;
  weapons: WeaponsState;
  current: WeaponId;
}

interface UIDom {
  hud: HTMLElement;
  title: HTMLElement;
  howto: HTMLElement;
  introCard: HTMLElement;
  pause: HTMLElement;
  log: HTMLElement;
  dead: HTMLElement;
  choice: HTMLElement;
  ending: HTMLElement;
  loading: HTMLElement;
  reticle: HTMLElement;
  hitmarker: HTMLElement;
  waypoint: HTMLElement;
  waypointDist: HTMLElement;
  subtitle: HTMLElement;
  subtitleSpeaker: HTMLElement;
  subtitleText: HTMLElement;
  interactPrompt: HTMLElement;
  interactLabel: HTMLElement;
  toast: HTMLElement;
  toastTitle: HTMLElement;
  toastSub: HTMLElement;
  chapterNum: HTMLElement;
  chapterName: HTMLElement;
  objectiveText: HTMLElement;
  threatLine: HTMLElement;
  threatCount: HTMLElement;
  shardCount: HTMLElement;
  hpValue: HTMLElement;
  hpFill: HTMLElement;
  vitalStatus: HTMLElement;
  weaponSlots: HTMLElement;
  weaponCode: HTMLElement;
  weaponName: HTMLElement;
  ammoMag: HTMLElement;
  ammoReserve: HTMLElement;
  ammoFill: HTMLElement;
  bossBar: HTMLElement;
  bossFill: HTMLElement;
  bossPhase: HTMLElement;
  shardChip: HTMLElement;
  lnLine: HTMLElement;
  relay: HTMLElement;
  relayCores: HTMLElement;
  relayLede: HTMLElement;
  relayEchoes: HTMLElement;
  relayEchoDetail: HTMLElement;
  relayConditions: HTMLElement;
  relayRecord: HTMLElement;
  relayUpgrades: HTMLElement;
  relayUpgradeSummary: HTMLElement;
  relayStats: HTMLElement;
  relayAchievements: HTMLElement;
  descendBtn: HTMLButtonElement;
  boon: HTMLElement;
  boonLede: HTMLElement;
  boonOptions: HTMLElement;
  runEnd: HTMLElement;
  runEndCard: HTMLElement;
  runEndKicker: HTMLElement;
  runEndTitle: HTMLElement;
  runEndLede: HTMLElement;
  runEndStats: HTMLElement;
  runEndUnlocks: HTMLElement;
  lockHint: HTMLElement;
  damageFx: HTMLElement;
  logCategory: HTMLElement;
  logIndex: HTMLElement;
  logTitle: HTMLElement;
  logBody: HTMLElement;
  logFooter: HTMLElement;
  deadCheckpoint: HTMLElement;
  choiceOrison: HTMLElement;
  choiceChoir: HTMLElement;
  choiceOrisonReply: HTMLElement;
  endingBg: HTMLImageElement;
  endingKicker: HTMLElement;
  endingTitle: HTMLElement;
  endingSubtitle: HTMLElement;
  endingBody: HTMLElement;
  endingLast: HTMLElement;
  endingStats: HTMLElement;
  muteBtn: HTMLButtonElement;
}

const EYE = 1.68;
const PITCH_MAX = 1.42;
const FOV_BASE = 74;
const ADS_FOV: Record<WeaponId, number> = { pistol: 62, rifle: 55, shotgun: 65 };
const ORB_GEO = new THREE.SphereGeometry(0.13, 10, 8);

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const easeOut = (t: number): number => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const wrapAngle = (a: number): number => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const cloneWeapons = (w: WeaponsState): WeaponsState => ({
  pistol: { ...w.pistol },
  rifle: { ...w.rifle },
  shotgun: { ...w.shotgun },
});
const initialWeapons = (): WeaponsState => ({
  pistol: { owned: true, mag: WEAPON_DEFS.pistol.magSize, reserve: WEAPON_DEFS.pistol.reserveStart },
  rifle: { owned: false, mag: 0, reserve: 0 },
  shotgun: { owned: false, mag: 0, reserve: 0 },
});

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uDamage: { value: 0 },
    uLow: { value: 0 },
    uInk: { value: 0 },
    uChroma: { value: 1 },
    uGrain: { value: 0.03 },
    uScan: { value: 0.01 },
    uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uDamage; uniform float uLow;
    uniform float uInk; uniform float uChroma; uniform float uGrain; uniform float uScan; uniform vec2 uTexel;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
    void main(){
      vec2 uv = vUv; vec2 c = uv - 0.5; float d = length(c);
      float ca = (0.0004 + uDamage * 0.007 + uLow * 0.0022) * uChroma * (0.35 + d * 2.0);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ca).b;
      // Comic ink lines: 8 neighbour taps, dark where luminance jumps (off in LOW).
      if (uInk > 0.001) {
        vec2 t = uTexel * 1.25;
        float lC = lum(texture2D(tDiffuse, uv).rgb);
        float lL = lum(texture2D(tDiffuse, uv - vec2(t.x, 0.0)).rgb);
        float lR = lum(texture2D(tDiffuse, uv + vec2(t.x, 0.0)).rgb);
        float lU = lum(texture2D(tDiffuse, uv + vec2(0.0, t.y)).rgb);
        float lD = lum(texture2D(tDiffuse, uv - vec2(0.0, t.y)).rgb);
        float lUL = lum(texture2D(tDiffuse, uv + vec2(-t.x, t.y)).rgb);
        float lUR = lum(texture2D(tDiffuse, uv + vec2(t.x, t.y)).rgb);
        float lDL = lum(texture2D(tDiffuse, uv + vec2(-t.x, -t.y)).rgb);
        float lDR = lum(texture2D(tDiffuse, uv + vec2(t.x, -t.y)).rgb);
        float edge = abs(lL - lR) + abs(lU - lD) + 0.5 * (abs(lUL - lDR) + abs(lUR - lDL));
        float line = smoothstep(0.14, 0.46, edge);
        // Keep open black, mid-tones inked, and bright neon or fire clean.
        line *= smoothstep(0.02, 0.12, lC) * (1.0 - 0.85 * smoothstep(0.4, 0.85, lC));
        col = mix(col, vec3(0.008, 0.007, 0.012), clamp(line * uInk * 0.85, 0.0, 0.86));
      }
      // Filmic contrast and warm highlights / cold shadows
      col = (col - 0.5) * 1.055 + 0.5;
      col *= vec3(1.025, 0.995, 0.955);
      // Split tone: teal in the shadows, amber in the highlights
      float sl = clamp(lum(col), 0.0, 1.0);
      col += mix(vec3(-0.012, 0.010, 0.024), vec3(0.022, 0.006, -0.012), sl);
      col += vec3(-0.010, 0.004, 0.014) * (1.0 - smoothstep(0.0, 0.55, d));
      // Lens vignette
      float vig = 1.0 - smoothstep(0.32, 0.9, d);
      col *= mix(0.5, 1.0, vig);
      // Damage red edge and low health pulse
      col = mix(col, vec3(0.75, 0.06, 0.025), uDamage * smoothstep(0.3, 0.78, d) * 0.55);
      col = mix(col, vec3(0.32, 0.01, 0.01), uLow * smoothstep(0.22, 0.82, d) * 0.42);
      // Film grain
      float g = hash(floor(uv * vec2(1280.0, 720.0)) + floor(uTime * 24.0) * 3.17);
      col += (g - 0.5) * uGrain;
      // Scanline texture (off in LOW)
      col *= 1.0 - uScan + uScan * sin(uv.y * 900.0);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export class Game {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly world: World;
  readonly effects: Effects;
  readonly audio = new AudioEngine();
  readonly rig: WeaponRig;
  readonly raycaster = new THREE.Raycaster();

  private ui!: UIDom;
  private composer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  private grade!: ShaderPass;
  private suitLight!: THREE.SpotLight;
  private lastT = performance.now();
  private time = 0;
  private pr = 1;
  private quality: Quality = 'cinematic';
  private profile: QualityProfile = QUALITY_PROFILES.balanced;
  private composerMsaa = -1;
  private adaptive = true;
  private dynScale = 1;
  private dynAcc = 0;
  private dynFrames = 0;
  private dynTimer = 0;
  private slowStreak = 0;
  private fastStreak = 0;
  private autoDegraded = false;
  private slotChips: { id: WeaponId; el: HTMLElement; state: HTMLElement; key: HTMLElement }[] = [];
  private qualityBtns: HTMLButtonElement[] = [];
  private custom: CustomSettings = loadSettings();
  private settingsOpen = false;
  private regenAcc = 0;

  mode: Mode = 'title';
  stage: Stage = 'relay';

  // Player
  private playerPos = new THREE.Vector3(0, 0, 9.4);
  private playerVel = new THREE.Vector3();
  private playerY = 0;
  private jumpV = 0;
  private onGround = true;
  private yaw = 0;
  private pitch = 0.04;
  private hp = 100;
  private maxHp = 100;

  // The Long Night: meta progression (saved on this device)
  private meta: MetaState = loadMeta();
  private longNight = false;
  private ln: RunState | null = null;
  private lnMods: LnMods = neutralRunMods();
  private relayEcho = 1;
  private relayConditions: string[] = [];
  private boonOffers: string[] = [];
  private lnGap = 0;
  private lnPendingClear = false;
  private hurtCooldown = 0;
  private bobPhase = 0;
  private moveBlend = 0;
  private strafeInput = 0;
  private strafeRoll = 0;

  // Weapons
  private weaponSlots: WeaponsState = initialWeapons();
  private currentWeapon: WeaponId = 'pistol';
  private fireCooldown = 0;
  private reloading = false;
  private reloadAnim = 0;
  private reloadSoundIn = false;
  private equipT = 0;
  private adsT = 0;
  private recoil = 1;
  private recoilPitch = 0;
  private recoilYaw = 0;
  private muzzleT = 0;
  private emptyClickAt = -10;
  private lastHitmarkerT = 0;
  private lookDX = 0;
  private lookDY = 0;
  private swayX = 0;
  private swayY = 0;
  private firing = false;
  private semiPending = false;
  private aiming = false;
  private dragging = false;
  private hadLock = false;

  // Combat / progression
  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  private pickups: Pickup[] = [];
  private boss: Enemy | null = null;
  private nextEnemyId = 1;
  private checkpoint: Checkpoint | null = null;
  private kills = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private runTime = 0;
  private collectedShards = new Set<string>();
  private currentZone = 0;
  private chapterKey = 'cryo';
  private orchardIntroSaid = false;
  private corridorBSaid = false;
  private orchardMidSaid = false;
  private orchardReinforced = false;
  private coreLogsRead = 0;

  // FX / UI state
  private shake = 0;
  private damageFlash = 0;
  private lowHealth = 0;
  private hitmarkerT = 0;
  private hitmarkerKill = false;
  private toastT = 0;
  private toastTotal = 1;
  private introT = 0;
  private introOut = false;
  private subtitleQueue: DialogueLine[] = [];
  private subtitleT = 0;
  private subtitleActive = false;
  private currentInteract: { label: string; kind: string; ref?: ShardNode | string } | null = null;
  private objectiveMarker: THREE.Vector3 | null = null;
  private keys = new Set<string>();
  private raf = 0;
  private _v1 = new THREE.Vector3();
  private _v2 = new THREE.Vector3();
  private _v3 = new THREE.Vector3();
  private orbMat = new THREE.MeshBasicMaterial({ color: hdr(0xff7a32, 3.4), toneMapped: false });
  private orbSpriteMat = new THREE.SpriteMaterial({
    map: getGlowTexture(),
    color: hdr(0xff7a32, 1.6),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ui = this.cacheDom();
    this.cacheQualityButtons();

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020406);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.28;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(FOV_BASE, window.innerWidth / window.innerHeight, 0.035, 150);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.suitLight = new THREE.SpotLight(0xfff0dc, 46, 30, 0.72, 0.8, 1.7);
    this.suitLight.castShadow = true;
    this.suitLight.shadow.mapSize.set(1024, 1024);
    this.suitLight.shadow.camera.near = 0.3;
    this.suitLight.shadow.camera.far = 28;
    this.suitLight.shadow.bias = -0.0006;
    this.suitLight.shadow.normalBias = 0.025;
    this.suitLight.position.set(0.24, -0.22, -0.55);
    this.suitLight.target.position.set(0, -0.25, -8);
    this.camera.add(this.suitLight, this.suitLight.target);
    const fill = new THREE.PointLight(0xcfe6ff, 0.85, 2.4, 2);
    fill.position.set(0.18, 0.08, 0.06);
    this.camera.add(fill);

    this.rig = buildWeaponRig(this.camera);
    // The rig only exists on RIG_LAYER: the main camera draws it, the mirrored
    // wet-floor cameras do not, so no gun ghosts appear in the puddles.
    this.rig.root.traverse((o) => o.layers.set(RIG_LAYER));
    this.camera.layers.enable(RIG_LAYER);

    this.world = new World(this.scene, this.renderer.capabilities.getMaxAnisotropy(), this.camera);
    this.effects = new Effects(this.scene);
    this.effects.camera = this.camera;

    this.buildSlotChips();
    this.bindUI();
    this.bindSettings();
    this.bindInput();
    // Saved choice wins; otherwise detect the hardware (software rendering starts on LOW).
    const saved = loadQuality();
    this.setQuality(saved ?? detectQuality(this.renderer), false);
    this.adaptive = this.custom.adaptive;
    this.onResize();
    window.addEventListener('resize', () => this.onResize());

    this.resetRunState();
    this.enterTitle();
    window.requestAnimationFrame(() => {
      this.ui.loading.classList.add('hidden');
      this.lastT = performance.now();
      this.raf = window.requestAnimationFrame(() => this.animate());
    });
  }

  // ------------------------------------------------------------------ DOM

  private cacheDom(): UIDom {
    const g = <T extends HTMLElement = HTMLElement>(id: string): T => {
      const el = document.getElementById(id);
      if (!el) throw new Error(`Missing UI element #${id}`);
      return el as T;
    };
    return {
      hud: g('hud'),
      title: g('screen-title'),
      howto: g('howto-panel'),
      introCard: g('intro-card'),
      pause: g('screen-pause'),
      log: g('screen-log'),
      dead: g('screen-dead'),
      choice: g('screen-choice'),
      ending: g('screen-ending'),
      loading: g('loading'),
      reticle: g('reticle'),
      hitmarker: g('hitmarker'),
      waypoint: g('waypoint'),
      waypointDist: g('waypoint-dist'),
      subtitle: g('subtitle'),
      subtitleSpeaker: g('subtitle-speaker'),
      subtitleText: g('subtitle-text'),
      interactPrompt: g('interact-prompt'),
      interactLabel: g('interact-label'),
      toast: g('toast'),
      toastTitle: g('toast-title'),
      toastSub: g('toast-sub'),
      chapterNum: g('chapter-num'),
      chapterName: g('chapter-name'),
      objectiveText: g('objective-text'),
      threatLine: g('threat-line'),
      threatCount: g('threat-count'),
      shardCount: g('shard-count'),
      hpValue: g('hp-value'),
      hpFill: g('hp-fill'),
      vitalStatus: g('vital-status'),
      weaponSlots: g('weapon-slots'),
      weaponCode: g('weapon-code'),
      weaponName: g('weapon-name'),
      ammoMag: g('ammo-mag'),
      ammoReserve: g('ammo-reserve'),
      ammoFill: g('ammo-fill'),
      bossBar: g('boss-bar'),
      bossFill: g('boss-fill'),
      bossPhase: g('boss-phase'),
      shardChip: g('shard-chip'),
      lnLine: g('ln-line'),
      relay: g('screen-relay'),
      relayCores: g('relay-cores'),
      relayLede: g('relay-lede'),
      relayEchoes: g('relay-echoes'),
      relayEchoDetail: g('relay-echo-detail'),
      relayConditions: g('relay-conditions'),
      relayRecord: g('relay-record'),
      relayUpgrades: g('relay-upgrades'),
      relayUpgradeSummary: g('relay-upgrade-summary'),
      relayStats: g('relay-stats'),
      relayAchievements: g('relay-achievements'),
      descendBtn: g<HTMLButtonElement>('btn-descend'),
      boon: g('screen-boon'),
      boonLede: g('boon-lede'),
      boonOptions: g('boon-options'),
      runEnd: g('screen-run-end'),
      runEndCard: g('run-end-card'),
      runEndKicker: g('run-end-kicker'),
      runEndTitle: g('run-end-title'),
      runEndLede: g('run-end-lede'),
      runEndStats: g('run-end-stats'),
      runEndUnlocks: g('run-end-unlocks'),
      lockHint: g('lock-hint'),
      damageFx: g('fx-damage'),
      logCategory: g('log-category'),
      logIndex: g('log-index'),
      logTitle: g('log-title'),
      logBody: g('log-body'),
      logFooter: g('log-footer'),
      deadCheckpoint: g('dead-checkpoint'),
      choiceOrison: g('choice-orison'),
      choiceChoir: g('choice-choir'),
      choiceOrisonReply: g('choice-orison-reply'),
      endingBg: g<HTMLImageElement>('ending-bg'),
      endingKicker: g('ending-kicker'),
      endingTitle: g('ending-title'),
      endingSubtitle: g('ending-subtitle'),
      endingBody: g('ending-body'),
      endingLast: g('ending-last'),
      endingStats: g('ending-stats'),
      muteBtn: g<HTMLButtonElement>('btn-mute'),
    };
  }

  private cacheQualityButtons(): void {
    this.qualityBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-quality]'));
  }

  private buildSlotChips(): void {
    this.ui.weaponSlots.innerHTML = '';
    this.slotChips = [];
    for (const id of WEAPON_ORDER) {
      const def = WEAPON_DEFS[id];
      const el = document.createElement('div');
      el.className = 'weapon-chip';
      el.dataset.weapon = id;
      const key = document.createElement('span');
      key.className = 'chip-key';
      key.textContent = String(def.slot + 1);
      const body = document.createElement('span');
      body.className = 'chip-body';
      const code = document.createElement('span');
      code.className = 'chip-code';
      code.textContent = def.code;
      const state = document.createElement('span');
      state.className = 'chip-state';
      state.textContent = 'LOCKED';
      body.append(code, state);
      el.append(key, body);
      this.ui.weaponSlots.append(el);
      this.slotChips.push({ id, el, state, key });
    }
  }

  private bindUI(): void {
    const click = (id: string, fn: () => void): void => {
      const el = document.getElementById(id);
      el?.addEventListener('click', (e) => {
        e.preventDefault();
        fn();
        (e.currentTarget as HTMLElement | null)?.blur();
      });
    };
    click('btn-start', () => this.beginIntro());
    click('btn-howto', () => this.ui.howto.classList.remove('hidden'));
    click('btn-howto-close', () => this.ui.howto.classList.add('hidden'));
    click('btn-resume', () => this.resume());
    click('btn-pause-title', () => this.abandonRun());
    click('btn-mute', () => this.toggleMute());
    click('btn-log-close', () => this.closeLog());
    click('btn-retry', () => this.retryCheckpoint());
    click('btn-dead-title', () => this.enterTitle());
    click('btn-purge', () => this.chooseEnding('mercy'));
    click('btn-remember', () => this.chooseEnding('remember'));
    click('btn-again', () => this.playAgain());
    click('btn-ending-title', () => this.enterTitle());
    click('btn-longnight', () => this.openRelay());
    click('btn-relay-close', () => this.closeRelay());
    click('btn-descend', () => this.startDescent());
    click('btn-run-again', () => this.startDescent());
    click('btn-run-relay', () => this.openRelay());
    click('btn-run-title', () => this.enterTitle());
    this.ui.relayEchoes.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-echo]');
      if (!btn || btn.disabled) return;
      this.relayEcho = this.clampEcho(Number(btn.dataset.echo));
      this.relayConditions = rollConditions(2);
      this.audio.ui();
      this.renderRelay();
    });
    this.ui.relayUpgrades.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-upgrade]');
      if (!btn || btn.disabled) return;
      if (purchaseUpgrade(this.meta, btn.dataset.upgrade as string)) {
        this.audio.pickup();
        grantAchievements(this.meta);
        saveMeta(this.meta);
        this.renderRelay();
      } else {
        this.audio.empty();
      }
    });
    this.ui.boonOptions.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-boon]');
      if (!btn) return;
      this.chooseBoon(btn.dataset.boon as string);
    });
    for (const btn of this.qualityBtns) {
      btn.addEventListener('click', () => {
        const q = btn.dataset.quality;
        if (isQuality(q)) {
          this.audio.ui();
          this.setQuality(q);
          btn.blur();
        }
      });
    }
  }

  // ------------------------------------------------------------------ settings panel

  private bindSettings(): void {
    const el = <T extends HTMLElement = HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;
    const on = (id: string, ev: 'click' | 'input' | 'change', fn: () => void): void => {
      const node = el(id);
      node?.addEventListener(ev, () => {
        fn();
        this.syncSettingsUI();
      });
    };
    on('btn-settings', 'click', () => this.openSettings());
    on('btn-pause-settings', 'click', () => this.openSettings());
    on('btn-settings-close', 'click', () => this.closeSettings());
    on('set-shadows', 'click', () => {
      this.custom.shadow = !this.custom.shadow;
      this.applySettings();
    });
    on('set-dyn', 'click', () => {
      this.custom.adaptive = !this.custom.adaptive;
      if (this.custom.adaptive) this.dynScale = 1;
      this.applySettings();
    });
    on('set-shadow-size', 'change', () => {
      const v = Number((el<HTMLSelectElement>('set-shadow-size') as HTMLSelectElement | null)?.value ?? 0);
      this.custom.shadowSize = SHADOW_SIZES.includes(v) ? v : 0;
      this.applySettings();
    });
    on('set-ink', 'input', () => {
      const v = Number((el<HTMLInputElement>('set-ink') as HTMLInputElement | null)?.value ?? 0);
      this.custom.ink = Math.max(0, Math.min(1, v / 100));
      this.applySettings();
    });
    on('set-bloom', 'input', () => {
      const v = Number((el<HTMLInputElement>('set-bloom') as HTMLInputElement | null)?.value ?? 100);
      this.custom.bloom = Math.max(0, Math.min(1.6, v / 100));
      this.applySettings();
    });
    on('set-scale', 'input', () => {
      const v = Number((el<HTMLInputElement>('set-scale') as HTMLInputElement | null)?.value ?? 100);
      this.custom.renderScale = Math.max(0.5, Math.min(1.5, v / 100));
      this.dynScale = 1;
      this.applySettings();
    });
    on('set-fov', 'input', () => {
      const v = Number((el<HTMLInputElement>('set-fov') as HTMLInputElement | null)?.value ?? 74);
      this.custom.fov = Math.max(65, Math.min(100, Math.round(v)));
      this.applySettings();
    });
    on('set-grain', 'input', () => {
      const v = Number((el<HTMLInputElement>('set-grain') as HTMLInputElement | null)?.value ?? 100);
      this.custom.grain = Math.max(0, Math.min(1.5, v / 100));
      this.applySettings();
    });
    on('set-sens', 'input', () => {
      const v = Number((el<HTMLInputElement>('set-sens') as HTMLInputElement | null)?.value ?? 100);
      this.custom.sensitivity = Math.max(0.4, Math.min(2, v / 100));
      this.applySettings();
    });
    on('set-reflections', 'click', () => {
      this.custom.reflections = !this.custom.reflections;
      this.applySettings();
    });
    on('set-weather', 'click', () => {
      this.custom.weather = !this.custom.weather;
      this.applySettings();
    });
    on('set-scan', 'click', () => {
      this.custom.scan = !this.custom.scan;
      this.applySettings();
    });
    on('set-chroma', 'input', () => {
      const v = Number((el<HTMLInputElement>('set-chroma') as HTMLInputElement | null)?.value ?? 100);
      this.custom.chroma = Math.max(0, Math.min(1.6, v / 100));
      this.applySettings();
    });
    on('set-fog', 'input', () => {
      const v = Number((el<HTMLInputElement>('set-fog') as HTMLInputElement | null)?.value ?? 100);
      this.custom.fog = Math.max(0, Math.min(1.5, v / 100));
      this.applySettings();
    });
    on('btn-settings-reset', 'click', () => {
      this.custom = defaultSettings();
      this.dynScale = 1;
      this.applySettings();
      this.audio.ui();
    });
    for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-preset]')) {
      btn.addEventListener('click', () => {
        this.audio.ui();
        this.applyPreset(btn.dataset.preset ?? '');
        btn.blur();
      });
    }
    this.syncSettingsUI();
  }

  openSettings(): void {
    const panel = document.getElementById('settings-panel');
    if (!panel) return;
    this.settingsOpen = true;
    this.syncSettingsUI();
    panel.classList.remove('hidden');
    this.audio.ui();
  }

  closeSettings(): void {
    if (!this.settingsOpen) return;
    this.settingsOpen = false;
    document.getElementById('settings-panel')?.classList.add('hidden');
    this.audio.ui();
  }

  private syncSettingsUI(): void {
    const set = (id: string, prop: 'textContent' | 'value', value: string): void => {
      const node = document.getElementById(id) as (HTMLElement & { value?: string }) | null;
      if (node) (node as unknown as Record<string, string>)[prop] = value;
    };
    const toggle = (id: string, on: boolean, label: string): void => {
      const node = document.getElementById(id);
      if (!node) return;
      node.textContent = label;
      node.classList.toggle('active', on);
    };
    const c = this.custom;
    const p = this.profile;
    toggle('set-shadows', c.shadow, c.shadow ? 'ON' : 'OFF');
    set('set-shadow-size', 'value', String(c.shadowSize));
    toggle('set-dyn', c.adaptive, c.adaptive ? 'ON' : 'OFF');
    const ink = c.ink ?? p.ink;
    set('set-ink', 'value', String(Math.round(ink * 100)));
    set('set-ink-out', 'textContent', c.ink === null ? `AUTO (${Math.round(p.ink * 100)}%)` : `${Math.round(ink * 100)}%`);
    set('set-bloom', 'value', String(Math.round(c.bloom * 100)));
    set('set-bloom-out', 'textContent', `${Math.round(c.bloom * 100)}%`);
    set('set-scale', 'value', String(Math.round(c.renderScale * 100)));
    set('set-scale-out', 'textContent', `${Math.round(c.renderScale * 100)}%`);
    set('set-fov', 'value', String(c.fov));
    set('set-fov-out', 'textContent', `${c.fov}°`);
    set('set-grain', 'value', String(Math.round(c.grain * 100)));
    set('set-grain-out', 'textContent', `${Math.round(c.grain * 100)}%`);
    set('set-sens', 'value', String(Math.round(c.sensitivity * 100)));
    set('set-sens-out', 'textContent', `${Math.round(c.sensitivity * 100)}%`);
    toggle('set-reflections', c.reflections, c.reflections ? 'ON' : 'OFF');
    toggle('set-weather', c.weather, c.weather ? 'ON' : 'OFF');
    toggle('set-scan', c.scan, c.scan ? 'ON' : 'OFF');
    set('set-chroma', 'value', String(Math.round(c.chroma * 100)));
    set('set-chroma-out', 'textContent', `${Math.round(c.chroma * 100)}%`);
    set('set-fog', 'value', String(Math.round(c.fog * 100)));
    set('set-fog-out', 'textContent', `${Math.round(c.fog * 100)}%`);
    const preset = this.currentPreset();
    for (const btn of document.querySelectorAll<HTMLElement>('[data-preset]')) {
      btn.classList.toggle('active', preset !== '' && btn.dataset.preset === preset);
    }
    // A custom look that matches no preset leaves the tiles unlit.
    const note = document.getElementById('settings-state');
    if (note) note.textContent = preset === 'ultra' ? 'ULTRA NIGHT' : preset ? QUALITY_PROFILES[p.id].label : 'CUSTOM';
  }

  /** Signature of the ULTRA NIGHT preset: CINEMATIC plus heavier shadows, scale, bloom, chroma, fog and grain. */
  private isUltra(): boolean {
    const c = this.custom;
    const d = defaultSettings();
    return (
      this.quality === 'cinematic' &&
      c.shadow && c.shadowSize === 4096 && c.renderScale === 1.25 && c.bloom === 1.12 && c.chroma === 1.2 &&
      c.fog === 1.25 && c.grain === 0.85 && c.reflections && c.weather && c.scan && c.adaptive &&
      c.ink === null && c.fov === d.fov && c.sensitivity === 1
    );
  }

  /** Which preset tile, if any, the current look matches. */
  private currentPreset(): string {
    if (this.isUltra()) return 'ultra';
    const c = this.custom;
    const d = defaultSettings();
    const plain =
      c.shadow === d.shadow && c.shadowSize === d.shadowSize && c.ink === d.ink && c.bloom === d.bloom &&
      c.renderScale === d.renderScale && c.fov === d.fov && c.grain === d.grain && c.adaptive === d.adaptive &&
      c.sensitivity === d.sensitivity && c.reflections === d.reflections && c.weather === d.weather &&
      c.chroma === d.chroma && c.fog === d.fog && c.scan === d.scan;
    return plain ? this.quality : '';
  }

  /** Preset tiles: LOW / BALANCED / CINEMATIC every control to its tier default; ULTRA NIGHT goes further. */
  private applyPreset(id: string): void {
    const ultra = id === 'ultra';
    const tier: QualityLevel = ultra ? 'cinematic' : isQuality(id) ? id : 'balanced';
    this.custom = defaultSettings();
    if (ultra) {
      this.custom.shadowSize = 4096;
      this.custom.renderScale = 1.25;
      this.custom.bloom = 1.12;
      this.custom.chroma = 1.2;
      this.custom.fog = 1.25;
      this.custom.grain = 0.85;
    }
    this.dynScale = 1;
    this.setQuality(tier);
    saveSettings(this.custom);
  }

  private bindInput(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.firing = false;
      this.aiming = false;
      this.semiPending = false;
      this.dragging = false;
      if (this.mode === 'playing') this.pause();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'playing') this.pause();
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      if (locked) {
        this.hadLock = true;
        this.ui.lockHint.classList.add('hidden');
      } else {
        if (this.mode === 'playing' && this.hadLock) this.pause();
        this.hadLock = false;
      }
    });
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (this.settingsOpen) {
      if (code === 'Escape') {
        e.preventDefault();
        this.closeSettings();
      }
      return;
    }
    if (code === 'Escape') {
      if (this.mode === 'playing') {
        e.preventDefault();
        this.pause();
      } else if (this.mode === 'paused') {
        this.resume();
      } else if (this.mode === 'log') {
        this.closeLog();
      } else if (this.mode === 'title' && !this.ui.howto.classList.contains('hidden')) {
        this.ui.howto.classList.add('hidden');
      } else if (this.mode === 'relay') {
        e.preventDefault();
        this.closeRelay();
      }
      return;
    }
    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }
    if (this.mode === 'title') {
      if ((code === 'Enter' || code === 'Space') && this.ui.howto.classList.contains('hidden')) {
        e.preventDefault();
        this.beginIntro();
      }
      return;
    }
    if (this.mode === 'log') {
      if (code === 'KeyE' || code === 'Enter' || code === 'Space') {
        e.preventDefault();
        this.closeLog();
      }
      return;
    }
    if (this.mode === 'dead') {
      if (code === 'Enter') this.retryCheckpoint();
      return;
    }
    if (this.mode === 'boon') {
      const idx = code === 'Digit1' ? 0 : code === 'Digit2' ? 1 : code === 'Digit3' ? 2 : -1;
      if (idx >= 0) {
        e.preventDefault();
        const id = this.boonOffers[idx];
        if (id) this.chooseBoon(id);
      }
      return;
    }
    if (this.mode === 'runEnd') {
      if (code === 'Enter') {
        e.preventDefault();
        this.startDescent();
      }
      return;
    }
    if (this.mode === 'relay') return;
    if (this.mode !== 'playing') return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyR', 'KeyE', 'Digit1', 'Digit2', 'Digit3', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(code)) {
      e.preventDefault();
    }
    this.keys.add(code);
    if (code === 'KeyR') this.startReload();
    else if (code === 'Digit1') this.selectWeapon('pistol');
    else if (code === 'Digit2') this.selectWeapon('rifle');
    else if (code === 'Digit3') this.selectWeapon('shotgun');
    else if (code === 'KeyE') this.interact();
    else if (code === 'Space') this.tryJump();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.mode !== 'playing') return;
    if (e.button === 0) {
      if (!this.isLocked()) {
        this.requestLock();
        this.dragging = true;
      }
      this.firing = true;
      if (!WEAPON_DEFS[this.currentWeapon].auto) this.semiPending = true;
      e.preventDefault();
    } else if (e.button === 2) {
      this.aiming = true;
      e.preventDefault();
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.firing = false;
      this.semiPending = false;
      this.dragging = false;
    } else if (e.button === 2) {
      this.aiming = false;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.mode !== 'playing') return;
    const locked = this.isLocked();
    if (!locked && !this.dragging) return;
    const mx = clamp(e.movementX || 0, -160, 160);
    const my = clamp(e.movementY || 0, -160, 160);
    const sens = 0.0021 * this.custom.sensitivity * (1 - this.adsT * 0.32);
    this.yaw -= mx * sens;
    this.pitch = clamp(this.pitch - my * sens, -PITCH_MAX, PITCH_MAX);
    this.lookDX += mx;
    this.lookDY += my;
  };

  // ------------------------------------------------------------------ modes & settings

  private isLocked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  private requestLock(): void {
    try {
      const res = this.canvas.requestPointerLock() as unknown;
      if (res && typeof (res as Promise<void>).catch === 'function') (res as Promise<void>).catch(() => undefined);
    } catch {
      /* Pointer lock can be blocked in embedded frames. Drag-to-look still works. */
    }
  }

  private exitLock(): void {
    if (this.isLocked()) document.exitPointerLock();
  }

  /** Build the HDR post chain: RenderPass → Bloom → OutputPass (tone map + sRGB) → Grade/Ink. */
  private buildComposer(msaa: number): void {
    const w = Math.max(2, window.innerWidth);
    const h = Math.max(2, window.innerHeight);
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: msaa, depthBuffer: true, stencilBuffer: false });
    rt.texture.name = 'halcyon.hdr';
    if (this.composer) this.composer.dispose();
    const composer = new EffectComposer(this.renderer, rt);
    composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), this.profile.bloomStrength, this.profile.bloomRadius, this.profile.bloomThreshold);
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    composer.addPass(this.grade);
    this.composer = composer;
    this.composerMsaa = msaa;
    this.applyPostUniforms();
  }

  /** Effective shadow map size: the player's override, or the tier's size. */
  private shadowSizeFor(tierSize: number): number {
    return this.custom.shadowSize || tierSize;
  }

  private applyPostUniforms(): void {
    const p = this.profile;
    const k = this.autoDegraded ? 0.4 : 1;
    this.bloom.strength = p.bloomStrength * this.custom.bloom * k;
    this.bloom.radius = p.bloomRadius;
    this.bloom.threshold = p.bloomThreshold;
    const u = this.grade.uniforms;
    u.uInk.value = this.autoDegraded ? 0 : this.custom.ink ?? p.ink;
    u.uChroma.value = p.chroma * this.custom.chroma;
    u.uGrain.value = p.grain * this.custom.grain;
    u.uScan.value = this.custom.scan ? p.scanline : 0;
    u.uTexel.value.set(1 / Math.max(1, window.innerWidth * this.pr), 1 / Math.max(1, window.innerHeight * this.pr));
  }

  private refreshMaterials(): void {
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) if (m) m.needsUpdate = true;
    });
  }

  private syncWorldQuality(): void {
    const p = this.profile;
    const d = this.autoDegraded;
    this.world.applyQuality({
      shadow: p.shadow !== 'off' && this.custom.shadow,
      shadowSize: this.shadowSizeFor(p.shadowSize),
      shadowRadius: p.shadowRadius,
      lights: p.worldLights,
      beams: p.beams && !d,
      dust: p.dust && !d,
      decor: p.decor && !d,
      reflections: p.reflections && this.custom.reflections && !d,
      weather: p.weather && this.custom.weather && !d,
    });
  }

  private setShadowSize(light: THREE.SpotLight, size: number): void {
    if (light.shadow.mapSize.x !== size) {
      light.shadow.mapSize.set(size, size);
      light.shadow.map?.dispose();
      light.shadow.map = null;
      light.shadow.needsUpdate = true;
    }
  }

  /** Apply the active tier plus the player's overrides: shadows, post FX, world detail, render scale. */
  private applyGraphics(): void {
    const p = this.profile;
    // Shadows. three r188 removed PCFSoftShadowMap: PCFShadowMap with a filter
    // radius (shadow.radius) gives the soft penumbra now.
    const shadowsOn = p.shadow !== 'off' && this.custom.shadow;
    let recompile = false;
    if (this.renderer.shadowMap.enabled !== shadowsOn) {
      this.renderer.shadowMap.enabled = shadowsOn;
      recompile = true;
    }
    if (this.renderer.shadowMap.type !== THREE.PCFShadowMap) {
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      recompile = true;
    }
    this.suitLight.castShadow = shadowsOn;
    this.suitLight.shadow.radius = p.shadowRadius;
    this.setShadowSize(this.suitLight, shadowsOn ? this.shadowSizeFor(p.suitShadowSize) : 512);
    this.syncWorldQuality();

    // Scene response
    this.scene.environmentIntensity = p.envIntensity;
    this.renderer.toneMappingExposure = p.exposure;
    this.world.setFogScale(this.custom.fog);

    // Post chain (rebuilt only when the MSAA count changes)
    if (this.composerMsaa !== p.msaa || !this.composer) this.buildComposer(p.msaa);

    if (recompile) this.refreshMaterials();
    this.applyPostUniforms();
    this.applyRenderScale();
  }

  /** Apply a quality tier: shadows, post FX, world detail, render scale and persistence. */
  private setQuality(q: Quality, save = true): void {
    const p = QUALITY_PROFILES[q] ?? QUALITY_PROFILES.balanced;
    this.quality = p.id;
    this.profile = p;
    this.autoDegraded = false;
    this.dynScale = 1;
    this.slowStreak = 0;
    this.fastStreak = 0;
    this.dynAcc = 0;
    this.dynFrames = 0;
    this.dynTimer = 0;
    this.applyGraphics();
    for (const b of this.qualityBtns) b.classList.toggle('active', b.dataset.quality === p.id);
    this.syncSettingsUI();
    if (save) saveQuality(p.id);
  }

  /** A setting changed in the settings panel: apply, save and refresh the controls. */
  private applySettings(): void {
    this.adaptive = this.custom.adaptive;
    this.applyGraphics();
    saveSettings(this.custom);
    this.syncSettingsUI();
  }

  /** Set canvas and composer resolution from tier, base scale and dynamic scale. */
  private applyRenderScale(): void {
    const p = this.profile;
    const dpr = Math.min(window.devicePixelRatio || 1, p.dprMax);
    const pr = Math.max(0.35, Math.min(2.5, dpr * p.baseScale * this.custom.renderScale * this.dynScale));
    this.pr = pr;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(window.innerWidth, window.innerHeight);
    }
    if (this.grade) {
      this.grade.uniforms.uTexel.value.set(1 / Math.max(1, window.innerWidth * pr), 1 / Math.max(1, window.innerHeight * pr));
    }
  }

  private onResize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.applyRenderScale();
  }

  /**
   * Dynamic resolution. Slow frames lower the internal render scale, then drop
   * ink, bloom and decor. Fast frames win them back. Set `g.adaptive = false` to stop it.
   */
  private updateAdaptive(rawDt: number): void {
    if (!this.adaptive) return;
    if (rawDt > 0.45) {
      this.dynAcc = 0;
      this.dynFrames = 0;
      return;
    }
    this.dynAcc += rawDt * 1000;
    this.dynFrames += 1;
    this.dynTimer += rawDt;
    if (this.dynTimer < 1.0 || this.dynFrames < 8) return;
    const avg = this.dynAcc / this.dynFrames;
    this.dynAcc = 0;
    this.dynFrames = 0;
    this.dynTimer = 0;
    const p = this.profile;
    let scaleChanged = false;
    if (avg > 30) {
      this.fastStreak = 0;
      if (this.dynScale > p.adaptiveMin + 0.001) {
        this.dynScale = Math.max(p.adaptiveMin, this.dynScale - 0.1);
        scaleChanged = true;
        this.slowStreak = 0;
      } else {
        this.slowStreak += 1;
        if (this.slowStreak >= 2 && !this.autoDegraded) {
          this.autoDegraded = true;
          this.slowStreak = 0;
          this.syncWorldQuality();
          this.applyPostUniforms();
        }
      }
    } else if (avg < 15) {
      this.slowStreak = 0;
      if (this.autoDegraded) {
        this.fastStreak += 1;
        if (this.fastStreak >= 3) {
          this.autoDegraded = false;
          this.fastStreak = 0;
          this.syncWorldQuality();
          this.applyPostUniforms();
        }
      }
      if (this.dynScale < 0.999) {
        this.dynScale = Math.min(1, this.dynScale + 0.05);
        scaleChanged = true;
      }
    } else {
      this.slowStreak = 0;
    }
    if (scaleChanged) this.applyRenderScale();
  }

  private toggleMute(): void {
    const muted = this.audio.toggleMuted();
    this.ui.muteBtn.textContent = muted ? 'SOUND: OFF' : 'SOUND: ON';
    this.ui.muteBtn.classList.toggle('is-off', muted);
  }

  enterTitle(): void {
    this.longNight = false;
    this.ln = null;
    this.lnGap = 0;
    this.lnPendingClear = false;
    this.lnMods = neutralRunMods();
    this.applyRunLighting();
    this.maxHp = 100;
    this.mode = 'title';
    this.keys.clear();
    this.firing = false;
    this.aiming = false;
    this.semiPending = false;
    this.exitLock();
    this.hideSubtitle();
    this.subtitleQueue = [];
    this.subtitleActive = false;
    for (const el of [this.ui.pause, this.ui.log, this.ui.dead, this.ui.choice, this.ui.ending, this.ui.howto, this.ui.introCard]) {
      el.classList.add('hidden');
    }
    this.ui.hud.classList.add('hidden');
    this.ui.title.classList.remove('hidden');
    this.ui.ending.classList.remove('visible');
    document.body.classList.remove('ending-open');
    this.rig.root.visible = false;
    this.resetRunState();
    this.world.setZone(0, true);
    this.audio.setMood('title');
    this.updateHUD(true);
  }

  private beginIntro(): void {
    if (this.mode !== 'title') return;
    this.audio.unlock();
    this.audio.setMood('cryo');
    this.audio.ui();
    this.ui.howto.classList.add('hidden');
    this.resetRunState();
    this.mode = 'intro';
    this.introT = 0;
    this.introOut = false;
    this.ui.title.classList.add('hidden');
    this.ui.hud.classList.add('hidden');
    this.ui.toast.classList.remove('show');
    this.ui.introCard.classList.remove('hidden', 'out');
    void this.ui.introCard.offsetWidth;
    this.ui.introCard.classList.add('show');
    this.rig.root.visible = true;
    this.rig.models.pistol.group.visible = true;
    this.rig.models.rifle.group.visible = false;
    this.rig.models.shotgun.group.visible = false;
    this.camera.fov = this.custom.fov;
    this.camera.updateProjectionMatrix();
    this.updateHUD(true);
    this.requestLock();
  }

  private finishIntro(): void {
    this.ui.introCard.classList.add('hidden');
    this.mode = 'playing';
    this.lastT = performance.now();
    this.ui.hud.classList.remove('hidden');
    this.ui.lockHint.classList.toggle('hidden', this.isLocked());
    this.sayAll(
      [
        { speaker: 'ORISON', text: 'Warden Voss. You are awake. Please do not sit up too fast.' },
        { speaker: 'ORISON', text: 'You have slept for nineteen years, four months and six days. I am sorry. I could not wake you sooner.' },
        { speaker: 'VOSS', text: 'Where is my daughter?' },
        { speaker: 'ORISON', text: 'Pod 114 is stable. I will take you to her. First, restore the Cryo Deck relay at the west console.' },
        { speaker: 'ORISON', text: 'And Warden — there is something else awake on this deck.' },
      ],
      true,
    );
    this.updateHUD(true);
  }

  pause(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.keys.clear();
    this.firing = false;
    this.aiming = false;
    this.semiPending = false;
    this.dragging = false;
    this.ui.lockHint.classList.add('hidden');
    this.exitLock();
    this.ui.muteBtn.textContent = this.audio.isMuted() ? 'SOUND: OFF' : 'SOUND: ON';
    this.ui.muteBtn.classList.toggle('is-off', this.audio.isMuted());
    this.ui.pause.classList.remove('hidden');
    for (const b of this.qualityBtns) b.classList.toggle('active', b.dataset.quality === this.quality);
    this.audio.ui();
  }

  resume(): void {
    if (this.mode !== 'paused') return;
    this.ui.pause.classList.add('hidden');
    this.mode = 'playing';
    this.lastT = performance.now();
    this.audio.ui();
    this.requestLock();
  }

  private animate = (): void => {
    this.raf = window.requestAnimationFrame(this.animate);
    const now = performance.now();
    const rawDt = (now - this.lastT) / 1000;
    const dt = Math.min(rawDt, 0.05);
    this.lastT = now;
    this.time += dt;
    this.world.weatherFocus.copy(this.camera.position);

    if (this.mode === 'title') {
      this.updateTitleCamera();
      this.world.update(dt, this.time);
    } else if (this.mode === 'intro') {
      this.introT += dt;
      this.updateIntro(dt);
      this.world.update(dt, this.time);
    } else if (this.mode === 'playing') {
      this.updatePlaying(dt);
      this.effects.update(dt);
      this.world.update(dt, this.time);
    } else {
      this.world.update(dt * 0.35, this.time);
      if (this.mode === 'ending') {
        this.effects.update(dt * 0.25);
      }
    }

    this.grade.uniforms.uTime.value = this.time;
    this.composer.render();
    this.updateAdaptive(rawDt);
  };

  private updateTitleCamera(): void {
    const t = this.time;
    this.camera.fov = 58;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(1.9 + Math.sin(t * 0.08) * 0.9, 2.35 + Math.sin(t * 0.11) * 0.12, 9.6 + Math.sin(t * 0.05) * 0.5);
    this.camera.lookAt(-0.2 + Math.sin(t * 0.07) * 0.5, 3.9, -12.0);
  }

  private updateIntro(dt: number): void {
    void dt;
    if (this.introT > 1.55 && !this.introOut) {
      this.introOut = true;
      this.ui.introCard.classList.add('out');
    }
    const t = clamp(this.introT / 2.85, 0, 1);
    const e = easeOut(t);
    this.camera.position.set(0, lerp(0.92, EYE, e), 9.4);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(lerp(0.24, this.pitch, e), this.yaw, Math.sin(t * Math.PI * 2.0) * 0.04 * (1 - e));
    if (this.introT >= 3.0) this.finishIntro();
  }

  // ------------------------------------------------------------------ dialogue, objective, toast

  private sayAll(lines: DialogueLine[], clear = false): void {
    if (clear) {
      this.subtitleQueue = [];
      this.subtitleActive = false;
      this.subtitleT = 0;
      this.hideSubtitle();
    }
    this.subtitleQueue.push(...lines);
  }

  private showLine(line: DialogueLine): void {
    this.subtitleActive = true;
    this.subtitleT = line.duration ?? clamp(2.0 + line.text.length * 0.047, 2.6, 7.4);
    this.ui.subtitle.dataset.speaker = line.speaker;
    this.ui.subtitleSpeaker.textContent = SPEAKER_LABEL[line.speaker];
    this.ui.subtitleText.textContent = line.text;
    this.ui.subtitle.classList.add('visible');
  }

  private hideSubtitle(): void {
    this.ui.subtitle.classList.remove('visible');
  }

  private updateDialogue(dt: number): void {
    if (this.subtitleActive) {
      this.subtitleT -= dt;
      if (this.subtitleT <= 0) {
        this.subtitleActive = false;
        this.subtitleT = 0;
        if (this.subtitleQueue.length > 0) {
          this.showLine(this.subtitleQueue.shift()!);
        } else {
          this.hideSubtitle();
        }
      }
    } else if (this.subtitleQueue.length > 0) {
      this.showLine(this.subtitleQueue.shift()!);
    }
  }

  private setObjective(text: string, marker: THREE.Vector3 | null = null): void {
    this.ui.objectiveText.textContent = text;
    this.objectiveMarker = marker ? marker.clone() : null;
    const card = this.ui.objectiveText.parentElement;
    card?.classList.remove('objective-pulse');
    if (card) {
      void card.offsetWidth;
      card.classList.add('objective-pulse');
    }
  }

  private setChapter(key: string): void {
    this.chapterKey = key;
    const ch = CHAPTERS[key] ?? CHAPTERS.cryo;
    this.ui.chapterNum.textContent = ch.number;
    this.ui.chapterName.textContent = ch.name;
  }

  private showToast(title: string, sub: string, duration = 2.6): void {
    this.ui.toastTitle.textContent = title;
    this.ui.toastSub.textContent = sub;
    this.toastTotal = duration;
    this.toastT = duration;
    this.ui.toast.classList.add('show');
  }

  private updateToast(dt: number): void {
    if (this.toastT <= 0) return;
    this.toastT -= dt;
    if (this.toastT <= 0.35) this.ui.toast.classList.remove('show');
    void this.toastTotal;
  }

  // ------------------------------------------------------------------ run reset & overlays

  private resetRunState(): void {
    this.clearCombat();
    this.effects.clear();
    this.subtitleQueue = [];
    this.subtitleActive = false;
    this.subtitleT = 0;
    this.hideSubtitle();
    this.hp = this.maxHp;
    this.hurtCooldown = 0;
    this.playerPos.set(0, 0, 9.4);
    this.playerVel.set(0, 0, 0);
    this.playerY = 0;
    this.jumpV = 0;
    this.onGround = true;
    this.yaw = 0;
    this.pitch = 0.04;
    this.weaponSlots = initialWeapons();
    this.currentWeapon = 'pistol';
    this.fireCooldown = 0;
    this.reloading = false;
    this.reloadAnim = 0;
    this.reloadSoundIn = false;
    this.equipT = 0;
    this.adsT = 0;
    this.recoil = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.muzzleT = 0;
    this.emptyClickAt = -10;
    this.lookDX = 0;
    this.lookDY = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.firing = false;
    this.semiPending = false;
    this.aiming = false;
    this.dragging = false;
    this.shake = 0;
    this.damageFlash = 0;
    this.lowHealth = 0;
    this.hitmarkerT = 0;
    this.hitmarkerKill = false;
    this.toastT = 0;
    this.bobPhase = 0;
    this.moveBlend = 0;
    this.strafeInput = 0;
    this.strafeRoll = 0;
    this.stage = 'relay';
    this.currentZone = 0;
    this.chapterKey = 'cryo';
    this.checkpoint = null;
    this.kills = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.runTime = 0;
    this.collectedShards.clear();
    this.orchardIntroSaid = false;
    this.corridorBSaid = false;
    this.orchardMidSaid = false;
    this.orchardReinforced = false;
    this.coreLogsRead = 0;
    this.currentInteract = null;
    for (const id of ['A', 'B', 'C'] as GateId[]) this.world.setGate(id, false);
    this.world.setZone(0, true);
    this.world.setRelayActive(false);
    this.world.setRackState('rifle', 'hidden');
    this.world.setRackState('shotgun', 'hidden');
    for (const s of this.world.shards) this.world.setShardCollected(s.id, false);
    this.world.setCoreConsoleReady(false);
    this.setChapter('cryo');
    this.setObjective('Restore the Cryo Deck relay', this.world.relayPos.clone());
    this.ui.bossBar.classList.add('hidden');
    this.ui.threatLine.classList.add('hidden');
    this.ui.interactPrompt.classList.add('hidden');
    this.ui.lockHint.classList.add('hidden');
    this.ui.hitmarker.classList.remove('show', 'kill');
    this.ui.toast.classList.remove('show');
    this.ui.damageFx.style.opacity = '0';
    for (const el of [this.ui.pause, this.ui.log, this.ui.dead, this.ui.choice, this.ui.ending, this.ui.relay, this.ui.boon, this.ui.runEnd]) el.classList.add('hidden');
    this.ui.ending.classList.remove('visible');
    document.body.classList.remove('ending-open');
    for (const id of WEAPON_ORDER) {
      const m = this.rig.models[id];
      m.flash.visible = false;
      m.group.visible = id === this.currentWeapon;
    }
    this.updateHUD(true);
  }

  private clearCombat(): void {
    for (const e of this.enemies) {
      this.world.group.remove(e.model.group);
    }
    this.enemies = [];
    this.boss = null;
    for (const p of this.projectiles) {
      this.world.group.remove(p.mesh);
      this.world.group.remove(p.sprite);
    }
    this.projectiles = [];
    for (const pk of this.pickups) this.world.group.remove(pk.group);
    this.pickups = [];
    this.effects.clear();
  }

  private saveCheckpoint(stage: CheckpointStage): void {
    this.checkpoint = {
      stage,
      x: this.playerPos.x,
      z: this.playerPos.z,
      yaw: this.yaw,
      pitch: this.pitch,
      hp: this.hp,
      weapons: cloneWeapons(this.weaponSlots),
      current: this.currentWeapon,
    };
  }

  private retryCheckpoint(): void {
    const cp = this.checkpoint;
    if (!cp) {
      this.enterTitle();
      return;
    }
    this.clearCombat();
    this.ui.dead.classList.add('hidden');
    this.ui.log.classList.add('hidden');
    this.ui.pause.classList.add('hidden');
    this.subtitleQueue = [];
    this.subtitleActive = false;
    this.hideSubtitle();
    this.playerPos.set(cp.x, 0, cp.z);
    this.playerVel.set(0, 0, 0);
    this.playerY = 0;
    this.jumpV = 0;
    this.onGround = true;
    this.yaw = cp.yaw;
    this.pitch = cp.pitch;
    this.hp = Math.max(45, cp.hp);
    this.hurtCooldown = 0.6;
    this.weaponSlots = cloneWeapons(cp.weapons);
    this.currentWeapon = this.weaponSlots[cp.current].owned ? cp.current : 'pistol';
    this.fireCooldown = 0.3;
    this.reloading = false;
    this.reloadAnim = 0;
    this.reloadSoundIn = false;
    this.equipT = 0.6;
    this.adsT = 0;
    this.recoil = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.muzzleT = 0;
    this.firing = false;
    this.aiming = false;
    this.semiPending = false;
    this.dragging = false;
    this.shake = 0;
    this.damageFlash = 0;
    this.lowHealth = 0;
    this.lookDX = 0;
    this.lookDY = 0;
    this.orchardMidSaid = false;
    this.orchardReinforced = false;
    this.ui.interactPrompt.classList.add('hidden');
    this.ui.lockHint.classList.add('hidden');
    this.currentInteract = null;
    this.world.setRelayActive(true);
    this.world.setCoreConsoleReady(false);
    this.mode = 'playing';
    this.ui.hud.classList.remove('hidden');
    this.lastT = performance.now();
    this.currentZone = cp.stage === 'cryoWave' ? 0 : cp.stage === 'orchardWave' ? 1 : 2;

    if (cp.stage === 'cryoWave') {
      this.world.setGate('A', false);
      this.world.setGate('B', false);
      this.world.setGate('C', false);
      this.world.setRackState('rifle', 'hidden');
      this.world.setRackState('shotgun', 'hidden');
      this.world.setZone(0, true);
      this.setChapter('cryo');
      this.startCryoWave(true);
      this.audio.setMood('cryo');
    } else if (cp.stage === 'orchardWave') {
      this.world.setGate('A', true);
      this.world.setGate('B', false);
      this.world.setGate('C', false);
      this.world.setRackState('rifle', 'taken');
      this.world.setRackState('shotgun', 'hidden');
      this.world.setZone(1, true);
      this.setChapter('orchard');
      this.orchardIntroSaid = true;
      this.startOrchardWave(true);
      this.audio.setMood('orchard');
    } else {
      this.world.setGate('A', true);
      this.world.setGate('B', true);
      this.world.setGate('C', false);
      this.world.setRackState('rifle', 'taken');
      this.world.setRackState('shotgun', 'taken');
      this.world.setZone(2, true);
      this.setChapter('core');
      this.orchardIntroSaid = true;
      this.corridorBSaid = true;
      this.startBossFight(true);
    }
    this.showToast('CHECKPOINT RESTORED', 'ORISON: "TRY NOT TO MAKE A HABIT OF DYING."', 2.6);
    this.updateHUD(true);
    this.requestLock();
  }

  private die(): void {
    if (this.mode !== 'playing') return;
    if (this.longNight) {
      this.finishLongNight(false);
      return;
    }
    this.mode = 'dead';
    this.firing = false;
    this.aiming = false;
    this.semiPending = false;
    this.dragging = false;
    this.keys.clear();
    this.exitLock();
    this.subtitleQueue = [];
    this.subtitleActive = false;
    this.hideSubtitle();
    this.ui.interactPrompt.classList.add('hidden');
    this.ui.lockHint.classList.add('hidden');
    this.ui.hitmarker.classList.remove('show', 'kill');
    this.audio.setMood('ending');
    this.audio.death();
    const label = this.checkpoint?.stage === 'cryoWave' ? 'CRYO DECK 09' : this.checkpoint?.stage === 'orchardWave' ? 'THE ORCHARD' : this.checkpoint?.stage === 'bossFight' ? 'CHOIR CORE' : 'CRYO DECK 09';
    this.ui.deadCheckpoint.textContent = `LAST CHECKPOINT // ${label}`;
    this.ui.dead.classList.remove('hidden');
  }

  // ------------------------------------------------------------------ interaction

  private flatDist(x: number, z: number, v: THREE.Vector3): number {
    return Math.hypot(x - v.x, z - v.z);
  }

  private findInteractable(): { label: string; kind: string; d: number; ref?: ShardNode } | null {
    if (this.longNight) return null;
    const px = this.playerPos.x;
    const pz = this.playerPos.z;
    let best: { label: string; kind: string; d: number; ref?: ShardNode } | null = null;
    const consider = (label: string, kind: string, d: number, ref?: ShardNode): void => {
      if (!best || d < best.d) best = { label, kind, d, ref };
    };
    if (this.stage === 'relay') {
      const d = this.flatDist(px, pz, this.world.relayPos);
      if (d < 2.55) consider('RESTORE CRYO RELAY', 'relay', d);
    }
    if (this.stage === 'cryoClear' && this.world.racks.rifle.state === 'ready') {
      const d = this.flatDist(px, pz, this.world.racks.rifle.pos);
      if (d < 2.6) consider('TAKE MR-9 MIRAGE', 'rifle', d);
    }
    if (this.stage === 'orchardClear' && this.world.racks.shotgun.state === 'ready') {
      const d = this.flatDist(px, pz, this.world.racks.shotgun.pos);
      if (d < 2.6) consider('TAKE BREACHER 12', 'shotgun', d);
    }
    if (this.stage === 'bossDead') {
      const d = Math.hypot(px - 0, pz + 69.9);
      if (d < 3.0) consider('ACCESS CORE CONSOLE', 'console', d);
    }
    for (const s of this.world.shards) {
      if (s.collected || this.collectedShards.has(s.id)) continue;
      const d = this.flatDist(px, pz, s.pos);
      if (d < 2.35) consider(`READ DATA SHARD 0${s.index}`, 'shard', d, s);
    }
    return best;
  }

  private updateInteraction(): void {
    const it = this.findInteractable();
    if (it) {
      this.currentInteract = { label: it.label, kind: it.kind, ref: it.ref };
      this.ui.interactLabel.textContent = it.label;
      this.ui.interactPrompt.classList.remove('hidden');
    } else {
      this.currentInteract = null;
      this.ui.interactPrompt.classList.add('hidden');
    }
  }

  private interact(): void {
    if (this.mode !== 'playing') return;
    const it = this.currentInteract;
    if (!it) return;
    if (it.kind === 'relay') this.activateRelay();
    else if (it.kind === 'rifle') this.takeWeapon('rifle');
    else if (it.kind === 'shotgun') this.takeWeapon('shotgun');
    else if (it.kind === 'shard' && it.ref) this.openLog(it.ref as ShardNode);
    else if (it.kind === 'console') this.openChoice();
  }

  private activateRelay(): void {
    if (this.stage !== 'relay') return;
    this.world.setRelayActive(true);
    this.audio.interact();
    const p = this.world.relayPos.clone();
    this.effects.ring(p, 0x6fe8ff, 0.3, 3.6, 0.6, 2.2);
    this.effects.burst(p, { count: 22, color: 0x8feaff, color2: 0xffffff, speed: 4.2, size: 0.08, life: 0.6, gravity: 1.5, drag: 2 });
    this.shake = Math.min(1, this.shake + 0.3);
    this.startCryoWave(false);
  }

  private takeWeapon(id: 'rifle' | 'shotgun'): void {
    const def = WEAPON_DEFS[id];
    const slot = this.weaponSlots[id];
    if (slot.owned) return;
    slot.owned = true;
    slot.mag = def.magSize;
    slot.reserve = Math.min(def.reserveMax, def.reserveStart + (id === 'rifle' ? 30 : 6));
    this.world.setRackState(id, 'taken');
    this.selectWeapon(id, true);
    this.audio.interact();
    this.audio.pickup();
    this.showToast(`${def.name} ACQUIRED`, def.blurb.toUpperCase(), 3.0);
    if (id === 'rifle') {
      this.stage = 'toOrchard';
      this.world.setGate('A', true);
      this.setObjective('Enter the Orchard', new THREE.Vector3(0, 1.6, -14.4));
      this.sayAll(
        [
          { speaker: 'ORISON', text: 'MR-9 Mirage, hot. Gate is open. The Orchard lies beyond the north corridor.' },
          { speaker: 'ORISON', text: 'Stay close to the light, Warden.' },
        ],
        true,
      );
    } else {
      this.stage = 'toCore';
      this.world.setGate('B', true);
      this.setObjective('Descend into the Choir Core', new THREE.Vector3(0, 1.6, -45.5));
      this.sayAll(
        [
          { speaker: 'ORISON', text: 'Twelve gauge. That will open what needs opening.' },
          { speaker: 'VOSS', text: 'What is waiting down there?' },
          { speaker: 'ORISON', text: 'Something that has been singing since before you woke. Go.' },
        ],
        true,
      );
    }
  }

  private resupply(hpGain: number): void {
    this.hp = Math.min(this.maxHp, this.hp + hpGain);
    for (const id of WEAPON_ORDER) {
      const slot = this.weaponSlots[id];
      if (!slot.owned) continue;
      const def = WEAPON_DEFS[id];
      slot.mag = def.magSize;
      slot.reserve = Math.min(def.reserveMax, slot.reserve + Math.ceil(def.reserveMax * 0.5));
    }
  }

  private openLog(shard: ShardNode): void {
    if (this.mode !== 'playing') return;
    this.mode = 'log';
    this.keys.clear();
    this.firing = false;
    this.aiming = false;
    this.semiPending = false;
    this.dragging = false;
    this.exitLock();
    this.world.setShardCollected(shard.id, true);
    this.collectedShards.add(shard.id);
    this.coreLogsRead = this.collectedShards.size;
    this.audio.interact();
    const entry: ShardEntry | undefined = SHARDS.find((s) => s.id === shard.id);
    if (entry) {
      this.ui.logCategory.textContent = entry.category;
      this.ui.logIndex.textContent = `DATA SHARD 0${entry.index} / 0${SHARDS.length}`;
      this.ui.logTitle.textContent = entry.title;
      this.ui.logBody.textContent = entry.body;
      this.ui.logFooter.textContent = entry.footer;
    }
    this.ui.log.classList.remove('hidden');
    this.ui.interactPrompt.classList.add('hidden');
    this.ui.lockHint.classList.add('hidden');
    this.audio.whisper();
    this.updateHUD(true);
  }

  private closeLog(): void {
    if (this.mode !== 'log') return;
    this.ui.log.classList.add('hidden');
    this.mode = 'playing';
    this.lastT = performance.now();
    this.audio.ui();
    this.requestLock();
  }

  // ------------------------------------------------------------------ finale

  private openChoice(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'choice';
    this.stage = 'choice';
    this.keys.clear();
    this.firing = false;
    this.aiming = false;
    this.semiPending = false;
    this.dragging = false;
    this.exitLock();
    this.subtitleQueue = [];
    this.subtitleActive = false;
    this.hideSubtitle();
    this.ui.interactPrompt.classList.add('hidden');
    this.ui.lockHint.classList.add('hidden');
    this.ui.hud.classList.add('hidden');
    this.rig.root.visible = false;
    this.ui.choiceOrison.textContent = CHOICES.orison;
    this.ui.choiceChoir.textContent = CHOICES.choir;
    this.ui.choiceOrisonReply.textContent = CHOICES.orisonReply;
    this.ui.choice.classList.remove('hidden');
    this.audio.setMood('ending');
    this.audio.whisper();
    this.audio.ui();
  }

  private chooseEnding(key: 'mercy' | 'remember'): void {
    if (this.mode !== 'choice') return;
    this.mode = 'ending';
    this.stage = 'ending';
    this.ui.choice.classList.add('hidden');
    const info = ENDINGS[key];
    this.ui.endingKicker.textContent = info.kicker;
    this.ui.endingTitle.textContent = info.title;
    this.ui.endingSubtitle.textContent = info.subtitle;
    this.ui.endingBg.src = info.image;
    this.ui.endingBg.alt = '';
    this.ui.endingBody.innerHTML = '';
    for (const para of info.paragraphs) {
      const p = document.createElement('p');
      p.textContent = para;
      this.ui.endingBody.append(p);
    }
    this.ui.endingLast.textContent = info.lastLine;
    this.ui.endingStats.innerHTML = '';
    const acc = this.shotsFired > 0 ? Math.round((this.shotsHit / this.shotsFired) * 100) : 0;
    const stats: [string, string][] = [
      ['TIME', this.formatTime(this.runTime)],
      ['HOSTILES DOWN', String(this.kills)],
      ['ACCURACY', `${acc}%`],
      ['DATA SHARDS', `${this.collectedShards.size} / ${SHARDS.length}`],
    ];
    for (const [label, value] of stats) {
      const d = document.createElement('div');
      d.className = 'ending-stat';
      const strong = document.createElement('strong');
      strong.textContent = value;
      const span = document.createElement('span');
      span.textContent = label;
      d.append(strong, span);
      this.ui.endingStats.append(d);
    }
    this.ui.ending.classList.remove('hidden');
    this.audio.setMood('ending');
    this.audio.ui();
    window.requestAnimationFrame(() => {
      this.ui.ending.classList.add('visible');
      document.body.classList.add('ending-open');
    });
  }

  private playAgain(): void {
    if (this.mode !== 'ending') return;
    this.ui.ending.classList.add('hidden');
    this.ui.ending.classList.remove('visible');
    document.body.classList.remove('ending-open');
    this.ui.title.classList.add('hidden');
    this.mode = 'title';
    this.beginIntro();
  }

  private formatTime(sec: number): string {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, '0')}`;
  }

  // ------------------------------------------------------------------ weapons & shooting

  private tryJump(): void {
    if (this.mode !== 'playing' || !this.onGround) return;
    this.onGround = false;
    this.jumpV = 5.1;
  }

  private selectWeapon(id: WeaponId, force = false): void {
    if (!this.weaponSlots[id].owned) return;
    if (!force && id === this.currentWeapon) return;
    this.currentWeapon = id;
    this.reloading = false;
    this.reloadAnim = 0;
    this.reloadSoundIn = false;
    this.equipT = 1;
    this.fireCooldown = Math.max(this.fireCooldown, 0.2);
    this.semiPending = false;
    this.muzzleT = 0;
    for (const wid of WEAPON_ORDER) this.rig.models[wid].flash.visible = false;
    this.audio.ui();
  }

  private startReload(): void {
    const def = WEAPON_DEFS[this.currentWeapon];
    const slot = this.weaponSlots[this.currentWeapon];
    if (this.mode !== 'playing' || this.reloading || this.equipT > 0.55 || slot.mag >= def.magSize || slot.reserve <= 0) return;
    this.reloading = true;
    this.reloadAnim = 0;
    this.reloadSoundIn = false;
    this.semiPending = false;
    this.audio.reload('out');
  }

  private updateWeapon(dt: number): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.muzzleT > 0) this.muzzleT -= dt;
    if (this.equipT > 0) this.equipT = Math.max(0, this.equipT - dt / 0.34);
    const def = WEAPON_DEFS[this.currentWeapon];
    const slot = this.weaponSlots[this.currentWeapon];
    if (this.reloading) {
      this.reloadAnim += (dt / def.reloadTime) * (this.longNight ? this.lnMods.reloadMul : 1);
      if (!this.reloadSoundIn && this.reloadAnim >= 0.72) {
        this.reloadSoundIn = true;
        this.audio.reload('in');
      }
      if (this.reloadAnim >= 1) {
        const need = Math.min(def.magSize - slot.mag, slot.reserve);
        slot.mag += need;
        slot.reserve -= need;
        this.reloading = false;
        this.reloadAnim = 0;
      }
    }
    if (this.equipT < 0.35 && !this.reloading && this.fireCooldown <= 0) {
      if (this.semiPending) {
        this.semiPending = false;
        this.tryFire();
      } else if (this.firing && def.auto) {
        this.tryFire();
      }
    }
    this.recoilPitch *= Math.exp(-dt * 11);
    if (Math.abs(this.recoilPitch) < 0.0004) this.recoilPitch = 0;
    this.recoilYaw *= Math.exp(-dt * 10);
    if (Math.abs(this.recoilYaw) < 0.0004) this.recoilYaw = 0;
    this.recoil *= Math.exp(-dt * 13);
    if (this.recoil < 0.002) this.recoil = 0;
    if (!this.firing) this.semiPending = false;
  }

  private enemyHitTargets(): THREE.Mesh[] {
    const arr: THREE.Mesh[] = [];
    for (const e of this.enemies) {
      if (!e.alive || e.state === 'dying' || e.state === 'dead') continue;
      for (const m of e.model.hitMeshes) arr.push(m);
    }
    return arr;
  }

  private tryFire(): void {
    if (this.mode !== 'playing' || this.reloading || this.equipT > 0.35 || this.fireCooldown > 0) return;
    const def = WEAPON_DEFS[this.currentWeapon];
    const slot = this.weaponSlots[this.currentWeapon];
    if (slot.mag <= 0) {
      if (this.time - this.emptyClickAt > 0.35) {
        this.emptyClickAt = this.time;
        this.audio.empty();
      }
      this.startReload();
      return;
    }
    slot.mag--;
    this.shotsFired++;
    this.fireCooldown = 60 / def.rpm / (this.longNight ? this.lnMods.fireRateMul : 1);
    this.audio.shot(def.id);
    this.recoil = Math.min(1.7, this.recoil + def.kick * 7.2);
    this.recoilPitch += def.pitchKick;
    this.recoilYaw += (Math.random() - 0.5) * def.pitchKick * 0.7;
    this.shake = Math.min(1.6, this.shake + def.kick * 0.85);
    this.muzzleT = 0.058;

    const model = this.rig.models[this.currentWeapon];
    model.flash.visible = true;
    model.flash.rotation.z = Math.random() * Math.PI * 2;
    this.camera.updateMatrixWorld(true);
    const muzzle = model.flash.getWorldPosition(new THREE.Vector3());
    const camPos = this.camera.getWorldPosition(new THREE.Vector3());
    const fwd = this.camera.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const spread = lerp(def.spreadHip, def.spreadAds, this.adsT) * (this.moveBlend > 0.25 ? 1.25 : 1) * (this.onGround ? 1 : 1.6);
    const targets = this.world.raycast.concat(this.enemyHitTargets());
    const dir = new THREE.Vector3();
    let enemyHit = false;
    let anyKill = false;

    for (let p = 0; p < def.pellets; p++) {
      dir.copy(fwd);
      if (spread > 0) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * spread;
        dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
      }
      this.raycaster.set(camPos, dir);
      this.raycaster.near = 0.05;
      this.raycaster.far = def.range;
      const hits = this.raycaster.intersectObjects(targets, false);
      let end: THREE.Vector3 | null = null;
      let enemyObj: Enemy | null = null;
      let weak = false;
      for (const h of hits) {
        if (!h.object.visible) continue;
        const en = h.object.userData.enemy as Enemy | undefined;
        if (en && (!en.alive || en.state === 'dying' || en.state === 'dead')) continue;
        end = h.point;
        if (en) {
          enemyObj = en;
          weak = !!h.object.userData.weak;
        }
        break;
      }
      if (!end) end = camPos.clone().addScaledVector(dir, def.range);
      this.effects.tracer(muzzle, end, def.tracer);
      if (enemyObj) {
        const crit = this.longNight && Math.random() < this.lnMods.critChance;
        const res = this.damageEnemy(enemyObj, def.damage, end, dir, weak, crit);
        if (res === 'hit') enemyHit = true;
        else if (res === 'kill') {
          enemyHit = true;
          anyKill = true;
        }
      } else {
        this.effects.burst(end, {
          count: 3,
          color: 0xffc27a,
          color2: 0xffffff,
          speed: 2.2,
          size: 0.055,
          life: 0.28,
          gravity: 5,
          drag: 2.5,
          intensity: 2.0,
          dir: this._v1.set(-dir.x * 0.25, 0.25, -dir.z * 0.25),
        });
      }
    }
    this.effects.flash(muzzle, def.tracer, 16, 0.08, 9);
    if (enemyHit) {
      this.shotsHit++;
      this.hitmarkerT = anyKill ? 0.32 : 0.16;
      this.hitmarkerKill = anyKill;
      this.ui.hitmarker.classList.add('show');
      this.ui.hitmarker.classList.toggle('kill', anyKill);
      this.audio.hit();
    }
    if (slot.mag <= 0) this.startReload();
  }

  private damageEnemy(e: Enemy, dmg: number, point: THREE.Vector3, dir: THREE.Vector3, weak: boolean, crit = false): 'none' | 'hit' | 'kill' {
    if (!e.alive || e.state === 'dying' || e.state === 'dead' || e.spawnT < 0.25) return 'none';
    if (e.kind === 'cantor' && e.state === 'intro') return 'none';
    const amount = (weak ? dmg * 1.65 * this.weakMul() : dmg) * this.dealtMul() * (crit ? 1.5 : 1);
    e.hp -= amount;
    e.hitFlash = 1;
    if (e.kind !== 'cantor') {
      const k = e.kind === 'husk' ? 1.9 : 0.7;
      e.kx += dir.x * k;
      e.kz += dir.z * k;
    }
    const col = e.kind === 'cantor' ? 0xff8a3d : e.kind === 'warden' ? 0x9fe8ff : 0xff6a3a;
    this.effects.burst(point, {
      count: weak ? 8 : 5,
      color: col,
      color2: 0xffffff,
      speed: 3.2,
      size: 0.075,
      life: 0.36,
      gravity: 6,
      drag: 2.2,
      intensity: 2.4,
      dir: this._v1.set(-dir.x * 0.35, 0.3, -dir.z * 0.35),
    });
    if (e.kind === 'cantor' && weak) this.effects.ring(point, 0xffc070, 0.1, 0.85, 0.22, 2.2);
    if (crit) {
      this.effects.ring(point, 0xfff0a0, 0.1, 0.95, 0.22, 2.8);
      this.effects.flash(point, 0xffe0a0, 22, 0.1, 7);
    }
    if (e.hp <= 0) {
      this.killEnemy(e, point);
      return 'kill';
    }
    return 'hit';
  }

  private killEnemy(e: Enemy, point: THREE.Vector3): void {
    if (!e.alive) return;
    e.alive = false;
    e.state = 'dying';
    e.deathT = 0;
    e.dyingBurstT = 0;
    e.hp = 0;
    this.kills++;
    if (this.longNight && this.ln) {
      this.ln.kills += 1;
      if (this.lnMods.leech > 0 && e.kind !== 'cantor') this.hp = Math.min(this.maxHp, this.hp + this.lnMods.leech);
    }
    this.effects.ring(point, e.kind === 'husk' ? 0xff6a3a : 0x9fe8ff, 0.15, 1.4, 0.32, 2.2);
    if (e.kind === 'cantor') {
      this.onBossDeathStart(e);
      return;
    }
    this.audio.kill();
    this.effects.burst(point, {
      count: 26,
      color: e.kind === 'husk' ? 0xff6a3a : 0x8fe6ff,
      color2: 0xffe0b0,
      speed: 4.8,
      size: 0.12,
      life: 0.8,
      gravity: 5.5,
      drag: 1.8,
      intensity: 2.3,
    });
    this.effects.burst(point, { count: 9, color: 0x2a0d08, color2: 0x1a0b10, speed: 2.2, size: 0.26, life: 0.9, gravity: 1.2, drag: 2.5, intensity: 0.9 });
    this.shake = Math.min(1.4, this.shake + 0.14);
    // Loot roll
    if (Math.random() < 0.46) {
      const healthChance = this.hp < 60 ? 0.6 : 0.3;
      const loot = Math.random() < healthChance ? 'health' : 'ammo';
      if (!(this.longNight && this.lnMods.noHealthDrops && loot === 'health')) this.spawnPickup(e.pos.x, e.pos.z, loot);
    }
  }

  private spawnPickup(x: number, z: number, type: 'health' | 'ammo'): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const col = type === 'health' ? 0x5cffb0 : 0xffb056;
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), new THREE.MeshBasicMaterial({ color: hdr(col, 2.8), toneMapped: false }));
    crystal.position.y = 0.6;
    crystal.scale.y = 1.4;
    group.add(crystal);
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: getGlowTexture(), color: hdr(col, 1.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    );
    sp.position.y = 0.6;
    sp.scale.setScalar(1.25);
    group.add(sp);
    this.world.group.add(group);
    this.pickups.push({ group, crystal, sprite: sp, type, life: 18, seed: Math.random() * 6 });
  }

  private updatePickups(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.life -= dt;
      p.crystal.rotation.y += dt * 2.4;
      const by = 0.6 + Math.sin(this.time * 2.6 + p.seed) * 0.1;
      p.crystal.position.y = by;
      p.sprite.position.y = by;
      const dx = this.playerPos.x - p.group.position.x;
      const dz = this.playerPos.z - p.group.position.z;
      const d = Math.hypot(dx, dz) || 0.0001;
      if (p.life > 0 && d < 3.4) {
        const step = Math.min(d, dt * (5.5 + (3.4 - d) * 2.5));
        p.group.position.x += (dx / d) * step;
        p.group.position.z += (dz / d) * step;
      }
      if ((d < 0.9 || p.life <= 0) && p.life > 0) {
        if (p.type === 'health') {
          this.hp = Math.min(this.maxHp, this.hp + 20);
          this.audio.heal();
          this.showToast('VITALS +20', 'FIELD RECLAIM ABSORBED', 1.6);
        } else {
          this.weaponSlots.pistol.reserve = Math.min(WEAPON_DEFS.pistol.reserveMax, this.weaponSlots.pistol.reserve + 12);
          if (this.weaponSlots.rifle.owned) this.weaponSlots.rifle.reserve = Math.min(WEAPON_DEFS.rifle.reserveMax, this.weaponSlots.rifle.reserve + 30);
          if (this.weaponSlots.shotgun.owned) this.weaponSlots.shotgun.reserve = Math.min(WEAPON_DEFS.shotgun.reserveMax, this.weaponSlots.shotgun.reserve + 6);
          this.audio.pickup();
          this.showToast('AMMO RECLAIMED', 'RESERVES REPLENISHED', 1.6);
        }
        this.world.group.remove(p.group);
        this.pickups.splice(i, 1);
      } else if (p.life <= 0) {
        this.world.group.remove(p.group);
        this.pickups.splice(i, 1);
      }
    }
  }

  private spawnEnemyProjectile(origin: THREE.Vector3, dir: THREE.Vector3, speed: number, damage: number, scale = 1): void {
    const mesh = new THREE.Mesh(ORB_GEO, this.orbMat);
    mesh.position.copy(origin);
    mesh.scale.setScalar(scale);
    const sprite = new THREE.Sprite(this.orbSpriteMat);
    sprite.position.copy(origin);
    sprite.scale.setScalar(1.15 * scale);
    this.world.group.add(mesh, sprite);
    this.projectiles.push({
      mesh,
      sprite,
      pos: origin.clone(),
      vel: dir.clone().normalize().multiplyScalar(speed),
      radius: 0.24 * scale,
      damage,
      life: 6.5,
    });
  }

  private removeProjectile(index: number, burst: boolean): void {
    const p = this.projectiles[index];
    if (burst) {
      this.effects.burst(p.pos, { count: 10, color: 0xff7a32, color2: 0xffe0a0, speed: 3.4, size: 0.085, life: 0.45, gravity: 3, drag: 2.2, intensity: 2.3 });
      this.effects.ring(p.pos, 0xff8a45, 0.15, 0.9, 0.25, 2);
      this.audio.orbHit();
    }
    this.world.group.remove(p.mesh, p.sprite);
    this.projectiles.splice(index, 1);
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      p.sprite.position.copy(p.pos);
      const hitWall = p.pos.y < 0.14 || p.pos.y > 9.3 || p.life <= 0 || this.world.isSolidPoint(p.pos.x, p.pos.z);
      const nearPlayer =
        Math.abs(p.pos.x - this.playerPos.x) < 0.44 &&
        Math.abs(p.pos.z - this.playerPos.z) < 0.44 &&
        Math.abs(p.pos.y - (this.playerPos.y + 1.1)) < 0.9;
      if (nearPlayer) {
        this.damagePlayer(p.damage, p.pos);
        this.removeProjectile(i, true);
      } else if (hitWall) {
        this.removeProjectile(i, true);
      }
    }
  }

  private damagePlayer(amount: number, _source: THREE.Vector3): void {
    if (this.mode !== 'playing' || this.hurtCooldown > 0) return;
    this.hurtCooldown = 0.13;
    const dmg = amount * (this.longNight ? this.lnMods.dmgTakenMul : 1);
    this.hp = Math.max(0, this.hp - dmg);
    this.damageFlash = Math.min(1, this.damageFlash + 0.32 + dmg / 55);
    this.shake = Math.min(1.8, this.shake + 0.38 + dmg / 52);
    this.audio.hurt();
    this.ui.damageFx.style.opacity = String(Math.min(1, this.damageFlash));
    if (this.hp <= 0) this.die();
  }

  // ------------------------------------------------------------------ enemies: spawning & shared helpers

  private spawnEnemy(kind: EnemyKind, x: number, z: number): Enemy {
    const model = kind === 'husk' ? buildHusk() : kind === 'warden' ? buildWarden() : buildCantor();
    const e: Enemy = {
      id: this.nextEnemyId++,
      kind,
      model,
      hp: this.lnEnemyStat(kind === 'husk' ? 70 : kind === 'warden' ? 62 : 1350, kind),
      maxHp: this.lnEnemyStat(kind === 'husk' ? 70 : kind === 'warden' ? 62 : 1350, kind),
      alive: true,
      state: kind === 'cantor' ? 'intro' : 'chase',
      pos: new THREE.Vector3(x, 0, z),
      radius: kind === 'husk' ? 0.42 : kind === 'warden' ? 0.45 : 1.3,
      speed: kind === 'husk' ? 3.55 * (this.longNight ? this.lnMods.enemySpeedMul : 1) : 0,
      seed: Math.random() * 6.283,
      orbitDir: Math.random() < 0.5 ? -1 : 1,
      y0: kind === 'warden' ? 2.25 : 0,
      stateT: 0,
      cooldown: kind === 'warden' ? 1.0 + Math.random() * 0.8 : 0.25 + Math.random() * 0.4,
      attackTimer: 0,
      attackIndex: 0,
      charge: 0,
      hitFlash: 0,
      deathT: 0,
      spawnT: kind === 'cantor' ? 1 : 0,
      kx: 0,
      kz: 0,
      heading: 0,
      dyingBurstT: 0,
      phase2: false,
      summons: [
        { t: 0.75, done: false },
        { t: 0.5, done: false },
        { t: 0.25, done: false },
      ],
      summonSaid: false,
      orbitAngle: Math.random() * Math.PI * 2,
    };
    for (const m of model.hitMeshes) {
      m.userData.enemy = e;
      if (m === model.weakMesh) m.userData.weak = true;
    }
    const startY = kind === 'warden' ? e.y0 : kind === 'cantor' ? 0.9 : 0;
    model.group.position.set(x, startY, z);
    model.group.visible = true;
    this.world.group.add(model.group);
    this.enemies.push(e);
    const fxPos = new THREE.Vector3(x, kind === 'cantor' ? 2.2 : kind === 'warden' ? e.y0 : 0.95, z);
    this.effects.burst(fxPos, {
      count: kind === 'cantor' ? 46 : 18,
      color: 0xff6a2c,
      color2: 0xffd9a0,
      speed: kind === 'cantor' ? 6 : 3,
      size: kind === 'cantor' ? 0.15 : 0.1,
      life: 0.7,
      gravity: 1.5,
      drag: 2.2,
      intensity: 2.3,
    });
    this.effects.ring(fxPos, 0xff7a32, 0.2, kind === 'cantor' ? 5.2 : 1.9, 0.45, 2.2);
    if (kind === 'husk') this.audio.growl();
    return e;
  }

  private moveEnemy(e: Enemy, dx: number, dz: number): void {
    let moved = false;
    if (this.world.canStand(e.pos.x + dx, e.pos.z, e.radius)) {
      e.pos.x += dx;
      moved = true;
    }
    if (this.world.canStand(e.pos.x, e.pos.z + dz, e.radius)) {
      e.pos.z += dz;
      moved = true;
    }
    if (!moved && (dx !== 0 || dz !== 0)) {
      // Slide around the obstacle on the tangent.
      const tx = -dz * e.orbitDir;
      const tz = dx * e.orbitDir;
      if (this.world.canStand(e.pos.x + tx, e.pos.z + tx * 0, e.radius)) e.pos.x += tx;
      if (this.world.canStand(e.pos.x, e.pos.z + tz, e.radius)) e.pos.z += tz;
    }
  }

  private turnToward(e: Enemy, target: number, dt: number, rate: number): void {
    const d = wrapAngle(target - e.heading);
    e.heading += d * (1 - Math.exp(-dt * rate));
  }

  private updateDying(e: Enemy, dt: number): void {
    e.deathT += dt;
    const t = e.deathT;
    const g = e.model.group;
    if (e.kind === 'husk') {
      g.rotation.x = -Math.min(1.45, t * 5.0);
      g.position.y = 0.02 - clamp((t - 0.2) * 1.6, 0, 1.2);
      const s = Math.max(0.02, 1 - Math.pow(t / 0.85, 2));
      g.scale.setScalar(s);
    } else {
      g.position.y = Math.max(0.2, e.y0 - t * 2.7);
      g.rotation.z = t * 4.6;
      g.rotation.x = t * 2.3;
      const s = Math.max(0.02, 1 - t / 0.9);
      g.scale.setScalar(s);
    }
    if (t > 0.8) {
      g.visible = false;
      e.state = 'dead';
    }
  }

  // ------------------------------------------------------------------ enemies: AI

  private updateHusk(e: Enemy, dt: number, time: number): void {
    const g = e.model.group;
    const parts = e.model.parts;
    e.kx *= Math.exp(-dt * 7);
    e.kz *= Math.exp(-dt * 7);
    if (Math.abs(e.kx) + Math.abs(e.kz) > 0.02) this.moveEnemy(e, e.kx * dt, e.kz * dt);
    const dx = this.playerPos.x - e.pos.x;
    const dz = this.playerPos.z - e.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const nx = dx / dist;
    const nz = dz / dist;
    this.turnToward(e, Math.atan2(nx, nz), dt, 7);
    if (e.state === 'windup') {
      e.attackTimer -= dt;
      if (e.attackTimer <= 0) {
        e.state = 'chase';
        e.attackTimer = 0;
        e.cooldown = 0.95 + (e.seed % 1) * 0.25;
        if (dist < 2.55) this.damagePlayer(11, e.pos);
        this.audio.growl();
      }
    } else {
      e.cooldown -= dt;
      if (e.spawnT > 0.55) {
        if (dist < 1.85 && e.cooldown <= 0) {
          e.state = 'windup';
          e.attackTimer = 0.38;
        } else if (dist > 1.35) {
          const sp = e.speed * (e.spawnT < 1 ? 0.55 : 1);
          this.moveEnemy(e, nx * sp * dt, nz * sp * dt);
        }
      }
    }
    const s = easeOut(e.spawnT);
    const wp = e.state === 'windup' ? clamp(1 - e.attackTimer / 0.38, 0, 1) : 0;
    g.position.set(e.pos.x, 0.02 + Math.abs(Math.sin(time * 9.0 + e.seed)) * 0.045 + Math.sin(wp * Math.PI) * 0.12, e.pos.z);
    g.rotation.set(-0.16 * Math.sin(wp * Math.PI) + Math.sin(time * 4 + e.seed) * 0.035, e.heading, Math.sin(time * 4.5 + e.seed) * 0.04);
    g.scale.setScalar(0.12 + 0.88 * s);
    const sw = Math.sin(time * 6.5 + e.seed * 2);
    (parts.armL as THREE.Object3D).rotation.x = -0.18 + sw * 0.24 + wp * 0.6;
    (parts.armR as THREE.Object3D).rotation.x = -0.18 - sw * 0.24 + wp * 0.6;
    const flash = e.hitFlash;
    e.model.bodyMat.emissive.setRGB(0.19 + flash * 0.9, 0.05 + flash * 0.55, 0.035 + flash * 0.35);
    e.model.coreMat.color.copy(hdr(0xff5b2a, 3.2 + 0.55 * Math.sin(time * 8 + e.seed) + flash * 2.0));
    e.model.eyeMat.color.copy(hdr(0xffb45a, 3.6 + flash * 1.5));
    (e.model.coreSprite.material as THREE.SpriteMaterial).color.copy(hdr(0xff6a2e, 1.7 + flash * 1.3));
    e.model.coreSprite.scale.setScalar(0.92 + 0.06 * Math.sin(time * 7 + e.seed));
  }

  private updateWarden(e: Enemy, dt: number, time: number): void {
    const g = e.model.group;
    const parts = e.model.parts;
    const dx = this.playerPos.x - e.pos.x;
    const dz = this.playerPos.z - e.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const nx = dx / dist;
    const nz = dz / dist;
    this.turnToward(e, Math.atan2(nx, nz), dt, 5);
    if (e.state === 'windup') {
      e.attackTimer -= dt;
      e.charge = clamp(1 - e.attackTimer / 0.55, 0, 1);
      if (e.attackTimer <= 0) {
        e.state = 'chase';
        e.charge = 0;
        e.cooldown = 1.7 + (e.seed % 1) * 0.7;
        const origin = new THREE.Vector3(e.pos.x, e.y0 + Math.sin(time * 1.7 + e.seed) * 0.16, e.pos.z);
        const target = new THREE.Vector3(this.playerPos.x, this.playerPos.y + 1.15, this.playerPos.z);
        const baseDir = target.sub(origin).normalize();
        const up = new THREE.Vector3(0, 1, 0);
        for (const off of [-0.17, 0, 0.17]) {
          const d = baseDir.clone().applyAxisAngle(up, off);
          this.spawnEnemyProjectile(origin.clone().addScaledVector(d, 0.75), d, 7.6, 9, 1);
        }
        this.audio.orb();
        this.effects.flash(origin, 0xff7a32, 24, 0.16, 8);
      }
    } else {
      e.cooldown -= dt;
      if (e.spawnT > 0.55) {
        const radial = clamp((dist - 8.2) * 0.55, -2.0, 2.0);
        const vx = -nz * e.orbitDir * 1.35 + nx * radial;
        const vz = nx * e.orbitDir * 1.35 + nz * radial;
        const px = e.pos.x + vx * dt;
        const pz = e.pos.z + vz * dt;
        if (this.world.canFly(px, pz, 0.55)) {
          e.pos.x = px;
          e.pos.z = pz;
        } else {
          e.orbitDir *= -1;
        }
        if (e.cooldown <= 0 && dist < 26) {
          e.state = 'windup';
          e.attackTimer = 0.55;
          e.charge = 0;
          this.audio.telegraph();
        }
      }
    }
    const s = easeOut(e.spawnT);
    const hover = e.y0 + Math.sin(time * 1.7 + e.seed) * 0.16 + (1 - s) * 1.2;
    const shakeOff = e.state === 'windup' ? Math.sin(time * 70) * 0.03 * e.charge : 0;
    g.position.set(e.pos.x + shakeOff, hover, e.pos.z + shakeOff * 0.6);
    g.rotation.set(0, e.heading, 0);
    g.scale.setScalar(0.15 + 0.85 * s);
    (parts.haloA as THREE.Object3D).rotation.z += dt * (0.9 + e.charge * 3.4);
    (parts.haloB as THREE.Object3D).rotation.y += dt * (1.4 + e.charge * 4.2);
    (parts.crown as THREE.Object3D).rotation.y = Math.sin(time * 0.8 + e.seed) * 0.2;
    const flash = e.hitFlash;
    e.model.bodyMat.emissive.setRGB(0.08 + flash * 0.8, 0.11 + flash * 0.7, 0.15 + flash * 0.85);
    e.model.bodyMat.emissiveIntensity = 1.0;
    e.model.coreMat.color.copy(hdr(0xff6a2c, 3.2 + e.charge * 2.8 + 0.4 * Math.sin(time * 6 + e.seed)));
    (e.model.coreSprite.material as THREE.SpriteMaterial).color.copy(hdr(0xff7a35, 1.6 + e.charge * 1.6 + flash));
    e.model.coreSprite.scale.setScalar(1.15 + e.charge * 0.7 + 0.07 * Math.sin(time * 5 + e.seed));
  }

  // ------------------------------------------------------------------ the Cantor

  private animateBossParts(e: Enemy, dt: number, time: number, charge: number, phase: number, flash: number): void {
    const p = e.model.parts;
    const hA = p.haloA as THREE.Object3D;
    const hB = p.haloB as THREE.Object3D;
    const hC = p.haloC as THREE.Object3D;
    hA.rotation.z += dt * (0.42 + charge * 1.7 + phase * 0.4);
    hA.rotation.y += dt * (0.12 + phase * 0.1);
    hB.rotation.x -= dt * (0.3 + charge * 1.5 + phase * 0.4);
    hB.rotation.z += dt * 0.16;
    hC.rotation.z -= dt * (0.2 + phase * 0.3);
    hC.rotation.x += dt * 0.08;
    const crown = p.crown as THREE.Object3D;
    crown.rotation.y = Math.sin(time * 0.6) * 0.06;
    crown.rotation.x = Math.sin(time * 0.9) * 0.03 - charge * 0.08;
    const ten = p.tendrils as THREE.Object3D;
    ten.rotation.x = Math.sin(time * 1.05) * 0.035;
    ten.rotation.z = Math.cos(time * 0.85) * 0.03;
    const aL = p.armL as THREE.Object3D;
    const aR = p.armR as THREE.Object3D;
    aL.rotation.x = Math.sin(time * 1.2) * 0.08 - charge * 0.5;
    aL.rotation.z = -charge * 0.2;
    aR.rotation.x = -Math.sin(time * 1.2) * 0.08 - charge * 0.5;
    aR.rotation.z = charge * 0.2;
    const deb = p.debris as THREE.Object3D;
    deb.rotation.y = time * 0.25;
    deb.rotation.x = Math.sin(time * 0.3) * 0.2 + flash * 0.1;
  }

  private updateBossGlow(e: Enemy, time: number, charge: number, flash: number): void {
    const phase = e.phase2 ? 1 : 0;
    const pulse = 3.4 + charge * 3.2 + phase * 0.9 + 0.5 * Math.sin(time * 5) + flash * 1.8;
    e.model.coreMat.color.copy(hdr(phase ? 0xff4a1e : 0xff5a24, pulse));
    e.model.eyeMat.color.copy(hdr(0xffc06a, 3.8 + charge * 2.0 + phase * 0.8));
    e.model.bodyMat.emissive.setRGB(0.28 + flash * 0.7, 0.055 + flash * 0.45 + phase * 0.03, 0.04 + flash * 0.28);
    e.model.bodyMat.emissiveIntensity = 0.95 + phase * 0.35 + charge * 0.5;
    (e.model.coreSprite.material as THREE.SpriteMaterial).color.copy(hdr(phase ? 0xff4a1e : 0xff6a2a, 1.9 + charge * 1.8 + phase * 0.4 + flash * 0.8));
    e.model.coreSprite.scale.setScalar(2.1 + charge * 1.5 + 0.2 * Math.sin(time * 4));
  }

  private updateBoss(e: Enemy, dt: number, time: number): void {
    const g = e.model.group;
    const px = this.playerPos.x;
    const pz = this.playerPos.z;
    const face = Math.atan2(px - e.pos.x, pz - e.pos.z);
    if (e.state === 'intro') {
      e.stateT += dt;
      const t = easeOut(clamp(e.stateT / 2.9, 0, 1));
      e.orbitAngle = 0.35;
      const tx = Math.sin(e.orbitAngle) * 2.2;
      const tz = -64.3 + Math.cos(e.orbitAngle) * 2.2 * 0.72;
      e.pos.x = tx;
      e.pos.z = tz;
      e.heading = face;
      g.position.set(tx, lerp(0.95, 3.6, t) + Math.sin(time * 1.3) * 0.12 * t, tz);
      g.rotation.set(0, e.heading, 0);
      g.scale.setScalar(1);
      this.animateBossParts(e, dt, time, 0.3, 0, 0);
      this.updateBossGlow(e, time, 0.3, 0);
      if (e.stateT >= 2.9) {
        e.state = 'idle';
        e.cooldown = 1.2;
        e.charge = 0;
        e.attackIndex = 0;
      }
      return;
    }

    const phase = e.phase2 ? 1 : 0;
    e.orbitAngle += dt * (phase ? 0.5 : 0.3) * e.orbitDir;
    const radius = phase ? 3.0 : 2.45;
    const tx = Math.sin(e.orbitAngle) * radius;
    const tz = -64.3 + Math.cos(e.orbitAngle) * radius * 0.72;
    const k = 1 - Math.exp(-dt * 2.5);
    e.pos.x += (tx - e.pos.x) * k;
    e.pos.z += (tz - e.pos.z) * k;
    this.turnToward(e, face, dt, 3.5);

    if (e.state === 'idle') {
      e.cooldown -= dt;
      e.charge = Math.max(0, e.charge - dt * 3);
      if (e.cooldown <= 0) {
        e.state = 'telegraph';
        e.attackTimer = phase ? 0.45 : 0.6;
        e.charge = 0;
        this.audio.telegraph();
      }
    } else if (e.state === 'telegraph') {
      const windup = phase ? 0.45 : 0.6;
      e.attackTimer -= dt;
      e.charge = clamp(1 - e.attackTimer / windup, 0, 1);
      if (e.attackTimer <= 0) {
        this.bossFire(e);
        e.state = 'idle';
        e.charge = 0;
        e.cooldown = phase ? 1.25 + Math.random() * 0.35 : 1.95 + Math.random() * 0.45;
      }
    }

    const hpFrac = e.hp / e.maxHp;
    if (hpFrac <= 0.5 && !e.phase2) {
      e.phase2 = true;
      this.audio.roar();
      this.shake = Math.min(1.7, this.shake + 0.75);
      this.effects.ring(new THREE.Vector3(e.pos.x, 3.4, e.pos.z), 0xff6a2c, 0.4, 6.5, 0.75, 2.4);
      this.sayAll(
        [
          { speaker: 'CANTOR', text: 'Iona is still in here, Mara. So is everyone she ever dreamed of.' },
          { speaker: 'ORISON', text: 'It is using her voice. Finish this.' },
        ],
        true,
      );
    }
    if (hpFrac <= 0.75) this.bossCheckSummon(e, 0.75, 2, 0, -7.0, 7.0, -59.2);
    if (hpFrac <= 0.5) this.bossCheckSummon(e, 0.5, 2, 1, -7.6, 7.6, -62.5);
    if (hpFrac <= 0.25) this.bossCheckSummon(e, 0.25, 2, 0, -6.4, 6.4, -57.0);

    const bob = Math.sin(time * 1.25) * 0.22;
    const windShake = e.state === 'telegraph' ? Math.sin(time * 60) * 0.035 * e.charge : 0;
    g.position.set(e.pos.x + windShake, 3.6 + bob, e.pos.z + windShake * 0.5);
    g.rotation.set(Math.sin(time * 0.8) * 0.02, e.heading, Math.sin(time * 0.7) * 0.025);
    g.scale.setScalar(1);
    this.animateBossParts(e, dt, time, e.charge, phase, e.hitFlash);
    this.updateBossGlow(e, time, e.charge, e.hitFlash);
  }

  private bossFire(e: Enemy): void {
    const origin = new THREE.Vector3(e.pos.x, 3.45, e.pos.z);
    const target = new THREE.Vector3(this.playerPos.x, this.playerPos.y + 1.1, this.playerPos.z);
    const baseDir = target.clone().sub(origin).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const pattern = e.attackIndex++ % (e.phase2 ? 3 : 2);
    this.audio.orb();
    this.effects.flash(origin, 0xff7a32, 44, 0.2, 14);
    this.shake = Math.min(1.7, this.shake + 0.28);
    if (pattern === 0) {
      const n = e.phase2 ? 7 : 5;
      const spread = e.phase2 ? 0.5 : 0.36;
      for (let i = 0; i < n; i++) {
        const off = -spread + 2 * spread * (i / (n - 1));
        const d = baseDir.clone().applyAxisAngle(up, off);
        d.y += 0.02;
        d.normalize();
        this.spawnEnemyProjectile(origin.clone().addScaledVector(d, 1.2), d, 7.4, 11, 1.15);
      }
    } else if (pattern === 1) {
      const n = e.phase2 ? 18 : 14;
      const offset = Math.random() * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const a = offset + (i / n) * Math.PI * 2;
        const d = new THREE.Vector3(Math.sin(a), -0.02, Math.cos(a)).normalize();
        const org = new THREE.Vector3(e.pos.x, 1.25 + Math.sin(i * 1.7) * 0.15, e.pos.z).addScaledVector(d, 1.0);
        this.spawnEnemyProjectile(org, d, e.phase2 ? 5.6 : 5.0, 10, 1.05);
      }
      for (const off of [-0.12, 0.12]) {
        const d = baseDir.clone().applyAxisAngle(up, off);
        this.spawnEnemyProjectile(origin.clone().addScaledVector(d, 1.2), d, 8.6, 11, 1.1);
      }
    } else {
      for (const off of [-0.1, 0, 0.1]) {
        const d = baseDir.clone().applyAxisAngle(up, off);
        d.y += 0.015;
        d.normalize();
        this.spawnEnemyProjectile(origin.clone().addScaledVector(d, 1.2), d, 10.5, 12, 1.0);
      }
    }
  }

  private bossCheckSummon(e: Enemy, t: number, husks: number, wardens: number, ax: number, bx: number, z: number): void {
    const s = e.summons.find((x) => x.t === t);
    if (!s || s.done) return;
    s.done = true;
    this.audio.roar();
    this.audio.explode();
    this.shake = Math.min(1.7, this.shake + 0.5);
    this.effects.ring(new THREE.Vector3(0, 1.0, -60.2), 0xff6a2c, 0.4, 8.5, 0.65, 2.4);
    for (let i = 0; i < husks; i++) {
      this.spawnEnemy('husk', i === 0 ? ax : bx, z + (i - 0.5) * 0.6);
    }
    for (let i = 0; i < wardens; i++) {
      this.spawnEnemy('warden', 5.4 + i * 0.8, -64.6 - i * 1.2);
    }
    if (!e.summonSaid) {
      e.summonSaid = true;
      this.sayAll([{ speaker: 'ORISON', text: 'It is pulling the crew out of the walls!' }], false);
    }
  }

  private onBossDeathStart(e: Enemy): void {
    // Adds drop with their master.
    for (const a of this.enemies) {
      if (a !== e && a.alive) {
        a.alive = false;
        a.hp = 0;
        a.state = 'dying';
        a.deathT = 0.3;
        const pos = new THREE.Vector3(a.pos.x, a.kind === 'warden' ? a.y0 : 0.9, a.pos.z);
        this.effects.burst(pos, { count: 18, color: 0xff7a32, color2: 0xffe0b0, speed: 4, size: 0.11, life: 0.6, gravity: 4, drag: 2, intensity: 2.2 });
      }
    }
    for (let i = this.projectiles.length - 1; i >= 0; i--) this.removeProjectile(i, true);
    this.audio.roar();
    this.audio.explode();
    this.shake = 1.6;
    const c = new THREE.Vector3(e.pos.x, 3.4, e.pos.z);
    this.effects.ring(c, 0xffb060, 0.5, 9.5, 0.95, 2.8);
    this.effects.flash(new THREE.Vector3(e.pos.x, 3.5, e.pos.z + 1), 0xff8a45, 120, 0.55, 22);
    this.sayAll([{ speaker: 'ORISON', text: "It's done. The song is breaking up. Hold on, Mara." }], true);
  }

  private updateBossDying(e: Enemy, dt: number, time: number): void {
    const g = e.model.group;
    const t = e.deathT;
    const k = Math.min(1, t / 1.2);
    g.position.set(e.pos.x + Math.sin(time * 37) * 0.09 * k, 3.5 - t * 0.2 + Math.sin(time * 43) * 0.07 * k, e.pos.z + Math.cos(time * 33) * 0.09 * k);
    g.rotation.set(Math.sin(time * 31) * 0.055 * k, e.heading + t * 0.22, Math.sin(time * 27) * 0.07 * k);
    g.scale.setScalar(clamp(1 - Math.pow(t / 3.1, 3), 0.05, 1));
    this.animateBossParts(e, dt, time, 1.6, 1, 1);
    this.updateBossGlow(e, time, 2.0, 1);
    this.shake = Math.min(1.8, this.shake + dt * 1.8);
    e.dyingBurstT -= dt;
    if (e.dyingBurstT <= 0) {
      e.dyingBurstT = 0.27;
      const bp = new THREE.Vector3(e.pos.x + (Math.random() - 0.5) * 2.6, 3.2 + (Math.random() - 0.5) * 2.0, e.pos.z + (Math.random() - 0.5) * 1.8);
      this.effects.burst(bp, { count: 22, color: 0xff7a32, color2: 0xffe0b0, speed: 5.5, size: 0.13, life: 0.7, gravity: 3.5, drag: 1.8, intensity: 2.5 });
      this.effects.ring(bp, 0xffb060, 0.2, 2.8, 0.4, 2.4);
      this.effects.flash(bp, 0xff8a45, 48, 0.24, 14);
      if (t < 2.3) this.audio.explode();
    }
    if (t >= 3.0) {
      const c = new THREE.Vector3(e.pos.x, 3.4, e.pos.z);
      this.effects.burst(c, { count: 110, color: 0xff7a32, color2: 0xfff0d0, speed: 9, size: 0.17, life: 1.1, gravity: 3, drag: 1.4, intensity: 2.8 });
      this.effects.ring(c, 0xffc070, 0.5, 14, 1.1, 3.0);
      this.effects.flash(c, 0xffb060, 160, 0.7, 26);
      g.visible = false;
      e.state = 'dead';
      this.finishBossDeath();
    }
  }

  private finishBossDeath(): void {
    if (this.longNight) {
      this.ui.bossBar.classList.add('hidden');
      this.finishLongNight(true);
      return;
    }
    this.ui.bossBar.classList.add('hidden');
    this.stage = 'bossDead';
    this.world.setGate('C', true);
    this.world.setCoreConsoleReady(true);
    this.world.setZone(2);
    this.resupply(35);
    this.showToast('CANTOR SILENCED', '+35 VITALS // AMMO RESTORED', 2.8);
    this.setObjective('Reach the core console', this.world.coreConsolePos.clone());
    this.audio.setMood('cryo');
    this.sayAll([{ speaker: 'ORISON', text: 'Mara... come to the core console. It is time I told you everything.' }], true);
  }

  // ------------------------------------------------------------------ wave flow

  private aliveCount(): number {
    let n = 0;
    for (const e of this.enemies) if (e.alive) n++;
    return n;
  }

  private startCryoWave(fromCheckpoint: boolean): void {
    this.stage = 'cryoWave';
    this.world.setGate('A', false);
    if (!fromCheckpoint) this.saveCheckpoint('cryoWave');
    this.spawnEnemy('husk', -4.6, -8.2);
    this.spawnEnemy('husk', 4.8, -8.6);
    this.spawnEnemy('husk', -6.3, -6.2);
    this.spawnEnemy('husk', 6.4, -4.6);
    this.setObjective('Survive the ambush');
    this.world.setZone(0);
    this.setChapter('cryo');
    this.audio.setMood('cryo');
    this.sayAll(
      fromCheckpoint
        ? [{ speaker: 'ORISON', text: 'They are still coming. Stay on your feet, Warden.' }]
        : [
            { speaker: 'ORISON', text: 'Relay live. Cryo systems coming back—' },
            { speaker: 'ORISON', text: 'Oh. They heard that. Hold your ground, Warden!' },
            { speaker: 'ORISON', text: 'They were crew once. Aim for the light in their chests.' },
          ],
      true,
    );
  }

  private startOrchardWave(fromCheckpoint: boolean): void {
    this.stage = 'orchardWave';
    this.world.setGate('B', false);
    if (!fromCheckpoint) this.saveCheckpoint('orchardWave');
    this.orchardReinforced = false;
    this.orchardMidSaid = false;
    this.spawnEnemy('husk', -8.4, -38.6);
    this.spawnEnemy('husk', 8.2, -37.8);
    this.spawnEnemy('husk', -8.6, -25.5);
    this.spawnEnemy('husk', 8.4, -29.5);
    this.spawnEnemy('warden', 7.0, -27.2);
    this.spawnEnemy('warden', -7.4, -31.8);
    this.setObjective('Purge the Orchard');
    this.setChapter('orchard');
    this.audio.setMood('orchard');
    this.sayAll(
      fromCheckpoint
        ? [{ speaker: 'ORISON', text: 'They are still in the roots. Keep moving and keep firing.' }]
        : [
            { speaker: 'ORISON', text: 'Contact! Left and right — they are in the roots!' },
            { speaker: 'VOSS', text: 'I see them.' },
          ],
      true,
    );
  }

  private startBossFight(fromCheckpoint: boolean): void {
    this.stage = 'bossFight';
    if (!fromCheckpoint) this.saveCheckpoint('bossFight');
    this.world.setGate('C', false);
    this.world.setZone(2, true);
    this.currentZone = 2;
    this.setChapter('core');
    this.audio.setMood('boss');
    this.setObjective('Destroy the Cantor');
    const e = this.spawnEnemy('cantor', 0, -66.2);
    this.boss = e;
    this.ui.bossBar.classList.remove('hidden');
    this.ui.bossFill.style.width = '100%';
    this.ui.bossPhase.textContent = 'PHASE I';
    this.shake = 1.25;
    this.audio.roar();
    this.effects.ring(new THREE.Vector3(0, 1.4, -64.0), 0xff6a2c, 0.4, 9.0, 0.95, 2.8);
    this.effects.flash(new THREE.Vector3(0, 3.2, -64.0), 0xff7a32, 90, 0.55, 24);
    this.sayAll(
      fromCheckpoint
        ? [
            { speaker: 'CANTOR', text: 'You came back. Good. We have more to say.' },
            { speaker: 'ORISON', text: 'Kill it, Warden.' },
          ]
        : [
            { speaker: 'CANTOR', text: 'You slept through the hard part.' },
            { speaker: 'CANTOR', text: 'We stayed awake. Nineteen years. We stayed awake, and now you come to turn out the lights.' },
            { speaker: 'ORISON', text: 'That is the Cantor. It speaks for all of them. Kill it, and the Choir goes quiet.' },
            { speaker: 'VOSS', text: 'Iona. Is she in there?' },
            { speaker: 'ORISON', text: 'Pod 114 is stable. Focus.' },
          ],
      true,
    );
  }

  private checkWaveProgress(): void {
    if (this.stage === 'orchardWave' && !this.orchardReinforced && this.aliveCount() <= 2) {
      this.orchardReinforced = true;
      this.spawnEnemy('husk', -8.8, -39.2);
      this.spawnEnemy('husk', 8.8, -39.0);
      this.sayAll([{ speaker: 'ORISON', text: 'More of them, from the far gate!' }], false);
    }
    if (this.stage === 'cryoWave' && this.aliveCount() === 0) {
      this.stage = 'cryoClear';
      this.resupply(25);
      this.showToast('RECLAIMER PULSE', '+25 VITALS // AMMO RESTORED', 2.8);
      this.world.setRackState('rifle', 'ready');
      const marker = this.world.racks.rifle.pos.clone();
      marker.y = 1.9;
      this.setObjective('Take the Mirage pulse rifle', marker);
      this.audio.setMood('cryo');
      this.sayAll(
        [
          { speaker: 'ORISON', text: 'Clear. The armory rack by the north gate still holds a pulse rifle. Take it.' },
          { speaker: 'VOSS', text: 'What were those things?' },
          { speaker: 'ORISON', text: 'The Choir wears them like gloves. Questions later.' },
        ],
        true,
      );
    } else if (this.stage === 'orchardWave' && this.aliveCount() === 0) {
      this.stage = 'orchardClear';
      this.resupply(30);
      this.showToast('RECLAIMER PULSE', '+30 VITALS // AMMO RESTORED', 2.8);
      this.world.setRackState('shotgun', 'ready');
      const marker = this.world.racks.shotgun.pos.clone();
      marker.y = 1.9;
      this.setObjective('Take the Breacher scattergun', marker);
      this.sayAll(
        [
          { speaker: 'ORISON', text: 'Quiet. Take the Breacher by the far gate. Something large is singing in the core.' },
          { speaker: 'VOSS', text: 'Then let us go turn it down.' },
        ],
        true,
      );
    }
  }

  private updateEnemies(dt: number, time: number): void {
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      e.spawnT = Math.min(1, e.spawnT + dt * 2.2);
      e.hitFlash = Math.max(0, e.hitFlash - dt * 6.0);
      if (e.state === 'dying') {
        e.deathT += dt;
        if (e.kind === 'cantor') this.updateBossDying(e, dt, time);
        else this.updateDying(e, dt);
        continue;
      }
      if (e.kind === 'husk') this.updateHusk(e, dt, time);
      else if (e.kind === 'warden') this.updateWarden(e, dt, time);
      else this.updateBoss(e, dt, time);
    }
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.state === 'dead') {
        this.world.group.remove(e.model.group);
        this.enemies.splice(i, 1);
        if (this.boss === e) this.boss = null;
      }
    }
  }

  // ------------------------------------------------------------------ player, camera, weapon view

  private updatePlayer(dt: number): void {
    const k = this.keys;
    const fwdIn = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    const strafeIn = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    if (k.has('ArrowLeft')) this.yaw += 1.9 * dt;
    if (k.has('ArrowRight')) this.yaw -= 1.9 * dt;
    if (k.has('ArrowUp')) this.pitch = clamp(this.pitch + 1.3 * dt, -PITCH_MAX, PITCH_MAX);
    if (k.has('ArrowDown')) this.pitch = clamp(this.pitch - 1.3 * dt, -PITCH_MAX, PITCH_MAX);
    const sprint = (k.has('ShiftLeft') || k.has('ShiftRight')) && fwdIn > 0 && !this.aiming && !this.reloading;
    let speed = sprint ? 8.2 : 5.3;
    if (this.longNight) speed *= this.lnMods.speedMul;
    if (this.adsT > 0.35) speed *= lerp(1, 0.6, this.adsT);
    if (this.reloading) speed *= 0.9;
    const len = Math.hypot(fwdIn, strafeIn);
    let f = 0;
    let s = 0;
    if (len > 0) {
      f = fwdIn / len;
      s = strafeIn / len;
    }
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    const desiredX = (-sy * f + cy * s) * speed;
    const desiredZ = (-cy * f - sy * s) * speed;
    const accel = 1 - Math.exp(-dt * 12);
    this.playerVel.x += (desiredX - this.playerVel.x) * accel;
    this.playerVel.z += (desiredZ - this.playerVel.z) * accel;
    const nx = this.playerPos.x + this.playerVel.x * dt;
    if (this.world.canStand(nx, this.playerPos.z, 0.36)) this.playerPos.x = nx;
    else this.playerVel.x = 0;
    const nz = this.playerPos.z + this.playerVel.z * dt;
    if (this.world.canStand(this.playerPos.x, nz, 0.36)) this.playerPos.z = nz;
    else this.playerVel.z = 0;
    if (!this.onGround) {
      this.playerY += this.jumpV * dt;
      this.jumpV -= 15.5 * dt;
      if (this.playerY <= 0) {
        this.playerY = 0;
        this.jumpV = 0;
        this.onGround = true;
        this.shake = Math.min(1.2, this.shake + 0.12);
      }
    }
    this.playerPos.y = this.playerY;
    this.strafeInput += (s - this.strafeInput) * (1 - Math.exp(-dt * 8));
    const spd = Math.hypot(this.playerVel.x, this.playerVel.z);
    this.moveBlend += (clamp(spd / 8.2, 0, 1) - this.moveBlend) * (1 - Math.exp(-dt * 8));
    this.bobPhase += dt * (3.6 + spd * 1.3);
  }

  private updateZoneAndStory(): void {
    if (this.longNight) return;
    const z = this.playerPos.z;
    const zone = this.world.getZoneAt(z);
    if (zone !== this.currentZone) {
      this.currentZone = zone;
      this.world.setZone(zone);
      if (zone === 1) {
        this.setChapter('orchard');
        if (this.stage !== 'bossFight') this.audio.setMood('orchard');
        this.showToast('CHAPTER 02', 'THE ORCHARD — SOMETHING IS GROWING BACK', 3.2);
      } else if (zone === 2) {
        this.setChapter('core');
        if (this.stage !== 'bossFight' && this.stage !== 'bossDead' && this.stage !== 'ending') this.audio.setMood('cryo');
        this.showToast('CHAPTER 03', 'CHOIR CORE — EVERY VOICE IS SINGING', 3.2);
      } else {
        this.setChapter('cryo');
        this.audio.setMood('cryo');
      }
    }
    if (!this.orchardIntroSaid && z < -17.6 && !this.orchardIntroSaid) {
      this.orchardIntroSaid = true;
      this.sayAll(
        [
          { speaker: 'ORISON', text: 'The Orchard. The ship grew it to feed the colony. Now something else is growing back.' },
          { speaker: 'CHOIR', text: '...Mara...' },
          { speaker: 'ORISON', text: 'Do not answer the voices. They use what you love.' },
        ],
        true,
      );
      this.audio.whisper();
    }
    if (!this.corridorBSaid && z < -43.2) {
      this.corridorBSaid = true;
      this.sayAll(
        [
          { speaker: 'CHOIR', text: 'Warden. Warden. Warden.' },
          { speaker: 'ORISON', text: 'Keep moving.' },
        ],
        true,
      );
      this.audio.whisper();
    }
  }

  private updateStageTriggers(): void {
    if (this.longNight) {
      const run = this.ln;
      if (run && this.stage === 'lnAdvance') {
        if (run.sector === 2 && this.playerPos.z < -19.6) this.startLnWaves(2);
        else if (run.sector === 3 && this.playerPos.z < -51.25) this.startLnBoss();
      }
      return;
    }
    if (this.stage === 'toOrchard' && this.playerPos.z < -19.6) {
      this.startOrchardWave(false);
    } else if (this.stage === 'toCore' && this.playerPos.z < -51.25) {
      this.startBossFight(false);
    }
  }

  private updateCamera(dt: number): void {
    const baseFov = this.custom.fov;
    const adsFov = ADS_FOV[this.currentWeapon] * (baseFov / FOV_BASE);
    const targetFov = baseFov - (baseFov - adsFov) * this.adsT;
    this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-dt * 12));
    this.camera.updateProjectionMatrix();
    const rollTarget = -this.strafeInput * 0.012 * (1 - this.adsT * 0.6) - clamp(this.lookDX, -30, 30) * 0.00025;
    this.strafeRoll += (rollTarget - this.strafeRoll) * (1 - Math.exp(-dt * 10));
    this.shake *= Math.exp(-dt * 6.5);
    if (this.shake < 0.001) this.shake = 0;
    if (this.shake > 1.8) this.shake = 1.8;
    const sh = this.shake * this.shake;
    const bobAmt = 1 - this.adsT * 0.78;
    const bx = this.playerPos.x + Math.sin(this.bobPhase * 0.5) * 0.02 * this.moveBlend * bobAmt + Math.sin(this.time * 83) * 0.06 * sh;
    const by =
      this.playerY +
      EYE +
      Math.abs(Math.sin(this.bobPhase)) * 0.028 * this.moveBlend * bobAmt * (this.onGround ? 1 : 0.2) +
      Math.sin(this.time * 97 + 1.3) * 0.06 * sh;
    const bz = this.playerPos.z + Math.cos(this.bobPhase) * 0.012 * this.moveBlend * bobAmt;
    this.camera.position.set(bx, by, bz);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(
      clamp(this.pitch + this.recoilPitch + Math.sin(this.time * 67) * 0.025 * sh, -1.5, 1.5),
      this.yaw + this.recoilYaw + Math.sin(this.time * 59) * 0.025 * sh,
      this.strafeRoll + Math.sin(this.time * 71) * 0.045 * sh,
    );
  }

  private updateWeaponView(dt: number, time: number): void {
    const m = this.rig.models[this.currentWeapon];
    for (const id of WEAPON_ORDER) {
      const g = this.rig.models[id].group;
      g.visible = id === this.currentWeapon;
      if (id !== this.currentWeapon) this.rig.models[id].flash.visible = false;
    }
    m.group.visible = true;
    const canAim = this.aiming && !this.reloading && this.equipT < 0.25;
    const targetAds = canAim ? 1 : 0;
    this.adsT += (targetAds - this.adsT) * (1 - Math.exp(-dt * 13));
    if (Math.abs(targetAds - this.adsT) < 0.002) this.adsT = targetAds;

    this.ui.reticle.style.setProperty('--gap', `${(8 + this.moveBlend * 8 + this.recoil * 10 - this.adsT * 5).toFixed(1)}px`);
    this.ui.reticle.classList.toggle('ads', this.adsT > 0.55);
    this.ui.reticle.classList.toggle('reloading', this.reloading);

    const lx = clamp(this.lookDX, -40, 40);
    const ly = clamp(this.lookDY, -40, 40);
    const swayTX = clamp(-lx * 0.00055, -0.028, 0.028);
    const swayTY = clamp(ly * 0.0005, -0.024, 0.024);
    const sk = 1 - Math.exp(-dt * 9);
    this.swayX += (swayTX - this.swayX) * sk;
    this.swayY += (swayTY - this.swayY) * sk;
    this.lookDX = 0;
    this.lookDY = 0;

    const adsMul = 1 - this.adsT * 0.82;
    const move = this.moveBlend * (this.onGround ? 1 : 0.3);
    const bobX = Math.cos(this.bobPhase * 0.5) * 0.008 * move * adsMul + Math.sin(time * 1.1) * 0.0016 * adsMul;
    const bobY = (Math.abs(Math.sin(this.bobPhase)) * 0.011 * move + Math.sin(time * 1.7) * 0.0016) * adsMul;
    const equip = clamp(this.equipT, 0, 1);
    const equipDrop = equip * equip * 0.34;
    const arc = this.reloading ? Math.sin(Math.PI * clamp(this.reloadAnim, 0, 1)) : 0;

    this._v1.copy(m.basePos).lerp(m.adsPos, this.adsT);
    this._v1.x += (bobX + this.swayX) * (1 - this.adsT * 0.55);
    this._v1.y += bobY + this.swayY - equipDrop - arc * 0.17 - this.recoil * 0.015;
    this._v1.z += this.recoil * 0.055 + arc * 0.03;
    m.group.position.copy(this._v1);
    const rotX = lerp(m.baseRot.x, m.adsRot.x, this.adsT) + this.swayY * 2.0 + this.recoil * 0.2 - arc * 0.42 + Math.sin(time * 1.4) * 0.002 * adsMul;
    const rotY = lerp(m.baseRot.y, m.adsRot.y, this.adsT) + this.swayX * 2.2 - equip * 0.25;
    const rotZ = lerp(m.baseRot.z, m.adsRot.z, this.adsT) + arc * 0.55 + equip * 0.18 - this.strafeInput * 0.025 * (1 - this.adsT);
    m.group.rotation.set(rotX, rotY, rotZ);
    if (m.slide) m.slide.position.z = -0.17 + Math.min(0.07, this.recoil * 0.06);
    if (m.pump) m.pump.position.z = -0.43 + Math.min(0.16, this.recoil * 0.16);

    if (this.muzzleT > 0) {
      m.flash.visible = true;
      const k = clamp(this.muzzleT / 0.058, 0, 1);
      m.flash.scale.setScalar(0.7 + k * 0.5 + Math.random() * 0.2);
      m.flashMat.opacity = 0.55 + k * 0.45;
    } else {
      m.flash.visible = false;
    }
  }

  // ------------------------------------------------------------------ HUD

  private updateHudTimers(dt: number): void {
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.9);
    this.ui.damageFx.style.opacity = String(clamp(this.damageFlash, 0, 1));
    const lowTarget = this.hp < 35 ? clamp((35 - this.hp) / 35, 0, 1) : 0;
    this.lowHealth += (lowTarget - this.lowHealth) * (1 - Math.exp(-dt * 5));
    this.grade.uniforms.uDamage.value = this.damageFlash;
    this.grade.uniforms.uLow.value = this.lowHealth;
    if (this.hitmarkerT > 0) {
      this.hitmarkerT -= dt;
      if (this.hitmarkerT <= 0) this.ui.hitmarker.classList.remove('show');
    }
    void this.hitmarkerKill;
  }

  private updateHUD(force = false): void {
    void force;
    const def = WEAPON_DEFS[this.currentWeapon];
    const slot = this.weaponSlots[this.currentWeapon];
    const hpPct = clamp(this.hp / this.maxHp, 0, 1) * 100;
    this.ui.hpValue.textContent = String(Math.ceil(this.hp));
    this.ui.hpFill.style.width = `${hpPct.toFixed(1)}%`;
    this.ui.hpFill.classList.toggle('low', this.hp < 35);
    this.ui.vitalStatus.textContent = this.hp < 35 ? 'CRITICAL' : this.hp < 65 ? 'STRAINED' : 'STABLE';
    this.ui.vitalStatus.classList.toggle('low', this.hp < 35);
    this.ui.ammoMag.textContent = String(slot.mag);
    this.ui.ammoReserve.textContent = String(slot.reserve);
    this.ui.ammoMag.classList.toggle('low', slot.mag <= Math.max(1, Math.floor(def.magSize * 0.25)));
    this.ui.ammoFill.style.width = `${clamp(slot.mag / def.magSize, 0, 1) * 100}%`;
    this.ui.weaponCode.textContent = def.code;
    this.ui.weaponName.textContent = def.name;
    for (const chip of this.slotChips) {
      const s = this.weaponSlots[chip.id];
      const d = WEAPON_DEFS[chip.id];
      chip.el.classList.toggle('owned', s.owned);
      chip.el.classList.toggle('active', chip.id === this.currentWeapon);
      chip.state.textContent = s.owned ? (chip.id === this.currentWeapon ? `${s.mag} / ${s.reserve}` : d.code) : 'LOCKED';
      chip.key.textContent = String(d.slot + 1);
    }
    this.ui.shardCount.textContent = String(this.collectedShards.size);
    this.ui.shardChip.classList.toggle('hidden', this.longNight);
    const alive = this.aliveCount();
    const waveStage = this.stage === 'cryoWave' || this.stage === 'orchardWave' || this.stage === 'bossFight' || this.stage === 'lnCryo' || this.stage === 'lnOrchard' || this.stage === 'lnBoss';
    if (waveStage && alive > 0) {
      this.ui.threatLine.classList.remove('hidden');
      this.ui.threatCount.textContent = String(alive);
    } else {
      this.ui.threatLine.classList.add('hidden');
    }
    if (this.longNight && this.ln) {
      const r = this.ln;
      const waveText = r.sector === 3 ? 'CANTOR' : this.stage === 'lnAdvance' ? 'ADVANCE' : `WAVE ${Math.max(1, r.wave)}/${r.waveTotal || echoScaling(r.echo).waves}`;
      this.ui.lnLine.textContent = `DESCENT ${this.meta.runs + 1} · ECHO ${romanEcho(r.echo)} · SECTOR ${r.sector}/3 · ${waveText}`;
      this.ui.lnLine.classList.remove('hidden');
    } else {
      this.ui.lnLine.classList.add('hidden');
    }
    if (this.boss && this.boss.state !== 'dead') {
      this.ui.bossFill.style.width = `${clamp(this.boss.hp / this.boss.maxHp, 0, 1) * 100}%`;
      this.ui.bossPhase.textContent = this.boss.phase2 ? 'PHASE II' : 'PHASE I';
    } else if (this.mode === 'playing') {
      this.ui.bossBar.classList.add('hidden');
    }
    this.updateWaypointDom();
    if (this.mode === 'playing') this.ui.lockHint.classList.toggle('hidden', this.isLocked());
  }

  private updateWaypointDom(): void {
    const el = this.ui.waypoint;
    if (!this.objectiveMarker || this.mode !== 'playing') {
      el.classList.add('hidden');
      return;
    }
    const target = this.objectiveMarker;
    const dist = Math.hypot(target.x - this.playerPos.x, target.z - this.playerPos.z);
    this._v2.copy(target).project(this.camera);
    this.camera.getWorldDirection(this._v1);
    this._v3.copy(target).sub(this.camera.position);
    const behind = this._v3.dot(this._v1) < 0.2;
    let nx = this._v2.x;
    let ny = this._v2.y;
    if (behind) {
      nx = nx >= 0 ? 1.8 : -1.8;
      ny = clamp(ny, -0.5, 0.5);
    }
    const sx = clamp(nx * 0.5 + 0.5, 0.055, 0.945);
    const sy = clamp(-ny * 0.5 + 0.5, 0.17, 0.8);
    el.style.left = `${(sx * 100).toFixed(1)}%`;
    el.style.top = `${(sy * 100).toFixed(1)}%`;
    this.ui.waypointDist.textContent = dist < 2.2 ? 'HERE' : `${Math.round(dist)}m`;
    el.classList.remove('hidden');
    el.classList.toggle('near', dist < 2.6);
  }

  // ------------------------------------------------------------------ THE LONG NIGHT

  private dealtMul(): number {
    return this.longNight ? this.lnMods.dmgMul : 1;
  }

  private weakMul(): number {
    return this.longNight ? this.lnMods.weakMul : 1;
  }

  private lnEnemyStat(base: number, kind: EnemyKind = 'husk'): number {
    if (!this.longNight) return base;
    const heavy = kind === 'husk' ? 1 : this.lnMods.heavyMul;
    return Math.max(1, Math.round(base * this.lnMods.enemyHpMul * heavy));
  }

  /** Selectable Echo range: named Echoes up to the unlocked tier, then Endless depths. */
  private clampEcho(e: number): number {
    return clampRelayEcho(this.meta, e);
  }

  /** The THICK DARK condition shortens the suit light for the whole descent. */
  private applyRunLighting(): void {
    const dark = this.longNight && this.lnMods.dark;
    this.suitLight.distance = dark ? 16.5 : 30;
    this.suitLight.intensity = dark ? 34 : 46;
  }

  private lnRows(parent: HTMLElement, rows: [string, string][], cls: string): void {
    parent.innerHTML = '';
    for (const [label, value] of rows) {
      const row = document.createElement('div');
      row.className = cls;
      const strong = document.createElement('strong');
      strong.textContent = value;
      const span = document.createElement('span');
      span.textContent = label;
      row.append(strong, span);
      parent.append(row);
    }
  }

  private openRelay(): void {
    if (this.mode !== 'title' && this.mode !== 'runEnd') return;
    this.audio.unlock();
    this.audio.ui();
    this.ui.runEnd.classList.add('hidden');
    this.mode = 'relay';
    this.keys.clear();
    this.firing = false;
    this.exitLock();
    this.relayEcho = this.clampEcho(Math.round(this.relayEcho) || 1);
    this.relayConditions = rollConditions(2);
    this.renderRelay();
    this.ui.relay.classList.remove('hidden');
  }

  private closeRelay(): void {
    this.ui.relay.classList.add('hidden');
    this.enterTitle();
  }

  private renderRelay(): void {
    const m = this.meta;
    const ui = this.ui;
    ui.relayCores.textContent = String(m.cores);
    ui.relayLede.textContent =
      m.runs === 0
        ? 'The relay keeps a piece of every descent. Clear three sectors, take a boon after each, and silence the Cantor. Death ends the descent, but your cores come home with you.'
        : `Descent ${m.runs + 1} is ready. The relay remembers ${m.wins} clear${m.wins === 1 ? '' : 's'} and ${m.lifetimeCores} cores earned.`;

    ui.relayEchoes.innerHTML = '';
    const echoes: number[] = [];
    for (let e = 1; e <= ECHO_MAX; e++) echoes.push(e);
    if (endlessUnlocked(m)) echoes.push(ECHO_MAX + 1 + m.endlessBest);
    for (const e of echoes) {
      const unlocked = isEchoUnlocked(m, e);
      const endless = isEndlessEcho(e);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'echo-btn';
      btn.dataset.echo = String(e);
      btn.disabled = !unlocked;
      btn.classList.toggle('active', e === this.relayEcho);
      btn.classList.toggle('cleared', endless ? e - ECHO_MAX <= m.endlessBest : e <= m.bestEcho);
      btn.classList.toggle('locked', !unlocked);
      btn.classList.toggle('endless', endless);
      const num = document.createElement('span');
      num.className = 'echo-num';
      num.textContent = `ECHO ${romanEcho(e)}`;
      const name = document.createElement('span');
      name.className = 'echo-name';
      name.textContent = unlocked ? echoName(e) : 'LOCKED';
      btn.append(num, name);
      ui.relayEchoes.append(btn);
    }

    const echo = this.clampEcho(this.relayEcho);
    const sc = echoScaling(echo);
    this.lnRows(
      ui.relayEchoDetail,
      [
        ['ECHO', `${romanEcho(echo)} · ${echoName(echo)}`],
        ['HOSTILE HEALTH', `+${Math.round((sc.hp - 1) * 100)}%`],
        ['HOSTILE DAMAGE', `+${Math.round((sc.dmg - 1) * 100)}%`],
        ['CORE REWARD', `×${sc.cores.toFixed(1)}`],
        ['WAVES PER SECTOR', String(sc.waves)],
        ['EXTRA HOSTILES', `+${sc.extra} per wave`],
      ],
      'echo-stat',
    );

    ui.relayConditions.innerHTML = '';
    for (const id of this.relayConditions) {
      const def = conditionDef(id);
      if (!def) continue;
      const row = document.createElement('div');
      row.className = 'cond-row';
      const name = document.createElement('strong');
      name.textContent = def.name;
      const desc = document.createElement('span');
      desc.textContent = `${def.desc} +${Math.round(def.cores * 100)}% cores.`;
      row.append(name, desc);
      ui.relayConditions.append(row);
    }

    const descendLabel = ui.descendBtn.querySelector('span');
    if (descendLabel) descendLabel.textContent = `BEGIN DESCENT // ECHO ${romanEcho(echo)}`;

    this.lnRows(
      ui.relayRecord,
      [
        ['BEST ECHO CLEARED', m.bestEcho > 0 ? `ECHO ${romanEcho(m.bestEcho)}` : '—'],
        ['ENDLESS DEPTH', m.endlessBest > 0 ? `ECHO ${romanEcho(ECHO_MAX + m.endlessBest)}` : '—'],
        ['BEST CORE HAUL', m.bestCores > 0 ? `${m.bestCores}` : '—'],
        ['FASTEST CLEAR', m.fastestWin > 0 ? formatClock(m.fastestWin) : '—'],
        ['WINS / DESCENTS', `${m.wins} / ${m.runs}`],
      ],
      'record-row',
    );

    ui.relayUpgrades.innerHTML = '';
    let installed = 0;
    let total = 0;
    for (const u of UPGRADES) {
      const level = upgradeLevel(m, u.id);
      installed += level;
      total += u.max;
      const maxed = level >= u.max;
      const cost = upgradeCost(u, level);
      const card = document.createElement('div');
      card.className = 'upgrade-card';
      card.classList.toggle('maxed', maxed);
      const head = document.createElement('div');
      head.className = 'upgrade-head';
      const name = document.createElement('strong');
      name.className = 'upgrade-name';
      name.textContent = u.name;
      const pips = document.createElement('span');
      pips.className = 'upgrade-pips';
      for (let i = 0; i < u.max; i++) {
        const pip = document.createElement('i');
        if (i < level) pip.className = 'on';
        pips.append(pip);
      }
      head.append(name, pips);
      const desc = document.createElement('span');
      desc.className = 'upgrade-desc';
      desc.textContent = u.desc;
      const buy = document.createElement('button');
      buy.type = 'button';
      buy.className = 'upgrade-buy';
      buy.dataset.upgrade = u.id;
      buy.disabled = maxed || m.cores < cost;
      buy.textContent = maxed ? 'MAXED' : `${cost} CORES`;
      if (!maxed && m.cores < cost) buy.classList.add('short');
      card.append(head, desc, buy);
      ui.relayUpgrades.append(card);
    }
    ui.relayUpgradeSummary.textContent = `${installed} / ${total} INSTALLED`;

    const rate = m.runs > 0 ? `${Math.round((m.wins / m.runs) * 100)}%` : '—';
    this.lnRows(
      ui.relayStats,
      [
        ['DESCENTS', String(m.runs)],
        ['CLEARS', String(m.wins)],
        ['DEATHS', String(m.deaths)],
        ['WIN RATE', rate],
        ['TOTAL KILLS', String(m.totalKills)],
        ['CANTORS SILENCED', String(m.bossKills)],
        ['LIFETIME CORES', String(m.lifetimeCores)],
        ['TIME IN THE DARK', formatPlaytime(m.playtime)],
      ],
      'relay-stat',
    );

    ui.relayAchievements.innerHTML = '';
    for (const a of ACHIEVEMENTS) {
      const got = m.achievements.includes(a.id);
      const tile = document.createElement('div');
      tile.className = 'achievement';
      tile.classList.toggle('unlocked', got);
      const name = document.createElement('strong');
      name.textContent = a.name;
      const desc = document.createElement('span');
      desc.textContent = `${a.desc} +${a.cores} cores`;
      tile.append(name, desc);
      ui.relayAchievements.append(tile);
    }
  }

  private startDescent(): void {
    if (this.mode !== 'relay' && this.mode !== 'runEnd') return;
    const echo = this.clampEcho(Math.round(this.relayEcho) || 1);
    const conditions = this.relayConditions.length === 2 ? [...this.relayConditions] : rollConditions(2);
    this.audio.unlock();
    this.audio.ui();
    this.longNight = true;
    this.ln = null;
    this.maxHp = 100 + computeRunMods(this.meta, [], echo, conditions).hpBonus;
    this.resetRunState();
    this.ln = { echo, conditions, boons: [], sector: 1, wave: 0, waveTotal: 0, wavesCleared: 0, kills: 0, bossDefeated: false };
    this.lnMods = computeRunMods(this.meta, [], echo, conditions);
    this.regenAcc = 0;
    this.applyRunLighting();
    this.lnGap = 0;
    this.lnPendingClear = false;
    this.mode = 'playing';
    this.lastT = performance.now();
    this.ui.title.classList.add('hidden');
    this.ui.relay.classList.add('hidden');
    this.ui.boon.classList.add('hidden');
    this.ui.runEnd.classList.add('hidden');
    this.ui.hud.classList.remove('hidden');
    this.rig.root.visible = true;
    this.currentZone = 0;
    this.world.setZone(0, true);
    this.world.setRelayActive(true);
    this.audio.setMood('cryo');
    this.setChapter('cryo');
    this.setObjective('Purge the Cryo Deck');
    this.stage = 'lnCryo';
    this.ln.waveTotal = echoScaling(echo).waves;
    this.lnNextWave();
    this.showToast(`ECHO ${romanEcho(echo)} // ${echoName(echo)}`, conditions.map(conditionName).join('  ·  '), 3.2);
    this.sayAll(
      [
        { speaker: 'ORISON', text: `Echo ${romanEcho(echo)}. The Long Night opens again. Purge the deck, Warden.` },
        { speaker: 'VOSS', text: 'Let them come.' },
      ],
      true,
    );
    this.requestLock();
    this.updateHUD(true);
  }

  private grantLnWeapon(id: WeaponId): void {
    const def = WEAPON_DEFS[id];
    const slot = this.weaponSlots[id];
    slot.owned = true;
    slot.mag = def.magSize;
    slot.reserve = Math.round(def.reserveMax * this.lnMods.reserveMul);
    this.selectWeapon(id, true);
  }

  private lnSectorClear(): void {
    const run = this.ln;
    if (!run) return;
    this.resupply(this.lnMods.repair + 15);
    for (const wid of WEAPON_ORDER) {
      const slot = this.weaponSlots[wid];
      if (!slot.owned) continue;
      const def = WEAPON_DEFS[wid];
      slot.mag = def.magSize;
      slot.reserve = Math.round(def.reserveMax * this.lnMods.reserveMul);
    }
    if (run.sector === 1) this.grantLnWeapon('rifle');
    else if (run.sector === 2) this.grantLnWeapon('shotgun');
    this.openBoons();
  }

  private openBoons(): void {
    const run = this.ln;
    if (!run || this.mode !== 'playing') return;
    this.mode = 'boon';
    this.keys.clear();
    this.firing = false;
    this.aiming = false;
    this.semiPending = false;
    this.dragging = false;
    this.exitLock();
    this.ui.lockHint.classList.add('hidden');
    this.ui.interactPrompt.classList.add('hidden');
    this.boonOffers = rollBoons(3);
    this.ui.boonLede.textContent = `Sector ${run.sector} cleared. Pick one relay gift. It lasts until this descent ends.`;
    this.ui.boonOptions.innerHTML = '';
    this.boonOffers.forEach((id, i) => {
      const def = boonDef(id);
      if (!def) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'boon-option';
      btn.dataset.boon = id;
      const tag = document.createElement('span');
      tag.className = 'boon-tag';
      tag.textContent = `BOON 0${i + 1}`;
      const name = document.createElement('strong');
      name.className = 'boon-name';
      name.textContent = def.name;
      const desc = document.createElement('span');
      desc.className = 'boon-desc';
      desc.textContent = def.desc;
      const pick = document.createElement('span');
      pick.className = 'boon-pick';
      pick.textContent = `TAKE [${i + 1}] →`;
      btn.append(tag, name, desc, pick);
      this.ui.boonOptions.append(btn);
    });
    this.ui.boon.classList.remove('hidden');
    this.audio.ui();
  }

  private chooseBoon(id: string): void {
    const run = this.ln;
    const def = boonDef(id);
    if (this.mode !== 'boon' || !run || !def) return;
    run.boons.push(id);
    const prevMax = this.maxHp;
    this.lnMods = computeRunMods(this.meta, run.boons, run.echo, run.conditions);
    this.applyRunLighting();
    this.maxHp = 100 + this.lnMods.hpBonus;
    const gain = Math.max(0, this.maxHp - prevMax) + (id === 'hp' ? 20 : 0);
    this.hp = Math.min(this.maxHp, this.hp + gain);
    this.ui.boon.classList.add('hidden');
    this.mode = 'playing';
    this.lastT = performance.now();
    this.requestLock();
    this.audio.pickup();
    this.showToast(`BOON // ${def.name}`, def.desc, 2.6);
    this.lnAdvanceSector();
  }

  private lnAdvanceSector(): void {
    const run = this.ln;
    if (!run) return;
    run.sector += 1;
    run.wave = 0;
    run.waveTotal = 0;
    this.lnGap = 0;
    this.lnPendingClear = false;
    this.stage = 'lnAdvance';
    if (run.sector === 2) {
      this.world.setGate('A', true);
      this.setChapter('orchard');
      this.setObjective('Descend into the Orchard', new THREE.Vector3(0, 1.6, -22.0));
      this.audio.setMood('orchard');
    } else {
      this.world.setGate('B', true);
      this.setChapter('core');
      this.setObjective('Descend into the Choir Core', new THREE.Vector3(0, 1.6, -52.5));
      this.audio.setMood('cryo');
    }
    this.updateHUD(true);
  }

  private startLnWaves(sector: number): void {
    const run = this.ln;
    if (!run) return;
    run.sector = sector;
    run.wave = 0;
    run.waveTotal = echoScaling(run.echo).waves;
    this.stage = sector === 2 ? 'lnOrchard' : 'lnCryo';
    this.lnGap = 0;
    this.lnPendingClear = false;
    this.setObjective(sector === 2 ? 'Purge the Orchard' : 'Purge the Cryo Deck');
    this.audio.setMood(sector === 2 ? 'orchard' : 'cryo');
    this.lnNextWave();
  }

  private startLnBoss(): void {
    const run = this.ln;
    if (!run) return;
    run.sector = 3;
    run.wave = 0;
    run.waveTotal = 0;
    this.stage = 'lnBoss';
    this.lnGap = 0;
    this.lnPendingClear = false;
    this.world.setGate('C', false);
    this.world.setZone(2, true);
    this.currentZone = 2;
    this.setChapter('core');
    this.audio.setMood('boss');
    this.setObjective('Silence the Cantor');
    const e = this.spawnEnemy('cantor', 0, -66.2);
    this.boss = e;
    this.ui.bossBar.classList.remove('hidden');
    this.ui.bossFill.style.width = '100%';
    this.ui.bossPhase.textContent = 'PHASE I';
    this.shake = 1.25;
    this.audio.roar();
    this.effects.ring(new THREE.Vector3(0, 1.4, -64.0), 0xff6a2c, 0.4, 9.0, 0.95, 2.8);
    this.effects.flash(new THREE.Vector3(0, 3.2, -64.0), 0xff7a32, 90, 0.55, 24);
    this.sayAll(
      [
        { speaker: 'CANTOR', text: run.echo >= 5 ? 'Again? You keep coming back to the dark.' : 'You slept through the hard part.' },
        { speaker: 'VOSS', text: 'Not this time.' },
        { speaker: 'ORISON', text: 'Kill it, Warden. Finish the descent.' },
      ],
      true,
    );
  }

  private lnSpawnAt(kind: EnemyKind, x: number, z: number): void {
    let sx = x;
    let sz = z;
    if (!this.world.canStand(sx, sz, 0.4)) {
      outer: for (let r = 0.7; r <= 3.2; r += 0.7) {
        for (let a = 0; a < 8; a++) {
          const nx = x + Math.cos((a * Math.PI) / 4) * r;
          const nz = z + Math.sin((a * Math.PI) / 4) * r;
          if (this.world.canStand(nx, nz, 0.4)) {
            sx = nx;
            sz = nz;
            break outer;
          }
        }
      }
    }
    this.spawnEnemy(kind, sx, sz);
  }

  private lnNextWave(): void {
    const run = this.ln;
    if (!run) return;
    run.wave += 1;
    const sc = echoScaling(run.echo);
    const extra = sc.extra + this.lnMods.extraEnemies;
    const huskSpots: [number, number][] =
      run.sector === 1
        ? [
            [-4.6, -8.2],
            [4.8, -8.6],
            [-6.3, -6.2],
            [6.4, -4.6],
            [-7.6, -8.6],
            [7.6, -8.2],
            [-8.0, -2.6],
            [8.0, -2.4],
            [-2.2, -9.2],
            [2.4, -9.0],
            [-7.4, -4.6],
            [7.4, -4.4],
            [-1.0, -6.6],
            [1.2, -6.4],
          ]
        : [
            [-8.4, -38.6],
            [8.2, -37.8],
            [-8.6, -25.5],
            [8.4, -29.5],
            [-8.8, -39.2],
            [8.8, -39.0],
            [-8.2, -28.0],
            [8.0, -26.2],
            [-5.8, -24.4],
            [5.6, -24.6],
            [0.2, -39.0],
            [-9.0, -34.4],
          ];
    const wardenSpots: [number, number][] =
      run.sector === 1
        ? [
            [-6.6, -8.0],
            [6.6, -7.8],
            [-7.2, -5.0],
            [7.2, -4.8],
          ]
        : [
            [7.0, -27.2],
            [-7.4, -31.8],
            [6.6, -24.0],
            [-6.4, -24.2],
            [7.6, -35.6],
            [-7.6, -35.2],
          ];
    const husks = (run.wave === 1 ? 4 : 5) + extra + (run.wave >= 3 ? 2 : 0);
    for (let i = 0; i < husks; i++) {
      const spot = huskSpots[i % huskSpots.length];
      this.lnSpawnAt('husk', spot[0], spot[1]);
    }
    const wardens =
      run.sector === 1
        ? (run.wave >= 2 ? 1 : 0) + (run.wave >= 3 ? 1 : 0) + (run.echo >= 4 ? 1 : 0) + (this.lnMods.wardenEverySector ? 1 : 0)
        : 1 + (run.wave >= 2 ? 1 : 0) + (run.echo >= 3 ? 1 : 0) + (run.echo >= 6 ? 1 : 0) + (run.wave >= 3 ? 1 : 0) + (this.lnMods.wardenEverySector ? 1 : 0);
    for (let i = 0; i < wardens; i++) {
      const spot = wardenSpots[i % wardenSpots.length];
      this.lnSpawnAt('warden', spot[0], spot[1]);
    }
    this.showToast(`WAVE ${run.wave} / ${run.waveTotal}`, run.sector === 1 ? 'CRYO DECK 09' : 'THE ORCHARD', 1.9);
    this.audio.growl();
  }

  private lnAfterWave(): void {
    const run = this.ln;
    if (!run) return;
    run.wavesCleared += 1;
    if (run.wave < run.waveTotal) {
      this.lnNextWave();
      return;
    }
    this.lnSectorClear();
  }

  private updateLnZone(): void {
    const zone = this.world.getZoneAt(this.playerPos.z);
    if (zone === this.currentZone) return;
    this.currentZone = zone;
    this.world.setZone(zone);
    if (this.stage === 'lnBoss') return;
    if (zone === 1) {
      this.setChapter('orchard');
      this.audio.setMood('orchard');
      this.showToast('THE ORCHARD', 'SOMETHING IS GROWING BACK', 2.4);
    } else if (zone === 2) {
      this.setChapter('core');
      this.audio.setMood('cryo');
    } else {
      this.setChapter('cryo');
      this.audio.setMood('cryo');
    }
  }

  private updateLnFlow(dt: number): void {
    const run = this.ln;
    if (!this.longNight || !run) return;
    this.updateLnZone();
    if (this.stage !== 'lnCryo' && this.stage !== 'lnOrchard') return;
    if (this.aliveCount() === 0) {
      if (this.lnGap <= 0) {
        this.lnGap = 1.4;
        this.lnPendingClear = true;
      }
    }
    if (this.lnGap > 0) {
      this.lnGap -= dt;
      if (this.lnGap <= 0 && this.lnPendingClear) {
        this.lnGap = 0;
        this.lnPendingClear = false;
        this.lnAfterWave();
      }
    }
  }

  private abandonRun(): void {
    if (this.mode !== 'paused') return;
    if (this.longNight) {
      this.ui.pause.classList.add('hidden');
      this.mode = 'playing';
      this.finishLongNight(false, true);
      return;
    }
    this.enterTitle();
  }

  private finishLongNight(win: boolean, abandoned = false): void {
    const run = this.ln;
    if (!run || this.mode === 'runEnd') {
      this.enterTitle();
      return;
    }
    if (win) run.bossDefeated = true;
    this.keys.clear();
    this.firing = false;
    this.aiming = false;
    this.semiPending = false;
    this.dragging = false;
    this.exitLock();
    this.hideSubtitle();
    this.subtitleQueue = [];
    this.subtitleActive = false;
    this.ui.pause.classList.add('hidden');
    this.ui.interactPrompt.classList.add('hidden');
    this.ui.lockHint.classList.add('hidden');
    this.ui.hitmarker.classList.remove('show', 'kill');
    this.ui.bossBar.classList.add('hidden');

    const meta = this.meta;
    const prevBest = meta.bestCores;
    const prevUnlocked = meta.unlockedEcho;
    const reward = computeRunReward(run, this.lnMods.coresMul);
    meta.runs += 1;
    meta.totalKills += run.kills;
    meta.playtime += this.runTime;
    let newEcho = 0;
    if (win) {
      meta.wins += 1;
      meta.bossKills += 1;
      if (isEndlessEcho(run.echo)) {
        meta.endlessBest = Math.max(meta.endlessBest, run.echo - ECHO_MAX);
      } else {
        meta.bestEcho = Math.max(meta.bestEcho, run.echo);
        if (run.echo >= prevUnlocked && run.echo < ECHO_MAX) {
          newEcho = run.echo + 1;
          meta.unlockedEcho = newEcho;
        }
      }
      meta.fastestWin = meta.fastestWin <= 0 ? this.runTime : Math.min(meta.fastestWin, this.runTime);
    } else {
      meta.deaths += 1;
    }
    const record = reward.cores > prevBest;
    meta.bestCores = Math.max(meta.bestCores, reward.cores);
    meta.cores += reward.cores;
    meta.lifetimeCores += reward.cores;
    const unlocked = grantAchievements(meta);
    saveMeta(meta);

    this.relayEcho = this.clampEcho(newEcho > 0 ? newEcho : win && isEndlessEcho(run.echo) ? run.echo + 1 : run.echo);
    this.relayConditions = rollConditions(2);
    this.mode = 'runEnd';
    this.audio.setMood('ending');
    if (!win) this.audio.death();
    this.ui.hud.classList.add('hidden');
    this.ui.title.classList.add('hidden');
    this.ui.boon.classList.add('hidden');
    this.renderRunEnd(win, abandoned, reward, unlocked, newEcho, record);
    this.ui.runEnd.classList.remove('hidden');
  }

  private renderRunEnd(win: boolean, abandoned: boolean, reward: Reward, unlocked: AchievementDef[], newEcho: number, record: boolean): void {
    const run = this.ln;
    if (!run) return;
    const ui = this.ui;
    ui.runEndCard.classList.toggle('lose', !win);
    ui.runEndKicker.innerHTML = win ? 'DESCENT COMPLETE <span>//</span> ORISON RELAY' : 'SIGNAL LOST <span>//</span> DESCENT ENDED';
    ui.runEndTitle.textContent = win ? (run.echo >= ECHO_MAX ? 'THE LONG NIGHT HOLDS' : 'THE CHOIR IS QUIET') : abandoned ? 'YOU WALKED AWAY' : 'YOU FELL';
    ui.runEndLede.textContent = win
      ? `Echo ${romanEcho(run.echo)} is silent and sector three is clear. The relay logs the descent and banks your cores.`
      : abandoned
        ? `You left the descent in sector ${run.sector}. The relay keeps what you carried out.`
        : `The dark took you in sector ${run.sector}. The relay recovers your cores from the suit log.`;
    this.lnRows(
      ui.runEndStats,
      [
        ['CORES EARNED', `+${reward.cores}`],
        ['KILLS', String(run.kills)],
        ['WAVES CLEARED', String(run.wavesCleared)],
        ['TIME', formatClock(this.runTime)],
        ['ECHO', romanEcho(run.echo)],
        ['ECHO MULTIPLIER', `×${reward.echoMul.toFixed(1)}`],
        ['CONDITION BONUS', `×${reward.condMul.toFixed(2)}`],
        ['RUN BONUS', `×${reward.bonusMul.toFixed(2)}`],
      ],
      'run-stat',
    );
    const notes: { text: string; hot: boolean }[] = [];
    if (record) notes.push({ text: `NEW CORE RECORD // ${reward.cores} cores in one descent`, hot: true });
    if (newEcho > 0) notes.push({ text: `ECHO UNLOCKED // ECHO ${romanEcho(newEcho)} — ${echoName(newEcho)}`, hot: true });
    if (win && isEndlessEcho(run.echo) && this.meta.endlessBest >= run.echo - ECHO_MAX) {
      notes.push({ text: `ENDLESS NIGHT // depth ${romanEcho(run.echo)} cleared`, hot: true });
    }
    for (const a of unlocked) notes.push({ text: `MILESTONE // ${a.name}: ${a.desc} (+${a.cores} cores)`, hot: true });
    if (notes.length === 0) notes.push({ text: 'Spend your cores in the relay. Stronger upgrades open higher Echoes.', hot: false });
    ui.runEndUnlocks.innerHTML = '';
    for (const n of notes) {
      const line = document.createElement('div');
      line.className = 'run-unlock';
      line.classList.toggle('hot', n.hot);
      line.textContent = n.text;
      ui.runEndUnlocks.append(line);
    }
  }

  private updatePlaying(dt: number): void {
    this.runTime += dt;
    this.hurtCooldown = Math.max(0, this.hurtCooldown - dt);
    if (this.longNight && this.lnMods.regen > 0 && this.hp > 0 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + this.lnMods.regen * dt);
    }
    this.updatePlayer(dt);
    this.updateZoneAndStory();
    this.updateWeapon(dt);
    this.updateCamera(dt);
    this.updateWeaponView(dt, this.time);
    this.updateEnemies(dt, this.time);
    this.updateProjectiles(dt);
    this.updatePickups(dt);
    this.updateStageTriggers();
    this.checkWaveProgress();
    if (this.longNight) this.updateLnFlow(dt);
    this.updateInteraction();
    this.updateDialogue(dt);
    this.updateToast(dt);
    this.updateHudTimers(dt);
    this.updateHUD();
  }

}
