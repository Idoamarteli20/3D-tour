import * as THREE from "three";
import { M } from "./util.js";

// Procedural PBR texture sets (albedo / roughness / normal / mask) baked per pixel on the CPU, plus the
// material library. Architectural surfaces use world-space UVs so textures keep real-world scale on any box.

const textures = [];
let maxAnisotropy = 8;
export const MAT = {};

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

function hash2(x, y, s) {
  let h =
    (Math.imul(x, 374761393) +
      Math.imul(y, 668265263) +
      Math.imul(s, 1442695041)) |
    0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// Tileable value noise with integer lattice periods px, py.
function vnoise(x, y, px, py, s) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    xf = x - xi,
    yf = y - yi;
  const x0 = ((xi % px) + px) % px,
    y0 = ((yi % py) + py) % py,
    x1 = (x0 + 1) % px,
    y1 = (y0 + 1) % py;
  const sx = xf * xf * (3 - 2 * xf),
    sy = yf * yf * (3 - 2 * yf);
  const a = hash2(x0, y0, s),
    b = hash2(x1, y0, s),
    c = hash2(x0, y1, s),
    d = hash2(x1, y1, s);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
// Fractal noise over u, v in [0, 1); fx, fy integer base frequencies keep it seamless.
function fbm(u, v, fx, fy, oct, s) {
  let amp = 1,
    sum = 0,
    norm = 0;
  for (let o = 0; o < oct; o++) {
    sum += amp * vnoise(u * fx, v * fy, fx, fy, s + o * 31);
    norm += amp;
    amp *= 0.5;
    fx *= 2;
    fy *= 2;
  }
  return sum / norm;
}

function toTexture(data, w, h, srgb) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d").putImageData(new ImageData(data, w, h), 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAnisotropy;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  textures.push(t);
  return t;
}

// Tangent-space normal map from a wrapping height field (canvas rows run opposite to v).
function heightToNormal(H, w, h, strength) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const yu = ((y - 1 + h) % h) * w,
      yd = ((y + 1) % h) * w,
      yc = y * w;
    for (let x = 0; x < w; x++) {
      const xl = (x - 1 + w) % w,
        xr = (x + 1) % w;
      let nx = (H[yc + xl] - H[yc + xr]) * strength,
        ny = (H[yd + x] - H[yu + x]) * strength,
        nz = 1;
      const l = 1 / Math.hypot(nx, ny, nz);
      nx *= l;
      ny *= l;
      nz *= l;
      const j = (yc + x) * 4;
      out[j] = (nx * 0.5 + 0.5) * 255;
      out[j + 1] = (ny * 0.5 + 0.5) * 255;
      out[j + 2] = (nz * 0.5 + 0.5) * 255;
      out[j + 3] = 255;
    }
  }
  return out;
}

// fn(u, v, o) writes o.r/g/b (sRGB 0..1), o.h (height), o.ro (roughness), o.m (mask).
function bake(w, h, fn, { normal = 0, rough = false, mask = false } = {}) {
  const col = new Uint8ClampedArray(w * h * 4);
  const H = normal ? new Float32Array(w * h) : null;
  const R = rough ? new Uint8ClampedArray(w * h * 4) : null;
  const K = mask ? new Uint8ClampedArray(w * h * 4) : null;
  const o = { r: 1, g: 1, b: 1, h: 0, ro: 1, m: 0 };
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      fn((x + 0.5) / w, v, o);
      const i = y * w + x,
        j = i * 4;
      col[j] = o.r * 255;
      col[j + 1] = o.g * 255;
      col[j + 2] = o.b * 255;
      col[j + 3] = 255;
      if (H) H[i] = o.h;
      if (R) {
        R[j] = R[j + 1] = R[j + 2] = o.ro * 255;
        R[j + 3] = 255;
      }
      if (K) {
        K[j] = K[j + 1] = K[j + 2] = o.m * 255;
        K[j + 3] = 255;
      }
    }
  }
  const set = { map: toTexture(col, w, h, true) };
  if (H)
    set.normalMap = toTexture(heightToNormal(H, w, h, normal), w, h, false);
  if (R) set.roughnessMap = toTexture(R, w, h, false);
  if (K) set.maskMap = toTexture(K, w, h, false);
  return set;
}

const rgb = (hex) => [
  ((hex >> 16) & 255) / 255,
  ((hex >> 8) & 255) / 255,
  (hex & 255) / 255,
];
function setCol(o, c, k = 1) {
  o.r = c[0] * k;
  o.g = c[1] * k;
  o.b = c[2] * k;
}

