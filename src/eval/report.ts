import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { DesignOutcome } from "../agents/designer.js";
import { buildAsset } from "../core/assets.js";
import { canDeliver, checkLayout } from "../core/geometry.js";
import type { Asset } from "../core/types.js";
import { loadWorldConfig } from "../world/config.js";
import { World } from "../world/world.js";
import { DESIGNS } from "./designs.js";
import type { DesignScore } from "./metrics.js";
import { codeHash, configHash, type SeedRow, SPLITS, type Split, type Summary, summarize } from "./run.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
export const REPORTS = `${root}reports/`;

export interface SplitReport {
  split: Split;
  seeds: number[];
  homesPerSeed: number;
  code: string;
  config: string;
  summary: Summary[];
  rows: SeedRow[];
}

export function writeSplit(split: Split, rows: SeedRow[]): SplitReport {
  const s = SPLITS[split];
  const rep: SplitReport = {
    split,
    seeds: [...s.seeds],
    homesPerSeed: s.homes,
    code: codeHash(),
    config: configHash(),
    summary: summarize(rows),
    rows,
  };
  mkdirSync(REPORTS, { recursive: true });
  writeFileSync(`${REPORTS}${split}.json`, `${JSON.stringify(rep, null, 1)}\n`);
  return rep;
}

export function readSplit(split: Split): SplitReport | null {
  const p = `${REPORTS}${split}.json`;
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as SplitReport) : null;
}

