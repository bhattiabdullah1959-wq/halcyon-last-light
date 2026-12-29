import * as THREE from 'three';
import { hdr } from './textures';

interface ParticleOpts {
  count?: number;
  color?: number;
  color2?: number;
  speed?: number;
  speedVar?: number;
  size?: number;
  sizeVar?: number;
  life?: number;
  lifeVar?: number;
  gravity?: number;
  drag?: number;
  dir?: THREE.Vector3;
  spread?: number;
  intensity?: number;
}

interface Ring {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  from: number;
  to: number;
}

interface FlashLight {
  light: THREE.PointLight;
  life: number;
  maxLife: number;
  peak: number;
}

interface Tracer {
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  life: number;
  maxLife: number;
}

const MAX_PARTICLES = 900;
const MAX_TRACERS = 26;

/** Pooled particles, tracers, shockwave rings and flash lights. No per-frame allocations. */
export class Effects {
  readonly group = new THREE.Group();
  camera: THREE.Camera | null = null;

  private pGeo = new THREE.BufferGeometry();
  private pMat: THREE.ShaderMaterial;
  private pPos = new Float32Array(MAX_PARTICLES * 3);
  private pCol = new Float32Array(MAX_PARTICLES * 3);
  private pSize = new Float32Array(MAX_PARTICLES);
  private pAlpha = new Float32Array(MAX_PARTICLES);
  private vx = new Float32Array(MAX_PARTICLES);
  private vy = new Float32Array(MAX_PARTICLES);
  private vz = new Float32Array(MAX_PARTICLES);
  private life = new Float32Array(MAX_PARTICLES);
  private maxLife = new Float32Array(MAX_PARTICLES);
  private baseSize = new Float32Array(MAX_PARTICLES);
  private grav = new Float32Array(MAX_PARTICLES);
  private drag = new Float32Array(MAX_PARTICLES);
  private cursor = 0;

  private tracers: Tracer[] = [];
  private tracerCursor = 0;
  private rings: Ring[] = [];
  private ringCursor = 0;
  private lights: FlashLight[] = [];
  private lightCursor = 0;

