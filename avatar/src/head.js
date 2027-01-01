// The head of Aarushi.
//
// The skull is sculpted from a sphere (jaw, cheeks, brow, nose, lips, eye
// sockets).  The face itself is painted into a texture that is wrapped onto
// the sculpt with a cylindrical unwrap, so eyes, brows and lips sit exactly
// where they should.  The irises are real 3D geometry on top of that.
//
//   +X right, +Y up, +Z forward (the direction the face looks).
import * as THREE from 'three';
import { gauss, smoothstep, mulberry32, blob } from './util.js?v=r3-2027-01-01';
import { lipTexture } from './textures.js?v=r3-2027-01-01';

export const RX = 0.632;
export const RY = 0.905;
export const RZ = 0.80;

export const EYE_X = 0.228;
export const EYE_Y = 0.132;

// the eye opening, in face units
export const EYE_HALF_W = 0.104;
export const EYE_TOP = 0.044;
export const EYE_BOT = 0.036;

const SKIN = '#9a6845';
const sgn = (x) => (x < 0 ? -1 : 1);

/**
 * Deform a unit direction into the surface of the skull.
 * Pure function, so features can be placed exactly on the surface.
 */
export function sculptPoint(n, out = new THREE.Vector3()) {
  let x = n.x * RX;
  let y = n.y * RY;
  let z = n.z * RZ;

  const fm = smoothstep(-0.15, 0.45, z);
  const side = sgn(x);

  // ---- overall head mass -------------------------------------------------
  const t = Math.pow(Math.min(1, Math.max(0, (-0.02 - y) / 0.9)), 1.25);
  x *= 1 - 0.455 * t;
  z *= 1 - 0.16 * t;
  const back = gauss(z + 0.55, 0, 0.42);
  x *= 1 + 0.05 * back;
  y *= 1 + 0.03 * back;
  y *= 1 + 0.04 * gauss(y - 0.8, 0, 0.3);

  // ---- cheeks, brow, jaw -------------------------------------------------
  let g = gauss(x - side * 0.40, 0, 0.19) * gauss(y + 0.02, 0, 0.21);
  z += 0.045 * g * fm;
  g = gauss(x - side * 0.33, 0, 0.16) * gauss(y + 0.24, 0, 0.15);
  z -= 0.022 * g * fm;
  g = gauss(y - 0.255, 0, 0.105) * gauss(Math.abs(x) - 0.26, 0, 0.24);
  z += 0.028 * g * fm;
  g = gauss(Math.abs(x) - 0.58, 0, 0.13) * gauss(y - 0.24, 0, 0.3);
  z -= 0.02 * g * fm;
  g = gauss(x, 0, 0.17) * gauss(y + 0.585, 0, 0.2);
  z += 0.05 * g * fm;
  g = gauss(x, 0, 0.3) * gauss(y + 0.74, 0, 0.11);
  z -= 0.012 * g * fm;

  // ---- eye sockets --------------------------------------------------------
  for (const s of [-1, 1]) {
    const d = Math.hypot(x - s * EYE_X, y - EYE_Y);
    const crater = 0.105 * Math.pow(Math.max(0, 1 - Math.pow(d / 0.175, 2)), 2);
    z -= crater * fm;
  }

  // ---- nose --------------------------------------------------------------
  g = gauss(x, 0, 0.078) * gauss(y - 0.03, 0, 0.23);
  z += 0.062 * g * fm;
  g = gauss(x, 0, 0.086) * gauss(y + 0.142, 0, 0.082);
  z += 0.096 * g * fm;
  g = gauss(x - side * 0.086, 0, 0.055) * gauss(y + 0.168, 0, 0.07);
  z += 0.034 * g * fm;
  g = gauss(x, 0, 0.075) * gauss(y + 0.115, 0, 0.045);
  z -= 0.028 * g * fm;

  // ---- mouth -------------------------------------------------------------
  g = gauss(x, 0, 0.06) * gauss(y + 0.255, 0, 0.045);
  z -= 0.014 * g * fm;
  g = gauss(x, 0, 0.2) * gauss(y + 0.285, 0, 0.055);
  z += 0.02 * g * fm; // mound above the upper lip
  g = gauss(x, 0, 0.21) * gauss(y + 0.338, 0, 0.03);
  z -= 0.028 * g * fm; // the crease of the mouth
  g = gauss(x, 0, 0.2) * gauss(y + 0.385, 0, 0.055);
  z += 0.03 * g * fm; // lower lip
  g = gauss(x, 0, 0.19) * gauss(y + 0.5, 0, 0.08);
  z -= 0.014 * g * fm;

  // a soft, rounded chin
  g = gauss(x, 0, 0.19) * gauss(y + 0.70, 0, 0.14);
  z += 0.055 * g * fm;
  g = gauss(Math.abs(x) - 0.16, 0, 0.11) * gauss(y + 0.80, 0, 0.09);
  z -= 0.02 * g * fm;

  // ---- forehead ----------------------------------------------------------
  g = gauss(y - 0.55, 0, 0.28) * gauss(Math.abs(x) - 0.3, 0, 0.4);
  z += 0.012 * g * fm;

  out.set(x, y, z);
  return out;
}

