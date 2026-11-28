# agentic-room-designer

**A multi-agent virtual interior designer that checks its own work before a customer sees it.**

A furniture or home-design product with 3D room visualization needs three agents:

- one that ingests products from the web and generates their 3D assets;
- one that understands a customer's space from photos and a scan;
- one that designs the room from the catalogue, the brief and the space.

The hard part is not making these agents talk. It is that every number they work with can be wrong:

- a retailer page lists the 2-seat sofa's size under the 3-seat;
- a US page states inches;
- a photo makes a wall look 15 cm longer than it is;
- a sofa fits the room but not the turn in the stairwell.

This repository builds those agents in TypeScript plus a fourth one most products lack, **"Will it fit?"**, which checks that each piece can get from the street into the room. The models read and suggest; code decides. Everything is measured on a simulated world that knows the right answers, against a model working alone and a single agent with a self-check.

![The same room with the model alone and with the agents](docs/viewer.png)

## Results

<!-- results:start -->
- **Designs a customer would see that fail in the real room:** 1.5% with the agents and code checks, against 95.5% for the model alone, 93.8% for a frontier model alone and 86.5% for a single agent with a self-check.
- **Returns and failed deliveries:** 0.8 per 100 designs, against 67 for the model alone. Cost per 1,000 designs including returns, designer review and model calls: €4,462 against €91,235.
- **Catalogue from the web:** 0.4% of the records the platform uses have a dimension more than 2 cm off, against 18.9% when the model reads the first page it finds and 16.0% for a single agent. Every 3D asset is built only from checked dimensions.
- **What it costs:** 18.8% of designs go to a human designer and the customer takes 2.68 extra photos per room; 79.8% of designs are right first time with no person involved (model alone: 4.5%).

Split: **held-out** · seeds 101–110 (10 simulated catalogues and cities, 400 rooms) · code `d6db44199fcd3d4b` · config `854aeaffc5a98c20`. Mean ± standard deviation across seeds. Every design saw the same products, pages, rooms and customers.

#### 1. Room designs, per 100 designs

| Design | Fail in the real room | Shown to customer and wrong | Right first time | Sent to a designer | Returns | Failed deliveries | Must-haves placed | Style match | Extra photos per room | Model € per design | Cost per 1,000 designs |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Model alone: reads the first matching page, the scan and photos, places the furniture | 95.5 ± 2.3% | 95.5 ± 2.3% | 4.5 ± 2.3% | 0.0 ± 0.0% | 18.5 | 48.3 | 100.0% | 84.4% | 0.00 | €0.035 | €91,235 |
| Model alone, frontier model | 93.8 ± 4.9% | 93.8 ± 4.9% | 6.3 ± 4.9% | 0.0 ± 0.0% | 18.5 | 41.3 | 100.0% | 89.1% | 0.00 | €0.174 | €82,974 |
| Single agent: search, scan and a self-check | 86.5 ± 5.9% | 86.5 ± 5.9% | 13.5 ± 5.9% | 0.0 ± 0.0% | 20.0 | 47.5 | 100.0% | 84.3% | 0.00 | €0.038 | €93,038 |
| **Agents + code checks (this repo)** | 8.3 ± 3.1% | 1.5 ± 1.3% | 79.8 ± 6.3% | 18.8 ± 6.8% | 0.0 | 0.8 | 97.0% | 81.3% | 2.68 | €0.046 | €4,462 |
| Ablation: first matching page, no cross-checking | 33.8 ± 12.3% | 24.8 ± 11.9% | 59.3 ± 12.6% | 16.0 ± 7.3% | 2.3 | 6.0 | 97.5% | 77.7% | 3.16 | €0.047 | €14,297 |
| Ablation: no tape-measure photo for uncertain walls | 7.8 ± 4.3% | 1.8 ± 2.1% | 72.3 ± 7.9% | 26.0 ± 7.5% | 0.0 | 0.8 | 94.5% | 81.0% | 2.22 | €0.056 | €5,831 |
| Ablation: no margin for room uncertainty | 18.3 ± 7.4% | 8.0 ± 4.5% | 71.8 ± 11.4% | 20.3 ± 7.8% | 0.0 | 0.5 | 97.2% | 81.5% | 2.77 | €0.044 | €4,441 |
| Ablation: no delivery-path check | 36.0 ± 6.6% | 28.0 ± 5.6% | 61.3 ± 5.8% | 10.8 ± 5.0% | 0.0 | 36.3 | 98.5% | 85.6% | 0.55 | €0.039 | €45,555 |

