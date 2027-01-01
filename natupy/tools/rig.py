"""The unified motion rig, Python side.

One source of truth for the thorax motion that drives both the bakers and the
parity fixtures: the same trajectories are implemented in JavaScript in
avatar/src/body/motion.js, so a baked clip and a live session describe the
same motion.

This is a port of the synthetic cycles used by the upstream natupy-motion
bake.py (walk / run / jump), extended with hold and idle for the studio.
"""
import math

TAU = 2 * math.pi
GRAVITY = 9.80665
ARM_SWING_DEG = 62.0

ACTIVITIES = ("hold", "idle", "walk", "run", "jump")

# frames at 60 Hz, bounce height (m) and counter-turn (rad)
PLANS = {
    "hold": (60, 0.0, 0.0),
    "idle": (96, 0.004, 0.03),
    "walk": (64, 0.017, 0.08),
    "run": (40, 0.035, 0.12),
    "jump": (114, 0.19, 0.0),
}


def arm_swing(left_deg, right_deg):
    return max(-1.0, min(1.0, (left_deg - right_deg) / ARM_SWING_DEG))


def jump_height(t, rise):
    """Seconds from the apex. Match height, velocity and acceleration at contact."""
    flight = math.sqrt(2 * rise / GRAVITY)
    if t <= flight:
        return rise - 0.5 * GRAVITY * t * t
    duration = 0.15
    u = (t - flight) / duration
    depth = 0.137
    if u < 1:
        # Quintic Hermite interpolation into the lowest crouch.
        v = -GRAVITY * flight * duration
        a = -GRAVITY * duration**2
        return (v * u * (1 - u) ** 3 * (1 + 3 * u) + 0.5 * a * u * u * (1 - u) ** 3
                - depth * u**3 * (10 - 15 * u + 6 * u * u)
                + 0.5 * 12 * duration**2 * u**3 * (1 - u) ** 2)
    r = min(1, (t - flight - duration) / 0.29)
    return (-depth * (1 - r) ** 3 * (1 + 3 * r + 6 * r * r)
            + 0.5 * 12 * 0.29**2 * r * r * (1 - r) ** 3)


def activity_pose(activity, index):
    """One pose of an activity cycle.

    Returns (position, rotation, arm) with rotation a row-wise 3x3 whose
    columns are the body's left, up and forward axes in the world — the
    convention of natupy.drive.drive_from_poses.
    """
    if activity not in ACTIVITIES:
        raise ValueError(f"unknown activity: {activity}")
    count, rise, turn = PLANS[activity]
    a = TAU * index / count
    yaw = -turn * math.cos(a)
    y = -rise * math.cos(2 * a - (1.45 if activity == "run" else 0.5))
    if activity == "jump":
        y = jump_height(abs(index - 39) / 60, rise)
    x = 0.19 * turn * math.sin(a)
    c, s = math.cos(yaw), math.sin(yaw)
    swing_scale = {"walk": 17, "run": 31, "idle": 5}.get(activity, 0)
    swing = swing_scale * math.cos(a - 0.14)
    arm = arm_swing(swing, -swing)
    z = {"walk": 0.004, "run": 0.007, "idle": 0.002}.get(activity, 0) * math.sin(2 * a - 0.4)
    if activity == "idle":
        y += 0.0035 * math.sin(2 * a - 1.1)
    position = [x, y, z]
    rotation = [[c, 0, s], [0, 1, 0], [-s, 0, c]]
    return position, rotation, arm


def activity_cycle(activity):
    """The whole looped cycle: positions, rotations, arms."""
    count = PLANS[activity][0]
    positions, rotations, arms = [], [], []
    for i in range(count):
        p, r, a = activity_pose(activity, i)
        positions.append(p)
        rotations.append(r)
        arms.append(a)
    return positions, rotations, arms
