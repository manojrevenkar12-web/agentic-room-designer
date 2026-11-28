/** Design tokens. CSS reads them as custom properties (see global.css); the 3D scene reads them here. */
export const color = {
  plaster: "#E7EAE6",
  plasterDeep: "#D9DDD8",
  paper: "#F6F7F4",
  graphite: "#22252A",
  graphiteSoft: "#4B5058",
  rule: "#C3C8C2",
  oak: "#B88A5A",
  linen: "#D8D2C4",
  tape: "#F0C541",
  tapeInk: "#5A4A0F",
  problem: "#B3264D",
  problemWash: "#F3DCE3",
  pass: "#2E6A55",
  passWash: "#DCEBE4",
  glass: "#9DB7C9",
  floor: "#CFC6B6",
} as const;

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48, 8: 72 } as const;

export const type = {
  family: "'Bricolage Grotesque Variable', system-ui, sans-serif",
  // a modular scale of 1.25 on a 16 px base
  size: { xs: 12.8, sm: 14, base: 16, md: 20, lg: 25, xl: 31.25, xxl: 48.8 },
} as const;

export const motion = {
  quick: 0.18,
  standard: 0.28,
  emphasised: 0.45,
  easeOut: [0.2, 0, 0, 1] as const,
  easeIn: [0.4, 0, 1, 1] as const,
};

/** Material tones for the parametric furniture boxes. */
export const tone = {
  base: (c: string) => c,
  accent: () => "#8E8A82",
  soft: () => color.linen,
  metal: () => "#55595F",
  wood: () => color.oak,
} as const;
