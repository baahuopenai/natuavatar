// NatuAvatar Studio — the unified scene.
//
// The Aarushi bust (head, hair, eyes, tee, jhumkas) is now driven end to end
// by NatuPy: a procedural thorax rig (hold / idle / walk / run / jump) feeds a
// rolling drive tracker, the tracker feeds both SwayModel instances, and the
// 38 displaced surface points move the chest panel — or the shirt itself.
//
// Everything else from the original scene is untouched: she still follows the
// pointer, blinks, and the panel switches hair, top colour, lighting, framing
// and jhumkas.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js?v=r3-2027-01-01';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js?v=r3-2027-01-01';
import { buildHead } from './head.js?v=r3-2027-01-01';
import { buildEyes } from './eyes.js?v=r3-2027-01-01';
import { buildHair } from './hair.js?v=r3-2027-01-01';
import { buildTee, buildJhumka } from './outfit.js?v=r3-2027-01-01';
import { backdropTexture } from './textures.js?v=r3-2027-01-01';
import { SwayModel, VOLUMES_ML, CONDITIONS } from './natupy/model.js?v=r3-2027-01-01';
import { DriveTracker } from './natupy/drive.js?v=r3-2027-01-01';
import { MotionRig, ACTIVITIES, activityPlan } from './body/motion.js?v=r3-2027-01-01';
import { buildChest, SCALE, THORAX_ORIGIN } from './body/chest.js?v=r3-2027-01-01';
import { Trace } from './ui/trace.js?v=r3-2027-01-01';

const app = document.getElementById('app');
const loader = document.getElementById('loader');

