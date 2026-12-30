/** RSI and BIAS key-level copy and counts. The chart renders this file; it does not hard-code the rates. */

import { classify } from "./zones.ts";

export const implicationFields = ["rsi7", "rsi14", "rsi30", "bias60", "bias120"] as const;
export const implicationHorizons = [5, 10, 20, 40, 60] as const;

export type ImplicationField = (typeof implicationFields)[number];
export type ImplicationHorizon = (typeof implicationHorizons)[number];
export type ImplicationDirection = "oversold" | "overbought";
export type ImplicationAccent = "unfavourable" | "caution" | "neutral";

export type ImplicationReading = { date: string } & Record<ImplicationField, number>;

export type ImplicationZone = {
  field: ImplicationField;
  threshold: number;
  direction: ImplicationDirection;
  zoneName: string;
  extremity: number;
};

type Timing = { movePercent: number; averageDays: number; hitRate: number };

type Signal = {
  id: string;
  group: string;
  field: ImplicationField;
  label: string;
  threshold: number;
  direction: ImplicationDirection;
  events: number;
  zoneName: string;
  headlineHorizon: ImplicationHorizon | null;
  note: string | null;
  success: Record<ImplicationHorizon, number | null>;
  timing: Timing[];
  bullet: string;
  primary: boolean;
  featured: boolean;
};

type Group = { id: string; family: string; field: ImplicationField; heading: string };
type Family = { id: string; heading: string; definition: string };

export type ImplicationStudy = {
  dataThrough: string;
  index: string;
  windowYears: number;
  eventDefinition: string;
  source: string;
  families: Family[];
  groups: Group[];
  signals: Signal[];
  footnote: string;
  summary: string;
};

export type ImplicationSignalView = {
  id: string;
  name: string;
  bullet: string;
  current: boolean;
  zone: "unfavourable" | "caution";
  events: number;
  direction: ImplicationDirection;
  success: Record<ImplicationHorizon, number | null>;
  smallSample: boolean;
  primary: boolean;
};

export type ImplicationView = {
  accent: ImplicationAccent;
  text: string;
  notice: string | null;
  families: {
    id: string;
    heading: string;
    definition: string;
    accent: ImplicationAccent;
    text: string;
    statusTag: string;
    groups: { id: string; heading: string; signals: ImplicationSignalView[] }[];
  }[];
  footnote: string;
  summary: string;
  zones: ImplicationZone[];
};

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

function isPercent(value: unknown): value is number | null {
  if (value === null) return true;
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 &&
    Math.abs(value * 10 - Math.round(value * 10)) < 1e-6;
}

function isField(value: unknown): value is ImplicationField {
  return typeof value === "string" && (implicationFields as readonly string[]).includes(value);
}

function isHorizon(value: unknown): value is ImplicationHorizon {
  return typeof value === "number" && (implicationHorizons as readonly number[]).includes(value);
}

function zoneOf(direction: ImplicationDirection): "unfavourable" | "caution" {
  return direction === "oversold" ? "unfavourable" : "caution";
}

function extremity(field: ImplicationField, threshold: number) {
  return Math.abs(threshold - (field.startsWith("rsi") ? 50 : 0));
}

