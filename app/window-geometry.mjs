export function interpolateRect(from, to, progress) {
  const amount = Math.max(0, Math.min(1, progress));
  return Object.fromEntries(["x", "y", "width", "height"].map((key) => [key, from[key] + (to[key] - from[key]) * amount]));
}

export function isWindowDockPoint(x, y, sidebar) {
  return !!sidebar && x >= sidebar.left && x <= sidebar.right && y >= 0 && y <= sidebar.bottom;
}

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
