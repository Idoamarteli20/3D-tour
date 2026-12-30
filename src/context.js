import * as THREE from "three";
import { boxXZ, boxC, cyl, aabb, M } from "./util.js";
import { textTexture } from "./textures.js";
import { MAT, registerGlass } from "./materials.js";
import { downlight, plant } from "./models.js";

function floorPlane(w, d, mat, x, y, z) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
    mat,
  );
  m.position.set(x, y, z);
  m.receiveShadow = true;
  return m;
}

function sign(text, w, h, opts) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: textTexture(text, opts) }),
  );
  return m;
}

// Wall with stone cladding up to claddingH and paint above (spec 2.9 / 2.10).
function cladWall(g, x0, x1, z0, z1, H, claddingH, colliders, o) {
  g.add(boxXZ(x0, x1, z0, z1, 0, claddingH, MAT.cladding));
  g.add(boxXZ(x0, x1, z0, z1, claddingH, H, M.wallWarm));
  colliders.push(aabb(x0, x1, z0, z1, o.x, o.z));
}

function doorPanel(g, x0, x1, z, face, h, mat) {
  const d = 0.04 * face;
  g.add(boxXZ(x0, x1, Math.min(z, z + d), Math.max(z, z + d), 0, h, mat));
  g.add(
    boxXZ(
      x0 - 0.06,
      x0,
      Math.min(z, z + d * 1.5),
      Math.max(z, z + d * 1.5),
      0,
      h + 0.06,
      M.alu,
    ),
  );
  g.add(
    boxXZ(
      x1,
      x1 + 0.06,
      Math.min(z, z + d * 1.5),
      Math.max(z, z + d * 1.5),
      0,
      h + 0.06,
      M.alu,
    ),
  );
  g.add(
    boxXZ(
      x0 - 0.06,
      x1 + 0.06,
      Math.min(z, z + d * 1.5),
      Math.max(z, z + d * 1.5),
      h,
      h + 0.06,
      M.alu,
    ),
  );
}

// Recessed always-on fixtures (lobby ceilings are high: narrower, stronger beams).
function addLights(g, pts, y, o, ctx) {
  for (const [x, z] of pts) {
    const dl = downlight(MAT.lensCommon);
    dl.scale.setScalar(1.6);
    dl.position.set(x, y, z);
    g.add(dl);
    ctx.light.add({
      zone: "lobby0",
      type: "spot",
      pos: [o.x + x, o.y + y - 0.04, o.z + z],
      intensity: 26,
      angle: 0.75,
      penumbra: 0.7,
      distance: 9,
      color: 0xffe3c4,
      always: true,
    });
  }
}

export function buildMainLobby(o, ctx) {
  const g = new THREE.Group();
  g.position.copy(o);
  const colliders = [];
  const H = 5.4,
    W = 14,
    D = 10;
  g.add(floorPlane(W, D, MAT.floor.lobby, W / 2, 0, D / 2));
  const ceil = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D).rotateX(Math.PI / 2),
    M.ceiling,
  );
  ceil.position.set(W / 2, H, D / 2);
  g.add(ceil);
  cladWall(g, -0.2, W + 0.2, -0.2, 0, H, 2.3, colliders, o);
  cladWall(g, -0.2, 0, 0, D, H, 2.3, colliders, o);
  cladWall(g, W, W + 0.2, 0, D, H, 2.3, colliders, o);
  cladWall(g, -0.2, 4.5, D, D + 0.2, H, 2.3, colliders, o);
  cladWall(g, 9.5, W + 0.2, D, D + 0.2, H, 2.3, colliders, o);

  // Glazed aluminium entrance (spec 2.13)
  g.add(boxXZ(4.5, 9.5, D, D + 0.2, H - 0.2, H, M.alu));
  for (let x = 4.5; x <= 9.51; x += 1.25)
    g.add(boxXZ(x - 0.04, x + 0.04, D + 0.05, D + 0.15, 0, H, M.alu));
  g.add(
    registerGlass(
      boxXZ(4.5, 9.5, D + 0.09, D + 0.11, 0, H - 0.2, M.glass, {
        shadow: false,
      }),
    ),
  );
  colliders.push(aabb(4.5, 9.5, D, D + 0.2, o.x, o.z));
  const outside = floorPlane(30, 12, MAT.floor.parking, 7, -0.02, D + 6.2);
  g.add(outside);
  for (const x of [-3, 1, 13, 17]) {
    g.add(cyl(x, D + 4, 0.15, 2.5, M.oakDark));
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(1.4, 14, 10),
      M.plant,
    );
    crown.position.set(x, 3.2, D + 4);
    g.add(crown);
  }

  [4.4, 5.8, 7.2, 8.6].forEach((x) =>
    doorPanel(g, x, x + 1.0, 0, 1, 2.1, M.steel),
  );
  const bn = sign("בניין 19", 1.6, 0.5, {
    bg: "#1f1f1f",
    fg: "#d9b77e",
    w: 512,
    h: 160,
    font: "bold 80px system-ui",
  });
  bn.position.set(7, 3.2, 0.01);
  g.add(bn);

  // Mailboxes on west wall (spec 7.6), aluminium fronts
  const mb = new THREE.MeshStandardMaterial({
    color: 0x9a9da1,
    metalness: 0.7,
    roughness: 0.35,
  });
  for (let r = 0; r < 6; r++)
    for (let c = 0; c < 18; c++) {
      g.add(
        boxXZ(
          0,
          0.03,
          2.5 + c * 0.28,
          2.5 + c * 0.28 + 0.26,
          0.6 + r * 0.22,
          0.6 + r * 0.22 + 0.2,
          mb,
          { shadow: false },
        ),
      );
    }
  // Seating
  g.add(boxXZ(11.2, 12.0, 4.0, 6.4, 0.05, 0.45, M.greyFabric));
  g.add(boxXZ(11.8, 12.0, 4.0, 6.4, 0.45, 0.85, M.greyFabric));
  g.add(boxC(10.5, 5.2, 0.7, 0.7, 0.4, M.oak));
  colliders.push(aabb(10.1, 12.0, 3.9, 6.5, o.x, o.z));
  const pot = plant({ h: 1.7, potR: 0.3, seed: 11 });
  pot.position.set(12.8, 0, 8.6);
  g.add(pot);
  colliders.push(aabb(12.4, 13.2, 8.2, 9.0, o.x, o.z));

  addLights(
    g,
    [
      [3.5, 3],
      [10.5, 3],
      [3.5, 7.5],
      [10.5, 7.5],
      [7, 5],
    ],
    H,
    o,
    ctx,
  );
  return {
    group: g,
    colliders,
    hotspot: {
      pos: [o.x + 7, o.y + 1.6, o.z + 9.2],
      look: [o.x + 7, o.y + 1.6, o.z + 0],
    },
  };
}
