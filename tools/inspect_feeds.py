"""Read-only inspection of FairStop's three local GTFS archives. Python 3.11+."""

import argparse
import csv
import hashlib
import io
import json
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zipfile import ZipFile


RAW = Path(__file__).resolve().parents[1] / "data" / "raw"
FEEDS = {
    "rail": "mumbai-suburban-rail-gtfs.zip",
    "bus": "gtfs_compat.zip",
    "metro": "metro.zip",
}
DAYS = "monday tuesday wednesday thursday friday saturday sunday".split()
# Columns needed for this audit of the three multi-agency feeds.
COLUMNS = {
    "agency": "agency_id agency_name agency_url agency_timezone",
    "routes": "route_id agency_id route_type",
    "stops": "stop_id stop_name stop_lat stop_lon",
    "trips": "trip_id route_id service_id",
    "calendar": "service_id start_date end_date " + " ".join(DAYS),
    "calendar_dates": "service_id date exception_type",
    "feed_info": "feed_publisher_name feed_publisher_url feed_lang",
    "frequencies": "trip_id start_time end_time headway_secs",
    "transfers": "from_stop_id to_stop_id transfer_type",
    "stop_times": "trip_id stop_id stop_sequence arrival_time departure_time",
}
OPTIONAL = {"calendar_dates", "frequencies", "transfers", "feed_info"}


def rows(archive, name, tables, errors):
    file = name + ".txt"
    if name in OPTIONAL and file not in archive.namelist():
        return
    with archive.open(file) as raw:
        reader = csv.reader(io.TextIOWrapper(raw, encoding="utf-8-sig", newline=""))
        header = next(reader)
        missing = set(COLUMNS[name].split()) - set(header)
        if missing:
            raise ValueError(f"{file} missing columns {sorted(missing)}")
        blanks = Counter()
        count = 0
        for row in reader:
            count += 1
            if len(row) != len(header):
                errors[f"{name}: wrong column count"] += 1
                continue
            record = dict(zip(header, row))
            if "" in row:
                blanks.update(k for k, v in record.items() if not v)
            yield record
        tables[name] = {"rows": count, "columns": header, "blanks": blanks}
        for key in COLUMNS[name].split():
            if blanks[key]:
                errors[f"{name}: empty {key}"] += blanks[key]


def service_days(calendar, exceptions):
    # Expand only calendar dates, never trip instances.
    days = {}
    for row in calendar:
        start, end = (date.fromisoformat(row[k]) for k in ("start_date", "end_date"))
        valid = days.setdefault(row["service_id"], set())
        for offset in range((end - start).days + 1):
            day = start + timedelta(days=offset)
            if row[DAYS[day.weekday()]] == "1":
                valid.add(day)
    for row in exceptions:
        valid = days.setdefault(row["service_id"], set())
        day = date.fromisoformat(row["date"])
        if row["exception_type"] == "1":
            valid.add(day)
        elif row["exception_type"] == "2":
            valid.discard(day)
        else:
            raise ValueError(f"Invalid calendar exception {row}")
    return days


def seconds(value):
    # GTFS service days can extend past 24:00.
    h, m, s = map(int, value.split(":"))
    if h < 0 or not 0 <= m < 60 or not 0 <= s < 60:
        raise ValueError(value)
    return h * 3600 + m * 60 + s


