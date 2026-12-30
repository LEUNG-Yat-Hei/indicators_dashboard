import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  buildImplicationView, implicationZoneTag, parseImplicationStudy,
} from "./indicator-implications.ts";

const study = parseImplicationStudy(JSON.parse(readFileSync(new URL("../../config/indicator_implications.json", import.meta.url), "utf8")));

function reading(date, overrides = {}) {
  return { date, rsi7: 50, rsi14: 50, rsi30: 50, bias60: 0, bias120: 0, ...overrides };
}

test("the published study parses and keeps RSI and BIAS only", () => {
  assert.ok(study);
  assert.equal(study.dataThrough, "2026-12-18");
  assert.match(study.source, /Updated indicator summary\.docx 成功率表/);
  assert.equal(study.signals.length, 18);
  assert.ok(study.signals.every((signal) => signal.field.startsWith("rsi") || signal.field.startsWith("bias")));
  const bias = study.signals.filter((signal) => signal.field.startsWith("bias")).map((signal) => signal.threshold).sort((left, right) => left - right);
  assert.deepEqual(bias, [-15.5, -14, -12, -10.5, 12, 15]);
  const row = study.signals.find((signal) => signal.id === "bias120-le-12");
  assert.equal(row.events, 9);
  assert.equal(row.success[20], 88.9);
  assert.equal(row.success[60], 88.9);
  assert.match(study.summary, /不宜追高/);
  assert.doesNotMatch(study.summary, /沽出/);
});

test("a first entrance uses the most extreme trigger and keeps N with the horizon", () => {
  const view = buildImplicationView(study, [
    reading("2026-12-28", { rsi7: 25 }),
    reading("2026-12-30", { rsi7: 18 }),
  ], null, false);
  const rsi = view.families.find((family) => family.id === "rsi");
  assert.equal(rsi.text, "RSI（相对强弱指标）用来衡量近期买盘和卖盘谁更占上风，数值在 0 到 100 之间波动。");
  assert.equal(rsi.statusTag, "当前：RSI(7) 超卖 20 或以下");
  assert.doesNotMatch(rsi.text, /卖出|成功率|hit rate/);
  const current = view.families.flatMap((family) => family.groups.flatMap((group) => group.signals)).filter((signal) => signal.current);
  assert.deepEqual(current.map((signal) => signal.id), ["rsi7-le-20"]);
  assert.equal(current[0].name, "RSI(7) 超卖 20 或以下");
});

test("no trigger states the current readings and one sourced historical rate", () => {
  const view = buildImplicationView(study, [
    reading("2026-12-28", { rsi7: 62.9, rsi14: 53.2, rsi30: 47.1, bias60: -1.8, bias120: -5.9 }),
    reading("2026-12-30", { rsi7: 62.9, rsi14: 53.2, rsi30: 47.1, bias60: -1.8, bias120: -5.9 }),
  ], null, false);
  assert.equal(view.accent, "neutral");
  assert.equal(view.notice, null);
  const rsi = view.families.find((family) => family.id === "rsi");
  const bias = view.families.find((family) => family.id === "bias");
  assert.equal(rsi.text, "RSI（相对强弱指标）用来衡量近期买盘和卖盘谁更占上风，数值在 0 到 100 之间波动。");
  assert.equal(rsi.statusTag, "当前：中性 / 未触发");
  assert.equal(bias.text, "BIAS 现时偏弱：60/120 日为 −1.8% / −5.9%，价格仍低于均线，未到深度超卖。历史上 BIAS(120)≤−12% 后，20 日上升比例 88.9%（N=9）。");
  assert.equal(bias.statusTag, "当前：偏弱 / 未触发");
  assert.match(view.footnote, /Updated indicator summary\.docx 成功率表/);
  assert.match(view.footnote, /数据截至 2026-12-18/);
});

test("editing N and a success rate changes the strip and disclosure without code", () => {
  const edited = structuredClone(study);
  const signal = edited.signals.find((item) => item.id === "rsi14-le-30");
  signal.events = 11;
  signal.success[20] = 70;
  const view = buildImplicationView(edited, [
    reading("2026-12-28", { rsi30: 47.1 }),
    reading("2026-12-30", { rsi30: 47.1 }),
  ], null, false);
  const rsi = view.families.find((family) => family.id === "rsi");
  assert.equal(rsi.text, "RSI（相对强弱指标）用来衡量近期买盘和卖盘谁更占上风，数值在 0 到 100 之间波动。");
  const shown = rsi.groups.flatMap((group) => group.signals).find((item) => item.id === "rsi14-le-30");
  assert.equal(shown.events, 11);
  assert.equal(shown.success[20], 70);
  assert.equal(shown.smallSample, false);
  assert.equal(shown.primary, true);
});

test("a small overbought sample keeps N and is not called a sell signal", () => {
  const view = buildImplicationView(study, [
    reading("2026-12-28", { rsi14: 75 }),
    reading("2026-12-30", { rsi14: 81 }),
  ], null, false);
  const rsi = view.families.find((family) => family.id === "rsi");
  assert.equal(rsi.text, "RSI（相对强弱指标）用来衡量近期买盘和卖盘谁更占上风，数值在 0 到 100 之间波动。");
  assert.equal(rsi.statusTag, "当前：RSI(14) 超买 80 或以上");
  assert.doesNotMatch(rsi.text, /卖出/);
  const row = view.families.flatMap((family) => family.groups.flatMap((group) => group.signals)).find((signal) => signal.id === "rsi14-ge-80");
  assert.equal(row.primary, false);
});

test("tooltip zones stay a short name", () => {
  const view = buildImplicationView(study, [reading("2026-12-30", { rsi30: 34.2 })], null, false);
  assert.equal(implicationZoneTag(view.zones, "rsi30", 34.2), "超卖区");
  assert.equal(implicationZoneTag(view.zones, "rsi7", 63.1), null);
  assert.equal(implicationZoneTag(view.zones, "macd", 10), null);
  for (const zone of view.zones) assert.ok(zone.zoneName === "超卖区" || zone.zoneName === "超买区");
});

test("an invalid study is rejected instead of rendering placeholder rates", () => {
  assert.equal(parseImplicationStudy({}), null);
  const broken = structuredClone(JSON.parse(readFileSync(new URL("../../config/indicator_implications.json", import.meta.url), "utf8")));
  delete broken.signals[0].events;
  assert.equal(parseImplicationStudy(broken), null);
  broken.signals[0].events = 25;
  broken.signals[0].success["20"] = 64.25;
  assert.equal(parseImplicationStudy(broken), null);
  delete broken.study.source;
  broken.signals[0].success["20"] = 64;
  assert.equal(parseImplicationStudy(broken), null);
});
