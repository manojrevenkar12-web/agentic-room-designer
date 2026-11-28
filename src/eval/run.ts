import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { baselineDesign } from "../agents/baselines.js";
import { ingest } from "../agents/catalogAgent.js";
import { loadPlatformConfig, type PlatformConfig } from "../agents/config.js";
import { type DesignOutcome, designRoom } from "../agents/designer.js";
import type { CatalogRecord } from "../core/types.js";
import { loadWorldConfig, readText } from "../world/config.js";
import { SimModel } from "../world/simModel.js";
import { World } from "../world/world.js";
import { DESIGNS, type DesignSpec, ingestOptionsOf } from "./designs.js";
import { type CatalogScore, type DesignScore, scoreCatalog, scoreDesign } from "./metrics.js";

const root = fileURLToPath(new URL("../../", import.meta.url));

export const SPLITS = {
  dev: { seeds: [1, 2, 3, 4, 5], homes: 40 },
  heldout: { seeds: [101, 102, 103, 104, 105, 106, 107, 108, 109, 110], homes: 40 },
  smoke: { seeds: [7], homes: 8 },
} as const;
export type Split = keyof typeof SPLITS;

export interface Costs {
  return_cost_eur: number;
  failed_delivery_eur: number;
  designer_review_minutes: number;
  designer_hourly_eur: number;
  manual_asset_eur: number;
  customer_photo_minutes: number;
}

export function loadCosts(): Costs {
  return parse(readText("costs.yaml")) as Costs;
}

export interface SeedRow {
  seed: number;
  design: string;
  catalog: CatalogScore & { costEur: number; calls: number };
  designs: number;
  invalidPct: number;
  escapedPct: number;
  rightFirstTimePct: number;
  reviewPct: number;
  fitReturnsPer100: number;
  failedDeliveriesPer100: number;
  overBudgetPct: number;
  mustCoveragePct: number;
  styleMatchPct: number;
  wallErrorCm: number;
  radiatorsMissedPct: number;
  customerPhotosPerDesign: number;
  modelCostPerDesignEur: number;
  modelSecondsPerDesign: number;
  violationsPer100: Record<string, number>;
  wrongDimsPct: number;
  usablePct: number;
  wrongAssetsPct: number;
  costPer1000DesignsEur: number;
}

function pct(n: number, d: number): number {
  return d ? (100 * n) / d : 0;
}

export async function buildCatalog(
  world: World,
  spec: DesignSpec,
  cfg: PlatformConfig,
): Promise<{ records: CatalogRecord[]; model: SimModel }> {
  const model = new SimModel(`ingest-${spec.model}`, world, world.cfg.model[spec.model]);
  const opts = ingestOptionsOf(spec);
  const records: CatalogRecord[] = [];
  for (const req of world.ingestQueue()) records.push((await ingest(world, model, req, cfg, opts)).record);
  return { records, model };
}

export async function runDesignOnHome(
  world: World,
  spec: DesignSpec,
  model: SimModel,
  catalog: CatalogRecord[],
  homeId: string,
  cfg: PlatformConfig,
): Promise<DesignOutcome> {
  const home = world.home(homeId);
  if (spec.platform) return designRoom(world, model, homeId, home.brief, catalog, cfg, spec.platform);
  return baselineDesign(world, model, homeId, home.brief, catalog, cfg, spec.baseline!);
}

export interface SeedResult {
  rows: SeedRow[];
  examples: Array<{ design: string; outcome: DesignOutcome; score: DesignScore }>;
}

