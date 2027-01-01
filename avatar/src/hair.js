// Hair for Aarushi.
//
// A smooth hair volume is grown from the scalp: it starts at the hairline,
// slides down the skull, then hangs as a curtain over the shoulders.  Fine
// strands are then laid over that volume for texture.
//
// "loose" – long centre-parted hair (the breakfast photograph)
// "bun"   – hair gathered into a high bun (the ear photograph)
import * as THREE from 'three';
import { sculptPoint } from './head.js?v=r3-2027-01-01';
import { mulberry32, smoothstep } from './util.js?v=r3-2027-01-01';
import { hairTexture } from './textures.js?v=r3-2027-01-01';

const TAU = Math.PI * 2;
const PART_GAP = 0.075; // the width of the parting at the front

/** Hairline height at a given azimuth. phi = PI/2 faces forward. */
function hairline(phi, style) {
  const d = Math.abs(
    Math.atan2(Math.sin(phi - Math.PI / 2), Math.cos(phi - Math.PI / 2))
  );
  // the hairline runs across the forehead, drops at the temples and reaches
  // the nape at the back of the neck
  const knots =
    style === 'bun'
      ? [[0, 0.44], [0.5, 0.36], [1.0, 0.10], [1.7, -0.26], [Math.PI, -0.46]]
      : [[0, 0.40], [0.6, 0.35], [1.2, 0.10], [2.0, -0.32], [Math.PI, -0.58]];

  let hl = knots[knots.length - 1][1];
  for (let i = 0; i < knots.length - 1; i++) {
    const [d0, y0] = knots[i];
    const [d1, y1] = knots[i + 1];
    if (d >= d0 && d <= d1) {
      const t = smoothstep(d0, d1, d);
      hl = y0 + (y1 - y0) * t;
      break;
    }
  }
  // a slightly uneven hairline reads as hair rather than a helmet
  hl += 0.009 * Math.sin(phi * 7.0) + 0.006 * Math.sin(phi * 13.0 + 1.3);
  return hl;
}

/** Point on the skull surface, pushed out by `off` along the radial direction. */
function surface(phi, theta, off = 0) {
  const n = new THREE.Vector3(
    -Math.cos(phi) * Math.sin(theta),
    Math.cos(theta),
    Math.sin(phi) * Math.sin(theta)
  );
  const p = sculptPoint(n).clone();
  return p.addScaledVector(n, off);
}

