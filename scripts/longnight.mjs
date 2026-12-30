// Automated check for THE LONG NIGHT (meta progression mode) on the dev server.
// Run: node scripts/longnight.mjs   (GAME_URL overrides the URL)
import { chromium } from 'playwright';
import fs from 'node:fs';

const URL = process.env.GAME_URL || 'http://127.0.0.1:3000/';
const OUT = 'shots/ln';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('CONSOLE: ' + m.text());
});

const results = [];
function ok(name, cond, info) {
  results.push({ name, pass: !!cond });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}  ${info === undefined ? '' : JSON.stringify(info)}`);
}
const sleep = (ms) => page.waitForTimeout(ms);
const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png` });
const jsClick = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
const ev = (fn, arg) => page.evaluate(fn, arg);
const frames = (n = 2) =>
  page.evaluate(
    (count) =>
      new Promise((res) => {
        let i = 0;
        const step = () => {
          if (++i >= count) res();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        setTimeout(res, 30000);
      }),
    n,
  );
async function waitFor(fn, timeout = 90000, label = '') {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await fn()) return true;
    await sleep(150);
  }
  console.log('TIMEOUT waiting for', label);
  return false;
}
async function lnState() {
  return ev(() => {
    const g = window.__halcyon;
    const el = (id) => document.getElementById(id);
    const vis = (id) => {
      const e = el(id);
      return !!e && !e.classList.contains('hidden');
    };
    return {
      mode: g.mode,
      stage: g.stage,
      longNight: g.longNight,
      hp: Math.round(g.hp),
      maxHp: g.maxHp,
      ln: g.ln ? JSON.parse(JSON.stringify({ echo: g.ln.echo, sector: g.ln.sector, wave: g.ln.wave, waveTotal: g.ln.waveTotal, wavesCleared: g.ln.wavesCleared, kills: g.ln.kills, boons: g.ln.boons, conditions: g.ln.conditions, bossDefeated: g.ln.bossDefeated })) : null,
      mods: JSON.parse(JSON.stringify(g.lnMods)),
      enemies: g.enemies.filter((e) => e.alive).map((e) => ({ kind: e.kind, hp: Math.round(e.hp), maxHp: Math.round(e.maxHp), state: e.state })),
      boss: g.boss ? { kind: g.boss.kind, hp: Math.round(g.boss.hp), maxHp: Math.round(g.boss.maxHp), state: g.boss.state } : null,
      weapon: g.currentWeapon,
      owned: Object.fromEntries(Object.entries(g.weaponSlots).map(([k, v]) => [k, v.owned])),
      slots: JSON.parse(JSON.stringify(g.weaponSlots)),
      kills: g.kills,
      meta: JSON.parse(JSON.stringify(g.meta)),
      relayEcho: g.relayEcho,
      relayConditions: [...g.relayConditions],
      boonOffers: [...g.boonOffers],
      objective: el('objective-text').textContent,
      lnLine: el('ln-line').textContent,
      overlays: ['screen-title', 'hud', 'screen-relay', 'screen-boon', 'screen-run-end', 'screen-pause', 'screen-dead', 'screen-ending'].filter(vis),
      runEndTitle: el('run-end-title').textContent,
      runEndLede: el('run-end-lede').textContent,
      runEndKicker: el('run-end-kicker').textContent,
      runEndLose: el('run-end-card').classList.contains('lose'),
      runEndStats: [...el('run-end-stats').children].map((c) => c.textContent),
      runEndUnlocks: [...el('run-end-unlocks').children].map((c) => c.textContent),
      relayCores: el('relay-cores').textContent,
      relayLede: el('relay-lede').textContent,
      relayStats: [...el('relay-stats').children].map((c) => c.textContent),
      relayUpgradeSummary: el('relay-upgrade-summary').textContent,
      relayEchoDetail: el('relay-echo-detail').textContent,
      relayCondRows: el('relay-conditions').children.length,
      runEndKey: el('run-end-key-text') ? el('run-end-key-text').textContent : null,
    };
  });
}
async function teleport(x, z) {
  return ev(
    ([px, pz]) => {
      const g = window.__halcyon;
      const stand = g.world.canStand(px, pz);
      g.playerPos.set(px, 0, pz);
      g.playerY = 0;
      g.playerVel.set(0, 0, 0);
      g.yaw = 0;
      g.pitch = 0.04;
      g.recoilPitch = 0;
      g.recoilYaw = 0;
      g.shake = 0;
      return stand;
    },
    [x, z],
  );
}
// Kill every living enemy through killEnemy (so kills, loot and LN counters run), then fast-forward the wave gap.
async function clearWave() {
  await ev(() => {
    const g = window.__halcyon;
    for (const e of [...g.enemies]) if (e.alive) g.killEnemy(e, e.pos.clone().setY(1.2));
  });
  await frames(2);
  await ev(() => {
    const g = window.__halcyon;
    if (g.lnGap > 0) g.lnGap = 0.001;
  });
  await frames(3);
}
async function waitTitle() {
  await waitFor(() => ev(() => !!window.__halcyon && window.__halcyon.mode === 'title'), 90000, 'title');
  await sleep(600);
}

