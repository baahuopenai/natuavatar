// The NatuPy chest: the bridge between the physics model and the avatar.
//
// A garment panel is fitted over the front of the tee and bound to the 38
// NatuPy surface points (19 per side). Each frame the SwayModel displacements
// are scattered onto the panel through Gaussian weights; a damped-spring
// fabric lag and a vertical ordering constraint keep the cloth cloth-like.
//
// Two display modes:
//   gear — the panel carries its own garment (bra / sports top / swim top /
//          thin visual cover for `none`) and reacts strongly, like the
//          upstream NatuPy Motion Studio viewer;
//   tee  — the panel is hidden and the same displacements are bound straight
//          into the shirt vertices, so the tee itself moves with the tissue.
//
// Units: the scene is built in avatar units; NatuPy speaks metres.
// SCALE converts metres to avatar units and comes from the head height
// (RY 0.905 units ≈ 0.116 m → 7.8 units per metre). The thorax origin sits on
// the trunk midline so that the standing tip N3 lands on the bust apex.
import * as THREE from 'three';
import { teeSurfacePoint } from '../outfit.js?v=r3-2027-01-01';
import { POINTS } from '../natupy/model.js?v=r3-2027-01-01';

export const SCALE = 7.8;                    // avatar units per metre
export const THORAX_ORIGIN = [0, -1.315, -0.22]; // bust-space origin of the thorax frame

const PANEL_A = 1.5;        // azimuth half-width (rad, 0 = front centre)
const PANEL_V0 = 0.50;      // tee param v range of the panel
const PANEL_V1 = 0.86;
const NU = 72;
const NV = 40;
const SIGMA2 = 0.00155;     // binding Gaussian, m^2 (as upstream)
const DIST_CAP2 = 0.012;    // m^2; neighbours beyond this do not influence a vertex

const smooth = (x, a, b) => THREE.MathUtils.smoothstep(x, a, b);

function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }

/** metres -> bust space */
export function toBust(q) {
  return [THORAX_ORIGIN[0] + q[0] * SCALE, THORAX_ORIGIN[1] + q[1] * SCALE, THORAX_ORIGIN[2] + q[2] * SCALE];
}

/**
 * A smooth shell through one side's rest cloud: an RBF interpolation of the
 * point z-heights over the (x, y) plane, in metres, thorax frame.
 * Used to give the panel its resting bust shape; displacement is applied on
 * top of it.
 */
class RestShell {
  constructor(restList) {
    this.rest = restList; // [[x, y, z], ...] metres
    this.sigma2 = 2 * 0.032 * 0.032;
  }

  height(x, y) {
    let num = 0;
    let den = 0;
    for (const [rx, ry, rz] of this.rest) {
      const d2 = (x - rx) ** 2 + (y - ry) ** 2;
      if (d2 > 0.006) continue;
      const w = Math.exp(-d2 / this.sigma2);
      num += w * rz;
      den += w;
    }
    return den > 1e-6 ? num / den : null;
  }
}

/**
 * Runtime fabric lag: each bound point follows its target through a damped
 * spring (the same idea as the upstream textileLag, run live instead of
 * baked). Frequencies and damping per support condition.
 */
class FabricLag {
  constructor() {
    this.x = null;
    this.speed = null;
  }

  reset() {
    this.x = null;
    this.speed = null;
  }

  step(dt, target, condition) {
    const frequency = [6.8, 9.7, 5.9, 4.8][condition];
    const damping = [0.63, 0.82, 0.59, 0.55][condition];
    const n = target.length;
    if (this.x === null || this.x.length !== n) {
      this.x = Float64Array.from(target);
      this.speed = new Float64Array(n);
    }
    // a few substeps keep the spring stable when dt jumps
    const substeps = 3;
    const h = Math.min(dt, 0.05) / substeps;
    for (let s = 0; s < substeps; s++) {
      for (let j = 0; j < n; j++) {
        const w = (0.94 + (j % 3) * 0.155) * 2 * Math.PI * frequency;
        this.speed[j] += h * (w * w * (target[j] - this.x[j]) - 2 * damping * w * this.speed[j]);
        this.x[j] += h * this.speed[j];
      }
    }
    const out = new Float64Array(n);
    for (let j = 0; j < n; j++) out[j] = 0.012 * Math.tanh((this.x[j] - target[j]) / 0.012);
    return out;
  }
}

