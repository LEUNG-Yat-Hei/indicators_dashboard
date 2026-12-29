export const seriesColors = {
  price: "#012551",
  breadth20: "#0a479f",
  breadth50: "#006b73",
  breadth200: "#164f78",
  rsi7: "#79509a",
  rsi14: "#6333a0",
  rsi30: "#462073",
  hsahp: "#31566a",
  volatility: "#9b4700",
  bias60: "#9b4700",
  bias120: "#704610",
} as const;

export const thresholdColors = {
  redLight: "#ef9a9a",
  red: "#e53935",
  greenLight: "#a5d6a7",
  green: "#2e7d32",
} as const;

export const thresholdBandColors = {
  redLight: "rgba(239, 154, 154, 0.24)",
  red: "rgba(229, 57, 53, 0.16)",
  greenLight: "rgba(165, 214, 167, 0.24)",
  green: "rgba(46, 125, 50, 0.16)",
} as const;
