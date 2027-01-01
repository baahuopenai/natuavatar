# NatuAvatar Studio

**One unified project: an interactive 3D avatar, driven end to end by the
[NatuPy](https://github.com/mino-minomushi/NatuPy) physics engine.**

The avatar is **Aarushi** — a fictional adult character sculpted entirely in
code (Three.js r180, no external assets). The physics is **NatuPy** — natural
breast motion as a reduced-order model fitted to finite-element analysis,
ported faithfully from Python to JavaScript so it runs live in the browser.
This repo unifies both halves: one rig drives the body and the physics, one
coefficient set backs both engines, and a parity test proves the two
implementations agree to 1e-9.

> The NatuPy model is for **adult bodies only** (`SwayModel(..., adult=True)`
> is enforced in both implementations). It was compared with FEM, not with
> measurements on people: it makes no medical claims and evaluates no
> commercial garment. Character, assets and code in this repo are original
> work; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for licences.

---

## What "unified" means here

| Layer | Where | What it does |
|---|---|---|
| Motion rig | `avatar/src/body/motion.js` + `natupy/tools/rig.py` | One set of synthetic thorax cycles (hold / idle / walk / run / jump), implemented twice, identically: JS for live playback, Python for baking and fixtures. |
| Drive | `avatar/src/natupy/drive.js` + `natupy/src/natupy/drive.py` | Turns thorax poses into the nine-number NatuPy input (specific force, angular velocity, angular acceleration) — a verbatim port, plus a rolling tracker for live frames. |
| Physics | `avatar/src/natupy/model.js` + `natupy/src/natupy/model.py` | The full `SwayModel`: five coupled oscillators with one-sided straps, 49-feature input history, 400 mL bra correction, per-point safety limits. 19 points per side, ~1 ms per frame. |
| Coefficients | `natupy/src/natupy/data/*.json` (canonical) + `avatar/src/natupy/data/*.json` (served copy) | 36 files — 9 sizes × 4 support conditions — shared byte-for-byte by both engines. `scripts/sync-data.sh` keeps them identical. |
| Surfaces | `avatar/src/body/chest.js` | Binds the 38 displaced points onto (a) a garment panel — bra / sports top / swim top / thin cover — or (b) the tee's own vertices, with a damped-spring fabric lag, stretch shading and a compression ordering constraint. |
| Web studio | `avatar/` | The interactive scene: portrait bust, gaze, blinking, hair, jhumkas, lighting — plus the physics panel, the 38-point overlay and the live N3 displacement trace. |
| Python tooling | `natupy/tools/` | `bake_clips.py` freezes any cycle into a `natupy-clip-v1` JSON the studio can replay (the **Baked** engine mode); `reference_vectors.py` exports the parity fixtures. |
| Verification | `avatar/tests/`, `natupy/tests/`, `scripts/check.sh` | Python unit tests, the JS↔Python parity test, and syntax checks for every avatar module. |

## Quick start

```bash
# 1. The web studio (everything runs locally, nothing downloads at runtime
#    except the coefficient files from this same folder)
# or, with no-store caching + client-error beacon logging:
python3 avatar/serve.py 8123
# open http://localhost:8123

# 2. The Python engine (optional, for baking and validation)
pip install ./natupy

# 3. Bake the clip set the studio's Baked mode loads
python3 natupy/tools/bake_clips.py --set studio

# 4. Prove the JS port matches the Python engine
python3 natupy/tools/reference_vectors.py   # refresh the fixture
node avatar/tests/natupy-parity.test.mjs    # ~48 000 numbers compared

# 5. Everything at once
./scripts/check.sh
```

On a phone (Termux), `avatar/run-termux.sh` serves the studio and prints the
LAN URL; `avatar/TERMUX.md` has the notes.

## Using the studio

* **Motion** — hold / idle / walk / run / jump. The bust, head and chest all
  ride the same thorax pose; the chest additionally shows the differential
  NatuPy displacement.
* **Volume** — the nine coefficient sizes, 100–984.55 mL per side. The panel
  refits: rest cloud, garment scale and binding weights all follow.
* **Support** — none / bra / sports / bikini. Selects the coefficient family
  *and* the garment drawn over the panel (`none` shows a thin visual cover,
  display only, as upstream does).
* **Softness / damping** — the NatuPy expressiveness dials (1–2 and 0.25–1).
  They retune the oscillators live, mid-motion.
* **Surface** — *Garment* (the dedicated panel reacts strongly) or *The tee*
  (the displacements are bound into the shirt vertices themselves).
* **Engine** — *Live* (the JS port simulates every frame) or *Baked* (replays
  a Python-baked clip; falls back to Live when no clip exists for the
  selection).
* **Points** — overlay the 38 physics points.
* The trace graphs left/right **N3 vertical displacement in millimetres**,
  the reading the upstream studio reports (walk @400 mL bra peaks around
  ±10 mm; unsupported jump reaches several times that).
* Everything from the original avatar remains: hair (loose/bun), top colour,
  lighting, framing (portrait / chest / close / wide), jhumkas, `H` hides the
  panel, and she still follows the pointer.

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full data flow —
pose → drive → model → binding → shading — including the thorax-frame
conventions, the binding mathematics, the clip format spec, the scale
rationale (7.8 avatar units per metre, derived from the head height), and the
performance budget. [docs/NATUPY_INTEGRATION.md](docs/NATUPY_INTEGRATION.md)
documents the JS port, what is guaranteed by the parity test, and the known
departures from the Python side (all additive, none numeric).

## Layout

```
avatar/                 the web studio (self-contained: serve the folder, done)
  index.html            shell, control panel, trace, import map
  src/main.js           integration: rig → tracker → models → chest → trace
  src/natupy/model.js   the SwayModel port (three-free, Node-testable)
  src/natupy/drive.js   drive_from_poses port + rolling DriveTracker
  src/natupy/data/      the 36 coefficient files (vendored copy)
  src/body/motion.js    the unified motion rig (JS half)
  src/body/chest.js     panel + tee binding, fabric lag, garment shader
  src/head.js …         the original avatar modules (unchanged behaviour)
  baked/                natupy-clip-v1 files (bake_clips.py --set studio)
  tests/                parity fixtures + the Node parity test
natupy/                 the Python engine, vendored (MIT, upstream 0.1.0)
  src/natupy/           model.py, drive.py, data/ (canonical coefficients)
  tools/rig.py          the unified rig (Python half)
  tools/bake_clips.py   natupy-clip-v1 baker
  tools/reference_vectors.py   parity fixture exporter
  tests/                upstream tests + clip-format tests
docs/                   ARCHITECTURE.md, NATUPY_INTEGRATION.md
scripts/                check.sh (all tests), sync-data.sh (coefficient sync)
```

## Credits

* [NatuPy](https://github.com/mino-minomushi/NatuPy) by るー (@ru__ru__ru__ru)
  — the physics model, its coefficients and the drive conventions; vendored
  under MIT and ported to JavaScript with the upstream's numerical semantics
  preserved. The garment-panel presentation follows the conventions of the
  unofficial [natupy-motion](https://github.com/kumi0708/natupy-motion) demo.
* [three.js](https://threejs.org) r180 (vendored, MIT) — renderer, OrbitControls,
  RoomEnvironment.
* The Aarushi bust (head sculpt, hair, eyes, outfit, textures) is original
  procedural work that ships in this repo; the character is fictional and any
  resemblance to a real person is coincidental.
