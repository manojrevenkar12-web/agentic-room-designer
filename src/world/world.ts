import type {
  Environment,
  IngestRequest,
  Page,
  PageRef,
  PhotoRef,
  ReportedStep,
  ScanResult,
} from "../core/env.js";
import { wallLength } from "../core/geometry.js";
import { Rng, round } from "../core/rng.js";
import type { WallId } from "../core/types.js";
import type { WorldConfig } from "./config.js";
import { generateHomes, type Home } from "./homes.js";
import { generatePages, generateProducts, type TruthPage, type TruthProduct } from "./products.js";

/** The simulated world: products, the web about them, homes and customers. Holds the truth. */
export class World implements Environment {
  readonly products: TruthProduct[];
  readonly pages: TruthPage[];
  readonly homes: Home[];
  private readonly productById: Map<string, TruthProduct>;
  private readonly pageById: Map<string, TruthPage>;
  private readonly homeById: Map<string, Home>;
  private readonly scans = new Map<string, ScanResult | null>();
  private readonly reported = new Map<string, ReportedStep[]>();
  /** customer effort the agents caused */
  readonly requests = { measurePhotos: 0, pathMeasures: 0 };

  constructor(
    readonly seed: number,
    readonly cfg: WorldConfig,
    homeCount: number,
  ) {
    this.products = generateProducts(seed, cfg);
    this.pages = generatePages(seed, this.products, cfg);
    this.homes = generateHomes(seed, homeCount, cfg);
    this.productById = new Map(this.products.map((p) => [p.id, p]));
    this.pageById = new Map(this.pages.map((p) => [p.id, p]));
    this.homeById = new Map(this.homes.map((h) => [h.id, h]));
  }

  product(id: string): TruthProduct {
    const p = this.productById.get(id);
    if (!p) throw new Error(`unknown product ${id}`);
    return p;
  }

  page(id: string): TruthPage {
    const p = this.pageById.get(id);
    if (!p) throw new Error(`unknown page ${id}`);
    return p;
  }

  home(id: string): Home {
    const h = this.homeById.get(id);
    if (!h) throw new Error(`unknown home ${id}`);
    return h;
  }

  /** What the merchandising team asks the platform to ingest: a name, not a spec. */
  ingestQueue(): IngestRequest[] {
    return this.products.map((p) => ({
      sku: p.id,
      brand: p.brand,
      family: p.family,
      variant: p.variant,
      category: p.category,
      style: p.style,
      color: p.color,
    }));
  }

  resetRequests(): void {
    this.requests.measurePhotos = 0;
    this.requests.pathMeasures = 0;
  }

  // ------------------------------------------------------------ Environment

  search(query: string): PageRef[] {
    const q = query.toLowerCase();
    const hits = this.pages.filter((p) => {
      const claimed = this.product(p.claimsProductId);
      return q.includes(claimed.brand.toLowerCase()) && q.includes(claimed.family.toLowerCase());
    });
    const rng = Rng.derive(this.seed, `search:${q}`);
    const out: PageRef[] = hits.map(({ id, url, domain, title }) => ({ id, url, domain, title }));
    if (hits.length > 0 && rng.chance(this.cfg.web.lookalike_in_search)) {
      const cat = this.product(hits[0]!.claimsProductId).category;
      const others = this.pages.filter(
        (p) => this.product(p.claimsProductId).category === cat && !hits.includes(p),
      );
      if (others.length) {
        const o = rng.pick(others);
        out.push({ id: o.id, url: o.url, domain: o.domain, title: o.title });
      }
    }
    return rng.shuffle(out);
  }

  fetchPage(id: string): Page {
    const p = this.page(id);
    return { id: p.id, url: p.url, domain: p.domain, title: p.title, text: p.text };
  }

  scan(homeId: string): ScanResult | null {
    if (this.scans.has(homeId)) return this.scans.get(homeId)!;
    const home = this.home(homeId);
    if (!home.hasScan) {
      this.scans.set(homeId, null);
      return null;
    }
    const o = this.cfg.observation;
    const rng = Rng.derive(this.seed, `scan:${homeId}`);
    const r = home.room;
    const walls = ([0, 1, 2, 3] as WallId[]).map((w) =>
      rng.chance(o.scan_wall_hole) ? null : round(wallLength(r, w) + rng.normal(0, o.scan_wall_sd), 0.5),
    );
    const scan: ScanResult = {
      width: walls[0] ?? walls[2] ?? null,
      length: walls[1] ?? walls[3] ?? null,
      walls,
      height: round(r.height + rng.normal(0, 1)),
      doors: r.doors.map((d) => ({
        ...d,
        offset: round(d.offset + rng.normal(0, o.scan_door_sd)),
        width: round(d.width + rng.normal(0, o.scan_door_sd)),
      })),
      windows: r.windows.map((w) => ({
        ...w,
        offset: round(w.offset + rng.normal(0, o.scan_window_sd)),
        width: round(w.width + rng.normal(0, o.scan_window_sd)),
        sill: round(w.sill + rng.normal(0, 3)),
      })),
      radiators: r.radiators.filter(() => !rng.chance(o.scan_radiator_missed)).map((x) => ({ ...x })),
      columns: r.columns.filter(() => !rng.chance(o.scan_column_missed)).map((x) => ({ ...x })),
    };
    this.scans.set(homeId, scan);
    return scan;
  }

  photos(homeId: string): PhotoRef[] {
    const pairs: WallId[][] = [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
    ];
    return pairs
      .slice(0, this.cfg.observation.photos_per_room)
      .map((walls, i) => ({ id: `ph-${homeId}-${i}`, walls, kind: "room" }));
  }

  requestMeasurePhoto(homeId: string, target: string): PhotoRef {
    this.requests.measurePhotos++;
    return { id: `m-${homeId}-${target}`, walls: [], kind: "measure", target };
  }

  reportedPath(homeId: string): ReportedStep[] {
    if (this.reported.has(homeId)) return this.reported.get(homeId)!;
    const home = this.home(homeId);
    const o = this.cfg.observation;
    const rng = Rng.derive(this.seed, `path:${homeId}`);
    const steps = home.path.map((s): ReportedStep => {
      const unknown = rng.chance(o.customer_path_unknown);
      const roundTo = (v: number) => round(v, o.customer_path_rounding);
      if (s.kind === "door") {
        const leaf = rng.chance(o.customer_reports_leaf) ? 4 : 0;
        return {
          label: s.label,
          kind: s.kind,
          width: unknown ? null : roundTo(s.width + leaf),
          height: rng.chance(0.6) ? null : roundTo(s.height),
          turn: false,
        };
      }
      if (s.kind === "turn") {
        return {
          label: s.label,
          kind: s.kind,
          width: unknown ? null : roundTo(Math.min(s.a, s.b) + (rng.chance(0.3) ? 5 : 0)),
          height: null,
          turn: true,
        };
      }
      return {
        label: s.label,
        kind: s.kind,
        width: unknown ? null : roundTo(s.width),
        height: rng.chance(0.5) ? null : roundTo(s.headroom),
        turn: s.turn,
      };
    });
    this.reported.set(homeId, steps);
    return steps;
  }

  requestPathMeasure(homeId: string, label: string): PhotoRef {
    this.requests.pathMeasures++;
    return { id: `m-${homeId}-path:${label}`, walls: [], kind: "measure", target: `path:${label}` };
  }
}
