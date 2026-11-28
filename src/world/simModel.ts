/**
 * A simulated language model. It reads pages and photos and reasons about space the way a capable
 * but fallible model does: it misreads units, invents values a schema does not allow to be empty,
 * misjudges lengths in photos and forgets constraints when it places furniture by itself.
 * It lives in the world because it needs the truth to simulate reading; agents only see the Model interface.
 */
import type {
  Intent,
  LayoutDraft,
  MeasureReading,
  Model,
  ModelOutput,
  ModelTask,
  PageFacts,
  PhotoReading,
  Pick,
  Usage,
} from "../core/env.js";
import { checkLayout, DEFAULT_CHECK, footprint, overlaps, wallBand, wallLength } from "../core/geometry.js";
import {
  anchorFor,
  type ItemSpec,
  PLACE_ORDER,
  RELATIVE,
  relativeCandidates,
  wallCandidates,
  wallsByPreference,
} from "../core/placement.js";
import { Rng, round } from "../core/rng.js";
import type { Category, Dims, Placement, RoomGeometry, WallId } from "../core/types.js";
import type { ModelProfile } from "./config.js";
import type { World } from "./world.js";

const TYPICAL: Record<Category, Dims> = {
  sofa: { w: 200, d: 90, h: 82 },
  armchair: { w: 80, d: 82, h: 85 },
  coffee_table: { w: 100, d: 55, h: 42 },
  tv_unit: { w: 160, d: 40, h: 50 },
  bookcase: { w: 80, d: 33, h: 180 },
  rug: { w: 200, d: 140, h: 1 },
  floor_lamp: { w: 35, d: 35, h: 160 },
  sideboard: { w: 160, d: 45, h: 80 },
  bed: { w: 170, d: 210, h: 95 },
  nightstand: { w: 45, d: 40, h: 52 },
  wardrobe: { w: 150, d: 58, h: 215 },
  desk: { w: 120, d: 65, h: 74 },
};

const BUDGET_SHARE: Partial<Record<Category, number>> = {
  sofa: 0.35,
  bed: 0.35,
  wardrobe: 0.25,
  desk: 0.3,
  tv_unit: 0.12,
  sideboard: 0.15,
  bookcase: 0.15,
  armchair: 0.15,
  coffee_table: 0.1,
  rug: 0.1,
  nightstand: 0.05,
  floor_lamp: 0.05,
};

export class SimModel implements Model {
  private u: Usage = { calls: 0, tokensIn: 0, tokensOut: 0, costEur: 0, ms: 0 };
  private n = 0;

  constructor(
    readonly name: string,
    private readonly world: World,
    private readonly p: ModelProfile,
    private readonly salt = "",
  ) {}

  usage(): Usage {
    return { ...this.u };
  }

  async run<T extends ModelTask>(task: T): Promise<ModelOutput<T["kind"]>> {
    const rng = Rng.derive(this.world.seed, `${this.name}:${this.salt}:${task.kind}:${this.n++}`);
    const out = this.dispatch(task, rng);
    const tokensIn = Math.ceil(JSON.stringify(task).length / 4) + 350;
    const tokensOut = Math.ceil(JSON.stringify(out).length / 4) + 40;
    this.u.calls++;
    this.u.tokensIn += tokensIn;
    this.u.tokensOut += tokensOut;
    this.u.costEur +=
      (tokensIn * this.p.cost_in_per_mtok_eur + tokensOut * this.p.cost_out_per_mtok_eur) / 1e6;
    this.u.ms += this.p.ms_per_call + tokensOut * this.p.ms_per_out_token;
    return out as ModelOutput<T["kind"]>;
  }

  private dispatch(task: ModelTask, rng: Rng): unknown {
    switch (task.kind) {
      case "extract_page":
        return this.extract(task.page.id, task.strict, rng);
      case "read_photo":
        return this.readPhoto(task.homeId, task.photo.walls, rng);
      case "read_measure":
        return this.readMeasure(task.homeId, task.photo.target ?? "", rng);
      case "pick_products":
        return this.pick(task, rng);
      case "plan_intents":
        return this.intents(task.room, task.items, rng);
      case "draft_layout":
        return this.draft(task.room, task.items, rng, false);
      case "self_check":
        return this.selfCheck(task.room, task.draft, task.items, rng);
    }
  }

