import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const RADIUS = 0.22;

export class Navigator {
  constructor(camera, dom) {
    this.camera = camera;
    this.dom = dom;
    this.yaw = 0; this.pitch = 0;
    this.keys = new Set();
    this.mode = 'walk';
    this.dragging = false;
    this.colliders = [];
    this.orbit = new OrbitControls(camera, dom);
    this.orbit.enableDamping = true;
    this.orbit.enabled = false;
    this.orbit.maxPolarAngle = Math.PI * 0.49;

    const isTyping = (e) => e.target instanceof HTMLInputElement;
    addEventListener('keydown', (e) => { if (!isTyping(e)) this.keys.add(e.code); });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    dom.addEventListener('mousedown', () => { if (this.mode === 'walk') this.dragging = true; });
    addEventListener('mouseup', () => { this.dragging = false; });
    dom.addEventListener('dblclick', () => { if (this.mode === 'walk') dom.requestPointerLock?.(); });
    addEventListener('mousemove', (e) => {
      if (this.mode !== 'walk') return;
      if (document.pointerLockElement !== dom && !this.dragging) return;
      this.yaw -= e.movementX * 0.0025;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * 0.0025, -1.3, 1.3);
    });
    dom.addEventListener('touchstart', (e) => { this.lastTouch = e.touches[0]; }, { passive: true });
    dom.addEventListener('touchmove', (e) => {
      if (this.mode !== 'walk' || !this.lastTouch) return;
      const t = e.touches[0];
      this.yaw -= (t.clientX - this.lastTouch.clientX) * 0.004;
      this.pitch = THREE.MathUtils.clamp(this.pitch - (t.clientY - this.lastTouch.clientY) * 0.004, -1.3, 1.3);
      this.lastTouch = t;
    }, { passive: true });
  }

  setWalk(pos, look) {
    this.mode = 'walk';
    this.route = null;
    this.orbit.enabled = false;
    this.camera.position.set(...pos);
    const d = new THREE.Vector3(...look).sub(this.camera.position);
    this.yaw = Math.atan2(-d.x, -d.z);
    this.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    this.applyLook();
  }

  setOrbit(pos, target, { minDistance = 2, maxDistance = 400 } = {}) {
    this.mode = 'orbit';
    if (document.pointerLockElement) document.exitPointerLock();
    this.camera.position.set(...pos);
    this.orbit.target.set(...target);
    this.orbit.minDistance = minDistance;
    this.orbit.maxDistance = maxDistance;
    this.orbit.enabled = true;
    this.orbit.update();
  }

  applyLook() {
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  // Auto-walk along a polyline of world points (speed in m/s); any movement key takes over.
  playRoute(points, speed = 4, onEnd) {
    this.route = { points, i: 1, speed, onEnd };
    this.camera.position.copy(points[0]);
  }

  stepRoute(dt) {
    const r = this.route, p = this.camera.position;
    let left = r.speed * dt;
    while (left > 0 && r.i < r.points.length) {
      const target = r.points[r.i];
      const d = p.distanceTo(target);
      if (d <= left) { p.copy(target); left -= d; r.i++; }
      else { p.lerp(target, left / d); left = 0; }
    }
    const next = r.points[Math.min(r.i, r.points.length - 1)];
    const dx = next.x - p.x, dz = next.z - p.z;
    if (Math.hypot(dx, dz) > 0.05) {
      const want = Math.atan2(-dx, -dz);
      let diff = want - this.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.yaw += diff * Math.min(1, dt * 4);
      this.pitch *= 1 - Math.min(1, dt * 3);
    }
    if (r.i >= r.points.length) { this.route = null; r.onEnd?.(); }
  }

  blocked(x, z) {
    for (const c of this.colliders) {
      if (x > c.x0 - RADIUS && x < c.x1 + RADIUS && z > c.z0 - RADIUS && z < c.z1 + RADIUS) return true;
    }
    return false;
  }

  update(dt) {
    if (this.mode === 'orbit') { this.orbit.update(); return; }
    const k = this.keys;
    if (this.route) {
      const moving = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown'].some(c => k.has(c));
      if (moving) this.route = null;
      else { this.stepRoute(dt); this.applyLook(); return; }
    }
    const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const strafe = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0);
    this.yaw += turn * 1.8 * dt;
    if (fwd || strafe) {
      const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? 3.6 : 1.8) * dt;
      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      let dx = (-sin * fwd + cos * strafe), dz = (-cos * fwd - sin * strafe);
      const len = Math.hypot(dx, dz); dx = (dx / len) * speed; dz = (dz / len) * speed;
      const p = this.camera.position;
      if (!this.blocked(p.x + dx, p.z)) p.x += dx;
      if (!this.blocked(p.x, p.z + dz)) p.z += dz;
    }
    this.applyLook();
  }
}
