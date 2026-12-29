"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Link2,
  HelpCircle,
  Github,
  X,
  Check,
  Copy,
  Sun,
  Moon,
} from "lucide-react";
import {
  Query,
  Catalog,
  ResponseData,
  Pin,
  defaults,
  pinColors,
  readShared,
} from "./model";
import { Planner, Settings, Guide } from "./forms";
import { Results, Detail } from "./results";
import MapPanel from "./MapPanel";
import SheetHandle, { type SheetPosition } from "./SheetHandle";
import type { Overview } from "./overview";

const emptyCatalog: Catalog = {
  areas: [],
  stops: {},
  today: "",
  start: "",
  end: "",
};

// This notice must work even when the browser never runs our JS bundle.
function StartupNotice() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (ready) return null;
  return (
    <div className="startupNotice" role="status">
      <strong>FairStop’s controls haven’t started.</strong>
      <p>
        Check that the browser allows scripts and connections to this site, then
        reload the page.
      </p>
    </div>
  );
}

export default function FairStop({
  initial,
  overview,
}: {
  initial: Catalog | null;
  overview: Overview;
}) {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(document.documentElement.dataset.theme === "dark");
  }, []);
  const themeLabel = dark ? "Switch to light mode" : "Switch to dark mode";
  function toggleTheme() {
    const theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    setDark(!dark);
    try {
      localStorage.setItem("fairstop-theme", theme);
    } catch {
      // The current tab can still change themes without persistent storage.
    }
  }
  const [c, setC] = useState<Catalog>(initial ?? emptyCatalog),
    [catalogFailed, setCatalogFailed] = useState(false),
    [attempt, setAttempt] = useState(0),
    [q, setQ] = useState<Query>(() => ({
      ...defaults,
      day: initial?.today ?? "",
    })),
    [data, setData] = useState<ResponseData | null>(null);
  const [selected, sel] = useState(""),
    [routeIndex, setRouteIndex] = useState<number | null>(null),
    [rent, layer] = useState(false),
    [active, setPin] = useState<number | null>(null),
    [focus, zoom] = useState<Pin | null>(null);
  const [modal, show] = useState(""),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [sheet, setSheet] = useState<SheetPosition>("open");
  const [draft, stage] = useState<Query>(q),
    [copied, copy] = useState(false);
  const areas = useMemo(() => new Map(c?.areas.map((a) => [a.id, a])), [c]);
  const request = useRef(0);
  useEffect(() => {
    if (initial) return;
    const controller = new AbortController();
    let disposed = false;
    const timeout = setTimeout(() => controller.abort(), 15000);
    fetch("/api/catalog", { signal: controller.signal, cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw Error("Timetable unavailable");
        return r.json();
      })
      .then((catalog: Catalog) => {
        if (disposed) return;
        if (!catalog?.today || !catalog.stops || !Array.isArray(catalog.areas))
          throw Error("Invalid timetable");
        // Preserve edits made while the API starts, including shared plans.
        setQ((current) =>
          current.day ? current : { ...current, day: catalog.today },
        );
        setC(catalog);
      })
      .catch(() => {
        if (!disposed) setCatalogFailed(true);
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      disposed = true;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt, initial]);
  useEffect(() => {
    const restore = () => {
      try {
        const plan = readShared();
        if (!plan) return;
        request.current++;
        wait(false);
        setQ(plan);
        sel("");
        setData(null);
        setPin(null);
        show("");
        setSheet("open");
        warn("");
      } catch {
        warn("Invalid plan link. Keeping the current destinations.");
      }
    };
    restore();
    window.addEventListener("hashchange", restore);
    return () => window.removeEventListener("hashchange", restore);
  }, []);
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        show("");
        setPin(null);
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);
  function update(d: Partial<Query>) {
    request.current++;
    wait(false);
    setQ({ ...q, ...d });
    setData(null);
    warn("");
    if (location.hash) history.replaceState(null, "", location.pathname);
  }
  function pick(i: number | null) {
    setPin(i);
    if (i !== null) sel("");
  }
  function pin({ place, lat, lon }: Pin) {
    update({
      people: q.people.map((v, i) =>
        i === active ? { ...v, place, lat, lon } : v,
      ),
    });
    pick(null);
  }
  function select(id: string, center = false) {
    if (active !== null) {
      const a = areas.get(id)!;
      pin({ lon: a.lon, lat: a.lat, place: a.name });
      return;
    }
    sel(id);
    setRouteIndex(null);
    setSheet("open");
    if (center || window.matchMedia("(max-width: 760px)").matches) {
      const a = areas.get(id)!;
      zoom({ lon: a.lon, lat: a.lat, place: a.name });
    }
  }
  function settings() {
    stage(q);
    show("settings");
  }
  async function search(next: Query) {
    if (
      !next.day ||
      !next.budget ||
      next.people.some((a) => !a.name.trim() || !a.arrive || !a.modes.length)
    ) {
      warn(
        "Enter a budget, travel date, name, arrival time and at least one mode for each person.",
      );
      return;
    }
    const id = ++request.current;
    wait(true);
    warn("");
    setPin(null);
    try {
      const res = await fetch("/api/rank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const answer = await res.json();
      if (id !== request.current) return;
      if (!res.ok)
        throw Error(
          typeof answer.detail === "string"
            ? answer.detail
            : "Check the budget, dates and commute limits.",
        );
      setQ(next);
      setData(answer);
      setSheet("open");
      layer(false);
      if (location.hash) history.replaceState(null, "", location.pathname);
    } catch (e) {
      if (id === request.current)
        warn(
          e instanceof Error && e.message !== "Failed to fetch"
            ? e.message
            : "Connection failed. Check the API and try again.",
        );
    } finally {
      if (id === request.current) wait(false);
    }
  }
  const a = areas.get(selected);
  const share =
    modal === "share"
      ? location.origin +
        location.pathname +
        "#plan=" +
        encodeURIComponent(
          JSON.stringify(q, (k, v) => (k === "quotes" ? undefined : v)),
        )
      : "";
  return (
    <main
      className={sheet === "collapsed" || active !== null ? "mapOnly" : ""}
      style={Object.fromEntries(pinColors.map((v, i) => ["--person-" + i, v]))}
    >
      <StartupNotice />
      <div className="workspace">
        <nav aria-label="Plan tools">
          <button onClick={() => show("guide")} aria-label="How it works">
            <HelpCircle size={17} />
            <span>How it works</span>
          </button>
          <button
            className="share"
            aria-label="Share"
            onClick={() => {
              show("share");
              copy(false);
            }}
            disabled={!c.today}
          >
            <Link2 size={17} />
            <span>Share</span>
          </button>
          <button
            className="themeButton"
            aria-label={themeLabel}
            title={themeLabel}
            onClick={toggleTheme}
          >
            {dark ? <Sun size={19} /> : <Moon size={19} />}
          </button>
          <a
            className="github"
            href="https://github.com/KausLol/FairStop"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="FairStop on GitHub (opens in a new tab)"
            title="FairStop on GitHub"
          >
            <Github size={20} aria-hidden="true" />
          </a>
        </nav>
        <aside data-sheet={active !== null ? "pinning" : sheet}>
          <SheetHandle
            position={sheet}
            change={setSheet}
            label={a ? "area details" : data ? "results" : "plan"}
          />
          {a ? (
            <Detail
              key={selected}
              routeIndex={routeIndex}
              area={a}
              r={data?.results.find((r) => r.id === selected)}
              q={q}
              back={() => sel("")}
            />
          ) : data ? (
            <Results
              data={data}
              q={q}
              areas={areas}
              select={(id) => select(id, true)}
              edit={() => {
                setData(null);
                sel("");
                zoom(null);
              }}
              settings={settings}
              rerank={(d) => search({ ...q, ...d })}
            />
          ) : (
            <Planner
              c={c}
              q={q}
              update={update}
              active={active}
              pick={pick}
              settings={settings}
              busy={busy}
              retry={
                catalogFailed
                  ? () => {
                      setCatalogFailed(false);
                      setAttempt((n) => n + 1);
                    }
                  : undefined
              }
              go={() => search(q)}
            />
          )}
          {busy && data && (
            <div className="loading cover">
              <i className="spinner" />
              Updating commutes…
            </div>
          )}
        </aside>
        <MapPanel
          dark={dark}
          overview={overview}
          c={c}
          catalogFailed={catalogFailed}
          q={q}
          active={active}
          data={data}
          rent={rent}
          layer={layer}
          onPin={pin}
          pick={pick}
          focus={focus}
          selected={selected}
          routeIndex={routeIndex}
          showRoute={setRouteIndex}
          select={(id) => select(id)}
        />
      </div>
      {error && (
        <div className="alert" role="alert">
          {error}
          <button onClick={() => warn("")}>
            <X size={17} />
          </button>
        </div>
      )}
      {modal && (
        <div className="curtain" onClick={() => show("")}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={modal}
            className="dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="close"
              aria-label="Close"
              onClick={() => show("")}
            >
              <X size={20} />
            </button>
            {modal === "guide" ? (
              <Guide />
            ) : modal === "settings" && c ? (
              <>
                <Settings
                  q={draft}
                  c={c}
                  update={(d) => stage({ ...draft, ...d })}
                />
                <button
                  className="primary"
                  disabled={
                    !draft.day ||
                    draft.day < c.start ||
                    draft.day > c.end ||
                    draft.multiplier < 1 ||
                    draft.multiplier > 2.5
                  }
                  onClick={() => {
                    show("");
                    if (data) search(draft);
                    else update(draft);
                  }}
                >
                  Apply settings
                </button>
              </>
            ) : (
              <>
                <h2>Share this plan</h2>
                <p>
                  <b>This link contains everyone’s office pins</b>, names,
                  commute preferences and budget. Only send it to people you
                  trust.
                </p>
                <textarea
                  readOnly
                  aria-label="Share link"
                  value={share}
                  onFocus={(e) => e.target.select()}
                />
                <button
                  className="primary"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(share);
                      copy(true);
                    } catch {
                      document.querySelector("textarea")?.select();
                      warn("Copy the selected link manually.");
                    }
                  }}
                >
                  {copied ? (
                    <>
                      <Check size={17} />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy size={17} />
                      Copy link
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
