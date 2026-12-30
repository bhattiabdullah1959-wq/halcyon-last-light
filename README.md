# HALCYON: LAST LIGHT

A single-player, first-person sci-fi shooter that runs fully offline in the browser. It is built with Vite, TypeScript and Three.js. All 3D models, textures, effects, story text and audio are made in code. The only non-code assets are two ending illustrations and the UI fonts bundled by `@fontsource`.

There are two ways to play:

- **Campaign — Last Light**: a 10–15 minute story in three chapters (Cryo Deck 09 → The Orchard → Choir Core). Three weapons, data shards, a boss, two endings.
- **The Long Night**: a long-form roguelite descent with unlimited runs. Twenty Echo threat tiers plus an uncapped Endless Night, ten run conditions, thirteen temporary boons, twelve permanent relay upgrade tracks (51 levels), nineteen milestones and saved stats.

![Title screen](docs/screenshots/01-title.jpg)

| Cryo Deck 09 | The Orchard |
| --- | --- |
| ![Cryo Deck](docs/screenshots/02-cryo-deck.jpg) | ![The Orchard](docs/screenshots/04-the-orchard.jpg) |

| Cantor boss | The Long Night relay |
| --- | --- |
| ![Cantor](docs/screenshots/05-choir-core-cantor.jpg) | ![Relay](docs/screenshots/08-relay.jpg) |

## Download and run

