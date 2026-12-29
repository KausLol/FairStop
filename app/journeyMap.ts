import type { Map as LibreMap, LayerSpecification } from "maplibre-gl";
import type { FeatureCollection, LineString, Point } from "geojson";
import { Area, Query, Result, pinColors } from "./model";

type XY = [number, number];
type Routes = FeatureCollection<LineString | Point>;

export function boundsOf(points: XY[]): [XY, XY] {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return [
    [Math.min(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.max(...ys)],
  ];
}

// The origin is the station. The assumed home walk has no known address.
export function trace(
  area: Area,
  result: Result,
  q: Query,
  only: number | null,
) {
  const data: Routes = { type: "FeatureCollection", features: [] };
  const origin: XY = [area.lon, area.lat];
  const points = [origin];
  let bus = false;
  result.journeys.forEach((journey, i) => {
    if (only !== null && only !== i) return;
    const color = pinColors[i];
    // Offset simultaneous routes slightly to make shared tracks legible.
    const offset = only === null ? (i - (q.people.length - 1) / 2) * 5 : 0;
    const line = (coordinates: XY[], walk: boolean) => {
      if (
        coordinates.every(
          ([x, y]) => x === coordinates[0][0] && y === coordinates[0][1],
        )
      )
        return;
      points.push(...coordinates);
      data.features.push({
        type: "Feature",
        properties: { color, walk, offset: walk ? 0 : offset },
        geometry: { type: "LineString", coordinates },
      });
    };
    let previous = origin;
    let previousId = area.station;
    for (const leg of journey.legs) {
      if (leg.kind !== "ride" || !leg.points?.length) continue;
      const board = leg.points[0];
      const alight = leg.points[leg.points.length - 1];
      // The station centroid may be a few metres off the platform track.
      // Only join distinct stops on foot, including station-to-bus access.
      if (leg.board_id !== previousId) line([previous, board], true);
      if (leg.mode === "bus") bus = true;
      line(leg.points, false);
      for (const coordinates of [
        leg.points[0],
        leg.points[leg.points.length - 1],
      ]) {
        data.features.push({
          type: "Feature",
          properties: { color },
          geometry: { type: "Point", coordinates },
        });
      }
      previous = alight;
      previousId = leg.alight_id;
    }
    const destination = q.people[i];
    line([previous, [destination.lon, destination.lat]], true);
  });
  return { data, bounds: boundsOf(points), bus };
}

export const journeyLayers: LayerSpecification[] = [
  {
    id: "journey-halo",
    source: "journey",
    type: "line",
    filter: ["==", "$type", "LineString"],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-width": 7,
      "line-offset": ["get", "offset"],
      "line-color": "#fff",
      "line-opacity": 0.88,
    },
  },
  {
    id: "rides",
    source: "journey",
    type: "line",
    filter: ["==", "walk", false],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["get", "color"],
      "line-width": 4.5,
      "line-offset": ["get", "offset"],
    },
  },
  {
    id: "walks",
    source: "journey",
    type: "line",
    filter: ["==", "walk", true],
    layout: { "line-cap": "round" },
    paint: {
      "line-color": ["get", "color"],
      "line-width": 3,
      "line-dasharray": [0.65, 1.7],
    },
  },
  {
    id: "changes",
    source: "journey",
    type: "circle",
    filter: ["==", "$type", "Point"],
    paint: {
      "circle-color": "white",
      "circle-radius": 4,
      "circle-stroke-width": 2,
      "circle-stroke-color": ["get", "color"],
    },
  },
];

export function fitJourney(
  map: LibreMap,
  route: ReturnType<typeof trace>,
  duration = 350,
) {
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  const small = h < 420;
  map.fitBounds(route.bounds, {
    padding: {
      top: small ? Math.min(98, h * 0.43) : 126,
      bottom: small ? Math.min(42, h * 0.18) : 125,
      left: w < 500 ? 30 : 58,
      right: w < 500 ? 65 : 86,
    },
    maxZoom: 15,
    duration,
  });
}