export function parseImplicationStudy(value: unknown): ImplicationStudy | null {
  if (!isObject(value) || !isObject(value.study) || !Array.isArray(value.families) ||
      !Array.isArray(value.groups) || !Array.isArray(value.signals) ||
      typeof value.footnote !== "string" || value.footnote.trim() === "" ||
      typeof value.summary !== "string" || value.summary.trim() === "") return null;
  const study = value.study;
  if (study.index !== "HSI" || study.windowYears !== 10 || study.declusterTradingDays !== 20 ||
      !isDate(study.dataThrough) || typeof study.eventDefinition !== "string" || study.eventDefinition.trim() === "" ||
      typeof study.source !== "string" || study.source.trim() === "") {
    return null;
  }

  const families: Family[] = [];
  const familyIds = new Set<string>();
  for (const family of value.families) {
    if (!isObject(family) || typeof family.id !== "string" || typeof family.heading !== "string" ||
        typeof family.definition !== "string" || family.heading.trim() === "" || family.definition.trim() === "" ||
        familyIds.has(family.id)) return null;
    familyIds.add(family.id);
    families.push({ id: family.id, heading: family.heading, definition: family.definition });
  }

  const groups: Group[] = [];
  const groupById = new Map<string, Group>();
  for (const group of value.groups) {
    if (!isObject(group) || typeof group.id !== "string" || typeof group.heading !== "string" ||
        !isField(group.field) || typeof group.family !== "string" || !familyIds.has(group.family) ||
        group.heading.trim() === "" || groupById.has(group.id)) return null;
    const parsed = { id: group.id, family: group.family, field: group.field, heading: group.heading };
    groupById.set(group.id, parsed);
    groups.push(parsed);
  }

  const signals: Signal[] = [];
  const signalIds = new Set<string>();
  for (const signal of value.signals) {
    if (!isObject(signal) || typeof signal.id !== "string" || signalIds.has(signal.id) ||
        typeof signal.group !== "string" || !groupById.has(signal.group) ||
        typeof signal.threshold !== "number" || !Number.isFinite(signal.threshold) ||
        (signal.direction !== "oversold" && signal.direction !== "overbought") ||
        typeof signal.events !== "number" || !Number.isInteger(signal.events) || signal.events < 1 ||
        typeof signal.bullet !== "string" || signal.bullet.trim() === "" ||
        (signal.headlineHorizon !== null && !isHorizon(signal.headlineHorizon)) ||
        (signal.note !== null && (typeof signal.note !== "string" || signal.note.trim() === "")) ||
        typeof signal.primary !== "boolean" || typeof signal.featured !== "boolean" ||
        !isObject(signal.success) || !Array.isArray(signal.timing)) return null;
    const zoneName = signal.direction === "oversold" ? "超卖区" : "超买区";
    if (signal.zoneName !== zoneName) return null;
    const group = groupById.get(signal.group)!;
    const success = {} as Record<ImplicationHorizon, number | null>;
    for (const horizon of implicationHorizons) {
      const percent = signal.success[String(horizon)];
      if (!isPercent(percent)) return null;
      success[horizon] = percent;
    }
    if (signal.headlineHorizon === null) {
      if (signal.note === null) return null;
    } else if (success[signal.headlineHorizon] === null) return null;
    const timing: Timing[] = [];
    for (const move of signal.timing) {
      if (!isObject(move) || typeof move.movePercent !== "number" || move.movePercent <= 0 ||
          typeof move.averageDays !== "number" || move.averageDays <= 0 ||
          typeof move.hitRate !== "number" || !Number.isInteger(move.hitRate) || move.hitRate < 0 || move.hitRate > 100) {
        return null;
      }
      timing.push({ movePercent: move.movePercent, averageDays: move.averageDays, hitRate: move.hitRate });
    }
    signalIds.add(signal.id);
    signals.push({
      id: signal.id,
      group: group.id,
      field: group.field,
      label: group.heading.split(" — ")[0] ?? group.heading,
      threshold: signal.threshold,
      direction: signal.direction,
      events: signal.events,
      zoneName,
      headlineHorizon: signal.headlineHorizon,
      note: signal.note,
      success,
      timing,
      bullet: signal.bullet,
      primary: signal.primary,
      featured: signal.featured,
    });
  }
  if (families.length === 0 || groups.length === 0 || signals.length === 0) return null;
  if (groups.some((group) => !signals.some((signal) => signal.group === group.id))) return null;
  if (families.some((family) => signals.filter((signal) => signal.featured &&
    groups.some((group) => group.id === signal.group && group.family === family.id)).length !== 1)) return null;
  return {
    dataThrough: study.dataThrough,
    index: study.index,
    windowYears: study.windowYears,
    eventDefinition: study.eventDefinition,
    source: study.source,
    families, groups, signals, footnote: value.footnote, summary: value.summary,
  };
}

function inside(signal: Signal, value: number) {
  return signal.direction === "oversold" ? value <= signal.threshold : value >= signal.threshold;
}

function oneDecimal(value: number) {
  return Math.abs(value).toFixed(1);
}

function levelLabel(signal: Signal) {
  if (!signal.field.startsWith("bias")) return String(signal.threshold);
  const magnitude = Number.isInteger(Math.abs(signal.threshold))
    ? Math.abs(signal.threshold).toFixed(0)
    : String(Math.abs(signal.threshold));
  return `${signal.threshold < 0 ? "−" : "+"}${magnitude}%`;
}

