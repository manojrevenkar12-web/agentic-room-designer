import type { Category, Dims, PathStep, Placement, RoomGeometry, Rotation, WallId } from "./types.js";

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function wallLength(room: Pick<RoomGeometry, "width" | "length">, wall: WallId): number {
  return wall === 0 || wall === 2 ? room.width : room.length;
}

/** A band of `depth` cm running along `wall` from `offset` for `span` cm, inside the room. */
export function wallBand(
  room: Pick<RoomGeometry, "width" | "length">,
  wall: WallId,
  offset: number,
  span: number,
  depth: number,
): Rect {
  const W = room.width;
  const L = room.length;
  switch (wall) {
    case 0:
      return { x0: offset, y0: 0, x1: offset + span, y1: depth };
    case 2:
      return { x0: offset, y0: L - depth, x1: offset + span, y1: L };
    case 1:
      return { x0: W - depth, y0: offset, x1: W, y1: offset + span };
    case 3:
      return { x0: 0, y0: offset, x1: depth, y1: offset + span };
  }
}

export function footprint(p: Pick<Placement, "x" | "y" | "rot" | "dims">): Rect {
  const across = p.rot === 0 || p.rot === 180 ? p.dims.w : p.dims.d;
  const along = p.rot === 0 || p.rot === 180 ? p.dims.d : p.dims.w;
  return { x0: p.x - across / 2, y0: p.y - along / 2, x1: p.x + across / 2, y1: p.y + along / 2 };
}

/** The strip in front of an item a person needs to stand in to use it. */
export function accessZone(p: Pick<Placement, "x" | "y" | "rot" | "dims">, depth = 45): Rect {
  const f = footprint(p);
  switch (p.rot) {
    case 0:
      return { x0: f.x0, y0: f.y1, x1: f.x1, y1: f.y1 + depth };
    case 180:
      return { x0: f.x0, y0: f.y0 - depth, x1: f.x1, y1: f.y0 };
    case 90:
      return { x0: f.x0 - depth, y0: f.y0, x1: f.x0, y1: f.y1 };
    case 270:
      return { x0: f.x1, y0: f.y0, x1: f.x1 + depth, y1: f.y1 };
  }
}

/** Rotation that puts an item's back against `wall` and its front towards the room. */
export function rotationForWall(wall: WallId): Rotation {
  return ({ 0: 0, 1: 90, 2: 180, 3: 270 } as const)[wall];
}

export function overlaps(a: Rect, b: Rect, eps = 0.5): boolean {
  return a.x0 < b.x1 - eps && b.x0 < a.x1 - eps && a.y0 < b.y1 - eps && b.y0 < a.y1 - eps;
}

export function inside(inner: Rect, outer: Rect, eps = 0.5): boolean {
  return (
    inner.x0 >= outer.x0 - eps &&
    inner.y0 >= outer.y0 - eps &&
    inner.x1 <= outer.x1 + eps &&
    inner.y1 <= outer.y1 + eps
  );
}

export const FLOOR_ITEMS: ReadonlySet<Category> = new Set(["rug"]);
const NEEDS_ACCESS: ReadonlySet<Category> = new Set([
  "sofa",
  "armchair",
  "tv_unit",
  "bookcase",
  "sideboard",
  "bed",
  "wardrobe",
  "desk",
  "nightstand",
]);

export type ViolationCode =
  | "OUT_OF_ROOM"
  | "OVERLAP"
  | "DOOR_SWING"
  | "BLOCKS_WINDOW"
  | "RADIATOR"
  | "COLUMN"
  | "NO_ACCESS"
  | "DOOR_UNREACHABLE";

export interface Violation {
  code: ViolationCode;
  productId?: string;
  other?: string;
  detail: string;
}

export interface CheckOptions {
  /** clear width of the walking path, cm */
  pathWidth: number;
  /** extra distance kept from a radiator's face, cm */
  radiatorGap: number;
  /** depth in front of a window that tall furniture must leave free, cm */
  windowDepth: number;
  /** grid resolution for the circulation check, cm */
  cell: number;
}

export const DEFAULT_CHECK: CheckOptions = { pathWidth: 60, radiatorGap: 15, windowDepth: 35, cell: 5 };