await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => localStorage.removeItem('halcyon-long-night-v1'));
await page.reload({ waitUntil: 'domcontentloaded' });
await waitTitle();

// Half-res hack for SwiftShader speed (same as the campaign playtest)
await ev(() => {
  const g = window.__halcyon;
  g.adaptive = false;
  g.setQuality('low'); // flow test only: the light tier keeps software rendering fast
  g.pr = 0.5;
  g.renderer.setPixelRatio(0.5);
  g.renderer.setSize(innerWidth, innerHeight);
  g.composer.setPixelRatio(0.5);
  g.composer.setSize(innerWidth, innerHeight);
});

// ---------------------------------------------------------------- pure rules
const rules = await ev(async () => {
  const m = await import('/src/game/longnight.ts');
  const meta = m.defaultMeta();
  const glass = m.computeRunMods(meta, ['dmg', 'hp', 'leech', 'guard'], 1, ['glass']);
  const e10 = m.echoScaling(10);
  const noCores = m.computeRunReward({ echo: 1, conditions: [], kills: 0, wavesCleared: 0, bossDefeated: false }, 1);
  const withProspector = m.computeRunReward({ echo: 1, conditions: [], kills: 0, wavesCleared: 0, bossDefeated: false }, m.computeRunMods(meta, ['core'], 1, []).coresMul);
  const win1 = m.computeRunReward({ echo: 1, conditions: ['swift', 'frenzy'], kills: 30, wavesCleared: 4, bossDefeated: true }, 1);
  const bad = m.sanitizeMeta({ cores: 'x', unlockedEcho: 99, upgrades: { plating: 99, nope: 3 }, achievements: ['first_win', 'bogus', 'first_win'], wins: -5 });
  const buyMeta = m.defaultMeta();
  buyMeta.cores = 60;
  const buy1 = m.purchaseUpgrade(buyMeta, 'plating');
  const buy2 = m.purchaseUpgrade(buyMeta, 'plating');
  const achMeta = m.defaultMeta();
  achMeta.wins = 250;
  achMeta.totalKills = 25000;
  achMeta.bossKills = 250;
  achMeta.bestEcho = 20;
  achMeta.endlessBest = 1;
  for (const u of m.UPGRADES) achMeta.upgrades[u.id] = u.max;
  const firstUnlock = m.grantAchievements(achMeta).map((a) => a.id).sort();
  const secondUnlock = m.grantAchievements(achMeta).length;
  const deepMeta = m.defaultMeta();
  for (const u of m.UPGRADES) deepMeta.upgrades[u.id] = u.max;
  const deep = m.computeRunMods(deepMeta, ['crit', 'crit', 'regen', 'regen', 'slayer', 'slayer'], 1, ['titan', 'dark', 'blitz']);
  const e15 = m.echoScaling(15);
  const e21 = m.echoScaling(21);
  const unfMeta = m.defaultMeta();
  unfMeta.bestEcho = 20;
  unfMeta.unlockedEcho = 20;
  const endlessInfo = {
    lockedBefore: m.endlessUnlocked(m.defaultMeta()),
    unlocked: m.endlessUnlocked(unfMeta),
    next: m.endlessNext(unfMeta),
    clampedFar: m.clampRelayEcho(unfMeta, 99),
    clampedNamed: m.clampRelayEcho(m.defaultMeta(), 7),
    roman20: m.romanEcho(20),
    roman21: m.romanEcho(21),
    name21: m.echoName(21),
    name20: m.echoName(20),
    saved: m.sanitizeMeta({ endlessBest: 4 }).endlessBest,
  };
  const levels = m.UPGRADES.reduce((s, u) => s + u.max, 0);
  const conds = m.rollConditions(2);
  const boons = m.rollBoons(3);
  const costs = m.UPGRADES.reduce((s, u) => s + u.costs.reduce((a, b) => a + b, 0), 0);
  return {
    glassDmg: glass.dmgMul,
    glassTaken: glass.dmgTakenMul,
    glassHp: glass.hpBonus,
    glassLeech: glass.leech,
    e10,
    noCores: noCores.cores,
    withProspector: withProspector.cores,
    win1: win1.cores,
    bad: { cores: bad.cores, unlockedEcho: bad.unlockedEcho, plating: bad.upgrades.plating, ach: bad.achievements, wins: bad.wins },
    buy1,
    buy2,
    buyCores: buyMeta.cores,
    buyLvl: buyMeta.upgrades.plating,
    firstUnlock,
    firstUnlockCount: firstUnlock.length,
    secondUnlock,
    condsOk: conds.length === 2 && conds[0] !== conds[1] && conds.every((c) => m.CONDITIONS.some((d) => d.id === c)),
    boonsOk: boons.length === 3 && new Set(boons).size === 3,
    costs,
    levels,
    upgradeCount: m.UPGRADES.length,
    achievementCount: m.ACHIEVEMENTS.length,
    deep: { crit: deep.critChance, regen: deep.regen, heavy: deep.heavyMul, dark: deep.dark, armor: deep.dmgTakenMul, leech: deep.leech, hpMul: deep.enemyHpMul, speed: deep.enemySpeedMul },
    e15,
    e21,
    endlessInfo,
    condCount: m.CONDITIONS.length,
    boonCount: m.BOONS.length,
  };
});
ok('rules: glass + boons combine (dmg 1.25*1.15, taken 1.25*0.88)', Math.abs(rules.glassDmg - 1.4375) < 1e-9 && Math.abs(rules.glassTaken - 1.1) < 1e-9 && rules.glassHp === 20 && rules.glassLeech === 3, rules);
ok('rules: echo X scaling (hp x2.98, dmg x2.08, cores x3.7, +4 extra, 3 waves)', rules.e10.hp === 2.98 && Math.abs(rules.e10.dmg - 2.08) < 1e-9 && Math.abs(rules.e10.cores - 3.7) < 1e-9 && rules.e10.extra === 4 && rules.e10.waves === 3, rules.e10);
ok('rules: reward base 10, prospector +20% -> 12, win run with 2 conditions pays more', rules.noCores === 10 && rules.withProspector === 12 && rules.win1 > 150, { base: rules.noCores, prospector: rules.withProspector, win: rules.win1 });
ok('rules: sanitizeMeta clamps bad saves', rules.bad.cores === 0 && rules.bad.unlockedEcho === 20 && rules.bad.plating === 5 && rules.bad.ach.join() === 'first_win' && rules.bad.wins === 0, rules.bad);
ok('rules: purchaseUpgrade takes cores and stops when short', rules.buy1 === true && rules.buy2 === false && rules.buyCores === 0 && rules.buyLvl === 1, { buyCores: rules.buyCores, buyLvl: rules.buyLvl });
ok(
  'rules: all 19 milestones unlock once and pay cores',
  rules.firstUnlockCount === 19 && rules.secondUnlock === 0 && rules.firstUnlock.includes('wins_100') && rules.firstUnlock.includes('echo_10') && rules.firstUnlock.includes('echo_20') && rules.firstUnlock.includes('endless') && rules.firstUnlock.includes('wins_250') && rules.firstUnlock.includes('kills_25000') && rules.firstUnlock.includes('boss_250') && rules.firstUnlock.includes('relay_master'),
  rules.firstUnlock,
);
ok('rules: condition and boon rolls are distinct', rules.condsOk && rules.boonsOk);
ok('rules: 12 upgrade tracks, 51 levels, 8990 cores to max, 19 milestones, 10 conditions, 13 boons', rules.upgradeCount === 12 && rules.levels === 51 && rules.costs === 8990 && rules.achievementCount === 19 && rules.condCount === 10 && rules.boonCount === 13, { costs: rules.costs, levels: rules.levels });
ok(
  'rules: new upgrades and boons combine (crit, regen, siphon, armor, slayer + titan/dark/blitz)',
  Math.abs(rules.deep.crit - 0.32) < 1e-9 && Math.abs(rules.deep.regen - 2) < 1e-9 && Math.abs(rules.deep.heavy - 1.96) < 1e-9 && rules.deep.dark === true && Math.abs(rules.deep.armor - 0.88) < 1e-9 && Math.abs(rules.deep.leech - 4) < 1e-9 && Math.abs(rules.deep.hpMul - 0.9) < 1e-9 && Math.abs(rules.deep.speed - 1.4) < 1e-9,
  rules.deep,
);
ok('rules: Echo XV adds a fourth wave, Echo X stays at three waves', rules.e15.waves === 4 && rules.e10.waves === 3, { e15: rules.e15, e10: rules.e10 });
ok('rules: Endless scales without a cap (echo 21: hp x5.4, cores x7, 4 waves, +8 hostiles)', Math.abs(rules.e21.hp - 5.4) < 1e-9 && Math.abs(rules.e21.cores - 7) < 1e-9 && rules.e21.waves === 4 && rules.e21.extra === 8, rules.e21);
ok(
  'rules: Endless Night opens after Echo XX, clamps selection, uses depth names, saves depth',
  rules.endlessInfo.lockedBefore === false && rules.endlessInfo.unlocked === true && rules.endlessInfo.next === 21 && rules.endlessInfo.clampedFar === 21 && rules.endlessInfo.clampedNamed === 1 && rules.endlessInfo.roman20 === 'XX' && rules.endlessInfo.roman21 === '∞1' && rules.endlessInfo.name21 === 'ENDLESS ∞1' && rules.endlessInfo.name20 === 'LAST LIGHT' && rules.endlessInfo.saved === 4,
  rules.endlessInfo,
);

