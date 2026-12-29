"""Calendar selection, route indexing, spatial search and walking links."""

import gzip
import math
import re
from bisect import bisect_right
from collections import defaultdict
from datetime import timedelta
from functools import lru_cache
from pathlib import Path

import orjson

from .raptor import Network, Trip, fifo_patterns

DATA = Path(__file__).resolve().parents[1] / "data"
DAY = 86400

# The pinned local train feed encodes the train number in trip_id but has no
# reservation field. Sources and the Sunday service distinction are in README.
LADIES_SPECIAL = {
    "WR_WESTERN": {"90172", "90200", "90274", "90282", "90342", "90350",
                   "90705", "90737", "90777", "90829"},
    "CR_CENTRAL": {"97032", "97143"},
    "CR_HARBOUR": {"98046", "98193"},
}


def restricted(tid, line, head, service_day):
    if re.search(r"\b(?:ladies|women)(?:['’]s)?[ -]+(?:special|only)\b",
                 " ".join((tid, line, head)).replace("_", " "), re.I):
        return True
    match = re.match(r"^(WR_WESTERN|CR_CENTRAL|CR_HARBOUR)_(\d+)_", tid)
    return bool(match and service_day.weekday() != 6
                and match[2] in LADIES_SPECIAL[match[1]])


def normal_local(net, board, alight, latest, earliest, access=None):
    """Latest ordinary train serving the same two stops before the onward cutoff."""
    best = None
    for i, b in net.at.get(alight, ()):
        route = net.routes[i]
        if (
            route.mode != "rail"
            or "AC local" in route.line
            or board not in route.stops[:b]
        ):
            continue
        a = route.stops.index(board)
        k = bisect_right(route.arrivals[b], latest) - 1
        if k < 0:
            continue
        train = route.trips[k]
        dep = train.departure[a]
        if best is None or dep > best[0]:
            best = dep, train.arrival[b], train.id, route.line, train.headsign
    if best is None:
        return None
    dep, arr, tid, line, head = best
    option = dict(
        start=clock(dep), end=clock(arr), trip=tid, label=line,
        towards=head, fits=dep >= earliest,
    )
    if access is not None:
        option["leave"] = clock(dep - access)
    return option


def duration(metres):
    return math.ceil(metres * 1.3 / 1.25)


def clock(t):
    return f"{t // 3600 % 24:02}:{t // 60 % 60:02}"