/** Hard constraints a layout must meet in a given room. Pure geometry, no model involved. */
export function checkLayout(
  room: RoomGeometry,
  placements: Placement[],
  opts: CheckOptions = DEFAULT_CHECK,
): Violation[] {
  const out: Violation[] = [];
  const roomRect: Rect = { x0: 0, y0: 0, x1: room.width, y1: room.length };
  const solid = placements.filter((p) => !FLOOR_ITEMS.has(p.category));

  for (const p of placements) {
    const f = footprint(p);
    if (!inside(f, roomRect))
      out.push({ code: "OUT_OF_ROOM", productId: p.productId, detail: "outside the walls" });
  }
  for (let i = 0; i < solid.length; i++) {
    for (let j = i + 1; j < solid.length; j++) {
      const a = solid[i]!;
      const b = solid[j]!;
      if (overlaps(footprint(a), footprint(b))) {
        out.push({
          code: "OVERLAP",
          productId: a.productId,
          other: b.productId,
          detail: `${a.category} overlaps ${b.category}`,
        });
      }
    }
  }
  for (const door of room.doors) {
    const zone = wallBand(room, door.wall, door.offset, door.width, door.swingsIn ? door.width : 20);
    for (const p of solid) {
      if (overlaps(footprint(p), zone)) {
        out.push({
          code: "DOOR_SWING",
          productId: p.productId,
          other: door.id,
          detail: `${p.category} in the swing of ${door.id}`,
        });
      }
    }
  }
  for (const win of room.windows) {
    const zone = wallBand(room, win.wall, win.offset, win.width, opts.windowDepth);
    for (const p of solid) {
      if (p.dims.h > win.sill - 3 && overlaps(footprint(p), zone)) {
        out.push({
          code: "BLOCKS_WINDOW",
          productId: p.productId,
          other: win.id,
          detail: `${p.category} is taller than the sill of ${win.id}`,
        });
      }
    }
  }
  for (const rad of room.radiators) {
    const zone = wallBand(room, rad.wall, rad.offset, rad.width, rad.depth + opts.radiatorGap);
    for (const p of solid) {
      if (overlaps(footprint(p), zone)) {
        out.push({
          code: "RADIATOR",
          productId: p.productId,
          other: rad.id,
          detail: `${p.category} covers ${rad.id}`,
        });
      }
    }
  }
  for (const col of room.columns) {
    const r: Rect = {
      x0: col.x - col.w / 2,
      y0: col.y - col.d / 2,
      x1: col.x + col.w / 2,
      y1: col.y + col.d / 2,
    };
    for (const p of solid) {
      if (overlaps(footprint(p), r))
        out.push({
          code: "COLUMN",
          productId: p.productId,
          other: col.id,
          detail: `${p.category} hits ${col.id}`,
        });
    }
  }
  out.push(...checkCirculation(room, solid, opts));
  return out;
}

/**
 * Circulation: a person needs a path `pathWidth` wide from the entrance to the front of every item
 * and to every other door. Grid with a Chebyshev distance transform, then a flood fill.
 */
