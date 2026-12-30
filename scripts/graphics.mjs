// Graphics tier checks: auto-detect, shadows, ink pass, decor, MSAA, dynamic
// resolution, persistence and screenshots of every tier.
// Usage: node scripts/graphics.mjs [outputDir]
import { chromium } from 'playwright';
import fs from 'node:fs';

const OUT = process.argv[2] || 'shots/graphics';
const URL = process.env.GAME_URL || 'http://127.0.0.1:3000/';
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
        setTimeout(res, 60000);
      }),
    n,
  );
const sleep = (ms) => page.waitForTimeout(ms);
const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
const shot = async (name) => {
  await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 120000 });
  console.log('shot', name);
};
const results = [];
const ok = (name, cond, info) => {
  results.push({ name, pass: !!cond });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}  ${info === undefined ? '' : JSON.stringify(info)}`);
};
const state = () =>
  page.evaluate(() => {
    const g = window.__halcyon;
    const w = g.world;
    return {
      q: g.quality,
      active: [...document.querySelectorAll('[data-quality].active')].map((b) => b.dataset.quality),
      buttons: [...document.querySelectorAll('[data-quality]')].map((b) => b.dataset.quality),
      saved: localStorage.getItem('halcyon-quality-v1'),
      pr: +g.pr.toFixed(3),
      canvasW: g.renderer.domElement.width,
      canvasH: g.renderer.domElement.height,
      shadowEnabled: g.renderer.shadowMap.enabled,
      shadowType: g.renderer.shadowMap.type,
      suitShadow: g.suitLight.castShadow,
      suitSize: g.suitLight.shadow.mapSize.x,
      suitRadius: g.suitLight.shadow.radius,
      heroShadow: w.heroSpot.castShadow,
      heroSize: w.heroSpot.shadow.mapSize.x,
      heroRadius: w.heroSpot.shadow.radius,
      heroPos: w.heroSpot.position.toArray().map((v) => +v.toFixed(2)),
      msaa: g.composerMsaa,
      ink: g.grade.uniforms.uInk.value,
      bloom: +g.bloom.strength.toFixed(3),
      decor: w.detailGroup.visible,
      beams: w.beamsGroup.visible,
      detailKids: w.detailGroup.children.length,
      beamKids: w.beamsGroup.children.length,
      lightsOn: w.pointLights.filter((p) => p.light.visible).length,
      lightsTotal: w.pointLights.length,
      dustOn: w.dust.filter((d) => d.points.visible).length,
      dustTotal: w.dust.length,
      reflFlag: !!(w.quality && w.quality.reflections),
      weatherFlag: !!(w.quality && w.quality.weather),
      reflOn: w.reflectors.filter((r) => r.mesh.visible).map((r) => r.zone),
      rainOn: w.rain ? w.rain.visible : false,
      embersOn: w.embers ? w.embers.visible : false,
      env: g.scene.environmentIntensity,
      exposure: g.renderer.toneMappingExposure,
      adaptive: g.adaptive,
      dynScale: +g.dynScale.toFixed(3),
      degraded: g.autoDegraded,
    };
  });
// Renderer work for two frames (shadow passes, bloom passes and scene included).
const frameInfo = () =>
  page.evaluate(
    () =>
      new Promise((res) => {
        const r = window.__halcyon.renderer;
        r.info.autoReset = false;
        r.info.reset();
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const out = { calls: r.info.render.calls, tris: r.info.render.triangles };
            r.info.autoReset = true;
            res(out);
          }),
        );
        setTimeout(() => res({ calls: -1, tris: -1 }), 60000);
      }),
  );

try {
  await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => !!window.__halcyon, null, { timeout: 60000 });
  await page.evaluate(() => localStorage.removeItem('halcyon-quality-v1'));
  await page.reload({ waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => !!window.__halcyon && window.__halcyon.mode === 'title', null, { timeout: 90000 });
  await page.evaluate(() => document.fonts.ready);
  await frames(2);
  await sleep(800);

  // ---------------------------------------------------------------- auto detect
  const gpu = await page.evaluate(async () => {
    const m = await import('/src/game/quality.ts');
    return m.readGpuInfo(window.__halcyon.renderer);
  });
  console.log('gpu:', JSON.stringify(gpu));
  ok('gpu: software renderer detected (SwiftShader here)', gpu.software, gpu.name);

  let s = await state();
  ok('three tiers in both button groups', ['low', 'balanced', 'cinematic'].every((q) => s.buttons.filter((b) => b === q).length === 2), s.buttons);
  ok('auto: first launch on a software GPU picks LOW (nothing saved yet)', s.q === 'low' && s.saved === null, { q: s.q, saved: s.saved });
  ok('low: LOW button is active in both button groups', s.active.length === 2 && s.active.every((a) => a === 'low'), s.active);
  ok('low: shadow maps are off', s.shadowEnabled === false && s.suitShadow === false && s.heroShadow === false, {
    enabled: s.shadowEnabled,
    suit: s.suitShadow,
    hero: s.heroShadow,
  });
  ok('low: no ink, no MSAA, lighter bloom', s.ink === 0 && s.msaa === 0 && s.bloom < 0.4 && s.heroRadius === 1, { ink: s.ink, msaa: s.msaa, bloom: s.bloom });
  ok('low: decor group and light beams hidden', s.decor === false && s.beams === false && s.detailKids > 40 && s.beamKids > 3, {
    detailKids: s.detailKids,
    beamKids: s.beamKids,
  });
  // Key lights: 2 cyan cryo fills, orchard main, heart light, core entrance.
  ok('low: accent lights off, key lights on', s.lightsOn === 5 && s.lightsTotal === 10, { on: s.lightsOn, total: s.lightsTotal });
  ok('low: dust hidden', s.dustOn === 0 && s.dustTotal > 0, { on: s.dustOn, total: s.dustTotal });
  ok('low: wet-floor pass and weather are off', s.reflFlag === false && s.weatherFlag === false && s.reflOn.length === 0 && s.rainOn === false && s.embersOn === false, { refl: s.reflFlag, weather: s.weatherFlag });
  ok('low: render scale 0.7 at dpr 1', Math.abs(s.pr - 0.7) < 0.02 && Math.abs(s.canvasW - 1280 * 0.7) <= 2, { pr: s.pr, w: s.canvasW, h: s.canvasH });
  ok('low: hero spotlight parked in Cryo', Math.abs(s.heroPos[1] - 9.0) < 0.05 && Math.abs(s.heroPos[2] + 0.4) < 0.05, s.heroPos);
  const lowInfo = await frameInfo();
  await shot('01-title-low');

  // ---------------------------------------------------------------- balanced
  await page.evaluate(() => {
    window.__halcyon.adaptive = false;
  });
  await click('[data-quality="balanced"]');
  await frames(2);
  await sleep(500);
  s = await state();
  ok('balanced: button click applies and saves the tier', s.q === 'balanced' && s.saved === 'balanced' && s.active[0] === 'balanced', { q: s.q, saved: s.saved });
  ok('balanced: PCF shadows at 1024 for suit and hero, radius 1.0', s.shadowEnabled && s.shadowType === 1 && s.suitShadow && s.heroShadow && s.suitSize === 1024 && s.heroSize === 1024 && s.suitRadius === 1 && s.heroRadius === 1, {
    type: s.shadowType,
    suit: s.suitSize,
    hero: s.heroSize,
    radius: [s.suitRadius, s.heroRadius],
  });
  ok('balanced: MSAA 2, light ink, decor on, key lights only (accent fills off)', s.msaa === 2 && Math.abs(s.ink - 0.45) < 0.001 && s.decor && s.beams && s.dustOn === s.dustTotal && s.lightsOn === 5 && s.lightsTotal === 10, {
    msaa: s.msaa,
    ink: s.ink,
    on: s.lightsOn,
    total: s.lightsTotal,
  });
  ok('balanced: render scale 1.0 at dpr 1', Math.abs(s.pr - 1) < 0.02 && Math.abs(s.canvasW - 1280) <= 2, { pr: s.pr, w: s.canvasW });
  ok('balanced: weather on, wet-floor pass off', s.weatherFlag === true && s.reflFlag === false && s.reflOn.length === 0, { weather: s.weatherFlag, refl: s.reflOn });
  await shot('02-title-balanced');

  // ---------------------------------------------------------------- cinematic
  await click('[data-quality="cinematic"]');
  await frames(2);
  await sleep(600);
  s = await state();
  ok('cinematic: PCF shadows at 2048 for suit and hero with soft radius 2.2', s.shadowEnabled && s.shadowType === 1 && s.suitShadow && s.heroShadow && s.suitSize === 2048 && s.heroSize === 2048 && s.suitRadius === 2.2 && s.heroRadius === 2.2, {
    type: s.shadowType,
    suit: s.suitSize,
    hero: s.heroSize,
    radius: [s.suitRadius, s.heroRadius],
  });
  ok('cinematic: MSAA 4, full ink, decor, beams, dust and all lights', s.msaa === 4 && s.ink === 0.9 && s.decor && s.beams && s.dustOn === s.dustTotal && s.lightsOn === s.lightsTotal, {
    msaa: s.msaa,
    ink: s.ink,
    dust: s.dustOn,
    on: s.lightsOn,
  });
  ok('cinematic: render scale 1.0 and saved', Math.abs(s.pr - 1) < 0.02 && s.saved === 'cinematic' && s.active[0] === 'cinematic', { pr: s.pr, saved: s.saved });
  ok('cinematic: wet-floor pass and weather on, only the Cryo reflector drawn on the title screen', s.reflFlag === true && s.weatherFlag === true && s.reflOn.join() === '0' && s.rainOn === false && s.embersOn === false, { refl: s.reflOn, weather: s.weatherFlag });
  const cineInfo = await frameInfo();
  console.log('render work (2 frames):', JSON.stringify({ low: lowInfo, cinematic: cineInfo }));
  ok('cinematic: more triangles submitted than low (shadow passes + decor)', cineInfo.tris > lowInfo.tris * 1.15, { low: lowInfo.tris, cinematic: cineInfo.tris });
  ok('low: fewer draw calls than cinematic', lowInfo.calls > 0 && lowInfo.calls < cineInfo.calls, { low: lowInfo.calls, cinematic: cineInfo.calls });
  await shot('03-title-cinematic');

  // ---------------------------------------------------------------- in-game views
  await click('#btn-start');
  await frames(1);
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.finishIntro();
    g.adaptive = false;
    g.setQuality('cinematic', false);
    g.playerPos.set(1.2, 0, 5.6);
    g.playerY = 0;
    g.yaw = 1.5;
    g.pitch = 0.3;
    g.hp = 100;
  });
  await frames(3);
  await sleep(400);
  await shot('04-cryo-cinematic');
  await page.evaluate(() => window.__halcyon.setQuality('balanced', false));
  await frames(2);
  await sleep(300);
  await shot('05-cryo-balanced');
  await page.evaluate(() => window.__halcyon.setQuality('low', false));
  await frames(2);
  await sleep(300);
  await shot('06-cryo-low');
  await page.evaluate(() => window.__halcyon.setQuality('cinematic', false));

  // Orchard (hero shadow moves here)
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
    g.pitch = -0.08;
    g.hp = 100;
    g.clearCombat();
    g.startOrchardWave(false);
  });
  await frames(5);
  await page.evaluate(() => {
    window.__halcyon.hp = 100;
  });
  await shot('07-orchard-cinematic');
  s = await state();
  ok('hero shadow spotlight moved to the Orchard', Math.abs(s.heroPos[1] - 9.55) < 0.05 && Math.abs(s.heroPos[2] + 29.2) < 0.05, s.heroPos);
  ok('orchard: rain falls and only the zone-1 reflector is drawn', s.rainOn === true && s.reflOn.join() === '1' && s.embersOn === false, { rain: s.rainOn, refl: s.reflOn });

  // Core
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.clearCombat();
    g.playerPos.set(0, 0, -52.6);
    g.playerY = 0;
    g.yaw = 0;
    g.pitch = 0.12;
    g.hp = 100;
    g.startBossFight(false);
    g.boss.state = 'idle';
    g.boss.stateT = 4;
    g.boss.cooldown = 0.4;
  });
  await frames(5);
  await page.evaluate(() => {
    window.__halcyon.hp = 100;
  });
  await shot('08-core-cinematic');
  s = await state();
  ok('hero shadow spotlight moved to the Core', Math.abs(s.heroPos[2] + 62.4) < 0.05 && s.heroSize === 2048, s.heroPos);
  ok('core: embers rise and only the zone-2 reflector is drawn', s.embersOn === true && s.reflOn.join() === '2' && s.rainOn === false, { embers: s.embersOn, refl: s.reflOn });
  await page.evaluate(() => window.__halcyon.setQuality('low', false));
  await frames(2);
  await sleep(300);
  await shot('09-core-low');

  // ---------------------------------------------------------------- dynamic resolution
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.setQuality('balanced', false);
    g.adaptive = true;
  });
  await frames(2);
  await sleep(300);
  const prStart = (await state()).pr;
  // Synthetic slow frames: 25 frames of 40 ms = one 1 s window (avg 40 ms > 30 ms budget).
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.adaptive = false; // stop the real loop from mixing real frame times into the window
  });
  const slowWindow = (ms) =>
    page.evaluate((frameMs) => {
      const g = window.__halcyon;
      g.adaptive = true;
      for (let i = 0; i < 25; i++) g.updateAdaptive(frameMs);
      g.adaptive = false;
      return { dynScale: +g.dynScale.toFixed(3), pr: +g.pr.toFixed(3), degraded: g.autoDegraded, ink: g.grade.uniforms.uInk.value, decor: g.world.detailGroup.visible, bloom: +g.bloom.strength.toFixed(3) };
    }, ms);
  const w1 = await slowWindow(0.04);
  ok('adaptive: one slow window lowers the render scale', w1.dynScale < 1 && w1.pr < prStart && Math.abs(w1.dynScale - 0.9) < 0.001, { prStart, ...w1 });
  for (let i = 0; i < 4; i++) await slowWindow(0.04);
  const w5 = await slowWindow(0.04);
  ok('adaptive: repeated slow windows reach the tier floor (0.55)', Math.abs(w5.dynScale - 0.55) < 0.001 && Math.abs(w5.pr - 0.55) < 0.01 && !w5.degraded, w5);
  await slowWindow(0.04);
  const w7 = await slowWindow(0.04);
  ok('adaptive: still slow at the floor turns off ink, bloom weight and decor', w7.degraded === true && w7.ink === 0 && w7.decor === false && w7.bloom < 0.25, w7);
  // 7 frames of 6 ms fill one window, so 21 calls = three fast windows.
  for (let i = 0; i < 20; i++) await slowWindow(0.006);
  const fast = await slowWindow(0.006);
  ok('adaptive: three fast windows restore effects and raise the scale', fast.degraded === false && fast.ink === 0.45 && fast.decor === true && fast.dynScale > 0.55, fast);
  const frozen = await page.evaluate(() => {
    const g = window.__halcyon;
    g.adaptive = false;
    const a = g.dynScale;
    const b = g.pr;
    for (let i = 0; i < 60; i++) g.updateAdaptive(0.05);
    return { before: +a.toFixed(3), after: +g.dynScale.toFixed(3), prSame: Math.abs(b - g.pr) < 1e-6 };
  });
  ok('adaptive: g.adaptive = false freezes the scale', frozen.before === frozen.after && frozen.prSame, frozen);

  // ---------------------------------------------------------------- custom settings panel
  await page.evaluate(() => {
    const g = window.__halcyon;
    g.clearCombat();
    g.stage = 'relay';
    g.playerPos.set(0, 0, 9.4);
    g.playerY = 0;
    g.hp = 100;
    g.objectiveMarker = null;
  });
  await click('[data-quality="balanced"]');
  await frames(2);
  await sleep(300);
  await click('#btn-settings');
  await frames(1);
  const open = await page.evaluate(() => ({
    open: window.__halcyon.settingsOpen,
    panel: !document.getElementById('settings-panel').classList.contains('hidden'),
    saved: localStorage.getItem('halcyon-settings-v1'),
    inkOut: document.getElementById('set-ink-out').textContent,
    shadowOn: document.getElementById('set-shadows').textContent,
    dynOn: document.getElementById('set-dyn').textContent,
  }));
  ok('settings: SETTINGS button opens the panel with AUTO values, nothing saved yet', open.open === true && open.panel === true && open.saved === null && open.inkOut === 'AUTO (45%)' && open.shadowOn === 'ON' && open.dynOn === 'ON', open);

  const setRange = (id, v) =>
    page.evaluate(([i, val]) => {
      const el = document.getElementById(i);
      el.value = String(val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, [id, v]);
  const setSelect = (id, v) =>
    page.evaluate(([i, val]) => {
      const el = document.getElementById(i);
      el.value = String(val);
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, [id, v]);
  const knob = (id) => page.evaluate((i) => document.getElementById(i).click(), id);
  const custom = () =>
    page.evaluate(() => {
      const g = window.__halcyon;
      return {
        c: JSON.parse(JSON.stringify(g.custom)),
        saved: JSON.parse(localStorage.getItem('halcyon-settings-v1') || 'null'),
        q: g.quality,
        pr: +g.pr.toFixed(3),
        canvasW: g.renderer.domElement.width,
        suitSize: g.suitLight.shadow.mapSize.x,
        heroSize: g.world.heroSpot.shadow.mapSize.x,
        heroShadow: g.world.heroSpot.castShadow,
        suitShadow: g.suitLight.castShadow,
        shadowEnabled: g.renderer.shadowMap.enabled,
        ink: g.grade.uniforms.uInk.value,
        grain: g.grade.uniforms.uGrain.value,
        bloom: +g.bloom.strength.toFixed(3),
        fov: +g.camera.fov.toFixed(1),
        adaptive: g.adaptive,
      };
    });

  await setSelect('set-shadow-size', 4096);
  await frames(2);
  let cs = await custom();
  ok('settings: shadow detail 4096 sets both shadow maps and saves', cs.suitSize === 4096 && cs.heroSize === 4096 && cs.c.shadowSize === 4096 && cs.saved.shadowSize === 4096 && cs.heroShadow === true, cs);

  await setRange('set-ink', 0);
  await frames(2);
  cs = await custom();
  ok('settings: ink slider 0 turns the ink pass off and saves', cs.ink === 0 && cs.c.ink === 0 && cs.saved.ink === 0 && (await page.evaluate(() => document.getElementById('set-ink-out').textContent)) === '0%', { ink: cs.ink, saved: cs.saved.ink });
  await setRange('set-ink', 100);
  await frames(1);
  cs = await custom();
  ok('settings: ink slider 100 gives full-strength ink lines', Math.abs(cs.ink - 1) < 1e-6, { ink: cs.ink });

  await setRange('set-bloom', 150);
  await frames(1);
  await setRange('set-scale', 150);
  await frames(2);
  cs = await custom();
  ok('settings: bloom 150% and render scale 150% raise bloom and canvas size', Math.abs(cs.bloom - 0.75) < 0.01 && cs.c.bloom === 1.5 && Math.abs(cs.pr - 1.5) < 0.02 && Math.abs(cs.canvasW - 1920) <= 3 && cs.c.renderScale === 1.5, { bloom: cs.bloom, pr: cs.pr, w: cs.canvasW });

  await setRange('set-grain', 0);
  await setRange('set-fov', 90);
  await frames(4);
  cs = await custom();
  ok('settings: grain 0 removes grain, field of view 90 is saved and moves the camera FOV', cs.grain === 0 && cs.c.grain === 0 && cs.c.fov === 90 && cs.fov > 80, { grain: cs.grain, fov: cs.fov });

  await knob('set-shadows');
  await frames(2);
  cs = await custom();
  ok('settings: CAST SHADOWS off disables both shadow maps and saves', cs.shadowEnabled === false && cs.suitShadow === false && cs.heroShadow === false && cs.c.shadow === false && cs.saved.shadow === false && (await page.evaluate(() => document.getElementById('set-shadows').textContent)) === 'OFF', { enabled: cs.shadowEnabled, hero: cs.heroShadow });
  await knob('set-shadows');
  await frames(2);
  cs = await custom();
  ok('settings: CAST SHADOWS on restores shadows at the chosen 4096 size', cs.shadowEnabled === true && cs.suitShadow === true && cs.heroShadow === true && cs.heroSize === 4096, { hero: cs.heroSize, enabled: cs.shadowEnabled });

  await knob('set-dyn');
  await frames(1);
  cs = await custom();
  ok('settings: dynamic resolution toggle turns g.adaptive off and saves', cs.adaptive === false && cs.c.adaptive === false && cs.saved.adaptive === false, { adaptive: cs.adaptive });

  await page.reload({ waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => !!window.__halcyon && window.__halcyon.mode === 'title', null, { timeout: 90000 });
  await frames(2);
  await sleep(400);
  const afterReload = await page.evaluate(() => {
    const g = window.__halcyon;
    return { c: JSON.parse(JSON.stringify(g.custom)), q: g.quality, saved: JSON.parse(localStorage.getItem('halcyon-settings-v1') || 'null') };
  });
  ok('settings: overrides survive a reload (FOV 90, 4096 shadows, 150% scale, grain 0, adaptive off)', afterReload.c.fov === 90 && afterReload.c.shadowSize === 4096 && afterReload.c.renderScale === 1.5 && afterReload.c.grain === 0 && afterReload.c.adaptive === false && afterReload.saved.fov === 90, afterReload.c);
  await click('#btn-settings');
  await frames(1);
  await knob('btn-settings-reset');
  await frames(2);
  cs = await custom();
  const resetOut = await page.evaluate(() => ({
    ink: document.getElementById('set-ink-out').textContent,
    size: document.getElementById('set-shadow-size').value,
    shadow: document.getElementById('set-shadows').textContent,
    dyn: document.getElementById('set-dyn').textContent,
    fov: document.getElementById('set-fov-out').textContent,
  }));
  ok(
    'settings: RESET restores tier defaults and the panel shows them',
    cs.c.fov === 74 && cs.c.shadowSize === 0 && cs.c.renderScale === 1 && cs.c.bloom === 1 && cs.c.grain === 1 && cs.c.ink === null && cs.c.adaptive === true && cs.c.shadow === true && cs.c.reflections === true && cs.c.weather === true && cs.c.chroma === 1 && cs.c.fog === 1 && cs.c.scan === true && Math.abs(cs.ink - 0.45) < 1e-6 && resetOut.ink === 'AUTO (45%)' && resetOut.size === '0' && resetOut.shadow === 'ON' && resetOut.dyn === 'ON' && resetOut.fov === '74°',
    { c: cs.c, resetOut },
  );

  // ---------------------------------------------------------------- cyberpunk presets and look controls
  const look = () =>
    page.evaluate(() => {
      const g = window.__halcyon;
      const w = g.world;
      return {
        q: g.quality,
        state: document.getElementById('settings-state').textContent,
        presets: [...document.querySelectorAll('[data-preset].active')].map((b) => b.dataset.preset),
        c: JSON.parse(JSON.stringify(g.custom)),
        saved: JSON.parse(localStorage.getItem('halcyon-settings-v1') || 'null'),
        qSaved: localStorage.getItem('halcyon-quality-v1'),
        pr: +g.pr.toFixed(3),
        w: g.renderer.domElement.width,
        suitSize: g.suitLight.shadow.mapSize.x,
        reflFlag: !!(w.quality && w.quality.reflections),
        weatherFlag: !!(w.quality && w.quality.weather),
        reflOn: w.reflectors.filter((r) => r.mesh.visible).length,
        chroma: +g.grade.uniforms.uChroma.value.toFixed(3),
        scan: +g.grade.uniforms.uScan.value.toFixed(4),
        ink: +g.grade.uniforms.uInk.value.toFixed(3),
        bloom: +g.bloom.strength.toFixed(3),
        fogScale: w.fogScale,
      };
    });
  const text = (id) => page.evaluate((i) => document.getElementById(i).textContent, id);

  await page.evaluate(() => document.querySelector('[data-preset="cinematic"]').click());
  await frames(3);
  await sleep(300);
  let lk = await look();
  ok(
    'preset: CINEMATIC tile sets the cinematic tier, lights the tile and turns the wet floor on',
    lk.q === 'cinematic' && lk.presets.join() === 'cinematic' && lk.state === 'CINEMATIC' && lk.reflFlag === true && lk.weatherFlag === true && lk.reflOn === 1 && lk.qSaved === 'cinematic' && lk.saved !== null && lk.c.fov === 74 && lk.suitSize === 2048,
    { q: lk.q, state: lk.state, refl: lk.reflOn, c: lk.c },
  );

  const wetCalls = await frameInfo();
  await knob('set-reflections');
  await frames(2);
  lk = await look();
  const dryCalls = await frameInfo();
  ok(
    'settings: WET REFLECTIONS off hides the mirror pass (fewer draw calls), clears the flag and saves',
    lk.c.reflections === false && lk.saved.reflections === false && lk.reflFlag === false && lk.reflOn === 0 && (await text('set-reflections')) === 'OFF' && wetCalls.calls > dryCalls.calls * 1.05,
    { wet: wetCalls.calls, dry: dryCalls.calls, refl: lk.reflOn },
  );
  await knob('set-reflections');
  await frames(1);

  await knob('set-weather');
  await frames(1);
  lk = await look();
  ok('settings: RAIN & EMBERS off clears the weather flag and saves', lk.c.weather === false && lk.weatherFlag === false && lk.saved.weather === false && (await text('set-weather')) === 'OFF', { weather: lk.weatherFlag });
  await knob('set-weather');
  await frames(1);

  await setRange('set-chroma', 150);
  await setRange('set-fog', 140);
  await frames(2);
  await sleep(500);
  lk = await look();
  ok(
    'settings: chromatic aberration 150% and fog 140% scale the lens and the fog and save',
    Math.abs(lk.chroma - 1.5) < 0.01 && lk.c.chroma === 1.5 && Math.abs(lk.fogScale - 1.4) < 0.001 && lk.c.fog === 1.4 && lk.saved.chroma === 1.5 && lk.saved.fog === 1.4,
    { chroma: lk.chroma, fog: lk.fogScale },
  );

  await knob('set-scan');
  await frames(1);
  lk = await look();
  ok('settings: SCANLINES off zeroes the scanline overlay and saves', lk.scan === 0 && lk.c.scan === false && lk.saved.scan === false && (await text('set-scan')) === 'OFF', { scan: lk.scan });
  await knob('set-scan');
  await frames(1);

  await page.evaluate(() => document.querySelector('[data-preset="ultra"]').click());
  await frames(3);
  await sleep(400);
  lk = await look();
  ok(
    'preset: ULTRA NIGHT = cinematic + 4096 shadows + 125% scale + heavier bloom, chroma, fog, grain',
    lk.state === 'ULTRA NIGHT' && lk.presets.join() === 'ultra' && lk.q === 'cinematic' && lk.suitSize === 4096 && Math.abs(lk.pr - 1.25) < 0.02 && Math.abs(lk.w - 1600) <= 3 && Math.abs(lk.bloom - 0.62 * 1.12) < 0.01 && Math.abs(lk.chroma - 1.2) < 0.001 && lk.fogScale === 1.25 && lk.c.grain === 0.85 && lk.reflOn === 1 && lk.c.reflections === true && lk.c.weather === true && lk.saved.shadowSize === 4096 && lk.saved.renderScale === 1.25,
    { state: lk.state, pr: lk.pr, w: lk.w, bloom: lk.bloom, chroma: lk.chroma, fog: lk.fogScale, grain: lk.c.grain },
  );

  await page.evaluate(() => document.querySelector('[data-preset="low"]').click());
  await frames(2);
  await sleep(300);
  lk = await look();
  ok(
    'preset: LOW tile sets the low tier, clears custom overrides and turns mirrors and weather off',
    lk.q === 'low' && lk.presets.join() === 'low' && lk.state === 'LOW' && lk.suitSize === 512 && lk.reflFlag === false && lk.weatherFlag === false && lk.reflOn === 0 && lk.c.shadowSize === 0 && lk.c.renderScale === 1 && lk.saved.shadowSize === 0 && lk.qSaved === 'low',
    { q: lk.q, state: lk.state, refl: lk.reflOn, weather: lk.weatherFlag, c: lk.c },
  );

  await page.keyboard.press('Escape');
  await frames(1);
  const closed = await page.evaluate(() => ({ open: window.__halcyon.settingsOpen, hidden: document.getElementById('settings-panel').classList.contains('hidden'), mode: window.__halcyon.mode }));
  ok('settings: Escape closes the panel and stays on the title screen', closed.open === false && closed.hidden === true && closed.mode === 'title', closed);
  await page.evaluate(() => localStorage.removeItem('halcyon-settings-v1'));

  // ---------------------------------------------------------------- persistence
  await click('[data-quality="cinematic"]');
  await frames(2);
  await sleep(400);
  const before = await state();
  await page.reload({ waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => !!window.__halcyon && window.__halcyon.mode === 'title', null, { timeout: 90000 });
  await frames(2);
  await sleep(600);
  s = await state();
  ok(
    'persistence: cinematic choice survives a reload on the same software GPU',
    before.saved === 'cinematic' && s.q === 'cinematic' && s.saved === 'cinematic' && s.active[0] === 'cinematic' && s.msaa === 4 && s.heroSize === 2048 && s.decor === true,
    { afterReload: s.q, saved: s.saved, active: s.active, msaa: s.msaa },
  );
  await page.evaluate(() => localStorage.removeItem('halcyon-quality-v1'));
} catch (err) {
  console.log('GRAPHICS THROW:', err && err.stack ? err.stack : err);
  results.push({ name: 'no exception', pass: false });
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) console.log('FAILED:', failed.map((f) => f.name).join(' | '));
console.log('page errors:', errors.length);
for (const e of errors.slice(0, 10)) console.log(' ', e);
await browser.close();
process.exit(failed.length || errors.length ? 1 : 0);
