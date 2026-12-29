import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import './style.css';
import { Game } from './game/Game';

async function boot(): Promise<void> {
  try {
    await Promise.race([document.fonts.ready, new Promise((resolve) => window.setTimeout(resolve, 900))]);
  } catch {
    /* Fonts falling back is fine. */
  }
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) throw new Error('Game canvas is missing.');
  const game = new Game(canvas);
  (window as unknown as { __halcyon?: Game }).__halcyon = game;

  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`;
    const register = (): void => {
      navigator.serviceWorker.register(swUrl).catch(() => undefined);
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }
}

boot().catch((err) => {
  console.error(err);
  const loading = document.getElementById('loading');
  if (loading) {
    loading.classList.remove('hidden');
    const text = loading.querySelector('.loading-text');
    const sub = loading.querySelector('.loading-sub');
    if (text) text.textContent = 'HALCYON COULD NOT START';
    if (sub) sub.textContent = 'WEBGL IS REQUIRED. TRY A MODERN BROWSER WITH HARDWARE ACCELERATION.';
  }
});