// ---------------------------------------------------------------- renderer
// The scene is built for a phone first: the resolution and the shadows scale
// themselves down if the device cannot keep up.
const isSmall = Math.min(window.innerWidth, window.innerHeight) < 520;
const maxRatio = isSmall ? 1.5 : 1.75;
const renderer = new THREE.WebGLRenderer({
  antialias: !isSmall,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x1b1513, 6, 16);

const camera = new THREE.PerspectiveCamera(
  30,
  window.innerWidth / window.innerHeight,
  0.05,
  60
);
camera.position.set(0.45, -0.85, 2.2);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.enablePan = false;
controls.minDistance = 0.75;
controls.maxDistance = 7.5;
controls.minPolarAngle = Math.PI * 0.16;
controls.maxPolarAngle = Math.PI * 0.72;
controls.target.set(0, -1.15, 0); // the chest view: the physics is the hero
controls.update();

// ---------------------------------------------------------------- lighting
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const key = new THREE.DirectionalLight(0xfff1e2, 1.55);
key.position.set(-1.7, 2.6, 2.6);
key.castShadow = true;
key.shadow.mapSize.set(isSmall ? 512 : 1024, isSmall ? 512 : 1024);
key.shadow.camera.near = 0.5;
key.shadow.camera.far = 12;
key.shadow.camera.left = -2;
key.shadow.camera.right = 2;
key.shadow.camera.top = 2.6;
key.shadow.camera.bottom = -2.6;
key.shadow.bias = -0.0012;
key.shadow.radius = 3;
scene.add(key);

const fill = new THREE.DirectionalLight(0xd6e2ff, 0.75);
fill.position.set(2.4, 0.7, 1.6);
scene.add(fill);

const rim = new THREE.DirectionalLight(0xffd7ae, 1.5);
rim.position.set(-0.9, 1.6, -2.4);
scene.add(rim);

const hemi = new THREE.HemisphereLight(0xc4d4ff, 0x4b3527, 0.4);
scene.add(hemi);

// ---------------------------------------------------------------- backdrop
const backdrop = new THREE.Mesh(
  new THREE.SphereGeometry(14, 48, 32),
  new THREE.MeshBasicMaterial({ map: backdropTexture(), side: THREE.BackSide, fog: false })
);
scene.add(backdrop);

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(30, 30),
  new THREE.ShadowMaterial({ opacity: 0.42 })
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -2.26;
floor.receiveShadow = true;
scene.add(floor);

// ---------------------------------------------------------------- the bust
const bust = new THREE.Group();
scene.add(bust);

const head = buildHead();
const headPivot = new THREE.Group();
headPivot.position.set(0, 1.02, 0);
headPivot.add(head.group);
bust.add(headPivot);

const eyes = buildEyes(head.surface, head.faceCanvas);
head.group.add(eyes.group);

const tee = buildTee(0xc5878a);
bust.add(tee.group);

const chest = buildChest();
bust.add(chest.group);
chest.setTeeColor(0xc5878a);
chest.bindTee(tee.group.children[0]); // tee mode binds the shirt's own vertices

const earrings = new THREE.Group();
earrings.add(buildJhumka(1), buildJhumka(-1));
head.group.add(earrings);

let hair = buildHair('loose');
head.group.add(hair.group);

head.group.traverse((o) => {
  if (o.isMesh) {
    o.castShadow = true;
    o.receiveShadow = true;
  }
});

// ---------------------------------------------------------------- physics
const physics = {
  activity: 'idle',
  volume: 400,
  condition: 'bra',
  softness: 1.0,
  damping: 1.0,
  mode: 'gear',       // gear panel, or displacements bound into the tee
  source: 'live',     // live natupy-js engine, or a baked clip
  points: false,
  ready: false,
  error: '',
  steps: 0,
  lastMs: 0,
};

const rig = new MotionRig({ fps: 60 });
const tracker = new DriveTracker({ window: 6, fps: 60 });

const modelCache = new Map(); // key "vol|cond|side" -> promise<SwayModel>
function getModel(volume, condition, side) {
  const k = `${volume}|${condition}|${side}`;
  if (!modelCache.has(k)) {
    modelCache.set(k, SwayModel.load(volume, condition, { adult: true, side }));
  }
  return modelCache.get(k);
}

let modelL = null;
let modelR = null;

async function rebind() {
  physics.ready = false;
  physics.error = '';
  try {
    const [l, r] = await Promise.all([
      getModel(physics.volume, physics.condition, 'L'),
      getModel(physics.volume, physics.condition, 'R'),
    ]);
    l.tune({ softness: physics.softness, damping: physics.damping });
    r.tune({ softness: physics.softness, damping: physics.damping });
    modelL = l;
    modelR = r;
    l.reset();
    r.reset();
    await chest.bind(l, r, { volumeMl: physics.volume, condition: physics.condition });
    chest.setMode(physics.mode);
    chest.setPointsVisible(physics.points);
    tracker.clear();
    trace.reset();
    baked = null;
    if (physics.source === 'baked') await loadBaked();
    physics.ready = true;
    updateStatus();
  } catch (err) {
    physics.error = String(err.message || err);
    updateStatus();
  }
}

// --------------------------------------------------------- baked clip mode
// Baked clips are produced by natupy/tools/bake_clips.py from the Python
// engine; format "natupy-clip-v1" is documented in docs/ARCHITECTURE.md.
let baked = null;
async function loadBaked() {
  const name = `${physics.activity}-${String(physics.volume).replace(/\.0$/, '')}-${physics.condition}.json`;
  try {
    const res = await fetch(`./baked/${name}`);
    if (!res.ok) throw new Error(`no baked clip for ${name}`);
    baked = { clip: await res.json(), t: 0 };
    physics.error = '';
  } catch (err) {
    physics.source = 'live';
    markButtons('source', 'live');
    physics.error = `${err.message} — switched to the live engine`;
    updateStatus();
  }
}

// ---------------------------------------------------------------- state
const state = {
  hair: 'loose',
  topColor: 0xc5878a,
  light: 'studio',
  earrings: true,
  view: 'chest',
};

const views = {
  portrait: { pos: [0.62, 1.34, 4.55], target: [0, 1.04, 0] },
  chest: { pos: [0.45, -0.85, 2.2], target: [0, -1.15, 0] },
  close: { pos: [0.3, 1.42, 2.15], target: [0, 1.26, 0] },
  wide: { pos: [1.2, 0.4, 6.9], target: [0, 0.05, 0] },
};

const lightPresets = {
  studio: { key: 1.55, fill: 0.5, rim: 1.15, hemi: 0.3, keyColor: 0xfff1e2, rimColor: 0xffd7ae, exposure: 0.95 },
  warm: { key: 1.5, fill: 0.32, rim: 1.6, hemi: 0.24, keyColor: 0xffd8ac, rimColor: 0xff9f5e, exposure: 1.06 },
  night: { key: 0.6, fill: 0.18, rim: 1.5, hemi: 0.12, keyColor: 0x9fb6ff, rimColor: 0x5f7cff, exposure: 0.95 },
};

function applyLight(name) {
  const p = lightPresets[name];
  key.intensity = p.key;
  fill.intensity = p.fill;
  rim.intensity = p.rim;
  hemi.intensity = p.hemi;
  key.color.setHex(p.keyColor);
  rim.color.setHex(p.rimColor);
  renderer.toneMappingExposure = p.exposure;
}

// camera tween
let camTween = null;
function goToView(name) {
  const v = views[name];
  camTween = {
    t: 0,
    fromPos: camera.position.clone(),
    toPos: new THREE.Vector3(...v.pos),
    fromTarget: controls.target.clone(),
    toTarget: new THREE.Vector3(...v.target),
  };
}

// ---------------------------------------------------------------- quality
// If the device cannot hold a comfortable frame rate, shed resolution first
// and shadows second, so the scene keeps moving on a weak phone.
const quality = {
  level: 0, // 0 = full, 1 = reduced resolution, 2 = no shadows
  cooldown: 3,
};

function adaptQuality() {
  if (quality.cooldown > 0) {
    quality.cooldown -= 0.5;
    return;
  }
  if (fps > 0 && fps < 34 && quality.level < 2) {
    quality.level++;
    if (quality.level === 1) {
      renderer.setPixelRatio(Math.max(1, Math.min(window.devicePixelRatio, maxRatio) * 0.72));
    } else {
      renderer.shadowMap.enabled = false;
      key.castShadow = false;
      scene.traverse((o) => {
        if (o.isMesh) o.castShadow = false;
      });
    }
    renderer.setSize(window.innerWidth, window.innerHeight);
    quality.cooldown = 4;
  }
}

// ---------------------------------------------------------------- input
const pointer = new THREE.Vector2(0, 0);
let pointerInside = false;

window.addEventListener('pointermove', (e) => {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -((e.clientY / window.innerHeight) * 2 - 1);
  pointerInside = true;
});
window.addEventListener('pointerleave', () => (pointerInside = false));

// ---------------------------------------------------------------- ui
const ui = document.getElementById('ui');
const statusEl = document.getElementById('status');

function markButtons(group, value) {
  ui.querySelectorAll(`[data-group="${group}"]`).forEach((b) => {
    b.classList.toggle('on', String(b.dataset.value) === String(value));
  });
}

function updateStatus() {
  const engine = physics.source === 'baked' ? 'baked clip (python)' : 'live natupy-js';
  const model = physics.ready
    ? `${physics.volume} mL · ${physics.condition} · softness ${physics.softness.toFixed(2)} · damping ${physics.damping.toFixed(2)}`
    : 'loading coefficients…';
  statusEl.textContent = physics.error
    ? `${physics.error}`
    : `${engine} · ${model} · ${physics.steps} steps · ${physics.lastMs.toFixed(2)} ms/frame`;
}

ui.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const { group, value } = btn.dataset;

  if (group === 'hair') {
    state.hair = value;
    head.group.remove(hair.group);
    hair = buildHair(value);
    head.group.add(hair.group);
    head.group.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    markButtons(group, value);
  } else if (group === 'light') {
    state.light = value;
    applyLight(value);
    markButtons(group, value);
  } else if (group === 'view') {
    state.view = value;
    goToView(value);
    markButtons(group, value);
  } else if (group === 'top') {
    state.topColor = parseInt(value, 16);
    tee.material.color.setHex(state.topColor);
    chest.setTeeColor(state.topColor);
    markButtons(group, value);
  } else if (group === 'earrings') {
    state.earrings = value === 'on';
    earrings.visible = state.earrings;
    markButtons(group, value);
  } else if (group === 'activity') {
    physics.activity = value;
    rig.set(value);
    tracker.clear();
    modelL?.reset();
    modelR?.reset();
    trace.reset();
    if (physics.source === 'baked') loadBaked();
    markButtons(group, value);
  } else if (group === 'volume') {
    physics.volume = parseFloat(value);
    rebind();
    markButtons(group, value);
  } else if (group === 'condition') {
    physics.condition = value;
    rebind();
    markButtons(group, value);
  } else if (group === 'mode') {
    physics.mode = value;
    chest.setMode(value);
    markButtons(group, value);
  } else if (group === 'source') {
    physics.source = value;
    if (value === 'baked') loadBaked();
    else baked = null;
    updateStatus();
    markButtons(group, value);
  } else if (group === 'points') {
    physics.points = value === 'on';
    chest.setPointsVisible(physics.points);
    markButtons(group, value);
  }
});

