import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  SlidersHorizontal,
  Footprints,
  BusFront,
  Clock3,
  TrainFront,
  ArrowLeftRight,
} from "lucide-react";
import {
  Area,
  Query,
  Result,
  ResponseData,
  Leg,
  money,
  minutes,
  unit,
  names,
  letters,
  schedule,
  rentSource,
} from "./model";

export function Results({
  data,
  areas,
  q,
  select,
  edit,
  settings,
  rerank,
}: {
  data: ResponseData;
  areas: Map<string, Area>;
  q: Query;
  select: (id: string) => void;
  edit: () => void;
  settings: () => void;
  rerank: (d: Partial<Query>) => void;
}) {
  let unknown = false;
  return (
    <div className="body results">
      <button className="back" onClick={edit}>
        <ArrowLeft size={16} />
        Edit destinations
      </button>
      <h1>
        {data.results.length
          ? data.results.length + " matching areas"
          : "No matches"}
      </h1>
      <p className="lead">
        {q.bhk} BHK · {money(q.budget)} / month · {q.people.length} people
      </p>
      <div className="sizes tabs">
        {["Balanced", "Fairest", "Fastest", "Cheapest"].map((rank) => (
          <button
            className={q.rank === rank ? "selected" : ""}
            key={rank}
            onClick={() => rerank({ rank })}
          >
            {rank}
          </button>
        ))}
      </div>
      <div className="filters">
        <label>
          <input
            type="checkbox"
            checked={q.over}
            onChange={(e) => rerank({ over: e.target.checked })}
          />{" "}
          Show over budget {data.hidden ? "(" + data.hidden + ")" : ""}
        </label>
        <button className="link" onClick={settings}>
          <SlidersHorizontal size={15} /> Settings
        </button>
      </div>
      {data.reason && (
        <div className="empty">
          {data.reason}
          <button className="link" onClick={edit}>
            Change preferences <ArrowRight size={16} />
          </button>
        </div>
      )}
      {data.results.map((r, i) => {
        const area = areas.get(r.id)!;
        const buses = [
          ...new Set(
            r.journeys.flatMap((j) =>
              j.legs.filter((l) => l.mode === "bus").map((l) => l.label),
            ),
          ),
        ];
        const heading =
          !r.price && !unknown && ["Balanced", "Cheapest"].includes(q.rank);
        if (heading) unknown = true;
        return (
          <div key={r.id}>
            {heading && <h3 className="sub">Commute only · no rent data</h3>}
            <button className="result" onClick={() => select(r.id)}>
              <div className="row">
                <span className="num">{i + 1}</span>
                <strong>{area.name}</strong>
                <small>{unit(area)}</small>
                <ChevronRight size={17} className="ml-auto" />
              </div>
              <div className="row flex-wrap">
                {r.journeys.map((j, n) => (
                  <span key={n}>
                    {q.people[n].name} <b>{minutes(j.seconds)}</b>
                  </span>
                ))}
              </div>
              {buses.length > 0 && (
                <div className="busNumbers">
                  <BusFront size={15} aria-label="Bus routes" />
                  {buses.join(" · ")}
                </div>
              )}
              <div className="row">
                {r.price && <strong>{money(r.price)}</strong>}
                <small className="status">{r.status}</small>
                <small className="ml-auto">
                  {(r.weekly / 3600).toFixed(1)} h/week
                </small>
              </div>
              {r.rent && (
                <small>
                  {r.rent.confidence} confidence · {r.rent.date}
                  {q.rank === "Balanced"
                    ? " · Score " + r.score?.toFixed(1)
                    : ""}
                </small>
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}

function Step({ leg: l }: { leg: Leg }) {
  const Icon =
    l.kind === "ride"
      ? l.mode === "bus"
        ? BusFront
        : TrainFront
      : l.kind === "transfer"
        ? ArrowLeftRight
        : l.kind === "walk"
          ? Footprints
          : Clock3;
  return (
    <div className="step">
      <Icon size={17} />
      <div>
        <b>{l.label}</b>
        {l.trip && (
          <>
            <div>
              {l.board} → {l.alight}
            </div>
            {l.towards !== l.board && <small>Towards {l.towards}</small>}
            {l.mode === "metro" && !l.frequency && (
              <small>Intermediate times are approximate</small>
            )}
            {l.mode === "bus" && (
              <small>Approximate bus time · check the route number</small>
            )}
            {l.frequency && <small>Estimated service · {l.frequency}</small>}
            {l.normal !== undefined && (
              <div className="normalLocal">
                <b>Non-AC local</b>
                {l.normal ? (
                  <>
                    <strong>
                      {l.normal.start}–{l.normal.end}
                    </strong>
                    <small>
                      {l.normal.label} · Towards {l.normal.towards}
                    </small>
                    {l.normal.leave && (
                      <small>Leave home by {l.normal.leave}.</small>
                    )}
                    {!l.normal.fits && (
                      <small>
                        Requires an earlier connection or exceeds your commute
                        limit.
                      </small>
                    )}
                    <details>
                      <summary>Non-AC source trip</summary>
                      <code>{l.normal.trip}</code>
                    </details>
                  </>
                ) : (
                  <small>
                    No direct ordinary local meets this connection or arrival
                    time.
                  </small>
                )}
              </div>
            )}
            <details>
              <summary>
                {l.normal !== undefined
                  ? "AC source trip"
                  : l.frequency
                    ? "Source template"
                    : "Source trip"}
              </summary>
              <code>{l.trip}</code>
              {l.mode === "metro" && <a href={schedule}>Line schedule</a>}
            </details>
          </>
        )}
      </div>
      <small>
        {l.seconds % 60
          ? Math.floor(l.seconds / 60) + "m " + (l.seconds % 60) + "s"
          : minutes(l.seconds)}
        <br />
        {l.start}–{l.end}
      </small>
    </div>
  );
}

export function Detail({
  area: a,
  routeIndex,
  r,
  q,
  back,
}: {
  area: Area;
  routeIndex: number | null;
  r?: Result;
  q: Query;
  back: () => void;
}) {
  const rent = a.rents[q.bhk];
  return (
    <div className="body detail">
      <button className="back" onClick={back}>
        <ArrowLeft size={16} />
        Back
      </button>
      <h1>{a.name}</h1>
      <p className="lead">
        {unit(a)} · {q.bhk} BHK · {q.home} min assumed home walk
      </p>
      <section className="dataBox">
        <div className="row">
          <strong>
            {rent ? money(rent.typical) + " / month" : "No rent data"}
          </strong>
          <small className="ml-auto">{r?.status}</small>
        </div>
        {rent && (
          <>
            <p>
              Published range {money(rent.low)}–{money(rent.high)} ·{" "}
              {rent.confidence} confidence
            </p>
            <p>
              <a href={rent.source} target="_blank" rel="noreferrer">
                {rent.source === rentSource
                  ? "Ghar4Rent rent index"
                  : "Rent source"}
              </a>{" "}
              · {rent.date} · {rent.type}
            </p>
          </>
        )}
      </section>
      {!r && (
        <p>
          This station has no journey in the current list. Check the budget
          filter or run a search.
        </p>
      )}
      {r && (
        <>
          <div className="summary">
            <div>
              <small>Longest commute</small>
              <strong>{minutes(r.worst)}</strong>
            </div>
            <div>
              <small>Weekly group total</small>
              <strong>{(r.weekly / 3600).toFixed(1)} hours</strong>
            </div>
          </div>
          {r.parts && (
            <details className="score">
              <summary>Balanced score · {r.score?.toFixed(1)} / 100</summary>
              <p>
                Lower is better. Each component is scaled over matching areas
                with prices.
              </p>
              {r.parts.map((v, i) => (
                <div className="row justify-between" key={i}>
                  {names[i]}
                  <b>{v.toFixed(1)} points</b>
                </div>
              ))}
            </details>
          )}
          {r.journeys.map((j, i) => (
            <details className="journey" key={i} open={i === (routeIndex ?? 0)}>
              <summary>
                <span className="num" data-person={i}>
                  {letters[i]}
                </span>
                {q.people[i].name} · {minutes(j.seconds)}
              </summary>
              <p>
                Median sample by {j.deadline} · {j.samples} of 3 fit ·{" "}
                {q.people[i].days} days/week
              </p>
              {j.legs.map((l, n) => (
                <Step key={n} leg={l} />
              ))}
            </details>
          ))}
        </>
      )}
    </div>
  );
}
