// The eyes: a painted sclera on the face, a real iris and pupil in 3D that
// follow the pointer, and a lid that comes down to blink.
//
// The lid is a patch of skin lifted off the face.  Its texture is a copy of
// the matching part of the painted face, so the skin and the shading match
// exactly, with the lashes drawn along its edge.
import * as THREE from 'three';
import { irisTexture } from './textures.js?v=r3-2027-01-01';
import { EYE_X, EYE_Y, EYE_HALF_W, EYE_TOP, EYE_BOT } from './head.js?v=r3-2027-01-01';

/** A disc bent to follow the curvature of the face. */
function domedDisc(radius, surface, cx, cy, lift, segments = 48) {
  const geo = new THREE.CircleGeometry(radius, segments);
  const pos = geo.attributes.position;
  const z0 = surface.z(cx, cy);
  for (let i = 0; i < pos.count; i++) {
    const x = cx + pos.getX(i);
    const y = cy + pos.getY(i);
    pos.setZ(i, surface.z(x, y) - z0 + lift);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Height of the lid edge at a given horizontal offset from the eye centre. */
function edgeY(dx, blink) {
  const k = Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(dx) / EYE_HALF_W), 2));
  const almond = EYE_TOP * Math.pow(k, 0.55);
  const closed = EYE_BOT - 0.006;
  return EYE_Y + almond + (closed - almond) * blink;
}

/**
 * The upper lid: a curved patch of skin that slides down to blink.
 */
