import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { M } from "./util.js";
import { MAT } from "./materials.js";

// Procedural multi-part models. Each builder returns a Group in local metres: origin at the footprint centre on the
// floor, front toward +z (wall-mounted items: wall plane at z = 0), unless noted.

export function mesh(geo, mat, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}
export function place(o, x, y, z, ry = 0, rx = 0, rz = 0) {
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  return o;
}
const rb = (w, h, d, r, mat, seg = 2) =>
  mesh(new RoundedBoxGeometry(w, h, d, seg, r), mat);
const bx = (w, h, d, mat, cast = true) =>
  mesh(new THREE.BoxGeometry(w, h, d), mat, cast);
const cy = (rt, rbm, h, mat, seg = 20) =>
  mesh(new THREE.CylinderGeometry(rt, rbm, h, seg), mat);
const cyX = (r, len, mat, seg = 16) =>
  mesh(new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2), mat);
const cyZ = (r, len, mat, seg = 16) =>
  mesh(new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2), mat);
const lathe = (pts, mat, seg = 40) =>
  mesh(
    new THREE.LatheGeometry(
      pts.map(([r, y]) => new THREE.Vector2(r, y)),
      seg,
    ),
    mat,
  );
const tube = (pts, r, mat, n = 48, radial = 12) =>
  mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))),
      n,
      r,
      radial,
      false,
    ),
    mat,
  );
const plane = (w, h, mat) => mesh(new THREE.PlaneGeometry(w, h), mat, false);

// Upholstery block: superellipsoid with softened, slightly pinched seams (thickness along y).
export function cushion(
  w,
  h,
  d,
  mat,
  { e = 0.2, ey = 0.45, pinch = 0.25, seg = 24 } = {},
) {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75));
  const p = g.attributes.position;
  const sp = (v, k) => Math.sign(v) * Math.pow(Math.abs(v), k);
  for (let i = 0; i < p.count; i++) {
    const x = sp(p.getX(i), e),
      z = sp(p.getZ(i), e);
    const y =
      sp(p.getY(i), ey) *
      (1 - pinch * Math.pow(Math.max(Math.abs(x), Math.abs(z)), 6));
    p.setXYZ(i, (x * w) / 2, (y * h) / 2, (z * d) / 2);
  }
  g.computeVertexNormals();
  // Pole vertices only touch zero-area triangles: give them the pole direction instead of a zero normal (NaN in shaders).
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) {
    if (Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) < 1e-6)
      n.setXYZ(i, 0, Math.sign(p.getY(i)) || 1, 0);
  }
  return mesh(g, mat);
}

let _local = null;
function local() {
  if (_local) return _local;
  const holes = document.createElement("canvas");
  holes.width = holes.height = 128;
  const c = holes.getContext("2d");
  c.fillStyle = "#c9ccd0";
  c.fillRect(0, 0, 128, 128);
  c.fillStyle = "#1b1c1e";
  for (let ring = 0; ring < 5; ring++) {
    const r = 10 + ring * 11,
      n = ring === 0 ? 1 : 6 + ring * 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      c.beginPath();
      c.arc(
        64 + Math.cos(a) * (ring ? r : 0),
        64 + Math.sin(a) * (ring ? r : 0),
        3.2,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
  }
  const tex = new THREE.CanvasTexture(holes);
  tex.colorSpace = THREE.SRGBColorSpace;
  _local = {
    strainer: new THREE.MeshStandardMaterial({
      map: tex,
      metalness: 1,
      roughness: 0.3,
    }),
    ceramicIn: Object.assign(M.ceramic.clone(), { side: THREE.BackSide }),
    shadeIn: new THREE.MeshStandardMaterial({
      color: 0xf4f1ea,
      roughness: 0.6,
      side: THREE.BackSide,
    }),
    display: new THREE.MeshStandardMaterial({
      color: 0x0b0d10,
      emissive: 0x58b8ff,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    }),
    panel: new THREE.MeshStandardMaterial({
      color: 0xd9dadc,
      roughness: 0.35,
      metalness: 0.2,
    }),
    drum: new THREE.MeshStandardMaterial({
      color: 0x5c6066,
      metalness: 0.8,
      roughness: 0.35,
    }),
    soil: new THREE.MeshStandardMaterial({ color: 0x3b2f25, roughness: 1 }),
    nozzle: new THREE.MeshStandardMaterial({
      color: 0x8d9196,
      roughness: 0.5,
      metalness: 0.3,
    }),
    towel: MAT.towel || M.linen,
    book: [0x6d7b86, 0xc9b79c, 0x8b5e4a, 0x2f3b45].map(
      (c2) => new THREE.MeshStandardMaterial({ color: c2, roughness: 0.8 }),
    ),
  };
  return _local;
}

// ------------------------------------------------------------------ living room
export function sofa({
  w = 2.2,
  d = 0.92,
  fabric = MAT.sofa,
  legs = MAT.blackMetal,
  accent = MAT.accent,
  seats = 3,
} = {}) {
  const g = new THREE.Group();
  const legH = 0.1,
    base = 0.3,
    armW = 0.16,
    armH = 0.62,
    backH = 0.8,
    backD = 0.2;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      g.add(
        place(
          cy(0.017, 0.011, legH, legs, 12),
          sx * (w / 2 - 0.09),
          legH / 2,
          sz * (d / 2 - 0.09),
        ),
      );
  g.add(
    place(
      rb(w - 0.02, base - legH, d - 0.02, 0.025, fabric),
      0,
      (legH + base) / 2,
      0,
    ),
  );
  for (const sx of [-1, 1])
    g.add(
      place(
        rb(armW, armH - legH, d, 0.05, fabric, 3),
        sx * (w / 2 - armW / 2),
        (legH + armH) / 2,
        0,
      ),
    );
  g.add(
    place(
      rb(w - 2 * armW + 0.04, backH - base, backD, 0.05, fabric, 3),
      0,
      (base + backH) / 2,
      -d / 2 + backD / 2,
    ),
  );
  const cw = (w - 2 * armW) / seats,
    seatD = d - backD - 0.02;
  for (let i = 0; i < seats; i++) {
    const x = -w / 2 + armW + cw * (i + 0.5);
    g.add(
      place(
        cushion(cw - 0.01, 0.17, seatD, fabric, {
          e: 0.16,
          ey: 0.45,
          pinch: 0.18,
        }),
        x,
        base + 0.08,
        -d / 2 + backD + seatD / 2 + 0.01,
      ),
    );
    g.add(
      place(
        cushion(cw - 0.03, 0.16, 0.44, fabric, { e: 0.2, ey: 0.4, pinch: 0.2 }),
        x,
        base + 0.37,
        -d / 2 + backD + 0.07,
        0,
        -Math.PI / 2 - 0.16,
      ),
    );
  }
  for (const sx of [-1, 1]) {
    g.add(
      place(
        cushion(0.44, 0.13, 0.44, accent, { e: 0.3, ey: 0.4, pinch: 0.5 }),
        sx * (w / 2 - armW - 0.26),
        base + 0.37,
        -d / 2 + backD + 0.22,
        sx * 0.25,
        -Math.PI / 2 - 0.3,
        0,
      ),
    );
  }
  return g;
}

export function coffeeTable({ w = 0.8, l = 1.0, h = 0.4 } = {}) {
  const g = new THREE.Group(),
    L = local();
  g.add(place(rb(w, 0.035, l, 0.016, M.oak, 3), 0, h - 0.0175, 0));
  g.add(place(rb(w - 0.12, 0.02, l - 0.12, 0.008, M.oakDark), 0, 0.12, 0));
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      g.add(
        place(
          cy(0.014, 0.01, h - 0.035, MAT.blackMetal, 12),
          sx * (w / 2 - 0.07),
          (h - 0.035) / 2,
          sz * (l / 2 - 0.07),
        ),
      );
  [
    [0.3, 0.028, 0.22],
    [0.27, 0.024, 0.2],
    [0.24, 0.03, 0.18],
  ].forEach(([bw, bh, bd], i) =>
    g.add(
      place(
        rb(bw, bh, bd, 0.003, L.book[i], 1),
        -0.12,
        h + 0.014 + i * 0.028 + bh / 2 - 0.014,
        0.18,
        0.1 * (i - 1),
      ),
    ),
  );
  g.add(
    place(
      lathe(
        [
          [0, 0],
          [0.05, 0],
          [0.065, 0.05],
          [0.055, 0.16],
          [0.03, 0.22],
          [0.034, 0.25],
          [0.028, 0.25],
          [0.024, 0.22],
          [0, 0.22],
        ],
        M.ceramic,
        32,
      ),
      0.15,
      h,
      -0.2,
    ),
  );
  g.add(
    place(
      lathe(
        [
          [0, 0],
          [0.04, 0],
          [0.11, 0.05],
          [0.12, 0.06],
          [0.11, 0.06],
          [0.04, 0.012],
          [0, 0.012],
        ],
        M.oakDark,
        32,
      ),
      -0.1,
      h,
      -0.15,
    ),
  );
  return g;
}

export function tvConsole({ len = 1.8, d = 0.44, h = 0.45 } = {}) {
  const g = new THREE.Group();
  const legH = 0.06;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      g.add(
        place(
          cy(0.012, 0.01, legH, MAT.blackMetal, 10),
          sx * (len / 2 - 0.06),
          legH / 2,
          sz * (d / 2 - 0.06),
        ),
      );
  g.add(
    place(
      rb(len, h - legH, d - 0.02, 0.008, M.oak),
      0,
      legH + (h - legH) / 2,
      -0.01,
    ),
  );
  const n = 3,
    fw = (len - 0.04 - 0.006 * (n - 1)) / n;
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + 0.02 + fw / 2 + i * (fw + 0.006);
    g.add(
      place(
        rb(fw, h - legH - 0.05, 0.018, 0.002, M.cabinet, 1),
        x,
        legH + (h - legH) / 2,
        d / 2 - 0.009,
      ),
    );
    g.add(
      place(
        bx(0.12, 0.008, 0.01, MAT.blackMetal),
        x,
        legH + (h - legH) - 0.05,
        d / 2 + 0.004,
      ),
    );
  }
  return g;
}