// ---------------------------------------------------------------- title + relay
let s = await lnState();
ok('title: starts in title mode with the ember button', s.mode === 'title' && s.overlays.join() === 'screen-title' && (await ev(() => document.querySelectorAll('.title-cta .btn').length)) === 3);
ok('title: prompt mentions The Long Night', (await ev(() => document.querySelector('.premise').textContent.length > 0 && document.body.textContent.includes('THE LONG NIGHT'))));
await shot('01-title');
await jsClick('#btn-longnight');
await frames(2);
s = await lnState();
const relayDom = await ev(() => ({
  echoBtns: document.querySelectorAll('#relay-echoes .echo-btn').length,
  echoEnabled: [...document.querySelectorAll('#relay-echoes .echo-btn')].filter((b) => !b.disabled).length,
  upgradeCards: document.querySelectorAll('#relay-upgrades .upgrade-card').length,
  achCount: document.querySelectorAll('#relay-achievements .achievement').length,
  achUnlocked: document.querySelectorAll('#relay-achievements .achievement.unlocked').length,
  stats: document.querySelectorAll('#relay-stats .relay-stat').length,
  descend: document.getElementById('btn-descend').textContent,
  firstBuyDisabled: document.querySelector('#relay-upgrades .upgrade-buy').disabled,
  lede: document.getElementById('relay-lede').textContent,
}));
ok('relay: opens from title with 20 echoes (1 unlocked, no Endless button yet), 12 upgrades, 19 milestones, 2 conditions', s.mode === 'relay' && s.overlays.includes('screen-relay') && relayDom.echoBtns === 20 && relayDom.echoEnabled === 1 && relayDom.upgradeCards === 12 && relayDom.achCount === 19 && relayDom.achUnlocked === 0 && relayDom.stats === 8 && s.relayCondRows === 2 && relayDom.descend.includes('ECHO I') && relayDom.firstBuyDisabled === true, relayDom);
await shot('02-relay-fresh');

