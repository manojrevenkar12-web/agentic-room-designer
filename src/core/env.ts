/**
 * The boundary between agents and the world. Agents see only what a real system would see:
 * search results, page text, a room scan, photo handles and the customer's answers.
 * Ground truth never crosses this boundary.
 */
import type { Brief, Category, Dims, PathStep, RoomGeometry, Style, WallId } from "./types.js";

export interface IngestRequest {
  /** our catalogue key for the item we want; the agent must find the right product on the web */
  sku: string;
  brand: string;
  family: string;
  variant: string;
  category: Category;
  /** merchandising tags that come with the request */
  style: Style;
  color: string;
}

export interface PageRef {
  id: string;
  url: string;
  domain: string;
  title: string;
}

export interface Page extends PageRef {
  text: string;
}

export interface ScanResult {
  width: number | null;
  length: number | null;
  /** per wall: measured length or null where the scan has a hole */
  walls: Array<number | null>;
  height: number;
  doors: RoomGeometry["doors"];
  windows: RoomGeometry["windows"];
  radiators: RoomGeometry["radiators"];
  columns: RoomGeometry["columns"];
}

export interface PhotoRef {
  id: string;
  walls: WallId[];
  /** "room" photos show walls; "measure" photos show a tape measure on one span */
  kind: "room" | "measure";
  target?: string;
}

export interface ReportedStep {
  label: string;
  kind: PathStep["kind"];
  /** customer's numbers, may be rounded, too generous or unknown (null) */
  width: number | null;
  height: number | null;
  turn: boolean;
}

export interface Environment {
  search(query: string): PageRef[];
  fetchPage(id: string): Page;
  scan(homeId: string): ScanResult | null;
  photos(homeId: string): PhotoRef[];
  requestMeasurePhoto(homeId: string, target: string): PhotoRef;
  reportedPath(homeId: string): ReportedStep[];
  requestPathMeasure(homeId: string, label: string): PhotoRef;
}

// ---------------------------------------------------------------- model calls

export interface PageFacts {
  title: string;
  dims: Partial<Dims> | null;
  unit: "cm" | "in" | null;
  variant: string | null;
  packageDims: Partial<Dims> | null;
  flatpack: boolean | null;
  price: number | null;
  /** "diagonal depth" of upholstered pieces, when stated */
  diagonal: number | null;
}

export interface PhotoReading {
  walls: Array<{ wall: WallId; length: number }>;
  doors: Array<{ wall: WallId; offset: number; width: number; entrance: boolean }>;
  windows: Array<{ wall: WallId; offset: number; width: number; sill: number }>;
  radiators: Array<{ wall: WallId; offset: number; width: number; depth: number }>;
  columns: Array<{ x: number; y: number; w: number; d: number }>;
}

export interface MeasureReading {
  target: string;
  value: number;
}

export interface Candidate {
  productId: string;
  category: Category;
  style: Style;
  price: number;
  name: string;
}

export interface Pick {
  category: Category;
  productId: string;
}

export interface Intent {
  key: string;
  wall: WallId | null;
  note: string;
}

export interface LayoutDraft {
  placements: Array<{ key: string; productId: string; x: number; y: number; rot: 0 | 90 | 180 | 270 }>;
}

export type ModelTask =
  | { kind: "extract_page"; page: Page; strict: boolean }
  | { kind: "read_photo"; homeId: string; photo: PhotoRef }
  | { kind: "read_measure"; homeId: string; photo: PhotoRef }
  | { kind: "pick_products"; brief: Brief; candidates: Candidate[]; avoid: string[] }
  | {
      kind: "plan_intents";
      brief: Brief;
      room: RoomGeometry;
      items: Array<{ key: string; category: Category; dims: Dims }>;
    }
  | {
      kind: "draft_layout";
      brief: Brief;
      room: RoomGeometry;
      items: Array<{ key: string; productId: string; category: Category; dims: Dims }>;
    }
  | {
      kind: "self_check";
      room: RoomGeometry;
      draft: LayoutDraft;
      items: Array<{ key: string; productId: string; category: Category; dims: Dims }>;
    };

export type ModelOutput<K extends ModelTask["kind"]> = K extends "extract_page"
  ? PageFacts
  : K extends "read_photo"
    ? PhotoReading
    : K extends "read_measure"
      ? MeasureReading
      : K extends "pick_products"
        ? Pick[]
        : K extends "plan_intents"
          ? Intent[]
          : LayoutDraft;

export interface Usage {
  calls: number;
  tokensIn: number;
  tokensOut: number;
  costEur: number;
  ms: number;
}

export interface Model {
  readonly name: string;
  run<T extends ModelTask>(task: T): Promise<ModelOutput<T["kind"]>>;
  usage(): Usage;
}
