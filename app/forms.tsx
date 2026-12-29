import { useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  Crosshair,
  Plus,
  MapPin,
  Search,
  TrainFront,
  TramFront,
  BusFront,
  Footprints,
  Clock3,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  Person,
  Query,
  Catalog,
  Pin,
  presets,
  person,
  letters,
  localTrain,
  names,
  money,
  schedule,
} from "./model";
export function NumberField({
  label,
  value,
  change,
  min = 0,
  max = 240,
  step = 1,
}: {
  label: string;
  value: number;
  change: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <label className="field">
      {label}
      <input
        type="number"
        value={value || (min === 0 ? 0 : "")}
        min={min}
        max={max}
        step={step}
        onChange={(e) => change(+e.target.value)}
        onBlur={() =>
          change(
            Math.min(
              max,
              Math.max(min, step === 1 ? Math.round(value) : value),
            ),
          )
        }
      />
    </label>
  );
}
function SearchBox({
  who,
  c,
  choose,
  close,
}: {
  who: Person;
  c: Catalog;
  choose: (p: Pin) => void;
  close: () => void;
}) {
  const [text, set] = useState("");
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const key = norm(text);
  const choices = key
    ? [
        ...presets,
        ...Object.entries(c.stops).map(([id, [place, lon, lat]]) => ({
          place,
          lon,
          lat,
          id,
        })),
      ]
        .filter(
          (p) =>
            norm(p.place).includes(key) ||
            ("id" in p && p.id === "rail:" + text.toUpperCase()) ||
            (key === "bkc" && p.place === "Bandra Kurla Complex"),
        )
        .sort(
          (a, b) =>
            Number(!norm(a.place).startsWith(key)) -
            Number(!norm(b.place).startsWith(key)),
        )
        .slice(0, 8)
    : presets.slice(0, 6);
  return (
    <div
      className="search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <div className="inputline">
        <Search size={16} />
        <input
          autoFocus
          placeholder="Search office area, stop or station"
          aria-label={"Search for " + who.name}
          value={text}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
            if (e.key === "Enter" && choices[0]) {
              const { place, lat, lon } = choices[0];
              choose({ place, lat, lon });
            }
          }}
        />
        <button aria-label="Cancel destination search" onClick={close}>
          <X size={15} />
        </button>
      </div>
      <div className="suggestions" onMouseDown={(e) => e.preventDefault()}>
        <small>{text ? "Matching places" : "Popular destinations"}</small>
        {choices.map((o, i) => (
          <button
            key={i}
            onClick={() => choose({ place: o.place, lat: o.lat, lon: o.lon })}
          >
            <MapPin size={15} />
            {o.place}
            <small>{"id" in o ? String(o.id).split(":")[0] : "area"}</small>
          </button>
        ))}
        {!choices.length && (
          <p>No match. Use the crosshair to place a pin on the map.</p>
        )}
      </div>
    </div>
  );
}

