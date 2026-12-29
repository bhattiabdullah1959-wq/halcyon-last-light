# HALCYON: LAST LIGHT

A single-player, first-person sci-fi shooter that runs fully offline in the browser. It is built with Vite, TypeScript and Three.js. All 3D models, textures, effects, story text and audio are made in code. The only non-code assets are two ending illustrations and the UI fonts bundled by `@fontsource`.

There are two ways to play:

- **Campaign — Last Light**: a 10–15 minute story in three chapters (Cryo Deck 09 → The Orchard → Choir Core). Three weapons, data shards, a boss, two endings.
- **The Long Night**: a long-form roguelite descent with unlimited runs. Ten Echo threat tiers, seven run conditions, ten temporary boons, eight permanent relay upgrade tracks (35 levels), thirteen milestones and saved stats.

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
- **Grade** — teal shadows, amber highlights, bloom, vignette, chromatic aberration, film grain and scanlines.

### Quality tiers

| Tier | Shadow maps | Ink | MSAA | Bloom | Lights | Decor, beams, dust | Render scale |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CINEMATIC | flashlight + world, 2048 px, filter radius 2.2 | full (0.9) | 4× | 0.62 | all 10 point lights | all on | dpr up to 1.5 |
| BALANCED | flashlight + world, 1024 px, filter radius 1.0 | light (0.45) | 2× | 0.50 | 5 key lights | all on | dpr up to 1.0 |
| LOW | off | off | off | 0.32 | 5 key lights | all off | 0.7 × dpr |

- **First launch:** the game reads the GPU. Software renderers (SwiftShader, llvmpipe), 2-core or ≤ 2 GB devices start on LOW. Known discrete GPUs (NVIDIA, Radeon, Apple silicon) start on CINEMATIC. Everything else starts on BALANCED.
- **Your choice is saved** under the `localStorage` key `halcyon-quality-v1` and restored on the next visit.
- **Dynamic resolution:** when the average frame time stays over 30 ms for a second, the internal render scale steps down (floor: 0.65 on CINEMATIC, 0.55 on BALANCED, 0.45 on LOW). If frames are still slow at the floor, ink, extra bloom weight, decor, beams and dust switch off. Fast frames (under 15 ms) bring them back. Picking a tier resets the scale.
- The HUD and menus are DOM, so they stay sharp at every render scale.

Switch the tier on the title screen or in the pause menu. LOW is one click: the composer is rebuilt without MSAA, both shadow maps go off, the decor group and accent lights are hidden and the render scale drops. It is the path for software rendering and built-in graphics.

## The Long Night

Press **THE LONG NIGHT** on the title screen to open the relay.

1. **Pick an Echo** (threat tier I–X). Each higher Echo gives hostiles more health and damage, adds extra hostiles and waves, and multiplies the cores you earn. Echo I is open at the start. Clearing an Echo unlocks the next one.
2. **Read the run conditions.** Every descent rolls two random conditions, for example *HARD PURSUIT* (hostiles move 25% faster), *CALLOUSED FLESH* (+30% hostile health) or *GLASS PAID* (+25% damage dealt and taken). Harder conditions pay more cores. The conditions are locked in when you descend.
3. **Descend.** Clear three sectors: Cryo Deck 09 → The Orchard → Choir Core. You start with the pistol. The rifle is granted after sector 1 and the shotgun after sector 2. Each sector is two waves of husks and wardens (three waves and extra hostiles at higher Echoes).
4. **Take a boon** after each of the first two sectors: one of three random gifts such as *OVERCHARGE* (+15% damage), *EXTRA PLATING* (+20 max vitals), *WARD* (−12% damage taken) or *CARNAGE* (heal 3 per kill). Boons stack, and they last only until the descent ends.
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

All 35 levels cost **6,140 cores** in total.

### Milestones

Thirteen milestones pay bonus cores when you reach them: first clear, Echo V, Echo X, 10 / 25 / 50 / 100 clears, 500 / 2,500 / 10,000 kills, 25 / 100 Cantor kills, and every upgrade installed.

