import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import type { Category } from "../core/types.js";

const root = fileURLToPath(new URL("../../", import.meta.url));

type Range = [number, number];

export interface PlatformConfig {
  catalog: {
    agree_tolerance_cm: number;
    min_independent_sources: number;
    trust_manufacturer_alone: boolean;
    plausible: Record<Category, { w: Range; d: Range; h: Range }>;
  };
  room: { max_wall_sd_cm: number; photo_rel_sd: number };
  layout: {
    path_width_cm: number;
    radiator_gap_cm: number;
    window_depth_cm: number;
    dims_margin_sd: number;
    max_repairs: number;
  };
  delivery: { margin_cm: number; measure_when_within_cm: number };
  review: { flag_unsure_dims: boolean };
}

/** The platform's own settings. Agents read this file and nothing from the simulated world. */
export function loadPlatformConfig(): PlatformConfig {
  return parse(readFileSync(`${root}config/platform.yaml`, "utf8")) as PlatformConfig;
}
