# FairStop

FairStop helps people sharing a home in Mumbai compare neighbourhoods by rent and commute time.
Map each person’s journey by local train, metro, bus and foot, then rank station areas by fairness, speed or cost.

Enter two to four destinations. The example starts with Bandra Kurla Complex and Lower Parel. Use the crosshair for an exact pin or search the local list of stops and example landmarks. Click each person's arrival time for their constraints. **Find areas** opens the ranking. Choose a result for its journeys, source IDs, score breakdown and published rent information.

**Status** · Steps 1–5 implemented. The separate validation against 50 observed journeys is pending step 6. This is a local app. No accounts, database or live vehicle data are used.

## Run on Windows

The local workspace already contains the feed archives, compiled data and overview tiles. To recreate it, use Python 3.12 and Node 24 with npm. Download the pinned archives using the commands at the end of this file before running the build below. The map tile downloader is only needed if the local tiles are missing.

```powershell
uv venv --python 3.12 .venv
uv pip install -r requirements.txt
npm.cmd ci
.venv\Scripts\python.exe -m backend.prepare
.venv\Scripts\python.exe tools/map_tiles.py
.venv\Scripts\python.exe -m pytest -q -s
npm.cmd run check
npm.cmd run build
```

Start the API and UI from the project root in separate terminals.

```powershell
.venv\Scripts\python.exe -m uvicorn backend.api:app --host 127.0.0.1 --port 8010
```

```powershell
npm.cmd run start -- -H 127.0.0.1 -p 3000
```

