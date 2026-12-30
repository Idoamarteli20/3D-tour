import * as THREE from "three";
import { aabb, M, tagLabel } from "./util.js";
import { MAT } from "./materials.js";
import { Contact } from "./contact.js";
import * as P from "./models.js";

// AI Proposal: loose furniture, appliances, upper cabinets, lamps and curtains (not part of the sale spec or the
// buyer's selections). Footprints / colliders follow the plan-checked layout; every piece is a named slot that a
// .glb in public/models/ can replace (see assets.js).
export function buildFurniture(ctx) {
  const group = new THREE.Group();
  const tags = new THREE.Group();
  const colliders = [];
  const contact = new Contact();
  const solid = (x0, x1, z0, z1) => colliders.push(aabb(x0, x1, z0, z1));
  const tag = (t, x, y, z) => tags.add(tagLabel(t, "ai", x, y, z));
  const shadow = (x0, x1, z0, z1, opacity = 0.42, blur = 0.07) =>
    contact.rect(x0, x1, z0, z1, { opacity, blur });
  const put = (slot, model, x, y, z, ry = 0) => {
    model.position.set(x, y, z);
    model.rotation.y = ry;
    group.add(model);
    model.updateMatrixWorld(true);
    P.registerLights(model, ctx.light, { zone: "apartment", owner: group });
    if (slot) ctx.slots[slot] = { model, parent: group };
    return model;
  };

  // ---- Living room
  put("sofa", P.sofa({ w: 2.2, d: 0.92 }), 6.03, 0, 3.8, Math.PI / 2);
  shadow(5.58, 6.48, 2.7, 4.9, 0.5, 0.06);
  solid(5.58, 6.48, 2.7, 4.9);
  tag("3-seat sofa 220", 6.0, 1.1, 3.8);
  put("rug", P.rug(2.3, 2.4), 7.45, 0, 3.8);
  put("coffeeTable", P.coffeeTable({ w: 0.8, l: 1.0 }), 7.25, 0, 3.8);
  shadow(6.85, 7.65, 3.3, 4.3, 0.3, 0.12);
  solid(6.85, 7.65, 3.3, 4.3);
  put(
    "tvConsole",
    P.tvConsole({ len: 1.8, d: 0.44 }),
    9.04,
    0,
    3.8,
    -Math.PI / 2,
  );
  shadow(8.82, 9.26, 2.9, 4.7, 0.4, 0.05);
  put("tv", P.tv(), 9.26, 1.45, 3.8, -Math.PI / 2);
  solid(8.82, 9.26, 2.9, 4.7);
  tag('TV console + 65" TV', 9.0, 1.9, 3.8);
  put("floorLamp", P.floorLamp(), 5.75, 0, 5.12);
  shadow(5.6, 5.9, 4.97, 5.27, 0.35, 0.06);
  solid(5.58, 5.92, 4.95, 5.3);
  put("plantLiving", P.plant({ h: 1.35, potR: 0.18, seed: 3 }), 9.0, 0, 2.25);
  shadow(8.82, 9.18, 2.07, 2.43, 0.4, 0.06);
  solid(8.82, 9.18, 2.07, 2.43);
  // Sheer curtains gathered beside the vitrine, on a slim black rod.
  const rod = P.mesh(
    new THREE.CylinderGeometry(0.009, 0.009, 3.74, 12).rotateZ(Math.PI / 2),
    MAT.blackMetal,
  );
  rod.position.set(7.36, 2.5, 2.0);
  group.add(rod);
  for (const x of [5.52, 9.2])
    group.add(
      P.place(
        P.mesh(
          new THREE.CylinderGeometry(0.006, 0.006, 0.13, 8).rotateX(
            Math.PI / 2,
          ),
          MAT.blackMetal,
        ),
        x,
        2.5,
        1.94,
      ),
    );
  for (const [x, w] of [
    [5.72, 0.48],
    [8.96, 0.46],
  ])
    group.add(P.place(P.curtain(w, 2.47, 5), x, 2.49, 2.0));
  tag("Sheer curtains", 5.75, 2.3, 2.05);

  // ---- Dining
  put("diningTable", P.diningTable({ w: 0.9, l: 1.5 }), 8.3, 0, 6.0);
  shadow(7.85, 8.75, 5.25, 6.75, 0.3, 0.16);
  [
    [7.55, 5.65, Math.PI / 2],
    [7.55, 6.35, Math.PI / 2],
    [9.02, 5.65, -Math.PI / 2],
    [9.02, 6.35, -Math.PI / 2],
  ].forEach(([x, z, r], i) => {
    put(`diningChair${i + 1}`, P.chair(), x, 0, z, r);
    shadow(x - 0.21, x + 0.21, z - 0.21, z + 0.21, 0.3, 0.06);
  });
  solid(7.32, 9.26, 5.22, 6.8);
  put("pendant", P.pendant(0.62), 8.3, 2.6, 6.0);
  tag("Dining table 150x90 + 4 chairs", 8.3, 1.2, 6.0);

  // ---- Kitchen appliances (the developer supplies points only) + upper cabinets (not in the sale standard)
  put(
    "fridge",
    P.fridge({ w: 0.84, d: 0.71, h: 1.85 }),
    8.455,
    0,
    8.7,
    Math.PI / 2,
  );
  shadow(8.1, 8.81, 8.27, 9.13, 0.5, 0.05);
  solid(8.08, 8.83, 8.26, 9.14);
  tag("Fridge (plan niche)", 8.45, 2.05, 8.7);
  put("cooktop", P.cooktop(), 9.55, 0.9, 9.63, Math.PI);
  put("oven", P.oven(), 9.55, 0.275, 9.33, Math.PI);
  put("hood", P.hood(1.62, 2.6), 9.55, 0, 9.93, Math.PI);
  ctx.light.add({
    zone: "apartment",
    room: "kitchen",
    owner: group,
    type: "spot",
    pos: [9.55, 1.6, 9.68],
    intensity: 3,
    angle: 1.0,
    distance: 2.5,
  });
  tag("Gas cooktop + built-in oven + hood", 9.55, 1.15, 9.6);
  put(
    "upperCabinets",
    P.wallRun(2.88, 5, { h: 0.78, depth: 0.35 }),
    10.405,
    1.5,
    7.05,
    -Math.PI / 2,
  );
  for (const z of [7.5, 8.45, 9.4]) {
    ctx.light.add({
      zone: "apartment",
      room: "kitchen",
      owner: group,
      type: "spot",
      pos: [10.33, 1.48, z],
      intensity: 2.6,
      angle: 1.05,
      penumbra: 0.9,
      distance: 2.2,
    });
  }
  tag("Upper cabinets + LED strip (not in spec)", 10.4, 2.4, 8.4);

  // ---- Primary bedroom
  put("bed", P.bed({ w: 1.6, l: 2.0 }), 1.37, 0, 1.5, Math.PI / 2);
  shadow(0.3, 2.42, 0.68, 2.32, 0.45, 0.08);
  solid(0.3, 2.42, 0.7, 2.3);
  tag("Queen bed 160x200", 1.3, 1.0, 1.5);
  put("rugBedroom", P.rug(2.2, 2.0, M.rug), 1.55, 0, 1.5);
  [0.49, 2.51].forEach((z, i) => {
    put(
      `nightstand${i + 1}`,
      P.nightstand({ w: 0.38, d: 0.45, h: 0.5 }),
      0.545,
      0,
      z,
      Math.PI / 2,
    );
    put(`tableLamp${i + 1}`, P.tableLamp(), 0.52, 0.5, z);
    shadow(0.32, 0.77, z - 0.19, z + 0.19, 0.35, 0.05);
    solid(0.32, 0.77, z - 0.19, z + 0.19);
  });
  put(
    "wardrobe",
    P.wardrobe({ w: 1.9, h: 2.3, d: 0.6, doors: 4 }),
    1.8,
    0,
    2.99,
    Math.PI,
  );
  shadow(0.85, 2.75, 2.69, 3.29, 0.45, 0.05);
  solid(0.85, 2.75, 2.69, 3.29);
  tag("Wardrobe 190", 1.8, 2.45, 2.99);

  // ---- Mamad / bedroom 1
  put(
    "singleBed",
    P.bed({ w: 0.9, l: 2.0, single: true }),
    1.46,
    0,
    5.91,
    Math.PI / 2,
  );
  shadow(0.39, 2.53, 5.44, 6.38, 0.45, 0.08);
  solid(0.39, 2.55, 5.45, 6.37);
  tag("Single bed 90x200", 1.5, 0.95, 5.9);
  put("desk", P.desk({ w: 1.15, d: 0.58 }), 0.81, 0, 4.525, Math.PI / 2);
  shadow(0.52, 1.1, 3.95, 5.1, 0.3, 0.08);
  put("officeChair", P.officeChair(), 1.38, 0, 4.5, -Math.PI / 2);
  shadow(1.1, 1.66, 4.22, 4.78, 0.3, 0.08);
  solid(0.52, 1.62, 3.95, 5.1);
  tag("Desk + chair", 0.8, 1.4, 4.5);
  put(
    "mamadWardrobe",
    P.wardrobe({ w: 1.9, h: 2.2, d: 0.55, doors: 4 }),
    2.4,
    0,
    3.89,
  );
  shadow(1.45, 3.35, 3.615, 4.165, 0.45, 0.05);
  solid(1.45, 3.35, 3.615, 4.165);

  // ---- Service balcony: washer + dryer along the outer wall, clear of the door swing (points per spec 3.6)
  [1.95, 2.6].forEach((x0, i) => {
    put(i ? "dryer" : "washer", P.washer(i === 1), x0 + 0.3, 0, 8.06, Math.PI);
    shadow(x0, x0 + 0.6, 7.76, 8.36, 0.45, 0.05);
  });
  solid(1.95, 3.2, 7.76, 8.36);
  tag("Washer + dryer", 2.6, 1.1, 8.05);

  // ---- Sun balcony (walkable 3.71 x 2.53 inside the railing band and side wall)
  put(
    "lounge",
    P.sofa({
      w: 2.0,
      d: 0.75,
      fabric: MAT.outdoor,
      legs: M.oakDark,
      accent: MAT.throw,
      seats: 2,
    }),
    6.075,
    0,
    0.25,
    Math.PI / 2,
  );
  shadow(5.7, 6.45, -0.75, 1.25, 0.45, 0.07);
  solid(5.7, 6.45, -0.75, 1.25);
  put("bistroTable", P.bistroTable(0.42), 8.3, 0, 0.2);
  shadow(8.0, 8.6, -0.1, 0.5, 0.3, 0.15);
  [
    [7.65, Math.PI / 2],
    [8.95, -Math.PI / 2],
  ].forEach(([x, r], i) => {
    put(
      `bistroChair${i + 1}`,
      P.chair({ wood: M.oakDark, seat: MAT.outdoor }),
      x,
      0,
      0.2,
      r,
    );
    shadow(x - 0.21, x + 0.21, -0.01, 0.41, 0.3, 0.06);
  });
  solid(7.4, 9.2, -0.3, 0.7);
  [
    [9.1, -0.7, 5],
    [9.1, 1.25, 7],
  ].forEach(([x, z, seed], i) => {
    put(`plantBalcony${i + 1}`, P.plant({ h: 1.15, potR: 0.2, seed }), x, 0, z);
    shadow(x - 0.2, x + 0.2, z - 0.2, z + 0.2, 0.4, 0.06);
    solid(x - 0.2, x + 0.2, z - 0.2, z + 0.2);
  });
  tag("Outdoor lounge + bistro set", 7.2, 1.2, 0.2);

  // ---- Entry console + round mirror (kept clear of the entrance-door swing), bathroom towel rail
  put(
    "console",
    P.consoleTable({ w: 0.44, d: 0.3, h: 0.85 }),
    6.505,
    0,
    6.88,
    Math.PI / 2,
  );
  shadow(6.355, 6.655, 6.66, 7.1, 0.3, 0.06);
  put("entryMirror", P.roundMirror(0.3), 6.355, 1.45, 6.88, Math.PI / 2);
  solid(6.355, 6.655, 6.66, 7.1);
  tag("Entry console + mirror", 6.5, 2.0, 6.88);
  put("towelRail", P.towelRail(0.45), 3.76, 1.1, 7.975, Math.PI / 2);

  group.add(contact.build());
  return { group, tags, colliders };
}
