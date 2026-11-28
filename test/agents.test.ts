import { beforeAll, describe, expect, it } from "vitest";
import { ingest } from "../src/agents/catalogAgent.js";
import { loadPlatformConfig } from "../src/agents/config.js";
import { designRoom, PLATFORM } from "../src/agents/designer.js";
import { FitAgent, shippingDims } from "../src/agents/fitAgent.js";
import { estimateRoom } from "../src/agents/roomAgent.js";
import { checkLayout, DEFAULT_CHECK } from "../src/core/geometry.js";
import type { CatalogRecord } from "../src/core/types.js";
import { DESIGNS } from "../src/eval/designs.js";
import { buildCatalog } from "../src/eval/run.js";
import { loadWorldConfig } from "../src/world/config.js";
import { SimModel } from "../src/world/simModel.js";
import { World } from "../src/world/world.js";

const cfg = loadPlatformConfig();
const wcfg = loadWorldConfig();
const world = new World(11, wcfg, 12);
let catalog: CatalogRecord[] = [];

beforeAll(async () => {
  catalog = (await buildCatalog(world, DESIGNS.find((d) => d.id === "platform")!, cfg)).records;
});

describe("catalogue agent", () => {
  it("only lets checked dimensions through, and they are right", () => {
    const usable = catalog.filter(
      (r) => r.dims && (r.dimsStatus === "verified" || r.dimsStatus === "single_source"),
    );
    expect(usable.length / catalog.length).toBeGreaterThan(0.7);
    const wrong = usable.filter((r) =>
      (["w", "d", "h"] as const).some((k) => Math.abs(r.dims![k] - world.product(r.productId).dims[k]) > 2),
    );
    expect(wrong.length / usable.length).toBeLessThan(0.03);
  });

  it("builds a 3D asset only for checked records", () => {
    for (const r of catalog) {
      if (r.asset) expect(["verified", "single_source"]).toContain(r.dimsStatus);
    }
  });

  it("is worse when it trusts the first page", async () => {
    const model = new SimModel("first-page", world, wcfg.model.standard);
    let wrong = 0;
    let n = 0;
    for (const req of world.ingestQueue().slice(0, 120)) {
      const { record } = await ingest(world, model, req, cfg, {
        reconcile: false,
        strict: false,
        filterTitles: true,
      });
      if (!record.dims) continue;
      n++;
      if (
        (["w", "d", "h"] as const).some((k) => Math.abs(record.dims![k] - world.product(req.sku).dims[k]) > 2)
      )
        wrong++;
    }
    expect(wrong / n).toBeGreaterThan(0.05);
  });
});

describe("room agent", () => {
  it("asks for a tape-measure photo when there is no scan, and ends up within a few cm", async () => {
    const home = world.homes.find((h) => !h.hasScan) ?? world.homes[0]!;
    const model = new SimModel("room", world, wcfg.model.standard);
    const est = await estimateRoom(world, model, home.id, cfg);
    if (!home.hasScan) expect(est.extraPhotos).toBeGreaterThan(0);
    expect(Math.abs(est.geometry.width - home.room.width)).toBeLessThan(4);
    expect(Math.abs(est.geometry.length - home.room.length)).toBeLessThan(4);
  });
});

describe("fit agent", () => {
  it("ships rugs rolled and flat-packed pieces in their box", () => {
    const rug = catalog.find((r) => r.category === "rug" && r.dims)!;
    expect(shippingDims(rug).d).toBe(25);
    const flat = catalog.find((r) => r.flatpack && r.packageDims && r.dims);
    if (flat) expect(shippingDims(flat)).toEqual(flat.packageDims);
  });

  it("never approves a piece that cannot really get in", async () => {
    const model = new SimModel("fit", world, wcfg.model.standard);
    for (const home of world.homes.slice(0, 6)) {
      const fit = new FitAgent(world, model, home.id, cfg);
      for (const r of catalog.filter((x) => x.dims && x.dimsStatus === "verified").slice(0, 40)) {
        const res = await fit.check(r);
        if (res.ok) {
          const { canDeliver } = await import("../src/core/geometry.js");
          expect(
            canDeliver(world.product(r.productId).shipDims, home.path).ok,
            `${r.name} in ${home.id}`,
          ).toBe(true);
        }
      }
    }
  });
});

describe("designer", () => {
  it("returns layouts that pass every hard check on its own room estimate", async () => {
    const model = new SimModel("design", world, wcfg.model.standard);
    for (const home of world.homes.slice(0, 8)) {
      const out = await designRoom(world, model, home.id, home.brief, catalog, cfg, PLATFORM);
      const open = checkLayout(out.room.geometry, out.design.placements, DEFAULT_CHECK);
      if (open.length) expect(out.design.needsReview).toBe(true);
      expect(out.trace.at(-1)!.agent).toBe("review");
    }
  });
});
