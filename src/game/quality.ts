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
  envIntensity: number;
}

export const QUALITY_ORDER: Quality[] = ['low', 'balanced', 'cinematic'];

export const QUALITY_PROFILES: Record<Quality, QualityProfile> = {
  cinematic: {
    id: 'cinematic',
    label: 'CINEMATIC',
    blurb: 'Full cast shadows, comic ink lines, neon decor, 4x smoothing and the highest render scale. Best for a dedicated graphics card.',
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
    envIntensity: 0.34,
  },
  balanced: {
    id: 'balanced',
    label: 'BALANCED',
    blurb: 'Cast shadows and light ink lines at half the shadow detail, 2x smoothing, key lights only, decor on. Good for most laptops and integrated graphics.',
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

/** Short description for the title footer and tests. */
export function qualitySummary(q: Quality): string {
  const p = QUALITY_PROFILES[q];
  return `${p.label} // ${p.shadow === 'off' ? 'NO SHADOW MAPS' : p.shadowSize + 'px SHADOWS'} // MSAA ${p.msaa}x // INK ${p.ink > 0 ? 'ON' : 'OFF'}`;
}