// Wall-mounted 65" TV: wall plane at z = 0, centre height given by caller.
export function tv({ w = 1.45, h = 0.835 } = {}) {
  const g = new THREE.Group();
  g.add(place(bx(0.4, 0.3, 0.03, MAT.blackMetal), 0, 0, 0.015));
  g.add(place(rb(w, h, 0.026, 0.004, M.black, 1), 0, 0, 0.043));
  g.add(place(plane(w - 0.012, h - 0.012, MAT.screen), 0, 0, 0.0565));
  return g;
}

export function floorLamp() {
  const g = new THREE.Group();
  g.add(place(cy(0.15, 0.16, 0.02, MAT.blackMetal, 32), 0, 0.01, 0));
  g.add(place(cy(0.009, 0.009, 1.43, MAT.blackMetal, 10), 0, 0.735, 0));
  g.add(
    lathe(
      [
        [0.19, 1.4],
        [0.165, 1.68],
      ],
      MAT.shade,
      48,
    ),
  );
  g.add(
    place(
      mesh(new THREE.SphereGeometry(0.035, 16, 12), MAT.bulb, false),
      0,
      1.53,
      0,
    ),
  );
  g.userData.lights = [
    {
      type: "point",
      pos: [0, 1.53, 0],
      intensity: 2.2,
      distance: 5,
      color: 0xffc68c,
    },
  ];
  return g;
}

// Pendant: origin at the ceiling, hanging `drop` metres.
export function pendant(drop = 0.62) {
  const g = new THREE.Group(),
    L = local();
  g.add(place(cy(0.05, 0.05, 0.016, MAT.blackMetal, 24), 0, -0.008, 0));
  g.add(place(cy(0.002, 0.002, drop, MAT.blackMetal, 6), 0, -drop / 2, 0));
  const prof = [
    [0.205, -0.19],
    [0.2, -0.175],
    [0.15, -0.09],
    [0.06, -0.02],
    [0.014, 0],
  ];
  const outer = lathe(prof, MAT.blackMetal, 48);
  const inner = mesh(
    new THREE.LatheGeometry(
      prof.map(([r, y]) => new THREE.Vector2(r * 0.97, y - 0.004)),
      48,
    ),
    L.shadeIn,
  );
  for (const o of [outer, inner]) g.add(place(o, 0, -drop, 0));
  g.add(
    place(
      mesh(new THREE.SphereGeometry(0.045, 20, 14), MAT.bulb, false),
      0,
      -drop - 0.12,
      0,
    ),
  );
  g.userData.lights = [
    {
      type: "spot",
      pos: [0, -drop - 0.14, 0],
      intensity: 9,
      angle: 0.95,
      penumbra: 0.7,
      distance: 5,
    },
  ];
  return g;
}

export function downlight(lens = MAT.lens) {
  const g = new THREE.Group();
  g.add(
    place(
      mesh(
        new THREE.RingGeometry(0.044, 0.058, 32).rotateX(Math.PI / 2),
        MAT.trim,
        false,
      ),
      0,
      -0.002,
      0,
    ),
  );
  g.add(
    place(
      mesh(
        new THREE.CircleGeometry(0.044, 32).rotateX(Math.PI / 2),
        lens,
        false,
      ),
      0,
      -0.0015,
      0,
    ),
  );
  return g;
}

export function rug(w, d, mat = M.rug) {
  return place(rb(w, 0.012, d, 0.004, mat, 1), 0, 0.006, 0);
}

export function plant({ h = 1.2, potR = 0.2, seed = 1 } = {}) {
  const g = new THREE.Group(),
    L = local();
  let s = seed * 9301 + 49297;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const potH = Math.min(0.45, h * 0.38);
  g.add(
    lathe(
      [
        [0, 0],
        [potR * 0.78, 0],
        [potR * 0.8, 0.01],
        [potR, potH - 0.02],
        [potR * 1.03, potH],
        [potR * 0.95, potH],
        [potR * 0.93, potH - 0.03],
        [0, potH - 0.03],
      ],
      M.pot,
      40,
    ),
  );
  g.add(
    place(
      mesh(
        new THREE.CircleGeometry(potR * 0.92, 24).rotateX(-Math.PI / 2),
        L.soil,
        false,
      ),
      0,
      potH - 0.028,
      0,
    ),
  );
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.1, 0.22, 0, 0.46);
  shape.quadraticCurveTo(-0.1, 0.22, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(shape, 10);
  const lp = leafGeo.attributes.position;
  for (let i = 0; i < lp.count; i++)
    lp.setZ(i, Math.abs(lp.getX(i)) * 0.5 + Math.pow(lp.getY(i), 2) * 0.5);
  leafGeo.computeVertexNormals();
  const n = 13;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.5;
    const r = potR * (0.25 + rnd() * 0.9),
      top = potH + (h - potH - 0.35) * (0.45 + rnd() * 0.55);
    const tip = [Math.sin(a) * r, top, Math.cos(a) * r];
    g.add(
      tube(
        [
          [0, potH - 0.03, 0],
          [tip[0] * 0.3, (potH + top) / 2, tip[2] * 0.3],
          tip,
        ],
        0.006,
        M.plant,
        12,
        5,
      ),
    );
    const leaf = mesh(leafGeo, M.plant);
    leaf.rotation.order = "YXZ";
    place(leaf, ...tip, a, 0.35 + rnd() * 0.7, (rnd() - 0.5) * 0.6);
    leaf.scale.setScalar(0.8 + rnd() * 0.45);
    g.add(leaf);
  }
  return g;
}

// Sheer curtain panel gathered into soft folds, hanging from y = 0 down to -h (plane in x, folds along z).
export function curtain(w, h, folds = 7) {
  const geo = new THREE.PlaneGeometry(w, h, folds * 10, 6);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = (p.getX(i) + w / 2) / w,
      v = (p.getY(i) + h / 2) / h;
    p.setZ(i, Math.sin(u * folds * Math.PI * 2) * 0.03 * (0.8 + 0.2 * v));
  }
  geo.computeVertexNormals();
  geo.translate(0, -h / 2, 0);
  const m = mesh(geo, MAT.sheer, false);
  m.receiveShadow = false;
  return m;
}

