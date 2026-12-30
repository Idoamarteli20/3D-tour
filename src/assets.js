import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Optional high-fidelity assets. public/models/manifest.json maps furniture slot ids (see furniture.js) to .glb /
// .gltf files; each model is scaled into the procedural piece's footprint and replaces it. A missing manifest, an
// empty entry or a file that fails to load keeps the procedural fallback.
export async function applyModelOverrides(slots, base = "./public/models/") {
  let manifest;
  try {
    const res = await fetch(base + "manifest.json", { cache: "no-cache" });
    if (!res.ok) return [];
    manifest = await res.json();
  } catch {
    return [];
  }
  const entries = Object.entries(manifest.models || {}).filter(
    ([id, e]) => slots[id] && e && e.file,
  );
  if (!entries.length) return [];
  const loader = new GLTFLoader();
  const root = new URL(base, location.href);
  const applied = [];
  await Promise.all(
    entries.map(async ([id, e]) => {
      try {
        const gltf = await loader.loadAsync(new URL(e.file, root).href);
        replace(slots[id], gltf.scene, e);
        applied.push(id);
      } catch (err) {
        console.warn(
          `[models] ${id}: "${e.file}" could not be loaded; keeping the procedural model.`,
          err?.message || err,
        );
      }
    }),
  );
  return applied;
}

function replace(slot, model, e) {
  const fallback = slot.model;
  // Footprint of the procedural piece in its own (unrotated) frame.
  const pos = fallback.position.clone(),
    rotY = fallback.rotation.y;
  fallback.position.set(0, 0, 0);
  fallback.rotation.set(0, 0, 0);
  fallback.updateMatrixWorld(true);
  const target = new THREE.Box3().setFromObject(fallback);
  fallback.position.copy(pos);
  fallback.rotation.y = rotY;
  fallback.updateMatrixWorld(true);

  model.rotation.set(0, THREE.MathUtils.degToRad(e.rotateY || 0), 0);
  model.updateMatrixWorld(true);
  const src = new THREE.Box3().setFromObject(model);
  const ts = target.getSize(new THREE.Vector3()),
    ss = src.getSize(new THREE.Vector3());
  const fit = e.fit || "footprint";
  const s =
    e.scale ||
    (fit === "height"
      ? ts.y / ss.y
      : fit === "none"
        ? 1
        : Math.min(ts.x / ss.x, ts.z / ss.z));
  model.scale.setScalar(s);
  model.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(model);
  const c = b.getCenter(new THREE.Vector3()),
    tc = target.getCenter(new THREE.Vector3());
  model.position.set(tc.x - c.x, target.min.y - b.min.y, tc.z - c.z);
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.userData.keep = true;
  });
  const pivot = new THREE.Group();
  pivot.position.copy(pos);
  pivot.rotation.y = rotY;
  pivot.add(model);
  slot.parent.add(pivot);
  fallback.removeFromParent();
  slot.model = pivot;
}
