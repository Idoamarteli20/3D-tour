import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { boxXZ, aabb, M, tagLabel } from "./util.js";
import { MAT, registerGlass } from "./materials.js";
import { buildDoor } from "./doors.js";
import { downlight } from "./models.js";
import { Contact } from "./contact.js";

const FLOOR_TAG = {
  selBalcony: "p.1 Wood-look plank (balcony)",
  selBath: "p.1 Puzzle R10 tile (bath floor)",
};
const OUTDOOR = new Set(["sunBalcony", "laundryScreen"]);
// Rooms without a real window keep their lights on in daylight (as in a staged viewing).
export const DARK_ROOMS = new Set(["bathroom", "ensuite", "hall", "corridor"]);

// Recessed downlights (x, z) per room: warm 3000 K, dimmed with daylight (AI Proposal lighting layout).
const DOWNLIGHTS = {
  living: [
    [6.35, 2.75],
    [8.35, 2.75],
    [6.35, 4.15],
    [8.35, 4.15],
    [6.35, 5.55],
    [8.35, 5.55],
  ],
  dining: [[6.95, 7.3]],
  kitchen: [
    [9.2, 7.45],
    [9.2, 8.75],
  ],
  hall: [[4.6, 5.93]],
  corridor: [
    [4.47, 3.15],
    [4.47, 4.45],
  ],
  primaryBedroom: [
    [1.05, 1.0],
    [2.85, 1.0],
    [1.05, 2.55],
    [2.85, 2.55],
  ],
  ensuite: [
    [4.45, 0.95],
    [4.45, 1.95],
  ],
  mamad: [
    [1.45, 4.45],
    [2.6, 5.7],
  ],
  bathroom: [
    [4.45, 7.4],
    [5.75, 7.45],
  ],
  serviceBalcony: [[2.72, 7.55]],
};

function label(text, cls) {
  const el = document.createElement("div");
  el.className = cls;
  el.textContent = text;
  return new CSS2DObject(el);
}

function buildWall(w, H, B) {
  const [x0, x1, z0, z1] = w.rect;
  const horiz = x1 - x0 >= z1 - z0;
  const [a0, a1] = horiz ? [x0, x1] : [z0, z1];
  const [t0, t1] = horiz ? [z0, z1] : [x0, x1];
  const h = w.height ?? H;
  const mat = w.type === "mamad" ? M.mamad : M.wall;
  const { group, colliders } = B;

  const seg = (s0, s1, y0, y1, solid, m = mat) => {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    group.add(
      horiz
        ? boxXZ(s0, s1, t0, t1, y0, y1, m)
        : boxXZ(t0, t1, s0, s1, y0, y1, m),
    );
    if (solid)
      colliders.push(horiz ? aabb(s0, s1, t0, t1) : aabb(t0, t1, s0, s1));
  };

  if (w.type === "parapet") {
    // Railing band: low curb, 2 cm glass pane and an alu cap on its centre line.
    const tm = (t0 + t1) / 2;
    seg(a0, a1, 0, 0.12, true, M.facade);
    const thin = (y0, y1, half, m) => {
      const b = horiz
        ? boxXZ(a0, a1, tm - half, tm + half, y0, y1, m, { shadow: false })
        : boxXZ(tm - half, tm + half, a0, a1, y0, y1, m, { shadow: false });
      group.add(b);
      return b;
    };
    registerGlass(thin(0.12, h - 0.05, 0.01, M.glass));
    thin(h - 0.05, h, 0.03, M.alu).castShadow = true;
    return;
  }
  if (w.type === "screen") {
    const pitch = 0.12;
    for (let s = a0; s < a1 - 0.02; s += pitch)
      seg(s, Math.min(s + 0.04, a1), 0, h, false, M.screen);
    colliders.push(horiz ? aabb(a0, a1, t0, t1) : aabb(t0, t1, a0, a1));
    return;
  }

  const ops = (w.openings || [])
    .slice()
    .sort((p, q) => p.along[0] - q.along[0]);
  let cur = a0;
  for (const op of ops) {
    const [o0, o1] = op.along;
    seg(cur, o0, 0, h, true);
    seg(o0, o1, op.head, h, false);
    const mid = (o0 + o1) / 2;
    const inward = B.interiorSide(horiz, mid, t0, t1);
    if (op.kind === "window") {
      seg(o0, o1, 0, op.sill, true);
      addWindow(
        horiz,
        op,
        t0,
        t1,
        inward,
        group,
        /ensuite/.test(op.note || ""),
      );
      colliders.push(horiz ? aabb(o0, o1, t0, t1) : aabb(t0, t1, o0, o1));
      B.sunOpening(horiz, op, t0, t1, inward, false);
    } else if (op.kind === "slider") {
      addSlider(horiz, op, t0, t1, inward, group, colliders);
      B.sunOpening(horiz, op, t0, t1, inward, true);
    } else if (op.kind === "door") {
      B.doors.push(buildDoor(op, horiz, t0, t1, group, B.doorGroup));
      addSwingAnnotation(horiz, op, t0, t1, B.annot);
      const tag = {
        hpl: "White interior door",
        steel: "Mamad steel door (spec 80/200), white",
      }[op.leaf];
      if (tag) {
        const t = (t0 + t1) / 2;
        B.tags.add(tagLabel(tag, "sel", horiz ? mid : t, 2.2, horiz ? t : mid));
      }
    }
    cur = o1;
  }
  seg(cur, a1, 0, h, true);
}

