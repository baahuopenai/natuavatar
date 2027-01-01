// Procedural canvas textures. Nothing is loaded from the network, so the scene
// works offline and on a phone.
import * as THREE from 'three';
import { makeCanvas, mulberry32, blob, clamp } from './util.js?v=r3-2027-01-01';

function tex(canvas, repeat = 1, srgb = false) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Tileable skin: fine pore speckle + soft blotches + a few blemishes.
 * Used as a subtle multiplier over the base skin colour.
 */
export function skinTexture(size = 1024) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(20261228);

  ctx.fillStyle = '#f4f2f0';
  ctx.fillRect(0, 0, size, size);

  // large soft colour variation
  for (let i = 0; i < 140; i++) {
    blob(ctx, rnd() * size, rnd() * size, 40 + rnd() * 150, '150,120,110', 0.05 + rnd() * 0.05);
  }
  // mid-scale blotches
  for (let i = 0; i < 320; i++) {
    blob(ctx, rnd() * size, rnd() * size, 8 + rnd() * 34, '196,160,140', 0.05 + rnd() * 0.07);
  }

  // pores
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 16;
    d[i] = clamp(d[i] + n, 0, 255);
    d[i + 1] = clamp(d[i + 1] + n, 0, 255);
    d[i + 2] = clamp(d[i + 2] + n, 0, 255);
  }
  ctx.putImageData(img, 0, 0);

  // a few tiny darker specks (freckles / small moles) that tile gently
  for (let i = 0; i < 260; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 0.7 + rnd() * 1.6;
    ctx.fillStyle = `rgba(120,84,64,${0.12 + rnd() * 0.2})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return tex(c, 3.2, true);
}

/** Roughness companion for the skin map: pores read slightly rougher. */
export function skinRoughness(size = 512) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(777);
  ctx.fillStyle = '#b4b4b4';
  ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 40;
    d[i] = d[i + 1] = d[i + 2] = clamp(190 + n, 0, 255);
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, 3.2);
}

/** Eyeball: warm white with faint veins. */
export function scleraTexture(size = 512) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(4242);
  ctx.fillStyle = '#efe7e2';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 40; i++) {
    blob(ctx, rnd() * size, rnd() * size, 30 + rnd() * 70, '196,120,110', 0.05);
  }
  // veins
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = `rgba(190,110,100,${0.12 + rnd() * 0.16})`;
    ctx.beginPath();
    let x = rnd() * size;
    let y = rnd() * size;
    ctx.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += (rnd() - 0.5) * 90;
      y += (rnd() - 0.5) * 90;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return tex(c, 1, true);
}

/** Iris: radial fibres, dark limbal ring, warm brown. */
export function irisTexture(size = 512) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(31337);
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2;

  // a deep brown iris
  const bg = ctx.createRadialGradient(cx, cy, R * 0.06, cx, cy, R);
  bg.addColorStop(0, '#3a2213');
  bg.addColorStop(0.42, '#2e1a0e');
  bg.addColorStop(0.82, '#1d1008');
  bg.addColorStop(1, '#0d0603');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // fibres
  for (let i = 0; i < 340; i++) {
    const a = rnd() * Math.PI * 2;
    const r0 = R * (0.14 + rnd() * 0.1);
    const r1 = R * (0.58 + rnd() * 0.38);
    const light = rnd() < 0.4;
    const shade = 30 + rnd() * 55;
    ctx.strokeStyle = light
      ? `rgba(${shade + 95},${shade + 62},${shade + 34},${0.07 + rnd() * 0.16})`
      : `rgba(${shade},${shade * 0.7},${shade * 0.5},${0.14 + rnd() * 0.3})`;
    ctx.lineWidth = 0.7 + rnd() * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    const a2 = a + (rnd() - 0.5) * 0.22;
    ctx.lineTo(cx + Math.cos(a2) * r1, cy + Math.sin(a2) * r1);
    ctx.stroke();
  }

  // limbal ring
  ctx.strokeStyle = 'rgba(10,5,2,0.9)';
  ctx.lineWidth = R * 0.085;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.95, 0, Math.PI * 2);
  ctx.stroke();

  // collarette
  ctx.strokeStyle = 'rgba(122,84,48,0.22)';
  ctx.lineWidth = R * 0.05;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.36, 0, Math.PI * 2);
  ctx.stroke();

  return tex(c, 1, true);
}

/** Lips: warm rose with vertical striations and a wet highlight. */
export function lipTexture(size = 512) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(9090);
  ctx.fillStyle = '#c1706d';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 500; i++) {
    const x = rnd() * size;
    const h = size * (0.2 + rnd() * 0.8);
    ctx.strokeStyle = `rgba(${120 + rnd() * 70},${40 + rnd() * 40},${40 + rnd() * 30},${0.1 + rnd() * 0.2})`;
    ctx.lineWidth = 0.8 + rnd() * 2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + (rnd() - 0.5) * 14, h);
    ctx.stroke();
  }
  blob(ctx, size * 0.5, size * 0.72, size * 0.3, '255,190,180', 0.22);
  blob(ctx, size * 0.5, size * 0.2, size * 0.25, '120,50,50', 0.22);
  return tex(c, 1, true);
}

/** Knit fabric for the tee. */
export function fabricTexture(size = 512) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(5150);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.lineWidth = 1;
  for (let i = 0; i < size; i += 4) {
    ctx.strokeStyle = `rgba(0,0,0,${0.05 + rnd() * 0.05})`;
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size * 0.5, size);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${0.06 + rnd() * 0.06})`;
    ctx.beginPath();
    ctx.moveTo(i, size);
    ctx.lineTo(i + size * 0.5, 0);
    ctx.stroke();
  }
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 14;
    d[i] = clamp(d[i] + n, 0, 255);
    d[i + 1] = clamp(d[i + 1] + n, 0, 255);
    d[i + 2] = clamp(d[i + 2] + n, 0, 255);
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, 4, true);
}

/** Hair: near-black with faint strand banding. */
export function hairTexture(size = 512) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(6161);
  ctx.fillStyle = '#f2f2f2';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 1400; i++) {
    const x = rnd() * size;
    ctx.strokeStyle = `rgba(${70 + rnd() * 90},${70 + rnd() * 90},${80 + rnd() * 90},${0.05 + rnd() * 0.2})`;
    ctx.lineWidth = 0.5 + rnd() * 2.6;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rnd() - 0.5) * 20, size * 0.33, x + (rnd() - 0.5) * 20, size * 0.66, x + (rnd() - 0.5) * 24, size);
    ctx.stroke();
  }
  return tex(c, 2, true);
}

/** Soft studio backdrop gradient. */
export function backdropTexture(size = 1024) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size * 0.5, size * 0.34, size * 0.05, size * 0.5, size * 0.5, size * 0.78);
  g.addColorStop(0, '#6b5a54');
  g.addColorStop(0.45, '#3b312e');
  g.addColorStop(1, '#14100f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
