import { useEffect, useRef } from "react";
import { Info } from "lucide-react";
import CityMap from "./Map";
import type { MapProps } from "./Map";

function MapCredits() {
  const credits = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const panel = credits.current!;
    const dismiss = (event: Event) => {
      if (panel.open && !panel.contains(event.target as Node))
        panel.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (panel.open && event.key === "Escape") {
        panel.open = false;
        panel.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  return (
    <details className="mapCredits" ref={credits}>
      <summary title="Map attribution" aria-label="Map attribution">
        <Info size={18} aria-hidden="true" />
      </summary>
      <div>
        <a
          href="https://openfreemap.org/"
          target="_blank"
          rel="noopener noreferrer"
        >
          OpenFreeMap
        </a>
        {" · "}
        <a
          href="https://openmaptiles.org/"
          target="_blank"
          rel="noopener noreferrer"
        >
          OpenMapTiles
        </a>
        <br />
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
        >
          © OpenStreetMap contributors
        </a>
        {" · "}
        <a
          href="https://maplibre.org/"
          target="_blank"
          rel="noopener noreferrer"
        >
          MapLibre
        </a>
      </div>
    </details>
  );
}

export default function MapPanel(props: MapProps) {
  return (
    <section
      className={"map " + (props.active !== null ? "placing" : "")}
      aria-label="Mumbai map"
    >
      <CityMap {...props} />
      <MapCredits />
    </section>
  );
}