// ------------------------------------------------------------------ dining
export function diningTable({ w = 0.9, l = 1.5, h = 0.76 } = {}) {
  const g = new THREE.Group();
  g.add(place(rb(w, 0.035, l, 0.008, MAT.oakZ, 2), 0, h - 0.0175, 0));
  g.add(place(bx(w - 0.16, 0.07, l - 0.16, M.oak), 0, h - 0.07, 0));
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      g.add(
        place(
          cy(0.025, 0.016, h - 0.035, M.oak, 16),
          sx * (w / 2 - 0.09),
          (h - 0.035) / 2,
          sz * (l / 2 - 0.09),
        ),
      );
  return g;
}

// Chair: seat centre at the origin, sitter faces +z, back at -z.
export function chair({ wood = M.oak, seat = MAT.sofa } = {}) {
  const g = new THREE.Group();
  const sh = 0.45;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      g.add(
        place(
          cy(0.016, 0.012, sh - 0.03, wood, 12),
          sx * 0.19,
          (sh - 0.03) / 2,
          sz * 0.19,
          0,
          -sz * 0.05,
          sx * 0.05,
        ),
      );
  g.add(place(rb(0.45, 0.03, 0.44, 0.012, wood), 0, sh - 0.015, 0));
  g.add(
    place(
      cushion(0.42, 0.045, 0.41, seat, { e: 0.2, ey: 0.5, pinch: 0.3 }),
      0,
      sh + 0.02,
      0.01,
    ),
  );
  for (const sx of [-1, 1])
    g.add(
      place(
        cy(0.013, 0.013, 0.42, wood, 10),
        sx * 0.19,
        sh + 0.19,
        -0.205,
        0,
        -0.1,
        0,
      ),
    );
  g.add(
    place(rb(0.44, 0.17, 0.024, 0.01, wood), 0, sh + 0.33, -0.225, 0, -0.12, 0),
  );
  return g;
}

export function bistroTable(r = 0.4) {
  const g = new THREE.Group();
  g.add(place(cy(r, r, 0.03, M.oak, 48), 0, 0.735, 0));
  g.add(place(cy(0.03, 0.03, 0.7, MAT.blackMetal, 16), 0, 0.37, 0));
  g.add(place(cy(0.2, 0.22, 0.02, MAT.blackMetal, 32), 0, 0.01, 0));
  return g;
}

export function consoleTable({ w = 0.44, d = 0.3, h = 0.85 } = {}) {
  const g = new THREE.Group();
  g.add(place(rb(w, 0.03, d, 0.006, M.oak), 0, h - 0.015, 0));
  g.add(
    place(rb(w - 0.04, 0.12, d - 0.03, 0.004, M.cabinet), 0, h - 0.1, -0.005),
  );
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      g.add(
        place(
          cy(0.011, 0.009, h - 0.03, MAT.blackMetal, 10),
          sx * (w / 2 - 0.03),
          (h - 0.03) / 2,
          sz * (d / 2 - 0.03),
        ),
      );
  g.add(
    place(
      lathe(
        [
          [0, 0],
          [0.04, 0],
          [0.05, 0.08],
          [0.035, 0.18],
          [0.02, 0.2],
          [0, 0.2],
        ],
        M.ceramic,
        24,
      ),
      0.1,
      h,
      0,
    ),
  );
  return g;
}

// Round mirror on a wall (wall plane at z = 0).
export function roundMirror(r = 0.32) {
  const g = new THREE.Group();
  g.add(
    place(
      mesh(new THREE.TorusGeometry(r, 0.012, 10, 64), MAT.blackMetal),
      0,
      0,
      0.014,
    ),
  );
  const glass = place(
    mesh(new THREE.CircleGeometry(r, 64), M.mirror, false),
    0,
    0,
    0.012,
  );
  glass.userData.keep = glass.userData.mirror = true;
  g.add(glass);
  return g;
}

// ------------------------------------------------------------------ bedrooms
export function bed({
  w = 1.6,
  l = 2.0,
  frame = MAT.headboard,
  single = false,
} = {}) {
  const g = new THREE.Group();
  const legH = 0.08;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      g.add(
        place(
          cy(0.022, 0.018, legH, M.oakDark, 12),
          sx * (w / 2 - 0.06),
          legH / 2,
          sz * (l / 2 - 0.06),
        ),
      );
  g.add(place(rb(w + 0.04, 0.24, l, 0.03, frame, 3), 0, legH + 0.12, 0));
  g.add(place(rb(w - 0.02, 0.22, l - 0.04, 0.06, M.linen, 3), 0, 0.43, 0));
  const hbH = single ? 0.9 : 1.05,
    hbW = w + 0.04;
  g.add(
    place(
      rb(hbW, hbH, 0.07, 0.03, frame, 3),
      0,
      legH + hbH / 2,
      -l / 2 - 0.035,
    ),
  );
  const n = Math.max(3, Math.round(hbW / 0.2)),
    cw = hbW / n;
  for (let i = 0; i < n; i++)
    g.add(
      place(
        rb(cw - 0.012, hbH - 0.2, 0.045, 0.02, frame, 3),
        -hbW / 2 + cw * (i + 0.5),
        legH + 0.12 + (hbH - 0.2) / 2,
        -l / 2 + 0.01,
      ),
    );
  const dl = l - 0.5,
    dz = l / 2 - dl / 2 + 0.03;
  g.add(place(rb(w + 0.06, 0.07, dl, 0.03, MAT.duvet, 3), 0, 0.565, dz));
  for (const sx of [-1, 1])
    g.add(
      place(
        rb(0.025, 0.3, dl, 0.01, MAT.duvet),
        sx * (w / 2 + 0.035),
        0.44,
        dz,
      ),
    );
  g.add(
    place(rb(w + 0.1, 0.3, 0.025, 0.01, MAT.duvet), 0, 0.44, l / 2 + 0.045),
  );
  g.add(
    place(rb(w + 0.11, 0.03, 0.45, 0.012, MAT.throw), 0, 0.615, l / 2 - 0.25),
  );
  g.add(
    place(rb(w + 0.12, 0.2, 0.02, 0.008, MAT.throw), 0, 0.52, l / 2 + 0.065),
  );
  const pw = single ? w - 0.25 : (w - 0.16) / 2;
  for (const x of single ? [0] : [-(pw / 2 + 0.03), pw / 2 + 0.03]) {
    g.add(
      place(
        cushion(pw, 0.14, 0.42, M.linen, { e: 0.3, ey: 0.6, pinch: 0.5 }),
        x,
        0.64,
        -l / 2 + 0.26,
        0,
        0.35,
      ),
    );
  }
  g.add(
    place(
      cushion(single ? 0.38 : 0.5, 0.12, 0.32, MAT.accent, {
        e: 0.3,
        ey: 0.5,
        pinch: 0.5,
      }),
      0,
      0.66,
      -l / 2 + 0.46,
      0,
      0.6,
    ),
  );
  return g;
}

export function nightstand({ w = 0.45, d = 0.38, h = 0.5 } = {}) {
  const g = new THREE.Group();
  const legH = 0.07;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      g.add(
        place(
          cy(0.012, 0.009, legH, MAT.blackMetal, 10),
          sx * (w / 2 - 0.04),
          legH / 2,
          sz * (d / 2 - 0.04),
        ),
      );
  g.add(place(rb(w, h - legH, d, 0.008, M.oak), 0, legH + (h - legH) / 2, 0));
  const fh = (h - legH - 0.03) / 2;
  for (let i = 0; i < 2; i++) {
    const y = legH + 0.012 + fh / 2 + i * (fh + 0.006);
    g.add(
      place(
        rb(w - 0.024, fh - 0.006, 0.014, 0.003, M.cabinet, 1),
        0,
        y,
        d / 2 + 0.004,
      ),
    );
    g.add(
      place(cyX(0.0055, 0.1, M.brushed, 10), 0, y + fh * 0.22, d / 2 + 0.026),
    );
    for (const s of [-1, 1])
      g.add(
        place(
          cyZ(0.0035, 0.016, M.brushed, 8),
          s * 0.04,
          y + fh * 0.22,
          d / 2 + 0.017,
        ),
      );
  }
  return g;
}

