/** Shapes of the JSON files `npm run report` writes into public/data. */

export interface Summary {
  design: string;
  label: string;
  group: "baseline" | "platform" | "ablation";
  mean: Record<string, number>;
  sd: Record<string, number>;
  violations: Record<string, number>;
}

export interface SplitReport {
  split: string;
  seeds: number[];
  homesPerSeed: number;
  code: string;
  config: string;
  summary: Summary[];
}

export interface Results {
  heldout: SplitReport;
  dev: SplitReport | null;
}

export interface AssetBox {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  tone: "base" | "accent" | "soft" | "metal" | "wood";
}

export interface ExampleItem {
  key: string;
  name: string;
  category: string;
  x: number;
  y: number;
  rot: number;
  asset: { color: string; boxes: AssetBox[] };
  problems: string[];
  delivered: boolean;
  failedAt: string | null;
}

export interface TraceStep {
  agent: string;
  action: string;
}

export interface ExampleDesign {
  design: string;
  label: string;
  items: ExampleItem[];
  problems: string[];
  trace: TraceStep[];
  flags: string[];
  score: { invalid: boolean; rightFirstTime: boolean; failedDeliveries: number; customerPhotos: number };
}

export interface Opening {
  id: string;
  wall: 0 | 1 | 2 | 3;
  offset: number;
  width: number;
}

export interface Room {
  width: number;
  length: number;
  height: number;
  doors: Array<Opening & { swingsIn: boolean; entrance: boolean; height: number }>;
  windows: Array<Opening & { sill: number }>;
  radiators: Array<Opening & { depth: number }>;
  columns: Array<{ id: string; x: number; y: number; w: number; d: number }>;
}

export interface PathStep {
  kind: "door" | "turn" | "stairs";
  label: string;
  width?: number;
  a?: number;
  b?: number;
  headroom?: number;
  turn?: boolean;
}

export interface Example {
  homeId: string;
  seed: number;
  kind: string;
  brief: { style: string; budget: number; must: string[]; nice: string[] };
  room: Room;
  path: PathStep[];
  designs: ExampleDesign[];
}
