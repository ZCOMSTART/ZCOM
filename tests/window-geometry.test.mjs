import { strict as assert } from "node:assert";
import { test } from "node:test";
import { resizeWindow } from "../app/window-geometry.mjs";

const rect = { x: 300, y: 150, width: 520, height: 500 };
const viewport = { width: 1200, height: 900, top: 72 };

test("resizes opposite edges and corners without moving the fixed sides", () => {
  assert.deepEqual(resizeWindow(rect, "se", 100, -80, viewport), { x: 300, y: 150, width: 620, height: 420 });
  assert.deepEqual(resizeWindow(rect, "nw", -100, 50, viewport), { x: 200, y: 200, width: 620, height: 450 });
  assert.deepEqual(resizeWindow(rect, "e", -100, 80, viewport), { ...rect, width: 420 });
  assert.deepEqual(resizeWindow(rect, "n", 100, -50, viewport), { ...rect, y: 100, height: 550 });
});

test("enforces minimum size and viewport boundaries", () => {
  assert.deepEqual(resizeWindow(rect, "nw", 1000, 1000, viewport), { x: 560, y: 470, width: 260, height: 180 });
  assert.deepEqual(resizeWindow(rect, "nw", -1000, -1000, viewport), { x: 0, y: 72, width: 820, height: 578 });
  assert.deepEqual(resizeWindow(rect, "se", 1000, 1000, viewport), { ...rect, width: 900, height: 750 });
});
