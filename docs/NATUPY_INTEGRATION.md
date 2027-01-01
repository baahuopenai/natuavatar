# NatuPy integration notes (JavaScript port)

## What was ported

`avatar/src/natupy/model.js` is a line-faithful port of
`natupy/src/natupy/model.py` (upstream NatuPy 0.1.0, MIT) — same arithmetic,
same order of operations, same clamps and caps, same mirroring rules. The
coefficient JSONs are shared verbatim; nothing was re-fitted, re-rounded or
"improved". What the port adds is *host plumbing* only:

| Concern | Python | JavaScript |
|---|---|---|
| Coefficient loading | `Path(__file__)…/data/*.json` via `lru_cache` | `import.meta.url`-relative fetch, cached per (volume, condition); `file:` URLs fall back to `node:fs` so the same module runs in Node tests and in the browser |
| Construction | `SwayModel(..., adult=True)` (synchronous) | `await SwayModel.load(...)` (async factory; the constructor keeps the same validation and `NotAdultError`) |
| Result shape | `{point: (x, y, z)}` | `{point: [x, y, z]}`, plus `lastFlat` (the 57-value readout array) for renderers |
| Naming | `volume_ml`, `softness`, `damping` | `volumeMl`; everything else identical |

Guaranteed equal, and *tested equal by fixture*:

* `_lag`, `_hinge`, `_hinge_slope`, `_saturate`, `_solve`, `_dot`, `_cross`
* `_Dynamics.step` / `_substep` (strap preloads, the stop sphere, substep
  interpolation between the previous and current drive)
* `_History.features` (the exact 49 terms), the three single lags and the
  triple cascade, and the summed 196-value feature vector
* `_Readout400Bra.step` (energy lag, the gentle-motion gate, the vertical
  scaling law, the state terms, the soften ratio)
* `SwayModel._read` (bend limiter, per-point caps), `_force_at_rest` and the
  15 ms force lag for volumes other than the 743.54 mL reference
* right-side mirroring of drive, arm and rest

## The parity test

`natupy/tools/reference_vectors.py` walks the Python engine through seven
cases — walk 400 bra on both sides, jump 743.54 none (the reference-volume
path), run 984.55 sports, idle 200 bikini, a softened/damped walk, and a
mid-run retune — recording every drive, arm, dt and all 57 displacement
components per frame, plus the exact `drive_from_poses` series for the walk
cycle. The Node test replays them through `model.js` and asserts:

```
drive_from_poses: 64 drives agree (worst |Δ| ≈ 2e-12)
walk-400-bra-L:  64 frames agree (worst |Δ| ≈ 4e-12)
… (7 cases, ~48 000 numbers)
parity OK
```

Anything above 1e-9 is a regression. Refresh the fixture after touching the
Python side (`python3 natupy/tools/reference_vectors.py`) and re-run
(`node avatar/tests/natupy-parity.test.mjs`).

## The runtime drive tracker

`drive_from_poses` needs the whole series (it solves one tridiagonal spline
across all frames). Live animation cannot wait for the future, so
`DriveTracker` recomputes the *same formulas* on a sliding window of the last
six poses: the spline second derivative at the newest sample, ω from the
latest relative-rotation vector, α from its difference. For the synthetic
rig — where accelerations are smooth and periodic — this matches the offline
series to a few percent, and the warm-up rule (return `AT_REST` before four
samples) keeps the first frames calm exactly like the model's own first-call
semantics. This is the one place the unified studio deliberately diverges
from the Python examples: an online estimator cannot see the future, and the
difference is confined to sub-frame acceleration detail, not to the physics.

## Known additive differences (none numeric)

1. **Async loading** — the browser fetches coefficients; Python reads disk.
2. **`lastFlat`** — renderers get the flat readout array without rebuilding
   the keyed dict twice.
3. **Node/browser dual loader** — so one module serves the site, the parity
   test and any CLI tool.

Everything else — including quirks that look odd but are load-bearing, such
as the strap preload being computed from the *unscaled* slack in `tune()` —
is byte-for-byte the upstream algorithm.
