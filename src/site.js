import * as THREE from "three";
import { boxXZ, cssLabel, prismXZ, M } from "./util.js";
import { MAT, cloneMat } from "./materials.js";

// Ground overlays sit a few cm apart; polygon offset keeps them stable at kilometre range without a log depth buffer.
const layer = (mat, n) =>
  Object.assign(mat, {
    polygonOffset: true,
    polygonOffsetFactor: -n,
    polygonOffsetUnits: -2 * n,
  });

function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Apartment-local (x, z) -> site (X, Z). Site frame: X = East, Z = South.
export function aptToSite(cfg, x, z) {
  const { X0, Z0 } = cfg.site.aptToSite;
  return [X0 - z, Z0 + x];
}

// mode: 'exterior' (full tower 19 + labels) or 'window' (tower 19 only below/above floor 12).
export function buildSite(cfg, { storey, mode }) {
  const g = new THREE.Group();
  const labels = new THREE.Group();
  g.add(labels);
  const lab = (t, x, y, z, cls = "site-label") =>
    labels.add(cssLabel(t, cls, x, y, z));
  const S = cfg.site;
  const TW = S.tower19;
  const toSite = (poly) => poly.map(([x, z]) => aptToSite(cfg, x, z));
  const outline = toSite(TW.outline);
  const Xs = outline.map((p) => p[0]),
    Zs = outline.map((p) => p[1]);
  const T = {
    x: (Math.min(...Xs) + Math.max(...Xs)) / 2,
    z: (Math.min(...Zs) + Math.max(...Zs)) / 2,
  };
  const enu = (E, N) => [T.x + E, T.z - N];

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2),
    layer(
      new THREE.MeshStandardMaterial({ color: 0x9aa682, roughness: 1 }),
      -2,
    ),
  );
  ground.position.set(T.x, -0.05, T.z);
  ground.receiveShadow = true;
  g.add(ground);

  // Plot 224 outline (from the plot-224 parking plan)
  const shape = new THREE.Shape(
    S.plot224.map(([X, Z]) => new THREE.Vector2(X, -Z)),
  );
  const plot = new THREE.Mesh(
    new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2),
    layer(new THREE.MeshStandardMaterial({ color: 0xcdc7b8, roughness: 1 }), 1),
  );
  plot.position.y = 0.02;
  plot.receiveShadow = true;
  g.add(plot);
  lab("Plot 224", 60, 3, 60);

  const ctxMat = new THREE.MeshStandardMaterial({
    color: 0xd9d4ca,
    roughness: 0.85,
  });
  for (const b of S.buildings) {
    const [x0, x1, z0, z1] = b.rect,
      h = b.floors * storey;
    g.add(boxXZ(x0, x1, z0, z1, 0, h, ctxMat));
    if (mode === "exterior")
      lab(`Bldg ${b.id}`, (x0 + x1) / 2, h + 3, (z0 + z1) / 2);
  }

  // Building 19: cross-shaped floor plate (plan p.5) with open balconies and the full-height side wall of
  // apt 56's balcony; ground floor at y = 0, floors -1..21.
  const towerMat = Object.assign(cloneMat(M.facade), {
    color: new THREE.Color(0xf4efe6),
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const top = 22 * storey;
  const y12 = 12 * storey;
  const fins = TW.fins.map(([x0, x1, z0, z1]) => {
    const [ax, az] = aptToSite(cfg, x0, z0),
      [bx, bz] = aptToSite(cfg, x1, z1);
    return [
      Math.min(ax, bx),
      Math.max(ax, bx),
      Math.min(az, bz),
      Math.max(az, bz),
    ];
  });
  const mass = (y0, y1, parent) => {
    parent.add(prismXZ(outline, y0, y1, towerMat));
    for (const f of fins) parent.add(boxXZ(...f, y0, y1, towerMat));
  };

  // Balconies: slab + 2 cm glass rail + alu cap on every typical floor (instanced).
  const slabMat = new THREE.MeshStandardMaterial({
    color: 0xd8d2c6,
    roughness: 0.85,
  });
  const railGlass = new THREE.MeshPhysicalMaterial({
    color: 0xbfd8e6,
    transparent: true,
    opacity: 0.3,
    roughness: 0.05,
    depthWrite: false,
  });
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const instanced = (geo, mat, mats, parent, shadow = true) => {
    if (!mats.length) return;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = shadow;
    im.receiveShadow = true;
    im.frustumCulled = false;
    parent.add(im);
  };
  const boxMatrix = (x0, x1, z0, z1, y0, y1) =>
    new THREE.Matrix4().compose(
      new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
      new THREE.Quaternion(),
      new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0),
    );
  const balconies = (parent, floorOk) => {
    const glass = [],
      caps = [];
    for (const b of TW.balconies) {
      const slab = prismXZ(toSite(b.poly), -0.3, 0, slabMat).geometry;
      const slabs = [];
      for (let f = 1; f <= 21; f++) {
        if (!floorOk(f, b)) continue;
        slabs.push(new THREE.Matrix4().makeTranslation(0, f * storey, 0));
        for (const [p, q] of b.rails) {
          const [[ax, az], [bx, bz]] = toSite([p, q]);
          const [x0, x1, z0, z1] = [
            Math.min(ax, bx) - 0.01,
            Math.max(ax, bx) + 0.01,
            Math.min(az, bz) - 0.01,
            Math.max(az, bz) + 0.01,
          ];
          glass.push(boxMatrix(x0, x1, z0, z1, f * storey, f * storey + 1.0));
          caps.push(
            boxMatrix(
              x0 - 0.02,
              x1 + 0.02,
              z0 - 0.02,
              z1 + 0.02,
              f * storey + 1.0,
              f * storey + 1.05,
            ),
          );
        }
      }
      instanced(slab, slabMat, slabs, parent);
    }
    instanced(unitBox, railGlass, glass, parent, false);
    instanced(unitBox, M.alu, caps, parent);
  };

  let upper = null;
  if (mode === "exterior") {
    mass(-storey, top, g);
    balconies(g, () => true);
    const ring = new THREE.BufferGeometry().setFromPoints(
      outline.map(([X, Z]) => new THREE.Vector3(X, 0, Z)),
    );
    const lineMat = new THREE.LineBasicMaterial({ color: 0x9c9488 });
    for (let f = 1; f <= 22; f++) {
      const l = new THREE.LineLoop(
        ring,
        f === 12 || f === 13
          ? new THREE.LineBasicMaterial({ color: 0xd9b77e })
          : lineMat,
      );
      l.position.y = f * storey;
      g.add(l);
    }
    const [mx0, mz0] = aptToSite(cfg, -0.01, 10.3),
      [mx1, mz1] = aptToSite(cfg, 10.89, -1.21);
    g.add(
      boxXZ(
        Math.min(mx0, mx1) - 0.1,
        Math.max(mx0, mx1) + 0.1,
        Math.min(mz0, mz1) - 0.1,
        Math.max(mz0, mz1) + 0.1,
        y12,
        y12 + storey,
        new THREE.MeshStandardMaterial({
          color: 0xd9b77e,
          emissive: 0xb07a20,
          emissiveIntensity: 0.8,
          transparent: true,
          opacity: 0.9,
        }),
      ),
    );
    lab(
      "Apt 56 · Floor 12 · balcony faces East (+37.8 m, storey height conceptual)",
      Math.max(mx0, mx1) + 6,
      y12 + storey / 2,
      (mz0 + mz1) / 2,
      "site-label hl",
    );
    lab(
      "Bldg 19 (A') · 22 residential floors · floor plate per plan p.5",
      T.x,
      top + 5,
      T.z,
      "site-label hl",
    );
  } else {
    // Seen from the unit: tower volume below and above floor 12 only (floor 12 itself is built in unit coordinates)
    mass(-storey, y12 - 0.3, g);
    upper = new THREE.Group();
    g.add(upper);
    mass(y12 + cfg.defaults.wallHeight, top, upper);
    balconies(g, (f, b) => f < 12 || (f === 12 && b.apt !== 56));
    balconies(upper, (f) => f > 12);
  }

  // ---- Landmarks (approximate, from OpenStreetMap; conceptual placeholders)
  const L = S.landmarks;
  const [sx, sz] = enu(L.stadium.E, L.stadium.N);
  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1.12, L.stadium.height, 48, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xe3e6ea,
      roughness: 0.6,
      side: THREE.DoubleSide,
    }),
  );
  bowl.scale.set(L.stadium.radiusE, 1, L.stadium.radiusN);
  bowl.position.set(sx, L.stadium.height / 2, sz);
  g.add(bowl);
  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(68, 105).rotateX(-Math.PI / 2),
    layer(new THREE.MeshStandardMaterial({ color: 0x3f8f3a, roughness: 1 }), 3),
  );
  pitch.position.set(sx, 0.3, sz);
  g.add(pitch);
  lab(
    "Sammy Ofer Stadium (approx. position)",
    sx,
    L.stadium.height + 12,
    sz,
    "site-label landmark",
  );

  // Coastline runs roughly NNE; build sea + parallel roads in a rotated frame along the coast.
  const coast = new THREE.Group();
  const [cx, cz] = enu(L.coast.E, 0);
  coast.position.set(cx, 0, cz);
  coast.rotation.y = -Math.atan(L.coast.dEperN);
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(4000, 9000).rotateX(-Math.PI / 2),
    layer(cloneMat(MAT.water), 3),
  );
  sea.position.set(-2000, 0.15, 0);
  coast.add(sea);
  const beach = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 9000).rotateX(-Math.PI / 2),
    layer(new THREE.MeshStandardMaterial({ color: 0xd9c9a0, roughness: 1 }), 2),
  );
  beach.position.set(30, 0.1, 0);
  coast.add(beach);
  const roadMat = layer(
    new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.9 }),
    3,
  );
  for (const r of L.roads) {
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(r.width, 9000).rotateX(-Math.PI / 2),
      roadMat,
    );
    strip.position.set(r.E - L.coast.E, 0.12, 0);
    coast.add(strip);
  }
  g.add(coast);
  lab("Mediterranean Sea", cx - 400, 20, cz, "site-label landmark");
  const [r2x, r2z] = enu(L.roads[0].E, -300);
  lab(L.roads[0].name, r2x, 8, r2z);

  // Carmel slopes to the east and city blocks (seeded, conceptual)
  const hill = new THREE.MeshStandardMaterial({
    color: 0x7d8c5f,
    roughness: 1,
  });
  const rand = rng(56);
  for (let i = 0; i < 9; i++) {
    const [hx, hz] = enu(1300 + rand() * 1800, -2500 + i * 600);
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), hill);
    m.scale.set(700 + rand() * 400, 120 + rand() * 160, 600 + rand() * 300);
    m.position.set(hx, 0, hz);
    g.add(m);
  }
  if (mode === "exterior") {
    const [mx, mz] = enu(1600, 0);
    lab("Mount Carmel slopes", mx, 200, mz, "site-label landmark");
  }
  const blockMat = new THREE.MeshStandardMaterial({
    color: 0xcfc9bf,
    roughness: 0.9,
  });
  for (let i = 0; i < 170; i++) {
    const E = -380 + rand() * 1700,
      N = -900 + rand() * 1800;
    if (
      Math.abs(E - L.stadium.E) < L.stadium.radiusE + 60 &&
      Math.abs(N - L.stadium.N) < L.stadium.radiusN + 50
    )
      continue;
    const [bx, bz] = enu(E, N);
    if (bx > -60 && bx < 260 && bz > -110 && bz < 140) continue;
    const h = 8 + rand() * (rand() < 0.15 ? 60 : 22),
      w = 14 + rand() * 14,
      d = 14 + rand() * 12;
    g.add(
      boxXZ(bx - w / 2, bx + w / 2, bz - d / 2, bz + d / 2, 0, h, blockMat, {
        shadow: false,
      }),
    );
  }

  // North arrow (north = -Z)
  const arrow = new THREE.Mesh(
    new THREE.ConeGeometry(3, 9, 16),
    new THREE.MeshStandardMaterial({ color: 0xaa3333 }),
  );
  arrow.rotation.x = -Math.PI / 2;
  arrow.position.set(-25, 4, 60);
  g.add(arrow);
  lab("N", -25, 10, 52);

  return { group: g, labels, towerCenter: T, upper, water: sea.material };
}
