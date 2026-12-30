import * as THREE from "three";
import { boxXZ, aabb, M, cssLabel } from "./util.js";
import { textTexture } from "./textures.js";
import { MAT, registerGlass } from "./materials.js";

// Level -3 garage (plot 224) in site coordinates (X = East, Z = South), placed under group offset `o`.
export function buildParking(cfg, o, ctx) {
  const P = cfg.parking;
  const g = new THREE.Group();
  g.position.copy(o);
  const ceil = new THREE.Group();
  g.add(ceil);
  const labels = new THREE.Group();
  g.add(labels);
  const colliders = [];
  const solid = (x0, x1, z0, z1) =>
    colliders.push(aabb(x0, x1, z0, z1, o.x, o.z));
  const H = 2.8;
  const conc = MAT.floor.parking;
  const lane = new THREE.MeshStandardMaterial({
    color: 0x8e9196,
    roughness: 0.55,
  });
  const wallMat = M.facade;
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf2f2f2 });
  const ours = new Set(P.ours.map(String));

  // Slabs, ceiling, perimeter walls (bounding boxes of each slab, minus openings handled by inner overlap)
  for (const [x0, x1, z0, z1] of P.floors) {
    const f = new THREE.Mesh(
      new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2),
      conc,
    );
    f.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    f.receiveShadow = true;
    g.add(f);
    const c = new THREE.Mesh(
      new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(Math.PI / 2),
      M.concrete,
    );
    c.position.set((x0 + x1) / 2, H, (z0 + z1) / 2);
    ceil.add(c);
  }
  const wall = (x0, x1, z0, z1) => {
    g.add(boxXZ(x0, x1, z0, z1, 0, H, wallMat));
    solid(x0, x1, z0, z1);
  };
  wall(54.2, 82.6, 38.7, 38.9); // north
  wall(82.4, 82.6, 38.9, 46.2);
  wall(82.4, 82.6, 47.8, 83.8);
  wall(82.4, 82.6, 85.4, 104.6); // east, with core doors
  wall(37.4, 82.6, 104.4, 104.6); // south
  wall(54.2, 54.4, 38.9, 67.7); // west upper
  wall(37.4, 54.4, 67.5, 67.7); // west step
  wall(37.4, 37.6, 67.7, 99.6); // west lower (opening to Bldg 19 vestibule below)
  wall(28.1, 37.6, 99.4, 99.6);
  wall(28.1, 37.6, 104.0, 104.2); // vestibule

  for (const [x0, x1, z0, z1] of P.aisles) {
    g.add(boxXZ(x0, x1, z0, z1, 0, 0.004, lane, { shadow: false }));
  }
  // Direction arrows along the central aisle
  for (let z = 45; z < 100; z += 12) {
    const a = new THREE.Mesh(
      new THREE.ConeGeometry(0.5, 1.4, 3).rotateX(Math.PI / 2),
      lineMat,
    );
    a.position.set(68.35, 0.02, z);
    a.scale.y = 0.05;
    g.add(a);
  }

  // Ramp to level -2 (rises northward; conceptual)
  const [rx0, rx1, rz0, rz1] = P.ramp.rect;
  const len = rz1 - rz0,
    rise = P.ramp.rise;
  const ramp = new THREE.Mesh(
    new THREE.BoxGeometry(rx1 - rx0, 0.2, Math.hypot(len, rise)),
    lane,
  );
  ramp.position.set((rx0 + rx1) / 2, rise / 2 - 0.1, (rz0 + rz1) / 2);
  ramp.rotation.x = Math.atan2(rise, len);
  g.add(ramp);
  wall(rx0 - 0.2, rx0, rz0, rz1);
  wall(rx1, rx1 + 0.2, rz0, rz1);
  solid(rx0, rx1, rz0, rz0 + len * 0.5);
  labels.add(
    cssLabel(
      "Ramp to level -2 (approx.)",
      "site-label",
      (rx0 + rx1) / 2,
      2.4,
      (rz0 + rz1) / 2,
    ),
  );

  // Stalls: stacked along Z, cars oriented along X
  const stallCenters = {};
  const carMats = [0x2f3b4c, 0x8a8f96, 0xe8e8e8, 0x5b2a2a, 0x1f1f1f].map(
    (c) =>
      new THREE.MeshPhysicalMaterial({
        color: c,
        roughness: 0.32,
        metalness: 0.6,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
      }),
  );
  const carGlass = new THREE.MeshPhysicalMaterial({
    color: 0x1a2026,
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 1,
  });
  const tyre = new THREE.MeshStandardMaterial({
    color: 0x18191a,
    roughness: 0.85,
  });
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 20).rotateX(
    Math.PI / 2,
  );
  let k = 0;
  for (const s of P.stalls) {
    const [x0, x1, z0, z1] = s.rect;
    const step = (z1 - z0) / s.labels.length;
    s.labels.forEach((lbl, i) => {
      const a = z0 + i * step,
        b = a + step;
      const key = String(lbl);
      stallCenters[key] = [(x0 + x1) / 2, (a + b) / 2];
      if (ours.has(key))
        g.add(
          boxXZ(
            x0 + 0.05,
            x1 - 0.05,
            a + 0.05,
            b - 0.05,
            0.005,
            0.012,
            M.ourStall,
            { shadow: false },
          ),
        );
      g.add(
        boxXZ(x0, x1, a - 0.04, a + 0.04, 0.006, 0.014, lineMat, {
          shadow: false,
        }),
      );
      const num = new THREE.Mesh(
        new THREE.PlaneGeometry(1.0, 0.5).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
          map: textTexture(key, {
            bg: ours.has(key) ? "#d9b77e" : "#8e9196",
            fg: "#111",
            w: 128,
            h: 64,
            font: "bold 44px system-ui",
          }),
        }),
      );
      const nearAisle = x0 > 68 ? x0 + 0.8 : x1 - 0.8;
      num.position.set(nearAisle, 0.02, (a + b) / 2);
      num.rotation.y = 0;
      g.add(num);
      if (!ours.has(key) && k++ % 3 !== 1) {
        const car = new THREE.Group();
        car.add(
          boxXZ(
            -2.15,
            2.15,
            -0.88,
            0.88,
            0.3,
            0.85,
            carMats[k % carMats.length],
          ),
        );
        car.add(boxXZ(-1.1, 1.2, -0.78, 0.78, 0.85, 1.4, carGlass));
        car.add(
          boxXZ(-1.0, 1.1, -0.8, 0.8, 1.38, 1.44, carMats[k % carMats.length]),
        );
        for (const [wx, wz] of [
          [-1.35, -0.8],
          [1.35, -0.8],
          [-1.35, 0.8],
          [1.35, 0.8],
        ]) {
          const w = new THREE.Mesh(wheelGeo, tyre);
          w.position.set(wx, 0.32, wz);
          w.castShadow = true;
          car.add(w);
        }
        car.position.set((x0 + x1) / 2, 0, (a + b) / 2);
        g.add(car);
        solid(x0 + 0.4, x1 - 0.4, a + 0.3, b - 0.3);
      }
    });
    g.add(
      boxXZ(x0, x1, z1 - 0.04, z1 + 0.04, 0.006, 0.014, lineMat, {
        shadow: false,
      }),
    );
    // Columns at block ends on the back line
    const back = x0 > 68 ? x1 - 0.3 : x0 + 0.3;
    for (const z of [z0, z1]) {
      g.add(boxXZ(back - 0.25, back + 0.25, z - 0.25, z + 0.25, 0, H, wallMat));
      solid(back - 0.25, back + 0.25, z - 0.25, z + 0.25);
    }
  }
  const [c36x, c36z] = stallCenters["36"],
    [c37x, c37z] = stallCenters["37"];
  labels.add(
    cssLabel(
      "Our stalls 36 + 37 (tandem: 37 behind 36) · level -3",
      "site-label hl",
      (c36x + c37x) / 2,
      2.2,
      c36z,
    ),
  );

  // Cores (lift lobbies)
  for (const c of P.cores) {
    const [x0, x1, z0, z1] = c.rect;
    const mat = new THREE.MeshStandardMaterial({
      color: c.ours ? 0xd9c49a : 0xb8b3aa,
      roughness: 0.7,
    });
    g.add(boxXZ(x0, x1, z0, z1, 0, H, mat));
    solid(x0, x1, z0, z1);
    labels.add(
      cssLabel(
        c.label + (c.ours ? " → lifts to Floor 12" : " (not ours)"),
        c.ours ? "site-label hl" : "site-label",
        (x0 + x1) / 2,
        H + 0.6,
        (z0 + z1) / 2,
      ),
    );
    if (c.ours) {
      for (const [z0d, z1d] of [
        [100.2, 101.2],
        [102.4, 103.4],
      ])
        g.add(boxXZ(x1, x1 + 0.04, z0d, z1d, 0, 2.1, M.steel));
      const s = new THREE.Mesh(
        new THREE.PlaneGeometry(1.6, 0.4),
        new THREE.MeshBasicMaterial({
          map: textTexture("בניין 19 · Lifts", {
            w: 512,
            h: 128,
            font: "bold 56px system-ui",
          }),
        }),
      );
      s.position.set(x1 + 0.02, 2.4, 101.8);
      s.rotation.y = Math.PI / 2;
      g.add(s);
      // Glass door between garage and Bldg 19 vestibule
      g.add(
        registerGlass(
          boxXZ(37.5, 37.6, 99.6, 104.0, 0, 2.2, M.glass, { shadow: false }),
        ),
      );
      g.add(
        boxXZ(28.1, 37.6, 99.6, 104.0, 0, 0.003, MAT.floor.lobby, {
          shadow: false,
        }),
      );
    }
  }

  // Pedestrian route stall 36 -> Bldg 19 lifts
  const pts = P.route.map(([x, z]) => new THREE.Vector3(x, 0.03, z));
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i];
    const d = a.distanceTo(b);
    total += d;
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.02, d), M.route);
    seg.position.copy(a).lerp(b, 0.5);
    seg.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    g.add(seg);
  }
  const mid = pts[3];
  labels.add(
    cssLabel(
      `Walk: stall 36 → Bldg 19 lifts ≈ ${Math.round(total)} m (~${Math.max(1, Math.round(total / 80))} min) · route inferred`,
      "site-label route",
      mid.x,
      1.6,
      mid.z,
    ),
  );

  // Lighting: LED tube battens (emissive) driven by always-on pool lights near the camera.
  for (const [x, z] of [
    [68.35, 45],
    [68.35, 60],
    [68.35, 75],
    [68.35, 90],
    [59, 88.9],
    [51.2, 96],
    [44, 102],
    [33, 101.8],
    [76, 55],
  ]) {
    ceil.add(
      boxXZ(x - 0.6, x + 0.6, z - 0.05, z + 0.05, H - 0.06, H - 0.01, M.alu, {
        shadow: false,
      }),
    );
    ceil.add(
      boxXZ(
        x - 0.58,
        x + 0.58,
        z - 0.035,
        z + 0.035,
        H - 0.068,
        H - 0.06,
        MAT.tube,
        { shadow: false },
      ),
    );
    ctx.light.add({
      zone: "parking",
      type: "spot",
      pos: [o.x + x, o.y + H - 0.1, o.z + z],
      intensity: 16,
      angle: 1.15,
      penumbra: 0.8,
      distance: 12,
      color: 0xf2f6ff,
      always: true,
    });
  }

  const world = (x, y, z) => [o.x + x, o.y + y, o.z + z];
  const route = pts.map((p) => new THREE.Vector3(...world(p.x, 1.6, p.z)));
  return {
    group: g,
    ceil,
    labels,
    colliders,
    route,
    distance: total,
    hotspot: { pos: world(69.6, 1.6, 52.5), look: world(68.35, 1.3, 80) },
    overview: { pos: world(20, 70, 140), target: world(58, 0, 75) },
  };
}
