/**
 * Layout solver. The planner agent says where pieces should go; this code decides where they can go.
 * Every candidate position is checked against the room's hard constraints with footprints inflated by
 * the uncertainty of the room estimate, and the walking path is re-checked after each placement.
 */
import {
  type CheckOptions,
  checkCirculation,
  footprint,
  overlaps,
  type Rect,
  wallBand,
} from "../core/geometry.js";
import {
  anchorFor,
  type ItemSpec,
  PLACE_ORDER,
  RELATIVE,
  relativeCandidates,
  wallCandidates,
  wallsByPreference,
} from "../core/placement.js";
import type { Placement, RoomGeometry, WallId } from "../core/types.js";

export interface SolverItem extends ItemSpec {
  must: boolean;
  wall: WallId | null;
}

export interface SolveResult {
  placements: Placement[];
  unplaced: SolverItem[];
  checked: number;
}

function staticOk(room: RoomGeometry, c: Placement, solid: Placement[], opts: CheckOptions): boolean {
  const f = footprint(c);
  if (f.x0 < 0 || f.y0 < 0 || f.x1 > room.width || f.y1 > room.length) return false;
  if (c.category === "rug") return true;
  if (solid.some((p) => overlaps(f, footprint(p)))) return false;
  for (const d of room.doors)
    if (overlaps(f, wallBand(room, d.wall, d.offset, d.width, d.swingsIn ? d.width : 20))) return false;
  for (const w of room.windows)
    if (c.dims.h > w.sill - 3 && overlaps(f, wallBand(room, w.wall, w.offset, w.width, opts.windowDepth)))
      return false;
  for (const r of room.radiators)
    if (overlaps(f, wallBand(room, r.wall, r.offset, r.width, r.depth + opts.radiatorGap))) return false;
  for (const col of room.columns) {
    const cr: Rect = {
      x0: col.x - col.w / 2,
      y0: col.y - col.d / 2,
      x1: col.x + col.w / 2,
      y1: col.y + col.d / 2,
    };
    if (overlaps(f, cr)) return false;
  }
  return true;
}

export function solveLayout(
  room: RoomGeometry,
  items: SolverItem[],
  margin: number,
  opts: CheckOptions,
): SolveResult {
  const placed: Placement[] = []; // inflated footprints, used for checks
  const unplaced: SolverItem[] = [];
  let checked = 0;
  const ordered = [...items].sort(
    (a, b) =>
      PLACE_ORDER.indexOf(a.category) - PLACE_ORDER.indexOf(b.category) || Number(b.must) - Number(a.must),
  );
  const coarse = { ...opts, cell: Math.max(opts.cell, 10) };
  for (const item of ordered) {
    const inflated: SolverItem = {
      ...item,
      dims: { ...item.dims, w: item.dims.w + 2 * margin, d: item.dims.d + 2 * margin },
    };
    const walls = wallsByPreference(room, item.wall);
    const anchor = anchorFor(item.category, placed);
    const cands = RELATIVE.has(item.category)
      ? [...relativeCandidates(room, inflated, anchor), ...wallCandidates(room, inflated, walls, 20)]
      : wallCandidates(room, inflated, walls, 10);
    const solid = placed.filter((p) => p.category !== "rug");
    let chosen: Placement | null = null;
    for (const c of cands) {
      checked++;
      if (!staticOk(room, c, solid, opts)) continue;
      if (c.category !== "rug" && c.category !== "floor_lamp") {
        const v = checkCirculation(room, [...solid, c], coarse);
        if (v.length > 0) continue;
      }
      chosen = c;
      break;
    }
    if (chosen) placed.push(chosen);
    else unplaced.push(item);
  }
  const byKey = new Map(items.map((i) => [i.key, i]));
  return {
    placements: placed.map((p) => ({ ...p, dims: byKey.get(p.key)!.dims })),
    unplaced,
    checked,
  };
}