ui.addEventListener('input', (e) => {
  const input = e.target.closest('input[type="range"]');
  if (!input) return;
  const { group } = input.dataset;
  const v = parseFloat(input.value);
  if (group === 'softness') {
    physics.softness = v;
    modelL?.tune({ softness: v });
    modelR?.tune({ softness: v });
    document.getElementById('softnessVal').textContent = v.toFixed(2);
  } else if (group === 'damping') {
    physics.damping = v;
    modelL?.tune({ damping: v });
    modelR?.tune({ damping: v });
    document.getElementById('dampingVal').textContent = v.toFixed(2);
  }
  updateStatus();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H') ui.classList.toggle('hidden');
});

// ---------------------------------------------------------------- trace
const traceCanvas = document.getElementById('trace');
const trace = new Trace(traceCanvas, { seconds: 6 });

// ---------------------------------------------------------------- animation
const clock = new THREE.Clock();
let blinkTimer = 2.5;
let blinkValue = 0;
let blinkPhase = 0;
const gaze = new THREE.Vector2();
const ray = new THREE.Raycaster();
let frames = 0;
let fps = 0;
let fpsAcc = 0;
let fpsFrames = 0;
let statusAcc = 0;
const poseMat = new THREE.Matrix4();
const poseQuat = new THREE.Quaternion();
const poseEuler = new THREE.Euler();
const thoraxPos = new THREE.Vector3();

