"""Compile GTFS into compressed pattern tables. No routing index is built here."""

import csv
import gzip
import io
from collections import defaultdict
from zipfile import ZipFile

from tools.inspect_feeds import FEEDS, RAW, seconds, service_days

try:
    from orjson import dumps
except ImportError:
    # The frontend build can run before Python function dependencies install.
    import json

    def dumps(value):
        return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()

ROOT = RAW.parents[1]
DEST = RAW.parent / "compiled"


def compile_feed(mode, filename):
    archive = ZipFile(RAW / filename)

    def read(table):
        if table + ".txt" in archive.namelist():
            with archive.open(table + ".txt") as f:
                yield from csv.DictReader(
                    io.TextIOWrapper(f, encoding="utf-8-sig", newline="")
                )

    def key(stop):
        return mode + ":" + stop

    days = service_days(read("calendar"), read("calendar_dates"))
    service = defaultdict(list)
    for sid, dates in days.items():
        for day in dates:
            service[day.isoformat()].append(sid)
    routes = {}
    for r in read("routes"):
        name = r["route_short_name"] or r["route_long_name"]
        if mode == "bus":
            name = r["agency_id"] + " " + name
        if mode == "metro":
            name = r["route_long_name"]
        routes[r["route_id"]] = name
    trips = {r["trip_id"]: r for r in read("trips")}
    freq = defaultdict(list)
    for row in read("frequencies"):
        freq[row["trip_id"]].append(
            [
                seconds(row["start_time"]),
                seconds(row["end_time"]),
                int(row["headway_secs"]),
            ]
        )
    transfers = [
        (key(r["from_stop_id"]), key(r["to_stop_id"]), int(r["min_transfer_time"]))
        for r in read("transfers")
        if r["transfer_type"] == "2"
    ]
    events = defaultdict(list)
    # Use the validated header to avoid keeping 2.7 million row dictionaries.
    with archive.open("stop_times.txt") as f:
        reader = csv.reader(io.TextIOWrapper(f, encoding="utf-8-sig", newline=""))
        assert next(reader)[:5] == [
            "trip_id",
            "arrival_time",
            "departure_time",
            "stop_id",
            "stop_sequence",
        ]
        clock = {}
        for tid, a, d, stop, seq, *rest in reader:
            if a not in clock:
                clock[a] = seconds(a)
            if d not in clock:
                clock[d] = seconds(d)
            call = (int(seq), stop, clock[a], clock[d])
            events[tid].append(call + (rest[-1],) if mode == "rail" else call)
    groups = defaultdict(list)
    used = set()
    shapes = {}
    trip_shapes, anchors = {}, {}
    while events:
        tid, calls = events.popitem()
        trip = trips[tid]
        if not days[trip["service_id"]]:
            continue
        _, ids, arr, dep, *distances = zip(*sorted(calls))
        rid = trip["route_id"]
        used.update(ids)
        groups[(rid, ids)].append(
            [
                trip["service_id"],
                tid,
                trip["trip_headsign"],
                arr,
                dep if dep != arr else None,
                freq.get(tid),
            ]
        )
        if mode != "bus":
            shape = trip["shape_id"]
            shapes[shape] = rid
            trip_shapes[tid] = shape
            calls_on_shape = distances[0] if mode == "rail" else ids
            assert anchors.setdefault(shape, calls_on_shape) == calls_on_shape
    stops = {
        key(r["stop_id"]): [r["stop_name"], float(r["stop_lon"]), float(r["stop_lat"])]
        for r in read("stops")
        if r["stop_id"] in used
    }
    patterns = [
        [routes[rid], list(map(key, ids)), runs] for (rid, ids), runs in groups.items()
    ]
    # Rail calls carry exact shape distances. Metro calls coincide with vertices.
    tracks = defaultdict(list)
    for point in read("shapes"):
        sid = point["shape_id"]
        if sid not in shapes:
            continue
        coord = tuple(float(point[k]) for k in ("shape_pt_lon", "shape_pt_lat"))
        anchor = point.get("shape_dist_traveled", coord)
        tracks[sid].append((int(point["shape_pt_sequence"]), coord, anchor))
    geometry = {}
    for sid, points in tracks.items():
        vertices = sorted(points)
        index = {anchor: i for i, (_, _, anchor) in enumerate(vertices)}
        keys = anchors[sid]
        if mode == "metro":
            keys = [tuple(stops[key(s)][1:]) for s in keys]
        offsets = [index[k] for k in keys]
        assert all(a < b for a, b in zip(offsets, offsets[1:]))
        geometry[sid] = [[p for _, p, _ in vertices], offsets]
    assert shapes.keys() == geometry.keys()
    with gzip.open(DEST / (mode + ".json.gz"), "wb", compresslevel=3) as out:
        out.write(
            dumps(
                {
                    "stops": stops,
                    "service": service,
                    "patterns": patterns,
                    "transfers": transfers,
                    "trip_shapes": trip_shapes,
                    "geometry": geometry,
                }
            )
        )
    print(mode, len(stops), "stops,", len(patterns), "patterns", flush=True)

    # Deduplicate track segments shared by many rail stopping patterns.
    archive.close()
    segments = set()
    lines = defaultdict(list)
    for sid, (vertices, _) in geometry.items():
        coords = [(round(x, 5), round(y, 5)) for x, y in vertices]
        line = shapes[sid] if mode == "metro" else "rail"
        if line == "red":
            # Lines 7 and 9 share trains. Divide only the map at Dahisar East.
            if coords[0][1] < coords[-1][1]:
                coords.reverse()
            junction = tuple(stops["metro:dahisar_east:red"][1:])
            split = coords.index(junction)
            parts = [("9", coords[:split + 1]), ("7", coords[split:])]
        else:
            parts = [(line, coords)]
        for route, path in parts:
            for a, b in zip(path, path[1:]):
                segment = (route, min(a, b), max(a, b))
                if a == b or segment in segments:
                    continue
                segments.add(segment)
                if lines[route] and lines[route][-1][-1] == a:
                    lines[route][-1].append(b)
                else:
                    lines[route].append([a, b])
    return [
        {
            "type": "Feature",
            "properties": {"mode": mode, "line": route},
            "geometry": {"type": "MultiLineString", "coordinates": paths},
        }
        for route, paths in lines.items()
    ]


def prepare():
    DEST.mkdir(exist_ok=True)
    public = ROOT / "public"
    public.mkdir(exist_ok=True)
    features = [feature for mode, file in FEEDS.items() for feature in compile_feed(mode, file)]
    (public / "network.json").write_bytes(
        dumps(
            {
                "type": "FeatureCollection",
                "features": features,
            }
        )
    )


if __name__ == "__main__":
    prepare()