// Locked echo cannot be selected by clicking
await jsClick('[data-echo="2"]');
await frames(1);
s = await lnState();
ok('relay: locked Echo II cannot be selected', s.relayEcho === 1 && s.relayConditions.length === 2);

// Buy one upgrade
await ev(() => {
  const g = window.__halcyon;
  g.meta.cores = 200;
  g.renderRelay();
});
await jsClick('[data-upgrade="plating"]');
await frames(1);
s = await lnState();
const savedAfterBuy = await ev(() => JSON.parse(localStorage.getItem('halcyon-long-night-v1')));
ok('relay: buying REINFORCED PLATING I costs 60, saves to localStorage, updates summary', s.meta.upgrades.plating === 1 && s.meta.cores === 140 && savedAfterBuy.cores === 140 && savedAfterBuy.upgrades.plating === 1 && s.relayUpgradeSummary === '1 / 51 INSTALLED' && s.relayCores === '140', { cores: s.meta.cores, summary: s.relayUpgradeSummary });

// ---------------------------------------------------------------- run 1: Echo I full clear
await jsClick('#btn-descend');
await frames(3);
s = await lnState();
const firstHp = s.mods.enemyHpMul;
ok('descent: Echo I starts in playing mode, sector 1 wave 1/2, HUD on, title/relay hidden', s.mode === 'playing' && s.stage === 'lnCryo' && s.longNight && s.ln.echo === 1 && s.ln.sector === 1 && s.ln.wave === 1 && s.ln.waveTotal === 2 && s.overlays.join() === 'hud' && s.ln.conditions.length === 2, { stage: s.stage, wave: s.ln.wave, conditions: s.ln.conditions, overlays: s.overlays });
ok('descent: max vitals = 100 + plating (110), hp full, pistol only, shard chip hidden', s.maxHp === 110 && s.hp === 110 && s.owned.pistol && !s.owned.rifle && !s.owned.shotgun && s.weapon === 'pistol' && (await ev(() => document.getElementById('shard-chip').classList.contains('hidden'))));
ok('descent: cryo wave 1 has 4+ husks (plus conditions), scaled health, HUD line', s.enemies.filter((e) => e.kind === 'husk').length >= 4 && s.enemies.every((e) => e.maxHp === Math.round((e.kind === 'husk' ? 70 : 62) * firstHp)) && s.lnLine === 'DESCENT 1 · ECHO I · SECTOR 1/3 · WAVE 1/2', { enemies: s.enemies.length, line: s.lnLine, hpMul: firstHp });
await frames(2);
await shot('03-ln-cryo');

