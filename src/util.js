import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";

// Floating badge marking an item as 'Selected Spec' (from the buyer's selection PDF) or 'AI Proposal'.
export function tagLabel(text, kind, x, y, z) {
  const el = document.createElement("div");
  el.className = `tag ${kind}`;
  el.textContent =
    {
      sel: "Selected Spec · ",
      ai: "AI Proposal · ",
      std: "Developer standard · ",
    }[kind] + text;
  const o = new CSS2DObject(el);
  o.position.set(x, y, z);
  return o;
}

export function cssLabel(text, cls, x, y, z) {
  const el = document.createElement("div");
  el.className = cls;
  el.textContent = text;
  const o = new CSS2DObject(el);
  o.position.set(x, y, z);
  return o;
}

// Box from footprint [x0,x1,z0,z1] and vertical range [y0,y1].
export function boxXZ(x0, x1, z0, z1, y0, y1, mat, { shadow = true } = {}) {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0),
    mat,
  );
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

// Box centered at (cx, cz), sitting on y0.
export function boxC(cx, cz, w, d, h, mat, y0 = 0, opts) {
  return boxXZ(
    cx - w / 2,
    cx + w / 2,
    cz - d / 2,
    cz + d / 2,
    y0,
    y0 + h,
    mat,
    opts,
  );
}

export function cyl(cx, cz, r, h, mat, y0 = 0, seg = 24) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
  m.position.set(cx, y0 + h / 2, cz);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export const aabb = (x0, x1, z0, z1, ox = 0, oz = 0) => ({
  x0: x0 + ox,
  x1: x1 + ox,
  z0: z0 + oz,
  z1: z1 + oz,
});

// Vertical prism from an XZ footprint polygon [[x, z], ...] between heights y0 and y1.
export function prismXZ(poly, y0, y1, mat, { shadow = true } = {}) {
  const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: y1 - y0,
    bevelEnabled: false,
  });
  geo.rotateX(-Math.PI / 2).translate(0, y0, 0);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

// Split an axis-aligned (orthogonal) polygon into [x0, x1, z0, z1] boxes, one band per pair of vertex z-values.
export function polyBoxes(poly) {
  const zs = [...new Set(poly.map((p) => p[1]))].sort((a, b) => a - b);
  const boxes = [];
  for (let i = 0; i < zs.length - 1; i++) {
    const zm = (zs[i] + zs[i + 1]) / 2,
      xs = [];
    poly.forEach(([x0, z0], j) => {
      const [x1, z1] = poly[(j + 1) % poly.length];
      if (x0 === x1 && (z0 - zm) * (z1 - zm) < 0) xs.push(x0);
    });
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2)
      boxes.push([xs[k], xs[k + 1], zs[i], zs[i + 1]]);
  }
  return boxes;
}

export const M = {
  wall: new THREE.MeshStandardMaterial({ color: 0xf2efe9, roughness: 0.92 }),
  wallWarm: new THREE.MeshStandardMaterial({
    color: 0xe6e0d6,
    roughness: 0.92,
  }),
  mamad: new THREE.MeshStandardMaterial({ color: 0xe9e7e2, roughness: 0.95 }),
  facade: new THREE.MeshStandardMaterial({ color: 0xd8d2c6, roughness: 0.85 }),
  ceiling: new THREE.MeshStandardMaterial({
    color: 0xfbfaf7,
    emissive: 0x2a2722,
    roughness: 1,
    side: THREE.DoubleSide,
  }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0xbfd8e6,
    transparent: true,
    opacity: 0.22,
    roughness: 0.05,
    metalness: 0,
    depthWrite: false,
  }),
  alu: new THREE.MeshStandardMaterial({
    color: 0x3b3e42,
    roughness: 0.45,
    metalness: 0.6,
  }),
  steel: new THREE.MeshStandardMaterial({
    color: 0x8c8f93,
    roughness: 0.4,
    metalness: 0.7,
  }),
  doorLeaf: new THREE.MeshStandardMaterial({ color: 0xf4f2ee, roughness: 0.6 }),
  securityDoor: new THREE.MeshStandardMaterial({
    color: 0x5a554e,
    roughness: 0.5,
    metalness: 0.3,
  }),
  oak: new THREE.MeshStandardMaterial({ color: 0xc9a77a, roughness: 0.65 }),
  oakDark: new THREE.MeshStandardMaterial({ color: 0x8b6a47, roughness: 0.6 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf7f7f5, roughness: 0.4 }),
  ceramic: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15 }),
  greyFabric: new THREE.MeshStandardMaterial({
    color: 0x9a948c,
    roughness: 0.95,
  }),
  beigeFabric: new THREE.MeshStandardMaterial({
    color: 0xd9cfbf,
    roughness: 0.95,
  }),
  linen: new THREE.MeshStandardMaterial({ color: 0xf1ede6, roughness: 0.95 }),
  black: new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.35 }),
  stone: new THREE.MeshStandardMaterial({ color: 0xdcd6cc, roughness: 0.35 }),
  cabinet: new THREE.MeshStandardMaterial({ color: 0xece8e1, roughness: 0.5 }),
  plant: new THREE.MeshStandardMaterial({ color: 0x4f7a43, roughness: 0.9 }),
  pot: new THREE.MeshStandardMaterial({ color: 0xb46a4c, roughness: 0.9 }),
  rug: new THREE.MeshStandardMaterial({ color: 0xbfb4a3, roughness: 1 }),
  screen: new THREE.MeshStandardMaterial({
    color: 0x9c958a,
    roughness: 0.8,
    metalness: 0.2,
  }),
  concrete: new THREE.MeshStandardMaterial({
    color: 0xa9a59e,
    roughness: 0.95,
  }),
  lineDim: new THREE.LineBasicMaterial({ color: 0xffb347 }),
  lineSwing: new THREE.LineBasicMaterial({ color: 0x777777 }),
  chrome: new THREE.MeshStandardMaterial({
    color: 0xe4e7ea,
    metalness: 1,
    roughness: 0.08,
  }),
  brushed: new THREE.MeshStandardMaterial({
    color: 0xc9ccd0,
    metalness: 1,
    roughness: 0.32,
  }),
  cabinetWhite: new THREE.MeshStandardMaterial({
    color: 0xefede7,
    roughness: 0.78,
  }),
  glossWhite: new THREE.MeshStandardMaterial({
    color: 0xfbfbfb,
    roughness: 0.12,
  }),
  porcelainWC: new THREE.MeshStandardMaterial({
    color: 0xfdfdfd,
    roughness: 0.1,
  }),
  mirror: new THREE.MeshStandardMaterial({
    color: 0xdfe9ef,
    metalness: 1,
    roughness: 0.02,
  }),
  whiteDoor: new THREE.MeshStandardMaterial({
    color: 0xfdfdfd,
    roughness: 0.35,
  }),
  route: new THREE.MeshBasicMaterial({ color: 0x29d3a0 }),
  ourStall: new THREE.MeshStandardMaterial({
    color: 0xd9b77e,
    emissive: 0x6b4a10,
    emissiveIntensity: 0.5,
    roughness: 0.6,
  }),
};
