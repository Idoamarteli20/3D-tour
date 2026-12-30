import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Sky } from "three/addons/objects/Sky.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// Visual quality presets. All tiers keep ACES tone mapping, PBR maps, contact shadows and the door fade;
// Ultra adds the EffectComposer chain (GTAO ambient occlusion + bloom) and a 4K shadow map.
export const QUALITY = {
  draft: {
    pixelRatio: 1,
    shadowMap: 1024,
    shadowType: THREE.PCFShadowMap,
    glass: false,
    beams: false,
    post: false,
  },
  high: {
    pixelRatio: 1.5,
    shadowMap: 2048,
    shadowType: THREE.PCFSoftShadowMap,
    glass: true,
    beams: true,
    post: false,
  },
  ultra: {
    pixelRatio: 2,
    shadowMap: 4096,
    shadowType: THREE.PCFSoftShadowMap,
    glass: true,
    beams: true,
    post: true,
  },
};

// GTAO pass that also hides see-through objects (glass, faded doors, decals, sky) from its normal/depth G-buffer.
class SceneGTAOPass extends GTAOPass {
  overrideVisibility() {
    super.overrideVisibility();
    if (this.hidden) for (const o of this.hidden()) o.visible = false;
  }
}

export class Pipeline {
  constructor(renderer, scene, camera, sun) {
    Object.assign(this, { renderer, scene, camera, sun });
    this.composer = null;
    this.post = false;
    this.shadowDirty = true;
    this.scale = 1; // adaptive resolution multiplier (frame-rate stability)
    this.hidden = () => [];
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false; // static scene: re-render the shadow map only when the sun / zone changes
  }

  setQuality(name) {
    const q = QUALITY[name] || QUALITY.high;
    const r = this.renderer;
    this.q = q;
    this.scale = 1;
    r.setPixelRatio(Math.min(devicePixelRatio, q.pixelRatio));
    r.setSize(innerWidth, innerHeight);
    if (r.shadowMap.type !== q.shadowType) {
      r.shadowMap.type = q.shadowType;
      const seen = new Set();
      this.scene.traverse((o) => {
        for (const m of [].concat(o.material || []))
          if (!seen.has(m)) {
            seen.add(m);
            m.needsUpdate = true;
          }
      });
    }
    const s = this.sun.shadow;
    if (s.mapSize.x !== q.shadowMap) {
      s.mapSize.set(q.shadowMap, q.shadowMap);
      if (s.map) {
        s.map.dispose();
        s.map = null;
      }
    }
    this.post = q.post;
    if (q.post && !this.composer) this.buildComposer();
    this.resize();
    this.shadowDirty = true;
  }

