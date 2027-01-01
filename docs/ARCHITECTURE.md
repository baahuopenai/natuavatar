# Architecture — the unified data flow

```
            ┌────────────────────────── one motion rig ──────────────────────────┐
            │  hold / idle / walk / run / jump  (synthetic thorax cycles)        │
            │  avatar/src/body/motion.js  ⇄  natupy/tools/rig.py                 │
            └───────────────┬────────────────────────────────────┬───────────────┘
                            │ pose {position, R, arm}            │ (offline)
                            ▼                                    ▼
        ┌──────────────────────────────────┐      ┌──────────────────────────────┐
        │ DriveTracker (rolling window)    │      │ drive_from_poses (exact)     │
        │ avatar/src/natupy/drive.js       │      │ both languages, loop-padded  │
        └───────────────┬──────────────────┘      └──────────────┬───────────────┘
                        │ drive[9] + arm                         ▼
                        ▼                          ┌──────────────────────────────┐
        ┌──────────────────────────────────┐      │ bake_clips.py                │
        │ SwayModel × 2  (L, R)            │      │ natupy-clip-v1 JSON          │
        │ avatar/src/natupy/model.js  (JS) │      └──────────────┬───────────────┘
        │ natupy …/model.py          (PY)  │                     ▼
        └───────────────┬──────────────────┘      avatar/baked/*.json → Baked mode
                        │ displacement {point: [x,y,z]} × 19 per side
                        ▼
        ┌──────────────────────────────────┐
        │ chest.js binding                 │
        │  Gaussian weights (σ² = 1.55e-3) │
        │  side-localised, rim-faded       │
        │  fabric lag (damped spring)      │
        │  ordering + tee standoff         │
        └───────────────┬──────────────────┘
                        ▼
        panel garment (bra/sports/bikini/cover)  or  the tee's own vertices
        stretch→roughness shading, knit ridge, 38-point overlay, N3 trace
```

## Frames, units and scale

* **NatuPy thorax frame** (both engines): `x` = body's left, `y` = up,
  `z` = forward; SI units; origin on the trunk midline so the standing tip
  `N3` lands at `SwayModel.rest["N3"]`. The drive is
  `[gravity − acceleration (3), ω (3), α (3)]`, all in the thorax frame;
  standing still is `AT_REST = [0, −9.80665, 0, 0…0]`.
* **Avatar space**: Three.js world units, `+Z` forward — the same handedness,
  so the thorax basis maps 1:1 (`makeBasis(left, up, forward)`).
* **Scale**: `SCALE = 7.8` avatar units per metre, derived from the head
  sculpt (`RY = 0.905` units ≈ 0.116 m half-height of an adult head).
  Displacements returned in metres are multiplied by `SCALE` at the binding
  stage only; the physics itself never sees scene units.
* **Thorax origin in the bust**: `THORAX_ORIGIN = [0, −1.315, −0.22]`, chosen
  so the coefficient rest cloud (x ∈ [0.02, 0.14] m, y ∈ [−0.036, 0.083] m,
  z ∈ [0.02, 0.114] m) lies on the front of the tee: the apex `N3` lands at
  bust (0.79, −1.21, 0.61), with the panel standing proud of the shirt's
  radial profile by the shell fit described below.

## The motion rig

The rig is a pure function `activityPose(activity, i) → {position, rotation,
arm}` over a looped cycle. Walk (64 frames), run (40) and jump (114) are the
upstream natupy-motion synthetic cycles, ported exactly — including the
quintic Hermite crouch of the jump and the arm-swing law
`arm_swing(l, r) = clamp((l − r) / 62°)`. Idle and hold are additions with
the same conventions (breathe, sway, micro-turn). Both language halves are
tested: the Python side by `natupy/tests`, the JS side through the parity
fixture (the walk drive series is pinned exactly).

Live playback samples the rig at the rendered frame rate; the bust group and
head pivot ride the pose (position × `SCALE`, yaw), and the differential
physics runs underneath in the thorax frame — exactly the separation NatuPy
expects (it models displacement relative to the thorax, not in the world).

## Drive, live and baked

* **Live** — `DriveTracker` keeps the last 6 thorax poses. Acceleration comes
  from the same cubic-spline second derivative `drive_from_poses` uses,
  evaluated at the newest sample; ω and α from the two most recent
  relative-rotation vectors. Before 4 samples it returns `AT_REST`, and every
  activity change resets the tracker (the models are reset too, per the
  upstream guidance for unrelated motions).
