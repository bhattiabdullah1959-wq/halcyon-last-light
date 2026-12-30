// ============================================================================
// HALCYON: LAST LIGHT — graphics quality tiers
// Three profiles from a software-friendly LOW to a full CINEMATIC tier,
// plus hardware detection and persistence for the chosen tier.
// ============================================================================

export type Quality = 'cinematic' | 'balanced' | 'low';
export type ShadowMode = 'off' | 'medium' | 'high';

export interface QualityProfile {
  id: Quality;
  label: string;
  blurb: string;
  /** Largest device pixel ratio used for the canvas. */
  dprMax: number;
  /** Internal resolution scale before dynamic resolution. */
  baseScale: number;
  /** Lowest scale dynamic resolution may drop to. */
  adaptiveMin: number;
  /** Multisample count on the HDR render target (WebGL2). */
  msaa: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  /** Strength of the comic ink edge pass (0 = off). */
  ink: number;
  grain: number;
  scanline: number;
  chroma: number;
  exposure: number;
  shadow: ShadowMode;
  /** Shadow map size of the world's hero spotlight. */
  shadowSize: number;
  /** Shadow map size of the suit flashlight. */
  suitShadowSize: number;
  /** PCF filter radius: larger = softer shadow edges. */
  shadowRadius: number;
  worldLights: 'all' | 'some';
  beams: boolean;
  dust: boolean;
  /** Extra decor: neon signs, cables, puddles, accent tubes. */
  decor: boolean;
  /** Wet-floor pass: a second, low-res scene render mirrored in the floor puddles. */
  reflections: boolean;
  /** Weather pass: irrigation rain in the Orchard, rising embers in the Core. */
  weather: boolean;
  envIntensity: number;
}

export const QUALITY_ORDER: Quality[] = ['low', 'balanced', 'cinematic'];

export const QUALITY_PROFILES: Record<Quality, QualityProfile> = {
  cinematic: {
    id: 'cinematic',
    label: 'CINEMATIC',
    blurb: 'Full cast shadows, comic ink lines, neon decor, wet-floor reflections, rain and embers, 4x smoothing and the highest render scale. Best for a dedicated graphics card.',
    dprMax: 1.5,
    baseScale: 1,
    adaptiveMin: 0.65,
    msaa: 4,
    bloomStrength: 0.62,
    bloomRadius: 0.55,
    bloomThreshold: 0.92,
    ink: 0.9,
    grain: 0.03,
    scanline: 0.01,
    chroma: 1,
    exposure: 1.02,
    shadow: 'high',
    shadowSize: 2048,
    suitShadowSize: 2048,
    shadowRadius: 2.2,
    worldLights: 'all',
    beams: true,
    dust: true,
    decor: true,
    reflections: true,
    weather: true,
    envIntensity: 0.34,
  },
  balanced: {
    id: 'balanced',
    label: 'BALANCED',
    blurb: 'Cast shadows and light ink lines at half the shadow detail, 2x smoothing, key lights only, decor and weather on, no floor reflections. Good for most laptops and integrated graphics.',
    dprMax: 1,
    baseScale: 1,
    adaptiveMin: 0.55,
    msaa: 2,
    bloomStrength: 0.5,
    bloomRadius: 0.5,
    bloomThreshold: 1.0,
    ink: 0.45,
    grain: 0.028,
    scanline: 0.008,
    chroma: 0.8,
    exposure: 1.0,
    shadow: 'medium',
    shadowSize: 1024,
    suitShadowSize: 1024,
    shadowRadius: 1.0,
    worldLights: 'some',
    beams: true,
    dust: true,
    decor: true,
    reflections: false,
    weather: true,
    envIntensity: 0.3,
  },
  low: {
    id: 'low',
    label: 'LOW',
    blurb: 'No shadow maps, no ink pass, fewer lights, no smoothing and a lower render scale. For built-in graphics and software rendering.',
    dprMax: 1,
    baseScale: 0.7,
    adaptiveMin: 0.45,
    msaa: 0,
    bloomStrength: 0.32,
    bloomRadius: 0.4,
    bloomThreshold: 1.15,
    ink: 0,
    grain: 0.02,
    scanline: 0,
    chroma: 0.4,
    exposure: 1.04,
    shadow: 'off',
    shadowSize: 512,
    suitShadowSize: 512,
    shadowRadius: 1.0,
    worldLights: 'some',
    beams: false,
    dust: false,
    decor: false,
    reflections: false,
    weather: false,
    envIntensity: 0.3,
  },
};

const KEY = 'halcyon-quality-v1';

export function isQuality(v: unknown): v is Quality {
  return v === 'cinematic' || v === 'balanced' || v === 'low';
}

export function loadQuality(): Quality | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const v = localStorage.getItem(KEY);
    return isQuality(v) ? v : null;
  } catch {
    return null;
  }
}

export function saveQuality(q: Quality): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(KEY, q);
  } catch {
    /* storage is optional */
  }
}

export interface GpuInfo {
  /** Unmasked renderer string when the browser exposes it. */
  name: string;
  software: boolean;
  cores: number;
  memory: number;
  mobile: boolean;
}

