/** Chart bands, the summary and the readings share these thresholds.
 *  Paint alerts: amber is caution, green is unfavourable.
 *  Favourable and neutral stay uncoloured, except the VHSI calm band below 17.
 *  Caution scores 0: it never counts as a direction. Gaps between named bands also score 0.
 */

export const zoneColors = {
  favourable: { ink: "#C0392B", pale: "#FDECEA", band: "rgba(192, 57, 43, 0.14)" },
  neutral: { ink: "#64748B", pale: "#F1F5F9", band: "rgba(100, 116, 139, 0.16)" },
  caution: { ink: "#A86B00", pale: "#FFF6E0", band: "rgba(245, 165, 36, 0.24)" },
  unfavourable: { ink: "#1E8449", pale: "#E8F5E9", band: "rgba(30, 132, 73, 0.14)" },
} as const;

export type ZoneId = keyof typeof zoneColors;

const quiet = { ink: "#0a479f", chipFill: "transparent", chipText: "#334155" } as const;
const weak = { ink: "#1E8449", chipFill: "#1E8449", chipText: "#ffffff" } as const;

export const stances = [
  { id: "strong", label: "强势健康", min: 1.5, ...quiet },
  { id: "firm", label: "偏强", min: 1.2, ...quiet },
  { id: "leanFirm", label: "中性偏强", min: 0.4, ...quiet },
  { id: "neutral", label: "中性", min: -0.4, ...quiet },
  { id: "leanSoft", label: "中性偏弱", min: -1.2, ...quiet },
  { id: "soft", label: "偏弱", min: -1.5, ...weak },
  { id: "weak", label: "极弱", min: Number.NEGATIVE_INFINITY, ...weak },
] as const;

const OPEN = 1_000_000;

type Band = {
  from: number;
  to: number;
  minInclusive: boolean;
  maxInclusive: boolean;
  zone: ZoneId;
  label: string;
  labelAt: "high" | "low" | "middle";
  /** Shade this band even though it is not an alert. */
  paint?: boolean;
};

export const scales = {
  rsi: [
    { from: 0, to: 30, minInclusive: true, maxInclusive: false, zone: "unfavourable", label: "超卖", labelAt: "middle" },
    { from: 40, to: 50, minInclusive: true, maxInclusive: false, zone: "neutral", label: "中性", labelAt: "middle" },
    { from: 50, to: 70, minInclusive: true, maxInclusive: false, zone: "favourable", label: "有利", labelAt: "middle" },
    { from: 70, to: 100, minInclusive: true, maxInclusive: true, zone: "caution", label: "过热", labelAt: "middle" },
  ],
  breadth: [
    { from: 0, to: 30, minInclusive: true, maxInclusive: false, zone: "unfavourable", label: "超卖", labelAt: "middle" },
    { from: 40, to: 50, minInclusive: true, maxInclusive: true, zone: "neutral", label: "中性", labelAt: "middle" },
    { from: 50, to: 85, minInclusive: false, maxInclusive: true, zone: "favourable", label: "有利", labelAt: "middle" },
    { from: 85, to: 100, minInclusive: false, maxInclusive: true, zone: "caution", label: "超买", labelAt: "middle" },
  ],
  bias: [
    { from: -OPEN, to: -10, minInclusive: true, maxInclusive: false, zone: "unfavourable", label: "深低于趋势", labelAt: "high" },
    { from: -5, to: 5, minInclusive: true, maxInclusive: true, zone: "favourable", label: "有利", labelAt: "middle" },
    { from: 5, to: 10, minInclusive: false, maxInclusive: true, zone: "neutral", label: "中性", labelAt: "middle" },
    { from: 10, to: OPEN, minInclusive: false, maxInclusive: true, zone: "caution", label: "拉伸", labelAt: "low" },
  ],
  vhsi: [
    { from: 0, to: 17, minInclusive: true, maxInclusive: false, zone: "favourable", label: "平静", labelAt: "high", paint: true },
    { from: 17, to: 40, minInclusive: true, maxInclusive: true, zone: "neutral", label: "中性", labelAt: "middle" },
    { from: 40, to: OPEN, minInclusive: false, maxInclusive: true, zone: "unfavourable", label: "压力", labelAt: "low" },
  ],
  hsahp: [
    { from: -OPEN, to: 115, minInclusive: true, maxInclusive: false, zone: "caution", label: "谨慎", labelAt: "high" },
    { from: 120, to: 145, minInclusive: true, maxInclusive: true, zone: "neutral", label: "中性", labelAt: "middle" },
    { from: 150, to: OPEN, minInclusive: false, maxInclusive: true, zone: "caution", label: "谨慎", labelAt: "low" },
  ],
} as const satisfies Record<string, readonly Band[]>;

export type ScaleId = keyof typeof scales;