export async function runSeed(
  seed: number,
  homes: number,
  designs: DesignSpec[] = DESIGNS,
  keepExamplesFor: string[] = [],
): Promise<SeedResult> {
  const wcfg = loadWorldConfig();
  const cfg = loadPlatformConfig();
  const costs = loadCosts();
  const world = new World(seed, wcfg, homes);
  const catalogs = new Map<string, { records: CatalogRecord[]; model: SimModel }>();
  const rows: SeedRow[] = [];
  const examples: SeedResult["examples"] = [];
  for (const spec of designs) {
    const key = `${spec.model}:${JSON.stringify(ingestOptionsOf(spec))}`;
    if (!catalogs.has(key)) catalogs.set(key, await buildCatalog(world, spec, cfg));
    const { records, model: ingestModel } = catalogs.get(key)!;
    const usable = new Set(
      spec.platform && ingestOptionsOf(spec).reconcile
        ? ["verified", "single_source"]
        : ["verified", "single_source", "unsure"],
    );
    const cat = scoreCatalog(world, records, usable);
    const iu = ingestModel.usage();
    const model = new SimModel(spec.id, world, wcfg.model[spec.model]);
    const scores: DesignScore[] = [];
    for (const home of world.homes) {
      const outcome = await runDesignOnHome(world, spec, model, records, home.id, cfg);
      const score = scoreDesign(world, outcome);
      scores.push(score);
      if (keepExamplesFor.includes(home.id)) examples.push({ design: spec.id, outcome, score });
    }
    const u = model.usage();
    const n = scores.length;
    const sum = (f: (s: DesignScore) => number) => scores.reduce((a, s) => a + f(s), 0);
    const codes: Record<string, number> = {};
    for (const s of scores)
      for (const [k, v] of Object.entries(s.violations)) codes[k] = (codes[k] ?? 0) + v!;
    for (const k of Object.keys(codes)) codes[k] = (100 * codes[k]!) / n;
    const radiators = sum((s) => s.radiators);
    const reviewPct = pct(
      sum((s) => Number(s.review)),
      n,
    );
    const fitReturns = sum((s) => s.fitReturns);
    const failed = sum((s) => s.failedDeliveries);
    const photos = sum((s) => s.customerPhotos);
    const costPer1000 =
      ((fitReturns * costs.return_cost_eur + failed * costs.failed_delivery_eur) / n) * 1000 +
      (reviewPct / 100) * 1000 * (costs.designer_review_minutes / 60) * costs.designer_hourly_eur +
      (u.costEur / n) * 1000;
    rows.push({
      seed,
      design: spec.id,
      catalog: { ...cat, costEur: iu.costEur, calls: iu.calls },
      designs: n,
      invalidPct: pct(
        sum((s) => Number(s.invalid)),
        n,
      ),
      escapedPct: pct(
        sum((s) => Number(s.escaped)),
        n,
      ),
      rightFirstTimePct: pct(
        sum((s) => Number(s.rightFirstTime)),
        n,
      ),
      reviewPct,
      fitReturnsPer100: (100 * fitReturns) / n,
      failedDeliveriesPer100: (100 * failed) / n,
      overBudgetPct: pct(
        sum((s) => Number(s.overBudget)),
        n,
      ),
      mustCoveragePct: (100 * sum((s) => s.mustCoverage)) / n,
      styleMatchPct: (100 * sum((s) => s.styleMatch)) / n,
      wallErrorCm: sum((s) => s.wallErrorCm) / n,
      radiatorsMissedPct: pct(
        sum((s) => s.radiatorsMissed),
        radiators,
      ),
      customerPhotosPerDesign: photos / n,
      modelCostPerDesignEur: u.costEur / n,
      modelSecondsPerDesign: u.ms / 1000 / n,
      violationsPer100: codes,
      wrongDimsPct: pct(cat.wrongUsable, cat.usable),
      usablePct: pct(cat.usable, cat.products),
      wrongAssetsPct: pct(cat.wrongAssets, cat.assets),
      costPer1000DesignsEur: costPer1000,
    });
  }
  return { rows, examples };
}

export interface Summary {
  design: string;
  label: string;
  group: string;
  mean: Record<string, number>;
  sd: Record<string, number>;
  violations: Record<string, number>;
}

const FIELDS = [
  "invalidPct",
  "escapedPct",
  "rightFirstTimePct",
  "reviewPct",
  "fitReturnsPer100",
  "failedDeliveriesPer100",
  "overBudgetPct",
  "mustCoveragePct",
  "styleMatchPct",
  "wallErrorCm",
  "radiatorsMissedPct",
  "customerPhotosPerDesign",
  "modelCostPerDesignEur",
  "modelSecondsPerDesign",
  "wrongDimsPct",
  "usablePct",
  "wrongAssetsPct",
  "costPer1000DesignsEur",
] as const;

export function summarize(rows: SeedRow[]): Summary[] {
  return DESIGNS.filter((d) => rows.some((r) => r.design === d.id)).map((d) => {
    const rs = rows.filter((r) => r.design === d.id);
    const mean: Record<string, number> = {};
    const sd: Record<string, number> = {};
    for (const f of FIELDS) {
      const xs = rs.map((r) => r[f] as number);
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      mean[f] = m;
      sd[f] = xs.length > 1 ? Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)) : 0;
    }
    const violations: Record<string, number> = {};
    for (const r of rs)
      for (const [k, v] of Object.entries(r.violationsPer100))
        violations[k] = (violations[k] ?? 0) + v / rs.length;
    const catCost = rs.reduce((a, r) => a + (1000 * r.catalog.costEur) / r.catalog.products, 0) / rs.length;
    mean.catalogCostPer1000Eur = catCost;
    return { design: d.id, label: d.label, group: d.group, mean, sd, violations };
  });
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export function codeHash(): string {
  const h = createHash("sha256");
  for (const f of walk(join(root, "src")).sort()) h.update(readFileSync(f));
  return h.digest("hex").slice(0, 16);
}

export function configHash(): string {
  const h = createHash("sha256");
  for (const f of ["world.yaml", "platform.yaml", "costs.yaml"]) h.update(readText(f));
  return h.digest("hex").slice(0, 16);
}
