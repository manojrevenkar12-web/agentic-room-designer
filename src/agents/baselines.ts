/**
 * The designs the platform is compared against, built from the same model and tools.
 *   model alone   one model reads the first matching page, the scan and the photos, and places the furniture itself
 *   single agent  one agent with search, the scan and a self-check pass, but no code that verifies its numbers
 */
import type { Environment, Model } from "../core/env.js";
import type { Brief, CatalogRecord, Category, Design, Placement } from "../core/types.js";
import type { IngestOptions } from "./catalogAgent.js";
import type { PlatformConfig } from "./config.js";
import type { DesignOutcome, TraceStep } from "./designer.js";
import { estimateRoom, type RoomOptions } from "./roomAgent.js";

export interface BaselineOptions {
  ingest: IngestOptions;
  room: RoomOptions;
  selfCheck: boolean;
}

/** Same inputs as the platform (search results, scan, photos), one model call per step, no checks. */
export const MODEL_ALONE: BaselineOptions = {
  ingest: { reconcile: false, strict: false, filterTitles: true },
  room: { useScan: true, askForMeasure: false },
  selfCheck: false,
};

/** One agent with the same tools that re-reads its own layout once and fixes what it notices. */
export const SINGLE_AGENT: BaselineOptions = {
  ingest: { reconcile: false, strict: true, filterTitles: true },
  room: { useScan: true, askForMeasure: false },
  selfCheck: true,
};

const QUANTITY: Partial<Record<Category, number>> = { nightstand: 2 };

export async function baselineDesign(
  env: Environment,
  model: Model,
  homeId: string,
  brief: Brief,
  catalog: CatalogRecord[],
  cfg: PlatformConfig,
  opts: BaselineOptions,
): Promise<DesignOutcome> {
  const trace: TraceStep[] = [];
  const room = await estimateRoom(env, model, homeId, cfg, opts.room);
  const records = catalog.filter((r) => r.dims && r.price !== null);
  const byId = new Map(records.map((r) => [r.productId, r]));
  const picks = await model.run({
    kind: "pick_products",
    brief,
    candidates: records.map((r) => ({
      productId: r.productId,
      category: r.category,
      style: r.style,
      price: r.price ?? 0,
      name: r.name,
    })),
    avoid: [],
  });
  const items = picks.flatMap((p) =>
    Array.from({ length: QUANTITY[p.category] ?? 1 }, (_, i) => ({
      key: `${p.category}#${i + 1}`,
      productId: p.productId,
      category: p.category,
      dims: byId.get(p.productId)!.dims!,
    })),
  );
  let draft = await model.run({ kind: "draft_layout", brief, room: room.geometry, items });
  trace.push({ agent: "planner", action: `model placed ${draft.placements.length} pieces` });
  if (opts.selfCheck) {
    draft = await model.run({ kind: "self_check", room: room.geometry, draft, items });
    trace.push({ agent: "review", action: "model re-read its own layout" });
  }
  const byKey = new Map(items.map((i) => [i.key, i]));
  const placements: Placement[] = draft.placements.map((p) => ({
    ...p,
    category: byKey.get(p.key)!.category,
    dims: byKey.get(p.key)!.dims,
  }));
  const total = placements.reduce((a, p) => a + (byId.get(p.productId)?.price ?? 0), 0);
  const design: Design = { homeId, briefId: brief.id, placements, total, flags: [], needsReview: false };
  return { design, room, trace, customerPhotos: 0 };
}