const referenceLines: Partial<Record<ScaleId, readonly { value: number; text: string; align?: "left" | "right" }[]>> = {
  hsahp: [{ value: 100, text: "100 平价" }],
};

const edgeLabels: Partial<Record<ScaleId, Readonly<Record<number, { text: string; align?: "left" | "right" }>>>> = {
  vhsi: { 17: { text: "17", align: "left" } },
};

export type ZoneClass = {
  zone: ZoneId;
  label: string;
  ink: string;
  named: boolean;
  points: number;
};

function inBand(band: Band, value: number) {
  const aboveMin = band.minInclusive ? value >= band.from : value > band.from;
  const belowMax = band.maxInclusive ? value <= band.to : value < band.to;
  return aboveMin && belowMax;
}

function pointsFor(zone: ZoneId) {
  if (zone === "favourable") return 2;
  if (zone === "unfavourable") return -2;
  return 0;
}

export function classify(scale: ScaleId, value: number): ZoneClass {
  const band = scales[scale].find((item) => inBand(item, value));
  if (!band) return { zone: "neutral", label: "过渡", ink: zoneColors.neutral.ink, named: false, points: 0 };
  return {
    zone: band.zone,
    label: band.label,
    ink: zoneColors[band.zone].ink,
    named: true,
    points: pointsFor(band.zone),
  };
}

export function rateMarket(readings: { scale: ScaleId; value: number | null }[]) {
  const scored = readings.flatMap((reading) => (
    reading.value === null || !Number.isFinite(reading.value) ? [] : [classify(reading.scale, reading.value)]
  ));
  const mean = scored.length === 0 ? 0 : scored.reduce((sum, item) => sum + item.points, 0) / scored.length;
  const stance = [...stances].sort((a, b) => b.min - a.min).find((item) => mean >= item.min) ?? stances[stances.length - 1];
  return { stance, mean };
}

const lineInk = "#334155";

export function isAlertZone(zone: ZoneId) {
  return zone === "caution" || zone === "unfavourable";
}

/** Colour only when a reading is at an alert threshold; ordinary ranges keep their own colour. */
export function alertInk(scale: ScaleId, value: number | null, fallback: string) {
  if (value === null || !Number.isFinite(value)) return fallback;
  const zone = classify(scale, value);
  return isAlertZone(zone.zone) ? zone.ink : fallback;
}

function shownBands(scale: ScaleId) {
  return scales[scale].filter((band) => isAlertZone(band.zone) || ("paint" in band && band.paint));
}

function thresholdEdges(scale: ScaleId) {
  const edges = new Map<number, ZoneId>();
  for (const band of shownBands(scale)) {
    for (const edge of [band.from, band.to]) {
      if (edge <= -OPEN || edge >= OPEN || edge === 0 || edge === 100) continue;
      const current = edges.get(edge);
      // Crossing into the unfavourable side takes that colour.
      if (!current || band.zone === "unfavourable" && band.from === edge) edges.set(edge, band.zone);
    }
  }
  return [...edges].sort((a, b) => a[0] - b[0]);
}

export function zonePlotBands(scale: ScaleId) {
  return shownBands(scale).map((band) => ({
    from: band.from,
    to: band.to,
    color: zoneColors[band.zone].band,
    zIndex: 0,
    label: {
      text: band.label,
      align: "left" as const,
      verticalAlign: band.labelAt === "high" ? "top" as const : band.labelAt === "low" ? "bottom" as const : "middle" as const,
      x: 8,
      y: band.labelAt === "high" ? 16 : band.labelAt === "low" ? -4 : 2,
      style: {
        color: zoneColors[band.zone].ink,
        fontSize: "13px",
        fontWeight: "600",
        textOutline: "3px white",
      },
    },
  }));
}

export function zonePlotLines(scale: ScaleId) {
  return [
    ...thresholdEdges(scale).map(([value, zone]) => {
      const caption = edgeLabels[scale]?.[value];
      return {
        value,
        color: zoneColors[zone].ink,
        width: 1,
        dashStyle: "Dash" as const,
        zIndex: 2,
        ...(caption ? {
          label: {
            text: caption.text,
            align: caption.align ?? "right" as const,
            x: caption.align === "left" ? 8 : -4,
            style: { color: zoneColors[zone].ink, fontSize: "13px", fontWeight: "600", textOutline: "3px white" },
          },
        } : {}),
      };
    }),
    ...(referenceLines[scale] ?? []).map((line) => ({
      value: line.value,
      color: lineInk,
      width: 1,
      zIndex: 2,
      label: {
        text: line.text,
        align: line.align ?? "right" as const,
        x: line.align === "left" ? 8 : -4,
        style: { color: lineInk, fontSize: "13px", fontWeight: "600", textOutline: "3px white" },
      },
    })),
  ];
}