export function unwrapUV(p) {
  const u = Math.atan2(p.z, p.x) / (Math.PI * 2) + 0.5;
  const v = (p.y + 1.15) / 2.3;
  return [u, v];
}

/** Build the sculpted skull with cylindrical UVs. */
export function buildHeadGeometry(widthSeg = 148, heightSeg = 112) {
  const geo = new THREE.SphereGeometry(1, widthSeg, heightSeg);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const n = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(pos, i).normalize();
    sculptPoint(n, p);
    pos.setXYZ(i, p.x, p.y, p.z);
    const [u, v] = unwrapUV(p);
    uv.setXY(i, u, v);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * A lookup of the face surface.
 *
 * For a point (x, y) on the face it returns the depth z of the sculpt and the
 * texture coordinates of the mesh there.  It is built by splatting the mesh
 * vertices into a grid, so the painted face always lines up exactly with the
 * geometry underneath it.
 */
export class FaceSurface {
  constructor(geo, res = 256) {
    this.res = res;
    this.x0 = -0.84;
    this.x1 = 0.84;
    this.y0 = -1.16;
    this.y1 = 1.16;

    const n = res * res;
    this.u = new Float32Array(n);
    this.v = new Float32Array(n);
    this.zz = new Float32Array(n);
    const dist = new Float32Array(n).fill(Infinity);

    const pos = geo.attributes.position;
    const uvA = geo.attributes.uv;
    const cellX = (this.x1 - this.x0) / res;
    const cellY = (this.y1 - this.y0) / res;
    const R = 3;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      // only the front of the head takes part: the back of the skull has the
      // same (x, y) footprint and would fight with the face
      if (z < 0.2) continue;
      const ci = Math.floor((x - this.x0) / cellX);
      const cj = Math.floor((y - this.y0) / cellY);
      for (let dj = -R; dj <= R; dj++) {
        for (let di = -R; di <= R; di++) {
          const ii = ci + di;
          const jj = cj + dj;
          if (ii < 0 || ii >= res || jj < 0 || jj >= res) continue;
          const cx = this.x0 + (ii + 0.5) * cellX;
          const cy = this.y0 + (jj + 0.5) * cellY;
          const d = (cx - x) * (cx - x) + (cy - y) * (cy - y);
          const idx = jj * res + ii;
          if (d < dist[idx] - 1e-7 || (Math.abs(d - dist[idx]) <= 1e-7 && z > this.zz[idx])) {
            dist[idx] = d;
            this.u[idx] = uvA.getX(i);
            this.v[idx] = uvA.getY(i);
            this.zz[idx] = z;
          }
        }
      }
    }

    // fill the cells no vertex reached
    for (let j = 0; j < res; j++) {
      for (let i = 0; i < res; i++) {
        const idx = j * res + i;
        if (Number.isFinite(dist[idx])) continue;
        let su = 0, sv = 0, sz = 0, c = 0;
        for (let dj = -4; dj <= 4; dj++) {
          for (let di = -4; di <= 4; di++) {
            const ii = i + di, jj = j + dj;
            if (ii < 0 || ii >= res || jj < 0 || jj >= res) continue;
            const k = jj * res + ii;
            if (!Number.isFinite(dist[k])) continue;
            su += this.u[k];
            sv += this.v[k];
            sz += this.zz[k];
            c++;
          }
        }
        if (c) {
          this.u[idx] = su / c;
          this.v[idx] = sv / c;
          this.zz[idx] = sz / c;
        } else {
          this.u[idx] = 0.75;
          this.v[idx] = 0.5;
          this.zz[idx] = 0.55;
        }
      }
    }
  }

  /** Smooth the field a little: the nearest-vertex rule leaves small kinks. */
  smooth() {
    const { res } = this;
    const fields = [this.u, this.v, this.zz];
    const tmp = new Float32Array(res * res);
    for (let pass = 0; pass < 3; pass++) {
      for (const f of fields) {
        for (let j = 0; j < res; j++) {
          for (let i = 0; i < res; i++) {
            let sum = 0;
            let n = 0;
            for (let dj = -1; dj <= 1; dj++) {
              for (let di = -1; di <= 1; di++) {
                const ii = i + di;
                const jj = j + dj;
                if (ii < 0 || ii >= res || jj < 0 || jj >= res) continue;
                sum += f[jj * res + ii];
                n++;
              }
            }
            tmp[j * res + i] = sum / n;
          }
        }
        f.set(tmp);
      }
    }
  }

  /** Depth of the face at (x, y), bilinearly interpolated. */
  z(x, y) {
    const { res, zz, x0, x1, y0, y1 } = this;
    const fx = ((x - x0) / (x1 - x0)) * res - 0.5;
    const fy = ((y - y0) / (y1 - y0)) * res - 0.5;
    const i0 = Math.floor(fx);
    const j0 = Math.floor(fy);
    const tx = fx - i0;
    const ty = fy - j0;
    const at = (i, j) => {
      const ii = Math.min(res - 1, Math.max(0, i));
      const jj = Math.min(res - 1, Math.max(0, j));
      return zz[jj * res + ii];
    };
    const a = at(i0, j0) * (1 - tx) + at(i0 + 1, j0) * tx;
    const b = at(i0, j0 + 1) * (1 - tx) + at(i0 + 1, j0 + 1) * tx;
    return a * (1 - ty) + b * ty;
  }

  /** Texture coordinates of the mesh at the face point (x, y). */
  uv(x, y) {
    const { res, u, v, x0, x1, y0, y1 } = this;
    const fx = ((x - x0) / (x1 - x0)) * res - 0.5;
    const fy = ((y - y0) / (y1 - y0)) * res - 0.5;
    const i0 = Math.floor(fx);
    const j0 = Math.floor(fy);
    const tx = fx - i0;
    const ty = fy - j0;
    const at = (arr, i, j) => {
      const ii = Math.min(res - 1, Math.max(0, i));
      const jj = Math.min(res - 1, Math.max(0, j));
      return arr[jj * res + ii];
    };
    const au = at(u, i0, j0) * (1 - tx) + at(u, i0 + 1, j0) * tx;
    const bu = at(u, i0, j0 + 1) * (1 - tx) + at(u, i0 + 1, j0 + 1) * tx;
    const av = at(v, i0, j0) * (1 - tx) + at(v, i0 + 1, j0) * tx;
    const bv = at(v, i0, j0 + 1) * (1 - tx) + at(v, i0 + 1, j0 + 1) * tx;
    return [au * (1 - ty) + bu * ty, av * (1 - ty) + bv * ty];
  }

  /** Face coordinates (x, y) to texture pixels. */
  project(x, y, W, H) {
    const [u, v] = this.uv(x, y);
    return [u * W, v * H];
  }
}