// Grid of tiles: returns { id, e } where e = distance (tile-local 0..0.5) to the nearest joint.
function tileCell(u, v, nx, ny, rowShift = 0) {
  const ty = Math.floor(v * ny),
    shift = (ty % 2) * rowShift;
  const tu = u * nx + shift,
    tx = Math.floor(tu);
  const fx = tu - tx,
    fy = v * ny - ty;
  return {
    id: (((tx % nx) + nx) % nx) + ty * nx,
    fx,
    fy,
    ex: Math.min(fx, 1 - fx),
    ey: Math.min(fy, 1 - fy),
  };
}

// ---------------------------------------------------------------- texture sets
function porcelainSet() {
  // 60x60 porcelain, 2x2 tiles over 1.2 m, 2 mm joints
  const base = rgb(0xe8e3db),
    grout = rgb(0xc9c2b7);
  return bake(
    1024,
    1024,
    (u, v, o) => {
      const c = tileCell(u, v, 2, 2);
      const e = Math.min(c.ex, c.ey),
        joint = 0.0017;
      const tone = 1 + (hash2(c.id, 7, 3) - 0.5) * 0.035;
      const cloud = fbm(u, v, 5, 5, 4, 11) - 0.5;
      const vein = Math.pow(
        1 -
          Math.abs(
            Math.sin(
              (u * 3 + v * 1.3 + fbm(u, v, 3, 3, 3, 5) * 2.2 + c.id) * Math.PI,
            ),
          ),
        18,
      );
      const speck =
        hash2(Math.floor(u * 1024), Math.floor(v * 1024), 9) > 0.9965
          ? -0.06
          : 0;
      const k = tone * (1 + cloud * 0.05 - vein * 0.05 + speck);
      const bevel = sstep(joint, joint * 2.6, e);
      if (e < joint) {
        setCol(o, grout);
        o.ro = 0.9;
        o.h = 0;
        return;
      }
      setCol(o, base, k);
      o.ro = 0.26 + (fbm(u, v, 8, 8, 3, 21) - 0.5) * 0.12 + (1 - bevel) * 0.2;
      o.h = 0.35 + 0.65 * bevel + cloud * 0.02;
    },
    { normal: 3, rough: true },
  );
}

function wetTileSet(baseHex, groutHex, tiles, size, roughBase, seed) {
  // matte R10 floor tile
  const base = rgb(baseHex),
    grout = rgb(groutHex);
  return bake(
    size,
    size,
    (u, v, o) => {
      const c = tileCell(u, v, tiles, tiles);
      const e = Math.min(c.ex, c.ey),
        joint = 0.0045;
      if (e < joint) {
        setCol(o, grout, 1 + (fbm(u, v, 40, 40, 2, seed) - 0.5) * 0.1);
        o.ro = 0.95;
        o.h = 0;
        return;
      }
      const tone = 1 + (hash2(c.id, 3, seed) - 0.5) * 0.05;
      const mottle = fbm(u + c.id * 0.13, v, 8, 8, 4, seed + 5) - 0.5;
      const fine = fbm(u, v, 96, 96, 2, seed + 9) - 0.5;
      const speck =
        hash2(Math.floor(u * size), Math.floor(v * size), seed) > 0.992
          ? -0.08
          : 0;
      setCol(o, base, tone * (1 + mottle * 0.09 + fine * 0.04 + speck));
      o.ro = roughBase + fine * 0.08;
      o.h = 0.4 + 0.6 * sstep(joint, joint * 2.4, e) + fine * 0.12;
    },
    { normal: 4, rough: true },
  );
}