#### 2. Catalogue ingestion from the web

| Catalogue built by | Records usable for design | Usable records with a dimension > 2 cm off | 3D assets built at the wrong size | Model € per 1,000 products |
|---|---:|---:|---:|---:|
| Model alone: reads the first matching page, the scan and photos, places the furniture | 94.5 ± 0.9% | 18.9 ± 2.7% | 18.9% | €2.34 |
| Model alone, frontier model | 93.0 ± 1.6% | 15.4 ± 1.6% | 15.4% | €11.72 |
| Single agent: search, scan and a self-check | 90.1 ± 2.1% | 16.0 ± 2.8% | 16.0% | €2.34 |
| **Agent: search, schema extraction, unit and swap repair, cross-source agreement** | 88.3 ± 2.0% | 0.4 ± 0.5% | 0.4% | €7.82 |
| Agent, first matching page only | 90.1 ± 2.1% | 16.0 ± 2.8% | 16.0% | €2.34 |

#### 3. What goes wrong in the real room, per 100 designs

| Design | out of room | overlap | door swing | blocks window | radiator | column | no access | door unreachable | room estimate error (cm) | radiators missed |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Model alone: reads the first matching page, the scan and photos, places the furniture | 117.0 | 90.0 | 14.5 | 27.3 | 21.8 | 5.0 | 87.3 | 6.3 | 2.4 | 1.3% |
| Model alone, frontier model | 107.0 | 71.5 | 10.8 | 16.5 | 12.3 | 5.5 | 75.8 | 6.3 | 1.9 | 0.2% |
| Single agent: search, scan and a self-check | 84.5 | 67.8 | 14.5 | 11.3 | 11.8 | 6.0 | 88.5 | 6.3 | 2.4 | 2.0% |
| **Agents + code checks (this repo)** | 0.0 | 0.3 | 0.0 | 0.5 | 0.3 | 0.0 | 10.5 | 0.5 | 0.6 | 0.8% |

#### Dev seeds vs held-out seeds (agents + code checks)

| Metric | Dev | Held-out |
|---|---:|---:|
| Fail in the real room (%) | 9.00 | 8.25 |
| Shown to customer and wrong (%) | 3.50 | 1.50 |
| Sent to a designer (%) | 13.50 | 18.75 |
| Catalogue records off by > 2 cm (%) | 0.63 | 0.45 |
| Extra photos per room | 2.94 | 2.68 |
<!-- results:end -->

The dashboard in `apps/web` shows the same numbers. Its example room comes from dev seed 2 (`npm run example`), so it can be regenerated without touching the held-out seeds. Run `npm run web:dev` to open it.

![Dashboard](docs/dashboard.png)

## How a design is made

```
merchandising: "Nordhem Oslo sofa, 3-seat"            customer: brief + phone scan + 4 photos + "how do we get in?"
        │                                                         │
  Catalogue agent                                           Room agent
  search ─ read pages (model, schema allows "not stated")   read photos (model) + fuse with scan (code)
  code: units, plausible ranges, swaps, sites agreeing      code: uncertainty per wall → one tape-measure photo if > 3 cm
  → verified size + parametric 3D asset                     → room with doors, swings, windows, radiators, columns
        │                                                         │
        └──────────────────────────┬──────────────────────────────┘
                                   ▼
  Stylist (model) picks pieces in style ─▶ Budget (code) drops nice-to-haves, steps prices down
  ─▶ Will it fit? (code) street → stairs → doors → hallway corner, asks for a measured photo when it is tight
  ─▶ Planner (model) suggests walls ─▶ Solver (code) places pieces, inflated by room uncertainty, 60 cm walking paths
  ─▶ Repair (code) smaller size of the same product, then another product ─▶ Review: ready, or sent to a designer
```

