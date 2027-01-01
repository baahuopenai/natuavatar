"""Format and integrity tests for the natupy-clip-v1 bakers and vendored data."""
import json
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tools"))
sys.path.insert(0, str(HERE.parent / "src"))

from natupy import CONDITIONS, POINTS, SwayModel, VOLUMES_ML  # noqa: E402
from bake_clips import bake  # noqa: E402
from rig import ACTIVITIES, activity_pose  # noqa: E402


def test_clip_format():
    clip = bake("walk", 400, "bra")
    assert clip["format"] == "natupy-clip-v1"
    assert clip["points"] == list(POINTS)
    assert clip["tip_index"] == POINTS.index("N3")
    assert clip["order"] == [k for m in "LR" for k in POINTS]
    assert len(clip["rest"]) == 38
    assert len(clip["frames"]) == 64  # one settled cycle of the walk
    for frame in clip["frames"]:
        assert len(frame) == 114  # 38 points x 3 components, L block then R
        # displacement is in millimetres and capped well under the model limit
        assert max(abs(v) for v in frame) < 60


def test_clip_rest_matches_model():
    clip = bake("idle", 200, "sports")
    model = SwayModel(200, "sports", adult=True, side="L")
    i = 0
    for k in POINTS:
        assert clip["rest"][i] == pytest.approx(list(model.rest[k]), abs=1e-9)
        i += 1
    # the right side is the mirrored left
    model_r = SwayModel(200, "sports", adult=True, side="R")
    for j, k in enumerate(POINTS):
        assert clip["rest"][19 + j] == pytest.approx(list(model_r.rest[k]), abs=1e-9)


def test_clip_starts_settled():
    clip = bake("jump", 400, "none")
    first = max(abs(v) for v in clip["frames"][0])
    assert first < 25  # the warm-up cycles have already settled the tissue


def test_bakers_reject_bad_input():
    with pytest.raises(ValueError):
        bake("fly", 400, "bra")
    with pytest.raises(ValueError):
        bake("walk", 999, "bra")
    with pytest.raises(ValueError):
        bake("walk", 400, "corset")


def test_rig_conventions():
    for motion in ACTIVITIES:
        position, rotation, arm = activity_pose(motion, 0)
        assert len(position) == 3 and all(isinstance(c, float) for c in position)
        assert isinstance(arm, float)
        # columns of the row-wise matrix are the body's left, up, forward axes
        assert rotation[0][1] == 0 and rotation[1][0] == 0 and rotation[1][2] == 0
        assert -1.0 <= arm <= 1.0


def test_vendored_coefficients_match_upstream_manifest():
    data = Path(HERE.parent / "src" / "natupy" / "data")
    files = sorted(p.name for p in data.glob("*.json"))
    assert len(files) == len(VOLUMES_ML) * len(CONDITIONS)
    for volume in VOLUMES_ML:
        for condition in CONDITIONS:
            path = data / f"{volume:g}_{condition}.json"
            payload = json.loads(path.read_text())
            assert payload["volume_ml"] == volume
            assert payload["condition"] == condition
            assert len(payload["readout"]["points"]) == len(POINTS)