function piece(horiz, group, s0, s1, u0, u1, y0, y1, m, shadow = false) {
  const b = horiz
    ? boxXZ(s0, s1, u0, u1, y0, y1, m, { shadow })
    : boxXZ(u0, u1, s0, s1, y0, y1, m, { shadow });
  group.add(b);
  return b;
}

// Aluminium window: outer frame, 1-2 sliding sashes with glazing (transmission glass), interior stone sill.
function addWindow(horiz, op, t0, t1, inward, group, frosted) {
  const [o0, o1] = op.along,
    sill = op.sill,
    head = op.head;
  const P = (...a) => piece(horiz, group, ...a);
  const tm = (t0 + t1) / 2,
    f = 0.045,
    fd = 0.07,
    u0 = tm - fd / 2,
    u1 = tm + fd / 2;
  P(o0, o1, u0, u1, sill, sill + f, M.alu, true);
  P(o0, o1, u0, u1, head - f, head, M.alu, true);
  P(o0, o0 + f, u0, u1, sill + f, head - f, M.alu, true);
  P(o1 - f, o1, u0, u1, sill + f, head - f, M.alu, true);
  const ix0 = o0 + f,
    ix1 = o1 - f,
    iy0 = sill + f,
    iy1 = head - f,
    sf = 0.04,
    sd = 0.028;
  const sash = (s0, s1, uc) => {
    const v0 = uc - sd / 2,
      v1 = uc + sd / 2;
    P(s0, s1, v0, v1, iy0, iy0 + sf, M.alu, true);
    P(s0, s1, v0, v1, iy1 - sf, iy1, M.alu, true);
    P(s0, s0 + sf, v0, v1, iy0 + sf, iy1 - sf, M.alu, true);
    P(s1 - sf, s1, v0, v1, iy0 + sf, iy1 - sf, M.alu, true);
    const g = P(
      s0 + sf,
      s1 - sf,
      uc - 0.005,
      uc + 0.005,
      iy0 + sf,
      iy1 - sf,
      M.glass,
    );
    if (frosted) g.material = MAT.frosted;
    else registerGlass(g);
  };
  if (ix1 - ix0 > 0.7) {
    const m = (ix0 + ix1) / 2;
    sash(ix0, m + 0.025, tm - inward * 0.016);
    sash(m - 0.025, ix1, tm + inward * 0.016);
    P(
      m + 0.02,
      m + 0.032,
      tm + inward * 0.03 - 0.006,
      tm + inward * 0.03 + 0.006,
      (iy0 + iy1) / 2 - 0.06,
      (iy0 + iy1) / 2 + 0.06,
      M.brushed,
    );
  } else sash(ix0, ix1, tm);
  if (sill > 0.3) {
    const fi = inward > 0 ? t1 : t0;
    const [a, b] = inward > 0 ? [u1, fi + 0.025] : [fi - 0.025, u0];
    P(o0 - 0.02, o1 + 0.02, a, b, sill - 0.01, sill + 0.012, MAT.sill, true);
  }
}

