import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { M, boxXZ } from "./util.js";
import { MAT, cloneMat } from "./materials.js";
import { mergeStatic } from "./models.js";

export const DOOR_FADE = 0.18;
const OPEN_DEG = 80;

function part(geo, mat, x, y, z) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// Detailed door: jamb linings + architraves (static, into `frame`) and a leaf with hinges and lever handles hung on a
// pivot (into `leaves`). Leaf materials are per-door clones so each door can fade on its own; they switch to
// transparent only while fading. Geometry follows the plan opening, hinge side and swing exactly.
export function buildDoor(op, horiz, t0, t1, frame, leaves) {
  const [o0, o1] = op.along,
    W = o1 - o0,
    head = op.head;
  const kind = op.leaf; // hpl | steel (mamad) | security
  const lining = 0.015,
    gap = 0.003;
  const B = (s0, s1, u0, u1, y0, y1, m) => {
    const b = horiz
      ? boxXZ(s0, s1, u0, u1, y0, y1, m)
      : boxXZ(u0, u1, s0, s1, y0, y1, m);
    frame.add(b);
    return b;
  };

  // ---- frame: linings across the wall reveal + architraves (timber doors) or a steel frame profile
  const liningMat =
    kind === "security"
      ? MAT.blackMetal
      : kind === "steel"
        ? M.whiteDoor
        : MAT.trim;
  B(o0, o0 + lining, t0, t1, 0, head, liningMat);
  B(o1 - lining, o1, t0, t1, 0, head, liningMat);
  B(o0, o1, t0, t1, head - lining, head, liningMat);
  const casing = kind === "hpl" ? 0.07 : 0.035,
    ct = kind === "hpl" ? 0.012 : 0.006;
  const caseMat =
    kind === "security"
      ? MAT.blackMetal
      : kind === "steel"
        ? M.whiteDoor
        : MAT.trim;
  for (const [u0, u1] of [
    [t0 - ct, t0],
    [t1, t1 + ct],
  ]) {
    B(o0 - casing, o0, u0, u1, 0, head + casing, caseMat);
    B(o1, o1 + casing, u0, u1, 0, head + casing, caseMat);
    B(o0 - casing, o1 + casing, u0, u1, head, head + casing, caseMat);
  }

  // ---- leaf on its pivot (shown open at 80 degrees, as on the plan swing)
  const hingeStart = op.swing.hinge === "start";
  const side = op.swing.side;
  const tFace = side > 0 ? t1 : t0;
  const hingeA = hingeStart ? o0 + lining + gap : o1 - lining - gap;
  const closed = horiz
    ? new THREE.Vector3(hingeStart ? 1 : -1, 0, 0)
    : new THREE.Vector3(0, 0, hingeStart ? 1 : -1);
  const open = horiz
    ? new THREE.Vector3(0, 0, side)
    : new THREE.Vector3(side, 0, 0);
  const th = THREE.MathUtils.degToRad(OPEN_DEG);
  const dir = closed
    .clone()
    .multiplyScalar(Math.cos(th))
    .add(open.clone().multiplyScalar(Math.sin(th)));
  const pivot = new THREE.Group();
  pivot.position.set(horiz ? hingeA : tFace, 0, horiz ? tFace : hingeA);
  const rotY = Math.atan2(-dir.z, dir.x);
  pivot.rotation.y = rotY;

  const thick = kind === "hpl" ? 0.04 : kind === "steel" ? 0.055 : 0.07;
  const y0 = 0.012; // 12 mm floor gap
  const lw = W - 2 * (lining + gap),
    lh = head - lining - gap - y0;
  const leafMat = cloneMat(kind === "security" ? M.securityDoor : M.whiteDoor);
  const metal = cloneMat(kind === "security" ? M.chrome : M.brushed);
  const mats = [leafMat, metal];
  for (const m of mats) m.userData.base = 1;

  const leafGeo = new RoundedBoxGeometry(lw, lh, thick, 2, 0.004);
  const leaf = part(leafGeo, leafMat, lw / 2, y0 + lh / 2, 0);
  pivot.add(leaf);
  const hardware = [];
  const hw = (m) => {
    pivot.add(m);
    hardware.push(m);
    return m;
  };

  // Raised panels on the security door; a frosted vision strip on the bathroom door (spec "with vision panel").
  if (kind === "security") {
    for (const s of [-1, 1])
      for (const [py, ph] of [
        [0.25, 0.75],
        [1.15, 0.75],
      ]) {
        hw(
          part(
            new RoundedBoxGeometry(lw - 0.18, ph, 0.006, 1, 0.002),
            leafMat,
            lw / 2,
            y0 + py + ph / 2,
            s * (thick / 2 + 0.002),
          ),
        );
      }
  }
  if (/vision panel/.test(op.note || "")) {
    const frosted = new THREE.MeshPhysicalMaterial({
      color: 0xeef1f1,
      roughness: 0.42,
      metalness: 0,
      clearcoat: 0.6,
    });
    frosted.userData.base = 1;
    mats.push(frosted);
    hw(
      part(
        new THREE.BoxGeometry(0.12, 0.6, thick + 0.002),
        frosted,
        lw * 0.62,
        1.45,
        0,
      ),
    );
  }

  // Lever handles + roses on both faces; key escutcheon / cylinder below.
  const roseGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.01, 24).rotateX(
    Math.PI / 2,
  );
  const neckGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.05, 12).rotateX(
    Math.PI / 2,
  );
  const leverGeo = new RoundedBoxGeometry(0.13, 0.019, 0.02, 2, 0.008);
  const keyGeo = new THREE.CylinderGeometry(0.017, 0.017, 0.008, 20).rotateX(
    Math.PI / 2,
  );
  const hx = lw - 0.065,
    hy = kind === "security" ? 1.05 : 1.0;
  for (const s of [-1, 1]) {
    const z = (s * thick) / 2;
    hw(part(roseGeo, metal, hx, hy, z + s * 0.005));
    hw(part(neckGeo, metal, hx, hy, z + s * 0.03));
    hw(part(leverGeo, metal, hx - 0.056, hy, z + s * 0.058));
    hw(part(keyGeo, metal, hx, hy - 0.14, z + s * 0.004));
  }
  if (kind === "security")
    hw(
      part(
        new THREE.CylinderGeometry(0.008, 0.008, thick + 0.01, 12).rotateX(
          Math.PI / 2,
        ),
        metal,
        lw / 2,
        1.55,
        0,
      ),
    );

  // Hinge knuckles on the face the door opens toward.
  const zSide =
    Math.sign(open.x * Math.sin(rotY) + open.z * Math.cos(rotY)) || 1;
  const knuckle = new THREE.CylinderGeometry(0.008, 0.008, 0.11, 12);
  for (const y of [0.24, (y0 + lh) / 2 + 0.1, y0 + lh - 0.24])
    hw(part(knuckle, metal, -0.002, y, zSide * (thick / 2 + 0.002)));

  // Fade helpers: edge outline (visible only while faded) and the swing arc on the floor.
  const edgeMat = new THREE.LineBasicMaterial({
    color: 0x5d6670,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(lw, lh, thick)),
    edgeMat,
  );
  edges.position.copy(leaf.position);
  edges.renderOrder = 2;
  pivot.add(edges);
  const pts = [];
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * th;
    const v = closed
      .clone()
      .multiplyScalar(Math.cos(a))
      .add(open.clone().multiplyScalar(Math.sin(a)))
      .multiplyScalar(lw);
    pts.push(
      new THREE.Vector3(pivot.position.x + v.x, 0.016, pivot.position.z + v.z),
    );
  }
  const arcMat = new THREE.LineBasicMaterial({
    color: 0x3a4148,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const arc = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pts),
    arcMat,
  );
  leaves.add(pivot, arc);

  pivot.updateMatrixWorld(true);
  const center = leaf.getWorldPosition(new THREE.Vector3());
  mergeStatic(pivot); // one mesh for the leaf (+ panels), one for the hardware
  const parts = pivot.children.filter((o) => o.isMesh);
  const leafMesh = parts.find((o) => o.material === leafMat);
  const door = {
    pivot,
    leaf: leafMesh,
    hardware: parts.filter((o) => o !== leafMesh),
    mats,
    edgeMat,
    arcMat,
    center,
    op: 1,
    want: 1,
    applied: 1,
    kind,
  };
  leafMesh.userData.door = door;
  return door;
}