function plankSet() {
  // wood-look outdoor plank tile 20x120, staggered thirds, 3 mm joints
  const base = rgb(0xc4a98a),
    grout = rgb(0x8f7f6d);
  return bake(
    1024,
    512,
    (u, v, o) => {
      const row = Math.floor(v * 3),
        fy = v * 3 - row;
      const pu = (((u - row / 3) % 1) + 1) % 1,
        plank = Math.floor(u - row / 3 + 1) + row * 7;
      const eEnd = Math.min(pu, 1 - pu),
        eSide = Math.min(fy, 1 - fy);
      if (eEnd < 0.0013 || eSide < 0.0075) {
        setCol(o, grout);
        o.ro = 0.95;
        o.h = 0;
        return;
      }
      const tone = 1 + (hash2(plank, row, 41) - 0.5) * 0.12;
      const grain = fbm(u, v, 3, 60, 4, 43 + row);
      const rings =
        Math.sin((v * 3 * 7 + fbm(u, v, 4, 6, 3, 47) * 4) * Math.PI * 2) * 0.5 +
        0.5;
      const slip = fbm(u, v, 192, 96, 2, 53) - 0.5;
      setCol(o, base, tone * (0.9 + grain * 0.16 + rings * 0.05));
      o.r *= 1.01;
      o.b *= 0.98;
      o.ro = 0.8 + slip * 0.1;
      const bev = Math.min(
        sstep(0.0013, 0.004, eEnd),
        sstep(0.0075, 0.02, eSide),
      );
      o.h = 0.3 + 0.7 * bev + (grain - 0.5) * 0.25 + slip * 0.18;
    },
    { normal: 3.5, rough: true },
  );
}

function concreteSet(hex, seed) {
  const base = rgb(hex);
  return bake(
    512,
    512,
    (u, v, o) => {
      const n = fbm(u, v, 4, 4, 5, seed) - 0.5,
        p = fbm(u, v, 64, 64, 2, seed + 3) - 0.5;
      setCol(o, base, 1 + n * 0.16 + p * 0.05);
      o.ro = 0.88 + p * 0.1;
      o.h = 0.5 + p * 0.4 + n * 0.2;
    },
    { normal: 2, rough: true },
  );
}

function plasterSet(hex, seed, stipple = 0.9) {
  // micro-stipple paint over plaster
  const base = rgb(hex);
  return bake(
    512,
    512,
    (u, v, o) => {
      const broad = fbm(u, v, 4, 4, 3, seed) - 0.5,
        st = fbm(u, v, 96, 96, 3, seed + 7) - 0.5;
      setCol(o, base, 1 + broad * 0.014 + st * 0.01);
      o.ro = 0.9 + st * 0.06;
      o.h = 0.5 + st * stipple;
    },
    { normal: 1.6, rough: true },
  );
}

function quartzSet() {
  // light cool-white quartz, ~0.5 % micro-specks, polished
  const base = rgb(0xe4e7e5);
  return bake(
    512,
    512,
    (u, v, o) => {
      const x = Math.floor(u * 512),
        y = Math.floor(v * 512);
      const grain = (hash2(x, y, 61) - 0.5) * 0.028,
        cloud = fbm(u, v, 6, 6, 3, 63) - 0.5;
      const h = hash2(x, y, 67);
      const k =
        1 +
        grain +
        cloud * 0.012 +
        (h < 0.005 ? -0.28 - hash2(x, y, 71) * 0.2 : h > 0.998 ? 0.05 : 0);
      setCol(o, base, k);
      o.ro = 0.2 + cloud * 0.06;
    },
    { rough: true },
  );
}

function lacquerSet(hex) {
  // matte off-white lacquer with faint orange peel
  const base = rgb(hex);
  return bake(
    256,
    256,
    (u, v, o) => {
      const peel = fbm(u, v, 24, 24, 3, 81) - 0.5,
        grain = fbm(u, v, 128, 128, 1, 83) - 0.5;
      setCol(o, base, 1 + peel * 0.008 + grain * 0.006);
      o.ro = 0.54 + peel * 0.06;
      o.h = 0.5 + peel * 0.5;
    },
    { normal: 0.5, rough: true },
  );
}