/**
 * Paint the face: skin, brows, lips, nostrils, blush and moles.
 * Everything is drawn in face coordinates and projected onto the unwrap.
 */
export function paintFace(surface, W = 3072, H = 1536) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const rnd = mulberry32(8123);

  // ---- base skin ---------------------------------------------------------
  ctx.fillStyle = SKIN;
  ctx.fillRect(0, 0, W, H);

  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, 'rgba(112,80,62,0.32)');
  g.addColorStop(0.35, 'rgba(255,206,176,0.10)');
  g.addColorStop(0.75, 'rgba(255,206,176,0.10)');
  g.addColorStop(1, 'rgba(112,80,62,0.32)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // fine grain
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 5;
    d[i] = Math.min(255, d[i] + n);
    d[i + 1] = Math.min(255, d[i + 1] + n * 0.9);
    d[i + 2] = Math.min(255, d[i + 2] + n * 0.8);
  }
  ctx.putImageData(img, 0, 0);

  // ---- the features are drawn on their own layer and softened ----------
  const layer = document.createElement('canvas');
  layer.width = W;
  layer.height = H;
  const lc = layer.getContext('2d');

  const P = (x, y) => surface.project(x, y, W, H);

  /** A closed path through face-space points. */
  const path = (c, pts) => {
    c.beginPath();
    pts.forEach(([x, y], i) => {
      const [px, py] = P(x, y);
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    });
    c.closePath();
  };

  /** A soft blob of colour. */
  const soft = (c, x, y, r, color, alpha) => {
    const [px, py] = P(x, y);
    const rr = r * (W / 3072) * 2.4;
    const grad = c.createRadialGradient(px, py, 0, px, py, rr);
    grad.addColorStop(0, `rgba(${color},${alpha})`);
    grad.addColorStop(0.6, `rgba(${color},${alpha * 0.45})`);
    grad.addColorStop(1, `rgba(${color},0)`);
    c.fillStyle = grad;
    c.beginPath();
    c.arc(px, py, rr, 0, Math.PI * 2);
    c.fill();
  };

  // ---- modelling of the face --------------------------------------------
  soft(lc, 0, 0.2, 0.30, '255,208,182', 0.14);
  soft(lc, -0.40, -0.02, 0.24, '192,92,84', 0.22);
  soft(lc, 0.40, -0.02, 0.24, '192,92,84', 0.22);
  soft(lc, 0, -0.04, 0.17, '200,100,88', 0.18);
  soft(lc, 0, -0.36, 0.17, '206,110,100', 0.16);
  soft(lc, 0, 0.4, 0.16, '150,98,78', 0.12);
  soft(lc, 0, -0.64, 0.26, '144,90,70', 0.18);
  soft(lc, 0, -0.205, 0.10, '150,92,72', 0.22); // under the nose
  for (const s of [-1, 1]) {
    soft(lc, s * 0.235, 0.238, 0.15, '144,94,74', 0.18);
    soft(lc, s * 0.235, 0.13, 0.17, '132,84,66', 0.26);
    soft(lc, s * 0.235, 0.06, 0.13, '146,96,76', 0.16);
    soft(lc, s * 0.235, -0.035, 0.11, '156,104,82', 0.12);
  }

  // ---- brows -------------------------------------------------------------
  for (const s of [-1, 1]) {
    const top = [];
    const bottom = [];
    const steps = 34;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = s * (0.075 + t * 0.255);
      const y = 0.238 + Math.sin(Math.pow(t, 0.85) * Math.PI) * 0.036 - t * t * 0.032;
      const w = 0.0145 * Math.sin(Math.pow(t, 0.9) * Math.PI) ** 0.6 + 0.001;
      top.push([x, y + w]);
      bottom.push([x, y - w]);
    }
    lc.fillStyle = '#31201a';
    lc.save();
    lc.filter = 'blur(1.6px)';
    path(lc, top.concat(bottom.reverse()));
    lc.fill();
    lc.restore();
  }

  // ---- eyes --------------------------------------------------------------
  for (const s of [-1, 1]) {
    const ex = s * EYE_X;
    const ey = EYE_Y;

    /** The almond of the eye opening, as an upper and a lower edge. */
    const upper = (u) => ey + EYE_TOP * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.2)), 0.8);
    const lower = (u) => ey - EYE_BOT * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.4)), 0.85);
    const edgeAt = (u) => [ex + u * EYE_HALF_W, upper(u)];

    // the outline of the opening
    const outline = [];
    for (let i = 0; i <= 40; i++) {
      const u = -1 + (i / 40) * 2;
      outline.push([ex + u * EYE_HALF_W, upper(u)]);
    }
    for (let i = 40; i >= 0; i--) {
      const u = -1 + (i / 40) * 2;
      outline.push([ex + u * EYE_HALF_W, lower(u)]);
    }

    // the white of the eye, shaded towards the top and in the corners
    path(lc, outline);
    lc.save();
    lc.clip();
    const [gx, gy] = P(ex, ey);
    const grad = lc.createLinearGradient(gx, gy + 90, gx, gy - 70);
    grad.addColorStop(0, '#a89a94');
    grad.addColorStop(0.38, '#d2c7c0');
    grad.addColorStop(1, '#eee7e1');
    lc.fillStyle = grad;
    lc.fillRect(gx - 500, gy - 500, 1000, 1000);
    const cg = lc.createLinearGradient(gx - 130, gy, gx + 130, gy);
    cg.addColorStop(0, 'rgba(122,92,78,0.6)');
    cg.addColorStop(0.24, 'rgba(122,92,78,0)');
    cg.addColorStop(0.76, 'rgba(122,92,78,0)');
    cg.addColorStop(1, 'rgba(122,92,78,0.6)');
    lc.fillStyle = cg;
    lc.fillRect(gx - 500, gy - 500, 1000, 1000);
    lc.restore();

    // the lashes: a tapered band just inside the upper lid
    const lashTop = [];
    const lashBottom = [];
    for (let i = 0; i <= 40; i++) {
      const u = -1 + (i / 40) * 2;
      const [x, y] = edgeAt(u);
      const thick = 0.023 * Math.pow(Math.max(0, 1 - Math.abs(u)), 0.45);
      lashTop.push([x, y]);
      lashBottom.push([x, y - thick]);
    }
    lc.fillStyle = '#1a100c';
    path(lc, lashTop.concat(lashBottom.reverse()));
    lc.fill();

    // the line of the lower lid
    lc.strokeStyle = 'rgba(102,60,42,0.62)';
    lc.lineWidth = 4;
    lc.beginPath();
    for (let i = 0; i <= 40; i++) {
      const u = -1 + (i / 40) * 2;
      const [px, py] = P(ex + u * EYE_HALF_W, lower(u));
      if (i === 0) lc.moveTo(px, py);
      else lc.lineTo(px, py);
    }
    lc.stroke();

    // the crease of the upper lid, a soft line above the eye
    lc.save();
    lc.filter = 'blur(2.2px)';
    lc.strokeStyle = 'rgba(126,78,58,0.5)';
    lc.lineWidth = 7;
    lc.beginPath();
    for (let i = 0; i <= 40; i++) {
      const u = -0.86 + (i / 40) * 1.72;
      const [x, y] = edgeAt(u);
      const [px, py] = P(x, y + 0.030 + 0.014 * Math.cos(u * 1.6));
      if (i === 0) lc.moveTo(px, py);
      else lc.lineTo(px, py);
    }
    lc.stroke();
    lc.restore();

    // the tear duct in the corner of the eye
    soft(lc, ex - s * EYE_HALF_W * 0.9, ey - 0.004, 0.022, '186,98,92', 0.55);
  }

  // ---- nose --------------------------------------------------------------
  for (const s of [-1, 1]) {
    const [px, py] = P(s * 0.055, -0.193);
    const grad = lc.createRadialGradient(px, py, 0, px, py, 14);
    grad.addColorStop(0, 'rgba(76,40,26,0.85)');
    grad.addColorStop(1, 'rgba(76,40,26,0)');
    lc.fillStyle = grad;
    lc.beginPath();
    lc.ellipse(px, py, 14, 7, s * 0.35, 0, Math.PI * 2);
    lc.fill();
  }

  // ---- lips --------------------------------------------------------------
  const lipUpper = [];
  const lipLower = [];
  const steps = 56;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const c = Math.cos(t);
    const sn = Math.sin(t);
    const taper = Math.pow(Math.abs(sn), 0.45);
    const x = c * 0.147;
    const bow = 1 - 0.3 * Math.exp(-Math.pow(c / 0.28, 2));
    lipUpper.push([x, -0.335 + (sn > 0 ? 0.06 * bow * taper : 0)]);
    lipLower.push([x, -0.335 - (sn < 0 ? 0.072 * taper : 0)]);
  }
  lc.save();
  path(lc, lipUpper.concat(lipLower.slice().reverse()));
  lc.clip();
  const [mx, my] = P(0, -0.335);
  const lg = lc.createLinearGradient(mx, my - 46, mx, my + 52);
  lg.addColorStop(0, '#7c4340');
  lg.addColorStop(0.42, '#93514d');
  lg.addColorStop(0.55, '#854844');
  lg.addColorStop(1, '#a2605a');
  lc.fillStyle = lg;
  lc.fillRect(mx - 260, my - 120, 520, 240);
  // a highlight on the lower lip
  soft(lc, 0, -0.372, 0.05, '255,206,198', 0.26);
  lc.restore();

  // the line of the mouth
  lc.strokeStyle = 'rgba(84,32,34,0.62)';
  lc.lineWidth = 3;
  lc.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const x = Math.cos(t) * 0.144;
    const [px, py] = P(x, -0.335);
    if (i === 0) lc.moveTo(px, py);
    else lc.lineTo(px, py);
  }
  lc.stroke();

  // ---- moles -------------------------------------------------------------
  const moles = [
    [0.47, -0.13, 3.6],
    [-0.5, 0.03, 2.8],
    [0.29, 0.41, 2.6],
  ];
  for (const [x, y, r] of moles) {
    const [px, py] = P(x, y);
    lc.fillStyle = 'rgba(74,40,26,0.9)';
    lc.beginPath();
    lc.arc(px, py, r, 0, Math.PI * 2);
    lc.fill();
  }

  // soften everything a little
  ctx.filter = 'blur(1.3px)';
  ctx.drawImage(layer, 0, 0);
  ctx.filter = 'none';

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  // the paint is authored with v running top to bottom, so no flip
  texture.flipY = false;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return { texture, canvas };
}