// Wave 1 -> wave 2 -> boon 1
await clearWave();
s = await lnState();
ok('cryo: wave 2 spawns after wave 1 clears', s.stage === 'lnCryo' && s.ln.wave === 2 && s.ln.wavesCleared === 1 && s.enemies.length >= 5, { wave: s.ln.wave, enemies: s.enemies.length, cleared: s.ln.wavesCleared });
await clearWave();
s = await lnState();
const boonDom = await ev(() => ({
  opts: document.querySelectorAll('#boon-options .boon-option').length,
  names: [...document.querySelectorAll('#boon-options .boon-name')].map((n) => n.textContent),
  lede: document.getElementById('boon-lede').textContent,
}));
ok('sector 1 clear: boon overlay opens, 3 offers, rifle granted and equipped', s.mode === 'boon' && s.stage === 'lnCryo' && s.overlays.includes('screen-boon') && boonDom.opts === 3 && new Set(boonDom.names).size === 3 && s.owned.rifle === true && s.weapon === 'rifle' && s.slots.rifle.mag === 30 && s.ln.wavesCleared === 2, { boons: boonDom.names, weapon: s.weapon, mag: s.slots.rifle.mag, mode: s.mode });
await shot('04-ln-boon');
const boon1 = s.boonOffers[0];
const modsBefore = s.mods;
await jsClick('#boon-options .boon-option');
await frames(3);
s = await lnState();
ok('boon: picked boon is stored and overlay closes back to play', s.mode === 'playing' && s.overlays.join() === 'hud' && s.ln.boons.length === 1 && s.ln.boons[0] === boon1 && (await ev(() => document.getElementById('screen-boon').classList.contains('hidden'))), { boon: s.ln.boons });
ok('boon: sector 2 begins in advance stage and the boon changed the run modifiers', s.stage === 'lnAdvance' && s.ln.sector === 2 && JSON.stringify(s.mods) !== JSON.stringify(modsBefore), { boon: boon1, dmg: s.mods.dmgMul, hpBonus: s.mods.hpBonus });

// ---------------------------------------------------------------- sector 2: The Orchard
const stand2 = await teleport(0, -21.5);
await frames(3);
s = await lnState();
ok('orchard: crossing the threshold starts sector 2 wave 1 with husks and wardens', stand2 && s.stage === 'lnOrchard' && s.ln.sector === 2 && s.ln.wave === 1 && s.ln.waveTotal === 2 && s.enemies.some((e) => e.kind === 'husk') && s.enemies.some((e) => e.kind === 'warden') && s.objective === 'Purge the Orchard', { enemies: s.enemies.length, stage: s.stage });
await clearWave();
await clearWave();
s = await lnState();
ok('sector 2 clear: second boon opens, shotgun granted and equipped', s.mode === 'boon' && s.owned.shotgun === true && s.weapon === 'shotgun' && s.slots.shotgun.mag === 6 && s.ln.boons.length === 1 && s.ln.wavesCleared === 4, { weapon: s.weapon, mode: s.mode });
const boon2 = s.boonOffers[1];
await page.keyboard.press('2');
await frames(3);
s = await lnState();
ok('boon: number key 2 picks the second offer, sector 3 advance', s.mode === 'playing' && s.ln.boons.length === 2 && s.ln.boons[1] === boon2 && s.stage === 'lnAdvance' && s.ln.sector === 3 && s.objective === 'Descend into the Choir Core', { boons: s.ln.boons, stage: s.stage });

// ---------------------------------------------------------------- sector 3: Cantor
const stand3 = await teleport(0, -52.5);
await frames(3);
s = await lnState();
const bossHpExpected = Math.round(1350 * s.mods.enemyHpMul * s.mods.heavyMul);
ok('core: boss fight starts, Cantor spawned with scaled health, boss bar visible', stand3 && s.stage === 'lnBoss' && s.boss && s.boss.kind === 'cantor' && s.boss.maxHp === bossHpExpected && s.ln.sector === 3 && s.lnLine.includes('CANTOR') && (await ev(() => !document.getElementById('boss-bar').classList.contains('hidden'))), { boss: s.boss, expected: bossHpExpected });
await shot('05-ln-cantor');
const introDone = await waitFor(() => ev(() => window.__halcyon.boss && window.__halcyon.boss.state !== 'intro'), 90000, 'cantor intro');
ok('core: Cantor finishes its intro', introDone);

