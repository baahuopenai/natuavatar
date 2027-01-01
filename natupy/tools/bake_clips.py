#!/usr/bin/env python3
"""Bake natupy-clip-v1 motion clips for the NatuAvatar web studio.

A clip is a frozen record of one full activity cycle for one size and support
condition: the rest positions of the 38 surface points and, for every frame of
the cycle, the displacement of each point in millimetres (the web player
divides by 1000). Format "natupy-clip-v1":

    {
      "format": "natupy-clip-v1",
      "motion": "walk", "volume_ml": 400.0, "condition": "bra",
      "fps": 60, "points": ["T1", ...], "tip_index": 14,
      "rest":  [[x, y, z] * 38],          # metres, thorax frame, L points then R
      "order": ["T1", ...],               # the point names behind `rest`
      "frames": [[dx, dy, dz] * 114],     # millimetres
      "arms": [arm swing per frame]
    }

The displacement is relative to the standing shape, in the thorax frame:
x = body's left, y = up, z = forward. Three warm-up cycles run before the
recorded one so the clip starts settled.

Usage:
    python bake_clips.py --motion walk --volume 400 --condition bra -o clip.json
    python bake_clips.py --set studio          # the four clips the studio loads
"""
import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "src"))
sys.path.insert(0, str(HERE))

from natupy import CONDITIONS, POINTS, VOLUMES_ML, SwayModel, drive_from_poses  # noqa: E402
from rig import ACTIVITIES, activity_cycle  # noqa: E402

STUDIO_SET = [
    ("walk", 400, "bra"),
    ("run", 400, "bra"),
    ("jump", 400, "bra"),
    ("idle", 400, "bra"),
    ("jump", 400, "sports"),
    ("jump", 400, "none"),
    ("walk", 400, "sports"),
    ("run", 400, "none"),
]


def bake(motion, volume, condition, fps=60, settle_cycles=3):
    if motion not in ACTIVITIES:
        raise ValueError(f"motion must be one of {ACTIVITIES}: {motion!r}")
    if volume not in VOLUMES_ML:
        raise ValueError(f"volume must be one of {VOLUMES_ML}: {volume!r}")
    if condition not in CONDITIONS:
        raise ValueError(f"condition must be one of {CONDITIONS}: {condition!r}")

    positions, rotations, arms = activity_cycle(motion)
    drives = drive_from_poses(positions, rotations, fps, loop=True)
    models = [SwayModel(volume, condition, adult=True, side=k) for k in "LR"]
    order = [k for m in models for k in m.rest]  # L points then R, POINTS order
    rest = [list(m.rest[k]) for m in models for k in m.rest]

    frames = []
    frame_arms = []
    total = (settle_cycles + 1) * len(drives)
    for i in range(total):
        d = drives[i % len(drives)]
        arm = arms[i % len(arms)]
        moved = {m: m.step(1 / fps, d, arm=arm) for m in models}
        if i >= settle_cycles * len(drives):
            frame = [round(1000 * v, 7) for m in models for k in POINTS for v in moved[m][k]]
            frames.append(frame)
            frame_arms.append(round(arm, 6))

    return {
        "format": "natupy-clip-v1",
        "motion": motion,
        "volume_ml": volume,
        "condition": condition,
        "fps": fps,
        "points": list(POINTS),
        "tip_index": POINTS.index("N3"),
        "order": order,
        "rest": rest,
        "arms": frame_arms,
        "frames": frames,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--motion", choices=ACTIVITIES, default=None)
    parser.add_argument("--volume", type=float, default=None)
    parser.add_argument("--condition", choices=CONDITIONS, default=None)
    parser.add_argument("--set", dest="set_name", choices=["studio"], default=None,
                        help="bake the clip set the web studio's Baked mode loads")
    parser.add_argument("-o", "--output", type=Path, default=None)
    parser.add_argument("--out-dir", type=Path, default=None,
                        help="output directory for --set (default: ../../avatar/baked)")
    args = parser.parse_args()

    if args.set_name == "studio":
        out_dir = args.out_dir or (HERE.parent.parent / "avatar" / "baked")
        out_dir.mkdir(parents=True, exist_ok=True)
        for motion, volume, condition in STUDIO_SET:
            clip = bake(motion, volume, condition)
            name = f"{motion}-{volume:g}-{condition}.json"
            target = out_dir / name
            target.write_text(json.dumps(clip, separators=(",", ":")))
            print(f"{name}: {len(clip['frames'])} frames, "
                  f"{target.stat().st_size // 1024} KiB")
        return

    if not (args.motion and args.volume is not None and args.condition and args.output):
        parser.error("give --motion, --volume, --condition and -o, or --set studio")
    clip = bake(args.motion, args.volume, args.condition)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(clip, indent=1))
    print(f"wrote {args.output} ({len(clip['frames'])} frames)")


if __name__ == "__main__":
    main()
