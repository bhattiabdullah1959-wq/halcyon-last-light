// ============================================================================
// HALCYON: LAST LIGHT — THE LONG NIGHT
// Long-form meta progression: data, save helpers and pure rule functions.
// No DOM and no Three.js in this file, so it can be tested on its own.
// ============================================================================

export const LN_SAVE_KEY = 'halcyon-long-night-v1';
export const ECHO_MAX = 20;

export const ECHO_NAMES = [
  'FIRST LIGHT',
  'STATIC',
  'PRESSURE',
  'SHATTER',
  'LITANY',
  'UNDERTOW',
  'REQUIEM',
  'PALE CHOIR',
  'BLACK SUN',
  'THE LONG NIGHT',
  'THE DROWNED CHOIR',
  'GLASS CATHEDRAL',
  'HOLLOW SUN',
  'THE SILENT FLOOR',
  'THE SLEEPLESS',
  'WINTER OF VOICES',
  'THE LAST DOOR',
  'NINE HUNDRED EYES',
  'THE UNMOURNED',
  'LAST LIGHT',
];

export const ECHO_ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];

/** Echoes above ECHO_MAX are Endless Night depths: ∞1, ∞2, ... */
export function romanEcho(n: number): string {
  const e = Math.max(1, Math.round(n));
  if (e <= ECHO_MAX) return ECHO_ROMAN[e - 1];
  return `∞${e - ECHO_MAX}`;
}

export function echoName(n: number): string {
  const e = Math.max(1, Math.round(n));
  if (e <= ECHO_MAX) return ECHO_NAMES[e - 1];
  return `ENDLESS ${romanEcho(e)}`;
}

export function isEndlessEcho(echo: number): boolean {
  return echo > ECHO_MAX;
}

export interface EchoScaling {
  hp: number;
  dmg: number;
  cores: number;
  extra: number;
  waves: number;
}

/** Scaling for any Echo. Named Echoes stop at ECHO_MAX; Endless depths keep growing. */
export function echoScaling(echo: number): EchoScaling {
  const e = Math.max(1, Math.round(echo));
  return {
    hp: 1 + 0.22 * (e - 1),
    dmg: 1 + 0.12 * (e - 1),
    cores: 1 + 0.3 * (e - 1),
    extra: Math.min(8, Math.floor((e - 1) / 2)),
    waves: e >= 15 ? 4 : e >= 5 ? 3 : 2,
  };
}

/** The Endless Night opens after the last named Echo (XX) is cleared. */
export function endlessUnlocked(meta: MetaState): boolean {
  return meta.bestEcho >= ECHO_MAX;
}

/** Next Endless depth to attempt (echo number, always above ECHO_MAX). */
export function endlessNext(meta: MetaState): number {
  return ECHO_MAX + 1 + meta.endlessBest;
}

export function isEchoUnlocked(meta: MetaState, echo: number): boolean {
  if (echo <= ECHO_MAX) return echo <= meta.unlockedEcho;
  return endlessUnlocked(meta) && echo <= endlessNext(meta);
}

/** Keep a selected Echo inside the range the relay allows right now. */
export function clampRelayEcho(meta: MetaState, echo: number): number {
  const e = Math.max(1, Math.round(echo) || 1);
  if (isEndlessEcho(e)) return Math.min(endlessNext(meta), Math.max(ECHO_MAX + 1, e));
  return Math.min(meta.unlockedEcho, e);
}

// ---------------------------------------------------------------------------- upgrades

export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  max: number;
  costs: number[];
}

export const UPGRADES: UpgradeDef[] = [
  { id: 'plating', name: 'REINFORCED PLATING', desc: '+10 max vitals.', max: 5, costs: [60, 110, 180, 280, 420] },
  { id: 'tuning', name: 'WEAPON TUNING', desc: '+5% weapon damage.', max: 5, costs: [70, 120, 190, 290, 430] },
  { id: 'loader', name: 'RAPID LOADER', desc: '+6% reload speed.', max: 4, costs: [60, 110, 180, 270] },
  { id: 'drills', name: 'MAGAZINE DRILLS', desc: '+10% reserve ammo.', max: 4, costs: [50, 90, 150, 230] },
  { id: 'servo', name: 'SERVO LEGS', desc: '+3% move speed.', max: 4, costs: [50, 95, 160, 250] },
  { id: 'magnet', name: 'CORE MAGNET', desc: '+8% cores earned.', max: 5, costs: [60, 110, 170, 260, 380] },
  { id: 'repair', name: 'FIELD REPAIRS', desc: 'Heal +12 vitals after each sector.', max: 4, costs: [55, 100, 170, 260] },
  { id: 'instinct', name: 'FERAL INSTINCT', desc: '+8% weak-point damage.', max: 4, costs: [70, 130, 210, 320] },
  { id: 'armor', name: 'HARDENED SHELL', desc: '−3% damage taken.', max: 4, costs: [70, 130, 210, 320] },
  { id: 'crit', name: 'LUCKY ROUND', desc: '+4% critical hit chance (×1.5 damage).', max: 4, costs: [80, 140, 220, 340] },
  { id: 'siphon', name: 'VITAL SIPHON', desc: '+1 vitals per kill.', max: 4, costs: [65, 115, 185, 280] },
  { id: 'regen', name: 'AUTO REPAIR', desc: '+0.25 vitals per second.', max: 4, costs: [75, 125, 195, 300] },
];