Open [FairStop](http://127.0.0.1:3000). For hot reload use `npm.cmd run dev -- --webpack -H 127.0.0.1 -p 3000` in place of the start command. Next.js proxies `/api/catalog` and `/api/rank` to [FastAPI](http://127.0.0.1:8010/docs). The planner uses TypeScript, Tailwind and MapLibre GL. WebGL is required for the interactive map. The overview uses 109 [OpenFreeMap](https://openfreemap.org/) vector tiles at zooms 9–11 from the 20 Dec 2026 build, © OpenMapTiles and © OpenStreetMap contributors. Higher zoom levels request additional map tiles online.

**Privacy** · Share encodes the inputs in the URL fragment, including names, exact pins and the group budget. Anyone with that link can read them. The browser sends the inputs to the ranking API when planning. The URL fragment is not sent with the initial page request. The loopback link works on this computer. Another device needs access to a running instance of FairStop. No public deployment has been made.

## Routing and assumptions

- Select a ranked area to see the median journeys together. Use **All routes** or a letter **A–D** to compare individuals. The area number remains its rank. Train and metro paths use GTFS shapes clipped to the actual boarding and alighting calls. Railway distance markers and metro stop coordinates identify those calls. The bus feed has no shapes, so solid bus segments connect the trip’s ordered stops. Dashed walks are schematic. The home address is unknown, so paths start at the area station. Shared paths are offset slightly to keep colours visible. Re-run `python -m backend.prepare` and restart the API after changing feeds or upgrading from compiled files without geometry.
- AC legs show the latest active ordinary local serving the same stop pair that can still meet the next connection or destination cutoff. First-leg alternatives include the home departure. A warning flags departures that miss the inbound connection or exceed the commute limit. These are individual substitutes. Scores, route lines and totals always use the primary trip.
- The suburban GTFS has no field identifying Ladies Specials. Before indexing, we exclude explicitly labelled restricted trains and apply a Monday–Saturday train-number list from [RailSafar](https://railsafar.in/mumbai-local/ladies-special) and the [Western line timetable](https://en.wikipedia.org/wiki/Western_line_(Mumbai_Suburban_Railway)#Ladies_Special), including the 17:39 Churchgate–Borivali [service](https://moovitapp.com/index/en/public_transit-time-wr_lds-Mumbai-3732-990707-38801978-6600315-0). Sunday conversions to general service remain eligible. Recheck the list in `backend/transit.py` when updating the timetable. An unlabelled or renumbered special could escape detection.

- [Preprocessing](backend/prepare.py) groups trips by mode, route and ordered stop sequence, resolves calendar exceptions and stores compressed JSON. The API loads these files at startup. It selects active trips overlapping the time window **before** building the routing index. It warms midnight to noon, includes previous-day spillovers, and expands the window on demand for later or near-midnight queries. Two recent indexes and walking radii are cached. Use one worker for the measured memory and startup profile.
- [Reverse RAPTOR](backend/raptor.py) starts at all stops within 1 km of the pin. Each round adds one boarding. Patterns with overtaking trips are split into ordered groups. A reverse scan uses binary search at marked stops and keeps the latest departure and journey pointers for every origin. There is one search per person per deadline, independent of the number of candidate stations.
- The three deadlines are 30, 15 and 0 minutes before the requested time. Cost includes the assumed home walk, transfers, waits, rides, destination walk and any early arrival. A failed or over-limit sample counts as infinite. The median must fit, so at least two samples must pass. The detail shows the actual median sample and its deadline. The limit on transfers applies to every route. Times in the API are seconds. Displayed commute minutes round up.
- The assumed home walk defaults to eight minutes. An extra walk can connect the station to a nearby boarding stop. Transfers use a 400 m straight-line radius, distance × 1.3 at 4.5 km/h and three minutes of change buffer. Published metro minimums are respected. No street-level pedestrian routing is available. Water, fences, station exits and road crossings can make links impractical. Adjacent platforms, separately coded interchanges and East/West areas can share a location or have similar results.
- Bus **route numbers, operators, boarding and alighting stops** are the primary guide. For an arrive-by comparison we still use service calendars and approximate timings. The configurable 1.3 multiplier stretches elapsed times from each bus's first departure on all modelled rides. This unvalidated assumption also affects downstream departures. A route without trips cannot be routed. Source IDs refer to published community records, not observed vehicle movements.
- [Ranking](backend/api.py) intersects feasible stations and filters Over by default. Within is at or below budget, Stretch is above budget through 115%, and Over is higher. Fairest sorts by maximum median commute then weekly total. Fastest reverses those two criteria. Weekly time sums each median times the office days, one way. Cheapest sorts by typical rent. Balanced normalises maximum, weekly total and typical rent independently on the remaining priced areas and sums weighted contributions on a 0–100 scale. A constant metric contributes zero. Defaults are 40/30/30. Lower scores are better. Unknown rents sort into a separate commute-only group for Balanced and Cheapest.
- [Rent coverage and sources](data/coverage.md) describes the 19 figures in [rents.csv](data/rents.csv). One source implies low confidence and identical low, typical and high. A budget match is no assurance of availability.

## Metro schedules checked 29 December 2026

The [all-line schedule](https://www.mumbaimetrotimes.com/mumbai-metro-timings/) and operator pages describe the following through services. Times at intermediate stops are approximate. Some short turns, special schedules and holiday exceptions are missing. The suspended monorail and unopened extensions are excluded.

| Line and source | Terminal departure windows | Peak interval |
|---|---|---|
| [1 · Metro One](https://www.reliancemumbaimetro.com/metro-train-schedule) | Versova 05:30–23:25, Ghatkopar 05:30–23:50 | 3 min 30 s on weekdays |
| [2A · MMMOCL](https://www.mmmocl.co.in/) | Andheri West 05:55–23:00, Dahisar East 06:00–22:35 | about 6 min |
| [2B · MMMOCL](https://www.mmmocl.co.in/) | Chembur 06:00–22:30, Mandale 06:00–22:15 | about 9–10 min |
| [3 · MMRC announcement](https://www.hindustantimes.com/cities/mumbai-news/metro-3-adds-46-weekday-trips-daily-services-rise-to-337-101793734006695.html) | Aarey JVLR and Cuffe Parade 05:55–22:30 | 4 min 25 s on weekdays |
| [7 and 9 · MMMOCL](https://www.mmmocl.co.in/) | Kashigaon 05:50–22:30, Gundavali 06:00–23:00 | about 6 min |
| [Navi Mumbai 1 · CIDCO revision](https://www.mid-day.com/mumbai/mumbai-news/article/navi-mumbai-metro-cidco-revises-metro-timings-for-belapur-pendhar-line-from-may-11-check-details-23538971) | CBD Belapur 06:00–22:00, Pendhar 06:00–21:45 | 10 min, 15 min on Sundays |

[Service modelling](backend/transit.py) uses individual trips where present and labels departures estimated from frequency windows. Estimates follow a regular grid from each window start. They reference a real template ID and interval, with no claimed individual train ID. The Line 3 weekday peak overlay assumes 08:00–11:00 and 17:00–20:00 because the announcement specifies an interval without boundaries. Navi Mumbai Sundays use 15 minutes. Other days and lines use the source feed. Use **Trip settings → Only use individually timetabled metro trips** to exclude templates. This removes morning metro options outside Line 1.

## Checks and timing

The 13 tests cover rail timetables, restricted services, non-AC alternatives, journey geometry, overtaking, direction, buffers, walking links, filtered service, interval estimates, median limits, ranking, published prices and the API. Run `.venv\Scripts\python.exe -m pytest -q -s`. The Starlette test client currently emits an httpx deprecation warning.

I sent [the three-person test case](tests/test_api.py) through the local Next.js development proxy with a warm API, BKC, Lower Parel and Andheri East, 09:30, 75 minutes, two changes, 29 Dec 2026 and ₹70,000 for a 2 BHK. Each response returned 120 areas. Durations in seconds include HTTP and serialisation and exclude browser rendering.

| Run | Five consecutive requests |
|---|---|
| During development | 1.278, 6.048, 1.217, 1.143, 1.063 |
| Isolated repeat | 1.093, 1.178, 1.010, 1.060, 1.032 |

Combined median **1.118 seconds**. Nine of ten were below three seconds. The outlier is unexplained. Cold starts, new dates, new multipliers, other hardware and larger searches may take longer. No accuracy or punctuality claim has been validated.

---

## Original Mumbai feed inspection

**Step 1 of 6 · Tuesday, 29 December 2026 · Asia/Kolkata**

All three community feeds have service on the inspection date. Their common service window is **20 December 2026 through 31 May 2027**, inclusive. Bus coverage is incomplete, and most metro lines lack individual morning departures. Those limitations matter for a door-to-door comparison.

| Inspected archive | First service | Last service | Stop rows | Trip rows | Stop times | Active on 29 Dec |
|---|---|---|---:|---:|---:|---:|
| [Suburban rail](https://github.com/TracksideTransport/Mumbai-Suburban-Rail-GTFS/blob/17ab14df93483195f203b79a893edffbb74ba6dc/release/mumbai-suburban-rail-gtfs.zip) | 28 Nov 2026 | 31 May 2027 | 123 | 3,255 | 53,992 | 3,202 |
| [Bus · gtfs_compat.zip](https://github.com/croyla/mumbai-gtfs/blob/39053ca1c4315378953ac75ec1382a8649f765d4/gtfs_compat.zip) | 20 Dec 2026 | 18 Jun 2027 | 9,482 | 93,072 | 2,683,250 | 67,055 |
| [Metro](https://github.com/reclaimchennai/India_GTFS/blob/47d5d2016c6eb4da7d4f06d26ca33eb87343c559/maharashtra/mumbai/metro.zip) | 7 Dec 2026 | 7 Dec 2027 | 110 | 1,367 | 16,822 | 421 individual + 34 templates |

Stops and trips count unique IDs within each archive. Active counts cover the entire service day after weekday rules and calendar exceptions. A template describes a service interval and can represent many departures. All service ranges agree with `feed_info.txt`. Each day in each range has at least one active trip. Valid dates do not verify that a service ran.

## What the files support

### Suburban rail

All 123 stations appear in stop times. All eight routes have service on the inspection date. All 53,992 stop times have `timepoint=1`. Ten calendar exceptions change Central Railway service on five dates. The archive identifies its version as `msr-20261128.6`.

- **Missing fields.** All eight `route_short_name` values are empty. Each route has a long name and each trip has a train number in `trip_short_name`. No `transfers.txt` is supplied.
- **Freshness.** The archive's `attributions.txt` dates the base Central main and Trans-Harbour timetables to 2024, with later updates for some services. Western's timetable dates to September 2026. The [publisher's notes](https://github.com/TracksideTransport/Mumbai-Suburban-Rail-GTFS/blob/17ab14df93483195f203b79a893edffbb74ba6dc/README.md) identify the missing Vasai Road–Roha corridor. The service end date alone cannot establish freshness.

### Bus

**314 of 1,402 route IDs have zero trips across the archive.** Of the remaining 1,088, three BEST routes have no service on the inspection date. A missing connection may reflect incomplete feed coverage.

| Agency | Listed routes | Routes with any trip | Routes active on 29 Dec | Trips active on 29 Dec |
|---|---:|---:|---:|---:|
| BEST | 426 | 426 | 423 | 48,706 |
| KDMT | 174 | 16 | 16 | 36 |
| TMT | 220 | 90 | 90 | 6,245 |
| VVMT | 55 | 31 | 31 | 1,652 |
| NMMT | 527 | 525 | 525 | 10,416 |

- **Missing fields.** No `shapes.txt`, `shape_id`, `trip_short_name`, `transfers.txt`, or `calendar_dates.txt`. Route short names are populated. Stops supply ID, name and coordinates only. Three agency emails and one phone number are blank. The feed supplies no holiday exceptions.
- **Timing.** 2,497,106 of 2,683,250 stop times (93.1%) are marked approximate. Retain the original trip ID and timing flags. The proposed 1.3 peak adjustment is an unvalidated assumption. It cannot recover absent service.

### Metro

The archive has 107 stops used by trips and three parent stations. Eight directed transfers specify minimum times of 180–360 seconds. The two monorail trips use service `NONE`, which runs on no day. They must stay out of results.

| Line | Individual rows active on 29 Dec | Frequency templates active on 29 Dec |
|---|---:|---:|
| 1 | 415 | 0 |
| 2A | 2 | 10 |
| 2B | 2 | 2 |
| 3 | 2 | 2 |
| 7 / 9 | 0 | 10 |
| Navi Mumbai 1 | 0 | 10 |

Across all days, the 1,367 rows comprise 1,245 Line 1 trips, 18 individual late-night trips on 2A, 2B and 3, 102 frequency templates and two inactive monorail trips. All frequency windows have [`exact_times=0`](https://gtfs.org/documentation/schedule/reference/#frequenciestxt). For example, `2a-up-0-MF-f2` specifies a six-minute headway from 08:06 to 11:01. It cannot identify which train will depart at a given minute.

- **Missing fields.** All 1,367 `trip_short_name` values are blank. Use the line label in `routes.txt`. There are 103 blank stop descriptions, 104 blank parent IDs and three blank zones. Parent IDs only apply to child stops here. No `calendar_dates.txt` supplies holiday exceptions.
- **Timing.** 15,577 of 16,822 [stop times](https://gtfs.org/documentation/schedule/reference/#stop_timestxt) are flagged approximate. Even Line 1 has approximate intermediate times.
- **Routing decision.** The app distinguishes individual records from estimated departures and provides a filter for individually timetabled metro trips. See the metro schedules above.

## Licences and attribution for the app

| Source | Published terms and credits |
|---|---|
| [TracksideTransport data licence](https://github.com/TracksideTransport/Mumbai-Suburban-Rail-GTFS/blob/17ab14df93483195f203b79a893edffbb74ba6dc/DATA_LICENSE.md) | ODbL 1.0 for the database. Credit TracksideTransport, Central Railway and Western Railway public timetables, © OpenStreetMap contributors, and Wikipedia contributors (CC BY-SA 4.0 for station names, codes, line order and route colours). MIT covers the publisher's code. |
| [croyla / BLRTransit](https://github.com/croyla/mumbai-gtfs/blob/39053ca1c4315378953ac75ec1382a8649f765d4/LICENSE) | MIT-0, Aayush Rai, 2026. The repository licence is the stated basis. No separate operator grant appears inside the ZIP. Credit BLRTransit and the five operators above. |
| [India Metro / reclaim.city](https://github.com/reclaimchennai/India_GTFS/blob/47d5d2016c6eb4da7d4f06d26ca33eb87343c559/maharashtra/README.md) | The Maharashtra catalogue states ODbL for OpenStreetMap stations and track. Credit India Metro, © OpenStreetMap contributors and the operators MMOPL, MMMOCL, MMRCL and CIDCO. No separate licence for operator timetables is specified there. |

All feeds are unofficial. See [OpenStreetMap attribution](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) and [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The rail publisher calls for offering publicly used or redistributed derived databases under ODbL. Review those terms before publishing a combined index. App credits are under **How it works**.

## Verification

The [machine-readable report](data/feed-inspection.json) records SHA-256 hashes, column inventories, blank counts, active service and errors. I matched each downloaded ZIP's Git blob ID to the pinned GitHub revision linked above.

The [inspection script](tools/inspect_feeds.py) checked core columns, unique agency, route, stop and trip IDs, coordinates, route names, references, calendar exceptions, frequency windows and stop sequences. Every trip had at least two stop times. No missing core values, unresolved references or backwards times were found in these checks. The inspection covers routing tables only. It does not validate fares, route geometry, real-world punctuality or complete GTFS conformance.

Run from the project root with Python 3.11 or newer. The downloaded archives are already in `data/raw/` locally. No third-party packages are required.

```powershell
python tools/inspect_feeds.py --date 2026-12-29 --json data/feed-inspection.json
```

Omit both options to check the current Mumbai date without replacing the saved snapshot. The script exits with a nonzero status on a failed check or no service for the selected date. To restore the same archives in a fresh checkout, run the following first.

```powershell
New-Item -ItemType Directory -Force data/raw
curl.exe -fsSL "https://raw.githubusercontent.com/TracksideTransport/Mumbai-Suburban-Rail-GTFS/17ab14df93483195f203b79a893edffbb74ba6dc/release/mumbai-suburban-rail-gtfs.zip" -o "data/raw/mumbai-suburban-rail-gtfs.zip"
curl.exe -fsSL "https://raw.githubusercontent.com/croyla/mumbai-gtfs/39053ca1c4315378953ac75ec1382a8649f765d4/gtfs_compat.zip" -o "data/raw/gtfs_compat.zip"
curl.exe -fsSL "https://raw.githubusercontent.com/reclaimchennai/India_GTFS/47d5d2016c6eb4da7d4f06d26ca33eb87343c559/maharashtra/mumbai/metro.zip" -o "data/raw/metro.zip"
```
