export function resizeWindow(rect, direction, dx, dy, viewport) {
  const minWidth = 260;
  const minHeight = 180;
  let { x, y, width, height } = rect;
  const right = x + width;
  const bottom = y + height;
  if (direction.includes("w")) {
    x = Math.max(0, Math.min(right - minWidth, x + dx));
    width = right - x;
  } else if (direction.includes("e")) {
    width = Math.max(minWidth, Math.min(Math.max(minWidth, viewport.width - x), width + dx));
  }
  if (direction.includes("n")) {
    y = Math.max(viewport.top, Math.min(bottom - minHeight, y + dy));
    height = bottom - y;
  } else if (direction.includes("s")) {
    height = Math.max(minHeight, Math.min(Math.max(minHeight, viewport.height - y), height + dy));
  }
  return { x, y, width, height };
}
