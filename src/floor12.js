import * as THREE from "three";
import { boxXZ, aabb, M, cssLabel, prismXZ, polyBoxes } from "./util.js";
import { hatchTexture, textTexture, fit } from "./textures.js";
import { MAT } from "./materials.js";
import { downlight } from "./models.js";

// Face normal (x, z) and the Y rotation that turns a +Z-facing plane toward it.
const FACE = {
  "+x": [1, 0, Math.PI / 2],
  "-x": [-1, 0, -Math.PI / 2],
  "+z": [0, 1, 0],
  "-z": [0, -1, Math.PI],
};

// Floor 12 common areas + privacy-masked neighbours in unit coordinates, from the even-floor plan p.5.
export function buildFloor12(cfg, ctx) {
  const F = cfg.floor12;
  const H = F.ceiling;
  const top = cfg.defaults.wallHeight;
  const group = new THREE.Group();
  const ceilings = new THREE.Group();
  const labels = new THREE.Group();
  const colliders = [];
  const solid = (r) => colliders.push(aabb(...r));
  const cladding = MAT.cladding,
    paint = M.wallWarm;

  for (const [x0, x1, z0, z1] of F.floors) {
    const w = x1 - x0,
      d = z1 - z0;
    const f = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
      MAT.floor.lobby,
    );
    f.position.set((x0 + x1) / 2, 0.002, (z0 + z1) / 2);
    f.receiveShadow = true;
    group.add(f);
    const c = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2),
      M.ceiling,
    );
    c.position.set((x0 + x1) / 2, H, (z0 + z1) / 2);
    ceilings.add(c);
    group.add(
      boxXZ(x0, x1, z0, z1, -0.3, -0.005, M.concrete, { shadow: false }),
    );
  }
  for (const [x, z] of F.lights) {
    const dl = downlight(MAT.lensCommon);
    dl.scale.setScalar(1.3);
    dl.position.set(x, H, z);
    ceilings.add(dl);
    ctx.light.add({
      zone: "floor12",
      type: "spot",
      pos: [x, H - 0.03, z],
      intensity: 10,
      angle: 0.95,
      penumbra: 0.75,
      distance: 7,
      color: 0xffe2c0,
      always: true,
    });
  }

  // Stair, shafts, lift cores and service rooms: stone cladding to door-head height, paint above (spec 2.9).
  const clad = (r) => {
    const [x0, x1, z0, z1] = r;
    group.add(boxXZ(x0, x1, z0, z1, -0.3, 2.1, cladding));
    group.add(boxXZ(x0, x1, z0, z1, 2.1, top, paint));
    solid(r);
  };
  for (const s of F.solids) clad(s.rect);

  const sign = (text, w, h, x, y, z, rotY, opts) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: textTexture(text, opts) }),
    );
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    group.add(m);
  };
  const doorOn = (face, at, along, mat, h = 2.1) => {
    const [nx, nz] = FACE[face];
    const [a0, a1] = along;
    const t = (d) => [
      Math.min(at, at + (nz || nx) * d),
      Math.max(at, at + (nz || nx) * d),
    ];
    if (nz) {
      group.add(boxXZ(a0, a1, ...t(0.04), 0, h, mat));
      group.add(boxXZ(a0 - 0.05, a1 + 0.05, ...t(0.06), h, h + 0.06, M.alu));
    } else {
      group.add(boxXZ(...t(0.04), a0, a1, 0, h, mat));
      group.add(boxXZ(...t(0.06), a0 - 0.05, a1 + 0.05, h, h + 0.06, M.alu));
    }
  };
  const signOn = (face, at, along, text, opts) => {
    const [nx, nz, ry] = FACE[face];
    const m = (along[0] + along[1]) / 2;
    sign(
      text,
      opts.w / 512,
      opts.h / 512,
      nz ? m : at + nx * 0.065,
      2.3,
      nz ? at + nz * 0.065 : m,
      ry,
      opts,
    );
  };

  const DOOR_MAT = {
    stair: M.securityDoor,
    lift: M.steel,
    service: M.securityDoor,
  };
  for (const d of F.doors) {
    doorOn(d.face, d.at, d.along, DOOR_MAT[d.kind]);
    signOn(d.face, d.at, d.along, d.label, {
      w: 256,
      h: 96,
      font: "bold 44px system-ui",
    });
  }

  // Smoke doors between lift lobby and vestibule / corridor (swing per plan, shown held open).
  for (const s of F.smokeDoors) {
    const [a0, a1] = s.along,
      [z0, z1] = s.z;
    group.add(boxXZ(a0, a1, z0, z1, 2.16, top, paint));
    group.add(boxXZ(a0, a1, z0, z1, 2.1, 2.16, M.alu));
    const hingeZ = s.opensTo > 0 ? z1 : z0;
    const leaf = [
      a0 + 0.005,
      a0 + 0.05,
      Math.min(hingeZ, hingeZ + s.opensTo * (a1 - a0 - 0.02)),
      Math.max(hingeZ, hingeZ + s.opensTo * (a1 - a0 - 0.02)),
    ];
    group.add(boxXZ(...leaf, 0, 2.08, M.securityDoor));
    solid(leaf);
  }

  // Privacy-masked neighbours (footprints from plan p.5)
  const maskMat = new THREE.MeshStandardMaterial({
    map: fit(hatchTexture(), 1, 1),
    roughness: 0.9,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: 0x3a3d42,
    roughness: 0.6,
  });
  for (const n of F.neighbors) {
    group.add(prismXZ(n.poly, -0.3, top, maskMat));
    for (const b of polyBoxes(n.poly)) solid(b);
    doorOn(n.door.face, n.door.at, n.door.along, dark);
    signOn(n.door.face, n.door.at, n.door.along, String(n.apt), {
      w: 154,
      h: 77,
      font: "bold 64px system-ui",
    });
    const xs = n.poly.map((p) => p[0]),
      zs = n.poly.map((p) => p[1]);
    labels.add(
      cssLabel(
        `Apt ${n.apt} · ${n.type} · privacy-masked`,
        "room-label neighbor",
        (Math.min(...xs) + Math.max(...xs)) / 2,
        top + 0.4,
        (Math.min(...zs) + Math.max(...zs)) / 2,
      ),
    );
  }
  // Our own door number on the vestibule side
  sign("56", 0.3, 0.15, 6.98, 2.3, 8.37, 0, { bg: "#d9b77e", fg: "#111" });
  sign("12", 0.5, 0.28, 8.28, 1.6, 12.3, -Math.PI / 2, {
    bg: "#1f1f1f",
    fg: "#d9b77e",
  });
  labels.add(cssLabel("Apt 56 (ours)", "room-label ours", 6.98, 2.9, 8.9));
  for (const s of F.spaces) {
    const [x0, x1, z0, z1] = s.rect;
    labels.add(
      cssLabel(
        `${s.name} · ${s.dims} cm (plan p.5)`,
        "room-label",
        (x0 + x1) / 2,
        2.9,
        (z0 + z1) / 2,
      ),
    );
  }
  labels.add(
    cssLabel(
      "Smoke doors shown held open · finishes conceptual (spec 2.9)",
      "room-label",
      7.15,
      2.5,
      12.5,
    ),
  );

  return { group, ceilings, labels, colliders };
}