* **Baked** — `bake_clips.py` runs the Python engine over the *same* cycle
  with `drive_from_poses(loop=True)` and records one settled cycle. Clips are
  `natupy-clip-v1` (see the baker's docstring for the schema): rest positions
  in metres, frame displacements in millimetres, 114 numbers per frame
  (38 points × 3, left block then right block, POINTS order). The studio's
  Baked mode replays them; selecting a combination with no baked clip falls
  back to Live with a status note.

## The physics (what the port must preserve)

`model.js` mirrors `model.py` function for function:

1. `_Dynamics` — 5 coupled oscillators, 12 one-sided straps with slack and
   preload, semi-implicit stepping with ≤ 2 ms substeps, a spherical stop,
   and `tune(softness, damping)` (stiffness ÷ softness, strap direction
   scaled by 1/√softness, all damping × damping) applicable mid-motion.
2. `_History` — 49 saturated input features through three single lags and one
   triple cascade (196 values), feeding the linear history readout with its
   per-condition cap.
3. `_Readout400Bra` — the extra state-dependent correction that exists only
   for 400 mL with a bra; activated purely by the presence of `readout400` in
   the coefficient file.
4. `_read` — per-point weight rows with a smooth safety limit (never more
   than 1.5 × cap) and the bend limiter on the oscillator state.
5. Right-side mirroring inside `step()` (drive, arm and rest x-negation) so
   the identified left-side coefficients serve both sides.

The coefficient files are the upstream JSONs, byte-identical in both halves
of the repo (`scripts/sync-data.sh` asserts and restores equality). They load
on demand per (volume, condition) pair and are cached — 9.7 MB for all 36,
~310 KB each, so switching sizes costs one local fetch.

## Binding the 38 points to surfaces

For every panel vertex (72 × 40 grid over the tee's parametric front):

1. **Rest shell** — a Gaussian RBF through that side's 19 rest z-heights
   (σ = 3.2 cm, cutoff 6 cm) lifts the panel off the tee into a smooth bust
   that passes through the rest cloud, never behind the shirt (standoff
   ≥ 4 mm). The centre bridge blends naturally where both sides' shells
   agree below the tee surface.
2. **Binding weights** — upstream's law: `w ∝ exp(−d²/0.00155)` per point
   within d² ≤ 0.012 m², suppressed across the midline (× 0.06 at the far
   side), normalised, faded toward the rim so stitched edges hold position.
   The per-condition `slip` factor scales the fabric-lag contribution.
3. **Fabric lag** — a damped spring per point (ω per index class, damping per
   condition, 3 substeps) whose deviation from the target feeds the cloth
   through the slip factor — the runtime version of upstream's baked
   `textileLag`.
4. **Constraints** — vertical ordering per column during compression (a
   row may not cross its lower neighbour by more than 22 % of the resting
   gap), and in tee mode a × 0.85 gain on the shirt binding.

Tee mode binds the same displacement field into the shirt's own vertices
(chest zone, front half only, ~2 800 of the 3 485), so the garment she
actually wears moves with the tissue; the panel is hidden.

## Shading

The panel's `onBeforeCompile` pass paints four garments (tinted satin bra
with a scalloped lace border; ribbed sports band; printed swim knit; thin
grey cover for `none`), adds a procedural knit ridge through a bounded
surface-gradient normal perturbation, and reads the per-vertex stretch:
tension sharpens yarn highlights and lowers roughness, creases darken — the
response attribute comes straight from the binding's displacement along the
surface normal.

## Performance budget

The bust scene ran ~235 k triangles in 53 draw calls before the physics. The
panel adds ~5.8 k triangles, one draw call plus 38 instanced dots; the live
engine costs ~0.4–0.8 ms per frame for both sides on a desktop-class core
(the upstream model is ~1 ms/frame in CPython; the JS port is several times
faster). The existing quality ladder (resolution → shadows) is unchanged and
the fabric lag is dropped first at the lowest level. Coefficient loading is
one local fetch on size/condition change; the studio shows the state in the
status line.

## Verification

* `natupy/tests/` — the upstream model tests, unchanged, plus
  `test_unified_clips.py` for the rig conventions, the clip schema, the
  rest-point mirroring and the vendored data manifest.
* `avatar/tests/natupy-parity.test.mjs` — pins `drive_from_poses` and every
  step of seven cases (both sides, four sizes, four conditions, a retune
  mid-run) against Python-generated fixtures to 1e-9.
* `scripts/check.sh` — pytest, the parity test, and syntax checks for every
  avatar module; CI-ready and idempotent.