export function upgradeLevel(meta: MetaState, id: string): number {
  return Math.max(0, Math.min(upgradeDef(id)?.max ?? 0, Math.floor(meta.upgrades[id] ?? 0)));
}

export function upgradeDef(id: string): UpgradeDef | undefined {
  return UPGRADES.find((u) => u.id === id);
}

export function upgradeCost(def: UpgradeDef, level: number): number {
  return def.costs[Math.min(level, def.costs.length - 1)];
}

export function purchaseUpgrade(meta: MetaState, id: string): boolean {
  const def = upgradeDef(id);
  if (!def) return false;
  const level = upgradeLevel(meta, id);
  if (level >= def.max) return false;
  const cost = upgradeCost(def, level);
  if (meta.cores < cost) return false;
  meta.cores -= cost;
  meta.upgrades[id] = level + 1;
  return true;
}

// ---------------------------------------------------------------------------- conditions

export interface ConditionDef {
  id: string;
  name: string;
  desc: string;
  cores: number;
}

export const CONDITIONS: ConditionDef[] = [
  { id: 'swift', name: 'HARD PURSUIT', desc: 'Hostiles move 25% faster.', cores: 0.2 },
  { id: 'swarm', name: 'CROWDED DARK', desc: 'One extra hostile in every wave.', cores: 0.25 },
  { id: 'hardened', name: 'CALLOUSED FLESH', desc: 'Hostiles have 30% more health.', cores: 0.3 },
  { id: 'frenzy', name: 'RABID', desc: 'Hostiles deal 30% more damage.', cores: 0.3 },
  { id: 'glass', name: 'GLASS PAID', desc: 'You deal 25% more damage and take 25% more damage.', cores: 0.15 },
  { id: 'hunt', name: 'HUNTED', desc: 'Wardens appear in every sector, including the first.', cores: 0.2 },
  { id: 'blood', name: 'NO MERCY', desc: 'Hostiles never drop health pickups.', cores: 0.2 },
  { id: 'titan', name: 'HEAVY WARDENS', desc: 'Wardens and the Cantor have 40% more health.', cores: 0.25 },
  { id: 'dark', name: 'THICK DARK', desc: 'Your suit light reaches 45% less far.', cores: 0.25 },
  { id: 'blitz', name: 'RAPID ONSLAUGHT', desc: 'Hostiles move 40% faster and have 10% less health.', cores: 0.2 },
];

export function conditionDef(id: string): ConditionDef | undefined {
  return CONDITIONS.find((c) => c.id === id);
}

export function conditionName(id: string): string {
  return conditionDef(id)?.name ?? id.toUpperCase();
}

