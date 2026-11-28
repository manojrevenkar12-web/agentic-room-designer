import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const root = fileURLToPath(new URL("../../", import.meta.url));

export interface ModelProfile {
  read_unit_confusion: number;
  read_swap_wd: number;
  fabricate_missing_loose: number;
  fabricate_missing_strict: number;
  photo_length_rel_sd: number;
  photo_radiator_missed: number;
  photo_feature_hallucinated: number;
  style_mistake: number;
  ignores_budget: number;
  spatial_noise_cm: number;
  forgets_door_swing: number;
  forgets_radiator: number;
  forgets_window: number;
  self_check_recall: number;
  cost_in_per_mtok_eur: number;
  cost_out_per_mtok_eur: number;
  ms_per_call: number;
  ms_per_out_token: number;
}

export interface WorldConfig {
  catalog: { families_per_category: number; us_brand_share: number; flatpack: Record<string, number> };
  web: {
    manufacturer_page: number;
    manufacturer_missing_depth: number;
    manufacturer_package_shown: number;
    retailer_pages: [number, number];
    retailer_inches_share: number;
    retailer_variant_confusion: number;
    retailer_rounding: number;
    retailer_typo: number;
    retailer_package_as_product: number;
    retailer_missing_field: number;
    marketplace_page: number;
    marketplace_wrong_product: number;
    lookalike_in_search: number;
  };
  homes: {
    scan_available: number;
    second_door: number;
    column: number;
    radiator_under_window: number;
    stairs: number;
    stairs_turn: number;
  };
  observation: {
    scan_wall_sd: number;
    scan_wall_hole: number;
    scan_door_sd: number;
    scan_window_sd: number;
    scan_radiator_missed: number;
    scan_column_missed: number;
    photos_per_room: number;
    customer_path_rounding: number;
    customer_reports_leaf: number;
    customer_path_unknown: number;
  };
  model: Record<"standard" | "frontier", ModelProfile>;
}

export function configPath(name: string): string {
  return `${root}config/${name}`;
}

export function readText(name: string): string {
  return readFileSync(configPath(name), "utf8");
}

export function loadWorldConfig(): WorldConfig {
  return parse(readText("world.yaml")) as WorldConfig;
}