export function sha256File(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

export function writeLock(): void {
  const file = `${REPORTS}heldout.json`;
  const rep = readSplit("heldout")!;
  writeFileSync(
    `${REPORTS}heldout.lock`,
    `${JSON.stringify({ sha256: sha256File(file), code: rep.code, config: rep.config, seeds: rep.seeds, note: "held-out seeds were run once; do not tune to them" }, null, 1)}\n`,
  );
}

export function checkLock(): { ok: boolean; reason: string } {
  const lock = `${REPORTS}heldout.lock`;
  const file = `${REPORTS}heldout.json`;
  if (!existsSync(lock) || !existsSync(file)) return { ok: false, reason: "no held-out run yet" };
  const l = JSON.parse(readFileSync(lock, "utf8")) as { sha256: string };
  return sha256File(file) === l.sha256
    ? { ok: true, reason: "held-out results match the lock" }
    : { ok: false, reason: "reports/heldout.json was changed after the run" };
}

// ------------------------------------------------------------------ formatting

const f0 = (x: number) => (Math.abs(x) >= 1000 ? Math.round(x).toLocaleString("en-US") : x.toFixed(0));
const f1 = (x: number) => x.toFixed(1);
const f2 = (x: number) => x.toFixed(2);
const f3 = (x: number) => x.toFixed(3);
const pm = (s: Summary, k: string, f: (x: number) => string) => `${f(s.mean[k] ?? 0)} ± ${f(s.sd[k] ?? 0)}`;

function get(rep: SplitReport, id: string): Summary {
  const s = rep.summary.find((x) => x.design === id);
  if (!s) throw new Error(`no ${id} in ${rep.split}`);
  return s;
}

export function resultsMarkdown(held: SplitReport, dev: SplitReport | null): string {
  const P = get(held, "platform");
  const A = get(held, "model_alone");
  const F = get(held, "model_alone_frontier");
  const S = get(held, "single_agent");
  const n = held.seeds.length * held.homesPerSeed;
  const lines: string[] = [];
  lines.push(
    `- **Designs a customer would see that fail in the real room:** ${f1(P.mean.escapedPct!)}% with the agents and code checks, against ${f1(A.mean.escapedPct!)}% for the model alone, ${f1(F.mean.escapedPct!)}% for a frontier model alone and ${f1(S.mean.escapedPct!)}% for a single agent with a self-check.`,
  );
  lines.push(
    `- **Returns and failed deliveries:** ${f1(P.mean.fitReturnsPer100! + P.mean.failedDeliveriesPer100!)} per 100 designs, against ${f0(A.mean.fitReturnsPer100! + A.mean.failedDeliveriesPer100!)} for the model alone. Cost per 1,000 designs including returns, designer review and model calls: €${f0(P.mean.costPer1000DesignsEur!)} against €${f0(A.mean.costPer1000DesignsEur!)}.`,
  );
  lines.push(
    `- **Catalogue from the web:** ${f1(P.mean.wrongDimsPct!)}% of the records the platform uses have a dimension more than 2 cm off, against ${f1(A.mean.wrongDimsPct!)}% when the model reads the first page it finds and ${f1(S.mean.wrongDimsPct!)}% for a single agent. Every 3D asset is built only from checked dimensions.`,
  );
  lines.push(
    `- **What it costs:** ${f1(P.mean.reviewPct!)}% of designs go to a human designer and the customer takes ${f2(P.mean.customerPhotosPerDesign!)} extra photos per room; ${f1(P.mean.rightFirstTimePct!)}% of designs are right first time with no person involved (model alone: ${f1(A.mean.rightFirstTimePct!)}%).`,
  );
  lines.push("");
  lines.push(
    `Split: **held-out** · seeds ${held.seeds[0]}–${held.seeds[held.seeds.length - 1]} (${held.seeds.length} simulated catalogues and cities, ${n} rooms) · code \`${held.code}\` · config \`${held.config}\`. Mean ± standard deviation across seeds. Every design saw the same products, pages, rooms and customers.`,
  );
  lines.push("");
  lines.push("#### 1. Room designs, per 100 designs");
  lines.push("");
  lines.push(
    "| Design | Fail in the real room | Shown to customer and wrong | Right first time | Sent to a designer | Returns | Failed deliveries | Must-haves placed | Style match | Extra photos per room | Model € per design | Cost per 1,000 designs |",
  );
  lines.push("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
  for (const d of DESIGNS) {
    const s = held.summary.find((x) => x.design === d.id);
    if (!s) continue;
    const name = d.id === "platform" ? `**${d.label}**` : d.label;
    lines.push(
      `| ${name} | ${pm(s, "invalidPct", f1)}% | ${pm(s, "escapedPct", f1)}% | ${pm(s, "rightFirstTimePct", f1)}% | ${pm(s, "reviewPct", f1)}% | ${f1(s.mean.fitReturnsPer100!)} | ${f1(s.mean.failedDeliveriesPer100!)} | ${f1(s.mean.mustCoveragePct!)}% | ${f1(s.mean.styleMatchPct!)}% | ${f2(s.mean.customerPhotosPerDesign!)} | €${f3(s.mean.modelCostPerDesignEur!)} | €${f0(s.mean.costPer1000DesignsEur!)} |`,
    );
  }
  lines.push("");
  lines.push("#### 2. Catalogue ingestion from the web");
  lines.push("");
  lines.push(
    "| Catalogue built by | Records usable for design | Usable records with a dimension > 2 cm off | 3D assets built at the wrong size | Model € per 1,000 products |",
  );
  lines.push("|---|---:|---:|---:|---:|");
  const seen = new Set<string>();
  for (const d of DESIGNS) {
    const s = held.summary.find((x) => x.design === d.id);
    if (
      !s ||
      !["model_alone", "model_alone_frontier", "single_agent", "platform", "no_reconcile"].includes(d.id) ||
      seen.has(d.id)
    )
      continue;
    seen.add(d.id);
    const label =
      d.id === "platform"
        ? "**Agent: search, schema extraction, unit and swap repair, cross-source agreement**"
        : d.id === "no_reconcile"
          ? "Agent, first matching page only"
          : d.label;
    lines.push(
      `| ${label} | ${pm(s, "usablePct", f1)}% | ${pm(s, "wrongDimsPct", f1)}% | ${f1(s.mean.wrongAssetsPct!)}% | €${f2(s.mean.catalogCostPer1000Eur!)} |`,
    );
  }
  lines.push("");
  lines.push("#### 3. What goes wrong in the real room, per 100 designs");
  lines.push("");
  const codes = [
    "OUT_OF_ROOM",
    "OVERLAP",
    "DOOR_SWING",
    "BLOCKS_WINDOW",
    "RADIATOR",
    "COLUMN",
    "NO_ACCESS",
    "DOOR_UNREACHABLE",
  ];
  lines.push(
    `| Design | ${codes.map((c) => c.toLowerCase().replace(/_/g, " ")).join(" | ")} | room estimate error (cm) | radiators missed |`,
  );
  lines.push(`|---|${codes.map(() => "---:").join("|")}|---:|---:|`);
  for (const s of [A, F, S, P]) {
    lines.push(
      `| ${s.design === "platform" ? `**${s.label}**` : s.label} | ${codes.map((c) => f1(s.violations[c] ?? 0)).join(" | ")} | ${f1(s.mean.wallErrorCm!)} | ${f1(s.mean.radiatorsMissedPct!)}% |`,
    );
  }
  if (dev) {
    const D = get(dev, "platform");
    lines.push("");
    lines.push("#### Dev seeds vs held-out seeds (agents + code checks)");
    lines.push("");
    lines.push("| Metric | Dev | Held-out |");
    lines.push("|---|---:|---:|");
    for (const [k, label] of [
      ["invalidPct", "Fail in the real room (%)"],
      ["escapedPct", "Shown to customer and wrong (%)"],
      ["reviewPct", "Sent to a designer (%)"],
      ["wrongDimsPct", "Catalogue records off by > 2 cm (%)"],
      ["customerPhotosPerDesign", "Extra photos per room"],
    ] as const) {
      lines.push(`| ${label} | ${f2(D.mean[k]!)} | ${f2(P.mean[k]!)} |`);
    }
  }
  return lines.join("\n");
}

export function updateReadme(md: string): void {
  const p = `${root}README.md`;
  if (!existsSync(p)) return;
  const s = readFileSync(p, "utf8");
  const start = "<!-- results:start -->";
  const end = "<!-- results:end -->";
  const i = s.indexOf(start);
  const j = s.indexOf(end);
  if (i < 0 || j < 0) return;
  writeFileSync(p, `${s.slice(0, i + start.length)}\n${md}\n${s.slice(j)}`);
}

// ------------------------------------------------------------------ data for the web app

export interface ExampleItem {
  key: string;
  name: string;
  category: string;
  x: number;
  y: number;
  rot: number;
  asset: Asset;
  problems: string[];
  delivered: boolean;
  failedAt: string | null;
}

export interface ExampleDesign {
  design: string;
  label: string;
  items: ExampleItem[];
  problems: string[];
  trace: DesignOutcome["trace"];
  flags: string[];
  score: DesignScore;
}

export interface Example {
  homeId: string;
  seed: number;
  kind: string;
  brief: unknown;
  room: unknown;
  path: unknown;
  designs: ExampleDesign[];
}

export function buildExample(
  seed: number,
  homes: number,
  examples: Array<{ design: string; outcome: DesignOutcome; score: DesignScore }>,
): Example | null {
  const world = new World(seed, loadWorldConfig(), homes);
  const homeId = examples[0]?.outcome.design.homeId;
  if (!homeId) return null;
  const home = world.home(homeId);
  return {
    homeId,
    seed,
    kind: home.kind,
    brief: home.brief,
    room: home.room,
    path: home.path,
    designs: examples.map(({ design, outcome, score }) => {
      const truePlacements = outcome.design.placements.map((p) => ({
        ...p,
        dims: world.product(p.productId).dims,
      }));
      const violations = checkLayout(home.room, truePlacements);
      return {
        design,
        label: DESIGNS.find((d) => d.id === design)!.label,
        items: truePlacements.map((p) => {
          const tp = world.product(p.productId);
          const del = canDeliver(tp.shipDims, home.path);
          return {
            key: p.key,
            name: `${tp.brand} ${tp.family} ${tp.variant}`,
            category: p.category,
            x: p.x,
            y: p.y,
            rot: p.rot,
            asset: buildAsset(p.productId, p.category, tp.dims, tp.color),
            problems: violations.filter((v) => v.productId === p.productId).map((v) => v.detail),
            delivered: del.ok,
            failedAt: del.failedAt,
          };
        }),
        problems: violations.map((v) => v.detail),
        trace: outcome.trace,
        flags: outcome.design.flags,
        score,
      };
    }),
  };
}

export function writeWebData(held: SplitReport, dev: SplitReport | null, example: Example | null): void {
  const dir = `${root}apps/web/public/data/`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}results.json`, `${JSON.stringify({ heldout: held, dev }, null, 1)}\n`);
  if (example) writeFileSync(`${dir}example.json`, `${JSON.stringify(example)}\n`);
}

export const _internal = { SPLITS };