export function tableLamp() {
  const g = new THREE.Group();
  g.add(
    lathe(
      [
        [0, 0],
        [0.07, 0],
        [0.075, 0.01],
        [0.06, 0.03],
        [0.078, 0.12],
        [0.05, 0.2],
        [0.014, 0.24],
        [0, 0.24],
      ],
      M.ceramic,
      32,
    ),
  );
  g.add(place(cy(0.006, 0.006, 0.12, M.brushed, 8), 0, 0.3, 0));
  g.add(
    lathe(
      [
        [0.125, 0.27],
        [0.1, 0.46],
      ],
      MAT.shade,
      40,
    ),
  );
  g.add(
    place(
      mesh(new THREE.SphereGeometry(0.03, 16, 12), MAT.bulb, false),
      0,
      0.36,
      0,
    ),
  );
  g.userData.lights = [
    {
      type: "point",
      pos: [0, 0.37, 0],
      intensity: 1.1,
      distance: 3.5,
      color: 0xffc489,
    },
  ];
  return g;
}

export function wardrobe({ w = 1.9, h = 2.3, d = 0.6, doors = 4 } = {}) {
  const g = new THREE.Group();
  const plinth = 0.08,
    gap = 0.003,
    ft = 0.019,
    front = d / 2;
  g.add(
    place(
      bx(w, h - plinth, d - ft - 0.002, M.cabinet),
      0,
      plinth + (h - plinth) / 2,
      -(ft + 0.002) / 2,
    ),
  );
  g.add(
    place(bx(w - 0.04, plinth, d - 0.07, MAT.plinth), 0, plinth / 2, -0.035),
  );
  g.add(
    place(
      plane(w - 0.004, h - plinth - 0.004, MAT.reveal),
      0,
      plinth + (h - plinth) / 2,
      front - ft - 0.0012,
    ),
  );
  const dw = (w - gap * (doors + 1)) / doors,
    dh = h - plinth - 2 * gap;
  for (let i = 0; i < doors; i++) {
    const x = -w / 2 + gap + dw / 2 + i * (dw + gap);
    g.add(
      place(
        rb(dw, dh, ft, 0.0018, M.cabinet, 1),
        x,
        plinth + gap + dh / 2,
        front - ft / 2,
      ),
    );
    const hx = i % 2 === 0 ? x + dw / 2 - 0.035 : x - dw / 2 + 0.035;
    g.add(
      place(cy(0.006, 0.006, 0.34, M.brushed, 10), hx, 1.05, front + 0.024),
    );
    for (const hy of [0.92, 1.18])
      g.add(place(cyZ(0.004, 0.024, M.brushed, 8), hx, hy, front + 0.012));
  }
  return g;
}

export function desk({ w = 1.15, d = 0.58, h = 0.75 } = {}) {
  const g = new THREE.Group();
  g.add(place(rb(w, 0.03, d, 0.006, M.oak), 0, h - 0.015, 0));
  for (const sx of [-1, 1])
    g.add(
      place(
        rb(0.025, h - 0.03, d - 0.04, 0.004, M.oak),
        sx * (w / 2 - 0.03),
        (h - 0.03) / 2,
        0,
      ),
    );
  g.add(
    place(rb(0.4, 0.12, d - 0.06, 0.004, M.cabinet), w / 2 - 0.25, h - 0.1, 0),
  );
  g.add(
    place(
      bx(0.12, 0.008, 0.01, MAT.blackMetal),
      w / 2 - 0.25,
      h - 0.1,
      d / 2 - 0.025,
    ),
  );
  g.add(place(rb(0.32, 0.012, 0.22, 0.004, M.alu, 1), -0.1, h + 0.006, 0.05));
  g.add(
    place(
      rb(0.32, 0.008, 0.22, 0.003, M.alu, 1),
      -0.1,
      h + 0.114,
      -0.101,
      0,
      -1.95,
    ),
  );
  g.add(
    place(cy(0.07, 0.08, 0.015, MAT.blackMetal, 24), 0.42, h + 0.0075, -0.18),
  );
  g.add(
    tube(
      [
        [0.42, h, -0.18],
        [0.42, h + 0.3, -0.2],
        [0.36, h + 0.42, -0.1],
      ],
      0.007,
      MAT.blackMetal,
      24,
      8,
    ),
  );
  g.add(
    place(
      lathe(
        [
          [0.06, -0.06],
          [0.035, 0],
          [0.01, 0.01],
        ],
        MAT.blackMetal,
        24,
      ),
      0.36,
      h + 0.42,
      -0.1,
    ),
  );
  g.userData.lights = [
    {
      type: "spot",
      pos: [0.36, h + 0.38, -0.1],
      dir: [0, -1, 0.15],
      intensity: 1.5,
      angle: 0.9,
      distance: 2.5,
    },
  ];
  return g;
}

export function officeChair() {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    g.add(
      place(
        rb(0.3, 0.03, 0.04, 0.012, MAT.blackMetal),
        Math.sin(a) * 0.14,
        0.08,
        Math.cos(a) * 0.14,
        a + Math.PI / 2,
      ),
    );
    g.add(
      place(
        mesh(new THREE.SphereGeometry(0.025, 12, 8), M.black),
        Math.sin(a) * 0.29,
        0.03,
        Math.cos(a) * 0.29,
      ),
    );
  }
  g.add(place(cy(0.025, 0.03, 0.3, M.alu, 16), 0, 0.24, 0));
  g.add(
    place(
      cushion(0.48, 0.08, 0.46, M.greyFabric, { e: 0.25, ey: 0.5, pinch: 0.3 }),
      0,
      0.46,
      0.02,
    ),
  );
  g.add(
    place(
      cushion(0.44, 0.06, 0.5, M.greyFabric, { e: 0.25, ey: 0.5, pinch: 0.3 }),
      0,
      0.82,
      -0.22,
      0,
      -Math.PI / 2 - 0.12,
    ),
  );
  g.add(
    place(rb(0.05, 0.3, 0.03, 0.01, MAT.blackMetal), 0, 0.6, -0.24, 0, 0.1),
  );
  for (const sx of [-1, 1])
    g.add(place(rb(0.05, 0.025, 0.26, 0.01, M.black), sx * 0.26, 0.66, 0.0));
  for (const sx of [-1, 1])
    g.add(
      place(
        rb(0.025, 0.18, 0.03, 0.008, MAT.blackMetal),
        sx * 0.26,
        0.56,
        -0.08,
      ),
    );
  return g;
}

