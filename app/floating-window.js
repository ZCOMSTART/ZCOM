"use client";

import { useEffect, useRef, useState } from "react";
import { Minus, PanelRight, Square, X } from "lucide-react";
import { interpolateRect, resizeWindow } from "./window-geometry.mjs";

const RESIZE_DIRECTIONS = { n: "top", s: "bottom", e: "right", w: "left", ne: "top right", nw: "top left", se: "bottom right", sw: "bottom left" };

export default function FloatingWindow({ tab, href, label, active, onFocus, onMove, onResize, onDock, onClose, onMinimize, onNavigate }) {
  const frame = useRef(null);
  const container = useRef(null);
  const initialHref = useRef(href);
  const drag = useRef(null);
  const resize = useRef(null);
  const [preview, setPreview] = useState(null);
  const [resizePreview, setResizePreview] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    function receive(event) {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === "zcom-window-focus") { onFocus(); return; }
      if (event.data?.type !== "zcom-window-location") return;
      setReady(true);
      onNavigate(event.data.tab);
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [onNavigate, onFocus]);

  function resizeFrom(rect, direction, dx, dy) {
    const top = document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0;
    return resizeWindow(rect, direction, dx, dy, { width: window.innerWidth, height: window.innerHeight, top });
  }

  const left = resizePreview?.x ?? preview?.x ?? tab.window.x;
  const top = resizePreview?.y ?? preview?.y ?? tab.window.y;
  const width = resizePreview?.width ?? tab.window.width;
  const height = resizePreview?.height ?? tab.window.height;
  const docking = preview?.dockProgress > 0;
  const cardHeight = tab.type === "post" ? 64 : 48;
  const date = tab.type === "post" && tab.date && !Number.isNaN(Date.parse(tab.date))
    ? new Date(tab.date).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : null;
  return <section ref={container} className={`floating-window${tab.window.minimized ? " minimized" : ""}${resizePreview || preview ? " window-interacting" : ""}${docking ? " window-docking" : ""}`} aria-label={label}
    style={{ "--window-x": `${left}px`, "--window-y": `${top}px`, "--window-width": width ? `${width}px` : undefined, "--window-height": height ? `${height}px` : undefined, "--dock-progress": preview?.dockProgress || 0, width: docking ? `${preview.width}px` : undefined, height: docking ? `${preview.height}px` : undefined, zIndex: tab.window.z, visibility: active ? "visible" : "hidden", pointerEvents: active ? undefined : "none" }}
    onPointerDown={onFocus}>
    <div className="window-titlebar" style={docking ? { height: 44 + (cardHeight - 44) * preview.dockProgress } : undefined}>
      <div className="window-drag-handle" tabIndex={0} role="button" aria-label={`Move ${label}`}
        title="Drag to move; drop on the right panel to dock. Use arrow keys to move."
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          const bounds = event.currentTarget.closest(".floating-window").getBoundingClientRect();
          drag.current = { x: event.clientX, y: event.clientY, left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height, moved: false };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          const dx = event.clientX - drag.current.x;
          const dy = event.clientY - drag.current.y;
          if (!drag.current.moved && Math.hypot(dx, dy) < 5) return;
          drag.current.moved = true;
          const sidebar = document.querySelector(".navigation-sidebar")?.getBoundingClientRect();
          const topbar = document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0;
          const base = {
            x: Math.max(0, Math.min(drag.current.left + dx, (sidebar?.left ?? window.innerWidth) - 100)),
            y: Math.max(topbar, Math.min(drag.current.top + dy, window.innerHeight - 48)),
            width: drag.current.width, height: drag.current.height,
          };
          const inSidebar = sidebar && event.clientY >= sidebar.top && event.clientY <= sidebar.bottom && event.clientX <= sidebar.right;
          const dockProgress = inSidebar ? Math.max(0, Math.min(1, (event.clientX - sidebar.left) / Math.min(100, sidebar.width / 2))) : 0;
          const target = sidebar ? { x: sidebar.left, y: Math.max(sidebar.top, Math.min(event.clientY - cardHeight / 2, sidebar.bottom - cardHeight)), width: sidebar.width, height: cardHeight } : base;
          setPreview({ ...interpolateRect(base, target, dockProgress), dockProgress });
        }}
        onPointerUp={(event) => {
          if (!drag.current) return;
          if (drag.current.moved) {
            const sidebar = document.querySelector(".navigation-sidebar")?.getBoundingClientRect();
            if (sidebar && event.clientX >= sidebar.left && event.clientX <= sidebar.right && event.clientY >= sidebar.top && event.clientY <= sidebar.bottom) onDock();
            else onMove({ x: drag.current.left + event.clientX - drag.current.x, y: drag.current.top + event.clientY - drag.current.y });
          }
          drag.current = null;
          setPreview(null);
        }}
        onPointerCancel={() => { drag.current = null; setPreview(null); }}
        onLostPointerCapture={() => { drag.current = null; setPreview(null); }}
        onKeyDown={(event) => {
          const offsets = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] };
          if (!offsets[event.key]) return;
          event.preventDefault();
          onMove({ x: left + offsets[event.key][0], y: top + offsets[event.key][1] });
        }}>
        <span>{label}</span>
        {docking && date && <time style={{ opacity: Math.max(0, (preview.dockProgress - .4) / .6) }}>{date}</time>}
      </div>
      <button type="button" className="window-control" style={docking ? { flexBasis: 38 * (1 - preview.dockProgress) } : undefined} onClick={onMinimize} aria-label={`${tab.window.minimized ? "Restore" : "Minimize"} ${label}`}>
        {tab.window.minimized ? <Square size={15} /> : <Minus size={17} />}
      </button>
      <button type="button" className="window-control" style={docking ? { flexBasis: 38 * (1 - preview.dockProgress) } : undefined} onClick={onDock} aria-label={`Dock ${label}`}><PanelRight size={16} /></button>
      <button type="button" className="window-control window-close" style={docking ? { flexBasis: 38 * (1 - preview.dockProgress) } : undefined} onClick={onClose} aria-label={`Close ${label}`}><X size={17} /></button>
    </div>
    <div className="window-content" hidden={tab.window.minimized}>
      {!ready && <div className="window-loading" role="status">Loading...</div>}
      <iframe ref={frame} src={initialHref.current} title={label} className={ready ? "" : "window-frame-loading"} />
    </div>
    {!tab.window.minimized && Object.entries(RESIZE_DIRECTIONS).map(([direction, name]) => <div
      key={direction} className={`window-resize window-resize-${direction}`} role="button" tabIndex={0}
      aria-label={`Resize ${label} from ${name}`} title="Drag or use arrow keys to resize"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const { x, y, width, height } = container.current.getBoundingClientRect();
        resize.current = { direction, x: event.clientX, y: event.clientY, rect: { x, y, width, height } };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!resize.current) return;
        const start = resize.current;
        setResizePreview(resizeFrom(start.rect, start.direction, event.clientX - start.x, event.clientY - start.y));
      }}
      onPointerUp={(event) => {
        if (!resize.current) return;
        const start = resize.current;
        onResize(resizeFrom(start.rect, start.direction, event.clientX - start.x, event.clientY - start.y));
        resize.current = null;
        setResizePreview(null);
      }}
      onPointerCancel={() => { resize.current = null; setResizePreview(null); }}
      onLostPointerCapture={() => { resize.current = null; setResizePreview(null); }}
      onKeyDown={(event) => {
        const offsets = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] };
        const offset = offsets[event.key];
        if (!offset) return;
        event.preventDefault();
        const { x, y, width, height } = container.current.getBoundingClientRect();
        onResize(resizeFrom({ x, y, width, height }, direction, offset[0], offset[1]));
      }} />)}
  </section>;
}