  private extract(pageId: string, strict: boolean, rng: Rng): PageFacts {
    const page = this.world.page(pageId);
    const s = page.stated;
    const claimed = this.world.product(page.claimsProductId);
    const out: PageFacts = {
      ...s,
      dims: s.dims ? { ...s.dims } : null,
      packageDims: s.packageDims ? { ...s.packageDims } : null,
    };
    if (out.unit === "in" && rng.chance(this.p.read_unit_confusion * 3)) out.unit = "cm";
    else if (rng.chance(this.p.read_unit_confusion)) out.unit = out.unit === "cm" ? "in" : "cm";
    if (out.dims && rng.chance(this.p.read_swap_wd) && out.dims.w !== undefined && out.dims.d !== undefined) {
      [out.dims.w, out.dims.d] = [out.dims.d, out.dims.w];
    }
    const fab = strict ? this.p.fabricate_missing_strict : this.p.fabricate_missing_loose;
    const typical = TYPICAL[claimed.category];
    const scale = out.unit === "in" ? 1 / 2.54 : 1;
    if (!out.dims) {
      if (rng.chance(fab))
        out.dims = { w: round(typical.w * scale), d: round(typical.d * scale), h: round(typical.h * scale) };
    } else {
      for (const k of ["w", "d", "h"] as const) {
        if (out.dims[k] === undefined && rng.chance(fab))
          out.dims[k] = round(typical[k] * rng.uniform(0.85, 1.15) * scale);
      }
    }
    if (!strict && out.variant === null && rng.chance(0.5)) out.variant = claimed.variant;
    return out;
  }

  private readPhoto(homeId: string, walls: WallId[], rng: Rng): PhotoReading {
    const room = this.world.home(homeId).room;
    const sd = this.p.photo_length_rel_sd;
    const r: PhotoReading = { walls: [], doors: [], windows: [], radiators: [], columns: [] };
    for (const wall of walls) {
      const len = wallLength(room, wall);
      r.walls.push({ wall, length: round(len * (1 + rng.normal(0, sd))) });
      for (const d of room.doors.filter((x) => x.wall === wall)) {
        r.doors.push({
          wall,
          offset: round(d.offset * (1 + rng.normal(0, sd))),
          width: round(d.width * (1 + rng.normal(0, sd / 2))),
          entrance: d.entrance,
        });
      }
      for (const w of room.windows.filter((x) => x.wall === wall)) {
        r.windows.push({
          wall,
          offset: round(w.offset * (1 + rng.normal(0, sd))),
          width: round(w.width * (1 + rng.normal(0, sd))),
          sill: round(w.sill + rng.normal(0, 5)),
        });
      }
      for (const x of room.radiators.filter((q) => q.wall === wall)) {
        if (!rng.chance(this.p.photo_radiator_missed)) {
          r.radiators.push({
            wall,
            offset: round(x.offset * (1 + rng.normal(0, sd))),
            width: round(x.width * (1 + rng.normal(0, sd))),
            depth: x.depth,
          });
        }
      }
      if (rng.chance(this.p.photo_feature_hallucinated)) {
        r.windows.push({ wall, offset: round(rng.uniform(30, len - 150)), width: 100, sill: 85 });
      }
    }
    for (const c of room.columns) {
      const near: WallId = c.x < room.width / 2 ? 3 : 1;
      if (walls.includes(near))
        r.columns.push({
          x: round(c.x * (1 + rng.normal(0, sd))),
          y: round(c.y * (1 + rng.normal(0, sd))),
          w: c.w,
          d: c.d,
        });
    }
    return r;
  }

  private readMeasure(homeId: string, target: string, rng: Rng): MeasureReading {
    const home = this.world.home(homeId);
    if (target.startsWith("wall:")) {
      const wall = Number(target.slice(5)) as WallId;
      return { target, value: round(wallLength(home.room, wall) + rng.normal(0, 0.4), 0.5) };
    }
    if (target.startsWith("path:")) {
      const label = target.slice(5);
      const step = home.path.find((s) => s.label === label);
      if (!step) return { target, value: 0 };
      const v = step.kind === "turn" ? Math.min(step.a, step.b) : step.width;
      return { target, value: round(v + rng.normal(0, 0.4), 0.5) };
    }
    return { target, value: 0 };
  }

  private pick(task: Extract<ModelTask, { kind: "pick_products" }>, rng: Rng): Pick[] {
    const ignoreBudget = rng.chance(this.p.ignores_budget);
    const out: Pick[] = [];
    for (const category of [...task.brief.must, ...task.brief.nice]) {
      let pool = task.candidates.filter((c) => c.category === category && !task.avoid.includes(c.productId));
      if (pool.length === 0) continue;
      const inStyle = pool.filter((c) => c.style === task.brief.style);
      if (inStyle.length && !rng.chance(this.p.style_mistake)) pool = inStyle;
      const target = task.brief.budget * (BUDGET_SHARE[category] ?? 0.1);
      const chosen = ignoreBudget
        ? [...pool].sort((a, b) => b.price - a.price)[0]!
        : [...pool].sort((a, b) => Math.abs(a.price - target) - Math.abs(b.price - target))[
            rng.int(0, Math.min(1, pool.length - 1))
          ]!;
      out.push({ category, productId: chosen.productId });
    }
    return out;
  }