/** Ear: a flattened shell with a darker inner bowl. */
function buildEar(side) {
  const g = new THREE.Group();
  const skin = new THREE.MeshPhysicalMaterial({
    color: 0xbb8159,
    roughness: 0.65,
    sheen: 0.35,
    sheenColor: new THREE.Color(0xffd9c0),
  });

  const outer = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 20), skin);
  outer.scale.set(0.42, 1.0, 0.72);
  g.add(outer);

  const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 14), skin);
  lobe.position.y = -0.105;
  lobe.scale.set(0.42, 0.9, 0.7);
  g.add(lobe);

  const bowl = new THREE.Mesh(
    new THREE.SphereGeometry(0.062, 18, 14),
    new THREE.MeshStandardMaterial({ color: 0x8f5a3d, roughness: 0.8 })
  );
  bowl.position.set(side * 0.012, 0.005, 0.045);
  bowl.scale.set(0.5, 1.15, 0.5);
  g.add(bowl);

  g.position.set(side * 0.615, -0.015, -0.075);
  g.rotation.set(0.12, side * -1.25, side * 0.18);
  return g;
}

/** The small bindi on the forehead. */
function buildBindi(surface) {
  const z = surface.z(0, 0.365);
  const bindi = new THREE.Mesh(
    new THREE.SphereGeometry(0.024, 20, 16),
    new THREE.MeshStandardMaterial({ color: 0x2b0f16, roughness: 0.4, metalness: 0.05 })
  );
  bindi.scale.set(1, 1, 0.45);
  bindi.position.set(0, 0.365, z - 0.002);
  return bindi;
}

/** Assemble the head. */
export function buildHead() {
  const group = new THREE.Group();
  const geo = buildHeadGeometry();
  const surface = new FaceSurface(geo);
  surface.smooth();

  const face = paintFace(surface);

  const skinMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: face.texture,
    roughness: 0.66,
    metalness: 0,
    clearcoat: 0.1,
    clearcoatRoughness: 0.65,
    sheen: 0.4,
    sheenRoughness: 0.85,
    sheenColor: new THREE.Color(0xffc9a8),
    envMapIntensity: 0.55,
  });

  const head = new THREE.Mesh(geo, skinMat);
  group.add(head);

  group.add(buildEar(1), buildEar(-1));
  group.add(buildBindi(surface));

  // neck
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.4, 0.6, 36, 1, true),
    skinMat
  );
  neck.position.y = -0.95;
  neck.scale.set(1.06, 1, 0.9);
  group.add(neck);

  return { group, head, surface, skinMat, faceCanvas: face.canvas };
}

export { lipTexture };
