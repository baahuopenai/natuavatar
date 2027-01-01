#!/usr/bin/env python3
"""Export reference vectors from the Python engine for the JavaScript parity test.

Runs the Python NatuPy SwayModel over fixed synthetic drives (the walk cycle
of the unified rig, plus a hold sequence and a mid-motion retune) and writes
every input and output to avatar/tests/fixtures/natupy_parity.json. The Node
test then feeds the identical inputs through avatar/src/natupy/model.js and
asserts the outputs agree to 1e-9.

The fixture also pins the drive_from_poses port: the first entry's drive is
the Python drive_from_poses output for the walk cycle, which the JS port must
reproduce from the same poses.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "src"))
sys.path.insert(0, str(HERE))

from natupy import POINTS, SwayModel, drive_from_poses  # noqa: E402
from rig import activity_cycle  # noqa: E402

CASES = [
    # (label, volume_ml, condition, side, softness, damping, activity, frames, retune_at)
    ("walk-400-bra-L", 400, "bra", "L", 1.0, 1.0, "walk", 64, None),
    ("walk-400-bra-R", 400, "bra", "R", 1.0, 1.0, "walk", 64, None),
    ("jump-743-none-L", 743.54, "none", "L", 1.0, 1.0, "jump", 114, None),
    ("run-985-sports-L", 984.55, "sports", "L", 1.0, 1.0, "run", 40, None),
    ("idle-200-bikini-L", 200, "bikini", "L", 1.0, 1.0, "idle", 96, None),
    ("walk-400-bra-soft-L", 400, "bra", "L", 1.6, 0.5, "walk", 64, None),
    ("run-400-bra-retune-L", 400, "bra", "L", 1.0, 1.0, "run", 40, 12),
]


def main():
    positions, rotations, arms = activity_cycle("walk")
    drives_walk = drive_from_poses(positions, rotations, 60, loop=True)

    cases = []
    for label, volume, condition, side, softness, damping, activity, frames, retune_at in CASES:
        pos, rot, arm_list = activity_cycle(activity)
        drives = drive_from_poses(pos, rot, 60, loop=True)
        model = SwayModel(volume, condition, adult=True, side=side)
        model.tune(softness=softness, damping=damping)
        rows = []
        for i in range(frames):
            if retune_at is not None and i == retune_at:
                model.tune(softness=1.4, damping=0.8)
            drive = drives[i % len(drives)]
            arm = arm_list[i % len(arm_list)]
            moved = model.step(1 / 60, drive, arm=arm)
            flat = [round(v, 12) for k in POINTS for v in moved[k]]
            rows.append({
                "drive": [round(x, 12) for x in drive],
                "arm": round(arm, 12),
                "dt": 1 / 60,
                "displacement": flat,
            })
        cases.append({
            "label": label,
            "volume_ml": volume,
            "condition": condition,
            "side": side,
            "softness": softness,
            "damping": damping,
            "activity": activity,
            "retune_at": retune_at,
            "rest": {k: [round(c, 12) for c in model.rest[k]] for k in POINTS},
            "rows": rows,
        })

    fixture = {
        "format": "natupy-parity-v1",
        "fps": 60,
        "points": list(POINTS),
        "drive_walk_cycle": {
            "positions": positions,
            "rotations": rotations,
            "fps": 60,
            "loop": True,
            "drives": [[round(x, 12) for x in d] for d in drives_walk],
        },
        "cases": cases,
    }
    out = HERE.parent.parent / "avatar" / "tests" / "fixtures" / "natupy_parity.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(fixture, indent=1))
    n_rows = sum(len(c["rows"]) for c in cases)
    print(f"wrote {out} ({len(cases)} cases, {n_rows} rows)")


if __name__ == "__main__":
    main()