export function Planner({
  c,
  q,
  update,
  pick,
  active,
  settings,
  go,
  busy,
  retry,
}: {
  c: Catalog;
  q: Query;
  update: (d: Partial<Query>) => void;
  pick: (i: number | null) => void;
  active: number | null;
  settings: () => void;
  go: () => void;
  busy: boolean;
  retry?: () => void;
}) {
  const [editing, edit] = useState(-1),
    [search, find] = useState(-1),
    [budget, setBudget] = useState(false);
  const change = (idx: number, d: Partial<Person>) =>
    update({
      people: q.people.map((x, j) => (j === idx ? { ...x, ...d } : x)),
    });
  const people = q.people;
  return (
    <>
      <div className="body planner">
        <h1>Where should you live?</h1>
        <p className="lead">
          Find neighbourhoods that work for everyone’s commute and your shared
          budget.
        </p>
        <div className="sectionTitle">
          <h2>Destinations</h2>
          {people.length < 4 && (
            <button
              className="link"
              onClick={() => {
                update({ people: [...people, person(people.length)] });
                edit(people.length);
                find(people.length);
              }}
            >
              <Plus size={16} /> Add person
            </button>
          )}
        </div>
        {people.map((a, i) => (
          <section
            className={
              "person " + (editing === i || active === i ? "editing" : "")
            }
            key={i}
          >
            <div className="personTop">
              <span className="num" data-person={i}>
                {letters[i]}
              </span>
              <input
                aria-label={"Name of person " + (i + 1)}
                value={a.name}
                maxLength={50}
                placeholder={"Person " + (i + 1)}
                onChange={(e) => change(i, { name: e.target.value })}
              />
              <button
                className="flex items-center gap-2"
                aria-label={"Commute settings for " + a.name}
                onClick={() => {
                  edit(editing === i ? -1 : i);
                  find(-1);
                }}
              >
                <Clock3 size={14} /> By {a.arrive}{" "}
                <ChevronDown
                  size={16}
                  className={editing === i ? "rotate-180" : ""}
                />
              </button>
            </div>
            <div className="destrow">
              {search === i ? (
                <SearchBox
                  c={c}
                  who={a}
                  close={() => find(-1)}
                  choose={(pin) => {
                    change(i, pin);
                    find(-1);
                  }}
                />
              ) : (
                <button className="dest" onClick={() => find(i)}>
                  <MapPin size={17} />
                  <span>{a.place}</span>
                </button>
              )}
              <button
                className={"target " + (active === i ? "active" : "")}
                aria-label={"Drop a pin for " + a.name}
                title="Drop pin on map"
                onClick={() => {
                  find(-1);
                  pick(active === i ? null : i);
                }}
              >
                <Crosshair size={18} />
              </button>
            </div>
            {editing === i && (
              <div className="prefs">
                <div className="fields">
                  <label className="field">
                    Arrive by
                    <input
                      type="time"
                      value={a.arrive}
                      onChange={(e) => change(i, { arrive: e.target.value })}
                    />
                  </label>
                  <NumberField
                    min={1}
                    max={7}
                    label="Days / week"
                    value={a.days}
                    change={(days) => change(i, { days })}
                  />
                  <NumberField
                    min={5}
                    label="Max minutes"
                    value={a.limit}
                    change={(limit) => change(i, { limit })}
                  />
                  <NumberField
                    max={4}
                    label="Max transfers"
                    value={a.changes}
                    change={(changes) => change(i, { changes })}
                  />
                </div>
                <small>Allowed modes</small>
                <div className="modes">
                  {["rail", "metro", "bus", "walk"].map((v, j) => {
                    const Icon = [TrainFront, TramFront, BusFront, Footprints][
                      j
                    ];
                    return (
                      <button
                        key={v}
                        className={a.modes.includes(v) ? "enabled" : ""}
                        onClick={() =>
                          change(i, {
                            modes:
                              v === "walk"
                                ? ["walk"]
                                : a.modes.includes(v)
                                  ? a.modes.filter((m) => m !== v)
                                  : [...a.modes.filter((m) => m !== "walk"), v],
                          })
                        }
                      >
                        <Icon size={15} />
                        {[localTrain, "Metro", "Bus", "Walk only"][j]}
                      </button>
                    );
                  })}
                </div>
                <small>
                  All trips include walking. Up to 1 km straight-line at the
                  destination.
                </small>
                <div className="flex justify-between mt-3">
                  {people.length > 2 && (
                    <button
                      className="remove"
                      onClick={() => {
                        update({ people: people.filter((_, j) => j !== i) });
                        edit(-1);
                        find(-1);
                        pick(null);
                      }}
                    >
                      Remove person
                    </button>
                  )}
                  <button className="link ml-auto" onClick={() => edit(-1)}>
                    Done
                  </button>
                </div>
              </div>
            )}
          </section>
        ))}
        <div className="sectionTitle home">
          <h2>Home preferences</h2>
        </div>
        <label className="caption">Home size</label>
        <div className="sizes">
          {[1, 2, 3].map((bhk) => (
            <button
              key={bhk}
              className={q.bhk === bhk ? "selected" : ""}
              onClick={() => update({ bhk })}
            >
              {bhk} BHK
            </button>
          ))}
        </div>
        <label className="caption" htmlFor="budget">
          Combined monthly rent
        </label>
        <div className="budget">
          <span>₹</span>
          <input
            id="budget"
            inputMode="numeric"
            onFocus={() => setBudget(true)}
            onBlur={() => setBudget(false)}
            value={budget ? q.budget || "" : money(q.budget).slice(1)}
            onChange={(e) =>
              update({ budget: +e.target.value.replace(/\D/g, "").slice(0, 7) })
            }
          />
          <small>/ month</small>
        </div>
        <button className="assumptions" disabled={!c.today} onClick={settings}>
          <SlidersHorizontal size={16} />
          Trip settings
          <span className="ml-auto">
            {q.home} min walk · Bus ×{q.multiplier}
          </span>
          <ChevronDown size={15} />
        </button>
      </div>
      <div className="bottom">
        {retry ? (
          <>
            <p className="mb-2" role="alert">
              Timetable unavailable. Check that the Python API is running.
            </p>
            <button className="primary" onClick={retry}>
              Retry timetable
            </button>
          </>
        ) : (
          <button className="primary" disabled={busy || !c.today} onClick={go}>
            {busy
              ? "Checking commutes…"
              : !c.today
                ? "Loading timetable…"
                : "Find areas"}
            {busy || !c.today ? (
              <i className="spinner" />
            ) : (
              <ArrowRight size={20} />
            )}
          </button>
        )}
      </div>
    </>
  );
}