// ------------------------------------------------------------------ kitchen (buyer selections)
// Base cabinet run: local x 0..len along the wall, wall at z = -depth/2, fronts at z = +depth/2.
// modules: [{ w, kind: 'drawers' | 'doors2' | 'door' | 'sink' | 'oven' | 'filler' }]
export function baseRun(
  len,
  modules,
  { depth = 0.6, top = 0.88, toe = 0.1 } = {},
) {
  const g = new THREE.Group();
  const ft = 0.019,
    gap = 0.003,
    front = depth / 2,
    cz = -(ft + 0.002) / 2,
    cd = depth - ft - 0.002;
  g.add(place(bx(len, toe, 0.018, MAT.plinth), len / 2, toe / 2, front - 0.06));
  g.add(
    place(
      plane(len, top - toe, MAT.reveal),
      len / 2,
      toe + (top - toe) / 2,
      front - ft - 0.0012,
    ),
  );
  const handle = (cx, y, fw) => {
    const hl = Math.min(0.32, fw - 0.12);
    g.add(place(cyX(0.006, hl, M.brushed, 12), cx, y, front + 0.024));
    for (const s of [-1, 1])
      g.add(
        place(
          cyZ(0.004, 0.024, M.brushed, 8),
          cx + s * (hl / 2 - 0.02),
          y,
          front + 0.012,
        ),
      );
  };
  const addFront = (x0, x1, y0, y1, withHandle = true) => {
    const fw = x1 - x0,
      fh = y1 - y0;
    g.add(
      place(
        rb(fw, fh, ft, 0.0015, M.cabinetWhite, 1),
        (x0 + x1) / 2,
        (y0 + y1) / 2,
        front - ft / 2,
      ),
    );
    if (withHandle) handle((x0 + x1) / 2, y1 - 0.045, fw);
  };
  let x = 0;
  for (const m of modules) {
    const x0 = x + gap / 2,
      x1 = x + m.w - gap / 2,
      y0 = toe + gap,
      y1 = top - gap;
    const carcassTop = m.kind === "sink" ? 0.66 : top;
    g.add(
      place(
        bx(m.w, carcassTop - toe, cd, M.cabinetWhite),
        x + m.w / 2,
        toe + (carcassTop - toe) / 2,
        cz,
      ),
    );
    if (m.kind === "sink")
      for (const sx of [x + 0.009, x + m.w - 0.009])
        g.add(
          place(
            bx(0.018, top - carcassTop, cd, M.cabinetWhite),
            sx,
            (top + carcassTop) / 2,
            cz,
          ),
        );
    if (m.kind === "drawers") {
      const hs = [0.2, 0.28, 0.28],
        k = (y1 - y0 - 2 * gap) / hs.reduce((a, b) => a + b, 0);
      let fy = y1;
      for (const hh of hs) {
        addFront(x0, x1, fy - hh * k, fy);
        fy -= hh * k + gap;
      }
    } else if (m.kind === "doors2" || m.kind === "sink") {
      const xm = (x0 + x1) / 2;
      addFront(x0, xm - gap / 2, y0, y1);
      addFront(xm + gap / 2, x1, y0, y1);
    } else if (m.kind === "door") addFront(x0, x1, y0, y1);
    else if (m.kind === "oven") addFront(x0, x1, y0, 0.27);
    else addFront(x0, x1, y0, y1, false);
    x += m.w;
  }
  return g;
}

// Wall cabinets: local x 0..len, wall at z = -depth/2, bottom at y = 0; LED strip under the front edge.
export function wallRun(len, doors, { h = 0.72, depth = 0.35 } = {}) {
  const g = new THREE.Group();
  const ft = 0.019,
    gap = 0.003,
    front = depth / 2;
  g.add(
    place(
      bx(len, h, depth - ft - 0.002, M.cabinetWhite),
      len / 2,
      h / 2,
      -(ft + 0.002) / 2,
    ),
  );
  g.add(place(plane(len, h, MAT.reveal), len / 2, h / 2, front - ft - 0.0012));
  const dw = (len - gap * (doors + 1)) / doors;
  for (let i = 0; i < doors; i++) {
    const x = gap + dw / 2 + i * (dw + gap);
    g.add(
      place(
        rb(dw, h - 2 * gap, ft, 0.0015, M.cabinetWhite, 1),
        x,
        h / 2,
        front - ft / 2,
      ),
    );
    const hl = Math.min(0.2, dw - 0.14);
    g.add(place(cyX(0.006, hl, M.brushed, 12), x, 0.045, front + 0.024));
    for (const s of [-1, 1])
      g.add(
        place(
          cyZ(0.004, 0.024, M.brushed, 8),
          x + s * (hl / 2 - 0.02),
          0.045,
          front + 0.012,
        ),
      );
  }
  g.add(
    place(
      bx(len - 0.04, 0.012, 0.02, M.brushed, false),
      len / 2,
      -0.006,
      front - 0.06,
    ),
  );
  g.add(
    place(
      bx(len - 0.06, 0.003, 0.012, MAT.led, false),
      len / 2,
      -0.0135,
      front - 0.06,
    ),
  );
  return g;
}

// Double-bowl stainless sink, local x along the counter, z across; y = 0 at the worktop surface.
export function doubleSink(L = 0.76, W = 0.44, depth = 0.2) {
  const g = new THREE.Group(),
    Lm = local();
  const rim = 0.016,
    wall = 0.006,
    bridge = 0.02,
    t = 0.0015;
  g.add(place(bx(L, t, rim, M.brushed, false), 0, t / 2, -W / 2 + rim / 2));
  g.add(place(bx(L, t, rim, M.brushed, false), 0, t / 2, W / 2 - rim / 2));
  g.add(
    place(
      bx(rim, t, W - 2 * rim, M.brushed, false),
      -L / 2 + rim / 2,
      t / 2,
      0,
    ),
  );
  g.add(
    place(bx(rim, t, W - 2 * rim, M.brushed, false), L / 2 - rim / 2, t / 2, 0),
  );
  g.add(place(bx(bridge, t, W - 2 * rim, M.brushed, false), 0, t / 2, 0));
  const bw = (L - 2 * rim - bridge) / 2,
    bd = W - 2 * rim;
  for (const s of [-1, 1]) {
    const cx = s * (bridge / 2 + bw / 2);
    g.add(place(bx(bw, wall, bd, M.brushed, false), cx, -depth, 0));
    g.add(
      place(
        bx(wall, depth, bd, M.brushed, false),
        cx - bw / 2 + wall / 2,
        -depth / 2,
        0,
      ),
    );
    g.add(
      place(
        bx(wall, depth, bd, M.brushed, false),
        cx + bw / 2 - wall / 2,
        -depth / 2,
        0,
      ),
    );
    g.add(
      place(
        bx(bw, depth, wall, M.brushed, false),
        cx,
        -depth / 2,
        -bd / 2 + wall / 2,
      ),
    );
    g.add(
      place(
        bx(bw, depth, wall, M.brushed, false),
        cx,
        -depth / 2,
        bd / 2 - wall / 2,
      ),
    );
    g.add(
      place(
        mesh(
          new THREE.TorusGeometry(0.043, 0.0045, 8, 40).rotateX(Math.PI / 2),
          M.chrome,
          false,
        ),
        cx,
        -depth + wall / 2 + 0.002,
        0,
      ),
    );
    g.add(
      place(
        mesh(
          new THREE.CircleGeometry(0.042, 40).rotateX(-Math.PI / 2),
          Lm.strainer,
          false,
        ),
        cx,
        -depth + wall / 2 + 0.0012,
        0,
      ),
    );
  }
  return g;
}

// Pull-down gooseneck faucet; base at the origin on the worktop, spout reaching toward -x.
export function gooseneckFaucet(reach = 0.22) {
  const g = new THREE.Group();
  g.add(place(cy(0.029, 0.031, 0.012, M.brushed, 28), 0, 0.006, 0));
  g.add(place(cy(0.022, 0.024, 0.12, M.brushed, 28), 0, 0.072, 0));
  g.add(place(cyX(0.0065, 0.075, M.brushed, 10), 0.04, 0.115, 0, 0, 0, 0.35));
  g.add(
    tube(
      [
        [0, 0.12, 0],
        [0, 0.3, 0],
        [0, 0.4, 0],
        [-0.05, 0.46, 0],
        [-reach * 0.55, 0.475, 0],
        [-reach * 0.92, 0.43, 0],
        [-reach, 0.38, 0],
      ],
      0.0125,
      M.brushed,
      72,
      14,
    ),
  );
  g.add(place(cy(0.0165, 0.0145, 0.085, M.brushed, 24), -reach, 0.335, 0));
  g.add(
    place(
      mesh(
        new THREE.CircleGeometry(0.012, 20).rotateX(Math.PI / 2),
        MAT.reveal,
        false,
      ),
      -reach,
      0.2918,
      0,
    ),
  );
  return g;
}

