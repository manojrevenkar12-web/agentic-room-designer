/**
 * Catalogue ingestion agent. The model reads product pages into a schema; code decides which numbers
 * to trust: units are normalised, values outside what a category can measure are rejected or repaired,
 * width/depth swaps are detected, and dimensions count as verified only when independent sites agree.
 */
import { buildAsset } from "../core/assets.js";
import type { Environment, IngestRequest, Model, Page, PageFacts } from "../core/env.js";
import type { CatalogRecord, Category, Dims, DimsStatus } from "../core/types.js";
import type { PlatformConfig } from "./config.js";

export interface IngestOptions {
  /** cross-check sources; false = take the first matching page (ablation) */
  reconcile: boolean;
  /** schema allows null for values the page does not state */
  strict: boolean;
  /** filter search results by title before reading them */
  filterTitles: boolean;
}

export const PLATFORM_INGEST: IngestOptions = { reconcile: true, strict: true, filterTitles: true };

interface Reading {
  page: Page;
  facts: PageFacts;
  dims: Partial<Dims>;
  pkg: Partial<Dims> | null;
  notes: string[];
}

const KEYS = ["w", "d", "h"] as const;

function toCm(v: Partial<Dims> | null, unit: PageFacts["unit"]): Partial<Dims> {
  const out: Partial<Dims> = {};
  if (!v) return out;
  for (const k of KEYS)
    if (typeof v[k] === "number") out[k] = unit === "in" ? Math.round(v[k]! * 2.54 * 2) / 2 : v[k]!;
  return out;
}

function inRange(v: number, r: [number, number]): boolean {
  return v >= r[0] && v <= r[1];
}

/** Repair a reading that is only plausible in the other unit; drop values that are plausible in neither. */
function sanitize(d: Partial<Dims>, category: Category, cfg: PlatformConfig, notes: string[]): Partial<Dims> {
  const plaus = cfg.catalog.plausible[category];
  const present = KEYS.filter((k) => d[k] !== undefined);
  if (present.length === 0) return d;
  const ok = (x: Partial<Dims>) =>
    KEYS.filter((k) => x[k] !== undefined).every((k) => inRange(x[k]!, plaus[k]));
  if (ok(d)) return d;
  const asInches: Partial<Dims> = {};
  for (const k of present) asInches[k] = Math.round(d[k]! * 2.54 * 2) / 2;
  if (ok(asInches)) {
    notes.push("values were inches read as cm; converted");
    return asInches;
  }
  const out: Partial<Dims> = {};
  for (const k of present) if (inRange(d[k]!, plaus[k])) out[k] = d[k]!;
  notes.push("dropped values outside the category's plausible range");
  return out;
}

function close(a: number, b: number, tol: number): boolean {
  return Math.abs(a - b) <= tol;
}

interface Vote {
  value: number;
  domains: Set<string>;
  maker: boolean;
}