  constructor(private scene: THREE.Scene) {
    scene.add(this.group);

    this.pMat = new THREE.ShaderMaterial({
      uniforms: {},
      vertexShader: `
        attribute float size;
        attribute float alpha;
        attribute vec3 color;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = color;
          vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * (360.0 / max(0.25, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.02, d);
          gl_FragColor = vec4(vColor, a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.pGeo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.pGeo.setAttribute('size', new THREE.BufferAttribute(this.pSize, 1).setUsage(THREE.DynamicDrawUsage));
    this.pGeo.setAttribute('alpha', new THREE.BufferAttribute(this.pAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    const points = new THREE.Points(this.pGeo, this.pMat);
    points.frustumCulled = false;
    points.renderOrder = 5;
    this.group.add(points);

    // Tracers
    for (let i = 0; i < MAX_TRACERS; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.group.add(line);
      this.tracers.push({ line, mat, life: 0, maxLife: 0.075 });
    }

    // Shockwave rings
    const ringGeo = new THREE.RingGeometry(0.82, 1, 56);
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({ mesh, mat, life: 0, maxLife: 0.3, from: 0.1, to: 2 });
    }

    // Flash lights (always visible at zero intensity so shaders never recompile mid-fight)
    for (let i = 0; i < 2; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 16, 2);
      light.visible = true;
      this.group.add(light);
      this.lights.push({ light, life: 0, maxLife: 0.25, peak: 40 });
    }
  }

  burst(pos: THREE.Vector3, o: ParticleOpts = {}): void {
    const count = o.count ?? 10;
    const color = new THREE.Color(o.color ?? 0xffa040).multiplyScalar(o.intensity ?? 2.2);
    const color2 = o.color2 !== undefined ? new THREE.Color(o.color2).multiplyScalar(o.intensity ?? 2.2) : color;
    const speed = o.speed ?? 2.5;
    const speedVar = o.speedVar ?? 0.6;
    const size = o.size ?? 0.09;
    const sizeVar = o.sizeVar ?? 0.5;
    const lifeBase = o.life ?? 0.5;
    const lifeVar = o.lifeVar ?? 0.35;
    const gravity = o.gravity ?? 3.5;
    const drag = o.drag ?? 1.8;
    const dir = o.dir;
    const spread = o.spread ?? 1;
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;
      let dx = (Math.random() * 2 - 1) * spread;
      let dy = (Math.random() * 2 - 1) * spread;
      let dz = (Math.random() * 2 - 1) * spread;
      if (dir) {
        dx += dir.x;
        dy += dir.y;
        dz += dir.z;
      }
      const len = Math.hypot(dx, dy, dz) || 1;
      const sp = speed * (1 - speedVar + Math.random() * speedVar * 2);
      this.vx[i] = (dx / len) * sp;
      this.vy[i] = (dy / len) * sp;
      this.vz[i] = (dz / len) * sp;
      this.pPos[i * 3] = pos.x + (Math.random() - 0.5) * 0.08;
      this.pPos[i * 3 + 1] = pos.y + (Math.random() - 0.5) * 0.08;
      this.pPos[i * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.08;
      const t = Math.random();
      this.pCol[i * 3] = color2.r + (color.r - color2.r) * t;
      this.pCol[i * 3 + 1] = color2.g + (color.g - color2.g) * t;
      this.pCol[i * 3 + 2] = color2.b + (color.b - color2.b) * t;
      const s = size * (1 - sizeVar + Math.random() * sizeVar * 2);
      this.baseSize[i] = s;
      this.pSize[i] = s;
      this.pAlpha[i] = 1;
      const l = lifeBase * (1 - lifeVar + Math.random() * lifeVar * 2);
      this.life[i] = l;
      this.maxLife[i] = l;
      this.grav[i] = gravity;
      this.drag[i] = drag;
    }
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3, colorHex = 0xffd9a0, width = 1): void {
    const t = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % MAX_TRACERS;
    const attr = t.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.setXYZ(0, from.x, from.y, from.z);
    attr.setXYZ(1, to.x, to.y, to.z);
    attr.needsUpdate = true;
    t.mat.color.copy(hdr(colorHex, 2.2));
    t.mat.opacity = 1;
    t.life = 0.085;
    t.maxLife = 0.085;
    t.line.visible = true;
    void width;
  }

  ring(pos: THREE.Vector3, colorHex: number, from: number, to: number, life = 0.35, intensity = 2): void {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    r.mesh.position.copy(pos);
    if (this.camera) r.mesh.quaternion.copy(this.camera.quaternion);
    r.mesh.scale.setScalar(from);
    r.mat.color.copy(hdr(colorHex, intensity));
    r.mat.opacity = 0.9;
    r.mesh.visible = true;
    r.life = life;
    r.maxLife = life;
    r.from = from;
    r.to = to;
  }

  flash(pos: THREE.Vector3, colorHex: number, peak = 60, life = 0.25, distance = 18): void {
    const f = this.lights[this.lightCursor];
    this.lightCursor = (this.lightCursor + 1) % this.lights.length;
    f.light.position.copy(pos);
    f.light.color.setHex(colorHex);
    f.light.distance = distance;
    f.light.intensity = peak;
    f.life = life;
    f.maxLife = life;
    f.peak = peak;
  }

  update(dt: number): void {
    // Particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.pAlpha[i] = 0;
        this.pSize[i] = 0;
        continue;
      }
      const d = Math.exp(-this.drag[i] * dt);
      this.vx[i] *= d;
      this.vz[i] *= d;
      this.vy[i] = this.vy[i] * d - this.grav[i] * dt;
      this.pPos[i * 3] += this.vx[i] * dt;
      this.pPos[i * 3 + 1] += this.vy[i] * dt;
      this.pPos[i * 3 + 2] += this.vz[i] * dt;
      if (this.pPos[i * 3 + 1] < 0.03) {
        this.pPos[i * 3 + 1] = 0.03;
        this.vy[i] *= -0.3;
        this.vx[i] *= 0.6;
        this.vz[i] *= 0.6;
      }
      const k = this.life[i] / this.maxLife[i];
      this.pAlpha[i] = k;
      this.pSize[i] = this.baseSize[i] * (0.35 + 0.65 * k);
    }
    (this.pGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.pGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    (this.pGeo.getAttribute('size') as THREE.BufferAttribute).needsUpdate = true;
    (this.pGeo.getAttribute('alpha') as THREE.BufferAttribute).needsUpdate = true;

    // Tracers
    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.line.visible = false;
        continue;
      }
      t.mat.opacity = t.life / t.maxLife;
    }

    // Rings
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.mesh.visible = false;
        continue;
      }
      const k = 1 - r.life / r.maxLife;
      const e = 1 - Math.pow(1 - k, 3);
      r.mesh.scale.setScalar(r.from + (r.to - r.from) * e);
      r.mat.opacity = (1 - k) * 0.9;
    }

    // Flash lights
    for (const f of this.lights) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.light.intensity = 0;
        continue;
      }
      const k = f.life / f.maxLife;
      f.light.intensity = f.peak * k * k;
    }
  }

  clear(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.life[i] = 0;
      this.pAlpha[i] = 0;
      this.pSize[i] = 0;
    }
    for (const t of this.tracers) {
      t.life = 0;
      t.line.visible = false;
    }
    for (const r of this.rings) {
      r.life = 0;
      r.mesh.visible = false;
    }
    for (const f of this.lights) {
      f.life = 0;
      f.light.intensity = 0;
    }
  }
}