// Lift-and-slide vitrine (2 tracks): outer sash fixed on the west half, inner sash slid over it, east half open.
function addSlider(horiz, op, t0, t1, inward, group, colliders) {
  const [o0, o1] = op.along,
    head = op.head;
  const P = (...a) => piece(horiz, group, ...a);
  const tm = (t0 + t1) / 2,
    f = 0.05,
    fd = 0.1;
  P(o0, o1, tm - fd / 2, tm + fd / 2, head - f, head, M.alu, true);
  P(o0, o0 + f, tm - fd / 2, tm + fd / 2, 0, head - f, M.alu, true);
  P(o1 - f, o1, tm - fd / 2, tm + fd / 2, 0, head - f, M.alu, true);
  P(o0 + f, o1 - f, tm - fd / 2, tm + fd / 2, 0, 0.018, M.alu);
  const ix0 = o0 + f,
    ix1 = o1 - f,
    half = (ix1 - ix0) / 2 + 0.03,
    sf = 0.06,
    sd = 0.034;
  const sash = (s0, s1, uc, handle) => {
    const v0 = uc - sd / 2,
      v1 = uc + sd / 2,
      y0 = 0.018,
      y1 = head - f;
    P(s0, s1, v0, v1, y0, y0 + 0.08, M.alu, true);
    P(s0, s1, v0, v1, y1 - sf, y1, M.alu, true);
    P(s0, s0 + sf, v0, v1, y0 + 0.08, y1 - sf, M.alu, true);
    P(s1 - sf, s1, v0, v1, y0 + 0.08, y1 - sf, M.alu, true);
    registerGlass(
      P(s0 + sf, s1 - sf, uc - 0.006, uc + 0.006, y0 + 0.08, y1 - sf, M.glass),
    );
    if (handle)
      P(
        s1 - 0.045,
        s1 - 0.03,
        uc + inward * (sd / 2 + 0.012) - 0.007,
        uc + inward * (sd / 2 + 0.012) + 0.007,
        0.95,
        1.25,
        M.brushed,
        true,
      );
  };
  sash(ix0, ix0 + half, tm - inward * 0.022, false);
  sash(ix0 + 0.06, ix0 + 0.06 + half, tm + inward * 0.022, true);
  const closedTo = ix0 + 0.06 + half;
  colliders.push(
    horiz ? aabb(o0, closedTo, t0, t1) : aabb(t0, t1, o0, closedTo),
  );
}

function addSwingAnnotation(horiz, op, t0, t1, annot) {
  const width = op.along[1] - op.along[0];
  const hingeA = op.swing.hinge === "start" ? op.along[0] : op.along[1];
  const closedSign = op.swing.hinge === "start" ? 1 : -1;
  const side = op.swing.side;
  const tFace = side > 0 ? t1 : t0;
  const hx = horiz ? hingeA : tFace,
    hz = horiz ? tFace : hingeA;
  const closed = horiz
    ? new THREE.Vector3(closedSign, 0, 0)
    : new THREE.Vector3(0, 0, closedSign);
  const open = horiz
    ? new THREE.Vector3(0, 0, side)
    : new THREE.Vector3(side, 0, 0);
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const a = ((i / 24) * Math.PI) / 2;
    const v = closed
      .clone()
      .multiplyScalar(Math.cos(a))
      .add(open.clone().multiplyScalar(Math.sin(a)))
      .multiplyScalar(width);
    pts.push(new THREE.Vector3(hx + v.x, 0.012, hz + v.z));
  }
  annot.add(
    new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), M.lineSwing),
  );
}

function addDimension(d, group) {
  const y = 0.06;
  const a = new THREE.Vector3(d.from[0], y, d.from[1]);
  const b = new THREE.Vector3(d.to[0], y, d.to[1]);
  const dir = b.clone().sub(a).normalize();
  const n = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(0.08);
  const pts = [
    a,
    b,
    a.clone().add(n),
    a.clone().sub(n),
    b.clone().add(n),
    b.clone().sub(n),
  ];
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  geo.setIndex([0, 1, 2, 3, 4, 5]);
  group.add(new THREE.LineSegments(geo, M.lineDim));
  const l = label(
    d.conceptual_placeholder ? `${d.label}*` : d.label,
    d.conceptual_placeholder ? "dim conceptual" : "dim",
  );
  l.position.copy(a).lerp(b, 0.5);
  group.add(l);
}

