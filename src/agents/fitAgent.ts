/**
 * "Will it fit?" agent. Checks that each piece can travel from the street to the room: building door,
 * stairs, apartment door, hallway corner, room door. It works from what the customer reported, keeps a
 * safety margin, and asks for one measured photo only where the answer depends on a few centimetres.
 */
import type { Environment, Model, ReportedStep } from "../core/env.js";
import { passesStep } from "../core/geometry.js";
import type { CatalogRecord, Dims, PathStep } from "../core/types.js";
import type { PlatformConfig } from "./config.js";

export interface FitResult {
  productId: string;
  ok: boolean;
  failedAt: string | null;
  measured: string[];
  shipDims: Dims;
}

/** What actually travels: the largest package for flat-packed items, the item itself otherwise. */
export function shippingDims(rec: CatalogRecord): Dims {
  const d = rec.dims!;
  if (rec.category === "rug") return { w: Math.min(d.w, d.d), d: 25, h: 25 }; // rolled
  if (rec.category === "sofa" || rec.category === "armchair") {
    // tilted back through openings; without a stated diagonal depth assume the full depth
    return { w: d.w, d: rec.diagonalDepth ?? Math.min(d.d, d.h), h: Math.max(d.d, d.h) };
  }
  if (rec.flatpack === true) {
    if (rec.packageDims) return rec.packageDims;
    const s = [d.w, d.d, d.h].sort((a, b) => b - a);
    return { w: s[0]! + 8, d: s[1]! + 6, h: 25 }; // unknown package: assume a generous box
  }
  return d;
}

function toStep(r: ReportedStep, measured: number | undefined, margin: number): PathStep | null {
  const width = measured !== undefined ? measured - 1 : r.width !== null ? r.width - margin : null;
  if (width === null) return null;
  if (r.kind === "door")
    return { kind: "door", label: r.label, width, height: (r.height ?? 198) - (r.height ? margin : 0) };
  if (r.kind === "turn") return { kind: "turn", label: r.label, a: width, b: width, ceiling: 240 };
  return { kind: "stairs", label: r.label, width, headroom: r.height ?? 200, turn: r.turn, landing: width };
}

function slack(dims: Dims, step: PathStep): number {
  if (!passesStep(dims, step, 0)) return -1;
  let m = 0;
  while (m < 30 && passesStep(dims, step, m + 1)) m++;
  return m;
}

export class FitAgent {
  private readonly measured = new Map<string, number>();
  measurePhotos = 0;

  constructor(
    private readonly env: Environment,
    private readonly model: Model,
    private readonly homeId: string,
    private readonly cfg: PlatformConfig,
  ) {}

  private async measure(label: string): Promise<number> {
    const cached = this.measured.get(label);
    if (cached !== undefined) return cached;
    const photo = this.env.requestPathMeasure(this.homeId, label);
    const m = await this.model.run({ kind: "read_measure", homeId: this.homeId, photo });
    this.measurePhotos++;
    this.measured.set(label, m.value);
    return m.value;
  }

  async check(rec: CatalogRecord): Promise<FitResult> {
    const dims = shippingDims(rec);
    const reported = this.env.reportedPath(this.homeId);
    const measuredLabels: string[] = [];
    for (const r of reported) {
      let step = toStep(r, this.measured.get(r.label), this.cfg.delivery.margin_cm);
      if (!step) {
        await this.measure(r.label);
        measuredLabels.push(r.label);
        step = toStep(r, this.measured.get(r.label), this.cfg.delivery.margin_cm)!;
      }
      let s = slack(dims, step);
      if (s < this.cfg.delivery.measure_when_within_cm && !this.measured.has(r.label)) {
        await this.measure(r.label);
        measuredLabels.push(r.label);
        step = toStep(r, this.measured.get(r.label), this.cfg.delivery.margin_cm)!;
        s = slack(dims, step);
      }
      if (s < 0)
        return {
          productId: rec.productId,
          ok: false,
          failedAt: r.label,
          measured: measuredLabels,
          shipDims: dims,
        };
    }
    return { productId: rec.productId, ok: true, failedAt: null, measured: measuredLabels, shipDims: dims };
  }
}
