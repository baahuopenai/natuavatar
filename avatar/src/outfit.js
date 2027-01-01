// Clothing and jewellery: the dusty-rose tee and the silver jhumka earrings.
import * as THREE from 'three';
import { fabricTexture } from './textures.js?v=r3-2027-01-01';

const TAU = Math.PI * 2;

// ---- the parametric surface of the tee -------------------------------------
// Hoisted to module scope so the NatuPy chest surface (body/chest.js) can be
// built to hug the shirt exactly: the physics panel shares the same radial
// profile, so the two always blend seamlessly.
export const TEE_Hem = -1.85;
export const TEE_SHOULDER = -0.95;

/** The height of the neckline at a given azimuth: lower at the front. */
export const teeTopY = (u) => -0.21 - 0.26 * Math.pow(Math.max(0, Math.cos(u)), 1.3);
/** The hem is lifted at the sides, where the short sleeves are. */
export const teeHemY = (u) => TEE_Hem + 0.46 * Math.pow(Math.abs(Math.sin(u)), 4);
/** How deep the garment is from front to back. */
export const teeDepth = (u) => 0.72 - 0.28 * Math.pow(Math.max(0, Math.cos(u)), 1.5);
export const teeShoulderR = (u) => 1.34 - 0.46 * Math.pow(Math.max(0, Math.cos(u)), 1.1);
export const teeWaistR = (u) => 1.12 - 0.36 * Math.pow(Math.max(0, Math.cos(u)), 1.2);

/** Surface point of the shirt body (v in 0.3..1), with the cloth wrinkles. */
export function teeSurfacePoint(u, v) {
  const ty = teeTopY(u);
  const hy = teeHemY(u);
  let y;
  let rx;
  let rz;
  if (v < 0.3) {
    // the collar opening and the shoulder slope
    const t = v / 0.3;
    y = ty + (TEE_SHOULDER - ty) * t;
    const e = t * t * (3 - 2 * t);
    rx = 0.42 + (teeShoulderR(u) - 0.42) * e;
    rz = 0.34 + (teeDepth(u) - 0.34) * e;
  } else {
    // the body of the shirt, down to the hem
    const t = (v - 0.3) / 0.7;
    y = TEE_SHOULDER + (hy - TEE_SHOULDER) * t;
    const e = t * t * (3 - 2 * t);
    const sh = teeShoulderR(u);
    const wa = teeWaistR(u);
    rx = sh + (wa - sh) * e;
    rz = teeDepth(u) * (1 - 0.16 * e);
  }
  // cloth wrinkles
  const wr =
    0.014 * Math.sin(u * 9 + v * 5.5) * v +
    0.009 * Math.sin(u * 17 - v * 3.1) * v;
  rx += wr;
  rz += wr;
  return [Math.sin(u) * rx, y, Math.cos(u) * rz, rx, rz];
}

/**
 * The tee: a swept tube with a scooped neckline, short sleeves over the
 * shoulders and a soft wrinkle in the cloth.
 */
export function buildTee(color = 0xc5878a) {
  const group = new THREE.Group();

  const cloth = new THREE.MeshPhysicalMaterial({
    color,
    map: fabricTexture(),
    roughness: 0.86,
    metalness: 0,
    sheen: 0.7,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color(0xffd9d4),
    side: THREE.DoubleSide,
  });
  const collarMat = cloth.clone();
  collarMat.color = new THREE.Color(color).multiplyScalar(0.88);
  collarMat.roughness = 0.95;

  const US = 84;
  const VS = 40;
  const positions = [];
  const uvs = [];
  const indices = [];
  const rim = [];

  for (let j = 0; j <= VS; j++) {
    const v = j / VS;
    for (let i = 0; i <= US; i++) {
      const u = (i / US) * TAU;
      const [x, y, z] = teeSurfacePoint(u, v);
      positions.push(x, y, z);
      uvs.push(i / US, v * 1.6);
      if (j === 0) rim.push(new THREE.Vector3(x, y, z));
    }
  }

  const stride = US + 1;
  for (let j = 0; j < VS; j++) {
    for (let i = 0; i < US; i++) {
      const a = j * stride + i;
      const b = a + stride;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const tee = new THREE.Mesh(geo, cloth);
  group.add(tee);

  // collar band along the neckline
  const collarCurve = new THREE.CatmullRomCurve3(rim, true, 'catmullrom', 0.4);
  const collar = new THREE.Mesh(new THREE.TubeGeometry(collarCurve, 110, 0.024, 7, true), collarMat);
  group.add(collar);

  // short sleeves over the shoulders
  const skin = new THREE.MeshPhysicalMaterial({
    color: 0xc08a63,
    roughness: 0.66,
    sheen: 0.5,
    sheenColor: new THREE.Color(0xffc9a8),
  });
  [-1, 1].forEach((s) => {
    const arm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.125, 0.92, 22, 1, true),
      skin
    );
    arm.position.set(s * 1.18, -1.82, 0.02);
    arm.rotation.z = s * 0.05;
    arm.rotation.x = -0.04;
    group.add(arm);
  });

  return { group, material: cloth };
}

/** A silver jhumka: hoop, dome, flared bell and a fringe of tiny bells. */
export function buildJhumka(side) {
  const group = new THREE.Group();
  const silver = new THREE.MeshPhysicalMaterial({
    color: 0xb9bcc6,
    metalness: 0.9,
    roughness: 0.33,
    clearcoat: 0.25,
  });

  const stud = new THREE.Mesh(new THREE.SphereGeometry(0.028, 16, 12), silver);
  stud.position.y = 0;
  group.add(stud);

  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.009, 8, 28), silver);
  hoop.position.y = -0.062;
  hoop.rotation.x = Math.PI / 2;
  group.add(hoop);

  // the bell: a domed top that flares into a cup
  const profile = [];
  const steps = 22;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    let r;
    let y;
    if (t < 0.32) {
      const k = t / 0.32;
      r = 0.020 + 0.040 * Math.sin(k * Math.PI * 0.5);
      y = -0.10 - 0.055 * k;
    } else {
      const k = (t - 0.32) / 0.68;
      r = 0.060 + 0.030 * Math.pow(k, 1.5);
      y = -0.155 - 0.105 * k;
    }
    profile.push(new THREE.Vector2(r, y));
  }
  const bell = new THREE.Mesh(new THREE.LatheGeometry(profile, 28), silver);
  group.add(bell);

  // little bells hanging from the rim
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 10, 8), silver);
    b.position.set(Math.cos(a) * 0.089, -0.272, Math.sin(a) * 0.089);
    group.add(b);
  }

  // connecting chain
  const chain = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.006, 0.06, 8),
    silver
  );
  chain.position.y = -0.09;
  group.add(chain);

  group.position.set(side * 0.615, -0.135, -0.02);
  group.scale.setScalar(0.72);
  group.rotation.y = side * -0.4;
  return group;
}
