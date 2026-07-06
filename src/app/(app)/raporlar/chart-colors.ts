// Validated categorical palette (fixed hue order — see dataviz skill).
// Run `node scripts/validate_palette.js "<hexes>" --mode light` before changing.
export const CATEGORICAL_PALETTE = [
  "#2a78d6", // 1 blue
  "#1baf7a", // 2 aqua
  "#eda100", // 3 yellow
  "#008300", // 4 green
  "#4a3aa7", // 5 violet
  "#e34948", // 6 red
  "#e87ba4", // 7 magenta
  "#eb6834", // 8 orange
] as const;

export const CHART_BLUE = CATEGORICAL_PALETTE[0];
export const CHART_AQUA = CATEGORICAL_PALETTE[1];
export const CHART_VIOLET = CATEGORICAL_PALETTE[4];
