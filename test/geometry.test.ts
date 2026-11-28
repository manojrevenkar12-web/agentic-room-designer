import { describe, expect, it } from "vitest";
import { assetBounds, buildAsset } from "../src/core/assets.js";
import { canDeliver, checkLayout, footprint, maxTurnLength, passesStep } from "../src/core/geometry.js";
import { CATEGORIES, type Placement, type RoomGeometry } from "../src/core/types.js";

const room: RoomGeometry = {
  width: 400,
  length: 500,
  height: 250,
  doors: [
    { id: "door-entrance", wall: 0, offset: 20, width: 80, height: 200, swingsIn: true, entrance: true },
  ],
  windows: [{ id: "window-1", wall: 2, offset: 150, width: 120, sill: 85 }],
  radiators: [{ id: "radiator-1", wall: 2, offset: 160, width: 100, depth: 10 }],
  columns: [],
};

const item = (
  key: string,
  x: number,
  y: number,
  w: number,
  d: number,
  h = 80,
  category: Placement["category"] = "sideboard",
  rot: Placement["rot"] = 0,
): Placement => ({
  key,
  productId: key,
  category,
  x,
  y,
  rot,
  dims: { w, d, h },
});

describe("corner turns", () => {
  it("matches the closed form for a thin stick", () => {
    const a = 100;
    const b = 80;
    const exact = (a ** (2 / 3) + b ** (2 / 3)) ** 1.5;
    expect(maxTurnLength(a, b, 0)).toBeCloseTo(exact, 0);
  });

  it("gets shorter as the item gets wider, and is zero when it cannot enter", () => {
    expect(maxTurnLength(100, 100, 40)).toBeLessThan(maxTurnLength(100, 100, 10));
    expect(maxTurnLength(90, 90, 95)).toBe(0);
  });
});

describe("delivery path", () => {
  it("lets a sofa through a door on its end but not a wardrobe through a corner", () => {
    const sofa = { w: 200, d: 75, h: 90 };
    expect(passesStep(sofa, { kind: "door", label: "door", width: 80, height: 205 })).toBe(true);
    const wardrobe = { w: 200, d: 60, h: 236 };
    expect(canDeliver(wardrobe, [{ kind: "turn", label: "corner", a: 90, b: 90, ceiling: 250 }]).ok).toBe(
      false,
    );
  });

  it("applies the safety margin", () => {
    const box = { w: 78, d: 50, h: 50 };
    const door = { kind: "door" as const, label: "door", width: 80, height: 200 };
    expect(passesStep(box, door, 0)).toBe(true);
    expect(passesStep({ w: 85, d: 82, h: 90 }, door, 0)).toBe(false);
    expect(passesStep({ w: 79, d: 79, h: 90 }, door, 4)).toBe(false);
  });
});

describe("layout checks", () => {
  it("accepts a clean layout", () => {
    const ok = [item("a", 300, 30, 150, 45), item("b", 380, 250, 40, 40, 50, "nightstand", 90)];
    expect(checkLayout(room, ok)).toEqual([]);
  });

  it("finds overlaps, door swings, radiators and pieces outside the walls", () => {
    const bad = [
      item("swing", 60, 60, 60, 40, 80),
      item("x", 300, 30, 150, 45),
      item("y", 320, 40, 150, 45),
      item("rad", 210, 480, 120, 40, 90, "sideboard", 180),
      item("out", 395, 250, 60, 40),
    ];
    const codes = new Set(checkLayout(room, bad).map((v) => v.code));
    for (const c of ["DOOR_SWING", "OVERLAP", "RADIATOR", "OUT_OF_ROOM", "BLOCKS_WINDOW"])
      expect(codes).toContain(c);
  });

  it("finds a piece nobody can reach", () => {
    // a wall of sideboards across the room shuts off the far half
    const wall = [
      item("w1", 100, 250, 200, 50, 80, "sideboard", 0),
      item("w2", 300, 250, 200, 50, 80, "sideboard", 0),
      item("far", 200, 470, 120, 40, 80, "desk", 180),
    ];
    const codes = checkLayout(room, wall).map((v) => v.code);
    expect(codes).toContain("NO_ACCESS");
  });

  it("rotates footprints", () => {
    const f = footprint(item("r", 100, 100, 200, 50, 80, "sofa", 90));
    expect(f.x1 - f.x0).toBe(50);
    expect(f.y1 - f.y0).toBe(200);
  });
});

describe("3D assets", () => {
  it("are exactly the size of the product for every category", () => {
    for (const c of CATEGORIES) {
      const dims =
        c === "rug" ? { w: 200, d: 290, h: 1 } : { w: 120, d: 60, h: c === "floor_lamp" ? 160 : 90 };
      const b = assetBounds(buildAsset("p", c, dims, "#999"));
      expect(b.w, c).toBeCloseTo(dims.w, 3);
      expect(b.d, c).toBeCloseTo(dims.d, 3);
      expect(b.h, c).toBeCloseTo(dims.h, 3);
    }
  });
});