  private intents(room: RoomGeometry, items: Array<{ key: string; category: Category }>, rng: Rng): Intent[] {
    const walls = wallsByPreference(room);
    return items.map((it) => {
      if (RELATIVE.has(it.category)) return { key: it.key, wall: null, note: "relative to its anchor" };
      const tall = ["wardrobe", "bookcase"].includes(it.category);
      const windowWall = room.windows[0]?.wall;
      const wall =
        tall && windowWall !== undefined && rng.chance(this.p.forgets_window)
          ? windowWall
          : rng.chance(0.8)
            ? walls[0]!
            : rng.pick(walls);
      return { key: it.key, wall, note: tall ? "tall piece on a solid wall" : "main wall" };
    });
  }

  /** The model placing furniture by itself: sensible defaults, but it forgets constraints. */
  private draft(room: RoomGeometry, items: ItemSpec[], rng: Rng, careful: boolean): LayoutDraft {
    const respect = {
      swing: careful || !rng.chance(this.p.forgets_door_swing),
      radiator: careful || !rng.chance(this.p.forgets_radiator),
      window: careful || !rng.chance(this.p.forgets_window),
    };
    const placed: Placement[] = [];
    const ordered = [...items].sort(
      (a, b) => PLACE_ORDER.indexOf(a.category) - PLACE_ORDER.indexOf(b.category),
    );
    for (const item of ordered) {
      const p = this.placeOne(room, item, placed, respect);
      placed.push(p);
    }
    const noise = careful ? this.p.spatial_noise_cm / 2 : this.p.spatial_noise_cm;
    return {
      // Models snap pieces to walls but misjudge where along the wall they end up.
      placements: placed.map((p) => {
        const free = RELATIVE.has(p.category);
        const alongX = p.rot === 0 || p.rot === 180;
        return {
          key: p.key,
          productId: p.productId,
          x: round(p.x + (free || alongX ? rng.normal(0, noise) : 0)),
          y: round(p.y + (free || !alongX ? rng.normal(0, noise) : 0)),
          rot: p.rot,
        };
      }),
    };
  }

  private placeOne(
    room: RoomGeometry,
    item: ItemSpec,
    placed: Placement[],
    respect: { swing: boolean; radiator: boolean; window: boolean },
  ): Placement {
    const solid = placed.filter((p) => p.category !== "rug");
    const ok = (c: Placement) => {
      const f = footprint(c);
      if (f.x0 < 0 || f.y0 < 0 || f.x1 > room.width || f.y1 > room.length) return false;
      if (c.category !== "rug" && solid.some((p) => overlaps(f, footprint(p)))) return false;
      if (c.category === "rug") return true;
      if (
        respect.swing &&
        room.doors.some((d) =>
          overlaps(f, wallBand(room, d.wall, d.offset, d.width, d.swingsIn ? d.width : 20)),
        )
      )
        return false;
      if (
        !respect.swing &&
        room.doors.some((d) => overlaps(f, wallBand(room, d.wall, d.offset, d.width, 20)))
      )
        return false;
      if (
        respect.radiator &&
        room.radiators.some((r) => overlaps(f, wallBand(room, r.wall, r.offset, r.width, r.depth + 10)))
      )
        return false;
      if (
        respect.window &&
        room.windows.some(
          (w) => c.dims.h > w.sill && overlaps(f, wallBand(room, w.wall, w.offset, w.width, 30)),
        )
      )
        return false;
      return true;
    };
    const cands = RELATIVE.has(item.category)
      ? [
          ...relativeCandidates(room, item, anchorFor(item.category, placed)),
          ...wallCandidates(room, item, wallsByPreference(room), 20),
        ]
      : wallCandidates(room, item, wallsByPreference(room), 10);
    const hit = cands.find(ok);
    if (hit) return hit;
    // A model asked for a layout rarely says "it does not fit": it puts the piece somewhere anyway.
    return (
      cands[0] ?? {
        key: item.key,
        productId: item.productId,
        category: item.category,
        dims: item.dims,
        x: room.width / 2,
        y: room.length / 2,
        rot: 0,
      }
    );
  }

  private selfCheck(room: RoomGeometry, draft: LayoutDraft, items: ItemSpec[], rng: Rng): LayoutDraft {
    const byKey = new Map(items.map((i) => [i.key, i]));
    const current: Placement[] = draft.placements.map((p) => {
      const it = byKey.get(p.key)!;
      return { ...p, category: it.category, dims: it.dims };
    });
    const violations = checkLayout(room, current, { ...DEFAULT_CHECK, cell: 10 });
    const flagged = new Set<string>();
    for (const v of violations) {
      const key = current.find((p) => p.productId === v.productId)?.key;
      if (key && rng.chance(this.p.self_check_recall)) flagged.add(key);
    }
    if (flagged.size === 0) return draft;
    const keep = current.filter((p) => !flagged.has(p.key));
    for (const key of flagged) {
      keep.push(this.placeOne(room, byKey.get(key)!, keep, { swing: true, radiator: true, window: true }));
    }
    return {
      placements: keep.map((p) => ({ key: p.key, productId: p.productId, x: p.x, y: p.y, rot: p.rot })),
    };
  }
}
