import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { Pin } from "./model";
import { boundsOf } from "./journeyMap";

type XY = [number, number];
type Point = { x: number; y: number };
type View = Point & { scale: number };
// The same Mercator grid as the paths decoded from the zoom-9 tiles.
export function plane([lon, lat]: XY): Point {
  const north = Math.asinh(Math.tan((lat * Math.PI) / 180));
  return {
    x: (((lon + 180) / 360) * 512 - 359) * 1024,
    y: ((1 - north / Math.PI) * 256 - 226) * 1024,
  };
}

export function coordinates({ x, y }: Point): XY {
  return [
    ((x / 1024 + 359) / 512) * 360 - 180,
    (Math.atan(Math.sinh(Math.PI * (1 - (y / 1024 + 226) / 256))) * 180) /
      Math.PI,
  ];
}

function fit(w: number, h: number, bounds?: [XY, XY]): View {
  const small = h < 420;
  const [sw, ne] =
    bounds ??
    (small
      ? [
          [72.765, 18.958],
          [72.98, 19.145],
        ]
      : [
          [72.755, 18.911],
          [73.14, 19.26],
        ]);
  const a = plane(sw),
    b = plane(ne);
  const scale = Math.max(
    0.5,
    Math.min(
      (w - (bounds ? 110 : 36)) / Math.max(1, b.x - a.x),
      Math.max(h * 0.36, h - (bounds ? 220 : 102)) / Math.max(1, a.y - b.y),
      bounds ? 16 : 4,
    ),
  );
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, scale };
}

export function useMapCamera(
  bounds: [XY, XY] | undefined,
  focus: Pin | null,
  people: Pin[],
  onPoint: (lon: number, lat: number) => void,
) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ start: Point; view: View } | null>(null);
  const [{ w, h }, resize] = useState({ w: 1000, h: 800 });
  const [custom, set] = useState<View | null>(null);
  const view = custom ?? fit(w, h, bounds);
  const { scale } = view;
  const x = w / 2 - view.x * scale,
    y = h / 2 - view.y * scale;
  const project = ({ lon, lat }: Pick<Pin, "lon" | "lat">) => {
    const point = plane([lon, lat]);
    return { x: x + point.x * scale, y: y + point.y * scale };
  };
  useEffect(() => {
    const el = ref.current!;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth && el.clientHeight)
        resize({ w: el.clientWidth, h: el.clientHeight });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    set(
      !bounds && focus ? { ...plane([focus.lon, focus.lat]), scale: 3 } : null,
    );
  }, [bounds, focus]);
  const pins = people.map((a) => [a.lon, a.lat].join(",")).join("|");
  useEffect(() => {
    if (
      !bounds &&
      people.some((a) => {
        const p = project(a);
        return p.x < 0 || p.x > w || p.y < 0 || p.y > h;
      })
    )
      set(fit(w, h, boundsOf(people.map((a) => [a.lon, a.lat]))));
  }, [pins, w, h]);
  const zoom = (factor: number) =>
    set({ ...view, scale: Math.max(0.5, Math.min(32, scale * factor)) });
  const pan = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.start.x,
      dy = e.clientY - d.start.y;
    if (Math.hypot(dx, dy) < 4) return;
    set({
      ...d.view,
      x: Math.max(0, Math.min(2048, d.view.x - dx / d.view.scale)),
      y: Math.max(0, Math.min(4096, d.view.y - dy / d.view.scale)),
    });
  };
  return {
    w,
    h,
    x,
    y,
    scale,
    ref,
    project,
    zoom,
    reset: () => set(null),
    handlers: {
      onPointerDown(e: PointerEvent<HTMLDivElement>) {
        if (!e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { start: { x: e.clientX, y: e.clientY }, view };
      },
      onPointerMove(e: PointerEvent<HTMLDivElement>) {
        if (e.isPrimary) pan(e);
      },
      onPointerCancel() {
        drag.current = null;
      },
      onPointerUp(e: PointerEvent<HTMLDivElement>) {
        if (!e.isPrimary || !drag.current) return;
        const { start } = drag.current;
        drag.current = null;
        if (Math.hypot(start.x - e.clientX, start.y - e.clientY) >= 4) return;
        const rect = e.currentTarget.getBoundingClientRect();
        onPoint(
          ...coordinates({
            x: (e.clientX - rect.left - x) / scale,
            y: (e.clientY - rect.top - y) / scale,
          }),
        );
      },
      onWheel(e: React.WheelEvent) {
        zoom(e.deltaY < 0 ? 1.25 : 0.8);
      },
    },
  };
}
