import { strict as assert } from "node:assert";
import { test } from "node:test";
import { interpolateRect, isWindowDockPoint, resizeWindow } from "../app/window-geometry.mjs";

const rect = { x: 300, y: 150, width: 520, height: 500 };
const viewport = { width: 1200, height: 900, top: 72 };

test("morphs smoothly between card and window bounds in both directions", () => {
  const card = { x: 900, y: 200, width: 260, height: 64 };
  const window = { x: 600, y: 180, width: 520, height: 600 };
  assert.deepEqual(interpolateRect(card, window, 0), card);
  assert.deepEqual(interpolateRect(card, window, 0.5), { x: 750, y: 190, width: 390, height: 332 });
  assert.deepEqual(interpolateRect(card, window, 1), window);
  assert.deepEqual(interpolateRect(window, card, 0.5), interpolateRect(card, window, 0.5));
});

test("docks over the sidebar and the part of the top bar above it", () => {
  const sidebar = { left: 940, right: 1200, top: 72, bottom: 900 };
  assert.equal(isWindowDockPoint(1000, 20, sidebar), true);
  assert.equal(isWindowDockPoint(1000, 400, sidebar), true);
  assert.equal(isWindowDockPoint(939, 20, sidebar), false);
  assert.equal(isWindowDockPoint(1000, -1, sidebar), false);
  assert.equal(isWindowDockPoint(1000, 901, sidebar), false);
  assert.equal(isWindowDockPoint(1000, 20, null), false);
});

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
