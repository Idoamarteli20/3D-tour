# Audit report: Bldg 19 · Apt 56 · Floor 12

Sources (in `refs/`): unit sheet A_Ir rev.4 (1:50), building floor plans (EVEN typical floor p.5 = floors 2–20 incl. 12), sale specification for plot 224 (table 3 p.23 for types Ir/Iwr), price list 15.12, parking plan for plot 224 (p.4 = level −3), site schema + site render, and the buyer selections (`selected-finishes.pdf`) plus the countertop close-up photo.

Method: walls, openings and dimension lines were vector-extracted from the PDFs (A_Ir sheet 56.57 pt/m; floor plan 1:100). The 1088 / 1029 lines match to 1 cm. Drawn lines are rough faces; the labelled room sizes are net, so each net room is centred in its drawn room. 1 Three.js unit = 1 m everywhere.

## 1. Confirmed plan values

| Item                  | Plan value                                                                                                                                                                                                                | Model (`src/layout-config.json`)                                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apartment type        | **A_Ir** (sheet and price list)                                                                                                                                                                                           | A_Ir                                                                                                                                                                            |
| Net area / balcony    | 81.8 m² / 10.8 m²                                                                                                                                                                                                         | as plan                                                                                                                                                                         |
| Envelope              | 1088 × 1029                                                                                                                                                                                                               | as plan                                                                                                                                                                         |
| Net rooms (cm)        | bedroom 333×299, ensuite 142×207, hallway 146×273, mamad 305×289, living+dining 380×620, kitchen 250×320, bathroom 238×167, service balcony 162×150                                                                       | all exact                                                                                                                                                                       |
| Sun balcony           | 411×272 drawn to the OUTER faces (24 cm railing band, 20 cm south side wall, façade)                                                                                                                                      | outer 411×272, walkable 371×253; side wall full height                                                                                                                          |
| Doors (plan openings) | entrance 100 (94 leaf, opens in), suite/bedroom 80 at hallway entrance (bedroom itself has no door), ensuite 75, bathroom 81 (hinge at tub), service balcony 81 (from bathroom), mamad 71 clear (80/200 steel, opens out) | as plan                                                                                                                                                                         |
| Windows (plan widths) | bedroom 100, ensuite 40, mamad 100 (100/100), kitchen 85, slider 286, service-balcony 115                                                                                                                                 | as plan; sill/head heights conceptual                                                                                                                                           |
| Kitchen               | U-run: east counter with sink, south counter with cooktop, fridge niche on the west side                                                                                                                                  | as plan (≈5.0 m of base units)                                                                                                                                                  |
| Orientation           | North arrow points to sheet-left                                                                                                                                                                                          | Sheet-up = **East**. Balcony, living, bedroom, ensuite and kitchen windows face East; mamad window and drying yard face North. Stadium (W–WSW) and sea (W) are behind the unit. |
| Floor 12 (plan p.5)   | vestibule at 56 455×137, lift lobby 228×660 between two smoke doors, 4 lifts, stair with 2 doors, corridor 1237×140, vestibule for 58/59 632×200                                                                          | as plan                                                                                                                                                                         |
| Floor 12 neighbours   | 57 A_Hr and 60 A_Dr (price list), 58 A_Cwr / 59 A_Bwr (plan p.5)                                                                                                                                                          | privacy-masked plan footprints with entrance doors                                                                                                                              |
| Parking               | Stalls **36 + 37, tandem, level −3** (plot-224 plan p.4)                                                                                                                                                                  | highlighted; 37 sits behind 36                                                                                                                                                  |

**Ceiling check against the spec minimums** (living areas ≥ 2.50 m, corridors and service rooms ≥ 2.05 m). The plans give no exact heights, so these modelled values are placeholders:

| Space                                        | Modelled | Minimum | Result            |
| -------------------------------------------- | -------- | ------- | ----------------- |
| Living, kitchen, bedrooms, entry hall        | 2.60 m   | 2.50 m  | OK                |
| Mamad                                        | 2.50 m   | 2.50 m  | OK (at the limit) |
| Bedroom hallway, bathrooms (dropped ceiling) | 2.40 m   | 2.05 m  | OK                |
| Floor 12 lobby and corridor                  | 2.60 m   | 2.05 m  | OK                |