/** The polar angle on the skull where the surface reaches a given height. */
function thetaAtY(phi, y) {
  let lo = 0.02;
  let hi = Math.PI - 0.02;
  const n = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < 13; i++) {
    const mid = (lo + hi) / 2;
    n.set(-Math.cos(phi) * Math.sin(mid), Math.cos(mid), Math.sin(phi) * Math.sin(mid));
    sculptPoint(n, p);
    if (p.y > y) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * The azimuth of the parting line at a given point along it.
 * q = 0 is the front hairline, q = 0.5 the crown, q = 1 the nape.
 */
function partingPhi(q) {
  return Math.PI / 2 + Math.PI * smoothstep(0.25, 0.75, q);
}

/** The polar angle of the parting line at a given point along it. */
function partingTheta(q, style) {
  const front = thetaAtY(Math.PI / 2, hairline(Math.PI / 2, style));
  const back = thetaAtY(3 * Math.PI / 2, hairline(3 * Math.PI / 2, style));
  if (q < 0.5) return front * (1 - smoothstep(0, 0.5, q));
  return back * smoothstep(0.5, 1, q);
}

/** The polar angle where the scalp meets the hairline at a given azimuth. */
function scalpEdge(phi, style) {
  let lo = 0.02;
  let hi = Math.PI - 0.02;
  const n = new THREE.Vector3();
  const p = new THREE.Vector3();
  const hl = hairline(phi, style);
  for (let i = 0; i < 13; i++) {
    const mid = (lo + hi) / 2;
    n.set(-Math.cos(phi) * Math.sin(mid), Math.cos(mid), Math.sin(phi) * Math.sin(mid));
    sculptPoint(n, p);
    if (p.y > hl) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** How far the scalp cap stands off the skull at a given fraction of its depth. */
function capSwell(r) {
  return 0.005 + 0.031 * (1 - Math.pow(Math.max(0, Math.min(1, r)), 1.6));
}

/** The height of a strand that lies on the scalp. */
function scalpLift(phi, theta, style) {
  const edge = scalpEdge(phi, style);
  return capSwell(theta / Math.max(1e-4, edge)) + 0.009;
}

/**
 * The path of the hair at a given azimuth.
 *
 * Hair does not fall straight down from the parting: it first runs along the
 * hairline around the side of the head, and only then leaves the skull and
 * hangs over the shoulder.
 */
function hairPath(phi0, style, lenScale = 1) {
  const pts = [];
  const tied = style === 'bun';

  // where along the head this lock of hair leaves the skull
  const phiFall = tied
    ? Math.min(Math.PI * 2.1, phi0 + 2.35)
    : Math.min(Math.PI * 1.5, phi0 + 0.82);
  const backness = Math.max(0, -Math.cos(phiFall - Math.PI / 2));

  const steps = tied ? 14 : 9;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const phi = phi0 + (phiFall - phi0) * t;
    const th = thetaAtY(phi, hairline(phi, style));
    const r = tied ? 0.008 + 0.05 * t : 0.006 + 0.03 * t * t;
    pts.push({ p: surface(phi, th, r), r });
  }

  if (tied) return pts;

  // from here the hair falls free
  const last = pts[pts.length - 1].p.clone();
  const outward = new THREE.Vector3(last.x, 0, last.z + 0.05).normalize();
  const aside = new THREE.Vector3(last.x, 0, 0);
  if (aside.lengthSq() > 1e-6) aside.normalize();
  const forward = Math.max(0, Math.min(1, last.z / 0.45));

  const len = (1.5 + backness * 1.1 + 0.2 * Math.sin(phi0 * 3.1)) * lenScale;
  const hangSteps = 12;
  for (let i = 1; i <= hangSteps; i++) {
    const t = i / hangSteps;
    const p = last.clone();
    p.y -= len * t * 0.62;
    p.addScaledVector(outward, 0.05 * t + 0.07 * t * t);
    p.addScaledVector(aside, 0.13 * t * t);
    p.z += 0.1 * forward * t;
    const thick = 0.022 + 0.085 * t;
    pts.push({ p, r: thick });
  }
  return pts;
}

/** The hair volume: a smooth sheet built from those paths. */
function buildVolume(style, phiSegments = 116) {
  const rows = 22;
  const gap = style === 'bun' ? 0 : PART_GAP;
  const positions = [];
  const uvs = [];
  const indices = [];

  const phi0 = Math.PI / 2 + gap;
  const phi1 = Math.PI / 2 + TAU - gap;
  const span = phi1 - phi0;

  for (let i = 0; i <= phiSegments; i++) {
    const phi = phi0 + (i / phiSegments) * span;
    const path = hairPath(phi, style);
    // resample the path to a fixed number of rows
    for (let j = 0; j <= rows; j++) {
      const t = (j / rows) * (path.length - 1);
      const k = Math.min(path.length - 2, Math.floor(t));
      const f = t - k;
      const a = path[k];
      const b = path[k + 1];
      const x = a.p.x + (b.p.x - a.p.x) * f;
      const y = a.p.y + (b.p.y - a.p.y) * f;
      const z = a.p.z + (b.p.z - a.p.z) * f;
      const r = a.r + (b.r - a.r) * f;
      const outward = new THREE.Vector3(x, 0, z + 0.04).normalize();
      positions.push(x + outward.x * r, y, z + outward.z * r);
      uvs.push(i / phiSegments, j / rows);
    }
  }

  const stride = rows + 1;
  for (let i = 0; i < phiSegments; i++) {
    for (let j = 0; j < rows; j++) {
      const a = i * stride + j;
      const b = a + stride;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Tapered tube through a set of points. */
function strandMesh(points, r0, r1, radial = 6) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.3);
  const segs = Math.max(8, Math.min(18, points.length * 2));
  const geo = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const pos = geo.attributes.position;
  const frames = curve.computeFrenetFrames(segs, false);
  const P = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const r = r0 + (r1 - r0) * t;
    curve.getPointAt(Math.min(1, t), P);
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      if (idx >= pos.count) continue;
      pos.setXYZ(
        idx,
        P.x + (pos.getX(idx) - P.x) * r,
        P.y + (pos.getY(idx) - P.y) * r,
        P.z + (pos.getZ(idx) - P.z) * r
      );
    }
  }
  const uvAttr = geo.attributes.uv;
  for (let i = 0; i < uvAttr.count; i++) {
    uvAttr.setX(i, uvAttr.getX(i) * 7);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Merge a list of geometries that share the same attribute layout. */
function mergeGeometries(list) {
  let vCount = 0;
  let iCount = 0;
  for (const g of list) {
    vCount += g.attributes.position.count;
    iCount += g.index ? g.index.count : 0;
  }
  const position = new Float32Array(vCount * 3);
  const normal = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  const index = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);

  let vo = 0;
  let io = 0;
  for (const g of list) {
    const p = g.attributes.position;
    const nAttr = g.attributes.normal;
    const uvAttr = g.attributes.uv;
    position.set(p.array, vo * 3);
    if (nAttr) normal.set(nAttr.array, vo * 3);
    if (uvAttr) uv.set(uvAttr.array, vo * 2);
    const gi = g.index;
    for (let i = 0; i < gi.count; i++) index[io + i] = gi.array[i] + vo;
    vo += p.count;
    io += gi.count;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeVertexNormals();
  return geo;
}

/** Fine strands laid over the hair volume. */
function strands(style, count) {
  const rnd = mulberry32(8811);
  const geos = [];
  const gap = style === 'bun' ? 0 : PART_GAP;
  const phi0 = Math.PI / 2 + gap;
  const span = TAU - 2 * gap;

  for (let i = 0; i < count; i++) {
    const phi = phi0 + rnd() * span;
    const path = hairPath(phi, style);
    const skip = 8 + Math.floor(rnd() * 4);
    const pts = [];
    const jitter = (rnd() - 0.5) * 0.035;
    for (let k = skip; k < path.length; k += 1) {
      const item = path[k];
      const outward = new THREE.Vector3(item.p.x, 0, item.p.z + 0.04).normalize();
      pts.push(
        item.p
          .clone()
          .addScaledVector(outward, item.r * 0.92 + jitter)
          .add(
            new THREE.Vector3(
              Math.sin(k * 0.9 + i) * 0.012,
              0,
              Math.cos(k * 0.7 + i) * 0.012
            )
          )
      );
    }
    if (pts.length < 4) continue;
    geos.push(strandMesh(pts, 0.0075, 0.0016, 6));
  }
  return mergeGeometries(geos);
}

/**
 * Strands that lie over the scalp.
 *
 * Two families.  The first follows the parting itself, so the centre part
 * reads as a real line of scalp.  The second starts on the parting and sweeps
 * out and down to the hairline on either side, which is how hair leaves a
 * centre part.
 */
function scalpStrands(style, count) {
  const rnd = mulberry32(2211);
  const geos = [];

  // --- the parting line -------------------------------------------------
  const partCount = style === 'bun' ? 0 : Math.round(count * 0.16);
  for (let i = 0; i < partCount; i++) {
    const side = rnd() < 0.5 ? -1 : 1;
    const spread = 0.004 + rnd() * 0.028;
    const pts = [];
    const steps = 16;
    for (let k = 0; k <= steps; k++) {
      const q = k / steps;
      const phi = partingPhi(q);
      const th = partingTheta(q, style);
      const p = surface(phi, th, scalpLift(phi, th, style));
      // fan the strands out to either side of the parting
      p.x += side * spread * Math.sin(Math.PI * q) ** 0.7;
      pts.push(p);
    }
    geos.push(strandMesh(pts, 0.0055, 0.0018, 6));
  }

  // --- hair sweeping away from the parting ------------------------------
  const sweepCount = count - partCount;
  if (style === 'bun') {
    // the hair is combed back and gathered into the knot
    const knotPhi = 3 * Math.PI / 2 - 0.3;
    for (let i = 0; i < sweepCount; i++) {
      const side = rnd() < 0.5 ? -1 : 1;
      const phiStart = Math.PI / 2 + side * (0.35 + rnd() * 2.1);
      const pts = [];
      const steps = 16;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const u = smoothstep(0, 1, t);
        const phi = phiStart + (knotPhi - phiStart) * u;
        const edge = scalpEdge(phi, style);
        const th = edge + (0.36 - edge) * u;
        pts.push(surface(phi, th, scalpLift(phi, th, style) + 0.004));
      }
      geos.push(strandMesh(pts, 0.0062, 0.0022, 6));
    }
    return mergeGeometries(geos);
  }
  for (let i = 0; i < sweepCount; i++) {
    const side = rnd() < 0.5 ? -1 : 1;
    const qEnd = 0.42 + rnd() * 0.52;
    const s0 = smoothstep(0.25, 0.75, qEnd);
    // how far around the head the lock ends: right side stops at the back,
    // left side carries on past the back
    const d = side > 0 ? s0 + rnd() * (1 - s0) : rnd();
    const phiEnd = side > 0 ? Math.PI / 2 + d * Math.PI : 3 * Math.PI / 2 + d * Math.PI;
    const phiStart = partingPhi(qEnd);
    const thStart = partingTheta(qEnd, style);

    const pts = [];
    const steps = 18;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      let p;
      if (t < 0.45) {
        const pq = (t / 0.45) * qEnd;
        const pphi = partingPhi(pq);
        const pth = partingTheta(pq, style);
        p = surface(pphi, pth, scalpLift(pphi, pth, style));
      } else {
        const u = smoothstep(0, 1, (t - 0.45) / 0.55);
        const phi = phiStart + (phiEnd - phiStart) * u;
        const edge = scalpEdge(phi, style);
        const th = Math.min(thStart + (edge - thStart) * u, edge);
        p = surface(phi, th, scalpLift(phi, th, style));
      }
      pts.push(p);
    }
    geos.push(strandMesh(pts, 0.0068, 0.0016, 6));
  }
  return mergeGeometries(geos);
}

/** A knot of hair at the crown, built from spiralling strands. */
function bunKnot() {
  const rnd = mulberry32(555);
  const geos = [];
  const cx = -0.13;
  const cy = 0.66;
  const cz = -0.40;

  for (let i = 0; i < 160; i++) {
    const a0 = rnd() * TAU;
    const turns = 1.4 + rnd() * 1.6;
    const r0 = 0.175 + rnd() * 0.115;
    const pts = [];
    const steps = 6;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const a = a0 + turns * TAU * t;
      const r = r0 * (1 - 0.22 * t);
      pts.push(
        new THREE.Vector3(
          cx + Math.cos(a) * r,
          cy + (t - 0.5) * 0.32 + Math.sin(a * 2) * 0.035,
          cz + Math.sin(a) * r * 0.85
        )
      );
    }
    geos.push(strandMesh(pts, 0.0095, 0.0035, 6));
  }
  return mergeGeometries(geos);
}

