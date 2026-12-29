import { useRef } from "react";
import { ChevronUp } from "lucide-react";

export type SheetPosition = "collapsed" | "open" | "expanded";

export default function SheetHandle({
  position,
  change,
  label,
}: {
  position: SheetPosition;
  change: (position: SheetPosition) => void;
  label: string;
}) {
  const drag = useRef<{ id: number; y: number; height: number } | null>(null);
  const moved = useRef(false);
  const collapsed = position === "collapsed";

  function finish(button: HTMLButtonElement) {
    drag.current = null;
    const panel = button.parentElement!;
    delete panel.dataset.dragging;
    panel.style.removeProperty("--drag-height");
  }

  return (
    <button
      type="button"
      className="sheetHandle"
      aria-label={(collapsed ? "Show " : "Minimise ") + label}
      aria-expanded={!collapsed}
      onClick={(event) => {
        // A pointer release can generate a click after a swipe.
        if (event.detail && moved.current) return;
        change(collapsed ? "open" : "collapsed");
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowUp") change(collapsed ? "open" : "expanded");
        else if (event.key === "ArrowDown")
          change(position === "expanded" ? "open" : "collapsed");
        else return;
        event.preventDefault();
      }}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        const handle = event.currentTarget;
        handle.setPointerCapture(event.pointerId);
        moved.current = false;
        drag.current = {
          id: event.pointerId,
          y: event.clientY,
          height: handle.parentElement!.offsetHeight,
        };
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (start?.id !== event.pointerId) return;
        const delta = start.y - event.clientY;
        if (!moved.current && Math.abs(delta) < 6) return;
        const panel = event.currentTarget.parentElement!;
        if (!moved.current) panel.dataset.dragging = "";
        moved.current = true;
        panel.style.setProperty("--drag-height", start.height + delta + "px");
      }}
      onPointerUp={(event) => {
        const start = drag.current;
        if (start?.id !== event.pointerId) return;
        const delta = start.y - event.clientY;
        finish(event.currentTarget);
        if (!moved.current || Math.abs(delta) < 24) return;
        const longSwipe = Math.abs(delta) > window.innerHeight * 0.45;
        if (delta > 0) change(collapsed && !longSwipe ? "open" : "expanded");
        else
          change(position === "expanded" && !longSwipe ? "open" : "collapsed");
      }}
      onLostPointerCapture={(event) => {
        if (drag.current?.id === event.pointerId) finish(event.currentTarget);
      }}
    >
      {collapsed && (
        <span>
          Show {label} <ChevronUp size={16} />
        </span>
      )}
    </button>
  );
}
