# FairStop

[![Python](https://ziadoua.github.io/m3-Markdown-Badges/badges/Python/python2.svg)](https://www.python.org/)
[![React](https://ziadoua.github.io/m3-Markdown-Badges/badges/React/react2.svg)](https://react.dev/)
[![TypeScript](https://ziadoua.github.io/m3-Markdown-Badges/badges/TypeScript/typescript2.svg)](https://www.typescriptlang.org/)
[![Next.js](https://ziadoua.github.io/m3-Markdown-Badges/badges/NextJS/nextjs2.svg)](https://nextjs.org/)
[![MIT License](https://ziadoua.github.io/m3-Markdown-Badges/badges/LicenceMIT/licencemit2.svg)](LICENSE)

**[Launch FairStop](https://fair-stop.vercel.app)** · [Run locally](#run-locally)

**Find a Mumbai neighbourhood that works for everyone’s commute.**<br>
FairStop ranks areas near local train and metro stations by travel time and checks published rents for your chosen flat size against your shared budget.

![A Screenshot of FairStop results](demo.png)

## Features

- Set arrival times, office days, travel modes and commute limits for two to four people.
- Compare routes on one map or follow one person’s journey, including walks, transfers, bus numbers and non-AC alternatives to AC local trains.
- Rank areas by the longest individual commute, weekly group travel time, typical rent or a weighted combination of all three.
- Explore monthly rents for 1, 2 or 3 BHK flats. Check each figure’s range, source, date and confidence.
- Share a plan by link. **Anyone with the link can see the names, destination pins and budget.**

## Run Locally

Use PowerShell on Windows with Python 3.12, [uv](https://docs.astral.sh/uv/), Node.js 24 and npm. Run the following commands from the project root.

### 1. Download the timetables

All three timetables cover **20 December 2026 to 31 May 2027**. The links below point to the versions used for testing.

```powershell
New-Item -ItemType Directory -Force data/raw
curl.exe -fsSL "https://raw.githubusercontent.com/TracksideTransport/Mumbai-Suburban-Rail-GTFS/17ab14df93483195f203b79a893edffbb74ba6dc/release/mumbai-suburban-rail-gtfs.zip" -o "data/raw/mumbai-suburban-rail-gtfs.zip"
curl.exe -fsSL "https://raw.githubusercontent.com/croyla/mumbai-gtfs/39053ca1c4315378953ac75ec1382a8649f765d4/gtfs_compat.zip" -o "data/raw/gtfs_compat.zip"
curl.exe -fsSL "https://raw.githubusercontent.com/reclaimchennai/India_GTFS/47d5d2016c6eb4da7d4f06d26ca33eb87343c559/maharashtra/mumbai/metro.zip" -o "data/raw/metro.zip"
```

### 2. Build the local data

The inspection step checks a Tuesday in the shared date range. The next two commands build the route data and download an overview map of Mumbai.

```powershell
uv venv --python 3.12 .venv
uv pip install -r requirements.txt
npm.cmd ci
.venv\Scripts\python.exe -m tools.inspect_feeds --date 2026-12-29 --json data/feed-inspection.json
.venv\Scripts\python.exe -m backend.prepare
.venv\Scripts\python.exe tools/map_tiles.py
```

### 3. Start FairStop

From the FairStop folder, start both servers with one command. For everyday use, the local production build runs without a hot-reload WebSocket.

```powershell
npm.cmd run local
```

The launcher checks the local files, starts the Python API on port 8010 and waits for it before starting Next.js. It can also reuse an existing FairStop API on that port. Press Ctrl+C to stop the servers the launcher started.

Open [FairStop](http://127.0.0.1:3100) and select **Find areas** to compare the example destinations in BKC and Lower Parel. If the current date falls outside the timetable range, select **29 December 2026** in **Trip settings**.

For development, `npm.cmd run dev` starts [the hot-reloading version](http://127.0.0.1:3000). React receives its debug data with the page so the controls can start if the browser blocks the development socket. Next.js may still retry the socket or refresh the page, so use port 3100 for uninterrupted sessions.

The page includes an interactive SVG map drawn from the local tiles and train network. MapLibre adds street detail when WebGL and the tile worker are available. If WebGL fails, you can still drag the map, zoom, move pins, compare rents and view routes. For graphics drivers that report WebGL support but display a blank canvas, open [the SVG map](http://127.0.0.1:3100/?map=svg) to skip WebGL entirely.

## Hosting on Vercel

Git excludes the compiled timetables and the generated map. The build command in `vercel.json` runs `python3 -m tools.hosted_data` before Next.js. It verifies the pinned feed downloads against the inspected files, compiles the timetables, and downloads the Mumbai tiles. Keep the project root at the repository root and use the repository’s build command. The build needs Python 3 and curl.

The hosted build excludes the local `data/rents.csv`. Without a separately licensed rent file, hosted searches show commute results with no rent data. Review the [data terms](#licence-and-credits) before publishing.

After deployment, check that `/network.json`, `/tiles/10-719-456.pbf` and `/api/catalog` all return HTTP 200. A missing network or tile usually means the generated files were omitted. Check the function logs for missing files under `data/compiled` if the catalogue fails.

## How FairStop checks rent

FairStop looks up the typical monthly asking rent for the selected BHK size and locality. East and West are separate where the source reports them separately.

| Budget label | Typical monthly rent |
| --- | --- |
| Within | At or below budget |
| Stretch | Up to 15% above budget |
| Over | More than 15% above budget, hidden by default |

Areas without a matching figure remain in commute comparisons and show **No rent data**. FairStop never estimates a missing price from nearby stations. Asking rents are a guide to affordability. Availability can vary.

The repository includes a [CSV template](data/rents.example.csv). To enable rent comparisons, copy it to `data/rents.csv` if that file does not already exist, add published figures you have permission to use and restart the API. Git ignores the local file. See the [rent guide](data/coverage.md) for the data format and source limitations.

## How FairStop ranks areas

For a 9:30 arrival, the router checks three deadlines at 9:00, 9:15 and 9:30. Each person must have a feasible journey for at least two deadlines. FairStop uses the median travel time, counting a missed deadline or a trip over the commute limit as a failed attempt.

| Ranking | Priority | Tie-breaker |
| --- | --- | --- |
| Fairest | Lowest maximum commute | Weekly group travel time |
| Fastest | Lowest weekly group travel time | Longest individual commute |
| Cheapest | Lowest typical monthly rent | Fairest ranking |
| Balanced | Adjustable weights for longest commute (40%), weekly travel (30%) and rent (30%) | Fairest ranking |

Weekly totals count one-way journeys to work or college, weighted by office days. Balanced scales each component across eligible areas with rent data. Lower scores rank higher.

The Python [router](backend/raptor.py) uses reverse RAPTOR. A single search per person and arrival time covers every candidate station. FastAPI serves the results to a Next.js and TypeScript interface with a MapLibre GL map.

## Assumptions and limitations

- **Walking.** The default walk from home to the station is eight minutes. Transfers use a 400 m search radius and a three-minute buffer. Walking times assume 4.5 km/h over 1.3 times the straight-line distance. Actual paths may depend on crossings and station exits.
- **Buses and metro.** Bus paths connect stops in order. Route numbers are more reliable than exact departure times. The default 1.3× traffic adjustment is unvalidated. Some metro times are estimated from service intervals.
- **Local trains.** The feed lacks a dedicated Ladies Special flag. FairStop filters known services using [published train numbers](https://railsafar.in/mumbai-local/ladies-special) and [Western line schedules](https://en.wikipedia.org/wiki/Western_line_%28Mumbai_Suburban_Railway%29#Ladies_Special). Renumbered services may be missed.
- **Privacy.** FairStop uses no accounts or database. Shared plans are encoded in the URL fragment. Searches send the inputs to the API. The map requests detailed tiles from OpenFreeMap at higher zoom levels.

## Licence and credits

FairStop’s original code and documentation are available under the [MIT licence](LICENSE), © 2026 KausLol. Keep the copyright and permission notice with copies or substantial portions of the software.

The timetable data, map and other third-party assets have their own terms.

| Source | Dates and terms |
| --- | --- |
| [TracksideTransport local trains][rail] | 28 Nov 2026 – 31 May 2027. An unofficial compilation of Central and Western Railway timetables. The feed database is under [ODbL 1.0][odbl]. Track geometry and coordinates © OpenStreetMap contributors. Station names, codes and line order come from Wikipedia contributors under [CC BY-SA 4.0][cc]. |
| [BLRTransit buses][bus] | 20 Dec 2026 – 18 Jun 2027. Aayush Rai’s repository uses [MIT-0][mit0]. The feed covers BEST, KDMT, TMT, VVMT and NMMT. |
| [India Metro via reclaim.city][metro] | 7 Dec 2026 – 7 Dec 2027. The catalogue lists ODbL for OpenStreetMap stations and tracks. It gives no separate licence for the MMOPL, MMMOCL, MMRCL and CIDCO timetables. |
| [Ghar4Rent rent index, Mumbai][rent] | The [reference figures](data/coverage.md) are dated 25 Dec 2026. The [publisher][press] explains how to quote individual figures with credit. Permission to redistribute the CSV remains unconfirmed. |
| [OpenFreeMap][map] | Keep the map credits visible for [OpenMapTiles](https://openmaptiles.org/) and [© OpenStreetMap contributors][osm]. OpenStreetMap data uses ODbL 1.0. |
| [Google Sans][font] and [Lucide](https://lucide.dev/license) | Google Sans uses SIL OFL 1.1. Lucide includes ISC and MIT notices. Keep the relevant notices when distributing bundled assets. |

If you host a public instance, check the metro and rent permissions first. For databases derived from ODbL data, [sections 4.2–4.6][odbl] explain attribution, share-alike and how to offer a copy of the database or the changes needed to recreate it. The [feed compiler](backend/prepare.py) shows what FairStop changes.

[rail]: https://github.com/TracksideTransport/Mumbai-Suburban-Rail-GTFS/blob/17ab14df93483195f203b79a893edffbb74ba6dc/DATA_LICENSE.md
[bus]: https://github.com/croyla/mumbai-gtfs/blob/39053ca1c4315378953ac75ec1382a8649f765d4/LICENSE
[metro]: https://github.com/reclaimchennai/India_GTFS/blob/47d5d2016c6eb4da7d4f06d26ca33eb87343c559/maharashtra/README.md#mumbai-metro-lines-1-2a-2b-3-7-and-navi-mumbai-metro
[odbl]: https://opendatacommons.org/licenses/odbl/1-0/
[cc]: https://creativecommons.org/licenses/by-sa/4.0/
[mit0]: https://spdx.org/licenses/MIT-0.html
[rent]: https://www.ghar4.rent/rent/mumbai
[press]: https://www.ghar4.rent/press
[map]: https://openfreemap.org/#attribution
[osm]: https://www.openstreetmap.org/copyright
[font]: https://github.com/google/fonts/blob/main/ofl/googlesans/OFL.txt

## Contributing

For routing issues, include the station, travel date, arrival time and expected route. Use a nearby landmark in place of a private address.

Include a regression test with routing changes. After building the local data, run the following checks.

```powershell
.venv\Scripts\python.exe -m pytest -q
npm.cmd run check
npm.cmd run build
```
