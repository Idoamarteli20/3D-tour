import * as THREE from "three";

// Sun shafts through the apartment glazing: an additive light volume per opening (from the inner glass plane along
// the sun direction, clipped to the room), a warm bounce light from the sunlit floor patch of the living room, and
// shadowed sky-fill spots behind the main windows so daylight falls off from the glazing into the room depth.
const VS = /* glsl */ `
attribute float aT;
varying float vT;
varying vec3 vN;
varying vec3 vV;
void main() {
  vT = aT;
  vec4 mv = modelViewMatrix * vec4( position, 1.0 );
  vN = normalize( normalMatrix * normal );
  vV = normalize( -mv.xyz );
  gl_Position = projectionMatrix * mv;
}`;
const FS = /* glsl */ `
uniform vec3 uColor;
uniform float uStrength;
varying float vT;
varying vec3 vN;
varying vec3 vV;
void main() {
  float edge = 1.0 - abs( dot( normalize( vN ), normalize( vV ) ) );
  float a = uStrength * pow( 1.0 - vT, 1.3 ) * ( 0.3 + 0.7 * edge ) * smoothstep( 0.0, 0.08, vT + 0.02 );
  gl_FragColor = vec4( uColor * a, 1.0 );
}`;

// openings: [{ corners: [[x,y,z] x4] (inner glass rectangle, CCW), normal: [x,y,z] (outward), room: [x0,x1,z0,z1] }]
export class SunFX {
  constructor(scene, openings) {
    this.group = new THREE.Group();
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS,
      fragmentShader: FS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(1, 0.9, 0.75) },
        uStrength: { value: 0 },
      },
    });
    this.items = openings.map((o) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        "position",
        new THREE.BufferAttribute(new Float32Array(16 * 3), 3),
      );
      geo.setAttribute(
        "normal",
        new THREE.BufferAttribute(new Float32Array(16 * 3), 3),
      );
      const t = new Float32Array(16);
      for (let i = 0; i < 4; i++) {
        t[i * 4] = 0;
        t[i * 4 + 1] = 0;
        t[i * 4 + 2] = 1;
        t[i * 4 + 3] = 1;
      }
      geo.setAttribute("aT", new THREE.BufferAttribute(t, 1));
      const idx = [];
      for (let i = 0; i < 4; i++) {
        const b = i * 4;
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, this.mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
      return {
        ...o,
        P: o.corners.map((c) => new THREE.Vector3(...c)),
        n: new THREE.Vector3(...o.normal),
        mesh,
      };
    });
    this.bounce = new THREE.PointLight(0xffc999, 0, 6, 2);
    this.bounce.position.set(7.3, 0.5, 3.5);
    scene.add(this.group, this.bounce);
    this.fills = openings
      .filter((o) => o.fill)
      .map((o) => {
        const P = o.corners.map((c) => new THREE.Vector3(...c));
        const C = P.reduce(
          (a, b) => a.add(b),
          new THREE.Vector3(),
        ).multiplyScalar(0.25);
        const n = new THREE.Vector3(...o.normal);
        const w = P[0].distanceTo(P[1]),
          h = P[1].distanceTo(P[2]);
        const light = new THREE.SpotLight(
          0xdfe9f5,
          0,
          12,
          Math.min(1.25, Math.atan(Math.hypot(w, h) / 2 / 2.4) + 0.35),
          1,
          1.5,
        );
        light.position
          .copy(C)
          .addScaledVector(n, 2.4)
          .add(new THREE.Vector3(0, 0.7, 0));
        light.target.position
          .copy(C)
          .addScaledVector(n, -2.5)
          .add(new THREE.Vector3(0, -1.0, 0));
        light.castShadow = true;
        light.shadow.mapSize.set(1024, 1024);
        light.shadow.bias = -0.0003;
        light.shadow.normalBias = 0.03;
        light.shadow.camera.near = 0.5;
        light.shadow.camera.far = 14;
        scene.add(light, light.target);
        return { light, area: w * h };
      });
    this.enabled = true;
  }

  // Sky-fill intensity follows the daylight level; colour follows the sky tint.
  sky(tint, day, active) {
    for (const f of this.fills) {
      f.light.color.copy(tint).lerp(new THREE.Color(1, 1, 1), 0.45);
      f.light.intensity = active ? 0.95 * f.area * day : 0;
    }
  }

  // dir: unit vector toward the sun (apartment frame); intensity: sun light intensity; color: sun colour.
  update(dir, intensity, color, active) {
    const on = this.enabled && active && intensity > 0.05 && dir.y > 0.02;
    this.mat.uniforms.uColor.value.copy(color);
    this.mat.uniforms.uStrength.value = 0.022 * intensity;
    let bounce = 0;
    const travel = dir.clone().negate();
    for (const it of this.items) {
      const facing = it.n.dot(dir);
      it.mesh.visible = on && facing > 0.05;
      if (!it.mesh.visible) continue;
      const [x0, x1, z0, z1] = it.room;
      const Q = it.P.map((p) => {
        let t = p.y / Math.max(dir.y, 1e-3); // reach the floor
        if (travel.x > 1e-4) t = Math.min(t, (x1 - p.x) / travel.x);
        if (travel.x < -1e-4) t = Math.min(t, (x0 - p.x) / travel.x);
        if (travel.z > 1e-4) t = Math.min(t, (z1 - p.z) / travel.z);
        if (travel.z < -1e-4) t = Math.min(t, (z0 - p.z) / travel.z);
        return p.clone().addScaledVector(travel, Math.max(0, Math.min(t, 7)));
      });
      const pos = it.mesh.geometry.attributes.position,
        nor = it.mesh.geometry.attributes.normal;
      const a = new THREE.Vector3(),
        b = new THREE.Vector3(),
        n = new THREE.Vector3();
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4,
          base = i * 4;
        const quad = [it.P[i], it.P[j], Q[j], Q[i]];
        a.subVectors(quad[1], quad[0]);
        b.subVectors(quad[3], quad[0]);
        n.crossVectors(a, b);
        if (n.lengthSq() < 1e-10) n.copy(it.n);
        else n.normalize();
        quad.forEach((v, k) => {
          pos.setXYZ(base + k, v.x, v.y, v.z);
          nor.setXYZ(base + k, n.x, n.y, n.z);
        });
      }
      pos.needsUpdate = true;
      nor.needsUpdate = true;
      if (it.bounce) {
        const c = new THREE.Vector3();
        let floorHits = 0;
        Q.forEach((q) => {
          c.add(q);
          if (q.y < 0.05) floorHits++;
        });
        c.multiplyScalar(0.25);
        this.bounce.position.set(c.x, 0.45, c.z);
        bounce = intensity * facing * (0.35 + (0.65 * floorHits) / 4);
      }
    }
    this.bounce.color.copy(color).lerp(new THREE.Color(0xe9cdb0), 0.5);
    this.bounce.intensity = on ? 1.4 * bounce : 0;
  }
}