function animate() {
  const raw = clock.getDelta();
  const dt = Math.min(0.05, raw);
  const t = clock.elapsedTime;
  frames++;
  fpsAcc += raw;
  fpsFrames++;
  if (fpsAcc > 0.5) {
    fps = fpsFrames / fpsAcc;
    fpsAcc = 0;
    fpsFrames = 0;
    adaptQuality();
  }

  // camera tween
  if (camTween) {
    camTween.t = Math.min(1, camTween.t + dt * 1.9);
    const e = camTween.t < 0.5
      ? 2 * camTween.t * camTween.t
      : 1 - Math.pow(-2 * camTween.t + 2, 2) / 2;
    camera.position.lerpVectors(camTween.fromPos, camTween.toPos, e);
    controls.target.lerpVectors(camTween.fromTarget, camTween.toTarget, e);
    if (camTween.t >= 1) camTween = null;
  }

  // ---- blinking ---------------------------------------------------------
  blinkTimer -= dt;
  if (blinkTimer <= 0) {
    blinkPhase = 1;
    blinkTimer = 2.4 + Math.random() * 3.6;
  }
  if (blinkPhase > 0) {
    blinkPhase = Math.max(0, blinkPhase - dt / 0.16);
    const b = 1 - blinkPhase;
    blinkValue = Math.sin(Math.min(1, b) * Math.PI);
  } else {
    blinkValue = 0;
  }

  // ---- where is she looking ---------------------------------------------
  if (pointerInside) {
    ray.setFromCamera(pointer, camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.1);
    const hit = new THREE.Vector3();
    if (ray.ray.intersectPlane(plane, hit)) {
      const local = head.group.worldToLocal(hit.clone());
      gaze.x = THREE.MathUtils.clamp((local.x - pointer.x * 0.0) * 0.9, -1, 1);
      gaze.y = THREE.MathUtils.clamp(local.y * 0.8, -1, 1);
    }
  }
  eyes.update(gaze, blinkValue);

  // ---- the thorax rig: one motion drives body and physics ---------------
  const pose = rig.sample(dt);
  const plan = activityPlan(physics.activity);

  // bust follows the thorax pose (scaled from metres to scene units)
  thoraxPos.set(pose.position[0] * SCALE, pose.position[1] * SCALE, pose.position[2] * SCALE);
  bust.position.copy(thoraxPos);
  poseEuler.set(0, pose.yaw, 0);
  poseQuat.setFromEuler(poseEuler);
  bust.quaternion.copy(poseQuat);

  // ---- the drive: thorax motion -> nine NatuPy numbers ------------------
  // rotation rows: columns are the body's left/up/forward axes in the world
  poseMat.makeBasis(
    new THREE.Vector3(pose.rotation[0][0], pose.rotation[1][0], pose.rotation[2][0]),
    new THREE.Vector3(pose.rotation[0][1], pose.rotation[1][1], pose.rotation[2][1]),
    new THREE.Vector3(pose.rotation[0][2], pose.rotation[1][2], pose.rotation[2][2]),
  );
  const basis = poseMat.elements;
  // makeBasis stores the basis vectors in columns: elements [0..3]=col0 etc.
  const R = [
    [basis[0], basis[4], basis[8]],
    [basis[1], basis[5], basis[9]],
    [basis[2], basis[6], basis[10]],
  ];
  tracker.push(pose.position, R);
  const drive = tracker.drive(dt);

  // ---- the physics step --------------------------------------------------
  let dispL = null;
  let dispR = null;
  if (physics.ready) {
    const t0 = performance.now();
    if (physics.source === 'baked' && baked) {
      baked.t += dt * 60;
      const frame = baked.clip.frames[Math.floor(baked.t) % baked.clip.frames.length];
      dispL = {};
      dispR = {};
      for (let i = 0; i < 19; i++) {
        dispL[baked.clip.order[i]] = [frame[i * 3] / 1000, frame[i * 3 + 1] / 1000, frame[i * 3 + 2] / 1000];
        dispR[baked.clip.order[i]] = [frame[57 + i * 3] / 1000, frame[57 + i * 3 + 1] / 1000, frame[57 + i * 3 + 2] / 1000];
      }
    } else if (modelL && modelR) {
      dispL = modelL.step(dt, drive, pose.arm);
      dispR = modelR.step(dt, drive, pose.arm);
      physics.steps++;
    }
    physics.lastMs = physics.lastMs * 0.9 + (performance.now() - t0) * 0.1;
  }
  if (!dispL) {
    dispL = zeroDisp();
    dispR = zeroDisp();
  }

  chest.update(dispL, dispR, { mode: physics.mode, dt, detail: quality.level < 2 });

  // trace: N3 vertical displacement in millimetres
  trace.sample(dt,
    (dispL.N3?.[1] ?? 0) * 1000,
    (dispR.N3?.[1] ?? 0) * 1000);

  // ---- breathing keeps the head alive on top of the rig ------------------
  const breathe = Math.sin(t * 0.85) * 0.006;
  headPivot.position.y = 1.02 + breathe;
  headPivot.rotation.y = THREE.MathUtils.lerp(
    headPivot.rotation.y,
    gaze.x * 0.09 + pose.yaw * 0.25,
    0.04
  );
  headPivot.rotation.x = THREE.MathUtils.lerp(
    headPivot.rotation.x,
    -gaze.y * 0.05 - bust.position.y * 0.3,
    0.04
  );
  headPivot.rotation.z = Math.sin(t * 0.31) * 0.006;

  // ---- hair --------------------------------------------------------------
  hair.update(t);

  // ---- earrings swing ----------------------------------------------------
  earrings.rotation.z = Math.sin(t * 1.1) * 0.012;

  controls.update();
  renderer.render(scene, camera);

  statusAcc += dt;
  if (statusAcc > 0.4) {
    statusAcc = 0;
    trace.draw();
    updateStatus();
  }
  requestAnimationFrame(animate);
}

