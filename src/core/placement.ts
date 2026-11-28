import { footprint, rotationForWall, wallLength } from "./geometry.js";
import type { Category, Dims, Placement, RoomGeometry, Rotation, WallId } from "./types.js";

export const PLACE_ORDER: Category[] = [
  "bed",
  "wardrobe",
  "sofa",
  "desk",
  "tv_unit",
  "sideboard",
  "bookcase",
  "coffee_table",
  "armchair",
  "nightstand",
  "floor_lamp",
  "rug",
];

export interface ItemSpec {
  key: string;
  productId: string;
  category: Category;
  dims: Dims;
}

/** Centre of an item backed against `wall` with its near edge `along` cm from the wall's start. */
export function againstWall(
  room: RoomGeometry,
  wall: WallId,
  along: number,
  dims: Dims,
  gap = 1,
): { x: number; y: number; rot: Rotation } {
  const rot = rotationForWall(wall);
  const half = dims.w / 2;
  switch (wall) {
    case 0:
      return { x: along + half, y: gap + dims.d / 2, rot };
    case 2:
      return { x: along + half, y: room.length - gap - dims.d / 2, rot };
    case 1:
      return { x: room.width - gap - dims.d / 2, y: along + half, rot };
    case 3:
      return { x: gap + dims.d / 2, y: along + half, rot };
  }
}

/** Every wall-backed position for an item, stepping along each wall. Walls in the given order. */
export function wallCandidates(room: RoomGeometry, item: ItemSpec, walls: WallId[], step = 10): Placement[] {
  const out: Placement[] = [];
  for (const wall of walls) {
    const len = wallLength(room, wall);
    const span = item.dims.w;
    if (span > len) continue;
    const positions: number[] = [];
    for (let a = 0; a + span <= len; a += step) positions.push(a);
    positions.push(len - span);
    // centre-first ordering looks better for big pieces
    const mid = (len - span) / 2;
    positions.sort((p, q) => Math.abs(p - mid) - Math.abs(q - mid));
    for (const along of positions) {
      const c = againstWall(room, wall, along, item.dims);
      out.push({ key: item.key, productId: item.productId, category: item.category, dims: item.dims, ...c });
    }
  }
  return out;
}

/** Walls sorted by usefulness: long and free of the entrance first. */
export function wallsByPreference(room: RoomGeometry, first: WallId | null = null): WallId[] {
  const entrance = room.doors.find((d) => d.entrance)?.wall;
  const score = (w: WallId) =>
    wallLength(room, w) - (w === entrance ? 200 : 0) - room.windows.filter((x) => x.wall === w).length * 80;
  const walls = ([0, 1, 2, 3] as WallId[]).sort((a, b) => score(b) - score(a));
  return first === null ? walls : [first, ...walls.filter((w) => w !== first)];
}

/** Positions relative to an anchor piece (coffee table in front of a sofa, nightstands beside a bed...). */
export function relativeCandidates(
  room: RoomGeometry,
  item: ItemSpec,
  anchor: Placement | undefined,
): Placement[] {
  const out: Placement[] = [];
  const mk = (x: number, y: number, rot: Rotation): Placement => ({
    key: item.key,
    productId: item.productId,
    category: item.category,
    dims: item.dims,
    x,
    y,
    rot,
  });
  if (!anchor) {
    // free-standing in the middle of the room
    for (const dx of [0, -40, 40, -80, 80])
      for (const dy of [0, -40, 40, -80, 80]) out.push(mk(room.width / 2 + dx, room.length / 2 + dy, 0));
    return out;
  }
  const f = footprint(anchor);
  const rot = anchor.rot;
  const front = (gap: number, d: number) => {
    switch (rot) {
      case 0:
        return { x: anchor.x, y: f.y1 + gap + d / 2 };
      case 180:
        return { x: anchor.x, y: f.y0 - gap - d / 2 };
      case 90:
        return { x: f.x0 - gap - d / 2, y: anchor.y };
      case 270:
        return { x: f.x1 + gap + d / 2, y: anchor.y };
    }
  };
  if (item.category === "coffee_table") {
    for (const gap of [40, 45, 50, 35]) {
      const p = front(gap, item.dims.d);
      out.push(mk(p.x, p.y, rot));
    }
  } else if (item.category === "rug") {
    for (const gap of [-anchor.dims.d * 0.4, -anchor.dims.d * 0.2, 0, 20]) {
      const p = front(gap, item.dims.d);
      out.push(mk(p.x, p.y, rot));
    }
  } else if (item.category === "nightstand" || item.category === "floor_lamp") {
    const half = anchor.dims.w / 2 + item.dims.w / 2 + 3;
    const back = (d: number) => (anchor.dims.d - d) / 2;
    const sides: Array<[number, number]> =
      rot === 0 || rot === 180
        ? [
            [-half, 0],
            [half, 0],
          ]
        : [
            [0, -half],
            [0, half],
          ];
    for (const [dx, dy] of sides) {
      // align backs to the same wall
      const shift = back(item.dims.d);
      const sx = rot === 90 ? shift : rot === 270 ? -shift : 0;
      const sy = rot === 0 ? -shift : rot === 180 ? shift : 0;
      out.push(mk(anchor.x + dx + sx, anchor.y + dy + sy, rot));
    }
  } else if (item.category === "armchair") {
    const p = front(40, 0);
    const offs = anchor.dims.w / 2 + item.dims.w / 2 + 20;
    const sideRot: Rotation[] = rot === 0 || rot === 180 ? [270, 90] : [0, 180];
    if (rot === 0 || rot === 180) {
      out.push(mk(p.x - offs, p.y + (rot === 0 ? 30 : -30), sideRot[0]!));
      out.push(mk(p.x + offs, p.y + (rot === 0 ? 30 : -30), sideRot[1]!));
    } else {
      out.push(mk(p.x + (rot === 270 ? 30 : -30), p.y - offs, sideRot[0]!));
      out.push(mk(p.x + (rot === 270 ? 30 : -30), p.y + offs, sideRot[1]!));
    }
  }
  return out;
}

export function anchorFor(category: Category, placed: Placement[]): Placement | undefined {
  const find = (...cats: Category[]) => cats.map((c) => placed.find((p) => p.category === c)).find(Boolean);
  switch (category) {
    case "coffee_table":
    case "armchair":
      return find("sofa");
    case "rug":
      return find("coffee_table", "sofa", "bed", "desk");
    case "nightstand":
      return find("bed");
    case "floor_lamp":
      return find("sofa", "armchair", "desk", "bed");
    default:
      return undefined;
  }
}

export const RELATIVE: ReadonlySet<Category> = new Set([
  "coffee_table",
  "rug",
  "nightstand",
  "armchair",
  "floor_lamp",
]);