// White baseboards (7.5 cm, porcelain rooms) and wall-floor contact strips along every wall face bordering a room.
function trimWalls(cfg, group, contact) {
  for (const w of cfg.walls) {
    if (w.type === "parapet" || w.type === "screen") continue;
    const [x0, x1, z0, z1] = w.rect;
    const horiz = x1 - x0 >= z1 - z0;
    const [a0, a1] = horiz ? [x0, x1] : [z0, z1];
    const [t0, t1] = horiz ? [z0, z1] : [x0, x1];
    const excl = (w.openings || [])
      .filter((o) => o.kind !== "window")
      .map((o) => {
        const c = o.kind === "door" ? (o.leaf === "hpl" ? 0.07 : 0.035) : 0;
        return [o.along[0] - c, o.along[1] + c];
      });
    for (const [face, dir] of [
      [t0, -1],
      [t1, 1],
    ]) {
      const probe = face + dir * 0.03;
      for (const room of cfg.rooms) {
        for (const [rx0, rx1, rz0, rz1] of room.rects) {
          const [p0, p1, q0, q1] = horiz
            ? [rz0, rz1, rx0, rx1]
            : [rx0, rx1, rz0, rz1];
          if (!(probe > p0 && probe < p1)) continue;
          let runs = [[Math.max(a0, q0), Math.min(a1, q1)]];
          for (const [e0, e1] of excl) {
            runs = runs.flatMap(([r0, r1]) =>
              e1 <= r0 || e0 >= r1
                ? [[r0, r1]]
                : [
                    [r0, e0],
                    [e1, r1],
                  ].filter(([u, v]) => v - u > 0.02),
            );
          }
          for (const [r0, r1] of runs) {
            if (r1 - r0 < 0.03) continue;
            const [ax, az, bx, bz] = horiz
              ? [r0, face, r1, face]
              : [face, r0, face, r1];
            contact.edge(ax, az, bx, bz, horiz ? 0 : dir, horiz ? dir : 0, {
              opacity: OUTDOOR.has(room.id) ? 0.14 : 0.2,
            });
            if (room.floor === "porcelain60") {
              const u0 = Math.min(face, face + dir * 0.012),
                u1 = Math.max(face, face + dir * 0.012);
              group.add(
                horiz
                  ? boxXZ(r0, r1, u0, u1, 0, 0.075, MAT.trim, { shadow: false })
                  : boxXZ(u0, u1, r0, r1, 0, 0.075, MAT.trim, {
                      shadow: false,
                    }),
              );
            }
          }
        }
      }
    }
  }
}