const dmgMath = await ev(() => {
  const g = window.__halcyon;
  const b = g.boss;
  b.spawnT = 1;
  const pos = b.pos.clone().setY(1.5);
  const dir = { x: 0, y: 0, z: -1 };
  const before = b.hp;
  const r1 = g.damageEnemy(b, 100, pos, dir, false);
  const bodyDelta = before - b.hp;
  const mid = b.hp;
  const r2 = g.damageEnemy(b, 100, pos, dir, true);
  const weakDelta = mid - b.hp;
  return { r1, r2, bodyDelta, weakDelta, dmgMul: g.lnMods.dmgMul, weakMul: g.lnMods.weakMul, bossHp: Math.round(b.hp) };
});
ok('core: player damage scales with boons/echo/conditions, weak spot adds 1.65x', dmgMath.r1 === 'hit' && dmgMath.r2 === 'hit' && Math.abs(dmgMath.bodyDelta - 100 * dmgMath.dmgMul) < 1e-6 && Math.abs(dmgMath.weakDelta - 165 * dmgMath.dmgMul * dmgMath.weakMul) < 1e-6, dmgMath);

const hpBeforeBossKill = await ev(() => {
  const g = window.__halcyon;
  g.boss.hp = 5;
  g.damageEnemy(g.boss, 500, g.boss.pos.clone().setY(1.5), { x: 0, y: 0, z: -1 }, false);
  return g.boss ? g.boss.state : 'gone';
});
await frames(2);
await ev(() => {
  const g = window.__halcyon;
  if (g.boss && g.boss.state === 'dying') g.boss.deathT = 2.9;
});
const ended = await waitFor(() => ev(() => window.__halcyon.mode === 'runEnd'), 90000, 'run end after boss');
await frames(2);
s = await lnState();
const savedWin = await ev(() => JSON.parse(localStorage.getItem('halcyon-long-night-v1')));
// meta.cores = 140 left after the purchase + reward + 50 from the FIRST LIGHT milestone
const rewardCores = s.meta.bestCores;
ok('win: boss kill ends the descent with the run-end overlay', ended && hpBeforeBossKill === 'dying' && s.mode === 'runEnd' && s.overlays.includes('screen-run-end') && s.overlays.includes('hud') === false && s.ln.bossDefeated === true, { state: hpBeforeBossKill, overlays: s.overlays });
ok('win: title, stats and unlock lines are filled', s.runEndTitle === 'THE CHOIR IS QUIET' && s.runEndLose === false && s.runEndStats.length === 8 && s.runEndStats[0] === `+${rewardCores}CORES EARNED` && s.runEndUnlocks.some((u) => u.includes('ECHO UNLOCKED // ECHO II')) && s.runEndUnlocks.some((u) => u.includes('FIRST LIGHT')) && s.runEndUnlocks.some((u) => u.includes('NEW CORE RECORD')), { stats: s.runEndStats, unlocks: s.runEndUnlocks, rewardCores });
ok('win: meta saved (runs 1, wins 1, bossKills 1, unlockedEcho 2, bestEcho 1, playtime > 0)', s.meta.runs === 1 && s.meta.wins === 1 && s.meta.deaths === 0 && s.meta.bossKills === 1 && s.meta.unlockedEcho === 2 && s.meta.bestEcho === 1 && rewardCores > 100 && s.meta.cores === 140 + rewardCores + 50 && savedWin.cores === s.meta.cores && savedWin.bestCores === rewardCores && savedWin.unlockedEcho === 2 && savedWin.wins === 1 && savedWin.playtime > 0 && s.meta.playtime > 0 && s.meta.achievements.includes('first_win'), { cores: s.meta.cores, reward: rewardCores, saved: { runs: savedWin.runs, wins: savedWin.wins, unlockedEcho: savedWin.unlockedEcho } });
ok('win: next descent is pre-set to Echo II', s.relayEcho === 2);
await shot('06-ln-run-end-win');

