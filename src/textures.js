import * as THREE from "three";

function canvasTexture(size, draw) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function textTexture(
  text,
  {
    bg = "#2a2a2a",
    fg = "#f0e2c0",
    w = 256,
    h = 128,
    font = "bold 64px system-ui",
  } = {},
) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = fg;
  g.font = font;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, w / 2, h / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Clone a texture with repeat matched to a surface size in meters.
export function fit(tex, w, h) {
  const t = tex.clone();
  const tw = tex.userData.tileW || tex.userData.tileSize || 1;
  const th = tex.userData.tileH || tex.userData.tileSize || 1;
  t.repeat.set(w / tw, h / th);
  t.needsUpdate = true;
  return t;
}

export function hatchTexture(base = "#c9cdd3", line = "#aab0b8") {
  const t = canvasTexture(128, (g, s) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    g.strokeStyle = line;
    g.lineWidth = 6;
    for (let i = -s; i < s * 2; i += 32) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + s, s);
      g.stroke();
    }
  });
  t.userData.tileSize = 0.6;
  return t;
}
