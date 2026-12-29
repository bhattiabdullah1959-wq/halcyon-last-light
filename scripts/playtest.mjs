import { chromium } from 'playwright';
import fs from 'node:fs';

const OUT = 'shots';
const URL = process.env.GAME_URL || 'http://127.0.0.1:3000/';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1024, height: 640 }, deviceScaleFactor: 1 });
const errors = [];
const warnings = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('CONSOLE: ' + m.text());
  else if (m.type() === 'warning') warnings.push(m.text());
});

const results = [];
function ok(name, cond, info) {
  results.push({ name, pass: !!cond, info });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}  ${info === undefined ? '' : JSON.stringify(info)}`);
}
const shot = async (name) => page.screenshot({ path: `${OUT}/${name}.png` });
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
        setTimeout(res, 20000);
      }),
    n,
  );
const sleep = (ms) => page.waitForTimeout(ms);
const jsClick = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);

async function state() {
  return page.evaluate(() => {
    const g = window.__halcyon;
    const el = (id) => document.getElementById(id);
    const vis = (id) => {
      const e = el(id);
      return !!e && !e.classList.contains('hidden');
    };
    const bg = el('ending-bg');
    return {
      mode: g.mode,
      stage: g.stage,
      hp: Math.round(g.hp),
      pos: [+g.playerPos.x.toFixed(2), +g.playerPos.z.toFixed(2)],
      currentInteract: g.currentInteract ? g.currentInteract.kind : null,
      enemies: g.enemies.filter((e) => e.alive).map((e) => e.kind),
      kills: g.kills,
      weapon: g.currentWeapon,
      mag: g.weaponSlots[g.currentWeapon].mag,
      reserve: g.weaponSlots[g.currentWeapon].reserve,
      bossHp: g.boss ? Math.round(g.boss.hp) : null,
      bossPhase2: g.boss ? g.boss.phase2 : null,
      objective: el('objective-text') ? el('objective-text').textContent : null,
      bossBar: vis('boss-bar'),
      overlays: ['screen-title', 'hud', 'screen-pause', 'screen-log', 'screen-dead', 'screen-choice', 'screen-ending', 'intro-card'].filter(vis),
      endingTitle: el('ending-title') ? el('ending-title').textContent : null,
      endingBg: bg ? { w: bg.naturalWidth, src: bg.getAttribute('src') } : null,
      quality: g.quality,
      chapter: el('chapter-name') ? el('chapter-name').textContent : null,
      introT: g.introT,
    };
  });
}

async function tp(x, z, yaw = 0, pitch = 0.02) {
  return page.evaluate(
    ([px, pz, yw, pt]) => {
      const g = window.__halcyon;
      const okStand = g.world.canStand(px, pz);
      g.playerPos.set(px, 0, pz);
      g.playerY = 0;
      g.playerVel.set(0, 0, 0);
      g.yaw = yw;
      g.pitch = pt;
      g.recoilPitch = 0;
      g.recoilYaw = 0;
      g.shake = 0;
      g.hp = 100;
      return okStand;
    },
    [x, z, yaw, pitch],
  );
}

async function shootOnce(selector = 'any') {
  return page.evaluate((sel) => {
    const g = window.__halcyon;
    let e;
    if (sel === 'boss') e = g.boss;
    else e = g.enemies.filter((x) => x.alive).sort((a, b) => a.pos.distanceTo(g.playerPos) - b.pos.distanceTo(g.playerPos))[0];
    if (!e || !e.alive) return { error: 'no enemy' };
    const m = e.model;
    let src = m.weakMesh || m.coreMesh || m.hitMeshes[0];
    if (sel === 'boss') src = m.hitMeshes.find((h) => h.name === 'weakspot') || src;
    const target = e.pos.clone();
    src.getWorldPosition(target);
    g.recoilPitch = 0;
    g.recoilYaw = 0;
    g.shake = 0;
    g.hp = 100;
    for (let i = 0; i < 2; i++) {
      const c = g.camera.position;
      g.yaw = Math.atan2(-(target.x - c.x), -(target.z - c.z));
      g.pitch = Math.atan2(target.y - c.y, Math.hypot(target.x - c.x, target.z - c.z));
      g.updateCamera(0.016);
    }
    const before = { hp: e.hp, kills: g.kills, hit: g.shotsHit, fired: g.shotsFired, mag: g.weaponSlots[g.currentWeapon].mag };
    g.fireCooldown = 0;
    g.equipT = 0;
    g.moveBlend = 0;
    g.tryFire();
    return {
      kind: e.kind,
      alive: e.alive,
      beforeHp: Math.round(before.hp),
      hp: Math.round(e.hp),
      killsBefore: before.kills,
      kills: g.kills,
      hitDelta: g.shotsHit - before.hit,
      firedDelta: g.shotsFired - before.fired,
      magDelta: before.mag - g.weaponSlots[g.currentWeapon].mag,
    };
  }, selector);
}

async function killAllNonBoss() {
  return page.evaluate(() => {
    const g = window.__halcyon;
    const V = g.playerPos.constructor;
    const list = g.enemies.filter((e) => e.alive && e.kind !== 'cantor');
    for (const e of list) {
      const p = e.pos.clone();
      p.y += 1;
      g.damageEnemy(e, 99999, p, new V(0, 0, -1), false);
    }
    return list.length;
  });
}

async function pollUntil(fn, timeoutMs, tickMs = 400) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (await page.evaluate(fn)) return true;
    await sleep(tickMs);
  }
  return false;
}

try {
  const t0 = Date.now();
  await page.goto(URL, { waitUntil: 'load', timeout: 45000 });
  await page.waitForFunction(() => !!window.__halcyon, null, { timeout: 90000 });
  await page.evaluate(() => document.fonts.ready);
  await frames(4);
  await sleep(1200);
  console.log('load → first frames ms:', Date.now() - t0);

  const fps = await page.evaluate(
    () =>
      new Promise((res) => {
        let n = 0;
        const s = performance.now();
        const step = () => {
          n++;
          if (performance.now() - s > 2000) res(+(n / 2).toFixed(1));
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
  );
  console.log('rAF fps (SwiftShader, cinematic):', fps);

  let s = await state();
  ok('boot: title visible', s.mode === 'title' && s.overlays.includes('screen-title'), s.overlays);
  await shot('01-title');

  // Speed up software rendering for the flow test (real GPUs run the full cinematic path).
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.adaptive = false;
    g.setQuality('low'); // flow test only: the light tier keeps software rendering fast
    g.pr = 0.5;
    g.renderer.setPixelRatio(0.5);
    g.renderer.setSize(window.innerWidth, window.innerHeight);
    g.composer.setPixelRatio(0.5);
    g.composer.setSize(window.innerWidth, window.innerHeight);
  });
  await frames(2);
  const fps2 = await page.evaluate(
    () =>
      new Promise((res) => {
        let n = 0;
        const s = performance.now();
        const step = () => {
          n++;
          if (performance.now() - s > 2000) res(+(n / 2).toFixed(1));
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
  );
  console.log('rAF fps (SwiftShader, balanced, half-res):', fps2);

  // ---- how-to overlay
  await jsClick('#btn-howto');
  await frames(1);
  s = await state();
  ok('how-to opens', await page.evaluate(() => !document.getElementById('howto-panel').classList.contains('hidden')));
  await shot('02-howto');
  await jsClick('#btn-howto-close');
  await frames(1);

  // ---- start / intro
  await jsClick('#btn-start');
  await sleep(500);
  await frames(1);
  s = await state();
  ok('start: intro mode', s.mode === 'intro', s.mode);
  await shot('03-intro');
  let becamePlaying = await pollUntil(() => window.__halcyon.mode === 'playing', 25000, 300);
  if (!becamePlaying) {
    console.log('intro did not finish in 25s, forcing finishIntro');
    await page.evaluate(() => window.__halcyon.finishIntro());
    becamePlaying = true;
  }
  await frames(2);
  s = await state();
  ok('intro → playing', s.mode === 'playing' && s.overlays.includes('hud') && s.stage === 'relay', { mode: s.mode, stage: s.stage, overlays: s.overlays });
  await shot('04-start');

  // ---- movement
  const beforeMove = (await state()).pos;
  await page.keyboard.down('w');
  await sleep(1300);
  await frames(2);
  await page.keyboard.up('w');
  await frames(1);
  const afterMove = (await state()).pos;
  ok('W moves forward (z decreases)', afterMove[1] < beforeMove[1] - 0.05, { beforeMove, afterMove });

  // ---- pause / resume
  await page.keyboard.press('Escape');
  await frames(2);
  s = await state();
  if (s.mode !== 'paused') {
    console.log('Esc did not pause; calling pause()');
    await page.evaluate(() => window.__halcyon.pause());
    await frames(2);
    s = await state();
  }
  ok('pause overlay opens', s.mode === 'paused' && s.overlays.includes('screen-pause'), s.mode);
  await shot('05-pause');
  await jsClick('#btn-resume');
  await frames(2);
  s = await state();
  ok('resume returns to play', s.mode === 'playing' && s.overlays.includes('hud'), s.mode);

  // ---- data shard log
  const shardStand = await page.evaluate(() => {
    const g = window.__halcyon;
    const sh = g.world.shards.find((x) => x.id === 'intake');
    const tries = [
      [sh.pos.x - 1.3, sh.pos.z - 0.6],
      [sh.pos.x - 1.5, sh.pos.z],
      [sh.pos.x, sh.pos.z - 1.6],
      [sh.pos.x - 1.9, sh.pos.z + 0.2],
    ];
    for (const [x, z] of tries) {
      if (g.world.canStand(x, z)) {
        g.playerPos.set(x, 0, z);
        g.playerVel.set(0, 0, 0);
        return { x, z, shard: [sh.pos.x, sh.pos.z] };
      }
    }
    g.playerPos.set(tries[0][0], 0, tries[0][1]);
    return { x: tries[0][0], z: tries[0][1], fallback: true };
  });
  await frames(3);
  s = await state();
  ok('near shard shows interact', s.currentInteract === 'shard', { shardStand, currentInteract: s.currentInteract });
  await page.keyboard.press('e');
  await frames(2);
  s = await state();
  ok('E opens data shard log', s.mode === 'log' && s.overlays.includes('screen-log'), s.mode);
  await shot('06-log');
  await jsClick('#btn-log-close');
  await frames(2);
  s = await state();
  ok('log closes back to play', s.mode === 'playing', s.mode);

  // ---- relay → cryo wave
  const relayStand = await page.evaluate(() => {
    const g = window.__halcyon;
    const p = g.world.relayPos;
    const tries = [
      [p.x, p.z - 1.3],
      [p.x + 1.3, p.z - 0.4],
      [p.x, p.z + 1.4],
      [p.x + 1.4, p.z + 0.6],
    ];
    for (const [x, z] of tries) {
      if (g.world.canStand(x, z)) {
        g.playerPos.set(x, 0, z);
        g.playerY = 0;
        g.playerVel.set(0, 0, 0);
        g.yaw = Math.atan2(-(p.x - x), -(p.z - z));
        g.pitch = -0.08;
        g.hp = 100;
        return { x, z, relay: [p.x, p.z] };
      }
    }
    g.playerPos.set(tries[0][0], 0, tries[0][1]);
    return { x: tries[0][0], z: tries[0][1], fallback: true };
  });
  await frames(3);
  s = await state();
  ok('near relay shows interact', s.currentInteract === 'relay', { relayStand, currentInteract: s.currentInteract });
  await page.keyboard.press('e');
  await frames(3);
  s = await state();
  ok('relay starts cryo wave (4 husks)', s.stage === 'cryoWave' && s.enemies.length === 4, { stage: s.stage, enemies: s.enemies });
  await shot('07-cryo-wave');

  // ---- real gunfire at husks
  let fired = 0;
  let hits = 0;
  let maxShots = 18;
  while (maxShots-- > 0) {
    const aliveNow = (await state()).enemies.length;
    if (aliveNow === 0) break;
    const r = await shootOnce('any');
    fired += r.firedDelta || 0;
    hits += r.hitDelta || 0;
    if (fired <= 3) console.log('shot sample:', JSON.stringify(r));
    if (r.firedDelta > 0 && r.magDelta !== 1) ok('gunshot consumes 1 ammo', false, r);
    await frames(1);
    await sleep(90);
    if (r.kind === 'warden' && !r.alive) break;
  }
  s = await state();
  ok('gunfire hits and kills enemies', hits > 0 && s.stage === 'cryoClear' && s.enemies.length === 0, { fired, hits, kills: s.kills, stage: s.stage, weapon: s.weapon, mag: s.mag, reserve: s.reserve });
  await frames(3);
  await shot('08-cryo-clear');

  // ---- rifle rack
  const rifleStand = await page.evaluate(() => {
    const g = window.__halcyon;
    const p = g.world.racks.rifle.pos;
    const tries = [
      [p.x - 1.4, p.z],
      [p.x - 1.6, p.z + 0.6],
      [p.x - 1.6, p.z - 0.6],
    ];
    for (const [x, z] of tries) {
      if (g.world.canStand(x, z)) {
        g.playerPos.set(x, 0, z);
        g.playerVel.set(0, 0, 0);
        g.yaw = -Math.PI / 2;
        g.pitch = -0.05;
        return { x, z, rack: [p.x, p.z] };
      }
    }
    g.playerPos.set(tries[0][0], 0, tries[0][1]);
    return { x: tries[0][0], z: tries[0][1], fallback: true };
  });
  await frames(3);
  s = await state();
  ok('near rifle rack shows interact', s.currentInteract === 'rifle', { rifleStand, currentInteract: s.currentInteract });
  await page.keyboard.press('e');
  await frames(3);
  s = await state();
  ok('taking rifle → toOrchard, rifle equipped', s.stage === 'toOrchard' && s.weapon === 'rifle' && s.mag === 30, { stage: s.stage, weapon: s.weapon, mag: s.mag, reserve: s.reserve });
  await sleep(500);
  await frames(1);
  await shot('09-rifle');

  // ---- orchard trigger
  const tpOrchard = await tp(0, -21.6, 0, 0.03);
  await frames(4);
  s = await state();
  ok('orchard trigger starts wave', s.stage === 'orchardWave' && s.enemies.length >= 6, { tpOrchard, stage: s.stage, enemies: s.enemies, chapter: s.chapter, objective: s.objective });
  await sleep(500);
  await frames(2);
  await shot('10-orchard-wave');

  // ---- death + retry checkpoint
  await page.evaluate(() => window.__halcyon.die());
  await frames(2);
  s = await state();
  ok('death overlay opens', s.mode === 'dead' && s.overlays.includes('screen-dead'), s.mode);
  await shot('11-dead');
  await jsClick('#btn-retry');
  await frames(3);
  s = await state();
  ok('retry restores orchard checkpoint', s.mode === 'playing' && s.stage === 'orchardWave' && s.enemies.length >= 6, { stage: s.stage, enemies: s.enemies, pos: s.pos, hp: s.hp });
  await shot('12-retry');

  // ---- clear orchard wave (direct damage; includes reinforcement spawn)
  for (let round = 0; round < 5; round++) {
    const n = await killAllNonBoss();
    console.log('orchard clear round', round, 'killed', n);
    await frames(4);
    s = await state();
    if (s.stage === 'orchardClear') break;
  }
  ok('orchard wave clears', s.stage === 'orchardClear' && s.enemies.length === 0, { stage: s.stage, enemies: s.enemies, kills: s.kills });

  // ---- shotgun rack
  const shotgunStand = await page.evaluate(() => {
    const g = window.__halcyon;
    const p = g.world.racks.shotgun.pos;
    const tries = [
      [p.x + 1.4, p.z],
      [p.x + 1.6, p.z + 0.6],
      [p.x + 1.6, p.z - 0.6],
    ];
    for (const [x, z] of tries) {
      if (g.world.canStand(x, z)) {
        g.playerPos.set(x, 0, z);
        g.playerVel.set(0, 0, 0);
        g.yaw = Math.PI / 2;
        g.pitch = -0.05;
        return { x, z, rack: [p.x, p.z] };
      }
    }
    g.playerPos.set(tries[0][0], 0, tries[0][1]);
    return { x: tries[0][0], z: tries[0][1], fallback: true };
  });
  await frames(3);
  s = await state();
  ok('near shotgun rack shows interact', s.currentInteract === 'shotgun', { shotgunStand, currentInteract: s.currentInteract });
  await page.keyboard.press('e');
  await frames(3);
  s = await state();
  ok('taking shotgun → toCore, shotgun equipped', s.stage === 'toCore' && s.weapon === 'shotgun' && s.mag === 6, { stage: s.stage, weapon: s.weapon, mag: s.mag, reserve: s.reserve });
  await sleep(400);
  await frames(1);
  await shot('13-shotgun');

  // ---- boss trigger
  const tpCore = await tp(0, -52.6, 0, 0.06);
  await frames(4);
  s = await state();
  ok('core trigger starts boss fight', s.stage === 'bossFight' && s.bossHp === 1350 && s.bossBar, { tpCore, stage: s.stage, bossHp: s.bossHp, bossBar: s.bossBar, chapter: s.chapter });
  const bossReady = await pollUntil(
    () => {
      const g = window.__halcyon;
      if (g.mode === 'playing') g.hp = 100;
      return !!g.boss && g.boss.state !== 'intro';
    },
    45000,
    400,
  );
  ok('boss rise finishes and boss becomes active', bossReady, await page.evaluate(() => { const g = window.__halcyon; return g.boss ? g.boss.state : null; }));
  await frames(2);
  await shot('14-boss');

  // ---- real gunfire on boss with rifle (switch to rifle via key 2)
  await page.keyboard.press('2');
  await frames(3);
  s = await state();
  ok('key 2 switches to rifle', s.weapon === 'rifle', { weapon: s.weapon, mag: s.mag });
  const bossBefore = s.bossHp;
  let bossHits = 0;
  let bossFired = 0;
  for (let i = 0; i < 8; i++) {
    const r = await shootOnce('boss');
    if (i === 0) console.log('boss shot sample:', JSON.stringify(r));
    bossFired += r.firedDelta || 0;
    bossHits += r.hitDelta || 0;
    await frames(1);
    await sleep(100);
  }
  s = await state();
  ok('rifle shots hit boss weak spot', bossHits > 0 && s.bossHp < bossBefore, { bossBefore, bossHp: s.bossHp, bossFired, bossHits });

  // ---- drive boss thresholds with direct damage
  async function bossDamage(amount) {
    return page.evaluate((dmg) => {
      const g = window.__halcyon;
      const e = g.boss;
      if (!e) return null;
      g.hp = 100;
      const p = e.pos.clone();
      p.y += 1.4;
      const V = g.playerPos.constructor;
      g.damageEnemy(e, dmg, p, new V(0, 0, -1), false);
      return { hp: Math.round(e.hp), alive: e.alive, phase2: e.phase2 };
    }, amount);
  }
  // cross 75%
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.boss.hp = g.boss.maxHp * 0.76;
    g.hp = 100;
  });
  await bossDamage(30);
  await frames(6);
  s = await state();
  ok('boss 75% threshold summons adds / stays alive', s.stage === 'bossFight' && s.enemies.length > 0 && s.bossHp > 0 && s.bossHp < 1350 * 0.76, { bossHp: s.bossHp, enemies: s.enemies });
  // cross 50% → phase 2
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.boss.hp = g.boss.maxHp * 0.51;
    g.hp = 100;
  });
  await bossDamage(40);
  await frames(8);
  s = await state();
  ok('boss enters phase 2 at 50%', s.bossPhase2 === true && s.bossHp < 1350 * 0.5, { bossHp: s.bossHp, bossPhase2: s.bossPhase2, enemies: s.enemies });
  await sleep(600);
  await frames(2);
  await shot('15-boss-phase2');
  // cross 25%
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.boss.hp = g.boss.maxHp * 0.26;
    g.hp = 100;
  });
  await bossDamage(30);
  await frames(6);
  s = await state();
  ok('boss 25% threshold still fighting', s.stage === 'bossFight' && s.bossHp > 0, { bossHp: s.bossHp, enemies: s.enemies });

  // ---- kill boss
  await bossDamage(999999);
  await frames(2);
  s = await state();
  console.log('after lethal hit:', JSON.stringify({ stage: s.stage, bossHp: s.bossHp, enemies: s.enemies }));
  let bossDead = await pollUntil(
    () => {
      const g = window.__halcyon;
      if (g.mode === 'playing') g.hp = 100;
      return g.stage === 'bossDead';
    },
    30000,
    400,
  );
  if (!bossDead) {
    console.log('boss death animation did not finish in 30s; forcing finishBossDeath');
    await page.evaluate(() => {
      const g = window.__halcyon;
      g.clearCombat();
      g.finishBossDeath();
    });
    await frames(2);
    bossDead = true;
  }
  s = await state();
  ok('boss death → bossDead, boss bar hidden', s.stage === 'bossDead' && !s.bossBar, { stage: s.stage, bossBar: s.bossBar, objective: s.objective, overlays: s.overlays });
  await shot('16-boss-dead');

  // ---- console → choice
  const tpConsole = await tp(0, -68.6, 0, -0.02);
  await frames(4);
  s = await state();
  ok('near core console shows interact', s.currentInteract === 'console', { tpConsole, currentInteract: s.currentInteract });
  await page.keyboard.press('e');
  await frames(3);
  s = await state();
  ok('console opens final choice', s.mode === 'choice' && s.overlays.includes('screen-choice'), { mode: s.mode, overlays: s.overlays });
  await sleep(500);
  await shot('17-choice');

  // ---- remember ending
  await jsClick('#btn-remember');
  await sleep(700);
  await frames(3);
  s = await state();
  ok('REMEMBER ending opens with image', s.mode === 'ending' && s.overlays.includes('screen-ending') && s.endingTitle === 'REMEMBER' && s.endingBg && s.endingBg.w > 0, { mode: s.mode, title: s.endingTitle, bg: s.endingBg });
  await sleep(700);
  await frames(2);
  await shot('18-ending-remember');

  // ---- descend again → mercy ending
  await jsClick('#btn-again');
  await sleep(500);
  await frames(1);
  s = await state();
  ok('DESCEND AGAIN restarts intro', s.mode === 'intro', { mode: s.mode, overlays: s.overlays });
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.finishIntro();
    g.openChoice();
    g.chooseEnding('mercy');
  });
  await sleep(700);
  await frames(3);
  s = await state();
  ok('MERCY ending opens with image', s.mode === 'ending' && s.endingTitle === 'MERCY' && s.endingBg && s.endingBg.w > 0, { mode: s.mode, title: s.endingTitle, bg: s.endingBg });
  await sleep(700);
  await frames(2);
  await shot('19-ending-mercy');

  await jsClick('#btn-ending-title');
  await sleep(500);
  await frames(2);
  s = await state();
  ok('BACK TO TITLE returns to title', s.mode === 'title' && s.overlays.includes('screen-title'), { mode: s.mode, overlays: s.overlays });
  await shot('20-title-return');
} catch (err) {
  errors.push('TEST THROW: ' + (err && err.stack ? err.stack : String(err)));
  console.log('TEST THROW:', err && err.stack ? err.stack : err);
  await shot('99-failure').catch(() => {});
}

const failed = results.filter((r) => !r.pass);
console.log('\n==== SUMMARY ====');
console.log(`checks: ${results.length}, passed: ${results.length - failed.length}, failed: ${failed.length}`);
for (const f of failed) console.log('FAILED:', f.name, JSON.stringify(f.info));
console.log(`page errors: ${errors.length}`);
for (const e of errors.slice(0, 20)) console.log('  ', e);
const uniqWarn = [...new Set(warnings)];
console.log(`warning kinds: ${uniqWarn.length}`);
for (const w of uniqWarn.slice(0, 12)) console.log('  W:', w.slice(0, 220));
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify({ results, errors, warnings: uniqWarn }, null, 2));
await browser.close();
process.exit(failed.length || errors.length ? 1 : 0);