// ---------------------------------------------------------------- run 2: Echo II, then die
await jsClick('#btn-run-relay');
await frames(2);
s = await lnState();
const echoDom = await ev(() => ({
  enabled: [...document.querySelectorAll('#relay-echoes .echo-btn')].filter((b) => !b.disabled).length,
  cleared: [...document.querySelectorAll('#relay-echoes .echo-btn.cleared')].length,
}));
await jsClick('[data-echo="2"]');
await frames(1);
s = await lnState();
ok('relay: Echo II unlocked after the clear, selected, details update', s.mode === 'relay' && s.overlays.includes('screen-relay') && echoDom.enabled === 2 && echoDom.cleared === 1 && s.relayEcho === 2 && s.relayEchoDetail.includes('+22%') && s.relayEchoDetail.includes('+12%') && s.relayEchoDetail.includes('×1.3'), { relayEcho: s.relayEcho, detail: s.relayEchoDetail });
await shot('07-relay-after-win');
await jsClick('#btn-descend');
await frames(3);
s = await lnState();
const expectHp2 = Math.round(70 * 1.22 * (s.ln.conditions.includes('hardened') ? 1.3 : 1) * (s.ln.conditions.includes('blitz') ? 0.9 : 1));
const firstHusk = s.enemies.find((e) => e.kind === 'husk');
ok('descent 2: Echo II runs with stronger enemies and 2 conditions', s.mode === 'playing' && s.ln.echo === 2 && s.lnLine.startsWith('DESCENT 2 · ECHO II · SECTOR 1/3') && firstHusk && firstHusk.maxHp === expectHp2 && Math.abs(s.mods.dmgTakenMul - 1.12 * (s.ln.conditions.includes('frenzy') ? 1.3 : 1) * (s.ln.conditions.includes('glass') ? 1.25 : 1)) < 1e-6, { conditions: s.ln.conditions, huskHp: firstHusk ? firstHusk.maxHp : null, expectHp2, dmgTaken: s.mods.dmgTakenMul });
const coresBeforeDeath = s.meta.cores;
await ev(() => {
  const g = window.__halcyon;
  g.damagePlayer(99999, g.playerPos.clone());
});
await frames(3);
s = await lnState();
const savedDeath = await ev(() => JSON.parse(localStorage.getItem('halcyon-long-night-v1')));
const lossReward = s.meta.cores - coresBeforeDeath;
ok('death: ends the descent with a loss screen, keeps earned cores, no echo unlock', s.mode === 'runEnd' && s.runEndTitle === 'YOU FELL' && s.runEndLose === true && s.lnLine !== '' && s.meta.deaths === 1 && s.meta.runs === 2 && s.meta.wins === 1 && s.meta.unlockedEcho === 2 && lossReward >= 13 && savedDeath.cores === s.meta.cores && savedDeath.deaths === 1 && s.runEndLede.includes('sector 1'), { reward: lossReward, meta: { runs: s.meta.runs, deaths: s.meta.deaths, cores: s.meta.cores }, lede: s.runEndLede });
await shot('08-ln-run-end-death');
await jsClick('#btn-run-title');
await frames(2);
s = await lnState();
ok('run end: TITLE button returns to title and clears the run state', s.mode === 'title' && s.overlays.join() === 'screen-title' && s.longNight === false && s.ln === null && s.maxHp === 100, { mode: s.mode, overlays: s.overlays });

// ---------------------------------------------------------------- persistence across reload
const coresSaved = s.meta.cores;
await page.reload({ waitUntil: 'domcontentloaded' });
await waitTitle();
await jsClick('#btn-longnight');
await frames(1);
const persisted = await ev(() => ({
  cores: document.getElementById('relay-cores').textContent,
  summary: document.getElementById('relay-upgrade-summary').textContent,
  enabled: [...document.querySelectorAll('#relay-echoes .echo-btn')].filter((b) => !b.disabled).length,
  platingPipsOn: document.querySelectorAll('[data-upgrade="plating"]')?.length >= 0 ? document.querySelector('.upgrade-card .upgrade-pips i.on') !== null : false,
  achUnlocked: document.querySelectorAll('#relay-achievements .achievement.unlocked').length,
  stats: [...document.querySelectorAll('#relay-stats .relay-stat')].map((n) => n.textContent),
  lede: document.getElementById('relay-lede').textContent,
  meta: JSON.parse(JSON.stringify(window.__halcyon.meta)),
}));
ok('persistence: cores, upgrade level, Echo II, stats and milestones survive a reload', persisted.cores === String(coresSaved) && persisted.summary === '1 / 51 INSTALLED' && persisted.enabled === 2 && persisted.platingPipsOn && persisted.achUnlocked === 1 && persisted.meta.upgrades.plating === 1 && persisted.meta.runs === 2 && persisted.meta.wins === 1 && persisted.meta.deaths === 1 && persisted.stats.includes('2DESCENTS') && persisted.stats.includes('1CLEARS') && persisted.stats.includes('1DEATHS') && persisted.lede.includes('Descent 3'), persisted);
await shot('09-relay-reloaded');
await jsClick('#btn-relay-close');
await frames(1);
s = await lnState();
ok('relay: CLOSE returns to title', s.mode === 'title' && s.overlays.join() === 'screen-title');

// ---------------------------------------------------------------- abandon from pause
await jsClick('#btn-longnight');
await frames(1);
await jsClick('#btn-descend');
await frames(2);
await page.keyboard.press('Escape');
await frames(1);
let paused = await ev(() => ({ mode: window.__halcyon.mode, pause: !document.getElementById('screen-pause').classList.contains('hidden') }));
await jsClick('#btn-pause-title');
await frames(2);
s = await lnState();
ok('pause: Escape pauses the descent, ABANDON RUN ends it as a walk-away with cores kept', paused.mode === 'paused' && paused.pause === true && s.mode === 'runEnd' && s.runEndTitle === 'YOU WALKED AWAY' && s.runEndLose === true && s.meta.deaths === 2 && s.meta.runs === 3 && s.meta.cores > coresSaved && s.runEndLede.includes('left the descent'), { paused, title: s.runEndTitle, meta: { runs: s.meta.runs, deaths: s.meta.deaths, cores: s.meta.cores } });

