import { useEffect, useRef, useState } from "react";
import { Info } from "lucide-react";
import type CityMap from "./Map";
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
  const [MapView, setMapView] = useState<typeof CityMap>();
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let disposed = false;
    import("./Map").then(
      ({ default: View }) => {
        if (!disposed) setMapView(() => View);
      },
      () => {
        if (!disposed) setFailure("The map files couldn’t load.");
      },
    );
    return () => {
      disposed = true;
    };
  }, [attempt]);

  useEffect(() => {
    if (ready || failure) return;
    const timeout = setTimeout(
      () => setFailure("The map took too long to start."),
      20000,
    );
    return () => clearTimeout(timeout);
  }, [ready, failure, attempt]);

  return (
    <section
      className={"map " + (props.active !== null ? "placing" : "")}
      aria-label="Mumbai map"
    >
      {failure ? (
        <div className="maperror" role="alert">
          {failure} You can still search by name and use the results list.
          <button
            onClick={() => {
              setReady(false);
              setFailure("");
              setAttempt((n) => n + 1);
            }}
          >
            Retry map
          </button>
          {props.active !== null && (
            <button onClick={() => props.pick(null)}>Cancel pin</button>
          )}
        </div>
      ) : MapView ? (
        <MapView {...props} onReady={setReady} onError={setFailure} />
      ) : (
        <div className="loading absolute inset-0" role="status">
          Preparing map…
        </div>
      )}
      <MapCredits />
    </section>
  );
}