export function Settings({
  q,
  c,
  update,
}: {
  q: Query;
  c: Catalog;
  update: (p: Partial<Query>) => void;
}) {
  return (
    <>
      <h2>Trip settings</h2>
      <p>
        FairStop uses Mumbai time and checks three arrival times — the one you
        choose, 15 minutes earlier and 30 minutes earlier.
      </p>
      <div className="fields">
        <label className="field">
          Travel date
          <input
            type="date"
            min={c.start}
            max={c.end}
            value={q.day}
            onChange={(e) => update({ day: e.target.value })}
          />
        </label>
        <NumberField
          label="Home walk (min)"
          value={q.home}
          change={(home) => update({ home })}
          max={60}
        />
        <NumberField
          label="Transfer radius (m)"
          value={q.radius}
          change={(radius) => update({ radius })}
          max={1000}
        />
        <NumberField
          label="Change buffer (min)"
          value={q.buffer}
          change={(buffer) => update({ buffer })}
          max={30}
        />
        <NumberField
          label="Peak bus multiplier"
          value={q.multiplier}
          change={(multiplier) => update({ multiplier })}
          step={0.1}
          min={1}
          max={2.5}
        />
      </div>
      <p>
        The home walk is an assumption. Other walks use straight-line distance ×
        1.3 at 4.5 km/h. The bus multiplier is unvalidated and applies to every
        modelled bus ride. Check route numbers and boarding points.
      </p>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={!!q.scheduled_metro_only}
          onChange={(e) => update({ scheduled_metro_only: e.target.checked })}
        />
        Only use individually timetabled metro trips
      </label>
      <p>
        Other metro trips use published frequencies. Turning this on leaves only
        Line 1 for morning metro journeys.
      </p>
      <h3>Balanced ranking</h3>
      <p>
        Lower scores rank higher. FairStop converts your slider settings into
        percentages.
      </p>
      {names.map((n, i) => (
        <label key={i} className="slider">
          {n}
          <input
            type="range"
            min={0}
            max={100}
            value={q.weights[i]}
            onChange={(e) => {
              const weights = q.weights.map((x, j) =>
                j === i ? +e.target.value : x,
              );
              if (weights.some(Boolean)) update({ weights });
            }}
          />
          {Math.round((100 * q.weights[i]) / q.weights.reduce((a, b) => a + b))}
          %
        </label>
      ))}
    </>
  );
}