/** The scalp: the part of the skull above the hairline. */
function buildCap(style, segments = 220) {
  const rows = 30;
  const positions = [];
  const uvs = [];
  const indices = [];

  const n = new THREE.Vector3();
  const p = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const phi = (i / segments) * TAU;
    const hl = hairline(phi, style);

    let thetaMax = 0.14;
    for (let t = 0.14; t < Math.PI - 0.05; t += 0.012) {
      n.set(-Math.cos(phi) * Math.sin(t), Math.cos(t), Math.sin(phi) * Math.sin(t));
      sculptPoint(n, p);
      if (p.y < hl) break;
      thetaMax = t;
    }
    for (let j = 0; j <= rows; j++) {
      const theta = (j / rows) * thetaMax;
      n.set(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
      sculptPoint(n, p);
      const swell = 0.005 + 0.031 * (1 - Math.pow(j / rows, 1.6));
      positions.push(p.x + n.x * swell, p.y + n.y * swell, p.z + n.z * swell);
      uvs.push(i / segments, j / rows);
    }
  }

  const stride = rows + 1;
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < rows; j++) {
      const a = i * stride + j;
      const b = a + stride;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build the hair.
 * Returns { group, update(t) } where update animates the sway.
 */
export function buildHair(style = 'loose') {
  const group = new THREE.Group();

  const hairMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a090d,
    map: hairTexture(),
    roughness: 0.68,
    metalness: 0,
    clearcoat: 0.05,
    clearcoatRoughness: 0.7,
    sheen: 0.3,
    sheenRoughness: 0.62,
    sheenColor: new THREE.Color(0x4a4560),
    envMapIntensity: 0.22,
    side: THREE.DoubleSide,
  });

  const cap = new THREE.Mesh(buildCap(style), hairMat);
  group.add(cap);

  const volume = new THREE.Mesh(buildVolume(style), hairMat);
  group.add(volume);

  const detail = new THREE.Mesh(
    strands(style, style === 'bun' ? 190 : 430),
    hairMat
  );
  group.add(detail);

  const scalp = new THREE.Mesh(scalpStrands(style, style === 'bun' ? 160 : 420), hairMat);
  group.add(scalp);

  let knot = null;
  if (style === 'bun') {
    knot = new THREE.Mesh(bunKnot(), hairMat);
    group.add(knot);
  }

  const update = (t) => {
    const s = Math.sin(t * 0.9);
    group.rotation.z = s * 0.012;
    if (knot) knot.rotation.y = Math.sin(t * 0.4) * 0.05;
  };

  return { group, update, material: hairMat };
}
