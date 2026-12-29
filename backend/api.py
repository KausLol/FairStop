import csv
import os
from collections import defaultdict
from contextlib import asynccontextmanager
from datetime import date, datetime, time, timedelta, timezone
from threading import Lock
from typing import Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, model_validator

from .raptor import Path
from .transit import DATA, Transit, clock, describe

IST = timezone(timedelta(hours=5, minutes=30))


class Person(BaseModel):
    name: str = Field(min_length=1, max_length=50)
    lon: float = Field(ge=72, le=74)
    lat: float = Field(ge=18, le=21)
    arrive: time
    days: int = Field(ge=1, le=7)
    limit: int = Field(ge=5, le=240)
    changes: int = Field(ge=0, le=4)
    modes: set[Literal["rail", "metro", "bus", "walk"]] = Field(min_length=1)

    @property
    def seconds(self):
        return self.arrive.hour * 3600 + self.arrive.minute * 60


class Query(BaseModel):
    people: list[Person] = Field(min_length=2, max_length=4)
    day: date
    bhk: int = Field(ge=1, le=3)
    budget: int = Field(gt=0, le=10000000)
    rank: Literal["Balanced", "Fairest", "Fastest", "Cheapest"] = "Balanced"
    weights: list[int] = Field(default=[40, 30, 30], min_length=3, max_length=3)
    over: bool = False
    home: int = Field(default=8, ge=0, le=60)
    buffer: int = Field(default=3, ge=0, le=30)
    radius: int = Field(default=400, ge=0, le=1000)
    multiplier: float = Field(default=1.3, ge=1, le=2.5)
    scheduled_metro_only: bool = False


    @model_validator(mode="after")
    def check(self):
        if min(self.weights) < 0 or max(self.weights) > 100 or not sum(self.weights):
            raise ValueError("Choose at least one non-zero weight.")
        return self


