import { strict as assert } from "node:assert";
import { test } from "node:test";
import { alertInk, classify, rateMarket, scales, zoneColors, zonePlotBands, zonePlotLines } from "./zones.ts";

test("alert colours stay amber for caution and green for unfavourable", () => {
  assert.equal(zoneColors.caution.ink, "#A86B00");
  assert.equal(zoneColors.unfavourable.ink, "#1E8449");
});

test("named bands agree with the colour used for a reading inside them", () => {
  const cases = [
    ["rsi", 29.99, "unfavourable", "超卖"],
    ["rsi", 30, "neutral", "过渡"],
    ["rsi", 40, "neutral", "中性"],
    ["rsi", 49.99, "neutral", "中性"],
    ["rsi", 50, "favourable", "有利"],
    ["rsi", 69.99, "favourable", "有利"],
    ["rsi", 70, "caution", "过热"],
    ["rsi", 85, "caution", "过热"],
    ["breadth", 42.11, "neutral", "中性"],
    ["breadth", 30, "neutral", "过渡"],
    ["breadth", 29.99, "unfavourable", "超卖"],
    ["breadth", 50, "neutral", "中性"],
    ["breadth", 50.01, "favourable", "有利"],
    ["breadth", 85, "favourable", "有利"],
    ["breadth", 85.01, "caution", "超买"],
    ["bias", 0, "favourable", "有利"],
    ["bias", -5, "favourable", "有利"],
    ["bias", 5, "favourable", "有利"],
    ["bias", -5.9, "neutral", "过渡"],
    ["bias", 8, "neutral", "中性"],
    ["bias", 10, "neutral", "中性"],
    ["bias", 10.01, "caution", "拉伸"],
    ["bias", -10, "neutral", "过渡"],
    ["bias", -10.01, "unfavourable", "深低于趋势"],
    ["vhsi", 16, "favourable", "平静"],
    ["vhsi", 16.99, "favourable", "平静"],
    ["vhsi", 17, "neutral", "中性"],
    ["vhsi", 19.59, "neutral", "中性"],
    ["vhsi", 40, "neutral", "中性"],
    ["vhsi", 40.01, "unfavourable", "压力"],
    ["hsahp", 100, "caution", "谨慎"],
    ["hsahp", 114.99, "caution", "谨慎"],
    ["hsahp", 117, "neutral", "过渡"],
    ["hsahp", 133.93, "neutral", "中性"],
    ["hsahp", 148, "neutral", "过渡"],
    ["hsahp", 150.01, "caution", "谨慎"],
  ];
  for (const [scale, value, zone, label] of cases) {
    const reading = classify(scale, value);
    assert.equal(reading.zone, zone, `${scale} ${value}`);
    assert.equal(reading.label, label, `${scale} ${value}`);
    assert.equal(reading.ink, zoneColors[zone === "neutral" && label === "过渡" ? "neutral" : zone].ink);
    if (zone === "caution") assert.equal(reading.points, 0, `${scale} ${value} caution must not score a direction`);
  }
  assert.equal(classify("breadth", 42.11).ink, "#64748B");
  assert.notEqual(classify("breadth", 42.11).ink, zoneColors.unfavourable.ink);
  assert.equal(classify("vhsi", 16).ink, "#C0392B");
  assert.equal(classify("vhsi", 41).ink, "#1E8449");
});

