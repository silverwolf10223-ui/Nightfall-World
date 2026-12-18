import * as THREE from 'three';
import { TextureQuality } from '../types/game';

function seededNoise(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233 + seed * 43.12) * 43758.5453;
  return n - Math.floor(n);
}

export interface ProceduralTextureSet {
  grass: THREE.CanvasTexture;
  desert: THREE.CanvasTexture;
  forest: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  cobble: THREE.CanvasTexture;
  brick: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  tile: THREE.CanvasTexture;
  steel: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
}

export class ProceduralAssets {
  private textures: ProceduralTextureSet | null = null;
  private audioCtx: AudioContext | null = null;
  private volume = 0.6;

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
  }

  private createCanvasTex(
    size: number,
    repeat: number,
    maxAnisotropy: number,
    painter: (ctx: CanvasRenderingContext2D, s: number) => void
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    painter(ctx, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = Math.min(8, maxAnisotropy);
    tex.needsUpdate = true;
    return tex;
  }

  buildTextures(quality: TextureQuality, maxAnisotropy: number): ProceduralTextureSet {
    this.disposeTextures();
    const size = quality === 'low' ? 128 : quality === 'medium' ? 256 : 512;

    const grass = this.createCanvasTex(size, 28, maxAnisotropy, (ctx, s) => {
      ctx.fillStyle = '#364a2d';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < s * 7; i++) {
        const x = seededNoise(i, 1, 3) * s;
        const y = seededNoise(i, 2, 7) * s;
        const tone = seededNoise(i, 3, 11);
        ctx.fillStyle = tone > 0.6 ? '#465e38' : tone > 0.25 ? '#2b3d24' : '#4a4332';
        ctx.fillRect(x, y, 2, 4);
      }
    });

    const desert = this.createCanvasTex(size, 24, maxAnisotropy, (ctx, s) => {
      ctx.fillStyle = '#9a7b56';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 3) {
        ctx.fillStyle = `rgba(120, 82, 48, ${0.08 + seededNoise(y, 4, 2) * 0.1})`;
        ctx.fillRect(0, y, s, 2);
      }
      for (let i = 0; i < s * 4; i++) {
        const x = seededNoise(i, 8, 5) * s;
        const y = seededNoise(i, 9, 9) * s;
        ctx.fillStyle = seededNoise(i, 10, 1) > 0.5 ? '#b39169' : '#735739';
        ctx.fillRect(x, y, 2, 2);
      }
    });

    const forest = this.createCanvasTex(size, 26, maxAnisotropy, (ctx, s) => {
      ctx.fillStyle = '#253522';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < s * 6; i++) {
        const x = seededNoise(i, 5, 2) * s;
        const y = seededNoise(i, 6, 4) * s;
        ctx.fillStyle = seededNoise(i, 7, 6) > 0.45 ? '#354829' : '#3b2e21';
        ctx.fillRect(x, y, 3, 2);
      }
    });

    const asphalt = this.createCanvasTex(size, 14, maxAnisotropy, (ctx, s) => {
      ctx.fillStyle = '#242930';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < s * 8; i++) {
        const x = seededNoise(i, 1, 21) * s;
        const y = seededNoise(i, 2, 22) * s;
        const v = 30 + Math.floor(seededNoise(i, 3, 23) * 28);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.strokeStyle = 'rgba(15,17,22,0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s * 0.15, 0);
      ctx.lineTo(s * 0.48, s * 0.55);
      ctx.lineTo(s * 0.42, s);
      ctx.stroke();
    });

    const cobble = this.createCanvasTex(size, 16, maxAnisotropy, (ctx, s) => {
      ctx.fillStyle = '#3a3d42';
      ctx.fillRect(0, 0, s, s);
      const step = Math.max(12, Math.floor(s / 8));
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          const offset = row % 2 === 0 ? 0 : step * 0.5;
          const x = (col * step + offset) % s;
          const y = row * step;
          const shade = 78 + Math.floor(seededNoise(col, row, 19) * 32);
          ctx.fillStyle = `rgb(${shade},${shade - 2},${shade - 5})`;
          ctx.fillRect(x + 1, y + 1, step - 3, step - 3);
        }
      }
    });

    const brick = this.createCanvasTex(size, 4, maxAnisotropy, (ctx, s) => {
      ctx.fillStyle = '#4f463f';
      ctx.fillRect(0, 0, s, s);
      const rows = 10;
      const cols = 5;
      const bh = s / rows;
      const bw = s / cols;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const ox = r % 2 === 0 ? 0 : bw * 0.5;
          const x = (c * bw + ox) % s;
          const y = r * bh;
          const t = seededNoise(c, r, 31);
          ctx.fillStyle = t > 0.6 ? '#7b4336' : t > 0.25 ? '#6d3a2f' : '#5e3229';
          ctx.fillRect(x + 1, y + 1, bw - 2, bh - 2);
        }
      }
    });

    const wood = this.createCanvasTex(size, 3, maxAnisotropy, (ctx, s) => {
      ctx.fillStyle = '#5a3d28';
      ctx.fillRect(0, 0, s, s);
      const planks = 6;
      const pw = s / planks;
      for (let i = 0; i < planks; i++) {
        const shade = 72 + Math.floor(seededNoise(i, 2, 41) * 26);
        ctx.fillStyle = `rgb(${shade + 22},${shade},${shade - 18})`;
        ctx.fillRect(i * pw + 1, 0, pw - 2, s);
      }
    });

    const concrete = this.createCanvasTex(size, 4, maxAnisotropy, (ctx, s) => {
      ctx.fillStyle = '#686e75';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < s * 5; i++) {
        const x = seededNoise(i, 11, 51) * s;
        const y = seededNoise(i, 12, 52) * s;
        const v = 90 + Math.floor(seededNoise(i, 13, 53) * 35);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
        ctx.fillRect(x, y, 2, 2);
      }
    });

    const tile = this.createCanvasTex(size, 6, maxAnisotropy, (ctx, s) => {
      ctx.fillStyle = '#b4c0c9';
      ctx.fillRect(0, 0, s, s);
      const grid = 6;
      const cell = s / grid;
      ctx.strokeStyle = '#7e8a94';
      ctx.lineWidth = 1.5;
      for (let i = 0; i <= grid; i++) {
        ctx.beginPath();
        ctx.moveTo(i * cell, 0);
        ctx.lineTo(i * cell, s);
        ctx.moveTo(0, i * cell);
        ctx.lineTo(s, i * cell);
        ctx.stroke();
      }
    });

    const steel = this.createCanvasTex(size, 3, maxAnisotropy, (ctx, s) => {
      ctx.fillStyle = '#3b424c';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 2) {
        ctx.fillStyle = `rgba(255,255,255,${seededNoise(y, 1, 61) * 0.06})`;
        ctx.fillRect(0, y, s, 1);
      }
      ctx.strokeStyle = '#20262e';
      ctx.lineWidth = 2;
      ctx.strokeRect(2, 2, s - 4, s - 4);
    });

    // Radial contact shadow texture (no repeat)
    const shCanvas = document.createElement('canvas');
    shCanvas.width = 64;
    shCanvas.height = 64;
    const shCtx = shCanvas.getContext('2d')!;
    const grad = shCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(0,0,0,0.62)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    shCtx.fillStyle = grad;
    shCtx.fillRect(0, 0, 64, 64);
    const contactShadow = new THREE.CanvasTexture(shCanvas);
    contactShadow.colorSpace = THREE.SRGBColorSpace;

    this.textures = {
      grass,
      desert,
      forest,
      asphalt,
      cobble,
      brick,
      wood,
      concrete,
      tile,
      steel,
      contactShadow,
    };
    return this.textures;
  }

  disposeTextures() {
    if (!this.textures) return;
    Object.values(this.textures).forEach((t) => t.dispose());
    this.textures = null;
  }

  playSound(kind: 'swing' | 'hit' | 'gun' | 'spell' | 'door' | 'pickup' | 'alert' | 'ui') {
    if (this.volume <= 0.01) return;
    try {
      if (!this.audioCtx) {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        this.audioCtx = new Ctx();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      const ctx = this.audioCtx;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      const v = this.volume * 0.16;
      if (kind === 'swing') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(75, now + 0.13);
        gain.gain.setValueAtTime(v, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.start(now);
        osc.stop(now + 0.15);
      } else if (kind === 'hit') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
        gain.gain.setValueAtTime(v * 1.2, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.13);
      } else if (kind === 'gun') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.exponentialRampToValueAtTime(45, now + 0.18);
        gain.gain.setValueAtTime(v * 1.4, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        osc.start(now);
        osc.stop(now + 0.2);
      } else if (kind === 'spell') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.22);
        gain.gain.setValueAtTime(v * 0.9, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.start(now);
        osc.stop(now + 0.26);
      } else if (kind === 'door') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(115, now);
        osc.frequency.linearRampToValueAtTime(155, now + 0.16);
        gain.gain.setValueAtTime(v * 0.7, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.start(now);
        osc.stop(now + 0.19);
      } else if (kind === 'pickup') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(540, now);
        osc.frequency.setValueAtTime(720, now + 0.06);
        gain.gain.setValueAtTime(v * 0.7, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.start(now);
        osc.stop(now + 0.15);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(360, now);
        gain.gain.setValueAtTime(v * 0.4, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.start(now);
        osc.stop(now + 0.09);
      }
    } catch {
      // Audio playback blocked prior to gesture
    }
  }
}