function marbleSet() {
  // glossy marble-look 30/60, running bond over 1.2 x 0.6 m, 2 mm joints
  const base = rgb(0xf3f3f1),
    veinC = rgb(0x9aa1a8),
    warm = rgb(0xcdc3b6);
  return bake(
    1024,
    512,
    (u, v, o) => {
      const c = tileCell(u, v, 2, 2, 0.5);
      const jx = 0.0017,
        jy = 0.0033;
      if (c.ex < jx || c.ey < jy) {
        setCol(o, rgb(0xdedcd8));
        o.ro = 0.85;
        o.m = 0;
        o.h = 0;
        return;
      }
      // Domain-warped diagonal veins (integer slopes keep the texture seamless), cut per tile like real slabs.
      const w1 = fbm(u, v, 2, 1, 4, 91) - 0.5,
        w2 = fbm(u, v, 4, 2, 3, 93) - 0.5,
        off = hash2(c.id, 5, 91) * 9.7;
      const t = 3 * u - 2 * v + w1 * 1.1 + w2 * 0.3 + off;
      const d = Math.abs(t - Math.round(t));
      const along = sstep(0.38, 0.72, fbm(u, v, 3, 2, 3, 95));
      const core = Math.exp(-((d / 0.007) ** 2)) * along,
        halo = Math.exp(-((d / 0.06) ** 2)) * along;
      const t2 = 7 * u + 3 * v + w2 * 1.6 + off * 1.7,
        d2 = Math.abs(t2 - Math.round(t2));
      const fine =
        Math.exp(-((d2 / 0.0035) ** 2)) *
        sstep(0.55, 0.8, fbm(u, v, 6, 3, 2, 97));
      const cloud = fbm(u, v, 8, 4, 4, 99) - 0.5;
      const a = clamp01(core * 0.5 + halo * 0.12 + fine * 0.22),
        a2 = clamp01(halo * 0.2 + cloud * 0.25);
      o.r = mix(mix(base[0] * (1 + cloud * 0.02), warm[0], a2), veinC[0], a);
      o.g = mix(mix(base[1] * (1 + cloud * 0.02), warm[1], a2), veinC[1], a);
      o.b = mix(mix(base[2] * (1 + cloud * 0.02), warm[2], a2), veinC[2], a);
      o.ro = 0.07 + cloud * 0.03;
      o.m = 1;
      o.h =
        0.3 +
        0.7 * Math.min(sstep(jx, jx * 2.5, c.ex), sstep(jy, jy * 2.5, c.ey));
    },
    { normal: 2.5, rough: true, mask: true },
  );
}

function oakSet() {
  // oak veneer, grain along u
  const base = rgb(0xc8a477);
  return bake(
    512,
    512,
    (u, v, o) => {
      const g = fbm(u, v, 2, 40, 4, 101);
      const fig =
        Math.sin((v * 22 + fbm(u, v, 3, 5, 3, 103) * 5) * Math.PI * 2) * 0.5 +
        0.5;
      const pores =
        hash2(Math.floor(u * 512), Math.floor(v * 256), 107) > 0.97 ? -0.05 : 0;
      setCol(o, base, 0.86 + g * 0.2 + fig * 0.06 + pores);
      o.ro = 0.5 + (g - 0.5) * 0.12;
      o.h = 0.5 + (g - 0.5) * 0.6 + pores * 2;
    },
    { normal: 1.2, rough: true },
  );
}

function fabricSet(seed) {
  // neutral plain weave; hue comes from material.color
  return bake(
    256,
    256,
    (u, v, o) => {
      const n = 32,
        i = Math.floor(u * n),
        j = Math.floor(v * n),
        fu = u * n - i,
        fv = v * n - j;
      const over = (i + j) % 2 === 0;
      const warp = Math.sin(fu * Math.PI),
        weft = Math.sin(fv * Math.PI);
      const slub = fbm(u, v, 8, 64, 2, seed) - 0.5,
        heather = hash2(i, j, seed) - 0.5;
      const h = over ? warp * (0.6 + 0.4 * weft) : weft * (0.6 + 0.4 * warp);
      const k = 0.86 + h * 0.1 + slub * 0.08 + heather * 0.06;
      o.r = o.g = o.b = k;
      o.h = h + slub * 0.3;
      o.ro = 1;
    },
    { normal: 3 },
  );
}

function rugSet() {
  // chunky loop pile with a faint lattice
  return bake(
    512,
    512,
    (u, v, o) => {
      const loops = fbm(u, v, 96, 96, 2, 121),
        lat =
          Math.abs(Math.sin((u + v) * 6 * Math.PI)) *
          Math.abs(Math.sin((u - v) * 6 * Math.PI));
      const k = 0.8 + loops * 0.2 - Math.pow(lat, 6) * 0.08;
      o.r = o.g = o.b = k;
      o.h = loops;
      o.ro = 1;
    },
    { normal: 3 },
  );
}

function brushedSet() {
  // directional brushing streaks for stainless / aluminium
  return bake(
    256,
    256,
    (u, v, o) => {
      const s = fbm(u, v, 2, 128, 3, 131) - 0.5;
      o.r = o.g = o.b = 0.96 + s * 0.05;
      o.ro = 0.3 + s * 0.16;
      o.h = 0.5 + s * 0.4;
    },
    { normal: 0.6, rough: true },
  );
}