def inspect(archive, day):
    errors, tables = Counter(), {}

    def read(name):
        return rows(archive, name, tables, errors)

    def indexed(name, key):
        result = {}
        for row in read(name):
            if row[key] in result:
                errors[f"{name}: duplicate {key}"] += 1
            result[row[key]] = row
        return result

    feed_info = list(read("feed_info"))
    info = feed_info[0] if feed_info else {}
    agencies = indexed("agency", "agency_id")
    routes = indexed("routes", "route_id")
    stops = indexed("stops", "stop_id")
    trips = indexed("trips", "trip_id")
    days = service_days(read("calendar"), read("calendar_dates"))
    for route in routes.values():
        if route["agency_id"] not in agencies:
            errors["unknown agency"] += 1
        if not (route.get("route_long_name") or route.get("route_short_name")):
            errors["unnamed route"] += 1
    for stop in stops.values():
        if not (-90 <= float(stop["stop_lat"]) <= 90 and -180 <= float(stop["stop_lon"]) <= 180):
            errors["invalid coordinates"] += 1
        if stop.get("parent_station") and stop["parent_station"] not in stops:
            errors["unknown parent station"] += 1
    for transfer in read("transfers"):
        if transfer["from_stop_id"] not in stops or transfer["to_stop_id"] not in stops:
            errors["unknown transfer stop"] += 1

    templates = set()
    exact_times = Counter()
    for freq in read("frequencies"):
        templates.add(freq["trip_id"])
        exact_times[freq.get("exact_times") or "0"] += 1
        if freq["trip_id"] not in trips:
            errors["unknown frequency trip"] += 1
        if int(freq["headway_secs"]) <= 0 or seconds(freq["start_time"]) >= seconds(freq["end_time"]):
            errors["invalid frequency window"] += 1

    # The three snapshots store each trip in sequence order. Keep only the
    # previous event per trip in memory, even for the large bus table.
    last, served = {}, set()
    points, visits = Counter(), Counter()
    for row in read("stop_times"):
        trip, stop = row["trip_id"], row["stop_id"]
        points[row.get("timepoint", "absent")] += 1
        visits[trip] += 1
        served.add(stop)
        if trip not in trips or stop not in stops:
            errors["unknown stop_times reference"] += 1
        try:
            seq = int(row["stop_sequence"])
            arrival = seconds(row["arrival_time"])
            departure = seconds(row["departure_time"])
        except ValueError:
            errors["invalid sequence or time"] += 1
            continue
        prev_seq, prev_departure = last.get(trip, (-1, -1))
        if seq <= prev_seq:
            errors["non-increasing sequence in file order"] += 1
        if not prev_departure <= arrival <= departure:
            errors["time goes backwards"] += 1
        last[trip] = seq, departure

    coverage = set()
    groups = {}
    used_routes, active_routes = set(), set()
    for trip, row in trips.items():
        if visits[trip] < 2:
            errors["trip with fewer than two stop times"] += 1
        route, service = row["route_id"], row["service_id"]
        if route not in routes or service not in days:
            errors["unknown trip route or service"] += 1
            continue
        label = routes[route]["agency_id"] if routes[route]["route_type"] == "3" else route
        stats = groups.setdefault(label, Counter())
        stats["rows"] += 1
        used_routes.add(route)
        coverage.add(service)
        if not days[service]:
            stats["never_active"] += 1
        if trip in templates:
            stats["templates"] += 1
        if day in days[service]:
            active_routes.add(route)
            stats["active_templates" if trip in templates else "active_individual"] += 1

    dates = set().union(*(days[s] for s in coverage))
    with open(archive.filename, "rb") as source:
        digest = hashlib.file_digest(source, "sha256").hexdigest()
    return {
        "sha256": digest,
        "publisher": info,
        "first_service": str(min(dates)) if dates else None,
        "last_service": str(max(dates)) if dates else None,
        "days_with_service": len(dates),
        "stop_types": Counter(s.get("location_type") or "0" for s in stops.values()),
        "stops_in_stop_times": len(served),
        "timepoint": points,
        "exact_times": exact_times,
        "routes_by_agency": Counter(r["agency_id"] for r in routes.values()),
        "routes_without_trips_by_agency": Counter(
            routes[r]["agency_id"] for r in routes.keys() - used_routes
        ),
        "active_routes_by_agency": Counter(routes[r]["agency_id"] for r in active_routes),
        "trips_by_route_or_bus_agency": groups,
        "active_individual": sum(g["active_individual"] for g in groups.values()),
        "active_templates": sum(g["active_templates"] for g in groups.values()),
        "tables": tables,
        "other_files": sorted(set(archive.namelist()) - {k + ".txt" for k in tables}),
        "errors": errors,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    ist = timezone(timedelta(hours=5, minutes=30))
    parser.add_argument("--date", type=date.fromisoformat, default=datetime.now(ist).date())
    parser.add_argument("--json", type=Path, help="Write the detailed audit to this file")
    args = parser.parse_args()
    report = {"service_date_ist": str(args.date)}
    failed = False
    for mode, file in FEEDS.items():
        with ZipFile(RAW / file) as archive:
            result = report[mode] = inspect(archive, args.date)
        tables = result["tables"]
        print(f"{mode}: {result['first_service']} to {result['last_service']}, "
              f"{tables['stops']['rows']:,} stops, {tables['trips']['rows']:,} trip rows, "
              f"{result['active_individual']:,} individual + {result['active_templates']} "
              f"templates on {args.date}, errors: {dict(result['errors'])}", flush=True)
        if result["errors"] or not (result["active_individual"] or result["active_templates"]):
            failed = True
    if args.json:
        args.json.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
