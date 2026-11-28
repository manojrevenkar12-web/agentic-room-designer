/** Scores designs and catalogue records against the world's truth. Only the evaluation reads truth. */
import type { DesignOutcome } from "../agents/designer.js";
import { solveLayout } from "../agents/layout.js";
import { canDeliver, checkLayout, DEFAULT_CHECK, type ViolationCode } from "../core/geometry.js";
import type { CatalogRecord, Placement } from "../core/types.js";
import type { World } from "../world/world.js";

export const DIM_TOLERANCE_CM = 2;

export interface CatalogScore {
  products: number;
  usable: number;
  wrongUsable: number;
  unsure: number;
  missing: number;
  assets: number;
  wrongAssets: number;
  wrongProduct: number;
}

export function scoreCatalog(
  world: World,
  catalog: CatalogRecord[],
  usableStatuses: Set<string>,
): CatalogScore {
  const s: CatalogScore = {
    products: catalog.length,
    usable: 0,
    wrongUsable: 0,
    unsure: 0,
    missing: 0,
    assets: 0,
    wrongAssets: 0,
    wrongProduct: 0,
  };
  for (const r of catalog) {
    const truth = world.product(r.productId);
    if (r.dimsStatus === "unsure") s.unsure++;
    if (r.dimsStatus === "missing" || !r.dims) s.missing++;
    const usable = !!r.dims && usableStatuses.has(r.dimsStatus);
    if (!usable) continue;
    s.usable++;
    const wrong = (["w", "d", "h"] as const).some(
      (k) => Math.abs(r.dims![k] - truth.dims[k]) > DIM_TOLERANCE_CM,
    );
    if (wrong) s.wrongUsable++;
    if (r.asset) {
      s.assets++;
      if (wrong) s.wrongAssets++;
    }
  }
  return s;
}

export interface DesignScore {
  invalid: boolean;
  violations: Partial<Record<ViolationCode, number>>;
  fitReturns: number;
  failedDeliveries: number;
  overBudget: boolean;
  mustCoverage: number;
  styleMatch: number;
  review: boolean;
  /** shown to the customer without a person and still wrong in the real room */
  escaped: boolean;
  /** shown to the customer without a person and right */
  rightFirstTime: boolean;
  wallErrorCm: number;
  radiatorsMissed: number;
  radiators: number;
  customerPhotos: number;
}

export function scoreDesign(world: World, outcome: DesignOutcome): DesignScore {
  const home = world.home(outcome.design.homeId);
  const truth = home.room;
  const brief = home.brief;
  const placements: Placement[] = outcome.design.placements.map((p) => ({
    ...p,
    dims: world.product(p.productId).dims,
  }));
  const violations = checkLayout(truth, placements, DEFAULT_CHECK);
  const byCode: Partial<Record<ViolationCode, number>> = {};
  for (const v of violations) byCode[v.code] = (byCode[v.code] ?? 0) + 1;
  const unique = [...new Set(placements.map((p) => p.productId))];
  // A piece is returned when it cannot get in, or when no arrangement of the order fits the real room.
  // A wrong plan alone is not a return: the customer can move things around.
  let fitReturns = 0;
  if (violations.length > 0) {
    const items = placements.map((p) => ({
      key: p.key,
      productId: p.productId,
      category: p.category,
      dims: p.dims,
      must: true,
      wall: null,
    }));
    fitReturns = solveLayout(truth, items, 0, { ...DEFAULT_CHECK, cell: 10 }).unplaced.length;
  }
  let failedDeliveries = 0;
  for (const id of unique) if (!canDeliver(world.product(id).shipDims, home.path).ok) failedDeliveries++;
  const truePrice = placements.reduce((a, p) => a + world.product(p.productId).price, 0);
  const cats = new Set(placements.map((p) => p.category));
  const mustCoverage = brief.must.filter((c) => cats.has(c)).length / brief.must.length;
  const styleMatch = placements.length
    ? placements.filter((p) => world.product(p.productId).style === brief.style).length / placements.length
    : 0;
  const invalid = violations.length > 0 || failedDeliveries > 0;
  const est = outcome.room.geometry;
  const radiatorsMissed = truth.radiators.filter(
    (r) => !est.radiators.some((e) => e.wall === r.wall && Math.abs(e.offset - r.offset) < 40),
  ).length;
  const review = outcome.design.needsReview;
  return {
    invalid,
    violations: byCode,
    fitReturns,
    failedDeliveries,
    overBudget: truePrice > brief.budget,
    mustCoverage,
    styleMatch,
    review,
    escaped: !review && invalid,
    rightFirstTime: !review && !invalid && mustCoverage === 1,
    wallErrorCm: (Math.abs(est.width - truth.width) + Math.abs(est.length - truth.length)) / 2,
    radiatorsMissed,
    radiators: truth.radiators.length,
    customerPhotos: outcome.customerPhotos,
  };
}
