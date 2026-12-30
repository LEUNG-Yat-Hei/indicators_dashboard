import { strict as assert } from "node:assert";
import { test } from "node:test";
import { previousChange, referencePositions, sparklinePath } from "./kpi-math.ts";

test("change uses the immediately preceding observation without filling missing values", () => {
  assert.equal(previousChange(52, [45, 50, 52]), 2);
  assert.equal(previousChange(52, [45, null, 52]), null);
  assert.equal(previousChange(null, [45, null]), null);
});

test("sparklines retain gaps and handle empty or constant data", () => {
  assert.equal(sparklinePath([null, null]), "");
  assert.equal(sparklinePath([5, 5]), "M0.00,15.00 L100.00,15.00");
  assert.equal(sparklinePath([0, null, 100]), "M0.00,28.00  M100.00,2.00");
});

test("reference bars map and clamp values around the reference", () => {
  assert.deepEqual(referencePositions(42.11, 0, 100, 50), { value: 42.11, reference: 50 });
  assert.deepEqual(referencePositions(-10, -5, 5, 0), { value: 0, reference: 50 });
});
