/* SMD Guide: Three.js viewer (View A). Contract: design/SPEC.md "scene.js interface".
 * Look: hidden-line drafting style (pale faces, ink edges, orthographic camera).
 * Units: mm. Axes: x = L, y = up (H), z = W. Part sits on y = 0.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

/* ---------------------------------------------------------------- palettes */

const THEMES = {
  light: { // drafting film
    sheet: '#F4F6F5', ink: '#22272B', ink2: '#59636A', hair: '#CCD3D6',
    redline: '#B3261E', blue: '#2F6C9F',
    sub: '#F6F6F2', coat: '#50585E', term: '#C9D0D4',
    ceramic: '#D2B88E', mlccTerm: '#C9D0D4', plain: '#ECEEEE', frame: '#AEBBC9',
    pcb: '#E4EAEC', pcbEdge: '#A3ACB1',
  },
  dark: { // night drafting
    sheet: '#14191C', ink: '#D8DEE1', ink2: '#97A2A8', hair: '#2A3338',
    redline: '#FF6B5E', blue: '#6FA8DC',
    sub: '#4A5358', coat: '#1D2326', term: '#7E8A90',
    ceramic: '#6B5A40', mlccTerm: '#7E8A90', plain: '#3A4348', frame: '#7C8CA0',
    pcb: '#1E2629', pcbEdge: '#3C484E',
  },
};

const DEFAULT_LAYERS = { body: true, tol: true, land: true, mfr: false, dims2: false };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '-');

/* ---------------------------------------------------------------- shape registry */

const SHAPES = new Map();

/**
 * Register a part builder. buildFn(typical, ctx, model) adds meshes to ctx.group.
 * ctx = { pal, group, face(colorKey) -> material, box(w,h,d,x,y,z,material), extrude(pts,depth,material),
 *         dashed (set true to draw the following edges dashed) }
 */
export function registerShape(name, buildFn) {
  SHAPES.set(name, buildFn);
}

registerShape('chip-resistor', ({ L, W, H, term, termTop }, ctx) => {
  const e = clamp(H * 0.05, 0.01, 0.03);              // electrode plate thickness
  const t = clamp(L * 0.014, 0.015, 0.05);             // end-face thickness
  const aTop = clamp(termTop ?? term ?? L * 0.18, t * 2, L * 0.4);
  const aBot = clamp(term ?? aTop, t * 2, L * 0.4);
  const mSub = ctx.face('sub'), mCoat = ctx.face('coat'), mTerm = ctx.face('term');
  // white alumina substrate
  ctx.box(L - 2 * t, H - 2 * e, W, 0, H / 2, 0, mSub);
  // black overcoat, inset from the ends
  const cl = Math.max(L - 2 * aTop - 0.06, L * 0.2);
  ctx.box(cl, 0.012, W * 0.84, 0, H - e + 0.006, 0, mCoat);
  for (const s of [-1, 1]) {
    ctx.box(aTop - t, e, W, s * (L / 2 - t - (aTop - t) / 2), H - e / 2, 0, mTerm); // top electrode
    ctx.box(aBot - t, e, W, s * (L / 2 - t - (aBot - t) / 2), e / 2, 0, mTerm);     // bottom electrode
    ctx.box(t, H, W, s * (L / 2 - t / 2), H / 2, 0, mTerm);                          // end face
  }
});

/* Metal strip / metal plate shunt (Vishay WSLP, KOA TLR, Isabellenhütte FMP): resistive alloy plate,
 * coated on top, solderable terminals on the bottom only. term = bottom terminal length b, which the makers
 * change with the resistance value (so the drawn terminals follow the selected value). */
registerShape('shunt', ({ L, W, H, term }, ctx) => {
  const e = clamp(H * 0.12, 0.02, 0.08);               // terminal plating thickness
  const c = clamp(H * 0.1, 0.02, 0.06);                // top coating thickness
  const b = clamp(term ?? L * 0.25, 0.1, L * 0.45);
  const mMetal = ctx.face('frame'), mCoat = ctx.face('coat'), mTerm = ctx.face('term');
  ctx.box(L, H - e - c, W, 0, e + (H - e - c) / 2, 0, mMetal);                       // alloy plate
  ctx.box(L, c, W, 0, H - c / 2, 0, mCoat);                                           // top coating
  ctx.box(Math.max(L - 2 * b - 0.04, 0.05), e * 0.8, W * 0.92, 0, e * 0.4, 0, mCoat); // bottom coating between terminals
  for (const sg of [-1, 1]) ctx.box(b, e, W, sg * (L / 2 - b / 2), e / 2, 0, mTerm);  // bottom terminals
});

