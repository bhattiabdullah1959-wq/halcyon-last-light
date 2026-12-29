import * as THREE from 'three';

let glowTex: THREE.CanvasTexture | null = null;
let flashTex: THREE.CanvasTexture | null = null;
let beamTex: THREE.CanvasTexture | null = null;

/** Soft radial glow sprite, white so materials can tint it. */
export function getGlowTexture(): THREE.CanvasTexture {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.25)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.needsUpdate = true;
  return glowTex;
}

/** Muzzle flash: hot core plus four pointed rays. */
export function getFlashTexture(): THREE.CanvasTexture {
  if (flashTex) return flashTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.translate(64, 64);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, 62);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,230,180,0.9)');
  grad.addColorStop(0.6, 'rgba(255,150,60,0.3)');
  grad.addColorStop(1, 'rgba(255,100,20,0)');
  g.fillStyle = grad;
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 2);
    g.beginPath();
    g.moveTo(0, -4);
    g.lineTo(62, 0);
    g.lineTo(0, 4);
    g.closePath();
    g.fill();
  }
  g.rotate(0.6);
  g.fillStyle = 'rgba(255,210,140,0.7)';
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 2);
    g.beginPath();
    g.moveTo(0, -2);
    g.lineTo(44, 0);
    g.lineTo(0, 2);
    g.closePath();
    g.fill();
  }
  flashTex = new THREE.CanvasTexture(c);
  flashTex.needsUpdate = true;
  return flashTex;
}

/** Vertical gradient used by fake volumetric light cones. */
export function getBeamTexture(): THREE.CanvasTexture {
  if (beamTex) return beamTex;
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.12, 'rgba(255,255,255,0.65)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.28)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 8, 256);
  beamTex = new THREE.CanvasTexture(c);
  beamTex.needsUpdate = true;
  return beamTex;
}

/** HDR color: a hex color pushed above 1.0 so bloom picks it up. */
export function hdr(hex: number, intensity = 2.4): THREE.Color {
  return new THREE.Color(hex).multiplyScalar(intensity);
}