function thresholdPhrase(signal: Signal) {
  const side = signal.direction === "oversold" ? "或以下" : "或以上";
  return `${levelLabel(signal)} ${side}`;
}

function readingValue(signal: Signal, value: number) {
  if (signal.field.startsWith("bias")) {
    const sign = value > 0 ? "+" : value < 0 ? "−" : "";
    return `${sign}${oneDecimal(value)}%`;
  }
  return oneDecimal(value);
}

function directionWord(signal: Signal) {
  return signal.direction === "oversold" ? "超卖" : "超买";
}

function outcomeWord(signal: Signal) {
  return signal.direction === "oversold" ? "上升" : "下跌";
}

function entranceWord(signal: Signal) {
  return signal.direction === "oversold" ? "跌至" : "升至";
}

function percentText(value: number) {
  const tenths = Math.round(value * 10);
  return tenths % 10 === 0 ? String(tenths / 10) : (tenths / 10).toFixed(1);
}

function rateFact(signal: Signal) {
  const horizon = signal.headlineHorizon;
  const percent = horizon === null ? null : signal.success[horizon];
  if (horizon === null || percent === null) return "";
  return `${horizon} 日${outcomeWord(signal)}比例 ${percentText(percent)}%（N=${signal.events}）。`;
}

function compactLevel(signal: Signal) {
  const operator = signal.direction === "oversold" ? "≤" : "≥";
  return `${signal.label}${operator}${levelLabel(signal)}`;
}

function featuredFact(signal: Signal) {
  return `历史上 ${compactLevel(signal)} 后，${rateFact(signal)}`;
}

function pickExtreme(signals: Signal[]) {
  return [...signals].sort((left, right) =>
    extremity(right.field, right.threshold) - extremity(left.field, left.threshold) ||
    (left.direction === right.direction ? 0 : left.direction === "oversold" ? -1 : 1) ||
    right.events - left.events)[0] ?? null;
}

export function implicationZoneTag(zones: ImplicationZone[], field: string, value: number) {
  const matches = zones.filter((zone) => zone.field === field &&
    (zone.direction === "oversold" ? value <= zone.threshold : value >= zone.threshold));
  matches.sort((left, right) => right.extremity - left.extremity);
  return matches[0]?.zoneName ?? null;
}

function familySignals(study: ImplicationStudy, familyId: string) {
  const groupIds = new Set(study.groups.filter((group) => group.family === familyId).map((group) => group.id));
  return study.signals.filter((signal) => groupIds.has(signal.group));
}

function rsiCalm(reading: ImplicationReading) {
  const zones = [reading.rsi7, reading.rsi14, reading.rsi30].map((value) => classify("rsi", value).zone);
  if (zones.includes("unfavourable")) return { name: "现时超卖", calm: "已有周期进入超卖。", tag: "当前：超卖" };
  if (zones.includes("caution")) return { name: "现时过热", calm: "已有周期进入过热。", tag: "当前：过热" };
  return { name: "现时中性", calm: "未超买或超卖。", tag: "当前：中性 / 未触发" };
}

function biasCalm(signals: Signal[], reading: ImplicationReading) {
  const deep = signals.some((signal) => signal.direction === "oversold" && inside(signal, reading[signal.field]));
  const hot = signals.some((signal) => signal.direction === "overbought" && inside(signal, reading[signal.field]));
  if (deep && !hot) return { name: "现时超卖", calm: "已到深度超卖。", tag: "当前：超卖" };
  if (hot && !deep) return { name: "现时超买", calm: "已到超买关键位置。", tag: "当前：超买" };
  if (reading.bias60 < 0 && reading.bias120 < 0) return { name: "现时偏弱", calm: "价格仍低于均线，未到深度超卖。", tag: "当前：偏弱 / 未触发" };
  if (reading.bias60 > 0 && reading.bias120 > 0) return { name: "现时偏强", calm: "价格高于均线，未到超买。", tag: "当前：偏强 / 未触发" };
  return { name: "现时中性", calm: "未到深度超卖或超买。", tag: "当前：中性 / 未触发" };
}