registerShape('chip-mlcc', ({ L, W, H, term }, ctx) => {
  const t = clamp(Math.min(H, W) * 0.07, 0.015, 0.06);   // termination plating thickness
  const bw = clamp(term ?? L * 0.2, t * 2, L * 0.4);       // band width
  const mCer = ctx.face('ceramic'), mTerm = ctx.face('mlccTerm');
  ctx.box(L - 2 * bw, H, W, 0, H / 2, 0, mCer);
  for (const s of [-1, 1]) {
    const cx = s * (L / 2 - bw / 2);
    ctx.box(bw, H - 2 * t, W - 2 * t, cx, H / 2, 0, mCer);                          // core under the band
    ctx.box(bw, t, W, cx, H - t / 2, 0, mTerm);                                      // top
    ctx.box(bw, t, W, cx, t / 2, 0, mTerm);                                          // bottom
    ctx.box(bw - t, H - 2 * t, t, s * (L / 2 - bw / 2 - t / 2), H / 2, W / 2 - t / 2, mTerm);  // side +z
    ctx.box(bw - t, H - 2 * t, t, s * (L / 2 - bw / 2 - t / 2), H / 2, -W / 2 + t / 2, mTerm); // side -z
    ctx.box(t, H, W, s * (L / 2 - t / 2), H / 2, 0, mTerm);                          // end face
  }
});

/* Metal lead frame MLCC ("MegaCap"): 1 or 2 stacked chips between two bent sheet-metal frames.
 * typical: L, W, H (H = overall height above the PCB), leadType 'L'|'J'|'tab', chips, E (foot length, may be missing),
 * standoff (PCB to lowest chip, default 0.4), leadThickness (default 0.1), Hindicative (H unknown: dashed vertical edges).
 * L assumption: L spans the frame's outer plate faces, from the datasheet notes.
 *  - J: feet fold inward under the body, so they lie inside L.
 *  - L: the PDC FE notes read L as not including the outward foot, so the feet stick out beyond L by E.
 *  - tab (Knowles): the sheet states L1 "including leads", so the plates move in and the short outward foot ends at L/2. */
registerShape('mlcc-leaded', ({ L, W, H, leadType = 'J', chips = 1, E, standoff, leadThickness, Hindicative }, ctx) => {
  const t = clamp(leadThickness ?? 0.1, 0.04, 0.3);
  const so = clamp(standoff ?? 0.4, t * 1.5, H * 0.4);
  const foot = leadType === 'tab' ? clamp(E ?? L * 0.1, 0.2, L * 0.12) : clamp(E ?? L * 0.25, 0.2, L * 0.46);
  const px = leadType === 'tab' ? L / 2 - foot : L / 2;             // x of the plate's outer face
  const gap = chips > 1 ? 0.05 : 0;
  const hc = (H - so - gap * (chips - 1)) / chips;                    // height of one chip
  const Lc = 2 * (px - t);                                            // chip length between the plates
  const bw = clamp(Lc * 0.14, 0.1, 0.6);                              // termination band width
  const mCer = ctx.face('ceramic'), mTerm = ctx.face('mlccTerm'), mFrame = ctx.face('frame');
  const dash = !!Hindicative;
  ctx.dashed = dash;
  for (let i = 0; i < chips; i++) {
    const y = so + i * (hc + gap) + hc / 2;
    ctx.box(Lc - 2 * bw, hc, W, 0, y, 0, mCer);
    for (const sg of [-1, 1]) ctx.box(bw, hc, W, sg * (Lc / 2 - bw / 2), y, 0, mTerm);
  }
  // frame profile in x/y, extruded across W; sg mirrors it to the other end
  const prof = leadType === 'J'
    ? [[px, 0], [px, H], [px - t, H], [px - t, t], [px - foot, t], [px - foot, 0]]
    : [[px - t, 0], [px - t, H], [px, H], [px, t], [px + foot, t], [px + foot, 0]];
  for (const sg of [-1, 1]) ctx.extrude(prof.map(([x, y]) => [sg * x, y]), W, mFrame);
  ctx.dashed = false;
});

function plainBox({ L, W, H }, ctx) {
  ctx.box(L, H, W, 0, H / 2, 0, ctx.face('plain'));
}

/* ---------------------------------------------------------------- helpers */