function stoneTileSet(
  hex,
  groutHex,
  nx,
  ny,
  tileW,
  tileH,
  size,
  seed,
  roughBase,
) {
  // stone-look porcelain, 2 mm joints
  const base = rgb(hex),
    grout = rgb(groutHex),
    jx = 0.001 / tileW,
    jy = 0.001 / tileH;
  return bake(
    size,
    size,
    (u, v, o) => {
      const c = tileCell(u, v, nx, ny);
      if (c.ex < jx || c.ey < jy) {
        setCol(o, grout);
        o.ro = 0.9;
        o.h = 0;
        return;
      }
      const cloud = fbm(u, v, 4 * nx, 4 * ny, 4, seed) - 0.5,
        fine = fbm(u, v, 48 * nx, 48 * ny, 2, seed + 3) - 0.5;
      const fossil =
        hash2(Math.floor(u * size), Math.floor(v * size), seed) > 0.996
          ? -0.06
          : 0;
      const t =
        2 * nx * u +
        ny * v +
        (fbm(u, v, 2 * nx, 2 * ny, 3, seed + 7) - 0.5) * 0.8 +
        hash2(c.id, 9, seed) * 5.3;
      const d = Math.abs(t - Math.round(t));
      const vein =
        Math.exp(-((d / 0.01) ** 2)) *
        sstep(0.45, 0.75, fbm(u, v, 3 * nx, 3 * ny, 2, seed + 11));
      setCol(
        o,
        base,
        (1 + (hash2(c.id, 1, seed) - 0.5) * 0.05) *
          (1 + cloud * 0.06 + fine * 0.03 + fossil - vein * 0.05),
      );
      o.ro = roughBase + fine * 0.08;
      o.h =
        0.4 +
        0.6 * Math.min(sstep(jx, jx * 3, c.ex), sstep(jy, jy * 3, c.ey)) +
        fine * 0.05;
    },
    { normal: 2.5, rough: true },
  );
}

function waterNormals() {
  return bake(
    256,
    256,
    (u, v, o) => {
      o.r = o.g = o.b = 0.2;
      o.h = fbm(u, v, 6, 6, 5, 151) + fbm(u + 0.3, v, 3, 9, 3, 157) * 0.5;
    },
    { normal: 6 },
  );
}

// ---------------------------------------------------------------- world-space UV patch
const UV_VARYINGS = [
  "vMapUv:USE_MAP",
  "vNormalMapUv:USE_NORMALMAP",
  "vRoughnessMapUv:USE_ROUGHNESSMAP",
  "vBumpMapUv:USE_BUMPMAP",
  "vAoMapUv:USE_AOMAP",
  "vClearcoatMapUv:USE_CLEARCOATMAP",
  "vEmissiveMapUv:USE_EMISSIVEMAP",
  "vMetalnessMapUv:USE_METALNESSMAP",
];