| Agent | The model does | Code does |
|---|---|---|
| Catalogue ingestion | reads each product page into a schema | filters search results, converts units, rejects implausible values, detects width/depth swaps, needs two independent sites (or the maker) to agree, builds the 3D asset |
| Room | reads walls, doors, windows, radiators from photos | fuses with the scan, keeps a standard deviation per wall, asks for a tape-measure photo, widens uncertain openings, assumes a radiator under a window when photos show none |
| Stylist / planner | chooses products in the brief's style, suggests walls | keeps the choice inside verified, deliverable products and the budget |
| Will it fit? | – | door, corner and turning-stair physics on the customer's answers with a margin; asks for a measured photo when a piece clears by less than 6 cm |
| Solver and repair | – | places every piece so nothing overlaps, blocks a door swing, covers a radiator or window, or cuts off a walking path; tries a smaller size, then another product, then flags a person |

A live `AnthropicModel` (forced tool calls, zod-validated) runs the text tasks behind the same `Model` interface. The evaluation runs on a simulated model so it can be scored against the truth.

## How it is measured

- `src/world` generates, from a seed:
  - a catalogue of 12 categories with size variants and flat-packed pieces;
  - a web of maker, retailer and marketplace pages with the errors real pages have;
  - homes with rooms, openings and a way in (building door, stairs, apartment door, hallway corner, room door);
  - phone scans with holes, photos, and customers who round widths or measure the door leaf instead of the opening.
- A simulated model reads pages and photos with configurable error rates (`config/world.yaml`).
- Each design meets the same world:
  - the model alone;
  - a frontier model alone;
  - a single agent with a self-check;
  - the platform;
  - the platform with one part switched off.
- Scoring uses the truth:
  - each design's chosen products are placed at their real sizes in the real room;
  - each piece is sent down the real way in.
- Dev seeds 1–5 are for development. Held-out seeds 101–110 are run once, and their results are locked by sha256 (`reports/heldout.lock`); CI checks the lock.

## Run it

```bash
npm ci
npm test                 # 36 tests: geometry, agents, invariants, evaluation, live adapter
npm run smoke            # all designs on one seed
npm run eval:dev         # dev seeds, then the report
npm run ard -- design --seed 2 --home h2-3      # one room, every agent step
npm run ard -- ingest --seed 3 --sku f3-0-v0    # one product, its sources and verdict
npm run web:dev          # dashboard and 3D viewer
```

## Layout

| Path | What |
|---|---|
| `src/core` | types, geometry (layout checks, circulation, corner physics), placement candidates, 3D assets, the agent/world boundary |
| `src/agents` | catalogue, room, fit, designer, layout solver, baselines, live Anthropic adapter |
| `src/world` | simulated catalogue, web, homes, customers and model; holds the truth |
| `src/eval` | designs compared, scoring against truth, held-out lock, report |
| `apps/web` | React + three.js + Framer Motion dashboard and room viewer |
| `config` | `world.yaml` (simulation), `platform.yaml` (agents), `costs.yaml` (reports) |
| `docs/adr` | decisions: model reads/code decides, the simulated world, catalogue trust, delivery physics, uncertainty |

## Limits

- **Everything is simulated.** Products, pages, homes and customers come from the generator. So do the model's mistakes, at rates I set in `config/world.yaml`. The numbers show how the designs compare under those assumptions, not what a real company would see.
- **Photos.** The live adapter handles the text tasks. Reading real photos and 3D reconstructions needs a vision model and real data, so photo reading only runs on the simulated model.
- **Rooms are rectangles.** Columns are allowed. Layout quality is judged by hard constraints and style match, not by taste.
- **The delivery physics is a 2D approximation** of a 3D manoeuvre (ADR 4).