export function checkCirculation(
  room: RoomGeometry,
  solid: Placement[],
  opts: CheckOptions = DEFAULT_CHECK,
): Violation[] {
  const c = opts.cell;
  const nx = Math.max(1, Math.round(room.width / c));
  const ny = Math.max(1, Math.round(room.length / c));
  const blocked = new Uint8Array(nx * ny);
  const mark = (r: Rect) => {
    const i0 = Math.max(0, Math.floor(r.x0 / c));
    const i1 = Math.min(nx - 1, Math.ceil(r.x1 / c) - 1);
    const j0 = Math.max(0, Math.floor(r.y0 / c));
    const j1 = Math.min(ny - 1, Math.ceil(r.y1 / c) - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) blocked[j * nx + i] = 1;
  };
  for (const p of solid) mark(footprint(p));
  for (const col of room.columns)
    mark({ x0: col.x - col.w / 2, y0: col.y - col.d / 2, x1: col.x + col.w / 2, y1: col.y + col.d / 2 });
  for (const rad of room.radiators) mark(wallBand(room, rad.wall, rad.offset, rad.width, rad.depth));

  // Chebyshev distance (in cells) to the nearest blocked cell or wall.
  const big = 1e6;
  const dist = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      dist[k] = blocked[k] ? 0 : Math.min(i + 1, j + 1, nx - i, ny - j, big);
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      let d = dist[k]!;
      if (i > 0) d = Math.min(d, dist[k - 1]! + 1);
      if (j > 0) d = Math.min(d, dist[k - nx]! + 1);
      if (i > 0 && j > 0) d = Math.min(d, dist[k - nx - 1]! + 1);
      if (i < nx - 1 && j > 0) d = Math.min(d, dist[k - nx + 1]! + 1);
      dist[k] = d;
    }
  }
  for (let j = ny - 1; j >= 0; j--) {
    for (let i = nx - 1; i >= 0; i--) {
      const k = j * nx + i;
      let d = dist[k]!;
      if (i < nx - 1) d = Math.min(d, dist[k + 1]! + 1);
      if (j < ny - 1) d = Math.min(d, dist[k + nx]! + 1);
      if (i < nx - 1 && j < ny - 1) d = Math.min(d, dist[k + nx + 1]! + 1);
      if (i > 0 && j < ny - 1) d = Math.min(d, dist[k + nx - 1]! + 1);
      dist[k] = d;
    }
  }
  const need = Math.ceil(opts.pathWidth / 2 / c);
  const walk = (k: number) => dist[k]! >= need;

  const cellsIn = (r: Rect): number[] => {
    const ks: number[] = [];
    const i0 = Math.max(0, Math.floor(r.x0 / c));
    const i1 = Math.min(nx - 1, Math.ceil(r.x1 / c) - 1);
    const j0 = Math.max(0, Math.floor(r.y0 / c));
    const j1 = Math.min(ny - 1, Math.ceil(r.y1 / c) - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) ks.push(j * nx + i);
    return ks;
  };

  const out: Violation[] = [];
  const entrance = room.doors.find((d) => d.entrance) ?? room.doors[0];
  if (!entrance) return out;
  // People step in through the opening; anywhere within 1.2 m of the threshold counts as the start.
  const startZone = wallBand(room, entrance.wall, entrance.offset - 20, entrance.width + 40, 120);
  const start = cellsIn(startZone).filter(walk);
  const seen = new Uint8Array(nx * ny);
  const queue: number[] = [];
  for (const k of start) {
    seen[k] = 1;
    queue.push(k);
  }
  while (queue.length) {
    const k = queue.pop()!;
    const i = k % nx;
    const j = (k - i) / nx;
    const nb = [i > 0 ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, j > 0 ? k - nx : -1, j < ny - 1 ? k + nx : -1];
    for (const n of nb) {
      if (n >= 0 && !seen[n] && walk(n)) {
        seen[n] = 1;
        queue.push(n);
      }
    }
  }
  if (start.length === 0) {
    out.push({ code: "DOOR_UNREACHABLE", other: entrance.id, detail: "no clear space inside the entrance" });
    return out;
  }
  const reachable = (r: Rect) => cellsIn(r).some((k) => seen[k]);
  // Being within half a path width of a reachable path centre is enough to use something.
  const grow = (r: Rect, g: number): Rect => ({ x0: r.x0 - g, y0: r.y0 - g, x1: r.x1 + g, y1: r.y1 + g });
  for (const door of room.doors) {
    if (door === entrance) continue;
    if (!reachable(grow(wallBand(room, door.wall, door.offset, door.width, 40), 0))) {
      out.push({ code: "DOOR_UNREACHABLE", other: door.id, detail: `${door.id} cannot be reached` });
    }
  }
  for (const p of solid) {
    if (!NEEDS_ACCESS.has(p.category)) continue;
    if (!reachable(accessZone(p, 30 + opts.pathWidth / 2))) {
      out.push({
        code: "NO_ACCESS",
        productId: p.productId,
        detail: `no ${opts.pathWidth} cm path to the ${p.category}`,
      });
    }
  }
  return out;
}

/** Longest rectangle of width `w` that turns a right-angle corner between corridors `a` and `b` wide. */
export function maxTurnLength(a: number, b: number, w: number): number {
  if (w >= Math.min(a, b)) return 0;
  let best = Number.POSITIVE_INFINITY;
  for (let t = 0.005; t < Math.PI / 2; t += 0.0025) {
    const len = a / Math.sin(t) + b / Math.cos(t) - w * (Math.tan(t) + 1 / Math.tan(t));
    if (len < best) best = len;
  }
  return Math.max(0, best);
}

const PERMS: ReadonlyArray<[keyof Dims, keyof Dims, keyof Dims]> = [
  ["w", "d", "h"],
  ["w", "h", "d"],
  ["d", "w", "h"],
  ["d", "h", "w"],
  ["h", "w", "d"],
  ["h", "d", "w"],
];

export function passesStep(dims: Dims, step: PathStep, margin = 0): boolean {
  for (const [p, q, r] of PERMS) {
    // p across the opening, q vertical, r along the direction of travel
    const across = dims[p] + margin;
    const vertical = dims[q] + margin;
    const along = dims[r] + margin;
    if (step.kind === "door") {
      if (across <= step.width && vertical <= step.height) return true;
    } else if (step.kind === "turn") {
      if (vertical > step.ceiling) continue;
      if (Math.max(across, along) <= Math.min(step.a, step.b)) return true;
      if (across <= Math.min(step.a, step.b) && along <= maxTurnLength(step.a, step.b, across)) return true;
    } else {
      // On a flight of stairs the pitch takes about 15% of the headroom.
      const head = step.headroom * 0.85;
      if (across > step.width || vertical > head) continue;
      if (!step.turn) return true;
      // Movers lift a piece over the handrail on a landing: spare headroom buys some length.
      const lift = Math.max(0, head - vertical) * 0.5;
      if (along <= maxTurnLength(step.landing, step.width, across) + lift) return true;
    }
  }
  return false;
}

export interface DeliveryResult {
  ok: boolean;
  failedAt: string | null;
}

export function canDeliver(dims: Dims, path: PathStep[], margin = 0): DeliveryResult {
  for (const step of path) {
    if (!passesStep(dims, step, margin)) return { ok: false, failedAt: step.label };
  }
  return { ok: true, failedAt: null };
}
