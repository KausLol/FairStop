"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { fitJourney, journeyLayers, trace } from "./journeyMap";
import maplibregl, {
  type LayerSpecification,
  type StyleSpecification,
} from "maplibre-gl";
import {
  TrainFront,
  IndianRupee,
  Plus,
  Minus,
  LocateFixed,
  X,
} from "lucide-react";
import {
  Area,
  Catalog,
  Pin,
  Query,
  ResponseData,
  price,
  money,
  letters,
  localTrain,
  pinColors,
} from "./model";

const rail = "#495a76";
const metroLines = [
  ["l1", "1", "#2179ce"],
  ["2a", "2A", "#d59e0c"],
  ["2b", "2B", "#db671e"],
  ["l3", "3", "#008d86"],
  ["7", "7", "#dc4351"],
  ["9", "9", "#b5348c"],
  ["nm1", "NM1", "#8041b6"],
] as const;
const ink = ["#e5e7ff", "#c0c5fc", "#969afa", "#5d5bd9", "#37338d"];
const bands = ["<40k", "40–55k", "55–70k", "70–85k", "85k+"];
const main =
  "TNA BA ADH DR GC VSH BVI CSMT CCG CLA CMBR BSR GMN PNVL NEU KYN MIRA MDD VK MLND DI BEPR MMCT VR AIRL BND STC".split(
    " ",
  );
function baseLayers(source: "local" | "detail"): LayerSpecification[] {
  function baseLayer(name: string) {
    return {
      id: source + name,
      source,
      "source-layer": name,
      ...(source === "detail" ? { minzoom: 12 } : {}),
    };
  }
  return [
    {
      ...baseLayer("landcover"),
      type: "fill",
      filter: ["in", "class", "wood", "grass", "farmland"],
      paint: { "fill-color": "#d9e8d4" },
    },
    {
      ...baseLayer("park"),
      type: "fill",
      paint: { "fill-color": "#dbead6", "fill-opacity": 0.8 },
    },
    {
      ...baseLayer("water"),
      type: "fill",
      paint: { "fill-color": "#b8dce6", "fill-antialias": false },
    },
    {
      ...baseLayer("waterway"),
      type: "line",
      paint: { "line-color": "#b8dce6", "line-width": 1 },
    },
    {
      ...baseLayer("building"),
      type: "fill",
      minzoom: 14,
      paint: { "fill-color": "#e3e3dc" },
    },
    {
      ...baseLayer("transportation"),
      type: "line",
      filter: ["!in", "class", "rail", "transit", "ferry", "aerialway"],
      paint: {
        "line-color": "#fff",
        "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1, 15, 5],
      },
    },
    {
      ...baseLayer("transportation"),
      id: source + "road",
      type: "line",
      filter: ["in", "class", "primary", "trunk", "motorway", "secondary"],
      paint: {
        "line-color": "#e0d9c5",
        "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.9, 15, 3],
      },
    },
  ];
}

function stations(c: Catalog): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: "FeatureCollection",
    features: c.areas.map((a) => ({
      type: "Feature",
      properties: {},
      geometry: { type: "Point", coordinates: [a.lon, a.lat] },
    })),
  };
}

function style(): StyleSpecification {
  const base = location.origin;
  const layers: LayerSpecification[] = [
    {
      id: "ground",
      type: "background",
      paint: { "background-color": "#f4f3ed" },
    },
    ...baseLayers("local"),
  ];
  for (const [id, , color] of [["rail", localTrain, rail], ...metroLines]) {
    layers.push({
      id: "line-" + id,
      type: "line",
      source: "routes",
      filter: ["==", "line", id],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": color,
        "line-width": id === "rail" ? 2.15 : 3.1,
      },
    });
  }
  layers.push({
    id: "stops",
    source: "stations",
    type: "circle",
    paint: {
      "circle-radius": [
        "interpolate",
        ["linear"],
        ["zoom"],
        9,
        1.4,
        11,
        2.6,
        14,
        4,
      ],
      "circle-stroke-width": 1.25,
      "circle-stroke-color": rail,
      "circle-color": "white",
    },
  });
  return {
    version: 8,
    sources: {
      journey: {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
        tolerance: 0,
      },
      local: {
        type: "vector",
        tiles: [base + "/tiles/{z}-{x}-{y}.pbf"],
        minzoom: 9,
        maxzoom: 11,
        bounds: [72.5, 18.65, 73.55, 20.1],
      },
      routes: {
        type: "geojson",
        data: base + "/network.json",
        tolerance: 0.25,
      },
      stations: {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      },
    },
    layers: [...layers, ...journeyLayers],
  };
}