test("charts shade and mark only alert thresholds", () => {
  const labels = {
    rsi: ["超卖", "过热"],
    breadth: ["超卖", "超买"],
    bias: ["深低于趋势", "拉伸"],
    vhsi: ["平静", "压力"],
    hsahp: ["谨慎", "谨慎"],
  };
  for (const scale of Object.keys(scales)) {
    const bands = zonePlotBands(scale);
    assert.deepEqual(bands.map((band) => band.label.text), labels[scale]);
    for (const band of bands) {
      if (scale === "vhsi" && band.label.text === "平静") {
        assert.equal(band.color, zoneColors.favourable.band);
      } else {
        assert.notEqual(band.color, zoneColors.favourable.band);
        assert.notEqual(band.color, zoneColors.neutral.band);
      }
      assert.ok(band.label.text);
    }
  }
  for (const band of scales.hsahp) assert.equal(band.zone === "caution" || band.zone === "neutral", true);
  assert.deepEqual(zonePlotLines("rsi").map((line) => [line.value, line.color]), [
    [30, zoneColors.unfavourable.ink], [70, zoneColors.caution.ink],
  ]);
  assert.deepEqual(zonePlotLines("breadth").map((line) => line.value), [30, 85]);
  assert.deepEqual(zonePlotLines("bias").map((line) => [line.value, line.color]), [
    [-10, zoneColors.unfavourable.ink], [10, zoneColors.caution.ink],
  ]);
  assert.deepEqual(zonePlotLines("vhsi").map((line) => [line.value, line.color]), [
    [17, zoneColors.favourable.ink], [40, zoneColors.unfavourable.ink],
  ]);
  assert.equal(zonePlotLines("vhsi")[0].label?.text, "17");
  assert.deepEqual(zonePlotLines("hsahp").map((line) => line.value).sort((a, b) => a - b), [100, 115, 150]);
  assert.equal(alertInk("breadth", 42.11, "#164f78"), "#164f78");
  assert.equal(alertInk("breadth", 66.32, "#0a479f"), "#0a479f");
  assert.equal(alertInk("breadth", 20, "#0a479f"), zoneColors.unfavourable.ink);
  assert.equal(alertInk("rsi", 75, "#54278f"), zoneColors.caution.ink);
  assert.equal(alertInk("vhsi", 16, "#1f6aa5"), "#1f6aa5");
  assert.equal(alertInk("vhsi", 41, "#1f6aa5"), zoneColors.unfavourable.ink);
});

test("stance uses the same readings and keeps amber out of the direction", () => {
  const mixed = rateMarket([
    { scale: "rsi", value: 53.39 },
    { scale: "breadth", value: 66.32 },
    { scale: "breadth", value: 51.58 },
    { scale: "breadth", value: 42.11 },
    { scale: "bias", value: -5.9 },
    { scale: "vhsi", value: 19.59 },
  ]);
  assert.equal(mixed.mean, 1);
  assert.equal(mixed.stance.label, "中性偏强");
  assert.equal(mixed.stance.chipFill, "transparent");
  assert.notEqual(mixed.stance.ink, zoneColors.favourable.ink);

  const strong = rateMarket([{ scale: "rsi", value: 60 }, { scale: "breadth", value: 60 }, { scale: "bias", value: 0 }, { scale: "vhsi", value: 15 }]);
  assert.equal(strong.stance.label, "强势健康");
  assert.equal(strong.stance.chipFill, "transparent");
  assert.equal(rateMarket([
    { scale: "rsi", value: 55 }, { scale: "breadth", value: 60 }, { scale: "breadth", value: 55 }, { scale: "breadth", value: 42 },
    { scale: "bias", value: 0 }, { scale: "vhsi", value: 20 },
  ]).stance.label, "偏强");
  assert.equal(rateMarket([{ scale: "rsi", value: 45 }, { scale: "breadth", value: 45 }, { scale: "bias", value: 8 }, { scale: "vhsi", value: 20 }]).stance.label, "中性");
  const leaning = rateMarket([{ scale: "rsi", value: 25 }, { scale: "breadth", value: 20 }, { scale: "bias", value: 8 }, { scale: "vhsi", value: 20 }]);
  assert.equal(leaning.stance.label, "中性偏弱");
  assert.equal(leaning.stance.chipFill, "transparent");
  const soft = rateMarket([{ scale: "rsi", value: 25 }, { scale: "breadth", value: 20 }, { scale: "vhsi", value: 20 }]);
  assert.equal(soft.stance.label, "偏弱");
  assert.equal(soft.stance.ink, zoneColors.unfavourable.ink);
  assert.equal(soft.stance.chipFill, zoneColors.unfavourable.ink);
  const weakest = rateMarket([
    { scale: "rsi", value: 20 }, { scale: "breadth", value: 10 }, { scale: "breadth", value: 15 },
    { scale: "bias", value: -20 }, { scale: "vhsi", value: 40 },
  ]);
  assert.equal(weakest.stance.label, "极弱");
  assert.equal(weakest.stance.chipFill, zoneColors.unfavourable.ink);

  const hot = rateMarket([
    { scale: "rsi", value: 75 },
    { scale: "breadth", value: 90 },
    { scale: "bias", value: 12 },
    { scale: "vhsi", value: 16 },
  ]);
  assert.equal(hot.mean, 0.5);
  assert.equal(hot.stance.label, "中性偏强");
  assert.notEqual(hot.stance.ink, zoneColors.caution.ink);
});
