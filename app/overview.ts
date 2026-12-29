import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import simplify from "simplify-js";
import type { FeatureCollection, MultiLineString } from "geojson";

export type Overview = {
  network: FeatureCollection<MultiLineString> | null;
  paths: { land: string; water: string; roads: string };
};

// Keep a small Web Mercator drawing in the initial page. It stays usable
// even if the browser cannot request the separate high-resolution tiles.
export async function readOverview(): Promise<Overview> {
  const dir = join(process.cwd(), "public");
  const paths = { land: "", water: "", roads: "" };
  let network = null;
  try {
    network = JSON.parse(await readFile(join(dir, "network.json"), "utf8"));
  } catch {
    console.warn("Missing public/network.json. Run python -m backend.prepare.");
  }
  // Zoom 9, two columns by four rows, 1024 drawing units per tile.
  for (let x = 359; x <= 360; x++) {
    for (let y = 226; y <= 229; y++) {
      const file = join(dir, "tiles", `9-${x}-${y}.pbf`);
      const bytes = await readFile(file).catch(() => null);
      if (!bytes) continue;
      const { layers } = new VectorTile(new Pbf(bytes));
      for (const name of ["park", "landcover", "water", "transportation"]) {
        const layer = layers[name];
        if (!layer) continue;
        const key =
          name === "water"
            ? "water"
            : name === "transportation"
              ? "roads"
              : "land";
        for (let i = 0; i < layer.length; i++) {
          const feature = layer.feature(i);
          if (
            key === "roads" &&
            !["motorway", "primary", "secondary", "trunk"].includes(
              String(feature.properties.class),
            )
          )
            continue;
          if (
            name === "landcover" &&
            !["wood", "grass", "farmland"].includes(
              String(feature.properties.class),
            )
          )
            continue;
          const scale = 1024 / feature.extent;
          for (const line of feature.loadGeometry()) {
            // The drawing is included in both the initial HTML and React's
            // payload. Simplify only the basemap, never trips or station pins.
            const points: string[] = [];
            for (const p of simplify(line, 1 / scale, true)) {
              const px = (x - 359) * 1024 + Math.round(p.x * scale);
              const py = (y - 226) * 1024 + Math.round(p.y * scale);
              const point = px + "," + py;
              if (points.at(-1) !== point) points.push(point);
            }
            if (points.length < (key === "roads" ? 2 : 4)) continue;
            paths[key] += "M" + points.join(" ") + (key === "roads" ? "" : "Z");
          }
        }
      }
    }
  }
  return { network, paths };
}