/** Garment styles per support condition, painted in the fragment shader. */
const GARMENT = {
  styles: ['bra', 'sports', 'bikini', 'none'],
};

export function buildChest() {
  const group = new THREE.Group();

  // ------------------------------------------------------------------ panel
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array((NU + 1) * (NV + 1) * 3);
  const uvs = new Float32Array((NU + 1) * (NV + 1) * 2);
  const indices = [];
  const param = []; // per vertex: {a, v, q:[x,y,z] m thorax, n:[nx,ny,nz] bust-space normal}
  let base = null;  // Float32Array copy of the resting panel

  {
    let k = 0;
    for (let j = 0; j <= NV; j++) {
      const v = PANEL_V0 + (PANEL_V1 - PANEL_V0) * (j / NV);
      for (let i = 0; i <= NU; i++) {
        const a = -PANEL_A + 2 * PANEL_A * (i / NU);
        // tee surface point and numerical normal in bust space
        const eps = 1e-3;
        const [px, py, pz] = teeSurfacePoint(a, v);
        const [px1, py1, pz1] = teeSurfacePoint(a + eps, v);
        const [, pyv1] = teeSurfacePoint(a, Math.min(PANEL_V1, v + eps));
        const [, pyv0] = teeSurfacePoint(a, Math.max(PANEL_V0, v - eps));
        const tu = [px1 - px, py1 - py, pz1 - pz];
        const tv = [0, pyv1 - pyv0, 0];
        const n = new THREE.Vector3(...tu).cross(new THREE.Vector3(...tv)).normalize().toArray();
        const q = [(px - THORAX_ORIGIN[0]) / SCALE, (py - THORAX_ORIGIN[1]) / SCALE, (pz - THORAX_ORIGIN[2]) / SCALE];
        param.push({ a, v, q, n, tee: [px, py, pz] });
        positions[k * 3] = px;
        positions[k * 3 + 1] = py;
        positions[k * 3 + 2] = pz;
        uvs[k * 2] = a * 0.145;     // uv in metres-ish so the weave keeps a physical density
        uvs[k * 2 + 1] = q[1];
        k++;
      }
    }
    const stride = NU + 1;
    for (let j = 0; j < NV; j++) {
      for (let i = 0; i < NU; i++) {
        const p = j * stride + i;
        indices.push(p, p + stride, p + 1, p + 1, p + stride, p + stride + 1);
      }
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    base = positions.slice();
  }

  const response = new THREE.BufferAttribute(new Float32Array(positions.length / 3 * 2), 2);
  geometry.setAttribute('response', response);

  const style = { value: 0 };
  const tint = { value: new THREE.Color(0xc5878a) };
  const cloth = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.55,
    metalness: 0,
    sheen: 0.6,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color(0xffd9d4),
    side: THREE.DoubleSide,
  });
  cloth.onBeforeCompile = (shader) => {
    shader.uniforms.styleId = style;
    shader.uniforms.tint = tint;
    shader.vertexShader = 'attribute vec2 response; varying vec2 loadState; varying vec2 clothUV;\n'
      + shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nclothUV=uv;loadState=response;');
    shader.fragmentShader = 'uniform float styleId; uniform vec3 tint; varying vec2 loadState; varying vec2 clothUV;\n'
      + shader.fragmentShader.replace('#include <color_fragment>', `
        float u=clothUV.x, y=clothUV.y;
        vec3 c;
        float ridge=0.0;
        float yarn=0.00004;
        if(styleId<0.5){
          // Satin bra, tinted to match her top, with a scalloped lace border.
          float arc=length(vec2((abs(u)-.088)*.85,y-.023))-.089;
          float top=.104-y;
          float border=top-.024-.004*cos(310.*u);
          vec3 satin=tint*vec3(.86,.74,.78);
          c=mix(satin,tint*vec3(.52,.40,.52),smoothstep(-.002,.002,arc));
          c*=.72+.28*smoothstep(0.,.003,abs(arc));
          float thread=1.-smoothstep(.00025,.00085,abs(abs(arc)-.0019));
          c+=tint*vec3(.30,.13,.14)*thread*step(.33,fract((u+abs(y)*.24)*365.));
          float vine=abs(top-.013-.006*sin(310.*u));
          float petal=abs(length(vec2(sin(310.*u),90.*(top-.013)))-.79);
          float lace=max(1.-smoothstep(.0004,.0013,vine),1.-smoothstep(.035,.135,petal));
          c+=vec3(.28,.11,.11)*max(lace,1.-smoothstep(.00035,.0014,abs(border)));
          ridge+=.00020*lace+.00024*(1.-smoothstep(.0003,.0015,abs(border)));
          float pleat=sin(1530.*u+12.*sin(42.*y));
          ridge+=.00009*pleat*exp(-abs(arc)*122.);
          if(border<0.) c*=.84+.16*cos(1760.*u)*cos(1800.*y);
        } else if(styleId<1.5){
          // Sports top: wide ribbed under-band, matte knit.
          float yoke=smoothstep(-.075,-.074,y);
          c=mix(tint*vec3(.30,.34,.36),tint*vec3(.16,.20,.24),yoke);
          float band=smoothstep(-.075,-.074,y);
          c=mix(vec3(.055,.06,.07),c,band);
          float seam=min(abs(smoothstep(-.075,-.074,y)-band),abs(y+.074));
          c*=.81+.19*smoothstep(.0,.0017,seam);
          float rib=cos(y*2600.);
          c*=1.-.05*(1.-band)*rib;
          ridge+=.00030*(1.-band)*rib+yarn;
          yarn=.000063;
        } else if(styleId<2.5){
          // Swim top: two-tone printed knit with contrast binding.
          vec2 q=vec2(u+.21*y,y-.21*u)*29.;
          q.x+=.5*floor(q.y);
          vec2 f=fract(q)-.5;
          float flower=.235+.082*cos(5.*atan(f.y,f.x));
          float printMask=1.-smoothstep(flower-.026,flower+.026,length(f));
          c=mix(tint*vec3(.42,.50,.55),vec3(.84,.76,.56),printMask);
          c=mix(c,tint*vec3(.93,.32,.22),1.-smoothstep(.051,.088,length(f)));
          float hem=.104-y;
          c*=.78+.22*smoothstep(0.,.0013,abs(hem-.006));
          ridge+=.00033*(1.-smoothstep(.0004,.002,abs(u-.008)));
          yarn=.000024;
        } else {
          // Thin visual cover for the unsupported condition (display only).
          c=vec3(.62,.60,.58)*(.945+.055*cos(1850.*u));
          c*=.85+.15*smoothstep(.0002,.001,abs(y));
          ridge+=.00011*cos(1850.*u);
          yarn=.000078;
        }
        vec2 weave=clothUV*vec2(4450.,3650.);
        float fade=1.-smoothstep(1.15,2.85,length(fwidth(weave)));
        float knitHeight=sin(weave.x+.76*cos(weave.y))+.64*cos(weave.y+.58*sin(weave.x));
        ridge+=fade*yarn*knitHeight*(1.-.32*loadState.x);
        c*=1.+fade*(.095*sin(weave.x+sin(weave.y))+.072*cos(weave.y*1.6-weave.x));
        // The UVs travel with the stretch: yarn highlights sharpen under
        // tension and the inside of a crease receives less light.
        c*=1.+.054*loadState.x+.23*clamp(loadState.y,-1.,0.);
        diffuseColor.rgb=c;
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec3 tx=dFdx(-vViewPosition), ty=dFdy(-vViewPosition);
        vec3 bx=cross(ty,normal),by=cross(normal,tx);
        float area=dot(tx,bx);
        vec3 gradient=(bx*dFdx(ridge)+by*dFdy(ridge))*sign(area)/max(abs(area),1e-10);
        normal=normalize(normal-gradient/(1.+length(gradient)*1.35));
      `)
      .replace('#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor-.12*loadState.x-.035*loadState.y,.28,1.);');
  };

  const panel = new THREE.Mesh(geometry, cloth);
  panel.castShadow = true;
  panel.receiveShadow = true;
  panel.frustumCulled = false;
  group.add(panel);

  // ------------------------------------------------- the 38 physics points
  const dots = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.02, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xabffe0 }),
    38,
  );
  dots.frustumCulled = false;
  dots.visible = false;
  group.add(dots);
  const dotMatrix = new THREE.Matrix4();

  // ------------------------------------------------------------------ state
  let bindings = null;      // per panel vertex: {k, pairs:[idx,w,...], slip, free}
  let teeBindings = null;   // same, for the tee vertices
  let teeBase = null;
  let teeGeometry = null;
  let shellL = null;
  let shellR = null;
  const lagL = new FabricLag();
  const lagR = new FabricLag();
  const order = { on: false };

  /**
   * Gaussian binding of one surface point q (metres, thorax frame) to the
   * 38 rest points; mirrors the upstream weighting: side-localised, faded
   * towards the cup rim, with a distance cap.
   */
  function bindWeights(q, restList, fade) {
    if (fade <= 0) return null;
    let total = 0;
    const list = [];
    for (let n = 0; n < restList.length; n++) {
      const r = restList[n];
      const dist = (q[0] - r[0]) ** 2 + (q[1] - r[1]) ** 2 + (q[2] - r[2]) ** 2;
      if (dist > DIST_CAP2) continue;
      const across = smooth(Math.abs(q[0]), 0.002, 0.034);
      const f = Math.exp(-dist / SIGMA2) * (q[0] * r[0] < 0 ? 1 - 0.94 * across : 1)
        * (1 - smooth(dist, 0.008, 0.012));
      list.push(n, f);
      total += f;
    }
    if (total <= 1e-9) return null;
    for (let i = 1; i < list.length; i += 2) list[i] *= fade / total;
    return list;
  }

  /**
   * Fit the panel to a pair of SwayModels: rest shape from the coefficient
   * rest points, garment style from the condition, slip from the condition.
   */
  async function bind(modelL, modelR, { volumeMl, condition }) {
    const styles = GARMENT.styles;
    const id = styles.indexOf(condition);
    style.value = id;
    cloth.roughness = [0.51, 0.78, 0.45, 0.93][id];
    cloth.sheen = [0.72, 0.54, 0.28, 0.18][id];
    cloth.sheenColor.setHex([0xffbfce, 0x6da6a9, 0xffdfac, 0xbdb9b1][id]);
    tint.value.setHex(panelTintHex());

    const restL = POINTS.map((k) => modelL.rest[k]);
    const restR = POINTS.map((k) => modelR.rest[k]);
    shellL = new RestShell(restL);
    shellR = new RestShell(restR);
    const restAll = [...restL, ...restR];
    const size = Math.pow(volumeMl / 400, 0.34);

    // ---- panel: resting shape, weights and slip --------------------------
    bindings = [];
    for (let k = 0; k < param.length; k++) {
      const { q, n } = param[k];
      const yM = q[1];
      const front = smooth(Math.cos(param[k].a), 0, 0.62);
      const fade = front
        * smooth(yM, -0.075, -0.02)
        * (1 - 0.55 * smooth(yM, 0.055, 0.10));
      // resting shell: interpolates the rest cloud; never behind the tee
      const shell = q[0] >= 0 ? shellL.height(q[0], q[1]) : shellR.height(-q[0], q[1]);
      let lift = 0.004 / SCALE; // metres: default standoff
      if (shell !== null) lift = Math.max(0.004 / SCALE, shell - q[2] + 0.002);
      const qRest = [q[0], q[1], q[2] + lift];
      const bust = toBust(qRest);
      base[k * 3] = bust[0];
      base[k * 3 + 1] = bust[1];
      base[k * 3 + 2] = bust[2];
      const bw = bindWeights(qRest, restAll, fade);
      // stitched edges and the lower band hold position more firmly
      const rim = smooth(1 - Math.abs(Math.cos(param[k].a)), 0.55, 0.9);
      const free = (1 - rim) * smooth(yM, -0.081, -0.036);
      const slip = free * [0.47, 0.21, 0.55, 0.78][id];
      bindings.push({ k, list: bw, slip });
    }
    geometry.attributes.position.array.set(base);
    geometry.attributes.position.needsUpdate = true;
    geometry.computeVertexNormals();
    panel.visible = true;
    lagL.reset();
    lagR.reset();
    bindTeeNow(); // the shirt binding needs the shells, which exist from here on
  }

  function panelTintHex() {
    return tint.value.getHex();
  }

  /** Tie the panel's tint to her top colour. */
  function setTeeColor(hex) {
    tint.value.setHex(hex);
  }

  // ---- tee binding (mode 'tee') ------------------------------------------
  // The shirt's own vertices are bound the moment the rest shells exist —
  // bindTee() only registers the mesh, bind() does the actual work, so
  // calling bindTee() at boot (before the first bind) is safe.
  let teeMeshPending = null;

  function bindTee(mesh) {
    teeMeshPending = mesh;
    teeBindings = null;
  }

  function bindTeeNow() {
    if (!teeMeshPending || !shellL || !shellR) return;
    teeGeometry = teeMeshPending.geometry;
    const pos = teeGeometry.attributes.position;
    teeBase = Float32Array.from(pos.array);
    teeBindings = [];
    for (let i = 0; i < pos.count; i++) {
      const px = teeBase[i * 3], py = teeBase[i * 3 + 1], pz = teeBase[i * 3 + 2];
      if (py > -0.55 || py < -1.72) continue;                 // only the chest zone
      if (pz < 0.18) continue;                                // front half only
      const q = [(px - THORAX_ORIGIN[0]) / SCALE, (py - THORAX_ORIGIN[1]) / SCALE, (pz - THORAX_ORIGIN[2]) / SCALE];
      const front = smooth(Math.cos(Math.asin(clamp(px / 1.35, -1, 1))), 0, 0.55);
      const fade = front
        * smooth(q[1], -0.085, -0.03)
        * (1 - 0.6 * smooth(q[1], 0.05, 0.105));
      const list = bindWeights(q, [...shellL.rest, ...shellR.rest], fade * 0.9);
      if (list) teeBindings.push({ k: i, list });
    }
  }

  function setMode(mode) {
    panel.visible = mode === 'gear';
  }

  function setPointsVisible(v) {
    dots.visible = v;
  }

  const dispFlat = new Float64Array(114); // 38 points x 3, L block then R block

  /** Apply one physics frame. dispL/dispR: {point: [x,y,z]} in metres. */
  function update(dispL, dispR, { mode = 'gear', dt = 1 / 60, detail = true } = {}) {
    if (!bindings) return;
    let i = 0;
    for (const k of POINTS) {
      const d = dispL[k];
      dispFlat[i++] = d[0]; dispFlat[i++] = d[1]; dispFlat[i++] = d[2];
    }
    for (const k of POINTS) {
      const d = dispR[k];
      dispFlat[i++] = d[0]; dispFlat[i++] = d[1]; dispFlat[i++] = d[2];
    }

    const lagged = detail
      ? [lagL.step(dt, dispFlat.slice(0, 57), style.value),
         lagR.step(dt, dispFlat.slice(57), style.value)]
      : null;

    const attr = geometry.attributes.position;
    const a = attr.array;
    a.set(base);
    // scatter the displacements through the weights
    for (const b of bindings) {
      if (!b.list) continue;
      const k3 = b.k * 3;
      let lx = 0, ly = 0, lz = 0;
      for (let p = 0; p < b.list.length; p += 2) {
        const n = b.list[p], w = b.list[p + 1];
        const side = n < 19 ? 0 : 1;   // 19 points per side, 57 values per lag array
        const j = (n % 19) * 3;
        a[k3] += w * dispFlat[n * 3] * SCALE;
        a[k3 + 1] += w * dispFlat[n * 3 + 1] * SCALE;
        a[k3 + 2] += w * dispFlat[n * 3 + 2] * SCALE;
        if (lagged) {
          lx += w * lagged[side][j] * SCALE;
          ly += w * lagged[side][j + 1] * SCALE;
          lz += w * lagged[side][j + 2] * SCALE;
        }
      }
      if (lagged) {
        a[k3] += b.slip * lx;
        a[k3 + 1] += b.slip * ly;
        a[k3 + 2] += 0.32 * b.slip * lz;
      }
      // response: stretch along the surface normal, for the shader
      const nx = param[b.k].n[0], ny = param[b.k].n[1], nz = param[b.k].n[2];
      const stretch = ((a[k3] - base[k3]) * nx + (a[k3 + 1] - base[k3 + 1]) * ny + (a[k3 + 2] - base[k3 + 2]) * nz) / SCALE;
      response.array[b.k * 2] = clamp(stretch / 0.02, 0, 1);
      response.array[b.k * 2 + 1] = clamp(stretch / 0.02, -1, 0);
    }
    // keep neighbouring rows ordered during compression
    if (order.on) {
      const stride = NU + 1;
      for (let col = 0; col <= NU; col++) {
        for (let row = NV; row > 0; row--) {
          const k = (row * stride + col) * 3 + 1;
          const below = k - stride * 3;
          const gap = (base[k] - base[below]) * 0.22;
          a[k] = Math.max(a[k], a[below] + gap);
        }
      }
    }
    response.needsUpdate = true;
    attr.needsUpdate = true;
    geometry.computeVertexNormals();

    // tee mode: the same scatter into the shirt vertices
    if (mode === 'tee' && teeBindings && teeGeometry) {
      const tp = teeGeometry.attributes.position;
      tp.array.set(teeBase);
      for (const b of teeBindings) {
        const k3 = b.k * 3;
        for (let p = 0; p < b.list.length; p += 2) {
          const n = b.list[p], w = b.list[p + 1];
          tp.array[k3] += w * dispFlat[n * 3] * SCALE * 0.85;
          tp.array[k3 + 1] += w * dispFlat[n * 3 + 1] * SCALE * 0.85;
          tp.array[k3 + 2] += w * dispFlat[n * 3 + 2] * SCALE * 0.85;
        }
      }
      tp.needsUpdate = true;
      teeGeometry.computeVertexNormals();
    }

    // the 38 points ride on the panel
    if (dots.visible) {
      for (let n = 0; n < 38; n++) {
        const sideRest = n < 19 ? shellL.rest[n] : shellR.rest[n - 19];
        const base2 = n < 19 ? 0 : 57;
        const j = (n % 19) * 3;
        const q = [
          THORAX_ORIGIN[0] + (sideRest[0] + dispFlat[base2 + j]) * SCALE,
          THORAX_ORIGIN[1] + (sideRest[1] + dispFlat[base2 + j + 1]) * SCALE,
          THORAX_ORIGIN[2] + (sideRest[2] + dispFlat[base2 + j + 2]) * SCALE,
        ];
        dots.setMatrixAt(n, dotMatrix.makeTranslation(q[0], q[1], q[2]));
      }
      dots.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    group,
    panel,
    dots,
    bind,
    bindTee,
    update,
    setMode,
    setPointsVisible,
    setTeeColor,
    get bound() { return bindings !== null; },
  };
}
