import type { PageFacts } from "../core/env.js";
import { Rng, round } from "../core/rng.js";
import { CATEGORIES, type Category, type Dims, STYLES, type Style } from "../core/types.js";
import type { WorldConfig } from "./config.js";

export interface TruthProduct {
  id: string;
  familyId: string;
  family: string;
  variant: string;
  brand: string;
  usBrand: boolean;
  category: Category;
  style: Style;
  color: string;
  price: number;
  dims: Dims;
  flatpack: boolean;
  /** what travels to the room: largest box when flat-packed, a roll for rugs, diagonal depth for upholstery */
  shipDims: Dims;
  /** sofas and armchairs: depth when tilted back, the number that decides whether they pass a door */
  diagonal: number | null;
}

export interface TruthPage {
  id: string;
  url: string;
  domain: string;
  kind: "maker" | "retailer" | "market";
  /** the product this page really describes */
  productId: string;
  /** the product the page's title claims */
  claimsProductId: string;
  title: string;
  stated: PageFacts;
  text: string;
}

const BRANDS = [
  ["Nordhem", false],
  ["Kavala", false],
  ["Studio Lune", false],
  ["Brückner", false],
  ["Oakline", true],
  ["Haven & Co", true],
  ["Tessuto", false],
  ["Morrow", true],
  ["Fjell", false],
  ["Atelier Sol", false],
  ["Westbrook", true],
  ["Kiri", false],
] as const;

const FAMILY_WORDS = [
  "Oslo",
  "Lund",
  "Arvo",
  "Kobe",
  "Sora",
  "Tavi",
  "Mira",
  "Ebbe",
  "Nara",
  "Lio",
  "Vale",
  "Rhea",
  "Odin",
  "Kaya",
  "Juno",
  "Pella",
  "Bram",
  "Ines",
  "Taro",
  "Elm",
  "Fenn",
  "Isla",
  "Noor",
  "Ruby",
  "Sten",
  "Wren",
  "Yuki",
  "Zola",
  "Alba",
  "Cleo",
] as const;

const COLORS: Record<Style, string[]> = {
  scandi: ["#d9d4cb", "#b9b2a6", "#8a9a8b", "#e8e2d6"],
  japandi: ["#cbbfae", "#8c7b68", "#5d564f", "#e2dbcf"],
  industrial: ["#4b4b4b", "#6b5b4b", "#2f3437", "#8a6f55"],
  midcentury: ["#b5651d", "#2f5d50", "#d9a441", "#7a4b2a"],
  boho: ["#c98b5f", "#e3c9a8", "#9c6b4e", "#d8b07a"],
  classic: ["#2b3a55", "#7d6b5d", "#b8a99a", "#5a2d2d"],
};

interface Spec {
  w: [number, number];
  d: [number, number];
  h: [number, number];
  price: [number, number];
  variants: Array<{ label: string; dw: number }>;
}