// 60 cm gas cooktop on the worktop (y = 0 at the worktop surface), knobs along the front (+z).
export function cooktop() {
  const g = new THREE.Group();
  g.add(place(rb(0.6, 0.006, 0.52, 0.002, MAT.blackGlass, 1), 0, 0.003, 0));
  for (const [x, z, r] of [
    [-0.15, -0.1, 0.05],
    [0.15, -0.1, 0.04],
    [-0.15, 0.1, 0.035],
    [0.15, 0.1, 0.045],
  ]) {
    g.add(
      place(cy(r + 0.014, r + 0.018, 0.012, MAT.blackMetal, 32), x, 0.012, z),
    );
    g.add(place(cy(r, r, 0.01, MAT.blackMetal, 32), x, 0.023, z));
  }
  for (const sx of [-1, 1]) {
    const cx = sx * 0.148;
    for (const z of [-0.215, 0.215])
      g.add(place(bx(0.28, 0.012, 0.012, MAT.blackMetal), cx, 0.034, z));
    for (const x of [-0.134, 0.134])
      g.add(place(bx(0.012, 0.012, 0.44, MAT.blackMetal), cx + x, 0.034, 0));
    g.add(place(bx(0.28, 0.012, 0.012, MAT.blackMetal), cx, 0.034, 0));
    g.add(place(bx(0.012, 0.012, 0.44, MAT.blackMetal), cx, 0.034, 0));
  }
  for (let i = 0; i < 4; i++)
    g.add(
      place(
        cy(0.017, 0.019, 0.022, M.steel, 24),
        -0.195 + i * 0.13,
        0.017,
        0.232,
      ),
    );
  return g;
}

// Built-in oven, front face at z = 0, bottom at y = 0.
export function oven() {
  const g = new THREE.Group(),
    L = local();
  const w = 0.595,
    h = 0.595;
  g.add(place(bx(w, h, 0.02, M.steel), 0, h / 2, -0.01));
  g.add(
    place(rb(w - 0.02, 0.44, 0.022, 0.004, MAT.blackGlass, 1), 0, 0.235, 0.011),
  );
  g.add(place(cyX(0.009, 0.46, M.steel, 16), 0, 0.42, 0.052));
  for (const s of [-1, 1])
    g.add(place(cyZ(0.006, 0.032, M.steel, 10), s * 0.21, 0.42, 0.034));
  g.add(
    place(rb(w - 0.02, 0.1, 0.012, 0.003, MAT.blackGlass, 1), 0, 0.53, 0.006),
  );
  for (const x of [-0.22, 0.22])
    g.add(place(cyZ(0.018, 0.02, M.steel, 24), x, 0.53, 0.022));
  g.add(place(plane(0.08, 0.022, L.display), 0, 0.53, 0.0125));
  return g;
}

// Chimney hood on the wall (wall plane z = 0); canopy underside at bottomY, chimney up to the ceiling.
export function hood(bottomY = 1.62, ceiling = 2.6) {
  const g = new THREE.Group();
  const w = 0.6,
    d = 0.5;
  g.add(place(rb(w, 0.05, d, 0.006, M.steel, 1), 0, bottomY + 0.025, d / 2));
  g.add(
    place(
      bx(w - 0.03, 0.002, d - 0.08, MAT.blackMetal, false),
      0,
      bottomY - 0.001,
      d / 2 - 0.01,
    ),
  );
  g.add(
    place(
      bx(0.28, ceiling - bottomY - 0.05, 0.26, M.steel),
      0,
      (ceiling + bottomY + 0.05) / 2,
      0.13,
    ),
  );
  for (const x of [-0.2, 0.2])
    g.add(
      place(
        mesh(
          new THREE.CircleGeometry(0.025, 20).rotateX(Math.PI / 2),
          MAT.led,
          false,
        ),
        x,
        bottomY - 0.0025,
        d - 0.1,
      ),
    );
  return g;
}

// French-door fridge, front +z.
export function fridge({ w = 0.84, d = 0.7, h = 1.85 } = {}) {
  const g = new THREE.Group();
  const ft = 0.05,
    split = 0.8;
  g.add(
    place(
      rb(w, h - 0.02, d - ft, 0.01, M.steel, 1),
      0,
      0.01 + (h - 0.02) / 2,
      -ft / 2,
    ),
  );
  for (const s of [-1, 1])
    g.add(
      place(
        rb(w / 2 - 0.004, h - split - 0.012, ft, 0.008, M.steel, 2),
        s * (w / 4),
        split + (h - split) / 2,
        d / 2 - ft / 2,
      ),
    );
  g.add(
    place(
      rb(w - 0.004, split - 0.03, ft, 0.008, M.steel, 2),
      0,
      0.02 + (split - 0.03) / 2,
      d / 2 - ft / 2,
    ),
  );
  for (const s of [-1, 1]) {
    g.add(
      place(
        cy(0.009, 0.009, 0.5, M.brushed, 12),
        s * 0.035,
        split + 0.5,
        d / 2 + 0.035,
      ),
    );
    for (const y of [split + 0.28, split + 0.72])
      g.add(
        place(cyZ(0.006, 0.035, M.brushed, 8), s * 0.035, y, d / 2 + 0.017),
      );
  }
  g.add(place(cyX(0.009, 0.5, M.brushed, 12), 0, split - 0.08, d / 2 + 0.035));
  for (const s of [-1, 1])
    g.add(
      place(
        cyZ(0.006, 0.035, M.brushed, 8),
        s * 0.22,
        split - 0.08,
        d / 2 + 0.017,
      ),
    );
  return g;
}