### About "60+ hours"

The Long Night is built as a long ladder: 35 upgrade levels, 10 Echo tiers, 13 milestones with goals up to 100 clears and 10,000 kills, plus saved stats (descents, clears, deaths, win rate, kills, fastest clear, best core haul, time in the dark). A full descent takes roughly 8–15 minutes and pays about 150–250 cores at Echo I, more at higher Echoes. There is always a next goal, and the time you get depends on how many descents you replay. It is **not** a hand-written 60-hour story, and the 60+ hours have **not** been measured by playing for 60 hours.

Progress is saved in your browser under the `localStorage` key `halcyon-long-night-v1`. To reset it, run `localStorage.removeItem('halcyon-long-night-v1')` in the browser console. The campaign has its own checkpoints and is not affected by Long Night progress.

## Weapons, enemies and combat

- **VK-7 Arc Pistol** — 38 damage, 12-round magazine, semi-automatic. Always available.
- **AR-9 Lance Rifle** — 20 damage, 30 rounds, 620 RPM, automatic.
- **Breacher Shotgun** — 9 pellets × 13 damage, 6 shells, close range.
- **Husk** — melee enemy that closes in and strikes at close range. Drops from its back or runs at you.
- **Warden** — hovering enemy that keeps its distance and fires plasma orbs.
- **Cantor** — the Choir Core boss. Two phases and three summon thresholds. Shots on its glowing chest core count as weak-point hits (×1.65 damage; more with FERAL INSTINCT or the ANATOMY boon).
- Health and ammo pickups drop from kills. When your vitals fall below 35, the suit status changes to CRITICAL.

## Screenshots

More in [`docs/screenshots/`](docs/screenshots/):

| | |
| --- | --- |
| ![Cryo ambush](docs/screenshots/03-cryo-ambush.jpg) | ![Final choice](docs/screenshots/06-final-choice.jpg) |
| ![Ending](docs/screenshots/07-ending-remember.jpg) | ![Long Night result](docs/screenshots/09-run-end.jpg) |
| ![Long Night boon](docs/screenshots/10-boon.jpg) | ![Long Night cryo descent](docs/screenshots/11-ln-cryo.jpg) |

## Project structure

```
index.html                 DOM for the HUD, menus and overlays
src/main.ts                boot entry, service worker registration
src/style.css              all UI styling
src/game/Game.ts           main game controller (campaign + Long Night flow)
src/game/longnight.ts      Long Night rules: upgrades, conditions, boons, echoes, rewards, save helpers
src/game/quality.ts        graphics tiers, GPU detection, quality save helpers
src/game/world.ts          procedural ship: Cryo Deck, corridor, Orchard, Choir Core, lights, decor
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
- `node scripts/longnight.mjs` — Long Night flow, saves and persistence (dev server on port 3000)
- `node scripts/graphics.mjs` — quality tiers, auto-detect, shadows, ink pass, decor, MSAA, dynamic resolution, persistence and one screenshot per tier (dev server on port 3000). It calls `updateAdaptive` with made-up frame times to test the dynamic resolution, so those numbers are a logic check, not a frame rate measurement. In headless Chromium, SwiftShader is detected as software, so it covers the LOW auto-detect path.
- `node scripts/offline.mjs` — service worker and offline reload (preview server on port 4173)

## Notes

- Headphones are recommended. The soundtrack and effects are synthesized live with WebAudio.
- Best with a keyboard and mouse. Graphics quality has three tiers (CINEMATIC, BALANCED, LOW) on the title screen and the pause menu. The first launch picks a tier for your hardware, and the internal resolution drops by itself when frames run slow.
- Frame rate on real low-end hardware has not been measured. The LOW path was checked in a software renderer (SwiftShader) in headless Chromium, where it is chosen automatically.
- The game has no network calls, no analytics and no backend.
