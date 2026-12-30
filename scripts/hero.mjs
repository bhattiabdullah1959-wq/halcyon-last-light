// Full-resolution cinematic screenshots for visual review.
// Usage: node scripts/hero.mjs [outputDir]
import { chromium } from 'playwright';
import fs from 'node:fs';

const OUT = process.argv[2] || 'shots/hero';
const URL = process.env.GAME_URL || 'http://127.0.0.1:3000/';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('CONSOLE: ' + m.text());
});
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
        setTimeout(res, 90000);
      }),
    n,
  );
const sleep = (ms) => page.waitForTimeout(ms);
const shot = async (name) => {
  await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 180000 });
  console.log('shot', name);
};
const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);

try {
  await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => !!window.__halcyon, null, { timeout: 40000 });
  await page.evaluate((q) => {
    const g = window.__halcyon;
    g.adaptive = false;
    g.setQuality(q);
  }, process.env.Q || 'cinematic');
  await page.evaluate(() => document.fonts.ready);
  await frames(3);
  await sleep(1500);
  await shot('title');

  // Visual config panel (preset tiles + grouped controls)
  await click('#btn-settings');
  await frames(1);
  await sleep(500);
  await shot('settings');
  await click('#btn-settings-close');
  await frames(1);

  await click('#btn-start');
  await frames(1);
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.finishIntro();
  });
  await frames(3);
  await sleep(500);
  await shot('cryo');

  // Wet floor: look down at the Cryo Deck puddles with the mirror pass on
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.playerPos.set(1.6, 0, 0.2);
    g.playerY = 0;
    g.yaw = 0.55;
    g.pitch = -0.72;
    g.hp = 100;
    g.clearCombat();
  });
  await frames(5);
  await sleep(900);
  await shot('wet-floor');

  // Cryo ambush after relay
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.playerPos.set(-5.2, 0, -4.25);
    g.playerY = 0;
    g.yaw = 0.02;
    g.pitch = 0.0;
    g.hp = 100;
    g.activateRelay();
  });
  await frames(9);
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.hp = 100;
  });
  await shot('cryo-wave');

  // Orchard
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.weaponSlots.rifle.owned = true;
    g.weaponSlots.rifle.mag = 30;
    g.weaponSlots.rifle.reserve = 120;
    g.selectWeapon('rifle', true);
    g.stage = 'toOrchard';
    g.world.setGate('A', true);
    g.playerPos.set(0, 0, -21.6);
    g.playerY = 0;
    g.yaw = 0.03;
    g.pitch = -0.1;
    g.hp = 100;
    g.clearCombat();
    g.startOrchardWave(false);
  });
  await frames(7);
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.hp = 100;
  });
  await shot('orchard');

  // Orchard rain on the wet floor: closer to the puddles, looking down the hall
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.playerPos.set(1.0, 0, -25.2);
    g.playerY = 0;
    g.yaw = 0.04;
    g.pitch = -0.32;
    g.hp = 100;
  });
  await frames(4);
  await sleep(400);
  await shot('orchard-rain');

  // Boss
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.clearCombat();
    g.playerPos.set(0, 0, -52.6);
    g.playerY = 0;
    g.yaw = 0;
    g.pitch = 0.1;
    g.hp = 100;
    g.startBossFight(false);
    g.boss.state = 'idle';
    g.boss.stateT = 3;
    g.boss.cooldown = 0.4;
  });
  await frames(8);
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.hp = 100;
  });
  await shot('boss');

  // Choice + ending at full size
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.hp = 100;
    g.kills = 27;
    g.runTime = 742;
    g.shotsFired = 210;
    g.shotsHit = 118;
    g.collectedShards = new Set(['intake', 'garden']);
    g.openChoice();
  });
  await frames(3);
  await sleep(600);
  await shot('choice');
  await page.evaluate(() => window.__halcyon.chooseEnding('remember'));
  await frames(3);
  await sleep(1600);
  await shot('ending');
} catch (err) {
  console.log('HERO THROW:', err && err.stack ? err.stack : err);
}
console.log('errors:', errors.length);
for (const e of errors.slice(0, 10)) console.log(' ', e);
await browser.close();
