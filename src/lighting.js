import * as THREE from "three";

// Artificial lighting. Every lamp in the model is a lightweight "fixture" record; a constant pool of real lights
// (so shader programs never recompile) is re-assigned to the fixtures that matter most for the current view.
// Fixture intensities are in candela (physically based, decay 2); apartment fixtures follow a dimmer level that
// rises toward Golden Hour / Evening, common-area fixtures are always on.
const POOL = { spot: 6, point: 3 };
const DOWN = new THREE.Vector3(0, -1, 0);

export class Lighting {
  constructor(scene) {
    this.fixtures = [];
    this.glows = [];
    this.level = 0;
    this.frame = 0;
    this.active = true;
    this.slots = [];
    for (const [type, n] of Object.entries(POOL)) {
      for (let i = 0; i < n; i++) {
        const light =
          type === "spot"
            ? new THREE.SpotLight(0xffdab0, 0, 7, 0.8, 0.6, 2)
            : new THREE.PointLight(0xffdab0, 0, 5, 2);
        light.castShadow = false;
        scene.add(light);
        if (light.target) scene.add(light.target);
        this.slots.push({ type, light, f: null, cur: 0 });
      }
    }
  }

  // f: { zone, room?, type: 'spot'|'point', pos: [x,y,z], dir?: [x,y,z], color, intensity, distance, angle, penumbra, always }
  add(f) {
    const fx = {
      type: "spot",
      color: 0xffdab0,
      distance: 7,
      angle: 0.8,
      penumbra: 0.65,
      always: false,
      ...f,
      pos: new THREE.Vector3(...f.pos),
    };
    fx.dir = f.dir ? new THREE.Vector3(...f.dir).normalize() : DOWN.clone();
    fx.colorObj = new THREE.Color(fx.color);
    if (fx.room === undefined && this.roomOf)
      fx.room = this.roomOf(fx.pos.x, fx.pos.z);
    this.fixtures.push(fx);
    return fx;
  }

  glow(material, base, always = false) {
    this.glows.push({ material, base, always });
    material.emissiveIntensity = always ? base : base * this.level;
    return material;
  }

  // Hide the whole pool when no fixture can be lit (daylight in the unit): shaders then skip the spot / point
  // light loops entirely. Both program variants are compiled up front, so toggling only swaps cached programs.
  setActive(on) {
    if (this.active === on) return;
    this.active = on;
    for (const s of this.slots) s.light.visible = on;
  }

  setLevel(level) {
    this.level = level;
    for (const g of this.glows)
      g.material.emissiveIntensity = g.base * (g.always ? 1 : level);
  }

  // zones: Set of active zone names; roomOf(x, z) -> room id for the camera (fixtures in other rooms rank lower).
  assign(cam, zones, roomOf) {
    const here = roomOf ? roomOf(cam.x, cam.z) : null;
    const lit = this.level > 0.002;
    for (const type of Object.keys(POOL)) {
      const slots = this.slots.filter((s) => s.type === type);
      const ranked = [];
      for (const f of this.fixtures) {
        if (
          f.type !== type ||
          !zones.has(f.zone) ||
          !(f.always || f.daylight || lit) ||
          (f.owner && !f.owner.visible)
        )
          continue;
        const d =
          f.pos.distanceTo(cam) + (f.room && here && f.room !== here ? 3.5 : 0);
        if (d < 14) ranked.push([d, f]);
      }
      ranked.sort((a, b) => a[0] - b[0]);
      const chosen = new Set(ranked.slice(0, slots.length).map((r) => r[1]));
      for (const s of slots) if (s.f && !chosen.has(s.f)) s.f = null;
      for (const s of slots) if (s.f) chosen.delete(s.f);
      for (const f of chosen) {
        const s = slots.find((x) => !x.f);
        if (!s) break;
        s.f = f;
        s.cur = 0;
        const l = s.light;
        l.position.copy(f.pos);
        l.color.copy(f.colorObj);
        l.distance = f.distance;
        if (type === "spot") {
          l.angle = f.angle;
          l.penumbra = f.penumbra;
          l.target.position.copy(f.pos).addScaledVector(f.dir, 2);
          l.target.updateMatrixWorld();
        }
      }
    }
  }

  update(cam, zones, roomOf, dt, force = false) {
    if (force || this.frame++ % 8 === 0) this.assign(cam, zones, roomOf);
    const k = force ? 1 : 1 - Math.exp(-dt * 7);
    for (const s of this.slots) {
      const want = s.f
        ? s.f.intensity *
          (s.f.always ? 1 : s.f.daylight ? Math.max(this.level, 1) : this.level)
        : 0;
      s.cur += (want - s.cur) * k;
      s.light.intensity = s.cur < 1e-3 ? 0 : s.cur;
    }
  }
}