export function buildApartment(cfg, ctx) {
  const group = new THREE.Group();
  const ceilings = new THREE.Group();
  const dimGroup = new THREE.Group();
  const tags = new THREE.Group();
  const doorGroup = new THREE.Group();
  const colliders = [];
  const doors = [];
  const sunOpenings = [];
  const contact = new Contact();
  const H = cfg.defaults.wallHeight;
  const roomAt = (x, z) =>
    cfg.rooms.find((r) =>
      r.rects.some(([a, b, c, d]) => x > a && x < b && z > c && z < d),
    ) || null;
  const rectAt = (x, z) => {
    for (const r of cfg.rooms)
      for (const q of r.rects)
        if (x > q[0] && x < q[1] && z > q[2] && z < q[3]) return q;
    return null;
  };

  // Which side of a wall (t0 -> -1, t1 -> +1) is indoors.
  const interiorSide = (horiz, mid, t0, t1) => {
    const at = (t) => roomAt(horiz ? mid : t, horiz ? t : mid);
    const lo = at(t0 - 0.2),
      hi = at(t1 + 0.2);
    if (hi && !OUTDOOR.has(hi.id)) return 1;
    if (lo && !OUTDOOR.has(lo.id)) return -1;
    return hi ? 1 : -1;
  };
  // Inner glass rectangle of an exterior opening, for the sun-shaft effect.
  const sunOpening = (horiz, op, t0, t1, inward, bounce) => {
    const [o0, o1] = op.along,
      y0 = op.sill || 0.02,
      y1 = op.head - 0.05;
    const u = inward > 0 ? t1 : t0,
      mid = (o0 + o1) / 2;
    const px = horiz ? mid : u + inward * 0.3,
      pz = horiz ? u + inward * 0.3 : mid;
    const rect = rectAt(px, pz),
      room = roomAt(px, pz);
    if (!rect || !room || OUTDOOR.has(room.id)) return;
    const P = (s, y) => (horiz ? [s, y, u] : [u, y, s]);
    sunOpenings.push({
      corners: [
        P(o0 + 0.05, y0),
        P(o1 - 0.05, y0),
        P(o1 - 0.05, y1),
        P(o0 + 0.05, y1),
      ],
      normal: horiz ? [0, 0, -inward] : [-inward, 0, 0],
      room: rect,
      bounce,
      fill: bounce || room.id === "primaryBedroom",
    });
  };

  cfg.rooms.forEach((room, i) => {
    const mat = MAT.floor[room.floor] || MAT.floor.porcelain60;
    for (const [x0, x1, z0, z1] of room.rects) {
      const w = x1 - x0,
        d = z1 - z0;
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
        mat,
      );
      floor.position.set((x0 + x1) / 2, 0.001 * (i + 1), (z0 + z1) / 2);
      floor.receiveShadow = true;
      group.add(floor);
      if (room.ceiling && room.id !== "sunBalcony") {
        const c = new THREE.Mesh(
          new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2),
          M.ceiling,
        );
        c.position.set((x0 + x1) / 2, room.ceiling, (z0 + z1) / 2);
        c.receiveShadow = true;
        ceilings.add(c);
      }
    }
    const [x0, x1, z0, z1] = room.rects[0];
    const cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2;
    if (FLOOR_TAG[room.floor])
      tags.add(tagLabel(FLOOR_TAG[room.floor], "sel", cx, 0.15, cz));
    const rl = label(
      room.name + (room.conceptual_placeholder ? " (conceptual)" : ""),
      "room-label",
    );
    rl.position.set(cx, 0.4, z0 + 0.3);
    dimGroup.add(rl);
    for (const [x, z] of DOWNLIGHTS[room.id] || []) {
      const dark = DARK_ROOMS.has(room.id);
      const dl = downlight(dark ? MAT.lensDay : MAT.lens);
      dl.position.set(x, room.ceiling, z);
      ceilings.add(dl);
      ctx.light.add({
        zone: "apartment",
        room: room.id,
        type: "spot",
        pos: [x, room.ceiling - 0.03, z],
        daylight: dark,
        intensity: room.id === "living" ? 9 : dark ? 5 : 7,
        angle: 0.85,
        penumbra: 0.7,
        distance: 6.5,
      });
    }
  });
  ctx.light.glow(MAT.lens, 7);
  ctx.light.glow(MAT.lensDay, 7, true);

  // Balcony: soffit light under the slab above + linear drain along the railing band (the floor falls toward it).
  const soffit = downlight();
  soffit.position.set(7.5, 2.849, 0.3);
  group.add(soffit);
  ctx.light.add({
    zone: "apartment",
    room: "sunBalcony",
    type: "spot",
    pos: [7.5, 2.8, 0.3],
    intensity: 7,
    angle: 0.9,
    distance: 6,
  });
  group.add(
    boxXZ(5.68, 9.35, -0.965, -0.905, 0.0012, 0.0045, M.brushed, {
      shadow: false,
    }),
  );
  const slot = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.012, 0.0004, 0.046),
    MAT.reveal,
    120,
  );
  for (let i = 0; i < 120; i++)
    slot.setMatrixAt(
      i,
      new THREE.Matrix4().makeTranslation(5.73 + i * 0.03, 0.0047, -0.935),
    );
  group.add(slot);

  const B = {
    group,
    colliders,
    annot: dimGroup,
    tags,
    doors,
    doorGroup,
    interiorSide,
    sunOpening,
  };
  for (const w of cfg.walls) buildWall(w, H, B);
  for (const d of cfg.dimensions) addDimension(d, dimGroup);
  trimWalls(cfg, group, contact);
  group.add(contact.build());

  group.add(
    boxXZ(-0.3, 11.0, -1.25, 10.4, -0.3, -0.005, M.concrete, { shadow: false }),
  );

  return {
    group,
    ceilings,
    dimGroup,
    tags,
    colliders,
    doorGroup,
    doors,
    roomAt,
    sunOpenings,
  };
}