function vote(readings: Reading[], key: keyof Dims, tol: number): Vote[] {
  const clusters: Array<{ values: number[]; domains: Set<string>; maker: boolean }> = [];
  for (const r of readings) {
    const v = r.dims[key];
    if (v === undefined) continue;
    const c = clusters.find((x) => close(median(x.values), v, tol));
    const isMaker = r.notes.includes("maker");
    if (c) {
      c.values.push(v);
      c.domains.add(r.page.domain);
      c.maker ||= isMaker;
    } else clusters.push({ values: [v], domains: new Set([r.page.domain]), maker: isMaker });
  }
  return clusters
    .map((c) => ({ value: median(c.values), domains: c.domains, maker: c.maker }))
    .sort((a, b) => b.domains.size - a.domains.size || Number(b.maker) - Number(a.maker));
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export interface IngestTrace {
  sku: string;
  pagesFound: number;
  pagesRead: number;
  status: DimsStatus;
  notes: string[];
}

/** The variant labels the search results show for this family, so pages that do not say which variant they describe can be set aside. */
function familyHasOtherVariants(titles: string[], req: IngestRequest): boolean {
  const base = `${req.brand} ${req.family}`.toLowerCase();
  return titles.some((t) => {
    const lower = t.toLowerCase();
    return lower.startsWith(base) && lower.length > base.length && !lower.includes(req.variant.toLowerCase());
  });
}

export async function ingest(
  env: Environment,
  model: Model,
  req: IngestRequest,
  cfg: PlatformConfig,
  opts: IngestOptions = PLATFORM_INGEST,
): Promise<{ record: CatalogRecord; trace: IngestTrace }> {
  const query = `${req.brand} ${req.family} ${req.variant}`;
  const refs = env.search(query);
  const notes: string[] = [];
  const brandFamily = `${req.brand} ${req.family}`.toLowerCase();
  let candidates = opts.filterTitles
    ? refs.filter((r) => r.title.toLowerCase().startsWith(brandFamily))
    : refs;
  const otherVariants = familyHasOtherVariants(
    refs.map((r) => r.title),
    req,
  );
  if (opts.filterTitles) {
    // Drop pages whose title names a different variant of this family.
    candidates = candidates.filter((r) => {
      const rest = r.title.toLowerCase().slice(brandFamily.length).trim();
      return rest === "" || rest === req.variant.toLowerCase();
    });
  }
  if (!opts.reconcile) candidates = candidates.slice(0, 1);

  const pages = candidates.map((r) => env.fetchPage(r.id));
  const facts = await Promise.all(
    pages.map((page) => model.run({ kind: "extract_page", page, strict: opts.strict })),
  );
  const makerDomain = `${req.brand.toLowerCase().replace(/[^a-z]/g, "")}.com`;
  let readings: Reading[] = pages.map((page, i) => {
    const f = facts[i]!;
    const rnotes: string[] = page.domain === makerDomain ? ["maker"] : [];
    const dims = opts.reconcile
      ? sanitize(toCm(f.dims, f.unit), req.category, cfg, rnotes)
      : toCm(f.dims, f.unit);
    const pkg = f.packageDims ? toCm(f.packageDims, f.unit) : null;
    return { page, facts: f, dims, pkg, notes: rnotes };
  });

  if (opts.reconcile && otherVariants) {
    const before = readings.length;
    readings = readings.filter((r) => r.facts.variant === req.variant || r.notes.includes("maker"));
    if (readings.length < before)
      notes.push(`${before - readings.length} page(s) did not say which size they describe; set aside`);
  }

  const tol = cfg.catalog.agree_tolerance_cm;
  let dims: Dims | null = null;
  let status: DimsStatus = "missing";

  if (!opts.reconcile) {
    const r = readings[0];
    if (r && KEYS.every((k) => r.dims[k] !== undefined)) {
      dims = { w: r.dims.w!, d: r.dims.d!, h: r.dims.h! };
      status = "single_source";
    }
  } else if (readings.length > 0) {
    // Detect width/depth swaps against a first consensus.
    const first = { w: vote(readings, "w", tol)[0], d: vote(readings, "d", tol)[0] };
    for (const r of readings) {
      if (first.w && first.d && r.dims.w !== undefined && r.dims.d !== undefined) {
        const straight = close(r.dims.w, first.w.value, tol) && close(r.dims.d, first.d.value, tol);
        const swapped = close(r.dims.d, first.w.value, tol) && close(r.dims.w, first.d.value, tol);
        if (!straight && swapped && first.w.domains.size > 1) {
          [r.dims.w, r.dims.d] = [r.dims.d, r.dims.w];
          r.notes.push("width and depth were swapped");
        }
      }
    }
    const votes = { w: vote(readings, "w", tol), d: vote(readings, "d", tol), h: vote(readings, "h", tol) };
    const best = { w: votes.w[0], d: votes.d[0], h: votes.h[0] };
    if (best.w && best.d && best.h) {
      dims = { w: best.w.value, d: best.d.value, h: best.h.value };
      const need = cfg.catalog.min_independent_sources;
      const agreed = KEYS.every(
        (k) => best[k]!.domains.size >= need && (votes[k][1]?.domains.size ?? 0) < best[k]!.domains.size,
      );
      const makerOnly =
        cfg.catalog.trust_manufacturer_alone &&
        KEYS.every(
          (k) => best[k]!.maker && (votes[k][1]?.domains.size ?? 0) < Math.max(2, best[k]!.domains.size),
        );
      status = agreed ? "verified" : makerOnly ? "single_source" : "unsure";
      if (status === "unsure") notes.push("sources disagree or too few independent sources");
    } else if (best.w || best.d || best.h) {
      status = "unsure";
      notes.push("some dimensions are not stated anywhere");
      dims = { w: best.w?.value ?? 0, d: best.d?.value ?? 0, h: best.h?.value ?? 0 };
      if (!dims.w || !dims.d || !dims.h) dims = null;
    }
  }

  // Delivery format: flat-packed by majority; the package size is only trusted when it is stated.
  const flatVotes = readings.map((r) => r.facts.flatpack).filter((x): x is boolean => x !== null);
  const flatpack = flatVotes.length ? flatVotes.filter(Boolean).length * 2 > flatVotes.length : null;
  const pkgs = readings
    .map((r) => r.pkg)
    .filter((p): p is Partial<Dims> => !!p && KEYS.every((k) => p[k] !== undefined));
  const pkg = pkgs.length ? pkgs.sort((a, b) => b.w! * b.d! - a.w! * a.d!)[0]! : null;
  const diags = readings
    .map((r) =>
      r.facts.diagonal === null
        ? null
        : r.facts.unit === "in"
          ? Math.round(r.facts.diagonal * 2.54)
          : r.facts.diagonal,
    )
    .filter((x): x is number => x !== null && x > 30 && x < 120);
  const prices = readings.map((r) => r.facts.price).filter((p): p is number => p !== null);
  const record: CatalogRecord = {
    productId: req.sku,
    familyId: req.sku.replace(/-v\d+$/, ""),
    name: `${req.brand} ${req.family} ${req.variant}`,
    brand: req.brand,
    category: req.category,
    style: req.style,
    color: req.color,
    price: prices.length ? median(prices) : null,
    dims,
    dimsStatus: status,
    flatpack,
    packageDims: pkg ? { w: pkg.w!, d: pkg.d!, h: pkg.h! } : null,
    diagonalDepth: diags.length ? Math.max(...diags) : null,
    sources: readings.map((r) => r.page.url),
    notes: [...notes, ...readings.flatMap((r) => r.notes.filter((n) => n !== "maker"))],
    asset: null,
  };
  if (dims && (status === "verified" || status === "single_source"))
    record.asset = buildAsset(req.sku, req.category, dims, record.color);
  return {
    record,
    trace: { sku: req.sku, pagesFound: refs.length, pagesRead: pages.length, status, notes: record.notes },
  };
}