## 2. Developer add-ons and standard items (tag: _Developer standard_)

- Acrylic bathtub 70×170 in the main bathroom (spec 3.6)
- 80 cm vanity per bathroom (spec standard, replaced by the selected model)
- Kitchen of at least 5 m of base cabinets, with no upper cabinets in the standard (spec 3.3)
- Mamad air-filtration unit (spec 5.3)
- Drying lines in the drying yard off the service balcony (spec 3.4)
- Electric shutter in the living room, AC preparation and solar water heater (spec; not modelled as separate objects)
- Two tandem parking stalls (36 + 37) and the sun balcony are included in the purchase

## 3. Selected Spec items (tag: _Selected Spec_)

| Page        | Selection                                                                              | Applied to                                    | Assumption                                                                             |
| ----------- | -------------------------------------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------- |
| p.1         | Long wood-look tile                                                                    | Sun balcony floor                             | 120×20 plank                                                                           |
| p.1         | Puzzle R10 tile                                                                        | Both bathroom floors                          | 33×33                                                                                  |
| p.2         | Floating white vanity, integrated sink, rectangular mirror                             | Both bathrooms                                | 80 cm wide                                                                             |
| p.3         | Middle WC model                                                                        | Both bathrooms                                | close-coupled                                                                          |
| p.4         | Chrome slide bar + hand shower                                                         | Shower + bathtub                              | —                                                                                      |
| p.5         | Shower mixer (top), bath mixer (middle), basin mixer (bottom right)                    | As listed                                     | concealed shower mixer                                                                 |
| p.6         | Double-bowl stainless sink                                                             | Kitchen                                       | 2 × 37×40 bowls                                                                        |
| p.7         | Stainless pull-out faucet                                                              | Kitchen                                       | —                                                                                      |
| p.8         | Hand-held countertop sample + wall tile **R13060GLR231217** (30/60 gloss, marble look) | Backsplash on the east and south kitchen runs | —                                                                                      |
| p.9 + photo | Light cool-white / pale-grey quartz, very fine micro-speckle, polished                 | Kitchen counter                               | colour from the close-up photo (lit area #B2B7B4 → #E4E7E5), ~0.5 % specks, semi-gloss |
| p.10        | Matte off-white cabinets "לבן טפי"                                                     | Kitchen cabinets                              | #EFEDE7, matte                                                                         |
| —           | Clean white interior doors (buyer instruction)                                         | All interior doors incl. the mamad steel door | entrance security door unchanged                                                       |

## 4. Conceptual placeholders (tag: _Conceptual placeholder_, orange)

- Storey height of 3.15 m, which puts floor 12 at about 37.8 m above ground; window sill and head heights
- Room ceilings (section 1) and the finishes of the lobby and floor-12 corridor (spec 2.9); lift numbering; smoke doors shown held open
- Neighbour interiors (masked)
- Site context: positions of buildings outside plot 224 and of the coastline and Carmel are approximate; Sammy Ofer Stadium is placed from the OSM stadium centroid and the site render (centre ≈ 217 m W / 79 m S of the tower)
- Parking: walking route from stall 36 to the Bldg 19 lifts (≈ 92 m) is inferred; the aisle slope (31.50 → 34.05) is modelled flat; the ramp location is approximate
- All furniture (tag: _AI Proposal_)

## 5. Presentation layer (visual fidelity upgrade)

This layer changes rendering only. Room dimensions, wall geometry, floor 12, the garage, site orientation, sun path and hotspots are the same as in sections 1–4.

- **Not in the spec, so tagged _AI Proposal_:** kitchen wall cabinets with LED strip; cooktop, oven, hood and fridge models; sheer curtains; the lighting layout (recessed downlights, pendant, lamps).
- **Collider changes:** the vitrine is shown half open, so its closed glass half now blocks walking. The beds use their true footprints, including the headboard (bed collider x 0.30–2.42).
- **Material assumptions:** procedural textures are tiled in real units. Porcelain 60×60 with 2 mm joints; R10 _Puzzle_ 33×33; wood-look plank 20×120; marble-look 30/60 in running bond; quartz with about 0.5 % specks; matte lacquer with 3 mm reveals; plaster #f5f4f0.
- **Lighting:** windowless rooms (bathrooms, hall, corridor) keep their lights on in daylight, as in a staged viewing.