function zeroDisp() {
  const o = {};
  for (const k of ['T1', 'T2', 'U1', 'U2', 'U3', 'U4', 'U5', 'M1', 'M2', 'M3', 'M4', 'M5',
    'N1', 'N2', 'N3', 'N4', 'N5', 'B2', 'B3']) {
    o[k] = [0, 0, 0];
  }
  return o;
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------------------------------------------------------- boot
applyLight(state.light);
markButtons('hair', state.hair);
markButtons('light', state.light);
markButtons('view', state.view);
markButtons('earrings', 'on');
markButtons('activity', physics.activity);
markButtons('volume', physics.volume);
markButtons('condition', physics.condition);
markButtons('mode', physics.mode);
markButtons('source', physics.source);
markButtons('points', 'off');
rebind();

animate();
loader.classList.add('gone');
setTimeout(() => loader.remove(), 420);

// expose for debugging
window.natuavatar = {
  scene, camera, renderer, controls, state, head, eyes, tee, chest,
  physics, rig, tracker,
  SCALE, THORAX_ORIGIN,
  VOLUMES_ML, CONDITIONS, ACTIVITIES,
  get modelL() { return modelL; },
  get modelR() { return modelR; },
  get hair() { return hair; },
  get frames() { return frames; },
  get fps() { return fps; },
};
