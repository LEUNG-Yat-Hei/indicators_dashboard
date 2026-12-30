import { strict as assert } from "node:assert";
import { test } from "node:test";
import { paintZoneLabels } from "./chart-labels.ts";

test("hiding a breadth line does not read points from a series that has none", () => {
  const chart = {
    series: [
      { options: { id: "breadth20" }, visible: false, color: "#0a479f" },
      { options: { id: "breadth50" }, visible: true, color: "#006b73" },
      { options: { id: "breadth200" }, visible: true },
    ],
  };
  assert.doesNotThrow(() => paintZoneLabels(chart));
});
