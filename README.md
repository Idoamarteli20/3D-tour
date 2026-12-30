# Interactive 3D Apartment Walkthrough

An interactive, browser-based 3D architectural visualization and virtual walkthrough built with **Three.js / WebGL**. The app allows real-time exploration of a residential apartment layout, selected interior finishes, sun-path lighting, shared floor corridor, and site parking context.

## Features

- **First-Person Walkthrough Mode:** Smooth keyboard movement (`WASD` / arrow keys) and mouse/touch camera look with basic wall and furniture collision detection.
- **Dollhouse / Cutaway View:** Toggle ceilings and roofs off for an angled overhead overview of the entire layout.
- **Smart Door Auto-Fade:** Doors smoothly fade to semi-transparent when approaching thresholds or looking into rooms so interiors remain unobstructed (toggleable via UI).
- **Selected Materials & Furnishing Toggles:**
  - Switch between `Furnished (Selected + Proposed)`, `Selected Items Only`, and `Empty Shell`.
  - Distinguish confirmed material/fixture selections from AI-proposed furniture layouts.
  - Show/hide on-screen room dimensions.
- **Real-Time Sun Path & Lighting:**
  - Hour-by-hour time slider (`06:00–21:00`) and date/season presets.
  - Dynamic sky shader, directional sunlight, soft shadows, and lighting presets (`Daylight`, `Golden Hour`, `Evening`).
- **One-Click Camera Hotspots:** Quick navigation across rooms (Living Room, Dining, Kitchen, Primary Bedroom, Safe Room, Bathrooms, Sun Balcony), the floor corridor/lobby, building entrance, and parking overview.
- **Visual Quality Modes:** Toggle between `Draft`, `High`, and `Ultra` (adds post-processing ambient occlusion and subtle bloom) to balance visual fidelity and performance.

## Tech Stack

- **3D Rendering:** Three.js (WebGL, PBR procedural textures, PMREM environment lighting, ACES Filmic tone mapping)
- **Bundler / Dev Server:** Vite (or local static HTTP server)
- **Configuration:** JSON-based layout & material manifest (`layout-config.json`, `selected-items-manifest.json`)

## Getting Started

1. **Install dependencies** (if using Node/Vite):
   ```bash
   npm install
   ```

2. **Run the development server:**
   ```bash
   npm run dev
   ```

3. **Open in browser:**
   Navigate to the local URL printed in the terminal (typically `http://localhost:5173`).

4. **Build for production:**
   ```bash
   npm run build
   ```

## Controls

| Action | Control |
| --- | --- |
| Move | `W` `A` `S` `D` or Arrow Keys |
| Look Around | Mouse drag / Pointer lock |
| Sprint | Hold `Shift` |
| Release Cursor | `Esc` |
| Jump to Area | Click any hotspot button in the bottom bar |

## Project Structure

```text
apt-3d-tour/
├── index.html
├── package.json
├── public/
│   └── models/          # Optional external .glb/.gltf assets
├── src/                 # 3D scene, shaders, controls, and UI components
└── README.md
```

## Notes

- Any geometry, finishes, or neighboring spaces not explicitly specified are marked as conceptual placeholders.
- External reference documents and local `node_modules/` directories are intentionally excluded from version control.
