// The unified motion rig: one source of truth for the thorax motion that
// drives both the avatar's body and the NatuPy physics.
//
// The walk, run and jump trajectories are the same synthetic cycles the
// Python bakers use (natupy/tools/rig.py, which is a port of the upstream
// natupy-motion bake.py), so a live session and a baked clip describe the
// same motion and the parity fixtures agree frame for frame.
//
// Pure arrays in SI units (metres, seconds, radians); no three.js here.

import { armSwing, driveFromPoses } from '../natupy/drive.js?v=r3-2027-01-01';

const TAU = Math.PI * 2;

/** Seconds from the apex. Matches height, velocity and acceleration at contact. */
export function jumpHeight(t, rise) {
  const gravity = 9.80665;
  const flight = Math.sqrt(2 * rise / gravity);
  if (t <= flight) return rise - 0.5 * gravity * t * t;
  const duration = 0.15;
  const u = (t - flight) / duration;
  const depth = 0.137;
  if (u < 1) {
    // Quintic Hermite interpolation into the lowest crouch.
    const v = -gravity * flight * duration;
    const a = -gravity * duration * duration;
    return (v * u * (1 - u) ** 3 * (1 + 3 * u) + 0.5 * a * u * u * (1 - u) ** 3
      - depth * u ** 3 * (10 - 15 * u + 6 * u * u)
      + 0.5 * 12 * duration ** 2 * u ** 3 * (1 - u) ** 2);
  }
  const r = Math.min(1, (t - flight - duration) / 0.29);
  return (-depth * (1 - r) ** 3 * (1 + 3 * r + 6 * r * r)
    + 0.5 * 12 * 0.29 ** 2 * r * r * (1 - r) ** 3);
}

export const ACTIVITIES = ['hold', 'idle', 'walk', 'run', 'jump'];

/** Frames at 60 Hz, bounce height and counter-turn per activity. */
export function activityPlan(activity) {
  switch (activity) {
    case 'hold': return { count: 60, rise: 0, turn: 0 };
    case 'idle': return { count: 96, rise: 0.004, turn: 0.03 };
    case 'walk': return { count: 64, rise: 0.017, turn: 0.08 };
    case 'run': return { count: 40, rise: 0.035, turn: 0.12 };
    case 'jump': return { count: 114, rise: 0.19, turn: 0 };
    default: throw new Error(`unknown activity: ${activity}`);
  }
}

/**
 * One pose of an activity cycle.
 *
 * Returns { position: [x, y, z] (m, y up), rotation: row-wise 3x3 whose columns
 * are the body's left, up and forward axes in the world, arm: number (-1..1),
 * yaw } — the same shape drive_from_poses and the Python rig.py consume.
 */
export function activityPose(activity, i, loopIndex = null) {
  const plan = activityPlan(activity);
  const count = plan.count;
  const index = loopIndex === null ? ((i % count) + count) % count : i;
  const a = TAU * index / count;
  const { rise, turn } = plan;
  let yaw = -turn * Math.cos(a);
  let y = -rise * Math.cos(2 * a - (activity === 'run' ? 1.45 : 0.5));
  if (activity === 'jump') y = jumpHeight(Math.abs(index - 39) / 60, rise);
  const x = 0.19 * turn * Math.sin(a);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  let swingScale;
  if (activity === 'walk') swingScale = 17;
  else if (activity === 'run') swingScale = 31;
  else if (activity === 'idle') swingScale = 5;
  else swingScale = 0; // hold and jump keep the arms still
  const swing = swingScale * Math.cos(a - 0.14);
  const arm = armSwing(swing, -swing);
  let z;
  if (activity === 'walk') z = 0.004 * Math.sin(2 * a - 0.4);
  else if (activity === 'run') z = 0.007 * Math.sin(2 * a - 0.4);
  else if (activity === 'idle') z = 0.002 * Math.sin(2 * a - 0.9);
  else z = 0;
  // idle breathes a little more than the cycle bounce alone
  if (activity === 'idle') y += 0.0035 * Math.sin(2 * a - 1.1);
  return {
    position: [x, y, z],
    rotation: [[c, 0, s], [0, 1, 0], [-s, 0, c]],
    yaw,
    arm,
  };
}

/**
 * Continuous sampler for playback: advances a phase in activity cycles and
 * returns the pose for the current moment. Crossing into a new activity
 * resets the phase, so each cycle starts from the same posture.
 */
export class MotionRig {
  constructor({ fps = 60 } = {}) {
    this.fps = fps;
    this.activity = 'idle';
    this.frame = 0;
  }

  set(activity) {
    if (!ACTIVITIES.includes(activity)) throw new Error(`unknown activity: ${activity}`);
    if (activity !== this.activity) {
      this.activity = activity;
      this.frame = 0;
    }
  }

  /** Advance one rendered frame of nominal length 1/fps and return the pose. */
  sample(dt) {
    const plan = activityPlan(this.activity);
    this.frame += Math.max(0, dt * this.fps);
    if (this.frame >= plan.count) this.frame -= plan.count; // wrap, in place
    return activityPose(this.activity, Math.floor(this.frame));
  }
}

/**
 * Exact drive series for a whole activity cycle (what the bakers do):
 * drive_from_poses over one looped cycle of the activity.
 */
export function activityDriveCycle(activity, fps = 60) {
  const plan = activityPlan(activity);
  const positions = [];
  const rotations = [];
  for (let i = 0; i < plan.count; i++) {
    const pose = activityPose(activity, i);
    positions.push(pose.position);
    rotations.push(pose.rotation);
  }
  return driveFromPoses(positions, rotations, fps, true);
}

