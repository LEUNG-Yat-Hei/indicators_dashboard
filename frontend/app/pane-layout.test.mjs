import { strict as assert } from "node:assert";
import { test } from "node:test";
import { technicalPaneLayout } from "./pane-layout.ts";

function pixels(value, plot) {
  return Number(value.replace("%", "")) / 100 * plot;
}

test("the RSI slot keeps the other panes the same size and in order", () => {
  const basis = 1000;
  const layout = technicalPaneLayout(basis, 140);
  const plot = layout.chartHeight - layout.marginTop - layout.marginBottom;
  const price = pixels(layout.price.height, plot);
  const rsiEnd = pixels(layout.rsi.top, plot) + pixels(layout.rsi.height, plot);
  const macdTop = pixels(layout.macd.top, plot);
  const macdHeight = pixels(layout.macd.height, plot);
  const biasTop = pixels(layout.bias.top, plot);
  const biasEnd = biasTop + pixels(layout.bias.height, plot);
  assert.ok(layout.chartHeight > basis);
  assert.ok(macdTop - rsiEnd >= 148);
  assert.ok(biasTop >= macdTop + macdHeight);
  assert.ok(Math.abs(biasEnd - plot) < 1);
  assert.ok(price > macdHeight && macdHeight > pixels(layout.rsi.height, plot));
});