export function rollConditions(count = 2): string[] {
  const pool = CONDITIONS.map((c) => c.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}

// ---------------------------------------------------------------------------- boons

export interface BoonDef {
  id: string;
  name: string;
  desc: string;
}

export const BOONS: BoonDef[] = [
  { id: 'dmg', name: 'OVERCHARGE', desc: '+15% weapon damage. Stacks.' },
  { id: 'hp', name: 'EXTRA PLATING', desc: '+20 max vitals. Heals 20. Stacks.' },
  { id: 'rate', name: 'HAIR TRIGGER', desc: '+12% fire rate. Stacks.' },
  { id: 'reload', name: 'QUICK HANDS', desc: '+18% reload speed. Stacks.' },
  { id: 'speed', name: 'LIGHT STEP', desc: '+8% move speed. Stacks.' },
  { id: 'weak', name: 'ANATOMY', desc: '+15% weak-point damage. Stacks.' },
  { id: 'ammo', name: 'DEEP POCKETS', desc: 'Refill and carry +25% reserve ammo. Stacks.' },
  { id: 'core', name: 'PROSPECTOR', desc: '+20% cores from this descent. Stacks.' },
  { id: 'leech', name: 'CARNAGE', desc: 'Restore 3 vitals per kill. Stacks.' },
  { id: 'guard', name: 'WARD', desc: 'Take 12% less damage. Stacks.' },
  { id: 'crit', name: 'STEADY AIM', desc: '+8% critical hit chance. Stacks.' },
  { id: 'regen', name: 'SECOND WIND', desc: 'Regenerate 0.5 vitals per second. Stacks.' },
  { id: 'slayer', name: 'GIANT KILLER', desc: '+20% damage to Wardens and the Cantor. Stacks.' },
];

export function boonDef(id: string): BoonDef | undefined {
  return BOONS.find((b) => b.id === id);
}

export function rollBoons(count = 3): string[] {
  const pool = BOONS.map((b) => b.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}

// ---------------------------------------------------------------------------- run modifiers

export interface LnMods {
  dmgMul: number;
  fireRateMul: number;
  reloadMul: number;
  speedMul: number;
  weakMul: number;
  coresMul: number;
  hpBonus: number;
  reserveMul: number;
  leech: number;
  dmgTakenMul: number;
  repair: number;
  enemyHpMul: number;
  enemySpeedMul: number;
  extraEnemies: number;
  wardenEverySector: boolean;
  noHealthDrops: boolean;
  condCoresMul: number;
  /** Bonus crit chance (0..1); a crit deals x1.5 damage. */
  critChance: number;
  /** Vitals restored per second. */
  regen: number;
  /** Extra damage against Wardens and the Cantor. */
  heavyMul: number;
  /** Suit light reach is reduced. */
  dark: boolean;
}

export function neutralRunMods(): LnMods {
  return {
    dmgMul: 1,
    fireRateMul: 1,
    reloadMul: 1,
    speedMul: 1,
    weakMul: 1,
    coresMul: 1,
    hpBonus: 0,
    reserveMul: 1,
    leech: 0,
    dmgTakenMul: 1,
    repair: 0,
    enemyHpMul: 1,
    enemySpeedMul: 1,
    extraEnemies: 0,
    wardenEverySector: false,
    noHealthDrops: false,
    condCoresMul: 1,
    critChance: 0,
    regen: 0,
    heavyMul: 1,
    dark: false,
  };
}

export function computeRunMods(meta: MetaState, boons: string[], echo: number, conditions: string[]): LnMods {
  const m = neutralRunMods();
  const lv = (id: string): number => upgradeLevel(meta, id);

  // Permanent relay upgrades
  m.dmgMul *= 1 + 0.05 * lv('tuning');
  m.hpBonus += 10 * lv('plating');
  m.reloadMul *= 1 + 0.06 * lv('loader');
  m.reserveMul *= 1 + 0.1 * lv('drills');
  m.speedMul *= 1 + 0.03 * lv('servo');
  m.coresMul *= 1 + 0.08 * lv('magnet');
  m.repair += 12 * lv('repair');
  m.weakMul *= 1 + 0.08 * lv('instinct');
  m.dmgTakenMul *= Math.max(0.6, 1 - 0.03 * lv('armor'));
  m.critChance += 0.04 * lv('crit');
  m.leech += 1 * lv('siphon');
  m.regen += 0.25 * lv('regen');

  // Boons (this descent only)
  const count = (id: string): number => {
    let n = 0;
    for (const b of boons) if (b === id) n++;
    return n;
  };
  m.dmgMul *= 1 + 0.15 * count('dmg');
  m.hpBonus += 20 * count('hp');
  m.fireRateMul *= 1 + 0.12 * count('rate');
  m.reloadMul *= 1 + 0.18 * count('reload');
  m.speedMul *= 1 + 0.08 * count('speed');
  m.weakMul *= 1 + 0.15 * count('weak');
  m.reserveMul *= 1 + 0.25 * count('ammo');
  m.coresMul *= 1 + 0.2 * count('core');
  m.leech += 3 * count('leech');
  m.dmgTakenMul *= Math.max(0.35, 1 - 0.12 * count('guard'));
  m.critChance += 0.08 * count('crit');
  m.regen += 0.5 * count('regen');
  m.heavyMul *= 1 + 0.2 * count('slayer');

  // Echo scaling
  const sc = echoScaling(echo);
  m.enemyHpMul *= sc.hp;
  m.dmgTakenMul *= sc.dmg;

  // Run conditions
  for (const id of conditions) {
    const def = conditionDef(id);
    if (!def) continue;
    m.condCoresMul *= 1 + def.cores;
    if (id === 'swift') m.enemySpeedMul *= 1.25;
    else if (id === 'swarm') m.extraEnemies += 1;
    else if (id === 'hardened') m.enemyHpMul *= 1.3;
    else if (id === 'frenzy') m.dmgTakenMul *= 1.3;
    else if (id === 'glass') {
      m.dmgMul *= 1.25;
      m.dmgTakenMul *= 1.25;
    } else if (id === 'hunt') m.wardenEverySector = true;
    else if (id === 'blood') m.noHealthDrops = true;
    else if (id === 'titan') m.heavyMul *= 1.4;
    else if (id === 'dark') m.dark = true;
    else if (id === 'blitz') {
      m.enemySpeedMul *= 1.4;
      m.enemyHpMul *= 0.9;
    }
  }

  m.critChance = Math.min(0.75, m.critChance);
  m.coresMul *= m.condCoresMul;
  return m;
}

// ---------------------------------------------------------------------------- run state & rewards

export interface RunState {
  echo: number;
  conditions: string[];
  boons: string[];
  sector: number;
  wave: number;
  waveTotal: number;
  wavesCleared: number;
  kills: number;
  bossDefeated: boolean;
}

export interface Reward {
  base: number;
  cores: number;
  echoMul: number;
  condMul: number;
  bonusMul: number;
}

export function computeRunReward(
  run: { echo: number; conditions: string[]; kills: number; wavesCleared: number; bossDefeated: boolean },
  bonusMul: number,
): Reward {
  const sc = echoScaling(run.echo);
  let condMul = 1;
  for (const id of run.conditions) condMul *= 1 + (conditionDef(id)?.cores ?? 0);
  const base = 10 + Math.round(run.kills) + Math.round(run.wavesCleared) * 8 + (run.bossDefeated ? 60 : 0);
  const cores = Math.max(1, Math.round(base * sc.cores * condMul * bonusMul));
  return { base, cores, echoMul: sc.cores, condMul, bonusMul };
}

export function formatPlaytime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}m ${String(s % 60).padStart(2, '0')}s`;
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------- achievements

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  cores: number;
  test: (m: MetaState) => boolean;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_win', name: 'FIRST LIGHT', desc: 'Clear one descent.', cores: 50, test: (m) => m.wins >= 1 },
  { id: 'echo_5', name: 'DEEPER', desc: 'Clear Echo V (LITANY).', cores: 150, test: (m) => m.bestEcho >= 5 },
  { id: 'echo_10', name: 'THE LONG NIGHT', desc: 'Clear Echo X (THE LONG NIGHT).', cores: 500, test: (m) => m.bestEcho >= 10 },
  { id: 'echo_15', name: 'DEEPER STILL', desc: 'Clear Echo XV (THE SLEEPLESS).', cores: 350, test: (m) => m.bestEcho >= 15 },
  { id: 'echo_20', name: 'LAST LIGHT', desc: 'Clear Echo XX (LAST LIGHT).', cores: 900, test: (m) => m.bestEcho >= 20 },
  { id: 'endless', name: 'NIGHT WITHOUT END', desc: 'Clear one Endless Night depth.', cores: 500, test: (m) => m.endlessBest >= 1 },
  { id: 'wins_10', name: 'TEN DESCENTS', desc: 'Clear 10 descents.', cores: 150, test: (m) => m.wins >= 10 },
  { id: 'wins_25', name: 'QUARTER CENTURY', desc: 'Clear 25 descents.', cores: 250, test: (m) => m.wins >= 25 },
  { id: 'wins_50', name: 'FIFTY DESCENTS', desc: 'Clear 50 descents.', cores: 400, test: (m) => m.wins >= 50 },
  { id: 'wins_100', name: 'THE CENTURY', desc: 'Clear 100 descents.', cores: 800, test: (m) => m.wins >= 100 },
  { id: 'kills_500', name: "BUTCHER'S TALLY", desc: 'Kill 500 hostiles.', cores: 80, test: (m) => m.totalKills >= 500 },
  { id: 'kills_2500', name: 'CHOIR BREAKER', desc: 'Kill 2,500 hostiles.', cores: 200, test: (m) => m.totalKills >= 2500 },
  { id: 'kills_10000', name: 'TEN THOUSAND VOICES', desc: 'Kill 10,000 hostiles.', cores: 600, test: (m) => m.totalKills >= 10000 },
  { id: 'boss_25', name: "CANTOR'S BANE", desc: 'Defeat the Cantor 25 times.', cores: 300, test: (m) => m.bossKills >= 25 },
  { id: 'boss_100', name: 'SILENCE, REPEATED', desc: 'Defeat the Cantor 100 times.', cores: 700, test: (m) => m.bossKills >= 100 },
  { id: 'wins_250', name: 'THE UNENDING', desc: 'Clear 250 descents.', cores: 1200, test: (m) => m.wins >= 250 },
  { id: 'kills_25000', name: 'LEGION', desc: 'Kill 25,000 hostiles.', cores: 1000, test: (m) => m.totalKills >= 25000 },
  { id: 'boss_250', name: 'ENDLESS SILENCE', desc: 'Defeat the Cantor 250 times.', cores: 900, test: (m) => m.bossKills >= 250 },
  { id: 'relay_master', name: 'RELAY MASTER', desc: 'Buy every relay upgrade.', cores: 500, test: (m) => UPGRADES.every((u) => upgradeLevel(m, u.id) >= u.max) },
];

export function grantAchievements(meta: MetaState): AchievementDef[] {
  const unlocked: AchievementDef[] = [];
  for (const a of ACHIEVEMENTS) {
    if (meta.achievements.includes(a.id)) continue;
    if (!a.test(meta)) continue;
    meta.achievements.push(a.id);
    meta.cores += a.cores;
    meta.lifetimeCores += a.cores;
    unlocked.push(a);
  }
  return unlocked;
}

// ---------------------------------------------------------------------------- persistent meta state

export interface MetaState {
  v: number;
  cores: number;
  lifetimeCores: number;
  upgrades: Record<string, number>;
  unlockedEcho: number;
  achievements: string[];
  runs: number;
  wins: number;
  deaths: number;
  totalKills: number;
  bossKills: number;
  bestEcho: number;
  /** Deepest Endless Night depth cleared (echo = ECHO_MAX + endlessBest). */
  endlessBest: number;
  bestCores: number;
  fastestWin: number;
  playtime: number;
}

export function defaultMeta(): MetaState {
  const upgrades: Record<string, number> = {};
  for (const u of UPGRADES) upgrades[u.id] = 0;
  return {
    v: 1,
    cores: 0,
    lifetimeCores: 0,
    upgrades,
    unlockedEcho: 1,
    achievements: [],
    runs: 0,
    wins: 0,
    deaths: 0,
    totalKills: 0,
    bossKills: 0,
    bestEcho: 0,
    endlessBest: 0,
    bestCores: 0,
    fastestWin: 0,
    playtime: 0,
  };
}

function num(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(0, n);
}

/** Merge a raw saved object into a full, valid MetaState. Never throws. */
export function sanitizeMeta(raw: unknown): MetaState {
  const base = defaultMeta();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  base.cores = Math.floor(num(r.cores));
  base.lifetimeCores = Math.floor(num(r.lifetimeCores, base.cores));
  base.unlockedEcho = Math.max(1, Math.min(ECHO_MAX, Math.floor(num(r.unlockedEcho, 1)) || 1));
  if (Array.isArray(r.achievements)) {
    const valid = new Set(ACHIEVEMENTS.map((a) => a.id));
    base.achievements = Array.from(new Set(r.achievements.filter((x): x is string => typeof x === 'string' && valid.has(x))));
  }
  base.runs = Math.floor(num(r.runs));
  base.wins = Math.floor(num(r.wins));
  base.deaths = Math.floor(num(r.deaths));
  base.totalKills = Math.floor(num(r.totalKills));
  base.bossKills = Math.floor(num(r.bossKills));
  base.bestEcho = Math.max(0, Math.min(ECHO_MAX, Math.floor(num(r.bestEcho))));
  base.endlessBest = Math.min(1000, Math.floor(num(r.endlessBest)));
  base.bestCores = Math.floor(num(r.bestCores));
  base.fastestWin = num(r.fastestWin);
  base.playtime = num(r.playtime);
  base.unlockedEcho = Math.max(base.unlockedEcho, Math.min(ECHO_MAX, Math.max(1, base.bestEcho + 1)));
  const ups = (r.upgrades && typeof r.upgrades === 'object' ? r.upgrades : {}) as Record<string, unknown>;
  for (const u of UPGRADES) {
    base.upgrades[u.id] = Math.max(0, Math.min(u.max, Math.floor(num(ups[u.id]))));
  }
  return base;
}

export function loadMeta(): MetaState {
  try {
    if (typeof localStorage === 'undefined') return defaultMeta();
    const raw = localStorage.getItem(LN_SAVE_KEY);
    if (!raw) return defaultMeta();
    return sanitizeMeta(JSON.parse(raw));
  } catch {
    return defaultMeta();
  }
}

export function saveMeta(meta: MetaState): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(LN_SAVE_KEY, JSON.stringify(meta));
    return true;
  } catch {
    return false;
  }
}