const SPECS: Record<Category, Spec> = {
  sofa: {
    w: [175, 195],
    d: [85, 100],
    h: [74, 90],
    price: [450, 2400],
    variants: [
      { label: "2-seat", dw: 0 },
      { label: "3-seat", dw: 38 },
      { label: "4-seat", dw: 72 },
    ],
  },
  armchair: {
    w: [70, 95],
    d: [74, 95],
    h: [74, 102],
    price: [180, 950],
    variants: [{ label: "standard", dw: 0 }],
  },
  coffee_table: {
    w: [80, 120],
    d: [45, 70],
    h: [35, 48],
    price: [90, 700],
    variants: [
      { label: "small", dw: 0 },
      { label: "large", dw: 25 },
    ],
  },
  tv_unit: {
    w: [120, 160],
    d: [35, 50],
    h: [40, 60],
    price: [150, 1100],
    variants: [
      { label: "120", dw: 0 },
      { label: "180", dw: 40 },
    ],
  },
  bookcase: {
    w: [60, 80],
    d: [28, 40],
    h: [150, 220],
    price: [90, 800],
    variants: [
      { label: "narrow", dw: 0 },
      { label: "wide", dw: 40 },
    ],
  },
  rug: {
    w: [160, 200],
    d: [120, 150],
    h: [0.8, 2],
    price: [80, 900],
    variants: [
      { label: "160x230", dw: 0 },
      { label: "200x290", dw: 40 },
    ],
  },
  floor_lamp: {
    w: [28, 45],
    d: [28, 45],
    h: [140, 185],
    price: [60, 450],
    variants: [{ label: "standard", dw: 0 }],
  },
  sideboard: {
    w: [120, 160],
    d: [40, 50],
    h: [70, 90],
    price: [250, 1400],
    variants: [
      { label: "standard", dw: 0 },
      { label: "long", dw: 40 },
    ],
  },
  bed: {
    w: [150, 155],
    d: [205, 222],
    h: [80, 112],
    price: [300, 2200],
    variants: [
      { label: "140x200", dw: 0 },
      { label: "160x200", dw: 20 },
      { label: "180x200", dw: 40 },
    ],
  },
  nightstand: {
    w: [40, 55],
    d: [34, 45],
    h: [45, 60],
    price: [50, 350],
    variants: [{ label: "standard", dw: 0 }],
  },
  wardrobe: {
    w: [100, 120],
    d: [55, 62],
    h: [200, 236],
    price: [250, 2100],
    variants: [
      { label: "2-door", dw: 0 },
      { label: "3-door", dw: 50 },
      { label: "4-door", dw: 95 },
    ],
  },
  desk: {
    w: [100, 120],
    d: [55, 75],
    h: [73, 76],
    price: [120, 900],
    variants: [
      { label: "compact", dw: 0 },
      { label: "wide", dw: 40 },
    ],
  },
};

export const UPHOLSTERED: ReadonlySet<Category> = new Set(["sofa", "armchair"]);

function diagonalOf(dims: Dims): number {
  return round(Math.min(dims.d, dims.h) * 0.82);
}

function shipDims(dims: Dims, flatpack: boolean, category: Category, rng: Rng): Dims {
  if (category === "rug") return { w: Math.min(dims.w, dims.d), d: 25, h: 25 };
  if (UPHOLSTERED.has(category)) return { w: dims.w, d: diagonalOf(dims), h: Math.max(dims.d, dims.h) };
  if (!flatpack) return { ...dims };
  const sorted = [dims.w, dims.d, dims.h].sort((a, b) => b - a);
  return { w: round(sorted[0]! + 6), d: round(sorted[1]! + 4), h: round(rng.uniform(10, 22)) };
}

export function generateProducts(seed: number, cfg: WorldConfig): TruthProduct[] {
  const rng = Rng.derive(seed, "products");
  const out: TruthProduct[] = [];
  let fam = 0;
  const names = new Set<string>();
  for (const category of CATEGORIES) {
    const spec = SPECS[category];
    for (let i = 0; i < cfg.catalog.families_per_category; i++) {
      let [brand, usBrand] = rng.pick(BRANDS);
      let family = `${rng.pick(FAMILY_WORDS)} ${category.replace("_", " ")}`;
      while (names.has(`${brand} ${family}`)) {
        [brand, usBrand] = rng.pick(BRANDS);
        family = `${rng.pick(FAMILY_WORDS)} ${category.replace("_", " ")}`;
      }
      names.add(`${brand} ${family}`);
      const style = rng.pick(STYLES);
      const familyId = `f${seed}-${fam++}`;
      const base: Dims = {
        w: round(rng.uniform(...spec.w)),
        d: round(rng.uniform(...spec.d)),
        h: category === "rug" ? round(rng.uniform(...spec.h), 0.1) : round(rng.uniform(...spec.h)),
      };
      const basePrice = rng.uniform(...spec.price);
      const color = rng.pick(COLORS[style]);
      const flatpack = rng.chance(cfg.catalog.flatpack[category] ?? 0);
      const nVariants = Math.max(1, Math.min(spec.variants.length, rng.int(1, spec.variants.length)));
      for (let v = 0; v < nVariants; v++) {
        const variant = spec.variants[v]!;
        const dims: Dims = { ...base, w: base.w + variant.dw };
        if (category === "rug") dims.d = base.d + variant.dw * 1.5;
        out.push({
          id: `${familyId}-v${v}`,
          familyId,
          family,
          variant: variant.label,
          brand,
          usBrand,
          category,
          style,
          color,
          price: round(basePrice * (1 + 0.35 * v), 10) - 1,
          dims,
          flatpack,
          shipDims: shipDims(dims, flatpack, category, rng),
          diagonal: UPHOLSTERED.has(category) ? diagonalOf(dims) : null,
        });
      }
    }
  }
  return out;
}