  buildComposer() {
    const r = this.renderer,
      w = innerWidth,
      h = innerHeight;
    const target = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    const c = new EffectComposer(r, target);
    c.addPass(new RenderPass(this.scene, this.camera));
    const ao = new SceneGTAOPass(this.scene, this.camera, w, h);
    ao.hidden = () => this.hidden();
    ao.blendIntensity = 0.85;
    ao.updateGtaoMaterial({
      radius: 0.5,
      distanceExponent: 1.6,
      thickness: 1.2,
      scale: 1.15,
      samples: 16,
      distanceFallOff: 1,
      screenSpaceRadius: false,
    });
    ao.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 6,
      radiusExponent: 1,
      rings: 2,
      samples: 16,
    });
    c.addPass(ao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.45, 1.6);
    // Unroll the bloom blur loop: constant indices avoid D3D/ANGLE "potentially uninitialized" compiler warnings.
    for (const m of this.bloom.separableBlurMaterials) {
      const taps = Array.from(
        { length: m.defines.KERNEL_RADIUS - 1 },
        (_, k) => `{ float w = gaussianCoefficients[ ${k + 1} ];
        vec2 o = direction * invSize * ${k + 1}.0;
        diffuseSum += ( texture2D( colorTexture, vUv + o ).rgb + texture2D( colorTexture, vUv - o ).rgb ) * w;
        weightSum += 2.0 * w; }`,
      ).join("\n");
      m.fragmentShader = `#include <common>
        varying vec2 vUv;
        uniform sampler2D colorTexture;
        uniform vec2 invSize;
        uniform vec2 direction;
        uniform float gaussianCoefficients[ KERNEL_RADIUS ];
        void main() {
          float weightSum = gaussianCoefficients[ 0 ];
          vec3 diffuseSum = texture2D( colorTexture, vUv ).rgb * weightSum;
          ${taps}
          gl_FragColor = vec4( diffuseSum / weightSum, 1.0 );
        }`;
      m.needsUpdate = true;
    }
    c.addPass(this.bloom);
    c.addPass(new OutputPass());
    this.composer = c;
    this.ao = ao;
  }

  // Called once per second with the measured frame rate: trade resolution for a steady frame rate.
  adapt(fps) {
    let s = this.scale;
    if (fps < 30 && s > 0.7) s = Math.max(0.7, s - 0.1);
    else if (fps > 52 && s < 1) s = Math.min(1, s + 0.1);
    if (s === this.scale) return;
    this.scale = s;
    this.renderer.setPixelRatio(
      Math.min(devicePixelRatio, this.q.pixelRatio) * s,
    );
    this.resize();
  }

  resize() {
    const r = this.renderer;
    r.setSize(innerWidth, innerHeight);
    if (this.composer) {
      this.composer.setPixelRatio(r.getPixelRatio());
      this.composer.setSize(innerWidth, innerHeight);
    }
  }

  render() {
    if (this.shadowDirty) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowDirty = false;
    }
    if (this.post && this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}

// Fit the directional-light shadow frustum tightly around a world-space box (receivers); casters between the
// light and the box (e.g. the tower floors above the unit) stay inside the depth range.
const _corner = new THREE.Vector3(),
  _c = new THREE.Vector3();
export function fitShadow(light, box, dir, back = 160) {
  box.getCenter(_c);
  light.target.position.copy(_c);
  light.position.copy(_c).addScaledVector(dir, back);
  light.updateMatrixWorld();
  light.target.updateMatrixWorld();
  const cam = light.shadow.camera;
  cam.position.copy(light.position);
  cam.lookAt(_c);
  cam.updateMatrixWorld();
  const inv = cam.matrixWorldInverse;
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity,
    z0 = Infinity;
  for (let i = 0; i < 8; i++) {
    _corner
      .set(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      )
      .applyMatrix4(inv);
    x0 = Math.min(x0, _corner.x);
    x1 = Math.max(x1, _corner.x);
    y0 = Math.min(y0, _corner.y);
    y1 = Math.max(y1, _corner.y);
    z0 = Math.min(z0, _corner.z);
  }
  cam.left = x0;
  cam.right = x1;
  cam.bottom = y0;
  cam.top = y1;
  cam.near = 0.5;
  cam.far = -z0 + 2;
  cam.updateProjectionMatrix();
  return Math.max(x1 - x0, y1 - y0) / light.shadow.mapSize.x; // metres per shadow texel
}

// Physical sky (three.js Sky) with gain / night floor (balanced against the exposure), an optional sun disc and a
// darkened lower hemisphere (used when the sky is baked into an environment map).
export function createSky() {
  const sky = new Sky();
  sky.scale.setScalar(1000);
  sky.frustumCulled = false;
  const mat = sky.material;
  mat.uniforms.skyGain = { value: 1 };
  mat.uniforms.skyFloor = { value: new THREE.Color(0, 0, 0) };
  mat.uniforms.skyDisc = { value: 1 };
  mat.uniforms.skyGround = { value: 1 };
  mat.fragmentShader = mat.fragmentShader
    .replace(
      "uniform vec3 up;",
      "uniform vec3 up;\n\t\tuniform float skyGain;\n\t\tuniform vec3 skyFloor;\n\t\tuniform float skyDisc;\n\t\tuniform float skyGround;",
    )
    .replace(
      "L0 += ( vSunE * 19000.0 * Fex ) * sundisk;",
      "L0 += ( vSunE * 19000.0 * Fex ) * sundisk * skyDisc;",
    )
    .replace(
      "gl_FragColor = vec4( retColor, 1.0 );",
      "retColor *= mix( 1.0, skyGround, 1.0 - smoothstep( -0.15, 0.0, direction.y ) );\n\t\t\tgl_FragColor = vec4( retColor * skyGain + skyFloor, 1.0 );",
    );
  return sky;
}

