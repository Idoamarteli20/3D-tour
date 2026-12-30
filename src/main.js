import * as THREE from "three";
import { CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { initMaterials, setGlassQuality, MAT } from "./materials.js";
import {
  Pipeline,
  QUALITY,
  createSky,
  DynamicEnvironment,
  fitShadow,
} from "./render.js";
import { Lighting } from "./lighting.js";
import { DoorFader } from "./doors.js";
import { SunFX } from "./sunfx.js";
import { mergeStatic } from "./models.js";
import { applyModelOverrides } from "./assets.js";
import { buildApartment, DARK_ROOMS } from "./apartment.js";
import { buildFixtures } from "./fixtures.js";
import { buildFurniture } from "./furniture.js";
import { buildFloor12 } from "./floor12.js";
import { buildSite } from "./site.js";
import { buildParking } from "./parking.js";
import { buildMainLobby } from "./context.js";
import { Navigator } from "./controls.js";
import { sunForLocal, sunENU } from "./sun.js";

const cfg = await (
  await fetch(new URL("./layout-config.json", import.meta.url))
).json();
const loadingEl = document.getElementById("loading"),
  loadingText = document.getElementById("loadingText");
const progress = (t) => {
  loadingText.textContent = t;
};
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

const app = document.getElementById("app");
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: "high-performance",
});
renderer.info.autoReset = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
app.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(innerWidth, innerHeight);
Object.assign(labelRenderer.domElement.style, {
  position: "fixed",
  inset: "0",
  pointerEvents: "none",
});
app.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xcfdbe6, 0);
const camera = new THREE.PerspectiveCamera(
  70,
  innerWidth / innerHeight,
  0.08,
  9000,
);
const nav = new Navigator(camera, renderer.domElement);

await initMaterials(renderer, (label) =>
  progress(`Baking PBR textures · ${label}`),
);
progress("Building the apartment…");
await nextFrame();