const RETAILERS = [
  "moebelhaus.de",
  "homeland.com",
  "wohnwelt.de",
  "roomstore.eu",
  "casa-direct.de",
  "livingshop.com",
];
const MARKETS = ["bazaar-market.com", "dealhub.eu"];

function fmt(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

export function pageText(title: string, f: PageFacts): string {
  const lines = [title];
  if (f.dims) {
    const u = f.unit === "in" ? '"' : " cm";
    const parts: string[] = [];
    if (f.dims.w !== undefined) parts.push(f.unit === "in" ? `${fmt(f.dims.w)}${u} W` : `W ${fmt(f.dims.w)}`);
    if (f.dims.d !== undefined) parts.push(f.unit === "in" ? `${fmt(f.dims.d)}${u} D` : `D ${fmt(f.dims.d)}`);
    if (f.dims.h !== undefined) parts.push(f.unit === "in" ? `${fmt(f.dims.h)}${u} H` : `H ${fmt(f.dims.h)}`);
    lines.push(f.unit === "in" ? `Dimensions: ${parts.join(" x ")}` : `Dimensions: ${parts.join(" x ")} cm`);
  } else {
    lines.push("See product sheet for dimensions.");
  }
  if (f.variant) lines.push(`Size: ${f.variant}`);
  if (f.flatpack === true) lines.push("Ships flat-packed, self assembly.");
  if (f.flatpack === false) lines.push("Delivered fully assembled.");
  if (f.packageDims && f.packageDims.w !== undefined) {
    const p = f.packageDims;
    lines.push(
      `Package: ${fmt(p.w ?? 0)} x ${fmt(p.d ?? 0)} x ${fmt(p.h ?? 0)} ${f.unit === "in" ? "in" : "cm"}`,
    );
  }
  if (f.diagonal !== null) lines.push(`Diagonal depth: ${fmt(f.diagonal)} ${f.unit === "in" ? "in" : "cm"}`);
  if (f.price !== null) lines.push(`Price: €${f.price.toLocaleString("en-US")}`);
  return lines.join("\n");
}

const toIn = (d: Partial<Dims>): Partial<Dims> => {
  const o: Partial<Dims> = {};
  for (const k of ["w", "d", "h"] as const)
    if (d[k] !== undefined) o[k] = Math.round((d[k]! / 2.54) * 10) / 10;
  return o;
};

/** Every page on the simulated web, with what it states (which may be wrong). */
export function generatePages(seed: number, products: TruthProduct[], cfg: WorldConfig): TruthPage[] {
  const rng = Rng.derive(seed, "pages");
  const w = cfg.web;
  const pages: TruthPage[] = [];
  const byFamily = new Map<string, TruthProduct[]>();
  for (const p of products) byFamily.set(p.familyId, [...(byFamily.get(p.familyId) ?? []), p]);
  let n = 0;
  const add = (
    kind: TruthPage["kind"],
    domain: string,
    claims: TruthProduct,
    describes: TruthProduct,
    stated: PageFacts,
    showVariant = true,
  ) => {
    const id = `pg${seed}-${n++}`;
    const title = `${claims.brand} ${claims.family}${showVariant ? ` ${claims.variant}` : ""}`;
    stated.title = title;
    pages.push({
      id,
      url: `https://${domain}/p/${id}`,
      domain,
      kind,
      productId: describes.id,
      claimsProductId: claims.id,
      title,
      stated,
      text: pageText(title, stated),
    });
  };

  for (const p of products) {
    const siblings = (byFamily.get(p.familyId) ?? []).filter((s) => s.id !== p.id);
    const truthFacts = (src: TruthProduct, inches: boolean): PageFacts => ({
      title: "",
      dims: inches ? toIn(src.dims) : { ...src.dims },
      unit: inches ? "in" : "cm",
      variant: src.variant,
      packageDims: src.flatpack ? (inches ? toIn(src.shipDims) : { ...src.shipDims }) : null,
      flatpack: src.flatpack,
      price: src.price,
      diagonal:
        src.diagonal === null ? null : inches ? Math.round((src.diagonal / 2.54) * 10) / 10 : src.diagonal,
    });

    if (rng.chance(w.manufacturer_page)) {
      const f = truthFacts(p, p.usBrand);
      if (f.dims && rng.chance(w.manufacturer_missing_depth)) delete f.dims.d;
      if (p.flatpack && !rng.chance(w.manufacturer_package_shown)) f.packageDims = null;
      if (rng.chance(0.2)) f.diagonal = null;
      add("maker", `${p.brand.toLowerCase().replace(/[^a-z]/g, "")}.com`, p, p, f);
    }

    const nRetail = rng.int(w.retailer_pages[0], w.retailer_pages[1]);
    const shops = rng.shuffle(RETAILERS).slice(0, nRetail);
    for (const shop of shops) {
      const inches = shop.endsWith(".com") && rng.chance(w.retailer_inches_share * 2);
      const confused = siblings.length > 0 && rng.chance(w.retailer_variant_confusion);
      const src = confused ? rng.pick(siblings) : p;
      const f = truthFacts(src, inches);
      f.variant = confused ? null : p.variant;
      f.price = p.price + rng.int(-2, 4) * 10;
      if (f.dims) {
        if (rng.chance(w.retailer_rounding))
          for (const k of ["w", "d", "h"] as const)
            if (f.dims[k] !== undefined && !inches) f.dims[k] = round(f.dims[k]!, 5);
        if (rng.chance(w.retailer_typo)) {
          const k = rng.pick(["w", "d", "h"] as const);
          if (f.dims[k] !== undefined) f.dims[k] = f.dims[k]! + rng.pick([-10, 10, 20, -20, 100]);
        }
        if (src.flatpack && rng.chance(w.retailer_package_as_product))
          f.dims = inches ? toIn(src.shipDims) : { ...src.shipDims };
        if (rng.chance(w.retailer_missing_field)) delete f.dims[rng.pick(["w", "d", "h"] as const)];
      }
      if (rng.chance(0.5)) f.packageDims = null;
      if (rng.chance(0.7)) f.diagonal = null;
      if (rng.chance(0.3)) f.flatpack = null;
      add("retailer", shop, p, src, f, !confused);
    }

    if (rng.chance(w.marketplace_page)) {
      const pool = products.filter((q) => q.category === p.category && q.familyId !== p.familyId);
      const wrong = pool.length > 0 && rng.chance(w.marketplace_wrong_product);
      const src = wrong ? rng.pick(pool) : p;
      const f = truthFacts(src, false);
      f.variant = rng.chance(0.5) ? p.variant : null;
      f.packageDims = null;
      f.flatpack = null;
      f.diagonal = null;
      f.price = round(p.price * rng.uniform(0.7, 0.95));
      add("market", rng.pick(MARKETS), p, src, f, true);
    }
  }
  return pages;
}
