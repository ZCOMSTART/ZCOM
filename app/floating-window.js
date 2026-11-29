"use client";

import { useEffect, useRef, useState } from "react";
import { Minus, PanelRight, Square, X } from "lucide-react";

export default function FloatingWindow({ tab, href, label, active, onFocus, onMove, onDock, onClose, onMinimize, onNavigate }) {
  const frame = useRef(null);
  const initialHref = useRef(href);
  const drag = useRef(null);
  const [preview, setPreview] = useState(null);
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

  const left = preview?.x ?? tab.window.x;
  const top = preview?.y ?? tab.window.y;
  return <section className={`floating-window${tab.window.minimized ? " minimized" : ""}`} aria-label={label}
    style={{ "--window-x": `${left}px`, "--window-y": `${top}px`, zIndex: tab.window.z, visibility: active ? "visible" : "hidden", pointerEvents: active ? undefined : "none" }}
    onPointerDown={onFocus}>
    <div className="window-titlebar">
      <div className="window-drag-handle" tabIndex={0} role="button" aria-label={`Move ${label}`}
        title="Drag to move; drop on the right panel to dock. Use arrow keys to move."
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          const bounds = event.currentTarget.closest(".floating-window").getBoundingClientRect();
          drag.current = { x: event.clientX, y: event.clientY, left: bounds.left, top: bounds.top, moved: false };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          const dx = event.clientX - drag.current.x;
          const dy = event.clientY - drag.current.y;
          if (!drag.current.moved && Math.hypot(dx, dy) < 5) return;
          drag.current.moved = true;
          setPreview({ x: drag.current.left + dx, y: drag.current.top + dy });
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
      </div>
      <button type="button" className="window-control" onClick={onMinimize} aria-label={`${tab.window.minimized ? "Restore" : "Minimize"} ${label}`}>
        {tab.window.minimized ? <Square size={15} /> : <Minus size={17} />}
      </button>
      <button type="button" className="window-control" onClick={onDock} aria-label={`Dock ${label}`}><PanelRight size={16} /></button>
      <button type="button" className="window-control window-close" onClick={onClose} aria-label={`Close ${label}`}><X size={17} /></button>
    </div>
    <div className="window-content" hidden={tab.window.minimized}>
      {!ready && <div className="window-loading" role="status">Loading...</div>}
      <iframe ref={frame} src={initialHref.current} title={label} className={ready ? "" : "window-frame-loading"} />
    </div>
  </section>;
}