// ---------- Lighting: sun + sky fill, pooled interior fixtures, physical sky, time-of-day IBL
const hemi = new THREE.HemisphereLight(0xe3efff, 0xcfc4b3, 0.5);
const sun = new THREE.DirectionalLight(0xfff0d8, 3.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.00012;
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 2;
scene.add(hemi, sun, sun.target);
const pipeline = new Pipeline(renderer, scene, camera, sun);
const lighting = new Lighting(scene);
const roomAt = (x, z) =>
  cfg.rooms.find((r) =>
    r.rects.some(([a, b, c, d]) => x > a && x < b && z > c && z < d),
  ) || null;
lighting.roomOf = (x, z) => roomAt(x, z)?.id;
lighting.glow(MAT.led, 5);
lighting.glow(MAT.ledDay, 5, true);
lighting.glow(MAT.bulb, 9);
lighting.glow(MAT.shade, 1.4);
const ctx = { light: lighting, slots: {} };
const sky = createSky();
const env = new DynamicEnvironment(renderer);
scene.add(sky);

// ---------- Content (geometry, colliders and hotspots unchanged; far-away zones sit beyond each other's far plane)
const elev = cfg.meta.floorElevationM.value;
const storey = cfg.building.storeyHeightM.value;
const EXT = new THREE.Vector3(60000, 0, 0);
const LOBBY = new THREE.Vector3(-30000, -500, 0);
const PARK = new THREE.Vector3(-45000, -500, 0);

const apt = buildApartment(cfg, ctx);
const fix = buildFixtures(ctx);
const furn = buildFurniture(ctx);
const f12 = buildFloor12(cfg, ctx);
const tags = new THREE.Group();
tags.add(apt.tags, fix.tags, furn.tags);
scene.add(
  apt.group,
  apt.doorGroup,
  apt.ceilings,
  apt.dimGroup,
  fix.selected,
  fix.standard,
  furn.group,
  f12.group,
  f12.ceilings,
  f12.labels,
  tags,
);

progress("Building the site, lobby and garage…");
await nextFrame();
// Same site model twice: around the unit (rotated into apartment axes, sheet-up = East) and as the exterior scene.
const win = buildSite(cfg, { storey, mode: "window" });
const winWrap = new THREE.Group();
winWrap.rotation.y = Math.PI / 2;
winWrap.position.set(-cfg.site.aptToSite.Z0, -elev, cfg.site.aptToSite.X0);
winWrap.add(win.group);
const ext = buildSite(cfg, { storey, mode: "exterior" });
ext.group.position.copy(EXT);
const lobby0 = buildMainLobby(LOBBY, ctx);
const park = buildParking(cfg, PARK, ctx);
scene.add(winWrap, ext.group, lobby0.group, park.group);
const sunfx = new SunFX(scene, apt.sunOpenings);
const centres = new Map();
const fader = new DoorFader(apt.doors, (x, z) => {
  const r = roomAt(x, z);
  if (!r) return null;
  if (!centres.has(r)) {
    const [x0, x1, z0, z1] = r.rects[0];
    centres.set(r, new THREE.Vector3((x0 + x1) / 2, 1.2, (z0 + z1) / 2));
  }
  return centres.get(r);
});

progress("Loading optional models…");
const applied = await applyModelOverrides(ctx.slots);
if (applied.length)
  console.info(`[models] replaced with .glb: ${applied.join(", ")}`);
// Wall boxes stay available (detached) as ray occluders for the tag culling after the shell is batched.
const occluders = [];
apt.group.updateMatrixWorld(true);
apt.group.traverse((o) => {
  if (o.isMesh && !o.isInstancedMesh && o.geometry.type === "BoxGeometry")
    occluders.push(o);
});
// Static batching: one draw call per material for the shell, ceilings, furniture, floor 12, lobby, garage and site.
mergeStatic(apt.group);
mergeStatic(apt.ceilings);
mergeStatic(furn.group);
mergeStatic(f12.group);
for (const g of [win.upper, park.ceil, park.labels])
  if (g) g.userData.noMerge = true;
for (const g of [
  win.group,
  win.upper,
  ext.group,
  lobby0.group,
  park.group,
  park.ceil,
])
  if (g) mergeStatic(g);

// Objects that must stay out of the ambient-occlusion G-buffer (glass, decals, curtains, sky, sun shafts).
const aoHidden = [sky, ...sunfx.group.children];
scene.traverse((o) => {
  if (!o.isMesh || o === sky) return;
  const m = o.material;
  if (m && (m.transparent || m.transmission > 0 || m.isShaderMaterial))
    aoHidden.push(o);
});
pipeline.hidden = () =>
  fader.doors.some((d) => d.op < 0.98)
    ? aoHidden.concat(fader.faded())
    : aoHidden;

// ---------- State
const state = {
  zone: "apartment",
  furnish: "all",
  tags: true,
  dims: false,
  dollhouse: false,
  date: "2026-12-29",
  hour: 13,
  quality: "high",
};

// Per-zone camera range, sky, sun, haze and which fixture zones may borrow pool lights.
const ZONE = {
  apartment: {
    near: 0.08,
    far: 9000,
    sky: true,
    sun: true,
    fog: 0.00011,
    lights: ["apartment", "floor12"],
  },
  floor12: {
    near: 0.08,
    far: 9000,
    sky: true,
    sun: true,
    fog: 0.00011,
    lights: ["floor12", "apartment"],
  },
  lobby0: {
    near: 0.08,
    far: 400,
    sky: true,
    sun: false,
    fog: 0,
    lights: ["lobby0"],
  },
  parking: {
    near: 0.08,
    far: 1500,
    sky: false,
    sun: false,
    fog: 0,
    lights: ["parking"],
  },
  exterior: {
    near: 1,
    far: 14000,
    sky: true,
    sun: true,
    fog: 0.00006,
    lights: [],
  },
};
for (const z of Object.values(ZONE)) z.lightSet = new Set(z.lights);
const T = ext.towerCenter;
const SHADOW_BOX = {
  unit: new THREE.Box3(
    new THREE.Vector3(-1.6, -0.4, -1.8),
    new THREE.Vector3(12.2, 3.3, 21),
  ),
  exterior: new THREE.Box3(
    new THREE.Vector3(EXT.x + T.x - 170, -1, EXT.z + T.z - 170),
    new THREE.Vector3(EXT.x + T.x + 170, 75, EXT.z + T.z + 170),
  ),
};

function refreshColliders() {
  nav.colliders = [
    ...apt.colliders,
    ...f12.colliders,
    ...lobby0.colliders,
    ...park.colliders,
    ...(state.furnish !== "empty" ? fix.colliders : []),
    ...(state.furnish === "all" ? furn.colliders : []),
  ];
}

const smooth = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const SKY_DAY = new THREE.Color(0xc9dcef),
  SKY_GOLD = new THREE.Color(0xffc596),
  SKY_NIGHT = new THREE.Color(0x27324c);
const SUN_LOW = new THREE.Color(0xff8a45),
  SUN_HIGH = new THREE.Color(0xfff3e0),
  GROUND = new THREE.Color(0xcfc4b3);
const NEUTRAL = new THREE.Color(0xe6e9ec),
  WARM_WHITE = new THREE.Color(0xfff4e6);
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const aptSunDir = new THREE.Vector3(0, 1, 0);

function applyZone() {
  const z = ZONE[state.zone];
  camera.near = state.zone === "parking" && nav.mode === "orbit" ? 0.5 : z.near;
  camera.far = z.far;
  camera.updateProjectionMatrix();
  sky.visible = z.sky;
  scene.background = z.sky ? null : new THREE.Color(0x0d0f12);
  pipeline.shadowDirty = true;
}

function updateSun() {
  const { lat, lon } = cfg.meta.location;
  const s = sunForLocal(state.date, state.hour, lat, lon);
  const v = sunENU(s);
  const z = ZONE[state.zone];
  const extZone = state.zone === "exterior";
  aptSunDir.set(-v.N, v.U, -v.E);
  const dir = extZone ? new THREE.Vector3(v.E, v.U, -v.N) : aptSunDir.clone();
  const el = s.elevation;
  const day = smooth(-5, 12, el);
  const golden = smooth(-3, 3, el) * (1 - smooth(8, 22, el));
  const level = 1 - smooth(4, 16, el); // interior lamps: on toward Golden Hour / Evening

  sun.intensity = z.sun ? 3.4 * smooth(-0.5, 10, el) : 0;
  sun.color.copy(SUN_LOW).lerp(SUN_HIGH, smooth(3, 30, el));
  if (z.sun && dir.y > -0.05)
    fitShadow(
      sun,
      extZone ? SHADOW_BOX.exterior : SHADOW_BOX.unit,
      dir,
      extZone ? 600 : 160,
    );
  pipeline.shadowDirty = true;

  const skyTint = SKY_NIGHT.clone()
    .lerp(SKY_DAY, day)
    .lerp(SKY_GOLD, golden * 0.55);
  const u = sky.material.uniforms;
  u.sunPosition.value.copy(dir);
  u.turbidity.value = 2.2 + 5 * golden;
  u.rayleigh.value = 1.1 + 1.6 * golden + 0.6 * (1 - day);
  u.mieCoefficient.value = 0.004 + 0.004 * golden;
  u.mieDirectionalG.value = 0.82;
  u.skyGain.value = 0.55;
  u.skyFloor.value.setRGB(0.008, 0.012, 0.028).multiplyScalar(1 - day);
  scene.fog.color.copy(skyTint).multiplyScalar(0.3 + 0.7 * day);
  scene.fog.density = z.fog;

  hemi.color.copy(z.sun ? skyTint : NEUTRAL);
  hemi.groundColor.copy(GROUND).multiplyScalar(z.sun ? 0.25 + 0.75 * day : 0.8);
  hemi.intensity = extZone
    ? 0.25 + 0.75 * day
    : z.sun
      ? 0.05 + 0.22 * day
      : 0.25;
  scene.environmentIntensity = extZone
    ? 0.35 + 0.65 * day
    : z.sun
      ? 0.1 + 0.58 * day + 0.1 * level
      : 0.45;
  renderer.toneMappingExposure = extZone
    ? 0.95 + 0.35 * (1 - day)
    : 1.08 + 0.06 * (1 - day);
  lighting.setLevel(level);
  state.level = level;
  const envTint =
    state.zone === "parking"
      ? { sky: NEUTRAL, day: 0.75, lamp: 0 }
      : state.zone === "lobby0"
        ? {
            sky: skyTint.clone().lerp(NEUTRAL, 0.6),
            day: Math.max(day, 0.6),
            lamp: 0.3 * level,
          }
        : extZone
          ? { sky: skyTint, day, lamp: 0 }
          : {
              sky: skyTint.clone().lerp(WARM_WHITE, 0.55 * day),
              day,
              lamp: level,
            }; // interior: white-balanced daylight
  env.request({
    ...envTint,
    skyUniforms: {
      sunPosition: dir,
      turbidity: u.turbidity.value,
      rayleigh: u.rayleigh.value,
      mieCoefficient: u.mieCoefficient.value,
      mieDirectionalG: u.mieDirectionalG.value,
      skyGain: u.skyGain.value,
      skyFloor: u.skyFloor.value,
    },
  });
  sunfx.update(
    aptSunDir,
    sun.intensity,
    sun.color,
    state.zone === "apartment" && !state.dollhouse,
  );
  sunfx.sky(skyTint, day, state.zone === "apartment");

  const hh = Math.floor(state.hour),
    mm = Math.round((state.hour - hh) * 60);
  document.getElementById("sunread").textContent =
    `${state.date} · ${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")} (UTC+${s.utcOffset}) · ` +
    (el > -0.8
      ? `Sun ${COMPASS[Math.round(s.azimuth / 45) % 8]} az ${s.azimuth.toFixed(0)}° · elev ${el.toFixed(1)}°`
      : `Sun below horizon (elev ${el.toFixed(1)}°)`);
}

function applyEnv() {
  scene.environment =
    state.zone === "exterior" ? env.skyTarget.texture : env.roomTarget.texture;
  for (const w of [win.water, ext.water]) w.envMap = env.skyTarget.texture;
  for (const m of mirrors) m.dirty = true;
}

// Mirrors: a cube capture of the real room from about where you stand in front of each mirror (refreshed near the
// camera after lighting changes) instead of reflecting the generic studio environment.
const mirrors = [];
scene.updateMatrixWorld(true);
scene.traverse((o) => {
  if (o.userData.mirror) mirrors.push({ mesh: o });
});
for (const m of mirrors) {
  const n = new THREE.Vector3(0, 0, 1).applyQuaternion(
    m.mesh.getWorldQuaternion(new THREE.Quaternion()),
  );
  const pos = m.mesh
    .getWorldPosition(new THREE.Vector3())
    .addScaledVector(n, 0.5);
  pos.y = 1.55;
  m.rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
  m.cam = new THREE.CubeCamera(0.05, 40, m.rt);
  m.cam.position.copy(pos);
  m.mesh.material = new THREE.MeshBasicMaterial({
    color: 0xe9eef1,
    envMap: m.rt.texture,
  });
  m.dirty = true;
}
// Glass panes are hidden during captures: three r170's transmission pass resets the active cube face.
const glassPanes = [];
scene.traverse((o) => {
  if (
    o.isMesh &&
    (o.material.transmission > 0 ||
      (o.userData.keep && o.material === MAT.glassActive))
  )
    glassPanes.push(o);
});
function captureMirror(m) {
  const fades = fader.doors.flatMap((d) =>
    d.mats.map((mat) => [mat, mat.opacity]),
  );
  for (const [mat] of fades) mat.opacity = mat.userData.base;
  m.mesh.visible = false;
  for (const g of glassPanes) g.visible = false;
  m.cam.update(renderer, scene);
  for (const g of glassPanes) g.visible = true;
  m.mesh.visible = true;
  for (const [mat, o] of fades) mat.opacity = o;
  m.dirty = false;
}

// The light pool is live when lamps are on, in the common areas, or while standing in a windowless room.
function updatePool() {
  if (state.zone !== "apartment") {
    lighting.setActive(state.zone !== "exterior");
    return;
  }
  const r =
    nav.mode === "walk" ? roomAt(camera.position.x, camera.position.z) : null;
  lighting.setActive(state.level > 0.005 || !!(r && DARK_ROOMS.has(r.id)));
}

const BADGES = {
  apartment:
    "Unit sheet A_Ir rev.4 (1:50), walls vector-checked; net room sizes = plan labels; 1 unit = 1 m. Selected Spec = buyer selections; AI Proposal = suggested furniture. Sheet-up = East (plan north arrow): balcony faces East. Orange tags/* = conceptual placeholder.",
  floor12:
    "Floor 12 common areas from the even-floor plan p.5 (floors 2–20): lift lobby 2.28 × 6.60 m between smoke doors (shown held open), corridor 1.40 m wide. Neighbour units 57–60 are privacy-masked; finishes conceptual (spec 2.9).",
  lobby0:
    "Conceptual placeholder — ground lobby layout not in the sale documents (spec 2.10, 2.13, 7.6).",
  parking: `Level −3 garage from the plot-224 parking plan. Stalls 36+37 (tandem) highlighted; walking route to the Bldg 19 lifts is inferred (≈${Math.round(park.distance)} m). Aisle slope 31.50→34.05 modelled flat.`,
  exterior:
    "Site: plot-224 footprints from the parking plan; Bldg 19 floor plate from plan p.5. Neighbouring plots, Sammy Ofer Stadium (W–WSW), coastline and storey height are approximate (conceptual placeholders).",
};

function updateUI() {
  const z = state.zone;
  const inApt = z === "apartment" || z === "floor12";
  const badge = document.getElementById("badge");
  badge.textContent = BADGES[z];
  badge.style.display = "block";
  badge.style.background =
    inApt || z === "parking" ? "rgba(40,60,80,0.85)" : "";
  apt.ceilings.visible = f12.ceilings.visible = !state.dollhouse;
  park.ceil.visible = nav.mode === "walk";
  apt.dimGroup.visible = state.dims && inApt;
  f12.labels.visible = z === "floor12" || (inApt && state.dollhouse);
  win.labels.visible = inApt && state.dollhouse;
  win.upper.visible = !state.dollhouse;
  ext.labels.visible = z === "exterior";
  park.labels.visible = z === "parking";
  furn.group.visible = state.furnish === "all";
  fix.selected.visible = fix.standard.visible = state.furnish !== "empty";
  tags.visible = state.tags && inApt;
  furn.tags.visible = state.furnish === "all";
  fix.tags.visible = state.furnish !== "empty";
  document
    .querySelectorAll("[data-mode]")
    .forEach((b) =>
      b.classList.toggle(
        "active",
        inApt && (b.dataset.mode === "dollhouse") === state.dollhouse,
      ),
    );
  document.getElementById("tTags").textContent =
    `Tags: ${state.tags ? "on" : "off"}`;
  document.getElementById("tDims").textContent =
    `Dimensions: ${state.dims ? "on" : "off"}`;
  document.getElementById("help").textContent =
    nav.mode === "walk"
      ? "Drag (or double-click to lock) to look · WASD / arrows to move · Shift to run · Esc to release"
      : "Drag to orbit · right-drag to pan · scroll to zoom";
  applyZone();
  updateSun();
}

function go(zone, fn) {
  state.zone = zone;
  state.dollhouse = false;
  nav.route = null;
  fn();
  updateUI();
}
const walkTo = (zone, h) => go(zone, () => nav.setWalk(h.pos, h.look));

function goDollhouse() {
  state.zone = "apartment";
  nav.setOrbit([12, 19, 26], [6, 0, 9], { minDistance: 4, maxDistance: 120 });
  state.dollhouse = true;
  updateUI();
}

const spots = [
  ...cfg.hotspots.map((h) => ({
    name: h.name,
    go: () => walkTo("apartment", h),
  })),
  null,
  ...cfg.floor12.hotspots.map((h) => ({
    name: h.name,
    go: () => walkTo("floor12", h),
  })),
  { name: "Main Building Lobby", go: () => walkTo("lobby0", lobby0.hotspot) },
  null,
  {
    name: "Parking Spot → Entrance",
    go: () =>
      go("parking", () => {
        nav.setWalk(park.hotspot.pos, park.hotspot.look);
        nav.playRoute(park.route, 4.5);
      }),
  },
  {
    name: "Parking Overview",
    go: () =>
      go("parking", () =>
        nav.setOrbit(park.overview.pos, park.overview.target, {
          minDistance: 10,
          maxDistance: 300,
        }),
      ),
  },
  {
    name: "Exterior View",
    go: () =>
      go("exterior", () =>
        nav.setOrbit(
          [EXT.x + T.x + 230, 150, EXT.z + T.z + 140],
          [EXT.x + T.x - 60, 25, EXT.z + T.z],
          { minDistance: 20, maxDistance: 3000 },
        ),
      ),
  },
];
const hs = document.getElementById("hotspots");
for (const s of spots) {
  if (!s) {
    hs.appendChild(
      Object.assign(document.createElement("div"), { className: "sep" }),
    );
    continue;
  }
  const b = document.createElement("button");
  b.textContent = s.name;
  b.onclick = s.go;
  hs.appendChild(b);
}

document.querySelectorAll("[data-mode]").forEach(
  (b) =>
    (b.onclick = () => {
      if (b.dataset.mode === "dollhouse") goDollhouse();
      else walkTo("apartment", cfg.hotspots[0]);
    }),
);
document.getElementById("furnish").onchange = (e) => {
  state.furnish = e.target.value;
  refreshColliders();
  updateUI();
};
document.getElementById("tTags").onclick = () => {
  state.tags = !state.tags;
  updateUI();
};
document.getElementById("tDims").onclick = () => {
  state.dims = !state.dims;
  updateUI();
};
const dateEl = document.getElementById("date"),
  seasonEl = document.getElementById("season"),
  hourEl = document.getElementById("hour");
seasonEl.value = "custom";
seasonEl.onchange = () => {
  if (seasonEl.value !== "custom") {
    dateEl.value = seasonEl.value;
    state.date = seasonEl.value;
    updateSun();
  }
};
dateEl.onchange = () => {
  if (dateEl.value) {
    state.date = dateEl.value;
    seasonEl.value = "custom";
    updateSun();
  }
};
hourEl.oninput = (e) => {
  state.hour = Number(e.target.value);
  markPreset(null);
  updateSun();
};

// Lighting presets for the selected date: Daylight (morning sun into the east-facing rooms), Golden Hour (sun ~5°
// above the horizon) and Evening (blue hour, sun 4° below) - they move the same time slider.
function presetHour(kind) {
  if (kind === "day") return 10;
  const { lat, lon } = cfg.meta.location;
  const target = kind === "golden" ? 5 : -4;
  for (let h = 12; h <= 21; h += 1 / 12) {
    if (sunForLocal(state.date, h, lat, lon).elevation <= target)
      return Math.min(21, Math.round(h * 4) / 4);
  }
  return 21;
}
function markPreset(kind) {
  document
    .querySelectorAll("[data-preset]")
    .forEach((b) => b.classList.toggle("active", b.dataset.preset === kind));
}
document.querySelectorAll("[data-preset]").forEach(
  (b) =>
    (b.onclick = () => {
      state.hour = presetHour(b.dataset.preset);
      hourEl.value = state.hour;
      markPreset(b.dataset.preset);
      updateSun();
    }),
);

function setQuality(q) {
  state.quality = q;
  pipeline.setQuality(q);
  setGlassQuality(QUALITY[q].glass);
  sunfx.enabled = QUALITY[q].beams;
  const fillMap = q === "draft" ? 512 : 1024;
  for (const { light } of sunfx.fills) {
    if (light.shadow.mapSize.x === fillMap) continue;
    light.shadow.mapSize.set(fillMap, fillMap);
    if (light.shadow.map) {
      light.shadow.map.dispose();
      light.shadow.map = null;
    }
  }
  document.getElementById("quality").value = q;
  updateSun();
}
document.getElementById("quality").onchange = (e) => setQuality(e.target.value);
const fadeBtn = document.getElementById("tFade");
fadeBtn.onclick = () => {
  fader.enabled = !fader.enabled;
  fadeBtn.textContent = `Auto-fade Doors: ${fader.enabled ? "On" : "Off"}`;
  fadeBtn.classList.toggle("on", fader.enabled);
};
document.getElementById("collapse").onclick = () =>
  document.getElementById("panel").classList.toggle("collapsed");
// Keep UI controls from swallowing WASD.
document.querySelectorAll("button, select, input").forEach((el) =>
  el.addEventListener("keydown", (e) => {
    if (el.tagName === "BUTTON" || el.type === "range") e.preventDefault();
  }),
);

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  pipeline.resize();
  labelRenderer.setSize(innerWidth, innerHeight);
});