function disposeObject(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const m = o.material;
    if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
  });
}

function emptyGroup(g) {
  for (const child of [...g.children]) {
    g.remove(child);
    disposeObject(child);
    child.traverse((o) => { if (o.element && o.element.parentNode) o.element.parentNode.removeChild(o.element); });
  }
}

function toColor(c, fallback) {
  try {
    const col = new THREE.Color();
    col.set(c);
    return col;
  } catch { return new THREE.Color(fallback); }
}

/* ---------------------------------------------------------------- viewer */

export function createViewer(container, { theme = 'light', onUserOrbit = null } = {}) {
  let renderer, labelRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch (err) {
    console.warn('scene.js: WebGL unavailable', err);
    throw new Error('WebGL unavailable');
  }

  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
  container.appendChild(renderer.domElement);

  labelRenderer = new CSS2DRenderer();
  Object.assign(labelRenderer.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none', overflow: 'hidden' });
  container.appendChild(labelRenderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -200, 200);
  const VIEW_DIR = new THREE.Vector3(4, 3.1, 4.4).normalize();
  camera.position.copy(VIEW_DIR).multiplyScalar(30);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minZoom = 0.5; controls.maxZoom = 5;
  controls.autoRotateSpeed = 0.55;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  controls.autoRotate = !reduced;
  controls.addEventListener('start', () => {
    controls.autoRotate = false;
    tween = null;
    if (currentView) { currentView = null; onUserOrbit?.(); }
  });

  scene.add(new THREE.AmbientLight(0xffffff, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(2, 5, 3);
  scene.add(key);

  const G = { body: new THREE.Group(), tol: new THREE.Group(), land: new THREE.Group(), mfr: new THREE.Group(), dims: new THREE.Group(), dims2: new THREE.Group() };
  Object.values(G).forEach((g) => scene.add(g));

  let pal = THEMES[theme] || THEMES.light;
  let layers = { ...DEFAULT_LAYERS };
  let model = null;
  let frame = 5;            // half-height of the ortho frustum at zoom 1
  let raf = 0;
  let tween = null;         // camera tween in flight
  let currentView = 'iso';  // preset name, or null after the user orbits
  let pcbMat = null;        // PCB material, made see-through in the bottom view
  let disposed = false;

  const applyLayers = () => {
    for (const k of Object.keys(DEFAULT_LAYERS)) {
      G[k].visible = !!layers[k];
      G[k].traverse((o) => { if (o.isCSS2DObject) o.visible = !!layers[k]; });   // CSS2DRenderer ignores parent visibility
    }
  };
  const applyPcb = () => {
    if (!pcbMat) return;
    const see = currentView === 'bottom';
    pcbMat.transparent = see; pcbMat.opacity = see ? 0.22 : 1; pcbMat.depthWrite = !see;
    pcbMat.needsUpdate = true;
  };

  const po = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };

  function makeCtx(group) {
    const edgeMat = new THREE.LineBasicMaterial({ color: pal.ink });
    const dashMat = new THREE.LineDashedMaterial({ color: pal.ink, dashSize: 0.08, gapSize: 0.05 });
    const edges = (g, ctx, pos) => {
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), ctx.dashed ? dashMat : edgeMat);
      e.position.copy(pos);
      if (ctx.dashed) e.computeLineDistances();
      group.add(e);
    };
    return {
      pal, group, dashed: false,
      face: (key) => new THREE.MeshLambertMaterial({ color: pal[key] ?? pal.plain, ...po }),
      box(w, h, d, x, y, z, mat) {
        const g = new THREE.BoxGeometry(Math.max(w, 1e-4), Math.max(h, 1e-4), Math.max(d, 1e-4));
        const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); group.add(m);
        edges(g, this, m.position);
      },
      /* closed x/y polygon extruded along z, centered on z = 0 */
      extrude(pts, depth, mat) {
        const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
        const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
        g.translate(0, 0, -depth / 2);
        const m = new THREE.Mesh(g, mat); group.add(m);
        edges(g, this, new THREE.Vector3());
      },
    };
  }

  function rectLoop(x, z, w, d, y, mat) {
    const p = [x - w / 2, y, z - d / 2, x + w / 2, y, z - d / 2, x + w / 2, y, z - d / 2, x + w / 2, y, z + d / 2,
      x + w / 2, y, z + d / 2, x - w / 2, y, z + d / 2, x - w / 2, y, z + d / 2, x - w / 2, y, z - d / 2];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const ls = new THREE.LineSegments(g, mat);
    if (mat.isLineDashedMaterial) ls.computeLineDistances();
    return ls;
  }

  function boxEdges(l, h, w, mat, y0 = 0) {
    const g = new THREE.BoxGeometry(l, h, w);
    const ls = new THREE.LineSegments(new THREE.EdgesGeometry(g), mat);
    ls.position.y = y0 + h / 2;
    if (mat.isLineDashedMaterial) ls.computeLineDistances();
    g.dispose(); // EdgesGeometry holds its own buffers
    return ls;
  }

  function labelEl(name, value, text) {
    const el = document.createElement('div');
    el.style.cssText = `font:700 13px/1 'B612','Barlow Semi Condensed',monospace;font-variant-numeric:tabular-nums;white-space:nowrap;padding:2px 4px;background:${pal.sheet};color:${pal.ink}`;
    const i = document.createElement('i');
    i.textContent = name;
    i.style.cssText = `font-style:normal;font-weight:400;margin-right:4px;color:${pal.ink2}`;
    el.append(i, document.createTextNode(text ?? f2(value)));
    return el;
  }

  /* dimension callout: extension lines, dimension line, open arrowheads, label */
  function addDim(name, value, p1, p2, off, s, sink, text) {
    const offN = off.clone().normalize();
    const A = p1.clone().add(off), B = p2.clone().add(off);
    const pts = [p1.clone().addScaledVector(offN, 0.1 * s), A.clone().addScaledVector(offN, 0.1 * s),
      p2.clone().addScaledVector(offN, 0.1 * s), B.clone().addScaledVector(offN, 0.1 * s), A, B];
    const dir = B.clone().sub(A).normalize();
    const ah = Math.min(clamp(0.06 * s, 0.05, 0.3), A.distanceTo(B) / 5);   // heads never fill more than 44 % of a short dimension (0201 W = 0.3 mm)
    for (const [P, d] of [[A, dir], [B, dir.clone().negate()]]) {
      const base = P.clone().addScaledVector(d, ah * 2.2);
      pts.push(P, base.clone().addScaledVector(offN, ah * 0.7), P, base.clone().addScaledVector(offN, -ah * 0.7));
    }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    sink.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: pal.ink })));
    const obj = new CSS2DObject(labelEl(name, value, text));
    obj.position.copy(A.clone().lerp(B, 0.5)).addScaledVector(offN, 0.1 * s);
    sink.add(obj);
  }

  function rebuild() {
    for (const g of Object.values(G)) emptyGroup(g);
    if (!model) return;

    const ty = model.typical;
    const env = model.envelope || {};
    const mx = (k) => env[k]?.max ?? ty[k];
    const Lm = Math.max(mx('L'), ty.L), Wm = Math.max(mx('W'), ty.W), Hm = Math.max(mx('H'), ty.H);
    const s = Math.max(Lm, Wm);                      // characteristic size for offsets
    const leaded = model.shape === 'mlcc-leaded';
    // L-type feet stick out beyond L (see the 'mlcc-leaded' builder), so the scene is wider than L
    const feetOut = leaded && ty.leadType === 'L' ? Math.min(ty.E ?? ty.L * 0.25, ty.L * 0.46) : 0;
    const Lx = Lm + 2 * feetOut;

    /* ---- body */
    const build = SHAPES.get(model.shape);
    if (!build) console.warn(`scene.js: unknown shape "${model.shape}", drawing a plain box`);
    (build || plainBox)(ty, makeCtx(G.body), model);

    /* ---- tol: max box translucent + solid redline edges, min box dashed */
    {
      const redSolid = new THREE.LineBasicMaterial({ color: pal.redline });
      const geo = new THREE.BoxGeometry(Lm, Hm, Wm);
      const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: pal.redline, transparent: true, opacity: 0.07, depthWrite: false }));
      fill.position.y = Hm / 2; G.tol.add(fill);
      G.tol.add(boxEdges(Lm, Hm, Wm, redSolid));
      const mn = (k) => env[k]?.min;
      const pm = env.partialMin || {};
      if (mn('L') != null && mn('W') != null && mn('H') != null && !pm.L && !pm.W && !pm.H) {
        G.tol.add(boxEdges(mn('L'), mn('H'), mn('W'),
          new THREE.LineDashedMaterial({ color: pal.redline, dashSize: 0.03 * s, gapSize: 0.02 * s })));
      }
    }

    /* ---- land: PCB plane, maker pads, IPC pads */
    const padsByMfr = model.pads?.mfr || [];
    const ipc = model.pads?.ipc || null;
    let padHX = 0, padHZ = 0;
    for (const p of [...padsByMfr, ...(ipc ? [ipc] : [])]) {
      padHX = Math.max(padHX, p.gap / 2 + p.padX);
      padHZ = Math.max(padHZ, p.padY / 2);
    }
    const pcbHX = 1.6 * Math.max(Lx / 2, padHX), pcbHZ = 2 * Math.max(Wm / 2, padHZ);
    {
      const pcbT = 0.06;
      const geo = new THREE.BoxGeometry(pcbHX * 2, pcbT, pcbHZ * 2);
      pcbMat = new THREE.MeshLambertMaterial({ color: pal.pcb, ...po });
      const pcb = new THREE.Mesh(geo, pcbMat);
      pcb.position.y = -pcbT / 2; G.land.add(pcb);
      const pe = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: pal.pcbEdge }));
      pe.position.copy(pcb.position); G.land.add(pe);

      const dy = 0.004 * clamp(s / 1.6, 0.25, 1);   // pad layer pitch shrinks with tiny bodies (0201 H = 0.3 mm)
      padsByMfr.forEach((p, i) => {
        const col = toColor(p.color, pal.ink);
        const y = 1.5 * dy + i * dy;
        const line = new THREE.LineBasicMaterial({ color: col });
        for (const sg of [-1, 1]) {
          const cx = sg * (p.gap / 2 + p.padX / 2);
          const fg = new THREE.PlaneGeometry(p.padX, p.padY);
          fg.rotateX(-Math.PI / 2);
          const fm = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
          fm.position.set(cx, y, 0); G.land.add(fm);
          G.land.add(rectLoop(cx, 0, p.padX, p.padY, y, line));
        }
      });
      if (ipc) {
        const dash = new THREE.LineDashedMaterial({ color: pal.ink, dashSize: 0.04 * s, gapSize: 0.025 * s });
        const y = 3 * dy + padsByMfr.length * dy;
        for (const sg of [-1, 1]) G.land.add(rectLoop(sg * (ipc.gap / 2 + ipc.padX / 2), 0, ipc.padX, ipc.padY, y, dash));
      }
    }

    /* ---- mfr: nominal wireframe box per maker */
    for (const o of model.outlines || []) {
      G.mfr.add(boxEdges(o.L, o.H, o.W, new THREE.LineBasicMaterial({ color: toColor(o.color, pal.ink) })));
    }

    /* ---- dimension callouts */
    if (model.labels) {
      const V = (x, y, z) => new THREE.Vector3(x, y, z);
      const { L, W, H } = ty;
      const gap = 0.3 * s;
      addDim('L', L, V(-L / 2, 0, Wm / 2), V(L / 2, 0, Wm / 2), V(0, 0, gap), s, G.dims);
      addDim('W', W, V(Lx / 2, 0, -W / 2), V(Lx / 2, 0, W / 2), V(gap, 0, 0), s, G.dims);
      addDim('H', H, V(-Lx / 2, 0, Wm / 2), V(-Lx / 2, H, Wm / 2), V(-gap, 0, gap), s, G.dims, ty.Hindicative ? 'n/a' : undefined);
    }

    /* ---- dims2: termination length callout, one end (resistor a on top / b underneath, MLCC BW) */
    if (leaded) {
      // E on the +x foot: J folds inward, L-type points outward, tab foot ends at L/2
      const V = (x, y, z) => new THREE.Vector3(x, y, z);
      const { L, W } = ty, off = V(0, 0, 0.16 * s);
      const f = ty.E != null ? (ty.leadType === 'tab' ? Math.min(ty.E, L * 0.12) : Math.min(ty.E, L * 0.46)) : 0;
      if (f > 0) {
        const [a, b] = ty.leadType === 'L' ? [L / 2, L / 2 + f] : [L / 2 - f, L / 2];
        addDim('E', ty.E, V(a, 0, W / 2), V(b, 0, W / 2), off, s, G.dims2);
      }
    } else if (model.shape === 'shunt') {
      const V = (x, y, z) => new THREE.Vector3(x, y, z);
      const { L, W } = ty, off = V(0, 0, 0.16 * s);
      if (ty.term > 0) addDim('b', ty.term, V(-L / 2, 0, W / 2), V(-L / 2 + ty.term, 0, W / 2), off, s, G.dims2);
    } else if (model.shape === 'chip-resistor' || model.shape === 'chip-mlcc') {
      const V = (x, y, z) => new THREE.Vector3(x, y, z);
      const { L, W, H } = ty, off = V(0, 0, 0.16 * s);
      if (model.shape === 'chip-mlcc') {
        if (ty.term > 0) addDim('BW', ty.term, V(L / 2 - ty.term, H, W / 2), V(L / 2, H, W / 2), off, s, G.dims2);
      } else {
        if (ty.termTop > 0) addDim('a', ty.termTop, V(L / 2 - ty.termTop, H, W / 2), V(L / 2, H, W / 2), off, s, G.dims2);
        if (ty.term > 0) addDim('b', ty.term, V(-L / 2, 0, W / 2), V(-L / 2 + ty.term, 0, W / 2), off, s, G.dims2);
      }
    }
    applyPcb();

    /* ---- framing: ortho half-height that fits everything for any orbit angle */
    const hx = Math.max(Lx / 2, padHX), hz = Math.max(Wm / 2, padHZ), hy = Hm / 2;
    frame = Math.sqrt(hx * hx + hz * hz + hy * hy) * 1.05;
    controls.target.set(0, Hm / 3, 0);
    updateFrustum();
    controls.update();
    if (currentView && currentView !== 'iso') placeView(currentView);
    applyLayers();
  }

  /* camera directions (camera position relative to the target); x = L, y = up, z = W */
  const VIEWS = {
    iso: VIEW_DIR,
    top: new THREE.Vector3(0, 1, 1e-4).normalize(),      // looks down at L x W
    bottom: new THREE.Vector3(0, -1, 1e-4).normalize(),  // looks up from under the PCB
    front: new THREE.Vector3(0, 0, 1),    // looks along -Z at the L x H face
    side: new THREE.Vector3(1, 0, 0),     // looks along -X (the L axis) at the W x H end face
  };
  function placeView(name) {
    camera.position.copy(controls.target).addScaledVector(VIEWS[name], 30);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    controls.update();
  }

  function updateFrustum() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    const asp = w / h;
    const hw = asp >= 1 ? frame * asp : frame, hh = asp >= 1 ? frame : frame / asp;
    camera.left = -hw; camera.right = hw; camera.top = hh; camera.bottom = -hh;
    camera.updateProjectionMatrix();
  }

  function resize() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    labelRenderer.setSize(w, h);
    updateFrustum();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();
  applyLayers();

  function loop() {
    if (disposed) return;
    raf = requestAnimationFrame(loop);
    if (tween) {
      const k = Math.min(1, (performance.now() - tween.t0) / tween.ms), e = k * k * (3 - 2 * k);
      const v = k >= 1 ? tween.to.clone() : tween.a.clone().applyQuaternion(new THREE.Quaternion().slerp(tween.q, e));
      camera.position.copy(controls.target).addScaledVector(v, 30);
      camera.zoom = tween.z0 + (1 - tween.z0) * e;
      camera.updateProjectionMatrix();
      if (k >= 1) tween = null;
    }
    controls.update();
    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
  }
  loop();

  return {
    update(m) { model = m; rebuild(); },
    setLayers(l) { layers = { ...layers, ...l }; applyLayers(); },
    setTheme(name) {
      pal = THEMES[name] || THEMES.light;
      rebuild();
    },
    setView(name) {
      if (!VIEWS[name]) return;
      currentView = name;
      controls.autoRotate = false;
      applyPcb();
      const to = VIEWS[name], a = camera.position.clone().sub(controls.target).normalize();
      if (reduced) { tween = null; placeView(name); return; }
      tween = { a, to: to.clone(), q: new THREE.Quaternion().setFromUnitVectors(a, to), z0: camera.zoom, t0: performance.now(), ms: 350 };
    },
    resetView() {
      tween = null;
      currentView = 'iso';
      applyPcb();
      controls.target.set(0, (model ? Math.max(model.envelope?.H?.max ?? 0, model.typical.H) : 1) / 3, 0);
      camera.position.copy(controls.target).addScaledVector(VIEW_DIR, 30);
      camera.zoom = 1;
      camera.updateProjectionMatrix();
      controls.autoRotate = !reduced;
      controls.update();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      for (const g of Object.values(G)) emptyGroup(g);
      renderer.dispose();
      renderer.domElement.remove();
      labelRenderer.domElement.remove();
    },
  };
}