function setTransparent(d, on) {
  for (const m of d.mats) {
    if (m.transparent === on) continue;
    m.transparent = on;
    m.depthWrite = !on;
    m.needsUpdate = true;
  }
}

function applyFade(d) {
  const o = d.op;
  setTransparent(d, o < 0.999);
  for (const m of d.mats) m.opacity = m.userData.base * o;
  const t = THREE.MathUtils.clamp((1 - o) / (1 - DOOR_FADE), 0, 1);
  d.edgeMat.opacity = 0.6 * t;
  d.arcMat.opacity = 0.45 * t;
  d.applied = o;
}

// Fades a door leaf to ~18 % when the camera is close to it, when it blocks the view ray, or when it sits between the
// camera and the centre of the current / next room. Purely visual: colliders are never touched.
export class DoorFader {
  constructor(doors, roomCenterAt) {
    this.doors = doors;
    this.roomCenterAt = roomCenterAt;
    this.enabled = true;
    this.ray = new THREE.Raycaster();
    this.leaves = doors.map((d) => d.leaf);
    this.fwd = new THREE.Vector3();
    this.dir = new THREE.Vector3();
    this.frame = 0;
  }

  hit(origin, dir, far) {
    this.ray.set(origin, dir);
    this.ray.far = far;
    const h = this.ray.intersectObjects(this.leaves, false)[0];
    return h ? h.object.userData.door : null;
  }