refreshColliders();
setQuality("high");
walkTo("apartment", cfg.hotspots[0]);
env.update(performance.now(), true);
applyEnv();
lighting.update(
  camera.position,
  ZONE[state.zone].lightSet,
  lighting.roomOf,
  0,
  true,
);

progress("Compiling shaders…");
await nextFrame();
for (const on of [true, false]) {
  // both light-pool configurations, opaque + fading door variants
  lighting.setActive(on);
  await fader.prewarm(renderer, scene, camera);
  await renderer.compileAsync(scene, camera);
}
updateSun();
updatePool();
loadingEl.classList.add("done");
setTimeout(() => loadingEl.remove(), 700);

// Hide tags that are far away or behind walls (checked every few frames).
const tagList = [];
tags.traverse((o) => {
  if (o.isCSS2DObject) tagList.push(o);
});
const ray = new THREE.Raycaster();
const tmp = new THREE.Vector3();
let frame = 0;
function cullTags() {
  if (!tags.visible || frame++ % 6) return;
  const cam = camera.position;
  for (const t of tagList) {
    t.getWorldPosition(tmp);
    const d = tmp.distanceTo(cam);
    if (state.dollhouse) {
      t.visible = true;
      continue;
    }
    if (d > 6.5) {
      t.visible = false;
      continue;
    }
    ray.set(cam, tmp.sub(cam).normalize());
    ray.far = d - 0.25;
    t.visible = ray.intersectObjects(occluders, false).length === 0;
  }
}

