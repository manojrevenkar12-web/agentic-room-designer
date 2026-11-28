/**
 * Virtual interior designer: several agents, one decision maker.
 *   stylist (model)  picks products that match the brief from the verified catalogue
 *   budget (code)    keeps the total inside the budget, dropping nice-to-haves first
 *   fit (code)       checks every piece can get from the street into the room
 *   planner (model)  says which wall each piece should go on
 *   solver (code)    finds positions that meet every hard constraint, with margins for uncertainty
 *   repair (code)    tries a smaller size of the same product, then another product, then flags a person
 */
import type { Candidate, Environment, Model } from "../core/env.js";
import { checkLayout, DEFAULT_CHECK } from "../core/geometry.js";
import type { Brief, CatalogRecord, Category, Design, RoomEstimate } from "../core/types.js";
import { type IngestOptions, PLATFORM_INGEST } from "./catalogAgent.js";
import type { PlatformConfig } from "./config.js";
import { FitAgent } from "./fitAgent.js";
import { type SolverItem, solveLayout } from "./layout.js";
import { estimateRoom, PLATFORM_ROOM, type RoomOptions } from "./roomAgent.js";

export interface PlatformOptions {
  ingest: IngestOptions;
  room: RoomOptions;
  deliveryCheck: boolean;
  margins: boolean;
  repairs: boolean;
}

export const PLATFORM: PlatformOptions = {
  ingest: PLATFORM_INGEST,
  room: PLATFORM_ROOM,
  deliveryCheck: true,
  margins: true,
  repairs: true,
};

export interface TraceStep {
  agent: "room" | "stylist" | "budget" | "fit" | "planner" | "solver" | "repair" | "review";
  action: string;
}

export interface DesignOutcome {
  design: Design;
  room: RoomEstimate;
  trace: TraceStep[];
  customerPhotos: number;
}

const QUANTITY: Partial<Record<Category, number>> = { nightstand: 2 };

function usableRecords(catalog: CatalogRecord[], opts: PlatformOptions): CatalogRecord[] {
  return catalog.filter(
    (r) =>
      r.dims &&
      r.price !== null &&
      (!opts.ingest.reconcile || r.dimsStatus === "verified" || r.dimsStatus === "single_source"),
  );
}

function toCandidate(r: CatalogRecord): Candidate {
  return { productId: r.productId, category: r.category, style: r.style, price: r.price ?? 0, name: r.name };
}