export type MapProps = {
  c: Catalog;
  q: Query;
  data: ResponseData | null;
  active: number | null;
  onPin: (p: Pin) => void;
  pick: (i: number | null) => void;
  select: (id: string) => void;
  selected: string;
  routeIndex: number | null;
  showRoute: (index: number | null) => void;
  focus: Pin | null;
  rent: boolean;
  layer: (v: boolean) => void;
};
export default function CityMap(
  p: MapProps & {
    onReady: (ready: boolean) => void;
    onError: (message: string) => void;
  },
) {
  const div = useRef<HTMLDivElement>(null),
    map = useRef<maplibregl.Map | null>(null);
  const latest = useRef(p);
  const overview = useRef<{ center: maplibregl.LngLat; zoom: number } | null>(
    null,
  );
  latest.current = p;
  const [, draw] = useState(0);
  const { q, c, active, data, routeIndex } = p;
  const stale = data?.results
    .find((r) => r.id === p.selected)
    ?.journeys.some((j) =>
      j.legs.some((l) => l.kind === "ride" && !l.points?.length),
    );
  const route = useMemo(() => {
    if (stale) return null;
    const result = data?.results.find((r) => r.id === p.selected);
    const area = c.areas.find((a) => a.id === p.selected);
    return result && area ? trace(area, result, q, routeIndex) : null;
  }, [p.selected, routeIndex, c, data, q, stale]);
  const rent = p.rent && !route;
  const routeColors =
    routeIndex === null
      ? pinColors.slice(0, q.people.length)
      : [pinColors[routeIndex]];
  function reset(m: maplibregl.Map, duration = 400) {
    const phone = m.getContainer().clientHeight < 420;
    m.fitBounds(
      phone
        ? [
            [72.765, 18.958],
            [72.98, 19.145],
          ]
        : [
            [72.755, 18.911],
            [73.14, 19.26],
          ],
      { padding: { top: 60, bottom: 42, left: 18, right: 18 }, duration },
    );
  }
  useEffect(() => {
    if (!div.current) return;
    let m: maplibregl.Map;
    try {
      // Serve the matching worker from this origin, including in browsers
      // that restrict worker scripts created from blob URLs.
      maplibregl.setWorkerUrl(
        new URL("maplibre-gl/dist/maplibre-gl-csp-worker.js", import.meta.url)
          .href,
      );
      m = new maplibregl.Map({
        container: div.current,
        style: style(),
        center: [72.93, 19.08],
        zoom: 10,
        minZoom: 9,
        maxZoom: 17,
        maxBounds: [
          [72.5, 18.65],
          [73.55, 20.1],
        ],
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        attributionControl: false,
      });
    } catch (error) {
      console.error("MapLibre startup failed", error);
      latest.current.onError(
        "Map initialization failed. Check that WebGL is enabled.",
      );
      return;
    }
    map.current = m;
    const render = () => draw((v) => v + 1);
    reset(m, 0);
    m.touchZoomRotate.disableRotation();
    m.on("move", render);
    // MapLibre fetches TileJSON even for hidden layers. Keep the initial
    // view local and add online detail only after the overview is usable.
    const detail = () => {
      if (m.getZoom() < 12 || m.getSource("detail")) return;
      m.addSource("detail", {
        type: "vector",
        url: "https://tiles.openfreemap.org/planet",
      });
      for (const layer of baseLayers("detail")) m.addLayer(layer, "line-rail");
      m.off("zoomend", detail);
    };
    m.once("load", () => {
      latest.current.onReady(true);
      render();
      m.on("zoomend", detail);
      detail();
    });
    m.on("click", (e) => {
      const props = latest.current;
      const { c } = props;
      if (props.active !== null) {
        const { lng, lat } = e.lngLat;
        const closest = c.areas.find(
          (a) => Math.hypot(a.lon - lng, a.lat - lat) < 0.0016,
        );
        props.onPin({
          lon: lng,
          lat,
          place:
            closest?.name || "Pin · " + lat.toFixed(4) + ", " + lng.toFixed(4),
        });
      } else {
        const near = c.areas.find(
          (a) => m.project([a.lon, a.lat]).dist(e.point) < 9,
        );
        if (near) props.select(near.id);
      }
    });
    const ro = new ResizeObserver(() => {
      m.resize();
      render();
    });
    ro.observe(div.current);
    render();
    return () => {
      ro.disconnect();
      m.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const update = () => {
      m.getSource<maplibregl.GeoJSONSource>("stations")?.setData(stations(c));
    };
    if (m.getSource("stations")) update();
    else m.once("style.load", update);
    return () => {
      m.off("style.load", update);
    };
  }, [c]);
  const pins = q.people.map((a) => a.lon + "," + a.lat).join("|");
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const places = latest.current.q.people;
    if (places.every((a) => m.getBounds().contains([a.lon, a.lat]))) return;
    const bounds = new maplibregl.LngLatBounds();
    for (const a of places) bounds.extend([a.lon, a.lat]);
    m.fitBounds(bounds, {
      padding: Math.min(60, m.getContainer().clientHeight / 4),
      maxZoom: 12,
      duration: 350,
    });
  }, [pins]);
  useEffect(() => {
    if (
      p.focus &&
      !latest.current.data?.results.some(
        (r) => r.id === latest.current.selected,
      )
    )
      map.current?.easeTo({
        center: [p.focus.lon, p.focus.lat],
        zoom: Math.max(11.5, map.current.getZoom()),
        duration: 450,
      });
  }, [p.focus]);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const update = () => {
      m.getSource<maplibregl.GeoJSONSource>("journey")?.setData(
        route?.data ?? { type: "FeatureCollection", features: [] },
      );
      for (const id of ["rail", ...metroLines.map((l) => l[0])])
        m.setPaintProperty("line-" + id, "line-opacity", route ? 0.2 : 1);
      m.setPaintProperty("stops", "circle-opacity", route ? 0.3 : 1);
      m.setPaintProperty("stops", "circle-stroke-opacity", route ? 0.25 : 1);
    };
    if (m.isStyleLoaded() || m.getSource("journey")) update();
    else m.once("style.load", update);
    const resize = () => {
      if (route) fitJourney(m, route, 0);
    };
    if (route) {
      overview.current ??= { center: m.getCenter(), zoom: m.getZoom() };
      fitJourney(m, route);
    } else if (overview.current) {
      if (!latest.current.selected)
        m.easeTo({ ...overview.current, duration: 300 });
      overview.current = null;
    }
    m.on("resize", resize);
    return () => {
      m.off("style.load", update);
      m.off("resize", resize);
    };
  }, [route, c]);
  const m = map.current;
  const project = (a: { lon: number; lat: number }) =>
    m!.project([a.lon, a.lat]);
  const ranks = new Map(data?.results.map((r, i) => [r.id, i + 1]));
  const matches = data ? c.areas.filter((a) => ranks.has(a.id)) : [];
  const labels: React.ReactNode[] = [];
  if (m) {
    const w = m.getContainer().clientWidth,
      h = m.getContainer().clientHeight,
      z = m.getZoom();
    const boxes: number[][] = [
      [125, 46, 124, 29],
      [w - 165, 43, 165, 30],
      [w - 44, 151, 28, 72],
    ];
    function reserve(
      x: number,
      y: number,
      sx: number,
      sy: number,
      priority = false,
    ) {
      if (x < -40 || y < -20 || x > w + 40 || y > h + 25) return false;
      if (
        !priority &&
        boxes.some(
          ([u, v, a, b]) =>
            Math.abs(x - u) < a + sx + 3 && Math.abs(y - v) < b + sy + 3,
        )
      )
        return false;
      boxes.push([x, y, sx, sy]);
      return true;
    }
    q.people.forEach((a, i) => {
      if (route && routeIndex !== null && i !== routeIndex) return;
      const { x, y } = project(a);
      reserve(x, y - 21, 18, 22, true);
    });
    const items = c.areas.slice().sort((a, b) => {
      function value(o: Area) {
        if (o.id === p.selected) return -5;
        if (rent) return price(o, q) ? 0 : 1;
        return (
          ranks.get(o.id) ??
          1000 + ((main.indexOf(o.station.slice(5)) + 100) % 101)
        );
      }
      return value(a) - value(b);
    });
    for (const a of items) {
      const { x, y } = project(a),
        r = ranks.get(a.id),
        v = price(a, q);
      const chosen = a.id === p.selected;
      if (route && !chosen) continue;
      const side = a.name.endsWith("East")
        ? 1
        : a.name.endsWith("West")
          ? -1
          : 0;
      const place = (sx: number, sy: number, offset: number) => {
        for (const [dx, dy] of [
          [side * offset, 0],
          [offset, 0],
          [-offset, 0],
          [0, offset],
          [0, -offset],
          [offset, offset],
          [-offset, -offset],
        ]) {
          if (reserve(x + dx, y + dy, sx, sy)) {
            if (dx || dy)
              labels.push(
                <i
                  className="leader"
                  key={"lead" + a.id}
                  style={{
                    left: x,
                    top: y,
                    width: Math.hypot(dx, dy),
                    transform: "rotate(" + Math.atan2(dy, dx) + "rad)",
                  }}
                />,
              );
            return { left: x + dx, top: y + dy };
          }
        }
        return chosen ? { left: x, top: y } : null;
      };
      if (rent && v) {
        const band = [40000, 55000, 70000, 85000].filter((n) => v >= n).length;
        const position = place(32, 13, 45);
        const source = a.rents[q.bhk];
        if (position)
          labels.push(
            <button
              key={a.id}
              onClick={() => p.select(a.id)}
              className={chosen ? "amount chosen" : "amount"}
              aria-pressed={chosen}
              title={
                a.name +
                " · " +
                money(v) +
                " · " +
                money(source.low) +
                "–" +
                money(source.high) +
                " · " +
                source.date +
                " · " +
                source.confidence +
                " confidence"
              }
              style={{
                ...position,
                background: chosen ? "var(--chosen)" : ink[band],
                color: chosen || band >= 3 ? "white" : "#171a46",
              }}
            >
              {side === 1 ? "E " : side === -1 ? "W " : ""}₹{v / 1000}k
            </button>,
          );
      } else if (!rent && r) {
        const position = route
          ? { left: x, top: y }
          : r <= 10 || chosen
            ? chosen
              ? place(20, 20, 40)
              : place(15, 15, 34)
            : reserve(x, y, 15, 15)
              ? { left: x, top: y }
              : null;
        if (position)
          labels.push(
            <button
              className={"rankdot " + (chosen ? "chosen" : "")}
              key={a.id}
              style={position}
              aria-pressed={chosen}
              aria-label={"Rank " + r + " · " + a.name}
              title={a.name}
              onClick={() => p.select(a.id)}
            >
              {r}
            </button>,
          );
      } else if (chosen) {
        labels.push(
          <span
            key={a.id}
            className="selectedStation"
            style={{ left: x, top: y }}
            aria-label={a.name + " selected"}
          />,
        );
      }
    }
    for (const a of c.areas) {
      const { x, y } = project(a);
      const code = a.station.slice(5);
      if (!main.includes(code) && z < 11.6) continue;
      const name =
        code === "CSMT"
          ? "CSMT"
          : code === "KYN"
            ? "Kalyan"
            : c.stops[a.station][0];
      const size = name.length * 3.55 + 3;
      const left = [
        "BA",
        "ADH",
        "GMN",
        "BVI",
        "MDD",
        "DR",
        "CCG",
        "MMCT",
        "MIRA",
        "STC",
      ].includes(code);
      const x1 = x + (left ? -1 : 1) * (size + (data ? 20 : 9));
      if (reserve(x1, y, size, 8))
        labels.push(
          <button
            key={"s" + a.id}
            className="station"
            style={{ left: x1, top: y }}
            onClick={() => p.select(a.id)}
          >
            {name}
          </button>,
        );
    }
  }
  return (
    <>
      <div ref={div} className="absolute inset-0" />
      {stale && (
        <div className="instruction" role="alert">
          Route data missing. Run the search again.
        </div>
      )}
      {m && (
        <div className="overlays">
          {!rent &&
            !route &&
            matches.map((a) => {
              let { x, y } = project(a);
              return (
                <button
                  key={a.id}
                  className="match"
                  style={{ left: x, top: y }}
                  title={a.name + " · works for everyone"}
                  onClick={() => p.select(a.id)}
                />
              );
            })}
          {labels}
          {q.people.map((a, i) => {
            if (route && routeIndex !== null && i !== routeIndex) return null;
            const { x, y } = project(a);
            return (
              <button
                aria-label={
                  route
                    ? "Show route " + letters[i] + " for " + a.name
                    : "Move pin for " + a.name
                }
                className={"pin " + (active === i ? "moving" : "")}
                data-person={i}
                key={i}
                style={{ left: x, top: y }}
                onClick={() =>
                  route
                    ? p.showRoute(i)
                    : active !== null
                      ? p.onPin(a)
                      : p.pick(i)
                }
              >
                <svg width="40" height="49" viewBox="0 0 40 49">
                  <path
                    d="M20 47C17 44 2 29 2 20a18 18 0 1 1 36 0c0 9-15 24-18 27Z"
                    fill="currentColor"
                    stroke="white"
                    strokeWidth="2.6"
                  />
                  <circle cx="20" cy="20" r="12" fill="white" />
                </svg>
                <b>{letters[i]}</b>
              </button>
            );
          })}
        </div>
      )}
      {route ? (
        <div
          className="toggle routeToggle"
          role="group"
          aria-label="Routes on map"
        >
          <button
            className={routeIndex === null ? "on" : ""}
            aria-pressed={routeIndex === null}
            onClick={() => p.showRoute(null)}
          >
            All<span>routes</span>
          </button>
          {q.people.map((person, i) => (
            <button
              key={i}
              data-person={i}
              title={person.name}
              aria-label={"Only " + letters[i] + " · " + person.name}
              aria-pressed={routeIndex === i}
              onClick={() => p.showRoute(i)}
            >
              {letters[i]}
            </button>
          ))}
        </div>
      ) : (
        <div className="toggle">
          <button className={!rent ? "on" : ""} onClick={() => p.layer(false)}>
            <TrainFront size={16} />
            Commute
          </button>
          <button className={rent ? "on" : ""} onClick={() => p.layer(true)}>
            <IndianRupee size={16} />
            Rent
          </button>
        </div>
      )}
      <div className="zoom">
        <button aria-label="Zoom in" onClick={() => m?.zoomIn()}>
          <Plus />
        </button>
        <button aria-label="Zoom out" onClick={() => m?.zoomOut()}>
          <Minus />
        </button>
        <button
          aria-label="Reset map"
          onClick={() => m && (route ? fitJourney(m, route) : reset(m))}
        >
          <LocateFixed />
        </button>
      </div>
      {active !== null ? (
        <div className="instruction">
          {q.people[active].name === "You"
            ? "Tap the map for your destination"
            : "Tap the map for " + q.people[active].name}
          <button onClick={() => p.pick(null)}>
            <X size={16} />
          </button>
        </div>
      ) : (
        <div className="legend">
          {route ? (
            <>
              <span className="routeKey">
                {routeColors.map((color) => (
                  <i key={color} style={{ background: color }} />
                ))}
                Ride (solid)
              </span>
              <span className="routeKey">
                {routeColors.map((color) => (
                  <i key={color} className="walkDot" style={{ color }} />
                ))}
                Walk (dotted)
              </span>
              <small>
                {route.bus ? "Bus paths follow stops. " : ""}Walks are
                approximate.
              </small>
            </>
          ) : rent ? (
            <>
              <strong>{q.bhk} BHK · monthly rent</strong>
              <div className="swatches">
                {bands.map((v, i) => (
                  <span key={v}>
                    <i style={{ background: ink[i] }} />
                    {v}
                  </span>
                ))}
              </div>
              <small>
                E · East &nbsp; W · West &nbsp; Open a price for its source
              </small>
            </>
          ) : (
            <>
              <span>
                <i style={{ background: rail }} />
                {localTrain}
              </span>
              <div className="lines">
                Metro
                {metroLines.map(([id, name, color]) => (
                  <span
                    key={id}
                    title={
                      id === "nm1" ? "Navi Mumbai Line 1" : "Metro line " + name
                    }
                  >
                    <i style={{ background: color }} />
                    {name}
                  </span>
                ))}
              </div>
              {data && (
                <span>
                  <b>✓</b> Fits all
                </span>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
