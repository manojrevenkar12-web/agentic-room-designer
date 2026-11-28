import { type BaselineOptions, MODEL_ALONE, SINGLE_AGENT } from "../agents/baselines.js";
import { PLATFORM, type PlatformOptions } from "../agents/designer.js";

export interface DesignSpec {
  id: string;
  label: string;
  group: "baseline" | "platform" | "ablation";
  model: "standard" | "frontier";
  baseline?: BaselineOptions;
  platform?: PlatformOptions;
}

export const DESIGNS: DesignSpec[] = [
  {
    id: "model_alone",
    label: "Model alone: reads the first matching page, the scan and photos, places the furniture",
    group: "baseline",
    model: "standard",
    baseline: MODEL_ALONE,
  },
  {
    id: "model_alone_frontier",
    label: "Model alone, frontier model",
    group: "baseline",
    model: "frontier",
    baseline: MODEL_ALONE,
  },
  {
    id: "single_agent",
    label: "Single agent: search, scan and a self-check",
    group: "baseline",
    model: "standard",
    baseline: SINGLE_AGENT,
  },
  {
    id: "platform",
    label: "Agents + code checks (this repo)",
    group: "platform",
    model: "standard",
    platform: PLATFORM,
  },
  {
    id: "no_reconcile",
    label: "Ablation: first matching page, no cross-checking",
    group: "ablation",
    model: "standard",
    platform: { ...PLATFORM, ingest: { reconcile: false, strict: true, filterTitles: true } },
  },
  {
    id: "no_measure",
    label: "Ablation: no tape-measure photo for uncertain walls",
    group: "ablation",
    model: "standard",
    platform: { ...PLATFORM, room: { useScan: true, askForMeasure: false } },
  },
  {
    id: "no_margins",
    label: "Ablation: no margin for room uncertainty",
    group: "ablation",
    model: "standard",
    platform: { ...PLATFORM, margins: false },
  },
  {
    id: "no_delivery",
    label: "Ablation: no delivery-path check",
    group: "ablation",
    model: "standard",
    platform: { ...PLATFORM, deliveryCheck: false },
  },
];

export function ingestOptionsOf(d: DesignSpec) {
  return (d.platform ?? d.baseline)!.ingest;
}