You need [Node.js](https://nodejs.org/) 20 or newer. No accounts, API keys or internet connection are needed to play.

### Option A: download the ZIP

1. On the GitHub page click **Code → Download ZIP**.
2. Extract the folder and open a terminal in it.
3. Run:

```bash
npm install
npm run dev
```

4. Open <http://localhost:3000>.

### Option B: clone with git

```bash
git clone https://github.com/bhattiabdullah1959-wq/halcyon-last-light.git
cd halcyon-last-light
npm install
npm run dev
```

### Offline / installable build

```bash
npm run build
npm run preview
```

Open <http://localhost:4173>. The production build registers a service worker and stores every file on the first visit. After that, the game starts with no network at all. You can also serve the `dist/` folder from any static file server.

## Controls

| Input | Action |
| --- | --- |
| `W A S D` | Move |
| Mouse | Look and aim (click the game once to capture the mouse; drag also works) |
| Left click | Fire |
| Right click | Aim down sights |
| `R` | Reload |
| `1` `2` `3` | Switch weapon (pistol / rifle / shotgun) |
| `Shift` | Sprint |
| `Space` | Jump |
| `E` | Interact / read a data shard |
| `M` | Mute audio |
| `Esc` | Pause (and close panels) |
| Arrow keys | Turn (backup for mouse look) |
| `1` `2` `3` on a boon screen | Pick the boon |
| `Enter` on a result screen | Descend again |

## Graphics

The renderer uses a HDR post chain: RenderPass → UnrealBloom → ACES tone map → grade pass. The target look is Borderlands × Cyberpunk:

- **Ink lines** — an edge-detect pass draws dark comic outlines where brightness jumps. Mid-tones get full ink; bright neon and fire stay clean; pure black stays open.
- **Cast shadows** — the suit flashlight and one moving world spotlight cast PCF shadows. The world light follows the player (Cryo Deck, Orchard, Choir Core), so only one world shadow map is rendered at a time. A `2048` map with a wider filter radius gives soft edges.
- **Neon decor** — additive neon signs with a tube frame, glow and flicker; sagging ceiling cables and hanging vines; wet-floor puddle decals; magenta and cyan accent tubes; three coloured fill lights.
- **Wet floor** — CINEMATIC adds a real mirror pass. The scene is rendered again at 384×216 from a camera mirrored below the floor, and a shader keeps the result only inside a procedural puddle field: fbm noise with a sharp shoreline, rain rings that bend the lookup and a short vertical smear so neon streaks run down the wet asphalt. The pass is additive HDR (so it feeds bloom), one plane per zone, and only the current zone's plane is drawn. The first-person rig sits on layer 2, so the weapon never shows up in a puddle. It costs one extra scene render per frame and is limited to CINEMATIC.
- **Weather** — Orchard irrigation rain (820 additive line segments) and Core embers (170 rising motes) fall and wrap around the player. BALANCED and CINEMATIC.
- **Grade** — teal shadows, amber highlights, bloom, vignette, chromatic aberration, film grain and scanlines.

### Quality tiers

| Tier | Shadow maps | Ink | MSAA | Bloom | Lights | Decor, beams, dust | Wet floor | Weather | Render scale |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CINEMATIC | flashlight + world, 2048 px, filter radius 2.2 | full (0.9) | 4× | 0.62 | all 10 point lights | all on | on | rain + embers | dpr up to 1.5 |
| BALANCED | flashlight + world, 1024 px, filter radius 1.0 | light (0.45) | 2× | 0.50 | 5 key lights | all on | off | rain + embers | dpr up to 1.0 |
| LOW | off | off | off | 0.32 | 5 key lights | all off | off | off | 0.7 × dpr |

- **First launch:** the game reads the GPU. Software renderers (SwiftShader, llvmpipe), 2-core or ≤ 2 GB devices start on LOW. Known discrete GPUs (NVIDIA, Radeon, Apple silicon) start on CINEMATIC. Everything else starts on BALANCED.
- **Your choice is saved** under the `localStorage` key `halcyon-quality-v1` and restored on the next visit.
- **Dynamic resolution:** when the average frame time stays over 30 ms for a second, the internal render scale steps down (floor: 0.65 on CINEMATIC, 0.55 on BALANCED, 0.45 on LOW). If frames are still slow at the floor, ink, extra bloom weight, decor, beams, dust, wet-floor reflections and weather switch off. Fast frames (under 15 ms) bring them back. Picking a tier resets the scale.
- The HUD and menus are DOM, so they stay sharp at every render scale.

Switch the tier on the title screen or in the pause menu. LOW is one click: the composer is rebuilt without MSAA, both shadow maps go off, the decor group and accent lights are hidden and the render scale drops. It is the path for software rendering and built-in graphics.

### Settings panel

Press **SETTINGS ▸** on the title screen or in the pause menu to open the visual config (ORISON DECK 09). The panel opens with four preset tiles and a LOOK readout:

| Preset tile | What it sets |
| --- | --- |
| LOW | LOW tier, every override at its default. No shadows, ink, weather or wet floor. |
| BALANCED | BALANCED tier, defaults. Shadows, ink, decor and weather, no wet floor. |
| CINEMATIC | CINEMATIC tier, defaults. Soft shadows, ink, neon decor, wet-floor reflections, rain and embers. |
| ULTRA NIGHT | CINEMATIC plus 4096 px shadows, 125% render scale, bloom ×1.12, chromatic aberration ×1.2, fog ×1.25, grain ×0.85. For fast graphics cards. |

The LOOK readout shows the matching preset name, or CUSTOM once any control below differs from it. Under the tiles the controls sit in three groups: **01 LIGHT & FLOOR**, **02 LENS & FINISH**, **03 DISPLAY & INPUT**. Every change applies at once and is saved under the `localStorage` key `halcyon-settings-v1`.

| Control | Range | Effect |
| --- | --- | --- |
| CAST SHADOWS | ON / OFF | Turns both shadow maps (suit flashlight and world spotlight) on or off. Needs BALANCED or CINEMATIC. |
| SHADOW DETAIL | tier default, 512, 1024, 2048, 4096 px | Shadow map size for both lights. 4096 px is an ultra setting for fast graphics cards. |
| WET REFLECTIONS | ON / OFF | The mirrored wet-floor pass. Works on CINEMATIC only; other tiers keep it off. |
| RAIN & EMBERS | ON / OFF | Orchard rain and Core embers. Needs BALANCED or CINEMATIC. |
| FOG DENSITY | 0–150% | Fog density multiplier for the current zone. |
| BLOOM | 0–160% | Bloom multiplier on top of the tier. |
| INK LINES | 0–100% | Strength of the comic ink edge pass (AUTO follows the tier). |
| CHROMATIC ABERRATION | 0–160% | Colour-fringe multiplier on top of the tier. |
| FILM GRAIN | 0–150% | Film grain multiplier. 0 removes the grain. |
| SCANLINES | ON / OFF | Turns the CRT scanline overlay on or off. |
| RENDER SCALE | 50–150% | Internal resolution multiplier. 150% supersamples; 50% is a fast fallback. |
| FIELD OF VIEW | 65–100° | Camera field of view for play (aim-down-sights scales with it). |
| DYNAMIC RESOLUTION | ON / OFF | Lets the game lower the render scale when frames run slow. |
| MOUSE SENSITIVITY | 40–200% | Mouse look speed. |

**RESET TO TIER DEFAULTS** clears every override. **Esc** closes the panel.

![Settings panel](docs/screenshots/12-settings.jpg)

## The Long Night

Press **THE LONG NIGHT** on the title screen to open the relay.

1. **Pick an Echo** (threat tier I–XX). Each higher Echo gives hostiles more health and damage, adds extra hostiles and waves, and multiplies the cores you earn. Echo I is open at the start. Clearing an Echo unlocks the next one. After Echo XX (LAST LIGHT), the relay opens **Endless Night**: depths ∞1, ∞2, ∞3 and on, with no cap on hostile health, damage or core pay.
2. **Read the run conditions.** Every descent rolls two random conditions from a pool of ten, for example *HARD PURSUIT* (hostiles move 25% faster), *CALLOUSED FLESH* (+30% hostile health), *GLASS PAID* (+25% damage dealt and taken), *HEAVY WARDENS* (Wardens and the Cantor have 40% more health), *THICK DARK* (your suit light reaches 45% less far) or *RAPID ONSLAUGHT* (hostiles move 40% faster with 10% less health). Harder conditions pay more cores. The conditions are locked in when you descend.
3. **Descend.** Clear three sectors: Cryo Deck 09 → The Orchard → Choir Core. You start with the pistol. The rifle is granted after sector 1 and the shotgun after sector 2. Each sector is two waves of husks and wardens (three waves from Echo V, four waves from Echo XV, and extra hostiles at higher Echoes).
4. **Take a boon** after each of the first two sectors: one of three random gifts such as *OVERCHARGE* (+15% damage), *EXTRA PLATING* (+20 max vitals), *WARD* (−12% damage taken), *CARNAGE* (heal 3 per kill), *STEADY AIM* (+8% critical hit chance, crits deal ×1.5), *SECOND WIND* (regenerate 0.5 vitals per second) or *GIANT KILLER* (+20% damage to Wardens and the Cantor). Boons stack, and they last only until the descent ends.
5. **Silence the Cantor** in the Choir Core. Its health scales with the Echo and the run conditions.
6. **Collect cores.** Cores come from kills, cleared waves, the boss kill, the Echo multiplier, the condition bonus and your relay upgrades. A death or an abandoned run still keeps the cores you earned. A win unlocks the next Echo.
7. **Spend cores in the relay** on permanent upgrades. They apply to every later descent.

### Echo tiers

| Echo | Name | Hostile health | Hostile damage | Core reward | Extra hostiles per wave | Waves per sector |
| --- | --- | --- | --- | --- | --- | --- |
| I | FIRST LIGHT | +0% | +0% | ×1.0 | +0 | 2 |
| II | STATIC | +22% | +12% | ×1.3 | +0 | 2 |
| III | PRESSURE | +44% | +24% | ×1.6 | +1 | 2 |
| IV | SHATTER | +66% | +36% | ×1.9 | +1 | 2 |
| V | LITANY | +88% | +48% | ×2.2 | +2 | 3 |
| VI | UNDERTOW | +110% | +60% | ×2.5 | +2 | 3 |
| VII | REQUIEM | +132% | +72% | ×2.8 | +3 | 3 |
| VIII | PALE CHOIR | +154% | +84% | ×3.1 | +3 | 3 |
| IX | BLACK SUN | +176% | +96% | ×3.4 | +4 | 3 |
| X | THE LONG NIGHT | +198% | +108% | ×3.7 | +4 | 3 |
| XI | THE DROWNED CHOIR | +220% | +120% | ×4.0 | +5 | 3 |
| XII | GLASS CATHEDRAL | +242% | +132% | ×4.3 | +5 | 3 |
| XIII | HOLLOW SUN | +264% | +144% | ×4.6 | +6 | 3 |
| XIV | THE SILENT FLOOR | +286% | +156% | ×4.9 | +6 | 3 |
| XV | THE SLEEPLESS | +308% | +168% | ×5.2 | +7 | 4 |
| XVI | WINTER OF VOICES | +330% | +180% | ×5.5 | +7 | 4 |
| XVII | THE LAST DOOR | +352% | +192% | ×5.8 | +8 | 4 |
| XVIII | NINE HUNDRED EYES | +374% | +204% | ×6.1 | +8 | 4 |
| XIX | THE UNMOURNED | +396% | +216% | ×6.4 | +8 | 4 |
| XX | LAST LIGHT | +418% | +228% | ×7.0 | +8 | 4 |

**Endless Night** (Echo ∞1, ∞2, …) opens after the first Echo XX clear. Each depth keeps the same formula with no upper limit: Echo ∞1 is Echo 21 (+440% hostile health, +240% hostile damage, ×7.0 cores, +8 extra hostiles, 4 waves per sector) and grows by +22% health, +12% damage and +0.3 cores for every depth after that. The relay shows the deepest Endless depth you cleared.

### Relay upgrades (permanent)

| Upgrade | Effect per level | Levels | Total cost |
| --- | --- | --- | --- |
| REINFORCED PLATING | +10 max vitals | 5 | 1,050 |
| WEAPON TUNING | +5% weapon damage | 5 | 1,100 |
| RAPID LOADER | +6% reload speed | 4 | 620 |
| MAGAZINE DRILLS | +10% reserve ammo | 4 | 520 |
| SERVO LEGS | +3% move speed | 4 | 555 |
| CORE MAGNET | +8% cores earned | 5 | 980 |
| FIELD REPAIRS | Heal 12 vitals after each sector | 4 | 585 |
| FERAL INSTINCT | +8% weak-point damage | 4 | 730 |
| HARDENED SHELL | −3% damage taken | 4 | 730 |
| LUCKY ROUND | +4% critical hit chance (×1.5 damage) | 4 | 780 |
| VITAL SIPHON | +1 vitals per kill | 4 | 645 |
| AUTO REPAIR | +0.25 vitals per second | 4 | 695 |

All 51 levels cost **8,990 cores** in total.

### Milestones

Nineteen milestones pay bonus cores when you reach them: first clear, Echo V, Echo X, Echo XV, Echo XX, one Endless Night depth, 10 / 25 / 50 / 100 / 250 clears, 500 / 2,500 / 10,000 / 25,000 kills, 25 / 100 / 250 Cantor kills, and every upgrade installed.

### About "60+ hours"

The Long Night is built as a long ladder: 51 upgrade levels, 20 Echo tiers, an uncapped Endless Night after Echo XX, 19 milestones with goals up to 250 clears and 25,000 kills, plus saved stats (descents, clears, deaths, win rate, kills, fastest clear, best core haul, deepest Endless depth, time in the dark). A full descent takes roughly 8–15 minutes and pays about 150–250 cores at Echo I, more at higher Echoes. There is always a next goal, and the time you get depends on how many descents you replay. It is **not** a hand-written 60-hour story, and the 60+ hours have **not** been measured by playing for 60 hours.

Progress is saved in your browser under the `localStorage` key `halcyon-long-night-v1`. To reset it, run `localStorage.removeItem('halcyon-long-night-v1')` in the browser console. The campaign has its own checkpoints and is not affected by Long Night progress.

## Weapons, enemies and combat

- **VK-7 Arc Pistol** — 38 damage, 12-round magazine, semi-automatic. Always available.
- **AR-9 Lance Rifle** — 20 damage, 30 rounds, 620 RPM, automatic.
- **Breacher Shotgun** — 9 pellets × 13 damage, 6 shells, close range.
- **Husk** — melee enemy that closes in and strikes at close range. Drops from its back or runs at you.
- **Warden** — hovering enemy that keeps its distance and fires plasma orbs.
- **Cantor** — the Choir Core boss. Two phases and three summon thresholds. Shots on its glowing chest core count as weak-point hits (×1.65 damage; more with FERAL INSTINCT or the ANATOMY boon).
- **Critical hits** (Long Night only) — LUCKY ROUND and STEADY AIM add crit chance (capped at 75%). A crit deals ×1.5 damage and shows a gold ring and flash.
- **Regeneration and siphon** (Long Night only) — AUTO REPAIR and SECOND WIND restore vitals over time; VITAL SIPHON and CARNAGE restore vitals on each kill.
- Health and ammo pickups drop from kills. When your vitals fall below 35, the suit status changes to CRITICAL.

## Screenshots

More in [`docs/screenshots/`](docs/screenshots/):

| | |
| --- | --- |
| ![Cryo ambush](docs/screenshots/03-cryo-ambush.jpg) | ![Final choice](docs/screenshots/06-final-choice.jpg) |
| ![Ending](docs/screenshots/07-ending-remember.jpg) | ![Long Night result](docs/screenshots/09-run-end.jpg) |
| ![Long Night boon](docs/screenshots/10-boon.jpg) | ![Long Night cryo descent](docs/screenshots/11-ln-cryo.jpg) |
| ![Settings panel](docs/screenshots/12-settings.jpg) | ![The Long Night relay](docs/screenshots/08-relay.jpg) |
| ![Wet-floor reflections on the Cryo Deck](docs/screenshots/13-wet-floor.jpg) | ![Irrigation rain and wet floor in the Orchard](docs/screenshots/14-orchard-rain.jpg) |

## Project structure

```
index.html                 DOM for the HUD, menus and overlays
src/main.ts                boot entry, service worker registration
src/style.css              all UI styling
src/game/Game.ts           main game controller (campaign + Long Night flow)
src/game/longnight.ts      Long Night rules: upgrades, conditions, boons, echoes, Endless Night, rewards, save helpers
src/game/quality.ts        graphics tiers, GPU detection, custom settings, save helpers
src/game/world.ts          procedural ship: Cryo Deck, corridor, Orchard, Choir Core, lights, decor, wet-floor reflectors, rain and embers
src/game/enemies.ts        procedural husk, warden and Cantor models
src/game/weapons.ts        weapon definitions and view models
src/game/effects.ts        particles, tracers, shells, rings
src/game/audio.ts          WebAudio synthesizer (music moods and sound effects)
src/game/story.ts          chapter text, data shards, ending text
src/game/textures.ts       procedural textures and environment maps
public/endings/            ending illustrations (JPEG)
public/icons/              PWA icons
vite.config.ts             Vite config + offline service worker generator
scripts/                   optional Playwright checks (campaign, Long Night, graphics, offline, screenshots)
```

## Development commands

```bash
npm run dev       # Vite dev server on http://localhost:3000
npm run build     # type-check (tsc --noEmit) and production build into dist/
npm run preview   # serve dist/ on http://localhost:4173
```

The scripts in `scripts/` are optional development checks that drive the game in headless Chromium with Playwright (installed by `npm install`):

- `node scripts/playtest.mjs` — campaign flow (dev server on port 3000)
- `node scripts/longnight.mjs` — Long Night flow, rules, saves, persistence and the Endless Night relay entry (dev server on port 3000)
- `node scripts/graphics.mjs` — quality tiers, auto-detect, shadows, ink pass, decor, MSAA, wet-floor reflectors and weather, dynamic resolution, the settings panel (presets, reflection, weather, lens and input controls), persistence and one screenshot per tier (dev server on port 3000). It calls `updateAdaptive` with made-up frame times to test the dynamic resolution, so those numbers are a logic check, not a frame rate measurement. In headless Chromium, SwiftShader is detected as software, so it covers the LOW auto-detect path.
- `node scripts/offline.mjs` — service worker and offline reload (preview server on port 4173)

## Notes

- Headphones are recommended. The soundtrack and effects are synthesized live with WebAudio.
- Best with a keyboard and mouse. Graphics quality has three tiers (CINEMATIC, BALANCED, LOW) on the title screen and the pause menu, plus a **SETTINGS** panel with four preset tiles (LOW, BALANCED, CINEMATIC, ULTRA NIGHT) and controls for shadows, shadow detail (up to 4096 px), wet-floor reflections, rain and embers, fog density, bloom, ink lines, chromatic aberration, film grain, scanlines, render scale, field of view, dynamic resolution and mouse sensitivity. The first launch picks a tier for your hardware, and the internal resolution drops by itself when frames run slow.
- Frame rate on real low-end hardware has not been measured. The LOW path was checked in a software renderer (SwiftShader) in headless Chromium, where it is chosen automatically.
- The game has no network calls, no analytics and no backend.
