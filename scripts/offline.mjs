// Offline verification against `vite preview` (port 4173).
import { chromium } from 'playwright';
import fs from 'node:fs';

const URL = process.env.GAME_URL || 'http://127.0.0.1:4173/';
const OUT = 'shots/offline';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const context = await browser.newContext({ viewport: { width: 1024, height: 640 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
const failed = [];
const requests = [];
const external = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('CONSOLE: ' + m.text());
});
page.on('requestfailed', (r) => failed.push(r.url() + ' :: ' + (r.failure() ? r.failure().errorText : '')));
page.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith('data:') && !u.startsWith('blob:')) {
    requests.push(u);
    if (!u.startsWith(URL)) external.push(u);
  }
});
const frames = (n = 2) =>
  page.evaluate(
    (c) =>
      new Promise((res) => {
        let i = 0;
        const s = () => {
          if (++i >= c) res();
          else requestAnimationFrame(s);
        };
        requestAnimationFrame(s);
        setTimeout(res, 30000);
      }),
    n,
  );
const sleep = (ms) => page.waitForTimeout(ms);
const results = [];
let sw = { urls: [], count: 0 };
const ok = (name, cond, info) => {
  results.push({ name, pass: !!cond, info });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}  ${info === undefined ? '' : JSON.stringify(info)}`);
};

try {
  // ---- First (online to localhost) load installs the service worker.
  await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => !!window.__halcyon, null, { timeout: 40000 });
  await page.evaluate(() => document.fonts.ready);
  sw = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    for (let i = 0; i < 60; i++) {
      const keys = await caches.keys();
      if (keys.length) {
        const c = await caches.open(keys[0]);
        const reqs = await c.keys();
        if (reqs.length >= 40) {
          return { active: !!reg.active, scope: reg.scope, cache: keys[0], count: reqs.length, urls: reqs.map((r) => new URL(r.url).pathname) };
        }
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    return { error: 'cache not populated in time' };
  });
  ok('service worker active and precache populated', sw.active && sw.count >= 40, { scope: sw.scope, cache: sw.cache, count: sw.count });
  const precached = sw.urls || [];
  ok(
    'precache has index, app js, css, fonts, both ending images and icons',
    ['/index.html', '/endings/mercy.jpg', '/endings/remember.jpg', '/manifest.webmanifest', '/icons/icon-192.png'].every((u) => precached.includes(u)) &&
      precached.some((u) => u.endsWith('.js')) &&
      precached.some((u) => u.endsWith('.css')) &&
      precached.some((u) => u.endsWith('.woff2')),
    precached.filter((u) => /endings|manifest|icons|index\.html|\.js$|\.css$/.test(u)),
  );
  console.log('assets loaded from network on first visit:', requests.length, '| external requests:', external.length);
  ok('no external (non-localhost) requests', external.length === 0, external.slice(0, 5));

  // Give clients.claim() a moment, then go fully offline.
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => undefined);
  await sleep(500);
  await context.setOffline(true);
  console.log('network offline: true');

  await page.reload({ waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => !!window.__halcyon, null, { timeout: 40000 });
  await maybefonts();
  await frames(2);
  let st = await page.evaluate(() => ({ mode: window.__halcyon.mode, title: !document.getElementById('screen-title').classList.contains('hidden') }));
  ok('offline reload boots to title', st.mode === 'title' && st.title, st);
  await page.screenshot({ path: `${OUT}/offline-title.png` });

  // Play offline: start, skip intro timer for test speed, move, fire.
  await page.evaluate(() => document.getElementById('btn-start').click());
  await frames(1);
  await page.evaluate(() => window.__halcyon.finishIntro());
  await frames(2);
  st = await page.evaluate(() => {
    const g = window.__halcyon;
    return { mode: g.mode, stage: g.stage, hud: !document.getElementById('hud').classList.contains('hidden'), weapon: g.currentWeapon, mag: g.weaponSlots.pistol.mag };
  });
  ok('offline game starts in playing mode with HUD', st.mode === 'playing' && st.hud && st.weapon === 'pistol', st);
  const z0 = await page.evaluate(() => window.__halcyon.playerPos.z);
  await page.keyboard.down('w');
  await sleep(1200);
  await page.keyboard.up('w');
  await frames(1);
  const z1 = await page.evaluate(() => window.__halcyon.playerPos.z);
  ok('offline movement works', z1 < z0 - 0.03, { z0: +z0.toFixed(2), z1: +z1.toFixed(2) });
  const shotRes = await page.evaluate(() => {
    const g = window.__halcyon;
    g.fireCooldown = 0;
    g.tryFire();
    return { fired: g.shotsFired, mag: g.weaponSlots.pistol.mag, audio: !!g.audio.ctx };
  });
  ok('offline firing + audio context work', shotRes.fired === 1 && shotRes.mag === 11 && shotRes.audio, shotRes);

  const fetchOffline = await page.evaluate(async () => {
    const out = {};
    for (const u of ['./endings/mercy.jpg', './endings/remember.jpg', './manifest.webmanifest']) {
      try {
        const r = await fetch(u);
        out[u] = { ok: r.ok, status: r.status, type: r.type, bytes: (await r.arrayBuffer()).byteLength };
      } catch (e) {
        out[u] = { error: String(e) };
      }
    }
    out.controller = !!navigator.serviceWorker.controller;
    return out;
  });
  ok(
    'offline cached fetches (endings, manifest, sw) resolve',
    fetchOffline['./endings/mercy.jpg'].ok && fetchOffline['./endings/remember.jpg'].ok && fetchOffline['./manifest.webmanifest'].ok && fetchOffline.controller,
    fetchOffline,
  );
  await frames(1);
  await page.screenshot({ path: `${OUT}/offline-play.png` });

  // Show an ending image offline, too.
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.openChoice();
    g.chooseEnding('remember');
  });
  await sleep(900);
  await frames(2);
  st = await page.evaluate(() => {
    const i = document.getElementById('ending-bg');
    return { mode: window.__halcyon.mode, title: document.getElementById('ending-title').textContent, imgW: i.naturalWidth, imgOk: i.complete && i.naturalWidth > 0 };
  });
  ok('offline ending screen shows cached illustration', st.mode === 'ending' && st.imgOk, st);
  await page.screenshot({ path: `${OUT}/offline-ending.png` });

  const netAfterOffline = requests.length;
  console.log('requests total after offline steps:', netAfterOffline, '| failed requests:', failed.length);
  if (failed.length) console.log('failed:', failed.slice(0, 8));
} catch (err) {
  errors.push('TEST THROW: ' + (err && err.stack ? err.stack : String(err)));
  console.log('TEST THROW:', err && err.stack ? err.stack : err);
}

async function maybefonts() {
  await page.evaluate(() => document.fonts.ready).catch(() => undefined);
}

const failedChecks = results.filter((r) => !r.pass);
console.log('\n==== OFFLINE SUMMARY ====');
console.log(`checks: ${results.length}, passed: ${results.length - failedChecks.length}, failed: ${failedChecks.length}`);
for (const f of failedChecks) console.log('FAILED:', f.name, JSON.stringify(f.info));
console.log('page errors:', errors.length);
for (const e of errors.slice(0, 10)) console.log('  ', e);
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify({ results, errors, failedRequests: failed, external, cache: sw }, null, 2));
await browser.close();
process.exit(failedChecks.length || errors.length ? 1 : 0);