function valueList(familyId: string, reading: ImplicationReading, sample: Signal) {
  if (familyId === "rsi") return `7/14/30 为 ${[reading.rsi7, reading.rsi14, reading.rsi30].map(oneDecimal).join(" / ")}`;
  return `60/120 日为 ${readingValue(sample, reading.bias60)} / ${readingValue(sample, reading.bias120)}`;
}

function describeFamily(
  familyId: string,
  signals: Signal[],
  latest: ImplicationReading,
  completed: ImplicationReading,
  prior: ImplicationReading | null,
  provisional: boolean,
) {
  const triggers = prior ? signals.filter((signal) =>
    !inside(signal, prior[signal.field]) && inside(signal, completed[signal.field])) : [];
  const occupied = signals.filter((signal) => inside(signal, latest[signal.field]));
  const trigger = pickExtreme(triggers);
  const held = trigger ? null : pickExtreme(occupied);
  const focus = trigger ?? held;
  const calm = familyId === "bias" ? biasCalm(signals, latest) : rsiCalm(latest);
  const values = valueList(familyId, latest, signals[0]);
  const tail = trigger
    ? `${provisional ? `最近已完成交易日 ${completed.date}，` : ""}${trigger.label} 首次${entranceWord(trigger)} ${thresholdPhrase(trigger)}。`
    : held
      ? `仍处 ${compactLevel(held)}。`
      : calm.calm;
  const second = focus ? (trigger ? rateFact(trigger) : featuredFact(focus)) : featuredFact(signals.find((signal) => signal.featured)!);
  const title = familyId === "bias" ? "BIAS" : "RSI";
  return {
    accent: familyId === "rsi" ? "neutral" as ImplicationAccent : focus ? zoneOf(focus.direction) : "neutral" as ImplicationAccent,
    text: familyId === "rsi"
      ? "RSI（相对强弱指标）用来衡量近期买盘和卖盘谁更占上风，数值在 0 到 100 之间波动。"
      : `${title} ${calm.name}：${values}，${tail}${second}`,
    statusTag: focus ? `当前：${focus.label} ${directionWord(focus)} ${thresholdPhrase(focus)}` : calm.tag,
  };
}

export function buildImplicationView(
  study: ImplicationStudy,
  readings: ImplicationReading[],
  notice: string | null,
  provisional: boolean,
): ImplicationView {
  const latest = readings[readings.length - 1];
  const completedIndex = provisional && readings.length >= 2 ? readings.length - 2 : readings.length - 1;
  const completed = readings[completedIndex];
  const prior = completedIndex > 0 ? readings[completedIndex - 1] : null;
  const occupied = study.signals.filter((signal) => inside(signal, latest[signal.field]));
  const currentIds = new Set(occupied.filter((signal) => {
    const peers = occupied.filter((item) => item.group === signal.group);
    return pickExtreme(peers)?.id === signal.id;
  }).map((signal) => signal.id));
  const families = study.families.map((family) => ({
    id: family.id,
    heading: family.heading,
    definition: family.definition,
    ...describeFamily(family.id, familySignals(study, family.id), latest, completed, prior, provisional),
    groups: study.groups.filter((group) => group.family === family.id).map((group) => ({
      id: group.id,
      heading: group.heading,
      signals: study.signals.filter((signal) => signal.group === group.id).map((signal) => ({
        id: signal.id,
        name: `${signal.label} ${directionWord(signal)} ${thresholdPhrase(signal)}`,
        bullet: signal.bullet,
        current: currentIds.has(signal.id),
        zone: zoneOf(signal.direction),
        events: signal.events,
        direction: signal.direction,
        success: signal.success,
        smallSample: signal.events < 10,
        primary: signal.primary,
      })),
    })),
  }));
  const lead = families.find((family) => family.accent !== "neutral") ?? families[0];

  return {
    accent: lead?.accent ?? "neutral",
    text: lead?.text ?? "",
    notice,
    families,
    footnote: `${study.footnote} 数据来源：${study.source}。数据截至 ${study.dataThrough}（${study.index}，${study.windowYears} 年；${study.eventDefinition}）。`,
    summary: study.summary,
    zones: study.signals.map((signal) => ({
      field: signal.field,
      threshold: signal.threshold,
      direction: signal.direction,
      zoneName: signal.zoneName,
      extremity: extremity(signal.field, signal.threshold),
    })),
  };
}