const fpsEl = document.getElementById("fps");
if (new URLSearchParams(location.search).has("debug"))
  window.__tour = {
    scene,
    renderer,
    camera,
    pipeline,
    lighting,
    fader,
    env,
    mirrors,
    state,
    nav,
  };
let fpsFrames = 0,
  fpsT0 = performance.now();
const clock = new THREE.Clock();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(clock.getDelta(), 0.05);
  nav.update(dt);
  sky.position.copy(camera.position);
  const z = ZONE[state.zone];
  updatePool();
  lighting.update(camera.position, z.lightSet, lighting.roomOf, dt);
  fader.update(
    camera,
    dt,
    (state.zone === "apartment" || state.zone === "floor12") &&
      nav.mode === "walk",
  );
  if (env.update(now)) applyEnv();
  const near = mirrors.find(
    (m) =>
      m.dirty &&
      state.zone === "apartment" &&
      m.cam.position.distanceTo(camera.position) < 7,
  );
  if (near) captureMirror(near);
  cullTags();
  renderer.info.reset();
  pipeline.render();
  labelRenderer.render(scene, camera);
  fpsFrames++;
  if (now - fpsT0 >= 1000) {
    const fps = (fpsFrames * 1000) / (now - fpsT0);
    if (!document.hidden) pipeline.adapt(fps);
    fpsEl.textContent = `${Math.round(fps)} fps · ${Math.round(pipeline.scale * 100)}% res · ${renderer.info.render.calls} draws`;
    fpsFrames = 0;
    fpsT0 = now;
  }
});