// Enter on the run-end overlay starts the next descent
const echoNext = s.relayEcho;
await page.keyboard.press('Enter');
await frames(3);
s = await lnState();
ok('run end: ENTER starts the next descent at the same Echo', s.mode === 'playing' && s.longNight === true && s.ln.echo === echoNext && s.stage === 'lnCryo', { echo: s.ln ? s.ln.echo : null, echoNext });
await ev(() => window.__halcyon.enterTitle());
await frames(2);

// ---------------------------------------------------------------- campaign is untouched
await jsClick('#btn-start');
await frames(2);
await ev(() => {
  const g = window.__halcyon;
  g.introT = 99;
});
await waitFor(() => ev(() => window.__halcyon.mode === 'playing'), 60000, 'campaign intro');
await frames(2);
const camp = await ev(() => {
  const g = window.__halcyon;
  return {
    mode: g.mode,
    stage: g.stage,
    longNight: g.longNight,
    ln: g.ln,
    hp: g.hp,
    maxHp: g.maxHp,
    objective: document.getElementById('objective-text').textContent,
    lnLineHidden: document.getElementById('ln-line').classList.contains('hidden'),
    shardChipHidden: document.getElementById('shard-chip').classList.contains('hidden'),
    meta: JSON.parse(JSON.stringify(g.meta)),
    overlays: ['screen-title', 'hud', 'screen-relay', 'screen-boon', 'screen-run-end'].filter((id) => !document.getElementById(id).classList.contains('hidden')),
  };
});
ok('campaign: WAKE UP still starts the normal campaign untouched (stage relay, 100 hp, shard chip, no LN line)', camp.mode === 'playing' && camp.stage === 'relay' && camp.longNight === false && camp.ln === null && camp.hp === 100 && camp.maxHp === 100 && camp.objective === 'Restore the Cryo Deck relay' && camp.lnLineHidden && !camp.shardChipHidden && camp.overlays.join() === 'hud', camp);
ok('campaign: opening the campaign does not change Long Night progress', camp.meta.runs === 3 && camp.meta.upgrades.plating === 1);
await frames(2);
await shot('10-campaign-still-works');

// ---------------------------------------------------------------- endless relay UI (in-memory only)
const endlessDom = await ev(() => {
  const g = window.__halcyon;
  g.meta.bestEcho = 20;
  g.meta.unlockedEcho = 20;
  g.meta.endlessBest = 0;
  g.renderRelay();
  const btns = [...document.querySelectorAll('#relay-echoes .echo-btn')];
  const last = btns[btns.length - 1];
  const out = {
    count: btns.length,
    lastEcho: last?.dataset.echo,
    lastName: last?.querySelector('.echo-name')?.textContent,
    lastNum: last?.querySelector('.echo-num')?.textContent,
    lastDisabled: last?.disabled,
    lastEndless: last?.classList.contains('endless'),
    cleared: btns.filter((b) => b.classList.contains('cleared')).length,
  };
  g.relayEcho = g.clampEcho(99);
  g.renderRelay();
  out.selected = g.relayEcho;
  out.detail = document.getElementById('relay-echo-detail').textContent;
  out.activeEcho = document.querySelector('#relay-echoes .echo-btn.active')?.dataset.echo;
  return out;
});
ok(
  'endless: after Echo XX the relay adds a 21st button and ECHO ∞1 ENDLESS NIGHT can be selected',
  endlessDom.count === 21 && endlessDom.lastEcho === '21' && endlessDom.lastName === 'ENDLESS ∞1' && endlessDom.lastNum === 'ECHO ∞1' && endlessDom.lastDisabled === false && endlessDom.lastEndless === true && endlessDom.cleared === 20 && endlessDom.selected === 21 && endlessDom.detail.includes('ENDLESS ∞1') && endlessDom.activeEcho === '21',
  endlessDom,
);

// ---------------------------------------------------------------- summary
console.log('\nPAGE ERRORS:', errors.length);
for (const e of errors) console.log('  ' + e);
const passed = results.filter((r) => r.pass).length;
const failed = results.filter((r) => !r.pass);
console.log(`\nLONGNIGHT_RESULT ${passed}/${results.length} passed, ${failed.length} failed, ${errors.length} page errors`);
for (const f of failed) console.log('  FAILED: ' + f.name);
await browser.close();
process.exit(failed.length === 0 && errors.length === 0 ? 0 : 1);