// Map textures by world position (box projection on the dominant normal axis); sx/sy = repeats per metre.
export function worldUV(mat, sx, sy = sx, swap = false) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWuv = { value: new THREE.Vector2(sx, sy) };
    const assign = UV_VARYINGS.map((s) => {
      const [n, d] = s.split(":");
      return `#ifdef ${d}\n ${n} = wuv;\n#endif`;
    }).join("\n");
    sh.vertexShader = sh.vertexShader
      .replace("void main() {", "uniform vec2 uWuv;\nvoid main() {")
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
      {
        vec4 wp = vec4( position, 1.0 ); vec3 wn = normal;
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp; wn = mat3( instanceMatrix ) * wn;
        #endif
        wp = modelMatrix * wp; wn = normalize( mat3( modelMatrix ) * wn );
        vec2 wuv = abs( wn.y ) > 0.5 ? wp.xz : ( abs( wn.x ) > abs( wn.z ) ? wp.zy : wp.xy );
        ${swap ? "wuv = wuv.yx;" : ""}
        wuv *= uWuv;
        ${assign}
      }`,
      );
  };
  mat.customProgramCacheKey = () => `wuv${swap ? 1 : 0}`;
  return mat;
}

const std = (o) => new THREE.MeshStandardMaterial(o);
const phys = (o) => new THREE.MeshPhysicalMaterial(o);
const maps = (set, extra = {}) => {
  const o = { ...extra };
  for (const k of ["map", "normalMap", "roughnessMap"])
    if (set[k]) o[k] = set[k];
  return o;
};

// Material.clone() drops onBeforeCompile; keep the world-UV patch on clones.
export function cloneMat(m) {
  const c = m.clone();
  c.onBeforeCompile = m.onBeforeCompile;
  c.customProgramCacheKey = m.customProgramCacheKey;
  return c;
}

// ---------------------------------------------------------------- glass (quality dependent)
const glassMeshes = new Set();
export function registerGlass(mesh) {
  glassMeshes.add(mesh);
  mesh.material = MAT.glassActive;
  mesh.userData.keep = true;
  return mesh;
}
export function setGlassQuality(high) {
  MAT.glassActive = high ? MAT.glassHigh : MAT.glassDraft;
  for (const m of glassMeshes) m.material = MAT.glassActive;
}

// Builds every texture set and upgrades the shared util.M materials in place, so all scene builders pick them up.
export async function initMaterials(renderer, progress = () => {}) {
  maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
  const step = async (label, fn) => {
    progress(label);
    await new Promise((r) => requestAnimationFrame(() => r()));
    return fn();
  };

  const T = {};
  T.porcelain = await step("Porcelain floor", porcelainSet);
  T.bath = await step("Bathroom R10 tile", () =>
    wetTileSet(0xcfc8bd, 0xafa596, 2, 512, 0.8, 201),
  );
  T.wet = await step("Service-balcony tile", () =>
    wetTileSet(0xd9d6d0, 0xb3aea6, 2, 512, 0.82, 211),
  );
  T.plank = await step("Balcony plank tile", plankSet);
  T.concrete = await step("Concrete", () => concreteSet(0xa9a59e, 221));
  T.plaster = await step("Plaster walls", () => plasterSet(0xf5f4f0, 231));
  T.ceiling = await step("Ceilings", () => plasterSet(0xf7f7f4, 241, 0.25));
  T.quartz = await step("Quartz countertop", quartzSet);
  T.lacquer = await step("Cabinet lacquer", () => lacquerSet(0xefede7));
  T.marble = await step("Marble-look wall tile", marbleSet);
  T.oak = await step("Oak", oakSet);
  T.fabric = await step("Fabrics", () => fabricSet(251));
  T.rug = await step("Rug", rugSet);
  T.brushed = await step("Brushed metal", brushedSet);
  T.lobbyFloor = await step("Lobby stone", () =>
    stoneTileSet(0xd9cfbf, 0xb9ae9e, 2, 2, 0.8, 0.8, 512, 261, 0.34),
  );
  T.cladding = await step("Lobby cladding", () =>
    stoneTileSet(0xddd3c4, 0xc4b8a7, 2, 4, 1.2, 0.6, 1024, 271, 0.3),
  );
  T.water = await step("Water", waterNormals);
  MAT.textures = T;

  // Architecture (world UV)
  const plaster = (color, scale) =>
    worldUV(
      std({
        ...maps(T.plaster),
        color,
        roughness: 1,
        normalScale: new THREE.Vector2(0.16, 0.16),
      }),
      scale,
    );
  M.wall = plaster(0xffffff, 2);
  M.mamad = M.wall;
  M.wallWarm = plaster(0xf3eee6, 2);
  M.facade = plaster(0xece6dc, 0.8);
  M.ceiling = worldUV(
    std({
      ...maps(T.ceiling),
      color: 0xffffff,
      roughness: 1,
      emissive: 0x141311,
      side: THREE.DoubleSide,
    }),
    2,
  );
  M.concrete = worldUV(std({ ...maps(T.concrete), roughness: 1 }), 0.8);
  MAT.floor = {
    porcelain60: worldUV(
      std({ ...maps(T.porcelain), roughness: 1, envMapIntensity: 1.1 }),
      1 / 1.2,
    ),
    selBath: worldUV(std({ ...maps(T.bath), roughness: 1 }), 1 / 0.66),
    wet30: worldUV(std({ ...maps(T.wet), roughness: 1 }), 1 / 0.6),
    selBalcony: worldUV(
      std({ ...maps(T.plank), roughness: 1 }),
      1 / 1.2,
      1 / 0.6,
    ),
    concrete: M.concrete,
    lobby: worldUV(
      std({ ...maps(T.lobbyFloor), roughness: 1, envMapIntensity: 1.1 }),
      1 / 1.6,
    ),
    parking: worldUV(
      std({ ...maps(T.concrete), color: 0xc4c1bb, roughness: 1 }),
      0.25,
    ),
  };
  MAT.cladding = worldUV(
    std({ ...maps(T.cladding), roughness: 1 }),
    1 / 2.4,
    1 / 2.4,
  );
  MAT.trim = std({ color: 0xf6f5f1, roughness: 0.42 });
  MAT.sill = phys({
    ...maps(T.quartz),
    roughness: 1,
    clearcoat: 0.3,
    clearcoatRoughness: 0.12,
  });
  worldUV(MAT.sill, 1 / 0.6);

  // Kitchen selections
  MAT.quartz = worldUV(
    phys({
      map: T.quartz.map,
      roughnessMap: T.quartz.roughnessMap,
      roughness: 1,
      clearcoat: 0.35,
      clearcoatRoughness: 0.1,
    }),
    1 / 0.6,
  );
  M.cabinetWhite = worldUV(
    std({
      ...maps(T.lacquer),
      roughness: 1,
      normalScale: new THREE.Vector2(0.12, 0.12),
    }),
    1 / 0.12,
  );
  MAT.marble = worldUV(
    phys({
      ...maps(T.marble),
      clearcoatMap: T.marble.maskMap,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      roughness: 1,
    }),
    1 / 1.2,
    1 / 0.6,
  );
  MAT.reveal = std({ color: 0x2a2826, roughness: 0.9 });

  // Metals
  M.chrome = phys({
    color: 0xf4f6f8,
    metalness: 1,
    roughness: 0.06,
    envMapIntensity: 1.35,
  });
  M.brushed = worldUV(
    phys({
      color: 0xd2d5d8,
      metalness: 1,
      roughness: 1,
      roughnessMap: T.brushed.roughnessMap,
      normalMap: T.brushed.normalMap,
      normalScale: new THREE.Vector2(0.3, 0.3),
      anisotropy: 0.6,
      envMapIntensity: 1.35,
    }),
    1 / 0.2,
  );
  M.steel = worldUV(
    phys({
      color: 0xc3c7cb,
      metalness: 1,
      roughness: 1,
      roughnessMap: T.brushed.roughnessMap,
      anisotropy: 0.4,
      envMapIntensity: 1.35,
    }),
    1 / 0.25,
  );
  M.alu = std({ color: 0x3c3f43, metalness: 0.7, roughness: 0.38 });
  MAT.blackMetal = std({ color: 0x1d1e20, metalness: 0.6, roughness: 0.45 });
  M.mirror = std({ color: 0xe2e8ec, metalness: 1, roughness: 0.02 });

  // Sanitary ware, appliances, finishes
  M.ceramic = phys({
    color: 0xfbfbfa,
    roughness: 0.14,
    clearcoat: 0.7,
    clearcoatRoughness: 0.06,
  });
  M.porcelainWC = M.ceramic;
  M.glossWhite = phys({
    color: 0xf8f8f6,
    roughness: 0.32,
    clearcoat: 0.4,
    clearcoatRoughness: 0.2,
  });
  M.white = phys({ color: 0xf2f2f0, roughness: 0.35, clearcoat: 0.3 });
  M.black = phys({ color: 0x151517, roughness: 0.4, clearcoat: 0.2 });
  MAT.blackGlass = phys({
    color: 0x08090a,
    roughness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  });
  MAT.screen = phys({
    color: 0x050607,
    roughness: 0.12,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    emissive: 0x0a0d12,
  });
  M.whiteDoor = std({
    ...maps(T.lacquer),
    color: 0xfdfdfc,
    roughness: 0.82,
    normalScale: new THREE.Vector2(0.1, 0.1),
  });
  worldUV(M.whiteDoor, 1 / 0.12);
  M.securityDoor = std({
    ...maps(T.lacquer),
    color: 0x5a544d,
    roughness: 0.9,
    metalness: 0.2,
    normalScale: new THREE.Vector2(0.3, 0.3),
  });
  worldUV(M.securityDoor, 1 / 0.12);

  // Wood and textiles
  M.oak = worldUV(std({ ...maps(T.oak), roughness: 1 }), 1);
  M.oakDark = worldUV(
    std({ ...maps(T.oak), color: 0x8a7058, roughness: 1 }),
    1,
  );
  MAT.oakZ = worldUV(std({ ...maps(T.oak), roughness: 1 }), 1, 1, true);
  const fabric = (color, sheen) =>
    worldUV(
      phys({
        map: T.fabric.map,
        normalMap: T.fabric.normalMap,
        color,
        roughness: 0.92,
        sheen: 1,
        sheenRoughness: 0.55,
        sheenColor: sheen,
        normalScale: new THREE.Vector2(0.7, 0.7),
      }),
      1 / 0.06,
    );
  M.greyFabric = fabric(0x8f8a84, 0xb8b4ae);
  M.beigeFabric = fabric(0xcfc3b0, 0xece3d3);
  M.linen = fabric(0xf1ede6, 0xffffff);
  MAT.sofa = fabric(0xa59e94, 0xd4cec6);
  MAT.duvet = fabric(0xf4f1ec, 0xffffff);
  MAT.throw = fabric(0x6f7f8c, 0xaebfcc);
  MAT.headboard = fabric(0x8d959c, 0xc4ccd2);
  MAT.accent = fabric(0xb47a52, 0xe2b48e);
  MAT.towel = fabric(0xdcd6cc, 0xf3efe8);
  MAT.outdoor = fabric(0xb9b2a5, 0xdcd6cc);
  MAT.shade = std({
    color: 0xf3ede2,
    roughness: 0.9,
    side: THREE.DoubleSide,
    emissive: 0xffd8a8,
    emissiveIntensity: 0,
  });
  M.rug = worldUV(
    std({
      map: T.rug.map,
      normalMap: T.rug.normalMap,
      color: 0xc9bfae,
      roughness: 1,
    }),
    1 / 0.5,
  );
  M.cabinet = worldUV(
    std({
      ...maps(T.lacquer),
      color: 0xf2efe9,
      roughness: 1,
      normalScale: new THREE.Vector2(0.12, 0.12),
    }),
    1 / 0.12,
  );
  M.plant = std({ color: 0x3f6b37, roughness: 0.65, side: THREE.DoubleSide });
  M.pot = std({ color: 0xb8afa3, roughness: 0.85 });
  M.screen = std({ color: 0x9da2a6, metalness: 0.5, roughness: 0.45 });
  MAT.water = phys({
    color: 0x2f6f96,
    roughness: 0.08,
    metalness: 0,
    normalMap: T.water.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    clearcoat: 1,
  });
  MAT.water.normalMap.repeat.set(220, 220);
  MAT.plinth = std({ color: 0xd3cfc8, roughness: 0.75 });
  MAT.sheer = phys({
    color: 0xf8f5ef,
    roughness: 0.92,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
    sheen: 1,
    sheenColor: 0xffffff,
    sheenRoughness: 0.6,
  });
  MAT.porcelainLight = std({ color: 0xffffff, roughness: 0.35 });

  // Light emitters. Apartment fixtures are dimmed with daylight (Lighting.glow); common areas stay on.
  MAT.lens = std({
    color: 0xfffaf2,
    emissive: 0xffdcb0,
    emissiveIntensity: 0,
    roughness: 0.3,
  });
  MAT.lensDay = std({
    color: 0xfffaf2,
    emissive: 0xffdcb0,
    emissiveIntensity: 0,
    roughness: 0.3,
  });
  MAT.led = std({
    color: 0xffffff,
    emissive: 0xffe2bd,
    emissiveIntensity: 0,
    roughness: 0.3,
  });
  MAT.ledDay = std({
    color: 0xffffff,
    emissive: 0xffe2bd,
    emissiveIntensity: 0,
    roughness: 0.3,
  });
  MAT.bulb = std({
    color: 0xfff4e4,
    emissive: 0xffcf96,
    emissiveIntensity: 0,
    roughness: 0.2,
  });
  MAT.lensCommon = std({
    color: 0xffffff,
    emissive: 0xffeed8,
    emissiveIntensity: 4,
    roughness: 0.3,
  });
  MAT.tube = std({
    color: 0xffffff,
    emissive: 0xf2f6ff,
    emissiveIntensity: 4,
    roughness: 0.3,
  });

  // Glass: transmission for High/Ultra, light transparent glass for Draft.
  MAT.glassHigh = phys({
    color: 0xffffff,
    metalness: 0,
    roughness: 0.02,
    transmission: 1,
    thickness: 0.006,
    ior: 1.5,
    attenuationColor: 0xdcefe8,
    attenuationDistance: 0.6,
    specularIntensity: 1,
    envMapIntensity: 1.2,
  });
  MAT.glassDraft = phys({
    color: 0xcfe3ee,
    transparent: true,
    opacity: 0.16,
    roughness: 0.04,
    depthWrite: false,
    envMapIntensity: 1.4,
  });
  MAT.frosted = phys({
    color: 0xffffff,
    roughness: 0.55,
    transmission: 1,
    thickness: 0.004,
    ior: 1.5,
  });
  MAT.glassActive = MAT.glassHigh;
  M.glass = MAT.glassHigh;
  for (const t of textures) t.anisotropy = maxAnisotropy;
  return MAT;
}
