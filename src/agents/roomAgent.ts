/**
 * Room agent. Fuses the phone's depth scan with what the model reads from the customer's photos,
 * keeps an uncertainty for every wall, and asks the customer for one tape-measure photo when a wall
 * is too uncertain to plan against.
 */
import type { Environment, Model, PhotoReading } from "../core/env.js";
import type { Door, Radiator, RoomEstimate, RoomGeometry, WallId, Window } from "../core/types.js";
import type { PlatformConfig } from "./config.js";

export interface RoomOptions {
  useScan: boolean;
  askForMeasure: boolean;
}

export const PLATFORM_ROOM: RoomOptions = { useScan: true, askForMeasure: true };

function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** Group readings of the same opening seen in several photos. */
function merge<T extends { wall: WallId; offset: number; width: number }>(items: T[], tol = 40): T[] {
  const groups: T[][] = [];
  for (const it of items) {
    const g = groups.find((x) => x[0]!.wall === it.wall && Math.abs(x[0]!.offset - it.offset) < tol);
    if (g) g.push(it);
    else groups.push([it]);
  }
  return groups.map((g) => ({
    ...g[0]!,
    offset: Math.round(mean(g.map((x) => x.offset))),
    width: Math.round(mean(g.map((x) => x.width))),
  }));
}

export async function estimateRoom(
  env: Environment,
  model: Model,
  homeId: string,
  cfg: PlatformConfig,
  opts: RoomOptions = PLATFORM_ROOM,
): Promise<RoomEstimate> {
  const notes: string[] = [];
  const scan = opts.useScan ? env.scan(homeId) : null;
  const photos = env.photos(homeId);
  const readings: PhotoReading[] = await Promise.all(
    photos.map((photo) => model.run({ kind: "read_photo", homeId, photo })),
  );

  const photoLen = (walls: WallId[]) =>
    readings.flatMap((r) => r.walls.filter((w) => walls.includes(w.wall)).map((w) => w.length));
  const axis = (pair: [WallId, WallId]): { value: number; sd: number } => {
    const s = scan ? (scan.walls[pair[0]] ?? scan.walls[pair[1]]) : null;
    if (s !== null && s !== undefined) return { value: s, sd: 1 };
    const xs = photoLen(pair);
    const value = mean(xs);
    return {
      value: Math.round(value),
      sd: (cfg.room.photo_rel_sd * value) / Math.sqrt(Math.max(1, xs.length)),
    };
  };
  let width = axis([0, 2]);
  let length = axis([1, 3]);
  let extraPhotos = 0;
  if (opts.askForMeasure) {
    for (const [wall, est] of [
      [0, width],
      [1, length],
    ] as Array<[WallId, { value: number; sd: number }]>) {
      if (est.sd > cfg.room.max_wall_sd_cm) {
        const photo = env.requestMeasurePhoto(homeId, `wall:${wall}`);
        const m = await model.run({ kind: "read_measure", homeId, photo });
        extraPhotos++;
        notes.push(`asked for a tape-measure photo of wall ${wall} (±${est.sd.toFixed(1)} cm before)`);
        if (wall === 0) width = { value: m.value, sd: 0.5 };
        else length = { value: m.value, sd: 0.5 };
      }
    }
  }

  let doors: Door[];
  let windows: Window[];
  let radiators: Radiator[];
  // Widen every opening by its uncertainty so the solver keeps clear of where it might really be.
  const widen = <T extends { offset: number; width: number }>(x: T, sd: number): T => ({
    ...x,
    offset: x.offset - 2 * sd,
    width: x.width + 4 * sd,
  });
  const photoSd = (offset: number) => (cfg.room.photo_rel_sd * Math.max(offset, 50)) / Math.SQRT2;
  if (scan) {
    doors = scan.doors.map((d) => widen(d, 1.5));
    windows = scan.windows.map((w) => ({ ...widen(w, 2), sill: w.sill - 6 }));
    radiators = merge([
      ...scan.radiators,
      ...readings.flatMap((r) => r.radiators.map((x, i) => ({ ...x, id: `radiator-p${i}` }))),
    ]);
  } else {
    doors = merge(readings.flatMap((r) => r.doors)).map((d, i) => ({
      id: d.entrance ? "door-entrance" : `door-${i + 2}`,
      wall: d.wall,
      offset: d.offset - 2 * photoSd(d.offset),
      width: d.width + 4 * photoSd(d.offset),
      height: 198,
      swingsIn: true, // unknown from a photo: assume the worst
      entrance: d.entrance,
    }));
    windows = merge(readings.flatMap((r) => r.windows)).map((w, i) => ({
      id: `window-${i + 1}`,
      ...widen(w, photoSd(w.offset)),
      sill: w.sill - 12,
    }));
    radiators = merge(readings.flatMap((r) => r.radiators)).map((x, i) => ({
      id: `radiator-${i + 1}`,
      ...widen(x, photoSd(x.offset)),
    }));
    // Photos miss radiators. Under a window with none seen, assume there may be one.
    for (const w of windows) {
      if (!radiators.some((r) => r.wall === w.wall && Math.abs(r.offset - w.offset) < w.width)) {
        radiators.push({
          id: `radiator-assumed-${w.id}`,
          wall: w.wall,
          offset: w.offset,
          width: w.width,
          depth: 12,
        });
        notes.push(`assumed a radiator under ${w.id}`);
      }
    }
  }
  if (!doors.some((d) => d.entrance) && doors[0]) doors[0].entrance = true;

  const geometry: RoomGeometry = {
    width: width.value,
    length: length.value,
    height: scan?.height ?? 240,
    doors,
    windows,
    radiators,
    columns: mergeColumns(readings, scan?.columns ?? [], cfg.room.photo_rel_sd),
  };
  return { geometry, wallSd: [width.sd, length.sd, width.sd, length.sd], extraPhotos, notes };
}

/** Scan columns are exact; columns only seen in photos get a footprint grown by their position uncertainty. */
function mergeColumns(
  readings: PhotoReading[],
  scanned: RoomGeometry["columns"],
  relSd: number,
): RoomGeometry["columns"] {
  const out: RoomGeometry["columns"] = scanned.map((c) => ({ ...c }));
  const photo: RoomGeometry["columns"] = [];
  for (const c of readings.flatMap((r) => r.columns)) {
    const near = photo.find((o) => Math.abs(o.x - c.x) < 50 && Math.abs(o.y - c.y) < 50);
    if (near) {
      near.x = Math.round((near.x + c.x) / 2);
      near.y = Math.round((near.y + c.y) / 2);
    } else photo.push({ id: `column-p${photo.length + 1}`, ...c });
  }
  for (const c of photo) {
    if (out.some((o) => Math.abs(o.x - c.x) < 50 && Math.abs(o.y - c.y) < 50)) continue;
    const grow = 4 * relSd * Math.max(c.x, c.y);
    out.push({ ...c, w: c.w + grow, d: c.d + grow });
  }
  return out;
}
