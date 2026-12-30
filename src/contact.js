import * as THREE from "three";

// Procedural contact shadows: soft rounded-rectangle decals under furniture / cabinets (signed-distance falloff) and
// thin ambient-occlusion strips along wall-floor junctions. Two instanced draw calls for the whole apartment.
const RECT_VS = /* glsl */ `
attribute vec4 aRect;            // half width, half depth, blur, opacity
varying vec2 vP;
varying vec4 vR;
void main() {
  vR = aRect;
  vP = ( uv - 0.5 ) * 2.0 * ( aRect.xy + aRect.z );
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
}`;
const RECT_FS = /* glsl */ `
varying vec2 vP;
varying vec4 vR;
void main() {
  vec2 q = abs( vP ) - vR.xy;
  float d = length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 );
  float a = 1.0 - smoothstep( -vR.z * 0.5, vR.z, d );
  gl_FragColor = vec4( 0.0, 0.0, 0.0, a * a * vR.w );
}`;
const EDGE_VS = /* glsl */ `
attribute vec2 aEdge;            // length, opacity
varying vec2 vUv;
varying vec2 vE;
void main() {
  vUv = uv; vE = aEdge;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
}`;
const EDGE_FS = /* glsl */ `
varying vec2 vUv;
varying vec2 vE;
void main() {
  float along = min( vUv.x, 1.0 - vUv.x ) * vE.x;
  float a = pow( 1.0 - vUv.y, 2.4 ) * smoothstep( 0.0, 0.06, along );
  gl_FragColor = vec4( 0.0, 0.0, 0.0, a * vE.y );
}`;

const decalMat = (vs, fs) =>
  new THREE.ShaderMaterial({
    vertexShader: vs,
    fragmentShader: fs,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });

export class Contact {
  constructor() {
    this.rects = [];
    this.edges = [];
  }

  // Axis-aligned footprint [x0, x1] x [z0, z1] on the floor at height y (world units).
  rect(x0, x1, z0, z1, { y = 0.016, blur = 0.07, opacity = 0.42 } = {}) {
    this.rects.push({ x0, x1, z0, z1, y, blur, opacity });
  }

  // Strip along a wall face from (ax, az) to (bx, bz); (nx, nz) points into the room.
  edge(
    ax,
    az,
    bx,
    bz,
    nx,
    nz,
    { y = 0.015, width = 0.14, opacity = 0.2 } = {},
  ) {
    this.edges.push({ ax, az, bx, bz, nx, nz, y, width, opacity });
  }

  build() {
    const g = new THREE.Group();
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      s = new THREE.Vector3(),
      p = new THREE.Vector3();
    const Y = new THREE.Vector3(0, 1, 0);
    if (this.rects.length) {
      const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      const attr = new Float32Array(this.rects.length * 4);
      const im = new THREE.InstancedMesh(
        geo,
        decalMat(RECT_VS, RECT_FS),
        this.rects.length,
      );
      this.rects.forEach((r, i) => {
        const hw = (r.x1 - r.x0) / 2,
          hd = (r.z1 - r.z0) / 2;
        p.set((r.x0 + r.x1) / 2, r.y, (r.z0 + r.z1) / 2);
        s.set(2 * (hw + r.blur), 1, 2 * (hd + r.blur));
        im.setMatrixAt(i, m.compose(p, q.identity(), s));
        attr.set([hw, hd, r.blur, r.opacity], i * 4);
      });
      geo.setAttribute("aRect", new THREE.InstancedBufferAttribute(attr, 4));
      im.frustumCulled = false;
      im.renderOrder = -1;
      g.add(im);
    }
    if (this.edges.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(
          [-0.5, 0, 0, 0.5, 0, 0, 0.5, 0, 1, -0.5, 0, 1],
          3,
        ),
      );
      geo.setAttribute(
        "uv",
        new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2),
      );
      geo.setIndex([0, 2, 1, 0, 3, 2]);
      const attr = new Float32Array(this.edges.length * 2);
      const im = new THREE.InstancedMesh(
        geo,
        decalMat(EDGE_VS, EDGE_FS),
        this.edges.length,
      );
      this.edges.forEach((e, i) => {
        const len = Math.hypot(e.bx - e.ax, e.bz - e.az);
        p.set((e.ax + e.bx) / 2, e.y, (e.az + e.bz) / 2);
        q.setFromAxisAngle(Y, Math.atan2(e.nx, e.nz));
        s.set(len, 1, e.width);
        im.setMatrixAt(i, m.compose(p, q, s));
        attr.set([len, e.opacity], i * 2);
      });
      geo.setAttribute("aEdge", new THREE.InstancedBufferAttribute(attr, 2));
      im.frustumCulled = false;
      im.renderOrder = -1;
      g.add(im);
    }
    return g;
  }
}