def load_rents(stations):
    rows = defaultdict(dict)
    # The catalogue is public. Never read a local working copy on Vercel.
    rent_file = DATA / "rents.public.csv"
    if not os.getenv("VERCEL") and (DATA / "rents.csv").is_file():
        rent_file = DATA / "rents.csv"
    if not rent_file.is_file():
        rent_file = DATA / "rents.example.csv"
    with rent_file.open(encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            sid, locality, bhk = r["station_id"], r["locality"], int(r["bhk"])
            assert sid in stations and bhk not in rows[sid, locality]
            low, typical, high = [
                int(r["rent_" + k]) for k in ("low", "typical", "high")
            ]
            assert 0 < low <= typical <= high
            rows[sid, locality][bhk] = {
                "low": low,
                "typical": typical,
                "high": high,
                "source": r["source_url"],
                "date": r["source_date"],
                "confidence": r["confidence"],
                "type": r["listing_type"],
            }
    areas = []
    for sid, (name, x, y) in stations.items():
        names = [locality for key, locality in rows if key == sid] or [name]
        for locality in names:
            areas.append(
                {
                    "id": sid + "|" + locality,
                    "station": sid,
                    "name": locality,
                    "lon": x,
                    "lat": y,
                    "rents": rows.get((sid, locality), {}),
                }
            )
    return areas


def label(rent, budget):
    if not rent:
        return "No rent data"
    value = rent["typical"]
    if value <= budget:
        return "Within"
    return "Stretch" if 100 * value <= 115 * budget else "Over"


def rank_rows(rows, q):
    priced = [r for r in rows if r["rent"]]
    weights = [w / sum(q.weights) for w in q.weights]
    for r in priced:
        r["parts"] = []
    for key, w in zip(("worst", "weekly", "price"), weights):
        if not priced:
            break
        lo, hi = min(r[key] for r in priced), max(r[key] for r in priced)
        for r in priced:
            r["parts"].append(100 * w * (r[key] - lo) / (hi - lo or 1))
            r["score"] = sum(r["parts"])

    def order(r):
        fair = (r["worst"], r["weekly"])
        if q.rank == "Fastest":
            return fair[::-1]
        if q.rank == "Fairest":
            return fair
        metric = "price" if q.rank == "Cheapest" else "score"
        return (r[metric] if r["rent"] else float("inf"), *fair)

    rows.sort(key=order)


def search_person(db, net, walks, p, q):
    if q.home > p.limit:
        return (
            {},
            f"The {q.home} min assumed walk alone exceeds {p.name}’s {p.limit} min limit.",
        )
    end_walk = dict(db.nearby(p.lon, p.lat, 1000))
    if not end_walk:
        return (
            {},
            f"No stop within 1 km of {p.name}’s pin. Move the pin closer to a stop.",
        )
    home = q.home * 60
    if min(end_walk.values()) + home > p.limit * 60:
        return (
            {},
            f"The home and destination walks alone exceed {p.name}’s {p.limit} min limit.",
        )
    if not any(s in db.stations or s.split(":")[0] in p.modes for s in end_walk):
        return (
            {},
            f"No station or allowed transport stop is within 1 km of {p.name}’s destination. Change modes or adjust the pin.",
        )
    modes = set(p.modes)
    if "metro" in modes and not q.scheduled_metro_only:
        modes.add("metro_frequency")
    samples = defaultdict(list)
    for delta in (1800, 900, 0):
        deadline = p.seconds - delta
        paths = net.backwards(
            end_walk,
            deadline,
            modes,
            p.changes,
            q.buffer * 60,
            walks,
            deadline - (p.limit * 60 - home),
        )
        for sid in db.stations:
            best = paths.get(sid)
            for near, walk in walks[sid]:
                alt = paths.get(near)
                if alt and alt.ride and (not best or alt.latest - walk > best.latest):
                    best = Path(alt.latest - walk, walk, None, alt)
            if best:
                cost = deadline - best.latest + home
                if cost <= p.limit * 60:
                    samples[sid].append((cost, deadline, best))
    result = {}
    for sid, options in samples.items():
        # A failed sample has infinite cost. At least two must fit.
        if len(options) >= 2:
            cost, deadline, path = sorted(options, key=lambda x: x[:2])[1]
            result[sid] = {
                "seconds": cost,
                "deadline": clock(deadline),
                "samples": len(options),
                "legs": describe(
                    db.stops, sid, path, deadline, home, net=net,
                    geometry=getattr(db, "ride_points", None),
                    earliest=deadline - p.limit * 60 + home,
                ),
            }
    return result, (
        ""
        if result
        else f"No station fits {p.name}’s {p.limit} min limit with {p.changes} transfers and the selected modes. Relax a limit or move the pin."
    )


def run(db, areas, q):
    if q.day.isoformat() not in db.dates:
        raise HTTPException(
            422, f"Choose a date between {db.dates[0]} and {db.dates[-1]}."
        )
    end = 43200 if max(p.seconds for p in q.people) <= 43200 else 86400
    start = -18000 if min(p.seconds for p in q.people) < 18000 else 0
    net = db.network(q.day, start, end, q.multiplier)
    walks = db.walks(q.radius)
    people = []
    shared = set(db.stations)
    for p in q.people:
        opts, problem = search_person(db, net, walks, p, q)
        if problem:
            return {"results": [], "reason": problem, "hidden": 0}
        shared.intersection_update(opts)
        people.append(opts)
    rows = []
    hidden = 0
    for area in areas:
        sid = area["station"]
        if sid not in shared:
            continue
        rent = area["rents"].get(q.bhk)
        status = label(rent, q.budget)
        if status == "Over" and not q.over:
            hidden += 1
            continue
        journeys = [options[sid] for options in people]
        rows.append(
            {
                "id": area["id"],
                "journeys": journeys,
                "rent": rent,
                "status": status,
                "price": rent["typical"] if rent else None,
                "worst": max(j["seconds"] for j in journeys),
                "weekly": sum(
                    p.days * j["seconds"] for p, j in zip(q.people, journeys)
                ),
            }
        )
    rank_rows(rows, q)
    reason = ""
    if not rows:
        if hidden:
            reason = f"All {hidden} matching areas are over budget. Show over-budget areas or raise your budget."
        else:
            counts = ", ".join(
                f"{p.name} has {len(opts)}" for p, opts in zip(q.people, people)
            )
            reason = f"No common station. {counts} within their limits. Try more minutes, transfers or modes."
    return {"results": rows, "hidden": hidden, "reason": reason}


_startup = Lock()


def ensure_ready():
    # Some function hosts dispatch HTTP requests without an ASGI lifespan event.
    with _startup:
        if not hasattr(app.state, "db"):
            db = Transit()
            app.state.areas = load_rents(db.stations)
            db.warm(datetime.now(IST).date())
            app.state.db = db
    return app.state.db


@asynccontextmanager
async def lifespan(app):
    ensure_ready()
    yield


app = FastAPI(title="FairStop", lifespan=lifespan)


@app.get("/catalog")
def catalog():
    db = ensure_ready()
    return {
        "areas": app.state.areas,
        "start": db.dates[0],
        "end": db.dates[-1],
        "today": datetime.now(IST).date(),
        "stops": db.stops,
    }


@app.post("/rank")
def rank(query: Query):
    return run(ensure_ready(), app.state.areas, query)
