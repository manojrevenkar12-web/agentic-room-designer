/** Shared types. All lengths are centimetres, money is euros. */

export const CATEGORIES = [
  "sofa",
  "armchair",
  "coffee_table",
  "tv_unit",
  "bookcase",
  "rug",
  "floor_lamp",
  "sideboard",
  "bed",
  "nightstand",
  "wardrobe",
  "desk",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const STYLES = ["scandi", "japandi", "industrial", "midcentury", "boho", "classic"] as const;
export type Style = (typeof STYLES)[number];

export type RoomKind = "living" | "bedroom" | "office";

/** w runs along the wall the item backs onto, d is depth away from that wall, h is height. */
export interface Dims {
  w: number;
  d: number;
  h: number;
}

/** Walls of a rectangular room: 0 = south (y = 0), 1 = east (x = W), 2 = north (y = L), 3 = west (x = 0). */
export type WallId = 0 | 1 | 2 | 3;

export interface Door {
  id: string;
  wall: WallId;
  /** distance from the wall's start corner to the near edge of the opening */
  offset: number;
  width: number;
  height: number;
  /** true when the leaf swings into the room */
  swingsIn: boolean;
  /** the room's entrance, used for circulation and delivery */
  entrance: boolean;
}

export interface Window {
  id: string;
  wall: WallId;
  offset: number;
  width: number;
  sill: number;
}

export interface Radiator {
  id: string;
  wall: WallId;
  offset: number;
  width: number;
  depth: number;
}

export interface Column {
  id: string;
  x: number;
  y: number;
  w: number;
  d: number;
}

export interface RoomGeometry {
  width: number; // along x
  length: number; // along y
  height: number;
  doors: Door[];
  windows: Window[];
  radiators: Radiator[];
  columns: Column[];
}

export type PathStep =
  | { kind: "door"; label: string; width: number; height: number }
  | { kind: "turn"; label: string; a: number; b: number; ceiling: number }
  | { kind: "stairs"; label: string; width: number; headroom: number; turn: boolean; landing: number };

export type Rotation = 0 | 90 | 180 | 270;

export interface Placement {
  /** unique within a design, e.g. "nightstand#2" */
  key: string;
  productId: string;
  category: Category;
  x: number; // centre
  y: number;
  rot: Rotation;
  dims: Dims;
}

export interface Box {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  tone: "base" | "accent" | "soft" | "metal" | "wood";
}

/** A parametric 3D asset: boxes in item-local space, origin at footprint centre on the floor, front facing +y. */
export interface Asset {
  productId: string;
  category: Category;
  color: string;
  boxes: Box[];
}

export interface Brief {
  id: string;
  roomKind: RoomKind;
  style: Style;
  budget: number;
  must: Category[];
  nice: Category[];
}

export type DimsStatus = "verified" | "single_source" | "unsure" | "missing";

export interface CatalogRecord {
  productId: string;
  familyId: string;
  name: string;
  brand: string;
  category: Category;
  style: Style;
  color: string;
  price: number | null;
  dims: Dims | null;
  dimsStatus: DimsStatus;
  flatpack: boolean | null;
  /** largest package when flat-packed, as stated by a source */
  packageDims: Dims | null;
  /** depth when tilted back (sofas, armchairs), as stated by a source */
  diagonalDepth: number | null;
  sources: string[];
  notes: string[];
  asset: Asset | null;
}

export interface RoomEstimate {
  geometry: RoomGeometry;
  /** standard deviation in cm of each wall length estimate */
  wallSd: number[];
  extraPhotos: number;
  notes: string[];
}

export interface Design {
  homeId: string;
  briefId: string;
  placements: Placement[];
  total: number;
  flags: string[];
  needsReview: boolean;
}