// ------------------------------------------------------------------ bathrooms (buyer selections)
// Floating 2-door vanity with integrated basin, tall basin mixer, 80x60 framed mirror and a black light bar.
// Wall plane at z = 0, front +z.
export function vanity({ w = 0.8, d = 0.46 } = {}) {
  const g = new THREE.Group(),
    L = local();
  const y0 = 0.36,
    y1 = 0.82,
    ft = 0.019,
    gap = 0.003,
    inner = 0.7,
    cd = d - ft - 0.002;
  g.add(
    place(bx(w, inner - y0, cd, M.glossWhite), 0, (y0 + inner) / 2, cd / 2),
  );
  for (const s of [-1, 1])
    g.add(
      place(
        bx(0.018, y1 - inner, cd, M.glossWhite),
        s * (w / 2 - 0.009),
        (inner + y1) / 2,
        cd / 2,
      ),
    );
  g.add(
    place(plane(w, y1 - y0, MAT.reveal), 0, (y0 + y1) / 2, d - ft - 0.0012),
  );
  const dw = (w - 3 * gap) / 2;
  for (const s of [-1, 1]) {
    const x = s * (dw / 2 + gap / 2);
    g.add(
      place(
        rb(dw, y1 - y0 - 2 * gap, ft, 0.0015, M.glossWhite, 1),
        x,
        (y0 + y1) / 2,
        d - ft / 2,
      ),
    );
    g.add(place(cyX(0.0055, 0.16, M.chrome, 12), x, y1 - 0.06, d + 0.022));
    for (const k of [-1, 1])
      g.add(
        place(
          cyZ(0.0035, 0.022, M.chrome, 8),
          x + k * 0.06,
          y1 - 0.06,
          d + 0.011,
        ),
      );
  }
  // integrated ceramic top with the basin opening
  const shape = new THREE.Shape(
    [
      [-w / 2 - 0.005, 0],
      [w / 2 + 0.005, 0],
      [w / 2 + 0.005, -(d + 0.01)],
      [-w / 2 - 0.005, -(d + 0.01)],
    ].map(([a, b]) => new THREE.Vector2(a, b)),
  );
  const hole = new THREE.Path();
  const hx = 0.26,
    hz0 = 0.09,
    hz1 = 0.41,
    r = 0.06;
  hole.moveTo(-hx + r, -hz0);
  hole.lineTo(hx - r, -hz0);
  hole.quadraticCurveTo(hx, -hz0, hx, -hz0 - r);
  hole.lineTo(hx, -hz1 + r);
  hole.quadraticCurveTo(hx, -hz1, hx - r, -hz1);
  hole.lineTo(-hx + r, -hz1);
  hole.quadraticCurveTo(-hx, -hz1, -hx, -hz1 + r);
  hole.lineTo(-hx, -hz0 - r);
  hole.quadraticCurveTo(-hx, -hz0, -hx + r, -hz0);
  shape.holes.push(hole);
  const topGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 2,
    curveSegments: 10,
  });
  topGeo.rotateX(-Math.PI / 2);
  g.add(place(mesh(topGeo, M.ceramic), 0, y1 + 0.0, 0));
  g.add(
    place(
      mesh(new RoundedBoxGeometry(2 * hx, 0.14, hz1 - hz0, 4, r), L.ceramicIn),
      0,
      y1 + 0.043 - 0.07,
      (hz0 + hz1) / 2,
    ),
  );
  g.add(
    place(
      mesh(
        new THREE.CircleGeometry(0.02, 24).rotateX(-Math.PI / 2),
        M.chrome,
        false,
      ),
      0,
      y1 + 0.043 - 0.1385,
      (hz0 + hz1) / 2 + 0.03,
    ),
  );
  // tall basin mixer (p.5)
  const mz = 0.055,
    top = y1 + 0.043;
  g.add(place(cy(0.024, 0.026, 0.012, M.chrome, 24), 0, top + 0.006, mz));
  g.add(place(cy(0.019, 0.02, 0.27, M.chrome, 24), 0, top + 0.147, mz));
  g.add(
    tube(
      [
        [0, top + 0.27, mz],
        [0, top + 0.295, mz + 0.03],
        [0, top + 0.285, mz + 0.12],
        [0, top + 0.25, mz + 0.16],
      ],
      0.011,
      M.chrome,
      32,
      12,
    ),
  );
  g.add(
    place(
      rb(0.018, 0.012, 0.075, 0.005, M.chrome),
      0,
      top + 0.29,
      mz - 0.03,
      0,
      0.25,
    ),
  );
  // 80 x 60 mirror in a slim black frame
  const my0 = 1.12,
    my1 = 1.72,
    mw = w,
    fw = 0.02,
    fd = 0.025;
  const mirror = place(
    plane(mw - 2 * fw, my1 - my0 - 2 * fw, M.mirror),
    0,
    (my0 + my1) / 2,
    fd - 0.006,
  );
  mirror.userData.keep = mirror.userData.mirror = true;
  g.add(mirror);
  g.add(place(bx(mw, fw, fd, MAT.blackMetal), 0, my0 + fw / 2, fd / 2));
  g.add(place(bx(mw, fw, fd, MAT.blackMetal), 0, my1 - fw / 2, fd / 2));
  g.add(
    place(
      bx(fw, my1 - my0 - 2 * fw, fd, MAT.blackMetal),
      -mw / 2 + fw / 2,
      (my0 + my1) / 2,
      fd / 2,
    ),
  );
  g.add(
    place(
      bx(fw, my1 - my0 - 2 * fw, fd, MAT.blackMetal),
      mw / 2 - fw / 2,
      (my0 + my1) / 2,
      fd / 2,
    ),
  );
  g.add(
    place(
      bx(mw - 2 * fw, my1 - my0 - 2 * fw, 0.004, MAT.reveal, false),
      0,
      (my0 + my1) / 2,
      0.004,
    ),
  );
  // black LED light bar above the mirror
  g.add(place(bx(0.05, 0.02, 0.09, MAT.blackMetal), 0, 1.81, 0.045));
  g.add(place(rb(0.6, 0.03, 0.06, 0.01, MAT.blackMetal), 0, 1.81, 0.11));
  g.add(place(bx(0.56, 0.003, 0.03, MAT.ledDay, false), 0, 1.7935, 0.115));
  g.userData.lights = [
    {
      type: "spot",
      pos: [0, 1.78, 0.14],
      dir: [0, -1, 0.35],
      intensity: 4.5,
      angle: 1.0,
      penumbra: 0.8,
      distance: 4,
      daylight: true,
    },
  ];
  return g;
}

// Close-coupled WC (p.3): wall at z = 0, bowl toward +z.
export function toilet() {
  const g = new THREE.Group();
  const C = M.ceramic;
  const body = lathe(
    [
      [0, 0],
      [0.12, 0],
      [0.126, 0.012],
      [0.108, 0.12],
      [0.114, 0.22],
      [0.15, 0.3],
      [0.178, 0.36],
      [0.186, 0.385],
      [0.18, 0.4],
      [0, 0.4],
    ],
    C,
    48,
  );
  body.scale.set(1, 1, 1.3);
  body.position.z = 0.43;
  g.add(body);
  const seat = mesh(
    new THREE.TorusGeometry(0.152, 0.022, 14, 48).rotateX(Math.PI / 2),
    M.glossWhite,
  );
  seat.scale.set(1, 0.55, 1.3);
  seat.position.set(0, 0.412, 0.44);
  g.add(seat);
  const lid = mesh(
    new THREE.CylinderGeometry(0.185, 0.188, 0.016, 48),
    M.glossWhite,
  );
  lid.scale.set(1, 1, 1.28);
  lid.position.set(0, 0.432, 0.445);
  g.add(lid);
  for (const s of [-1, 1])
    g.add(place(cyX(0.01, 0.04, M.chrome, 12), s * 0.08, 0.43, 0.215));
  g.add(place(rb(0.38, 0.36, 0.17, 0.03, C, 3), 0, 0.58, 0.095));
  g.add(place(rb(0.392, 0.026, 0.182, 0.01, C, 2), 0, 0.773, 0.095));
  g.add(place(cy(0.024, 0.024, 0.008, M.chrome, 28), 0, 0.79, 0.095));
  return g;
}

// Acrylic bathtub 70 x 170: open basin under a rounded rim (centred footprint, length along z).
export function bathtub({ w = 0.7, l = 1.67, h = 0.55 } = {}) {
  const g = new THREE.Group(),
    L = local();
  const C = M.ceramic,
    rim = 0.06,
    t = 0.02,
    r = 0.12;
  g.add(place(bx(w, h - 0.03, t, C), 0, (h - 0.03) / 2, l / 2 - t / 2));
  g.add(place(bx(w, h - 0.03, t, C), 0, (h - 0.03) / 2, -l / 2 + t / 2));
  g.add(
    place(bx(t, h - 0.03, l - 2 * t, C), -w / 2 + t / 2, (h - 0.03) / 2, 0),
  );
  g.add(place(bx(t, h - 0.03, l - 2 * t, C), w / 2 - t / 2, (h - 0.03) / 2, 0));
  const shape = new THREE.Shape(
    [
      [-w / 2, l / 2],
      [w / 2, l / 2],
      [w / 2, -l / 2],
      [-w / 2, -l / 2],
    ].map(([a, b]) => new THREE.Vector2(a, b)),
  );
  const iw = w / 2 - rim,
    il = l / 2 - rim;
  const hole = new THREE.Path();
  hole.moveTo(-iw + r, il);
  hole.lineTo(iw - r, il);
  hole.quadraticCurveTo(iw, il, iw, il - r);
  hole.lineTo(iw, -il + r);
  hole.quadraticCurveTo(iw, -il, iw - r, -il);
  hole.lineTo(-iw + r, -il);
  hole.quadraticCurveTo(-iw, -il, -iw, -il + r);
  hole.lineTo(-iw, il - r);
  hole.quadraticCurveTo(-iw, il, -iw + r, il);
  shape.holes.push(hole);
  const rimGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.03,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 10,
  });
  rimGeo.rotateX(-Math.PI / 2);
  g.add(place(mesh(rimGeo, C), 0, h - 0.03, 0));
  g.add(
    place(
      mesh(new RoundedBoxGeometry(2 * iw, 0.44, 2 * il, 4, r), L.ceramicIn),
      0,
      h - 0.03 - 0.22 + 0.002,
      0,
    ),
  );
  g.add(
    place(
      mesh(
        new THREE.CircleGeometry(0.03, 24).rotateX(-Math.PI / 2),
        M.chrome,
        false,
      ),
      0,
      h - 0.465,
      -il + 0.15,
    ),
  );
  g.add(place(cyZ(0.032, 0.008, M.chrome, 24), 0, h - 0.13, -il - 0.0));
  return g;
}