// Image-based lighting that follows the time of day:
//  - room: a RoomEnvironment whose window panels are tinted by the sky colour / daylight and warmed by the lamps;
//  - sky:  the physical sky itself (for exterior surfaces and water reflections).
// Both are re-filtered through PMREM, debounced while the time slider moves.
export class DynamicEnvironment {
  constructor(renderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileCubemapShader();
    this.room = new RoomEnvironment();
    this.panels = [];
    this.room.traverse((o) => {
      if (o.isPointLight) this.main = o;
      else if (o.isMesh && o.material.isMeshBasicMaterial)
        this.panels.push({ mat: o.material, base: o.material.color.r });
      else if (o.isMesh && o.material.side === THREE.BackSide)
        o.material.color.setHex(0xf2ece3);
    });
    this.skyScene = new THREE.Scene();
    this.sky = createSky();
    this.sky.scale.setScalar(50);
    this.sky.material.uniforms.skyDisc.value = 0;
    this.sky.material.uniforms.skyGround.value = 0.3;
    this.skyScene.add(this.sky);
    this.warm = new THREE.Color(0xffd2a6);
    this.key = "";
    this.pending = null;
    this.last = -1e9;
    this.roomTarget = null;
    this.skyTarget = null;
  }

  // p: { sky: Color, day, lamp, skyUniforms: { name: value } }
  request(p) {
    const u = p.skyUniforms;
    const key = `${p.sky.getHexString()}|${p.day.toFixed(2)}|${p.lamp.toFixed(2)}|${u.sunPosition.toArray().map((v) => v.toFixed(2))}|${u.turbidity.toFixed(1)}`;
    if (key !== this.key) {
      this.pending = p;
      this.pendingKey = key;
    }
  }

  // Returns true when new environment textures were generated.
  update(now, force = false) {
    if (!this.pending || (!force && now - this.last < 160)) return false;
    const p = this.pending;
    this.pending = null;
    this.key = this.pendingKey;
    this.last = now;
    for (const { mat, base } of this.panels) {
      mat.color.copy(p.sky).multiplyScalar(base * (0.1 + 0.9 * p.day));
      mat.color.r += this.warm.r * base * 0.28 * p.lamp;
      mat.color.g += this.warm.g * base * 0.28 * p.lamp;
      mat.color.b += this.warm.b * base * 0.28 * p.lamp;
    }
    this.main.color.set(0xffffff).lerp(this.warm, p.lamp * (1 - p.day));
    this.main.intensity = 900 * (0.15 + 0.85 * Math.max(p.day, 0.55 * p.lamp));
    const su = this.sky.material.uniforms;
    for (const [k, v] of Object.entries(p.skyUniforms)) {
      if (v && v.isVector3) su[k].value.copy(v);
      else if (v && v.isColor) su[k].value.copy(v);
      else su[k].value = v;
    }
    const room = this.pmrem.fromScene(this.room, 0.04);
    const sky = this.pmrem.fromScene(this.skyScene, 0.02);
    if (this.roomTarget) this.roomTarget.dispose();
    if (this.skyTarget) this.skyTarget.dispose();
    this.roomTarget = room;
    this.skyTarget = sky;
    return true;
  }
}