export function Guide() {
  return (
    <>
      <h2>How FairStop works</h2>
      <p>
        Try <strong>Find areas</strong> with the example trips to BKC and Lower
        Parel, or replace the pins with your own destinations. Search for a
        station or locality, or use the crosshair to mark an office or college.
      </p>
      <p>
        Tap the time beside each name to set office days, travel modes and
        limits on commute time and transfers. Then choose a flat size and enter
        the monthly rent you can afford together.
      </p>
      <h3>Which areas make the list?</h3>
      <p>
        If you start at 9:30, FairStop checks whether you can get there by 9:00,
        9:15 and 9:30. An area qualifies when everyone can make at least two of
        their three arrival times within their own commute limits.
      </p>
      <p>
        The median one-way commute includes walking, waiting, transfers and time
        left before the chosen arrival time. FairStop assumes the same walk from
        home on both sides of a station. You can change the walk in{" "}
        <strong>Trip settings</strong>.
      </p>
      <h3>How to compare areas</h3>
      <p>
        <strong>Fairest</strong> compares the longest commute in each area. Two
        40-minute trips beat a 20-minute trip paired with a 55-minute one.
      </p>
      <p>
        <strong>Fastest</strong> looks for the lowest weekly total. FairStop
        multiplies each person’s one-way commute by their office days, then adds
        everyone’s time together.
      </p>
      <p>
        <strong>Cheapest</strong> sorts by typical rent for your flat size.{" "}
        <strong>Balanced</strong> weighs rent against the longest commute and
        the group’s weekly travel time. You can adjust those weights in{" "}
        <strong>Trip settings</strong>.
      </p>
      <h3>What the rent labels mean</h3>
      <p>
        <strong>Within</strong> means the typical rent fits your budget.{" "}
        <strong>Stretch</strong> means it’s up to 15% above budget. Tick{" "}
        <strong>Show over budget</strong> to see areas above that. You can still
        compare commutes where rent data is missing.
      </p>
      <p>
        Tap a price on the <strong>Rent</strong> map to see its source, date and
        confidence level. A published rent doesn’t guarantee a flat is available
        at that price.
      </p>
      <h3>Metro schedules</h3>
      <p>
        These are the first and last through trains from each end of the line,
        in Mumbai time. The gaps between trains are approximate.
      </p>
      <div className="timetable">
        <a href="https://www.reliancemumbaimetro.com/metro-train-schedule">
          Line 1
        </a>
        <span>
          Versova 05:30–23:25 · Ghatkopar 05:30–23:50 · 3½ min at weekday peaks
        </span>
        <a href="https://www.mmmocl.co.in/">Line 2A</a>
        <span>
          Andheri West 05:55–23:00 · Dahisar East 06:00–22:35 · 6 min at peak
        </span>
        <a href="https://www.mmmocl.co.in/">Line 2B</a>
        <span>Chembur 06:00–22:30 · Mandale 06:00–22:15 · 9–10 min</span>
        <a href="https://www.hindustantimes.com/cities/mumbai-news/metro-3-adds-46-weekday-trips-daily-services-rise-to-337-101793734006695.html">
          Line 3
        </a>
        <span>
          Aarey JVLR and Cuffe Parade 05:55–22:30 · 4 min 25 s at weekday peaks
        </span>
        <a href="https://www.mmmocl.co.in/">Lines 7/9</a>
        <span>
          Kashigaon 05:50–22:30 · Gundavali 06:00–23:00 · 6 min at peak
        </span>
        <a href={schedule}>Navi 1</a>
        <span>Belapur 06:00–22:00 · Pendhar 06:00–21:45 · 10–15 min</span>
      </div>
      <p>
        FairStop assumes peak service on Line 3 from 08:00 to 11:00 and 17:00 to
        20:00 on weekdays, and a train every 15 minutes in Navi Mumbai on
        Sundays. Some trains turn back early. Check the operator’s timetable
        before travelling, especially on holidays.
      </p>
      <h3>Community data</h3>
      <p>
        <a href="https://github.com/TracksideTransport/Mumbai-Suburban-Rail-GTFS">
          TracksideTransport
        </a>{" "}
        · Central and Western Railway timetables, Wikipedia contributors (CC
        BY-SA 4.0), © OpenStreetMap contributors (ODbL 1.0).
      </p>
      <p>
        <a href="https://github.com/croyla/mumbai-gtfs">
          BLRTransit · Aayush Rai
        </a>{" "}
        (MIT-0) · BEST, KDMT, TMT, NMMT and VVMT. The feed lists 314 routes
        without scheduled trips. Bus times are estimates.
      </p>
      <p>
        <a href="https://github.com/reclaimchennai/India_GTFS/tree/main/maharashtra">
          India Metro / reclaim.city
        </a>{" "}
        · MMOPL, MMMOCL, MMRCL and CIDCO. Except on Line 1, FairStop estimates
        departures from the published <a href={schedule}>metro frequencies</a>.
      </p>
      <p>
        Map from OpenFreeMap, OpenMapTiles and{" "}
        <a href="https://www.openstreetmap.org/copyright">
          © OpenStreetMap contributors
        </a>
        .
      </p>
    </>
  );
}
