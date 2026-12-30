import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { boxXZ, aabb, M, tagLabel } from "./util.js";
import { MAT, registerGlass } from "./materials.js";
import { Contact } from "./contact.js";
import * as P from "./models.js";

// Selected Spec items (buyer selection PDF, pages 1-10) + developer-standard fixtures from the sale spec.
// Footprints and colliders follow the verified plan positions; the models are procedural multi-part meshes.
export function buildFixtures(ctx) {
  const selected = new THREE.Group(); // Selected Spec
  const standard = new THREE.Group(); // Developer standard (sale spec) fixtures
  const tags = new THREE.Group();
  const colliders = [];
  const cSel = new Contact(),
    cStd = new Contact();
  const solid = (x0, x1, z0, z1) => colliders.push(aabb(x0, x1, z0, z1));
  const put = (parent, model, x, y, z, ry = 0) => {
    model.position.set(x, y, z);
    model.rotation.y = ry;
    parent.add(model);
    model.updateMatrixWorld(true);
    P.registerLights(model, ctx.light, { zone: "apartment" });
    return model;
  };
  // Worktop slab with a 3 mm eased edge.
  const slab = (x0, x1, z0, z1, y0, y1, mat) => {
    const m = P.mesh(
      new RoundedBoxGeometry(x1 - x0, y1 - y0, z1 - z0, 1, 0.003),
      mat,
    );
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return m;
  };

  // ---------- p.2 floating vanity + p.5 tall basin mixer + framed mirror (wallZ: wall face; dir: +1 if the room is toward +z)
  const vanity = (x0, x1, wallZ, dir, label) => {
    const d = 0.46,
      z0 = dir > 0 ? wallZ : wallZ - d,
      z1 = dir > 0 ? wallZ + d : wallZ;
    const mid = (x0 + x1) / 2;
    put(
      selected,
      P.vanity({ w: x1 - x0, d }),
      mid,
      0,
      wallZ,
      dir > 0 ? 0 : Math.PI,
    );
    cSel.rect(x0, x1, z0, z1, { blur: 0.16, opacity: 0.22 });
    solid(x0, x1, z0, z1);
    tags.add(
      tagLabel(
        `p.2 Floating vanity + mirror (${label})`,
        "sel",
        mid,
        1.95,
        (z0 + z1) / 2,
      ),
    );
    tags.add(tagLabel("p.5 Basin mixer", "sel", mid, 1.3, wallZ + dir * 0.22));
  };

  // ---------- p.3 close-coupled WC (wall at origin, bowl toward +z local)
  const toilet = (wx, wz, rotY, label) => {
    put(selected, P.toilet(), wx, 0, wz, rotY);
    const v = new THREE.Vector3(0, 0, 0.4).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      rotY,
    );
    const a = new THREE.Vector3(0.19, 0, 0.68).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      rotY,
    );
    const b = new THREE.Vector3(-0.19, 0, 0).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      rotY,
    );
    cSel.rect(
      wx + Math.min(a.x, b.x),
      wx + Math.max(a.x, b.x),
      wz + Math.min(a.z, b.z),
      wz + Math.max(a.z, b.z),
      { blur: 0.05, opacity: 0.4 },
    );
    tags.add(
      tagLabel(
        `p.3 WC, middle model (${label})`,
        "sel",
        wx + v.x,
        1.05,
        wz + v.z,
      ),
    );
  };

  // ---------- p.4 slide bar + hand shower (wall face at (x, z), facing n)
  const slideBar = (x, z, n, label) => {
    put(selected, P.slideBar(), x, 0, z, Math.atan2(n.x, n.z));
    tags.add(
      tagLabel(
        `p.4 Slide bar + hand shower (${label})`,
        "sel",
        x + n.x * 0.2,
        2.05,
        z + n.z * 0.2,
      ),
    );
  };

  // ---------- Parents' shower room (net 142 x 207: x 3.77-5.19, z 0.30-2.37)
  vanity(3.78, 4.58, 0.3, 1, "parents");
  toilet(5.19, 1.18, -Math.PI / 2, "parents");
  solid(4.55, 5.19, 0.98, 1.38);
  // Fixed glass screen with wall profile, clamps and stabiliser bar; floor-level shower with a square drain.
  standard.add(
    registerGlass(
      boxXZ(3.79, 4.55, 1.574, 1.586, 0.01, 2.0, M.glass, { shadow: false }),
    ),
  );
  standard.add(
    boxXZ(3.77, 3.79, 1.562, 1.598, 0, 2.0, M.chrome, { shadow: false }),
  );
  for (const y of [0.25, 1.75])
    standard.add(
      boxXZ(3.79, 3.83, 1.566, 1.594, y - 0.025, y + 0.025, M.chrome, {
        shadow: false,
      }),
    );
  const bar = P.mesh(
    new THREE.CylinderGeometry(0.0095, 0.0095, 0.79, 14).rotateX(Math.PI / 2),
    M.chrome,
  );
  bar.position.set(4.5, 1.985, 1.975);
  standard.add(bar);
  standard.add(
    boxXZ(4.49, 4.51, 1.57, 1.59, 1.96, 2.0, M.chrome, { shadow: false }),
  );
  const flange = P.mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.01, 20).rotateX(Math.PI / 2),
    M.chrome,
  );
  flange.position.set(4.5, 1.985, 2.365);
  standard.add(flange);
  solid(3.77, 4.55, 1.56, 1.6);
  slideBar(4.45, 2.37, new THREE.Vector3(0, 0, -1), "parents shower");
  put(selected, P.showerMixer(), 4.95, 1.05, 2.37, Math.PI);
  tags.add(tagLabel("p.5 Shower mixer (top)", "sel", 4.95, 1.35, 2.2));
  standard.add(
    boxXZ(4.89, 5.01, 2.14, 2.26, 0.0, 0.0045, M.brushed, { shadow: false }),
  );
  for (let i = 0; i < 6; i++)
    standard.add(
      boxXZ(
        4.9,
        5.0,
        2.152 + i * 0.018,
        2.16 + i * 0.018,
        0.0045,
        0.0048,
        MAT.reveal,
        { shadow: false },
      ),
    );

  // ---------- Bathroom (net 238 x 167: x 3.76-6.14, z 6.625-8.295); tub at the east end per plan
  put(standard, P.bathtub({ w: 0.7, l: 1.67 }), 5.79, 0, 7.46);
  cStd.rect(5.44, 6.14, 6.625, 8.295, { blur: 0.06, opacity: 0.35 });
  solid(5.44, 6.14, 6.625, 8.295);
  tags.add(
    tagLabel("Acrylic bathtub 70/170 (spec 3.6)", "std", 5.79, 0.9, 7.6),
  );
  put(selected, P.bathMixer(), 5.79, 0.75, 6.625);
  tags.add(tagLabel("p.5 Bath mixer (middle)", "sel", 5.79, 1.05, 6.8));
  slideBar(6.14, 7.0, new THREE.Vector3(-1, 0, 0), "bathtub");
  toilet(4.18, 8.295, Math.PI, "bathroom");
  solid(3.98, 4.38, 7.62, 8.295);
  vanity(4.62, 5.42, 8.295, -1, "bathroom");

  // ---------- Kitchen (net 250 x 320: x 8.08-10.58, z 6.73-9.93). Plan: U-run = east counter (sink) + south counter
  // (cooktop); west side is the fridge niche. Matte off-white cabinets with 3 mm reveals, recessed toe-kick (צוקל),
  // brushed bar handles; quartz top (buyer photo), p.6 double sink, p.7 faucet, p.8 marble-look 30/60 cladding.
  put(
    selected,
    P.baseRun(3.2, [
      { w: 0.6, kind: "drawers" },
      { w: 0.64, kind: "doors2" },
      { w: 0.76, kind: "sink" },
      { w: 0.6, kind: "drawers" },
      { w: 0.6, kind: "door" },
    ]),
    10.28,
    0,
    6.73,
    -Math.PI / 2,
  );
  put(
    selected,
    P.baseRun(1.12, [
      { w: 0.13, kind: "filler" },
      { w: 0.6, kind: "oven" },
      { w: 0.39, kind: "drawers" },
    ]),
    9.98,
    0,
    9.63,
    Math.PI,
  );
  solid(9.98, 10.58, 6.73, 9.93);
  solid(8.86, 9.98, 9.33, 9.93);
  cSel.rect(9.98, 10.58, 6.73, 9.93, { blur: 0.05, opacity: 0.38 });
  cSel.rect(8.86, 9.98, 9.33, 9.93, { blur: 0.05, opacity: 0.38 });
  tags.add(
    tagLabel("Matte off-white cabinets (לבן טפי)", "sel", 10.28, 0.55, 7.2),
  );

  for (const [x0, x1, z0, z1] of [
    [9.96, 10.58, 6.73, 7.97],
    [9.96, 10.58, 8.73, 9.93],
    [9.96, 10.08, 7.97, 8.73],
    [10.52, 10.58, 7.97, 8.73],
    [8.86, 9.96, 9.31, 9.93],
  ]) {
    selected.add(slab(x0, x1, z0, z1, 0.88, 0.9, MAT.quartz));
  }
  tags.add(
    tagLabel(
      "Quartz top: light cool-white, fine speckle (buyer photo)",
      "sel",
      10.28,
      1.0,
      9.4,
    ),
  );
  put(selected, P.doubleSink(0.76, 0.44, 0.2), 10.3, 0.9, 8.35, Math.PI / 2);
  tags.add(tagLabel("p.6 Double-bowl stainless sink", "sel", 10.3, 1.05, 8.1));
  put(selected, P.gooseneckFaucet(0.22), 10.535, 0.9, 8.35);
  tags.add(tagLabel("p.7 Stainless pull-out faucet", "sel", 10.44, 1.5, 8.6));

  // p.8 Glossy marble-look 30/60 wall cladding, 60 cm band above the worktop
  const sp1 = P.mesh(new THREE.PlaneGeometry(3.2, 0.6), MAT.marble, false);
  sp1.rotation.y = -Math.PI / 2;
  sp1.position.set(10.578, 1.2, 8.33);
  selected.add(sp1);
  const sp2 = P.mesh(new THREE.PlaneGeometry(1.72, 0.6), MAT.marble, false);
  sp2.rotation.y = Math.PI;
  sp2.position.set(9.72, 1.2, 9.928);
  selected.add(sp2);
  tags.add(
    tagLabel("p.8 Marble-look 30/60 R13060GLR231217", "sel", 10.5, 1.75, 7.4),
  );

  // ---------- Developer standard items (sale spec)
  put(standard, P.filtrationUnit(), 3.44, 1.85, 4.75, -Math.PI / 2);
  tags.add(
    tagLabel("Mamad air-filtration unit (spec 5.3)", "std", 3.2, 2.25, 4.75),
  );
  for (const z of [6.98, 9.02])
    standard.add(boxXZ(0.4, 1.42, z - 0.015, z + 0.015, 1.68, 1.72, M.steel));
  for (let i = 0; i < 5; i++) {
    const l = P.mesh(
      new THREE.CylinderGeometry(0.003, 0.003, 2.04, 6).rotateX(Math.PI / 2),
      M.steel,
      false,
    );
    l.position.set(0.47 + i * 0.22, 1.7, 8.0);
    standard.add(l);
  }
  tags.add(tagLabel("Drying lines (spec 3.4)", "std", 0.85, 2.0, 8.0));

  selected.add(cSel.build());
  standard.add(cStd.build());
  P.mergeStatic(selected);
  P.mergeStatic(standard);
  return { selected, standard, tags, colliders };
}
