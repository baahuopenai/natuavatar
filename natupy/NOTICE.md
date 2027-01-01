# NatuPy — vendored copy

This directory is a verbatim vendored copy of
https://github.com/mino-minomushi/NatuPy at v0.1.0 (MIT, © るー
@ru__ru__ru__ru), with these additions:

- `tools/rig.py` — the unified motion rig (Python half; the JS half is
  `avatar/src/body/motion.js`). The walk/run/jump cycles follow the
  upstream natupy-motion bake.py trajectories.
- `tools/bake_clips.py` — the `natupy-clip-v1` baker for the web studio.
- `tools/reference_vectors.py` — the parity fixture exporter.
- `tests/test_unified_clips.py` — clip/rig/data tests for the unification.

`src/natupy/`, `tests/test_model.py`, `tests/motion.py`, `tests/golden.json`,
`pyproject.toml`, `LICENSE` and `THIRD_PARTY_NOTICES.md` are upstream files,
unchanged. The canonical coefficient data lives here;
`avatar/src/natupy/data/` is a served copy kept in sync by
`scripts/sync-data.sh`.