  decide(camera, active) {
    for (const d of this.doors) d.want = 1;
    if (!this.enabled || !active) return;
    const cam = camera.position;
    camera.getWorldDirection(this.fwd);
    for (const d of this.doors)
      if (d.center.distanceTo(cam) < 1.7) d.want = DOOR_FADE;
    const viewHit = this.hit(cam, this.fwd, 6);
    if (viewHit) viewHit.want = DOOR_FADE;
    const here = this.roomCenterAt(cam.x, cam.z);
    const ahead = this.roomCenterAt(
      cam.x + this.fwd.x * 2.4,
      cam.z + this.fwd.z * 2.4,
    );
    for (const c of [here, ahead]) {
      if (!c) continue;
      this.dir.copy(c).sub(cam);
      const len = this.dir.length();
      if (len < 0.4) continue;
      const d = this.hit(cam, this.dir.divideScalar(len), len);
      if (d) d.want = DOOR_FADE;
    }
  }

  update(camera, dt, active) {
    if (this.frame++ % 3 === 0) this.decide(camera, active);
    const k = 1 - Math.exp(-dt * 9);
    for (const d of this.doors) {
      if (d.op === d.want && d.applied === d.op) continue;
      d.op += (d.want - d.op) * k;
      if (Math.abs(d.op - d.want) < 0.003) d.op = d.want;
      applyFade(d);
    }
  }

  // Compile the transparent program variants up front so the first fade does not hitch.
  async prewarm(renderer, scene, camera) {
    for (const d of this.doors) setTransparent(d, true);
    await renderer.compileAsync(scene, camera);
    for (const d of this.doors) setTransparent(d, false);
  }

  // Meshes to keep out of the ambient-occlusion G-buffer while they are see-through.
  faded() {
    const out = [];
    for (const d of this.doors)
      if (d.op < 0.98) out.push(d.leaf, ...d.hardware);
    return out;
  }
}