export function readGpuInfo(renderer: { getContext(): WebGLRenderingContext | WebGL2RenderingContext } | null, nav: Navigator | null = typeof navigator !== 'undefined' ? navigator : null): GpuInfo {
  let name = '';
  try {
    const gl = renderer ? renderer.getContext() : null;
    const ext = gl ? gl.getExtension('WEBGL_debug_renderer_info') : null;
    if (gl && ext) name = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '');
  } catch {
    name = '';
  }
  const s = name.toLowerCase();
  const software = /swiftshader|llvmpipe|softpipe|software|microsoft basic render|basic render driver|mesa offscreen|pixman/.test(s);
  const ua = nav?.userAgent ?? '';
  const mobile = /android|iphone|ipad|ipod|mobile/i.test(ua);
  const cores = nav?.hardwareConcurrency ?? 4;
  const memory = Number((nav as unknown as { deviceMemory?: number } | null)?.deviceMemory ?? 4);
  return { name, software, cores, memory, mobile };
}

/**
 * Pick a starting quality tier for this machine.
 * Software rendering or very small devices start on LOW.
 * Known discrete GPUs and Apple silicon start on CINEMATIC.
 * Everything else starts on BALANCED. The player can always override it.
 */
export function detectQuality(renderer: { getContext(): WebGLRenderingContext | WebGL2RenderingContext } | null, nav: Navigator | null = typeof navigator !== 'undefined' ? navigator : null): Quality {
  const info = readGpuInfo(renderer, nav);
  const s = info.name.toLowerCase();
  if (info.software) return 'low';
  if (info.cores <= 2 || info.memory <= 2) return 'low';
  const discrete = /nvidia|geforce|rtx|gtx|quadro|radeon|firepro|apple m\d|apple gpu/.test(s) && !/intel/.test(s);
  if (discrete && info.cores >= 4) return 'cinematic';
  const intelStrong = /intel/.test(s) && /arc|iris xe|iris plus/.test(s) && info.cores >= 8 && info.memory >= 8;
  if (intelStrong) return 'balanced';
  return 'balanced';
}

// ---------------------------------------------------------------------------- custom settings

/** Per-player overrides on top of the quality tier. Saved on the device. */
export interface CustomSettings {
  /** Cast shadows on or off (still limited by the tier). */
  shadow: boolean;
  /** Shadow map size in pixels, or 0 to use the tier's size. */
  shadowSize: number;
  /** Ink line strength 0..1, or null to use the tier's strength. */
  ink: number | null;
  /** Bloom multiplier on top of the tier (0..1.6). */
  bloom: number;
  /** Render resolution multiplier (0.5..1.5). */
  renderScale: number;
  /** Field of view in degrees (65..100). */
  fov: number;
  /** Film grain multiplier on top of the tier (0..1.5). */
  grain: number;
  /** Let the game lower the render scale when frames run slow. */
  adaptive: boolean;
  /** Mouse look speed multiplier (0.4..2). */
  sensitivity: number;
  /** Wet-floor reflections on or off (still limited by the tier). */
  reflections: boolean;
  /** Rain in the Orchard and embers in the Core (still limited by the tier). */
  weather: boolean;
  /** Chromatic aberration multiplier on top of the tier (0..1.6). */
  chroma: number;
  /** Fog density multiplier (0..1.5). */
  fog: number;
  /** CRT scanline overlay on or off. */
  scan: boolean;
}

export const SETTINGS_KEY = 'halcyon-settings-v1';
export const SHADOW_SIZES = [512, 1024, 2048, 4096];

export function defaultSettings(): CustomSettings {
  return { shadow: true, shadowSize: 0, ink: null, bloom: 1, renderScale: 1, fov: 74, grain: 1, adaptive: true, sensitivity: 1, reflections: true, weather: true, chroma: 1, fog: 1, scan: true };
}

function clampNum(v: unknown, lo: number, hi: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(lo, Math.min(hi, n));
}

/** Merge a raw saved object into full, valid settings. Never throws. */
export function sanitizeSettings(raw: unknown): CustomSettings {
  const s = defaultSettings();
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Record<string, unknown>;
  if (typeof r.shadow === 'boolean') s.shadow = r.shadow;
  if (typeof r.shadowSize === 'number' && (r.shadowSize === 0 || SHADOW_SIZES.includes(r.shadowSize))) s.shadowSize = r.shadowSize;
  if (r.ink === null) s.ink = null;
  else if (typeof r.ink === 'number') s.ink = clampNum(r.ink, 0, 1, 0.9);
  s.bloom = clampNum(r.bloom, 0, 1.6, 1);
  s.renderScale = clampNum(r.renderScale, 0.5, 1.5, 1);
  s.fov = Math.round(clampNum(r.fov, 65, 100, 74));
  s.grain = clampNum(r.grain, 0, 1.5, 1);
  if (typeof r.adaptive === 'boolean') s.adaptive = r.adaptive;
  s.sensitivity = clampNum(r.sensitivity, 0.4, 2, 1);
  if (typeof r.reflections === 'boolean') s.reflections = r.reflections;
  if (typeof r.weather === 'boolean') s.weather = r.weather;
  s.chroma = clampNum(r.chroma, 0, 1.6, 1);
  s.fog = clampNum(r.fog, 0, 1.5, 1);
  if (typeof r.scan === 'boolean') s.scan = r.scan;
  return s;
}

export function loadSettings(): CustomSettings {
  try {
    if (typeof localStorage === 'undefined') return defaultSettings();
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaultSettings();
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return defaultSettings();
  }
}

export function saveSettings(s: CustomSettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage is optional */
  }
}

/** Short description for the title footer and tests. */
export function qualitySummary(q: Quality): string {
  const p = QUALITY_PROFILES[q];
  return `${p.label} // ${p.shadow === 'off' ? 'NO SHADOW MAPS' : p.shadowSize + 'px SHADOWS'} // MSAA ${p.msaa}x // INK ${p.ink > 0 ? 'ON' : 'OFF'}`;
}
