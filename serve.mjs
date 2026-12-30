// Zero-dependency static server for the walkthrough. Usage: node serve.mjs [--port 5173] [--check]
import http from "node:http";
import { readFile, readdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { exec } from "node:child_process";

const root = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const port = Number(args[args.indexOf("--port") + 1]) || 5173;
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".bin": "application/octet-stream",
  ".ktx2": "image/ktx2",
  ".hdr": "application/octet-stream",
};

if (args.includes("--check")) {
  // Verify the JSON files parse and every relative / mapped import resolves to a file (following imports
  // recursively into the vendored three.js add-ons).
  JSON.parse(await readFile(join(root, "src/layout-config.json"), "utf8"));
  JSON.parse(await readFile(join(root, "public/models/manifest.json"), "utf8"));
  const map = {
    three: "vendor/three/build/three.module.js",
    "three/addons/": "vendor/three/examples/jsm/",
  };
  const resolveSpec = (from, spec) =>
    spec.startsWith(".")
      ? join(dirname(from), spec)
      : spec === "three"
        ? join(root, map.three)
        : spec.startsWith("three/addons/")
          ? join(root, map["three/addons/"], spec.replace("three/addons/", ""))
          : null;
  const queue = (await readdir(join(root, "src")))
    .filter((n) => n.endsWith(".js"))
    .map((n) => join(root, "src", n));
  const seen = new Set(queue);
  let missing = 0;
  while (queue.length) {
    const file = queue.shift();
    if (file.endsWith("three.module.js")) continue;
    const src = await readFile(file, "utf8");
    for (const [, spec] of src.matchAll(/(?:from|import)\s*'([^']+)'/g)) {
      const target = resolveSpec(file, spec);
      if (!target) continue;
      if (!existsSync(target)) {
        console.error(
          `missing import in ${file.slice(root.length + 1)}: ${spec}`,
        );
        missing++;
        continue;
      }
      if (!seen.has(target)) {
        seen.add(target);
        queue.push(target);
      }
    }
  }
  console.log(
    missing
      ? `check failed (${missing} missing)`
      : `check ok: config + manifest parse, ${seen.size} modules resolve`,
  );
  process.exit(missing ? 1 : 0);
}

http
  .createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
      let file = resolve(root, normalize("." + urlPath));
      if (!file.startsWith(root)) {
        res.writeHead(403).end();
        return;
      }
      if ((await stat(file)).isDirectory()) file = join(file, "index.html");
      const body = await readFile(file);
      res.writeHead(200, {
        "Content-Type": TYPES[extname(file)] || "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(body);
    } catch {
      res.writeHead(404).end("Not found");
    }
  })
  .listen(port, "127.0.0.1", () => {
    const url = `http://localhost:${port}/`;
    console.log(`Apt 56 walkthrough running at ${url}  (Ctrl+C to stop)`);
    if (!args.includes("--no-open"))
      exec(
        process.platform === "win32" ? `start "" "${url}"` : `open "${url}"`,
      );
  });
