import type { Asset, Box, Category, Dims } from "./types.js";

/**
 * Parametric 3D assets built from a product's verified dimensions. Item-local space: origin at the
 * footprint centre on the floor, x along the width, y from back (-d/2) to front (+d/2), z up.
 * Wrong dimensions give a wrong asset, so assets are only generated from verified records.
 */
export function buildAsset(productId: string, category: Category, dims: Dims, color: string): Asset {
  const { w, d, h } = dims;
  const b = (
    x: number,
    y: number,
    z: number,
    bw: number,
    bd: number,
    bh: number,
    tone: Box["tone"],
  ): Box => ({
    x,
    y,
    z,
    w: bw,
    d: bd,
    h: bh,
    tone,
  });
  const legs = (inset: number, size: number, height: number, tone: Box["tone"] = "wood"): Box[] => [
    b(-w / 2 + inset, -d / 2 + inset, 0, size, size, height, tone),
    b(w / 2 - inset, -d / 2 + inset, 0, size, size, height, tone),
    b(-w / 2 + inset, d / 2 - inset, 0, size, size, height, tone),
    b(w / 2 - inset, d / 2 - inset, 0, size, size, height, tone),
  ];
  let boxes: Box[];
  switch (category) {
    case "sofa":
    case "armchair": {
      const arm = Math.min(18, w * 0.12);
      const seatH = Math.min(45, h * 0.5);
      boxes = [
        ...legs(6, 4, 8),
        b(0, 0, 8, w, d, seatH - 8, "base"),
        b(0, -d / 2 + 10, seatH, w - 2 * arm, 20, h - seatH, "base"),
        b(-w / 2 + arm / 2, 0, seatH, arm, d, Math.min(20, h - seatH), "base"),
        b(w / 2 - arm / 2, 0, seatH, arm, d, Math.min(20, h - seatH), "base"),
        b(0, 8, seatH, w - 2 * arm - 4, d - 26, 10, "soft"),
      ];
      break;
    }
    case "coffee_table":
    case "desk":
      boxes = [...legs(5, 5, h - 4), b(0, 0, h - 4, w, d, 4, "wood")];
      break;
    case "tv_unit":
    case "sideboard":
      boxes = [
        ...legs(6, 3, 10, "metal"),
        b(0, 0, 10, w, d, h - 10, "base"),
        b(0, d / 2 - 1, 14, w - 6, 2, h - 18, "accent"),
      ];
      break;
    case "bookcase": {
      const shelves = Math.max(3, Math.round(h / 38));
      boxes = [
        b(-w / 2 + 1.5, 0, 0, 3, d, h, "wood"),
        b(w / 2 - 1.5, 0, 0, 3, d, h, "wood"),
        b(0, -d / 2 + 1, 0, w, 2, h, "base"),
      ];
      for (let i = 0; i <= shelves; i++)
        boxes.push(b(0, 0, (i * (h - 2.5)) / shelves, w - 6, d, 2.5, "wood"));
      break;
    }
    case "rug":
      boxes = [b(0, 0, 0, w, d, Math.max(0.6, h), "soft")];
      break;
    case "floor_lamp":
      boxes = [
        b(0, 0, 0, w * 0.8, d * 0.8, 3, "metal"),
        b(0, 0, 3, 3, 3, h - 33, "metal"),
        b(0, 0, h - 30, w, d, 30, "soft"),
      ];
      break;
    case "bed": {
      const frame = 30;
      boxes = [
        ...legs(8, 6, 10),
        b(0, 0, 10, w, d, frame - 10, "base"),
        b(0, 6, frame, w - 8, d - 14, 20, "soft"),
        b(0, -d / 2 + 4, 10, w, 8, h - 10, "accent"),
      ];
      break;
    }
    case "nightstand":
      boxes = [...legs(4, 3, 12), b(0, 0, 12, w, d, h - 12, "wood")];
      break;
    case "wardrobe":
      boxes = [
        b(0, 0, 0, w, d, h, "base"),
        b(-w / 4, d / 2 - 1, 8, w / 2 - 2, 2, h - 12, "accent"),
        b(w / 4, d / 2 - 1, 8, w / 2 - 2, 2, h - 12, "accent"),
      ];
      break;
  }
  return { productId, category, color, boxes };
}

export function assetBounds(asset: Asset): Dims {
  let x0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  let z1 = 0;
  for (const bx of asset.boxes) {
    x0 = Math.min(x0, bx.x - bx.w / 2);
    x1 = Math.max(x1, bx.x + bx.w / 2);
    y0 = Math.min(y0, bx.y - bx.d / 2);
    y1 = Math.max(y1, bx.y + bx.d / 2);
    z1 = Math.max(z1, bx.z + bx.h);
  }
  return { w: x1 - x0, d: y1 - y0, h: z1 };
}