export async function designRoom(
  env: Environment,
  model: Model,
  homeId: string,
  brief: Brief,
  catalog: CatalogRecord[],
  cfg: PlatformConfig,
  opts: PlatformOptions = PLATFORM,
): Promise<DesignOutcome> {
  const trace: TraceStep[] = [];
  const room = await estimateRoom(env, model, homeId, cfg, opts.room);
  trace.push({
    agent: "room",
    action: `${room.geometry.width}×${room.geometry.length} cm, ±${Math.max(...room.wallSd).toFixed(1)} cm, ${room.extraPhotos} extra photo(s)`,
  });

  const records = usableRecords(catalog, opts);
  const byId = new Map(catalog.map((r) => [r.productId, r]));
  const candidates = records.map(toCandidate);
  const avoid: string[] = [];
  const flags: string[] = [];
  const fit = new FitAgent(env, model, homeId, cfg);

  // Stylist
  const picks = new Map<Category, string>();
  for (const p of await model.run({ kind: "pick_products", brief, candidates, avoid }))
    picks.set(p.category, p.productId);
  trace.push({ agent: "stylist", action: `picked ${picks.size} pieces in ${brief.style} style` });

  const repick = async (category: Category, pool: Candidate[] = candidates): Promise<string | null> => {
    const narrowed: Brief = { ...brief, must: [category], nice: [] };
    const out = await model.run({ kind: "pick_products", brief: narrowed, candidates: pool, avoid });
    return out[0]?.productId ?? null;
  };
  /** Code narrows the choice to pieces that can get in; the stylist chooses among them. */
  const deliverable = async (category: Category): Promise<Candidate[]> => {
    const pool: Candidate[] = [];
    for (const c of candidates.filter((x) => x.category === category && !avoid.includes(x.productId))) {
      if ((await fit.check(byId.get(c.productId)!)).ok) pool.push(c);
    }
    return pool;
  };
  const price = (id: string) => (byId.get(id)?.price ?? 0) * (QUANTITY[byId.get(id)!.category] ?? 1);
  const total = () => [...picks.values()].reduce((a, id) => a + price(id), 0);

  // Budget: drop nice-to-haves (most expensive first), then ask for cheaper must-haves.
  if (total() > brief.budget) {
    for (const cat of [...brief.nice].sort((a, b) => price(picks.get(b) ?? "") - price(picks.get(a) ?? ""))) {
      if (total() <= brief.budget) break;
      if (picks.has(cat)) {
        picks.delete(cat);
        trace.push({ agent: "budget", action: `dropped the ${cat} to stay within €${brief.budget}` });
      }
    }
    // Step the most expensive pieces down one price notch at a time, in style when possible.
    const tried = new Set<string>();
    for (let round = 0; round < 10 && total() > brief.budget; round++) {
      const entry = [...picks.entries()]
        .filter(([c]) => !tried.has(c))
        .sort((a, b) => price(b[1]) - price(a[1]))[0];
      if (!entry) break;
      const [cat, id] = entry;
      const cheaperThan = (c: Candidate) =>
        c.category === cat && !avoid.includes(c.productId) && c.price < (byId.get(id)?.price ?? 0);
      const pool = candidates.filter(cheaperThan).sort((a, b) => b.price - a.price);
      const cheaper = pool.find((c) => c.style === brief.style) ?? pool[0];
      if (!cheaper) {
        tried.add(cat);
        continue;
      }
      avoid.push(id);
      picks.set(cat, cheaper.productId);
      trace.push({
        agent: "budget",
        action: `swapped the ${cat} for a cheaper one${cheaper.style === brief.style ? "" : " in another style"}`,
      });
    }
    if (total() > brief.budget) flags.push("over budget");
  }

  // Fit: every piece must get into the room.
  if (opts.deliveryCheck) {
    for (const [cat, id] of [...picks.entries()]) {
      let current: string | null = id;
      let passed: string | null = null;
      for (let attempt = 0; current && attempt < 4; attempt++) {
        const res = await fit.check(byId.get(current)!);
        if (res.ok) {
          passed = current;
          break;
        }
        trace.push({ agent: "fit", action: `${byId.get(current)!.name} cannot pass the ${res.failedAt}` });
        avoid.push(current);
        const pool = await deliverable(cat);
        current = pool.length ? await repick(cat, pool) : null;
      }
      if (passed) picks.set(cat, passed);
      else {
        picks.delete(cat);
        if (brief.must.includes(cat)) flags.push(`no ${cat} that can be delivered`);
      }
    }
    if (fit.measurePhotos)
      trace.push({ agent: "fit", action: `asked for ${fit.measurePhotos} measured photo(s) of the way in` });
  }

  // Planner + solver + repair
  const buildItems = (): SolverItem[] =>
    [...picks.entries()].flatMap(([cat, id]) =>
      Array.from({ length: QUANTITY[cat] ?? 1 }, (_, i) => ({
        key: `${cat}#${i + 1}`,
        productId: id,
        category: cat,
        dims: byId.get(id)!.dims!,
        must: brief.must.includes(cat),
        wall: null,
      })),
    );
  const margin = opts.margins ? cfg.layout.dims_margin_sd * Math.max(...room.wallSd) : 0;
  const checkOpts = {
    ...DEFAULT_CHECK,
    pathWidth: cfg.layout.path_width_cm,
    radiatorGap: cfg.layout.radiator_gap_cm,
    windowDepth: cfg.layout.window_depth_cm,
  };

  let items = buildItems();
  const intents = await model.run({ kind: "plan_intents", brief, room: room.geometry, items });
  const wallOf = new Map(intents.map((i) => [i.key, i.wall]));
  items = items.map((i) => ({ ...i, wall: wallOf.get(i.key) ?? null }));
  let result = solveLayout(room.geometry, items, margin, checkOpts);
  trace.push({
    agent: "solver",
    action: `placed ${result.placements.length} of ${items.length}, ${result.checked} positions checked`,
  });

  for (let r = 0; opts.repairs && r < cfg.layout.max_repairs && result.unplaced.some((u) => u.must); r++) {
    const stuck = result.unplaced.find((u) => u.must)!;
    const rec = byId.get(stuck.productId)!;
    const smaller = records
      .filter((x) => x.familyId === rec.familyId && x.dims!.w < rec.dims!.w && !avoid.includes(x.productId))
      .sort((a, b) => b.dims!.w - a.dims!.w)[0];
    avoid.push(stuck.productId);
    const next = smaller?.productId ?? (await repick(stuck.category));
    if (!next) break;
    if (opts.deliveryCheck && !(await fit.check(byId.get(next)!)).ok) continue;
    picks.set(stuck.category, next);
    trace.push({
      agent: "repair",
      action: `${stuck.category} did not fit; trying ${smaller ? "a smaller size" : "another product"}`,
    });
    items = buildItems().map((i) => ({ ...i, wall: wallOf.get(i.key) ?? null }));
    result = solveLayout(room.geometry, items, margin, checkOpts);
  }
  for (const u of result.unplaced) {
    if (u.must) flags.push(`could not place the ${u.category}`);
    else trace.push({ agent: "repair", action: `left out the ${u.category}: no room for it` });
  }

  const final = result.placements;
  const residual = checkLayout(room.geometry, final, checkOpts);
  if (residual.length) flags.push(`${residual.length} constraint(s) still open`);
  const usedUnsure = final.some((p) => byId.get(p.productId)?.dimsStatus === "unsure");
  if (usedUnsure && cfg.review.flag_unsure_dims) flags.push("uses dimensions that are not verified");
  const placedIds = new Set(final.map((p) => p.productId));
  const designTotal = [...placedIds].reduce(
    (a, id) => a + (byId.get(id)?.price ?? 0) * final.filter((p) => p.productId === id).length,
    0,
  );
  const needsReview = flags.length > 0;
  trace.push({
    agent: "review",
    action: needsReview ? `sent to a designer: ${flags.join("; ")}` : "ready for the customer",
  });
  return {
    design: { homeId, briefId: brief.id, placements: final, total: designTotal, flags, needsReview },
    room,
    trace,
    customerPhotos: room.extraPhotos + fit.measurePhotos,
  };
}