// Slide bar + round hand shower (p.4): wall plane at z = 0, y absolute.
export function slideBar() {
  const g = new THREE.Group(),
    L = local();
  const y0 = 1.05,
    y1 = 1.85;
  g.add(
    place(cy(0.011, 0.011, y1 - y0, M.chrome, 16), 0, (y0 + y1) / 2, 0.048),
  );
  for (const y of [y0, y1]) {
    g.add(place(cyZ(0.026, 0.008, M.chrome, 24), 0, y, 0.004));
    g.add(place(cyZ(0.009, 0.044, M.chrome, 12), 0, y, 0.026));
  }
  g.add(place(rb(0.036, 0.05, 0.036, 0.008, M.chrome), 0, 1.6, 0.062));
  const hs = new THREE.Group();
  hs.add(place(cy(0.014, 0.018, 0.21, M.chrome, 16), 0, 0, 0));
  hs.add(place(cyZ(0.066, 0.022, M.chrome, 40), 0, 0.15, 0.01));
  hs.add(place(cyZ(0.056, 0.003, L.nozzle, 40), 0, 0.15, 0.0225));
  place(hs, 0, 1.66, 0.09, 0, 0.42);
  g.add(hs);
  g.add(
    tube(
      [
        [0, 1.56, 0.1],
        [0.02, 1.25, 0.15],
        [0.07, 0.9, 0.13],
        [0.09, 0.84, 0.08],
        [0.08, 0.93, 0.035],
      ],
      0.0065,
      M.chrome,
      40,
      8,
    ),
  );
  g.add(place(cyZ(0.017, 0.03, M.chrome, 16), 0.08, 0.95, 0.015));
  return g;
}

// Exposed bath mixer (p.5 middle): wall plane at z = 0, centred at the origin.
export function bathMixer() {
  const g = new THREE.Group();
  g.add(place(cyX(0.028, 0.26, M.chrome, 28), 0, 0, 0.08));
  for (const x of [-0.075, 0.075]) {
    g.add(place(cyZ(0.012, 0.08, M.chrome, 12), x, 0, 0.04));
    g.add(place(cyZ(0.028, 0.01, M.chrome, 24), x, 0, 0.005));
  }
  for (const x of [-0.15, 0.15])
    g.add(place(cyX(0.03, 0.04, M.chrome, 24), x, 0, 0.08));
  g.add(
    tube(
      [
        [0, -0.02, 0.08],
        [0, -0.035, 0.15],
        [0, -0.07, 0.19],
      ],
      0.013,
      M.chrome,
      24,
      12,
    ),
  );
  return g;
}

// Concealed shower mixer with round plate (p.5 top): wall plane at z = 0.
export function showerMixer() {
  const g = new THREE.Group();
  g.add(place(cyZ(0.08, 0.01, M.chrome, 48), 0, 0, 0.005));
  g.add(place(cyZ(0.022, 0.03, M.chrome, 24), 0, 0, 0.025));
  g.add(place(rb(0.02, 0.1, 0.018, 0.006, M.chrome), 0, -0.045, 0.045, 0, 0.2));
  return g;
}

export function towelRail(len = 0.6) {
  const g = new THREE.Group(),
    L = local();
  g.add(place(cyX(0.0095, len, M.chrome, 16), 0, 0, 0.07));
  for (const s of [-1, 1]) {
    g.add(
      place(cyZ(0.008, 0.066, M.chrome, 12), s * (len / 2 - 0.02), 0, 0.036),
    );
    g.add(
      place(cyZ(0.022, 0.008, M.chrome, 24), s * (len / 2 - 0.02), 0, 0.004),
    );
  }
  g.add(place(rb(len * 0.72, 0.36, 0.012, 0.004, L.towel), 0, -0.17, 0.058));
  g.add(place(rb(len * 0.72, 0.28, 0.012, 0.004, L.towel), 0, -0.13, 0.083));
  g.add(place(cyX(0.016, len * 0.72, L.towel, 16), 0, 0.0, 0.07));
  return g;
}

export function washer(dryer = false) {
  const g = new THREE.Group(),
    L = local();
  g.add(place(rb(0.6, 0.85, 0.58, 0.015, M.white, 2), 0, 0.425, 0));
  g.add(place(rb(0.58, 0.1, 0.01, 0.004, L.panel, 1), 0, 0.78, 0.292));
  g.add(place(cyZ(0.026, 0.02, M.chrome, 28), 0.16, 0.78, 0.3));
  g.add(place(plane(0.1, 0.03, L.display), -0.02, 0.78, 0.2975));
  if (!dryer)
    g.add(place(rb(0.16, 0.06, 0.012, 0.004, M.white, 1), -0.19, 0.78, 0.298));
  g.add(
    place(
      mesh(new THREE.TorusGeometry(0.175, 0.026, 16, 56), L.panel),
      0,
      0.42,
      0.296,
    ),
  );
  g.add(
    place(
      mesh(new THREE.CircleGeometry(0.16, 48), MAT.blackGlass, false),
      0,
      0.42,
      0.3,
    ),
  );
  g.add(
    place(
      mesh(new THREE.CircleGeometry(0.15, 32), L.drum, false),
      0,
      0.42,
      0.25,
    ),
  );
  return g;
}

// Mamad air-filtration unit (spec 5.3), wall plane at z = 0.
export function filtrationUnit() {
  const g = new THREE.Group();
  g.add(place(rb(0.5, 0.5, 0.26, 0.01, M.steel, 1), 0, 0, 0.13));
  for (let i = 0; i < 7; i++)
    g.add(
      place(
        bx(0.36, 0.008, 0.004, MAT.reveal, false),
        0,
        -0.15 + i * 0.05,
        0.262,
      ),
    );
  g.add(place(cyZ(0.05, 0.3, M.steel, 20), 0, 0.35, 0.13));
  return g;
}

// ------------------------------------------------------------------ helpers
// Merge static meshes under `root` into one mesh per material (huge draw-call saving). Keeps transparent /
// transmissive / flagged meshes as they are and does not descend into subtrees marked userData.noMerge.
export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const buckets = new Map(),
    remove = [];
  const m4 = new THREE.Matrix4();
  const visit = (o) => {
    if (o !== root && o.userData.noMerge) return;
    for (const c of o.children) visit(c);
    if (
      !o.isMesh ||
      o.isInstancedMesh ||
      o.isSkinnedMesh ||
      o.userData.keep ||
      Array.isArray(o.material) ||
      o.children.length
    )
      return;
    const mat = o.material;
    if (
      mat.transparent ||
      mat.transmission > 0 ||
      Object.keys(o.geometry.morphAttributes).length
    )
      return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes))
      if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv)
      g.setAttribute(
        "uv",
        new THREE.BufferAttribute(
          new Float32Array(g.attributes.position.count * 2),
          2,
        ),
      );
    g.clearGroups();
    g.applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld));
    if (m4.determinant() < 0) {
      // mirrored transform: flip winding
      for (const a of [
        g.attributes.position,
        g.attributes.normal,
        g.attributes.uv,
      ]) {
        const s = a.itemSize,
          arr = a.array;
        for (let i = 0; i < a.count; i += 3)
          for (let c = 0; c < s; c++) {
            const t = arr[(i + 1) * s + c];
            arr[(i + 1) * s + c] = arr[(i + 2) * s + c];
            arr[(i + 2) * s + c] = t;
          }
      }
    }
    const key = `${mat.uuid}|${o.castShadow}|${o.receiveShadow}`;
    if (!buckets.has(key))
      buckets.set(key, {
        mat,
        cast: o.castShadow,
        receive: o.receiveShadow,
        geos: [],
      });
    buckets.get(key).geos.push(g);
    remove.push(o);
  };
  visit(root);
  for (const o of remove) o.removeFromParent();
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false);
    if (!merged) continue;
    const m = new THREE.Mesh(merged, b.mat);
    m.castShadow = b.cast;
    m.receiveShadow = b.receive;
    root.add(m);
  }
  return root;
}

// Register a model's lamp fixtures (userData.lights, local coords) with the lighting system in world space.
export function registerLights(model, lighting, extra) {
  const list = model.userData.lights;
  if (!list) return;
  model.updateMatrixWorld(true);
  const q = model.getWorldQuaternion(new THREE.Quaternion());
  for (const l of list) {
    const pos = new THREE.Vector3(...l.pos).applyMatrix4(model.matrixWorld);
    const dir = new THREE.Vector3(...(l.dir || [0, -1, 0])).applyQuaternion(q);
    lighting.add({ ...l, ...extra, pos: pos.toArray(), dir: dir.toArray() });
  }
}
