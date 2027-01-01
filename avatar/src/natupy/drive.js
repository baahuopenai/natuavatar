// NatuPy drive — JavaScript port of natupy/drive.py (upstream 0.1.0, MIT),
// plus a rolling tracker that turns a live animated thorax into the same
// nine-number input the Python model consumes.
//
// Thorax frame: x = body's left, y = up, z = forward. Units m, s, rad.
// Upstream: https://github.com/mino-minomushi/NatuPy  (c) るー, MIT.

import { GRAVITY, AT_REST } from './model.js?v=r3-2027-01-01';

export const ARM_SWING_DEG = 62.0; // difference between the two upper arms that counts as 1

/** Arm input from the upper-arm angles seen from the thorax (degrees, hanging = 0, forward = +). */
export function armSwing(leftDeg, rightDeg) {
  return Math.max(-1.0, Math.min(1.0, (leftDeg - rightDeg) / ARM_SWING_DEG));
}

/** a^T b: the rotation from frame a to frame b, seen from the body. */
function relative(a, b) {
  const r = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += a[k][i] * b[k][j];
      r[i][j] = s;
    }
  }
  return r;
}

function rotationVector(r) {
  const axis = [r[2][1] - r[1][2], r[0][2] - r[2][0], r[1][0] - r[0][1]];
  const sine = Math.sqrt(axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2]) / 2;
  const angle = Math.atan2(sine, (r[0][0] + r[1][1] + r[2][2] - 1) / 2);
  const k = angle < 1e-6 ? 0.5 : angle / (2 * sine);
  return axis.map((t) => k * t);
}

/** Second derivatives of the cubic spline through y; the end frames repeat their neighbours. */
function splineSecondDerivative(y, h) {
  const n = y.length;
  const c = new Array(n).fill(0.0);
  const d = new Array(n).fill(0.0);
  for (let i = 1; i < n - 1; i++) {
    const m = 4 - c[i - 1];
    c[i] = 1 / m;
    d[i] = (6 * (y[i + 1] - 2 * y[i] + y[i - 1]) / (h * h) - d[i - 1]) / m;
  }
  const s = new Array(n).fill(0.0);
  for (let i = n - 2; i > 0; i--) s[i] = d[i] - c[i] * s[i + 1];
  s[0] = s[1];
  s[n - 1] = s[n - 2];
  return s;
}

/**
 * Return one nine-number drive per frame.
 *
 * positions  world position of the thorax origin (m, y up): on the midline of the trunk,
 *            placed so that the standing point N3 falls at SwayModel.rest["N3"]
 * rotations  3x3 row-wise matrices whose columns are the body's left, up and forward axes
 *            in the world (the same convention as natupy.drive.drive_from_poses)
 * loop       the frame after the last one is the first one again (in-place cycle)
 *
 * Accelerations are second derivatives, so smooth captured data before calling this.
 */
export function driveFromPoses(positions, rotations, fps, loop = false) {
  const n = positions.length;
  if (n !== rotations.length || n < 3 || !(fps > 0)) {
    throw new Error('need at least 3 frames, as many rotations as positions, and fps > 0');
  }
  if (loop) {
    const pad = 12;
    const index = [];
    for (let i = -pad; i < n + pad; i++) index.push(((i % n) + n) % n);
    const full = driveFromPoses(
      index.map((i) => positions[i]),
      index.map((i) => rotations[i]),
      fps,
    );
    return full.slice(pad, pad + n);
  }
  const h = 1.0 / fps;
  const acc = [0, 1, 2].map((i) => splineSecondDerivative(positions.map((p) => p[i]), h));
  const turn = [];
  for (let i = 0; i < rotations.length - 1; i++) {
    turn.push(rotationVector(relative(rotations[i], rotations[i + 1])).map((x) => x / h));
  }
  const omega = [turn[0],
    ...turn.slice(0, -1).map((s, i) => s.map((a, j) => (a + turn[i + 1][j]) / 2)),
    turn[turn.length - 1]];
  const alphaMid = turn.slice(0, -1).map((s, i) => s.map((a, j) => (turn[i + 1][j] - a) / h));
  const alpha = [alphaMid[0], ...alphaMid, alphaMid[alphaMid.length - 1]];
  return positions.map((_, i) => {
    const r = rotations[i];
    const a = acc.map((c) => c[i]);
    const world = [-a[0], -a[1] - GRAVITY, -a[2]];
    return [
      r[0][0] * world[0] + r[1][0] * world[1] + r[2][0] * world[2],
      r[0][1] * world[0] + r[1][1] * world[1] + r[2][1] * world[2],
      r[0][2] * world[0] + r[1][2] * world[1] + r[2][2] * world[2],
      ...omega[i], ...alpha[i],
    ];
  });
}

/**
 * Rolling-window drive estimator for live animation.
 *
 * Feed `push(position, rotation)` once per rendered frame with the thorax
 * pose (position in metres, y up; rotation as a row-wise 3x3 whose columns
 * are the body's left/up/forward axes). `drive()` returns the nine numbers
 * for the newest sample, computed exactly the way drive_from_poses computes
 * the last frame of a window: a cubic-spline second derivative over the
 * recent positions and a rotation-vector difference over the recent bases.
 */
export class DriveTracker {
  constructor({ window = 6, fps = 60 } = {}) {
    this.window = Math.max(4, window);
    this.nominalFps = fps;
    this.samples = []; // {pos: [x,y,z], R: [[...],[...],[...]]}
  }

  push(position, rotation) {
    this.samples.push({
      pos: [position[0], position[1], position[2]],
      R: rotation.map((row) => row.slice()),
    });
    if (this.samples.length > this.window) this.samples.shift();
  }

  clear() {
    this.samples.length = 0;
  }

  get warm() {
    return this.samples.length >= Math.min(4, this.window);
  }

  drive(dt) {
    const s = this.samples;
    if (!this.warm) return AT_REST;
    const h = Number.isFinite(dt) && dt > 0 ? dt : 1 / this.nominalFps;
    const n = s.length;
    // acceleration from the spline through the window, evaluated at the last sample
    const acc = [0, 1, 2].map((i) => splineSecondDerivative(s.map((k) => k.pos[i]), h)[n - 1]);
    // angular rate and acceleration from the two most recent relative rotations
    const turns = [];
    for (let i = 0; i < n - 1; i++) {
      turns.push(rotationVector(relative(s[i].R, s[i + 1].R)).map((x) => x / h));
    }
    const omega = turns[turns.length - 1];
    const alpha = turns.length >= 2
      ? turns[turns.length - 1].map((a, j) => (a - turns[turns.length - 2][j]) / h)
      : [0, 0, 0];
    const r = s[n - 1].R;
    const world = [-acc[0], -acc[1] - GRAVITY, -acc[2]];
    return [
      r[0][0] * world[0] + r[1][0] * world[1] + r[2][0] * world[2],
      r[0][1] * world[0] + r[1][1] * world[1] + r[2][1] * world[2],
      r[0][2] * world[0] + r[1][2] * world[1] + r[2][2] * world[2],
      ...omega, ...alpha,
    ];
  }
}