def windows(tid, freq):
    """Overlay published intervals. Preserve the GTFS ID of every template."""
    for lo, hi, step in freq:
        if tid.startswith("l3-") and "-MF-" in tid:
            # No precise peak boundaries in the announcement. These two
            # assumed peak periods match the commuting windows in the UI.
            for a, b, gap in [
                (0, 8, step),
                (8, 11, 265),
                (11, 17, step),
                (17, 20, 265),
                (20, 24, step),
            ]:
                if max(lo, a * 3600) < min(hi, b * 3600):
                    yield max(lo, a * 3600), min(hi, b * 3600), gap
        elif tid.startswith("nm1-") and "-SU-" in tid:
            # Keep the 15-minute grid aligned to the 06:00 first departure.
            yield ((lo + 899) // 900) * 900, hi, 900
        else:
            yield lo, hi, step


def on_day(feed, day, start, end, factor):
    """Yield FIFO lanes only for active trips overlapping this service window."""
    mode = feed["mode"]
    services = [
        (set(feed["service"].get(str(day + timedelta(days=n)), ())), n * DAY)
        for n in (-1, 0)
    ]
    for line, stops, runs in feed["patterns"]:
        trips = []
        frequency_trips = []
        for sid, tid, head, arr, dep, freq in runs:
            for active, offset in services:
                if sid not in active:
                    continue
                if mode == "rail" and restricted(tid, line, head, day + timedelta(seconds=offset)):
                    continue
                if freq:
                    for lo, hi, step in windows(tid, freq):
                        # An anchored grid estimates service, never a train number.
                        mins, secs = divmod(step, 60)
                        desc = f"{clock(lo)}–{clock(hi)}, every {mins} min"
                        if secs:
                            desc += f" {secs} s"
                        for origin in range(lo, hi, step):
                            shift = origin - arr[0] + offset
                            if origin + offset > end or arr[-1] + shift < start:
                                continue
                            times = tuple(t + shift for t in arr)
                            frequency_trips.append(Trip(tid, times, times, head, desc))
                else:
                    base = arr[0]
                    if (
                        base + offset > end
                        or base + offset + (arr[-1] - base) * factor < start
                    ):
                        continue

                    def shifted(values, base=base, offset=offset):
                        if factor == 1 and offset == 0:
                            return tuple(values)
                        return tuple(
                            base + offset + round((t - base) * factor) for t in values
                        )

                    times = shifted(arr)
                    trips.append(Trip(tid, times, shifted(dep) if dep else times, head))
        if trips:
            yield from fifo_patterns(mode, line, tuple(stops), trips)
        if frequency_trips:
            yield from fifo_patterns(
                "metro_frequency", line, tuple(stops), frequency_trips
            )


class Transit:
    def __init__(self):
        self.stops, self.feeds, self.required = {}, {}, {}
        self.grid = defaultdict(list)
        for mode in ("rail", "metro", "bus"):
            with gzip.open(DATA / "compiled" / (mode + ".json.gz")) as file:
                feed = self.feeds[mode] = orjson.loads(file.read())
            feed["mode"] = mode
            self.stops.update(feed["stops"])
            for a, b, minimum in feed["transfers"]:
                self.required[a, b] = minimum
        self.dates = sorted(
            set.intersection(*(set(f["service"]) for f in self.feeds.values()))
        )
        for key, (_, x, y) in self.stops.items():
            self.grid[int(x * 200), int(y * 200)].append(key)
        self.stations = {
            k: v for k, v in self.stops.items() if not k.startswith("bus:")
        }

    def nearby(self, x, y, radius):
        # Local tangent plane at the query latitude. Grid cells are ~525 m.
        sx = math.cos(math.radians(y)) * 111195
        delta = math.ceil(radius / 500)
        for i in range(int(x * 200) - delta, int(x * 200) + delta + 1):
            for j in range(int(y * 200) - delta, int(y * 200) + delta + 1):
                for k in self.grid.get((i, j), ()):
                    _, lon, lat = self.stops[k]
                    m = math.hypot((lon - x) * sx, (lat - y) * 111195)
                    if m <= radius:
                        yield k, duration(m)

    @lru_cache(maxsize=2)  # noqa: B019 - one Transit instance per API process
    def walks(self, radius):
        links = {}
        for k, (_, x, y) in self.stops.items():
            links[k] = {s: w for s, w in self.nearby(x, y, radius) if s != k}
        for (a, b), minimum in self.required.items():
            links[b][a] = max(links[b].get(a, 0), minimum)
        return {k: tuple(v.items()) for k, v in links.items()}

    @lru_cache(maxsize=2)  # noqa: B019 - one Transit instance per API process
    def network(self, day, start, end, multiplier):
        return Network(
            pattern
            for mode, feed in self.feeds.items()
            for pattern in on_day(
                feed, day, start, end, multiplier if mode == "bus" else 1
            )
        )

    def warm(self, day):
        self.walks(400)
        self.network(day, 0, 43200, 1.3)

    def ride_points(self, ride):
        route, trip, a, b = ride
        if route.mode == "bus":
            return [self.stops[s][1:] for s in route.stops[a:b + 1]]
        feed = self.feeds["metro" if trip.frequency else route.mode]
        points, offsets = feed["geometry"][feed["trip_shapes"][trip.id]]
        return points[offsets[a]:offsets[b] + 1]


def describe(stops, origin, path, deadline, home, *, net=None, geometry=None, earliest=0):
    """Render the same backpointers used for ranking, with all time gaps accounted for."""
    out = []

    def leg(kind, label, start, end, **details):
        if end > start or kind == "ride":
            out.append(
                dict(
                    kind=kind,
                    label=label,
                    start=clock(start),
                    end=clock(end),
                    seconds=end - start,
                    **details,
                )
            )

    leg("walk", "Home to " + stops[origin][0], path.latest - home, path.latest)
    t = path.latest
    ready = earliest
    boarded = False
    home_departure = path.latest - home
    while path:
        if path.ride:
            route, trip, a, b = path.ride
            t1, t2 = trip.departure[a], trip.arrival[b]
            leg("wait", "Wait or change platforms", t, t1)
            origin = route.stops[b]
            extra = {}
            if geometry:
                extra["points"] = geometry(path.ride)
            if net and route.mode == "rail" and "AC local" in route.line:
                extra["normal"] = normal_local(
                    net, route.stops[a], origin, path.tail.latest, ready,
                    access=None if boarded else t1 - home_departure,
                )
            leg(
                "ride",
                route.line,
                t1,
                t2,
                mode="metro" if trip.frequency else route.mode,
                trip=trip.id,
                frequency=trip.frequency,
                towards=trip.headsign,
                board=stops[route.stops[a]][0],
                alight=stops[origin][0],
                board_id=route.stops[a],
                alight_id=origin,
                sequence=[a + 1, b + 1],
                **extra,
            )
            t = t2
            boarded = True
        elif path.tail:
            # Include the transfer buffer even when no platform walk is needed.
            ready = (t if boarded else ready) + path.tail.latest - path.latest
            next_ride = path.tail.ride
            target = next_ride.route.stops[next_ride.start]
            leg("transfer", "Walk to " + stops[target][0], t, t + path.walk)
            t += path.walk
            # Account for same-platform changes even if no walk is needed.
            if not path.walk:
                leg("transfer", "Change at " + stops[target][0], t, path.tail.latest)
                t = path.tail.latest
        else:
            leg("walk", "Walk to destination", t, t + path.walk)
            t += path.walk
            leg("wait", "Early arrival", t, deadline)
        path = path.tail
    return out
