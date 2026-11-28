import { wallLength } from "../core/geometry.js";
import { Rng, round } from "../core/rng.js";
import {
  type Brief,
  type Category,
  type Column,
  type Door,
  type PathStep,
  type Radiator,
  type RoomGeometry,
  type RoomKind,
  STYLES,
  type WallId,
  type Window,
} from "../core/types.js";
import type { WorldConfig } from "./config.js";

export interface Home {
  id: string;
  kind: RoomKind;
  room: RoomGeometry;
  path: PathStep[];
  hasScan: boolean;
  brief: Brief;
}

const MUST: Record<RoomKind, Category[]> = {
  living: ["sofa", "coffee_table", "tv_unit", "rug"],
  bedroom: ["bed", "nightstand", "wardrobe"],
  office: ["desk", "bookcase"],
};
const NICE: Record<RoomKind, Category[]> = {
  living: ["armchair", "bookcase", "floor_lamp", "sideboard"],
  bedroom: ["floor_lamp", "rug", "desk", "bookcase"],
  office: ["armchair", "rug", "floor_lamp", "sideboard"],
};

const SIZE: Record<RoomKind, { w: [number, number]; l: [number, number] }> = {
  living: { w: [330, 520], l: [380, 600] },
  bedroom: { w: [290, 420], l: [320, 480] },
  office: { w: [250, 380], l: [280, 420] },
};

/** Free spans on a wall, so openings never overlap. */
function placeOnWall(
  rng: Rng,
  used: Map<WallId, Array<[number, number]>>,
  wall: WallId,
  len: number,
  width: number,
): number | null {
  const taken = used.get(wall) ?? [];
  for (let attempt = 0; attempt < 30; attempt++) {
    const offset = round(rng.uniform(20, len - width - 20));
    if (offset < 20) continue;
    if (taken.every(([a, b]) => offset + width + 15 <= a || offset >= b + 15)) {
      taken.push([offset, offset + width]);
      used.set(wall, taken);
      return offset;
    }
  }
  return null;
}

export function generateHomes(seed: number, count: number, cfg: WorldConfig): Home[] {
  const rng = Rng.derive(seed, "homes");
  const homes: Home[] = [];
  for (let i = 0; i < count; i++) {
    const kind: RoomKind = rng.pick(["living", "living", "bedroom", "bedroom", "office"] as const);
    const s = SIZE[kind];
    const width = round(rng.uniform(...s.w));
    const length = round(rng.uniform(...s.l));
    const height = round(rng.uniform(240, 275));
    const geo = { width, length };
    const used = new Map<WallId, Array<[number, number]>>();
    const doors: Door[] = [];
    const entranceWall = rng.pick([0, 1, 2, 3] as const);
    const entranceWidth = rng.pick([80, 86, 86, 88, 90, 76]);
    const eOff = placeOnWall(rng, used, entranceWall, wallLength(geo, entranceWall), entranceWidth) ?? 30;
    doors.push({
      id: "door-entrance",
      wall: entranceWall,
      offset: eOff,
      width: entranceWidth,
      height: rng.pick([198, 201, 205]),
      swingsIn: rng.chance(0.85),
      entrance: true,
    });
    if (rng.chance(cfg.homes.second_door)) {
      const wall = rng.pick([0, 1, 2, 3] as const);
      const w2 = rng.pick([70, 76, 80, 90]);
      const off = placeOnWall(rng, used, wall, wallLength(geo, wall), w2);
      if (off !== null)
        doors.push({
          id: "door-2",
          wall,
          offset: off,
          width: w2,
          height: 200,
          swingsIn: rng.chance(0.6),
          entrance: false,
        });
    }
    const windows: Window[] = [];
    const radiators: Radiator[] = [];
    const nWin = rng.int(1, 2);
    const winWalls = rng.shuffle(([0, 1, 2, 3] as WallId[]).filter((w) => w !== entranceWall)).slice(0, nWin);
    for (const [k, wall] of winWalls.entries()) {
      const ww = round(rng.uniform(90, 180), 5);
      const off = placeOnWall(rng, used, wall, wallLength(geo, wall), ww);
      if (off === null) continue;
      const sill = rng.pick([45, 60, 75, 85, 90]);
      windows.push({ id: `window-${k + 1}`, wall, offset: off, width: ww, sill });
      if (rng.chance(cfg.homes.radiator_under_window)) {
        const rw = Math.max(50, ww - 20);
        radiators.push({
          id: `radiator-${k + 1}`,
          wall,
          offset: off + (ww - rw) / 2,
          width: rw,
          depth: rng.pick([8, 10, 12]),
        });
      }
    }
    const columns: Column[] = [];
    if (rng.chance(cfg.homes.column)) {
      const corner = rng.int(0, 3);
      const cw = rng.pick([25, 30, 40]);
      const x = corner % 2 === 0 ? cw / 2 : width - cw / 2;
      const y = corner < 2 ? round(rng.uniform(80, length - 80)) : round(rng.uniform(80, length - 80));
      columns.push({ id: "column-1", x, y, w: cw, d: cw });
    }
    const room: RoomGeometry = { width, length, height, doors, windows, radiators, columns };

    const path: PathStep[] = [
      { kind: "door", label: "building entrance", width: rng.pick([90, 100, 110]), height: 210 },
    ];
    if (rng.chance(cfg.homes.stairs)) {
      path.push({
        kind: "stairs",
        label: "staircase",
        width: rng.pick([85, 90, 95, 100, 110]),
        headroom: rng.pick([200, 205, 210, 220, 230]),
        turn: rng.chance(cfg.homes.stairs_turn),
        landing: rng.pick([90, 100, 110, 120]),
      });
    }
    path.push({
      kind: "door",
      label: "apartment door",
      width: rng.pick([80, 86, 90, 95]),
      height: rng.pick([200, 205, 210]),
    });
    path.push({
      kind: "turn",
      label: "hallway corner",
      a: rng.pick([85, 90, 100, 110, 120]),
      b: rng.pick([80, 85, 90, 100, 110]),
      ceiling: height,
    });
    path.push({ kind: "door", label: "room door", width: entranceWidth - 4, height: doors[0]!.height });

    const style = rng.pick(STYLES);
    const area = (width * length) / 1e4;
    const budget = round(rng.uniform(900, 1400) * Math.sqrt(area) * (kind === "office" ? 0.7 : 1), 50);
    const nice = rng.shuffle(NICE[kind]).slice(0, rng.int(1, 3));
    homes.push({
      id: `h${seed}-${i}`,
      kind,
      room,
      path,
      hasScan: rng.chance(cfg.homes.scan_available),
      brief: { id: `b${seed}-${i}`, roomKind: kind, style, budget, must: MUST[kind], nice },
    });
  }
  return homes;
}