function buildLid(surface, side, faceCanvas) {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const ex = side * EYE_X;
  const halfW = EYE_HALF_W * 1.5;
  const topY = EYE_Y + 0.125;
  const lowY = EYE_Y - 0.02;

  // the part of the face texture that this patch covers
  const uvOf = (x, y) => surface.uv(x, y);
  const uOf = (x, y) => surface.uv(x, y)[0];
  const vOf = (x, y) => surface.uv(x, y)[1];
  let uMin = Infinity, uMax = -Infinity;
  for (let i = 0; i <= 24; i++) {
    const x = ex + (i / 24 - 0.5) * 2 * halfW;
    const u = uOf(x, EYE_Y);
    uMin = Math.min(uMin, u);
    uMax = Math.max(uMax, u);
  }
  const vMin = vOf(ex, lowY);
  const vMax = vOf(ex, topY);

  // copy that patch out of the face texture
  const FW = faceCanvas.width;
  const FH = faceCanvas.height;
  ctx.drawImage(
    faceCanvas,
    uMin * FW, vMin * FH, (uMax - uMin) * FW, (vMax - vMin) * FH,
    0, 0, W, H
  );

  // the skin below the lid edge (the face texture has the white sclera there)
  const skinAt = (x, y) => {
    const u = uOf(x, y);
    const v = vOf(x, y);
    const px = Math.round((u - uMin) / (uMax - uMin) * W);
    const py = Math.round((v - vMin) / (vMax - vMin) * H);
    return ctx.getImageData(
      Math.max(0, Math.min(W - 1, px)),
      Math.max(0, Math.min(H - 1, py)),
      1, 1
    ).data;
  };

  // paint the skin back over the area under the lash line
  const edgePath = (offset) => {
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const dx = (i / 40 - 0.5) * 2 * halfW;
      const x = ex + dx;
      const y = edgeY(dx, 0) + offset;
      const u = uOf(x, y);
      const v = vOf(x, y);
      const px = ((u - uMin) / (uMax - uMin)) * W;
      const py = ((v - vMin) / (vMax - vMin)) * H;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  };

  const sample = skinAt(ex, EYE_Y + EYE_TOP + 0.035);
  ctx.save();
  edgePath(0.02);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fillStyle = `rgb(${sample[0]},${sample[1]},${sample[2]})`;
  ctx.fill();
  ctx.restore();

  // the lashes along the edge of the lid
  ctx.save();
  edgePath(0.004);
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#170e0b';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();

  // a second, finer row of lashes
  ctx.save();
  edgePath(0.016);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(23,14,11,0.6)';
  ctx.stroke();
  ctx.restore();

  // fade the patch out at the top and the sides so it merges with the face
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createLinearGradient(0, 0, 0, H);
  mask.addColorStop(0, 'rgba(0,0,0,0)');
  mask.addColorStop(0.16, 'rgba(0,0,0,1)');
  mask.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, W, H);
  const sideMask = ctx.createLinearGradient(0, 0, W, 0);
  sideMask.addColorStop(0, 'rgba(0,0,0,0)');
  sideMask.addColorStop(0.13, 'rgba(0,0,0,1)');
  sideMask.addColorStop(0.87, 'rgba(0,0,0,1)');
  sideMask.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sideMask;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 8;

  const material = new THREE.MeshPhysicalMaterial({
    map: texture,
    transparent: true,
    roughness: 0.62,
    metalness: 0,
    clearcoat: 0.12,
    sheen: 0.45,
    sheenColor: new THREE.Color(0xffc9a8),
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const COLS = 30;
  const ROWS = 16;
  const geo = new THREE.PlaneGeometry(1, 1, COLS, ROWS);
  const mesh = new THREE.Mesh(geo, material);

  const update = (blink) => {
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let j = 0; j <= ROWS; j++) {
      for (let i = 0; i <= COLS; i++) {
        const dx = (i / COLS - 0.5) * 2 * halfW;
        const x = ex + dx;
        const y0 = edgeY(dx, blink);
        const t = j / ROWS;
        const y = y0 + (topY - y0) * t;
        const z = surface.z(x, y) + 0.011;
        const idx = j * (COLS + 1) + i;
        pos.setXYZ(idx, x, y, z);

        const u = uOf(x, y);
        const v = vOf(x, y);
        uv.setXY(
          idx,
          (u - uMin) / (uMax - uMin),
          (v - vMin) / (vMax - vMin)
        );
      }
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    geo.computeVertexNormals();
  };

  update(0);

  return { mesh, update, material };
}

/**
 * Build both eyes.
 * Returns { group, update(gaze, blink) }.
 */
export function buildEyes(surface, faceCanvas) {
  const group = new THREE.Group();

  const irisMat = new THREE.MeshPhysicalMaterial({
    map: irisTexture(),
    roughness: 0.16,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
  });
  const pupilMat = new THREE.MeshStandardMaterial({
    color: 0x060403,
    roughness: 0.28,
  });
  const corneaMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.12,
    roughness: 0.02,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    depthWrite: false,
  });

  const eyes = [-1, 1].map((side) => {
    const ex = side * EYE_X;
    const ey = EYE_Y;
    const zc = surface.z(ex, ey);

    const pivot = new THREE.Group();
    pivot.position.set(ex, ey, zc + 0.005);

    const iris = new THREE.Mesh(domedDisc(0.0485, surface, ex, ey, 0.0), irisMat);
    iris.position.z = 0.004;
    pivot.add(iris);

    const pupil = new THREE.Mesh(domedDisc(0.0185, surface, ex, ey, 0.0014), pupilMat);
    pupil.position.z = 0.0046;
    pivot.add(pupil);

    const cornea = new THREE.Mesh(
      new THREE.SphereGeometry(0.0525, 32, 20, 0, Math.PI * 2, 0, 0.8),
      corneaMat
    );
    cornea.rotation.x = Math.PI / 2;
    cornea.position.z = 0.004;
    pivot.add(cornea);

    group.add(pivot);

    const lid = buildLid(surface, side, faceCanvas);
    group.add(lid.mesh);

    return { side, pivot, lid };
  });

  let lastBlink = -1;

  const update = (gaze, blink) => {
    eyes.forEach((e) => {
      const yaw = gaze.x * 0.11 * e.side * -1;
      const pitch = gaze.y * 0.08;
      e.pivot.rotation.y = yaw;
      e.pivot.rotation.x = pitch;
      e.pivot.position.x = e.side * EYE_X;
      e.pivot.position.y = EYE_Y;
    });
    if (Math.abs(blink - lastBlink) > 0.004) {
      eyes.forEach((e) => e.lid.update(blink));
      lastBlink = blink;
    }
  };

  return { group, update };
}
