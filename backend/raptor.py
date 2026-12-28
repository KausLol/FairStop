"""Reverse RAPTOR. Times are seconds after the start of a local service day."""

from bisect import bisect_right
from collections import defaultdict
from dataclasses import dataclass
from typing import NamedTuple


class Trip(NamedTuple):
    id: str
    arrival: tuple[int, ...]
    departure: tuple[int, ...]
    headsign: str = ""
    frequency: str = ""


@dataclass(slots=True)
class Pattern:
    mode: str
    line: str
    stops: tuple[str, ...]
    trips: list[Trip]
    arrivals: list[tuple[int, ...]]


class Ride(NamedTuple):
    route: Pattern
    trip: Trip
    start: int
    end: int


class Path(NamedTuple):
    latest: int
    walk: int = 0
    ride: Ride | None = None
    tail: "Path | None" = None


def fifo_patterns(mode, line, stops, trips):
    """Keep overtaking trips in distinct scans so later always means no worse."""
    lanes = []
    for trip in sorted(trips, key=lambda x: x.departure[0]):
        for lane in lanes:
            last = lane[-1]
            if all(a <= b for a, b in zip(last.arrival, trip.arrival)) and all(
                a <= b for a, b in zip(last.departure, trip.departure)
            ):
                lane.append(trip)
                break
        else:
            lanes.append([trip])
    for lane in lanes:
        yield Pattern(mode, line, stops, lane, list(zip(*(t.arrival for t in lane))))


class Network:
    def __init__(self, patterns):
        self.routes = list(patterns)
        self.at = defaultdict(list)
        for i, route in enumerate(self.routes):
            for j, stop in enumerate(route.stops):
                if j:
                    self.at[stop].append((i, j))

    def backwards(
        self, egress, deadline, modes, changes, buffer, transfers, earliest=0
    ):
        """One search to every origin. transfers[B] contains (A, seconds A -> B)."""
        # Ready labels are deadlines for alighting. Origin labels need no buffer.
        best = {s: Path(deadline - walk, walk) for s, walk in egress.items()}
        ready = best.copy()
        marked = ready.keys()
        for rnd in range(changes + 1):
            scans = {}
            for stop in marked:
                for i, pos in self.at.get(stop, ()):
                    if self.routes[i].mode in modes and pos > scans.get(i, -1):
                        scans[i] = pos
            improved = {}
            for i, pos in scans.items():
                route = self.routes[i]
                selected = -1
                end, tail = pos, None
                for j in range(pos, -1, -1):
                    s = route.stops[j]
                    if selected >= 0:
                        trip = route.trips[selected]
                        dep = trip.departure[j]
                        if dep >= earliest and (s not in best or dep > best[s].latest):
                            ride = Ride(route, trip, j, end)
                            best[s] = improved[s] = Path(dep, 0, ride, tail)
                    if j and s in ready:
                        idx = bisect_right(route.arrivals[j], ready[s].latest) - 1
                        if idx > selected:
                            selected, end, tail = idx, j, ready[s]
            if rnd == changes or not improved:
                break
            marked = set()
            for s, path in improved.items():
                for origin, walk in ((s, 0), *transfers.get(s, ())):
                    t = path.latest - buffer - walk
                    if t >= earliest and (
                        origin not in ready or t > ready[origin].latest
                    ):
                        ready[origin] = Path(t, walk, None, path)
                        marked.add(origin)
        return best
