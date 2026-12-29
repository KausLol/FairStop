# FairStop

[![Python](https://ziadoua.github.io/m3-Markdown-Badges/badges/Python/python2.svg)](https://www.python.org/)
[![React](https://ziadoua.github.io/m3-Markdown-Badges/badges/React/react2.svg)](https://react.dev/)
[![TypeScript](https://ziadoua.github.io/m3-Markdown-Badges/badges/TypeScript/typescript2.svg)](https://www.typescriptlang.org/)
[![Next.js](https://ziadoua.github.io/m3-Markdown-Badges/badges/NextJS/nextjs2.svg)](https://nextjs.org/)
[![MIT License](https://ziadoua.github.io/m3-Markdown-Badges/badges/LicenceMIT/licencemit2.svg)](LICENSE)

One of you works in BKC and the other in Lower Parel. You’re looking for a flat together. Which stations would give you both a reasonable commute?

That’s the question FairStop tries to answer. Drop a pin for each office or college, tell it when everyone needs to arrive, and see which parts of Mumbai work for the whole group.

## What you can do

- Plan for two to four people. Each person can set their office days, travel modes, maximum journey time and number of changes.
- Compare everyone’s routes on one map, or pick a letter to follow one person’s trip. You can see the walks, changes, bus numbers and train times, including non-AC alternatives where available.
- Rank stations by the longest commute, total time spent travelling each week, rent or a mix of all three.
- Set a budget for a 1, 2 or 3 BHK and check the rent map where you have local data. A missing price never counts as a bargain.
- Send someone a link to the same plan. **Anyone with the link can see the names, exact pins and budget.**

## Try it locally

These instructions use PowerShell on Windows. You’ll need Python 3.12, [uv](https://docs.astral.sh/uv/), Node.js 24, npm and a browser with WebGL. Run the commands from the project root.

### 1. Get the timetables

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

Run the API in one terminal and the web app in another.

```powershell
.venv\Scripts\python.exe -m uvicorn backend.api:app --host 127.0.0.1 --port 8010
```

```powershell
npm.cmd run dev -- --webpack -H 127.0.0.1 -p 3000
```

Open [FairStop](http://127.0.0.1:3000) and click **Find areas** to try the BKC and Lower Parel example. If today falls outside the timetable dates, choose **29 December 2026** under **Trip settings** first.

### Adding rent figures

You can compare commutes without adding any rents. To include prices, copy [the CSV template](data/rents.example.csv) to `data/rents.csv` if you don’t already have one. Add figures you have permission to use and restart the API. Git ignores this file. The [rent guide](data/coverage.md) explains the columns, sources and gaps in coverage.

## How the rankings work

Suppose you need to arrive by 9:30. FairStop works backwards from your destination for 9:00, 9:15 and 9:30. A station has to work at least twice for each person. The middle journey time counts towards the ranking, with a missed connection or a journey over your limit counted as a failed attempt.

| Ranking | What comes first |
| --- | --- |
| Fairest | Minimise the longest commute. A tie goes to the lower weekly total. |
| Fastest | The fewest hours spent commuting across the group each week. A tie goes to the shorter worst commute. |
| Cheapest | The lowest typical monthly rent for your chosen flat size. |
| Balanced | By default, 40% longest commute, 30% weekly total and 30% rent. You can change the weights. |

Weekly totals count the journey **to** work or college and take each person’s office days into account. Balanced scales each figure against the other eligible areas with rent data. A place up to 15% over budget is marked **Stretch**. More expensive areas are hidden unless you choose to show them.

The Python [router](backend/raptor.py) uses reverse RAPTOR, so one search per arrival time covers every station. FastAPI serves the results to a Next.js and TypeScript app with a MapLibre GL map.

## A few things to know

- The clock starts with an eight-minute walk to the station. You can change that assumption. Transfers default to a 400 m radius and a three-minute buffer. Walking time uses straight-line distance × 1.3 at 4.5 km/h. Check the actual crossing or station exit before relying on a shortcut.
- Bus lines join the stops in order. The route number is a better guide than the exact minute. The default 1.3× traffic adjustment hasn’t been validated. Some metro departures are estimates based on how often trains run.
- The suburban feed doesn’t flag Ladies Specials. FairStop filters known services using [published train numbers](https://railsafar.in/mumbai-local/ladies-special) and [Western line schedules](https://en.wikipedia.org/wiki/Western_line_%28Mumbai_Suburban_Railway%29#Ladies_Special). Renumbered services can slip through.
- FairStop has no accounts or database. A shared plan lives in the part of the URL after `#`. Running a search sends the inputs to the API. Zooming in requests detailed tiles from OpenFreeMap.

## Licence and credits

FairStop’s original code and documentation are available under the [MIT licence](LICENSE), © 2026 KausLol. Keep the copyright and permission notice with copies or substantial portions of the software.

The timetable data, map and other third-party assets have their own terms.

| Source | Dates and terms |
| --- | --- |
| [TracksideTransport suburban rail][rail] | 28 Nov 2026 – 31 May 2027. An unofficial compilation of Central and Western Railway timetables. The feed database is under [ODbL 1.0][odbl]. Track geometry and coordinates © OpenStreetMap contributors. Station names, codes and line order come from Wikipedia contributors under [CC BY-SA 4.0][cc]. |
| [BLRTransit buses][bus] | 20 Dec 2026 – 18 Jun 2027. Aayush Rai’s repository uses [MIT-0][mit0]. The feed covers BEST, KDMT, TMT, VVMT and NMMT. |
| [India Metro via reclaim.city][metro] | 7 Dec 2026 – 7 Dec 2027. The catalogue lists ODbL for OpenStreetMap stations and tracks. It gives no separate licence for the MMOPL, MMMOCL, MMRCL and CIDCO timetables. |
| [Ghar4Rent rent index, Mumbai][rent] | The [reference figures](data/coverage.md) are dated 25 Dec 2026. The [publisher][press] explains how to quote individual figures with credit. We couldn’t verify permission to redistribute the CSV. |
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

Found a route that looks wrong? A station, travel date, arrival time and the route you expected make it much easier to reproduce. Please use a nearby landmark in place of a private address.

If you’re changing the router, add a test for the case you found. With the local data built, run the checks below.

```powershell
.venv\Scripts\python.exe -m pytest -q
npm.cmd run check
npm.cmd run build
```
