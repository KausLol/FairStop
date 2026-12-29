from collections import Counter
from time import perf_counter

from fastapi.testclient import TestClient

from backend import api
from backend.api import Query, app, label, rank_rows

pins = [(72.869, 19.060), (72.827, 18.995), (72.866, 19.112)]


def example(n=3):
    return {
        "people": [
            {
                "lon": x,
                "lat": y,
                "arrive": "09:30",
                "limit": 75,
                "changes": 2,
                "days": 5,
                "name": f"Person {i + 1}",
                "modes": ["bus", "rail", "metro"],
            }
            for i, (x, y) in enumerate(pins[:n])
        ],
        "day": "2026-12-29",
        "bhk": 2,
        "budget": 70000,
    }


def test_commute_only_checkout(tmp_path, monkeypatch):
    template = api.DATA / "rents.example.csv"
    assert len(template.read_text().splitlines()) == 1
    (tmp_path / template.name).write_bytes(template.read_bytes())
    monkeypatch.setattr(api, "DATA", tmp_path)
    [area] = api.load_rents({"rail:ADH": ("Andheri", 72.85, 19.12)})
    assert area["rents"] == {}
    assert label(area["rents"].get(2), 70000) == "No rent data"


def test_vercel_uses_only_published_rents(tmp_path, monkeypatch):
    header = (api.DATA / "rents.example.csv").read_text().strip()
    monkeypatch.setattr(api, "DATA", tmp_path)
    monkeypatch.setenv("VERCEL", "1")
    stations = {"test": ("Test", 72.85, 19.12)}
    (tmp_path / "rents.example.csv").write_text(header + "\n")
    row = "test,Test,2,1,2,3,https://example.org,2026-12-25,test,low\n"
    (tmp_path / "rents.csv").write_text(header + "\n" + row.replace("Test,", "Private,"))
    assert api.load_rents(stations)[0]["rents"] == {}
    (tmp_path / "rents.public.csv").write_text(header + "\n" + row)
    [area] = api.load_rents(stations)
    assert area["name"] == "Test"
    assert area["rents"][2]["typical"] == 2
    assert 1 not in area["rents"]
    monkeypatch.delenv("VERCEL")
    assert api.load_rents(stations)[0]["name"] == "Private"
    (tmp_path / "rents.csv").unlink()
    assert api.load_rents(stations)[0]["name"] == "Test"


def test_boundaries_and_ranks():
    assert [label({"typical": n}, 100) for n in (100, 115, 116)] == [
        "Within",
        "Stretch",
        "Over",
    ]
    assert label(None, 100) == "No rent data"
    rows = [
        {"worst": w, "weekly": t, "price": p, "rent": bool(p)}
        for w, t, p in [
            (5, 15, 25),
            (1, 20, 40),
            (1, 30, 15),
            (2, 15, 20),
            (9, 14, None),
        ]
    ]
    q = Query(**example())
    rank_rows(rows, q)
    assert rows[0]["price"] == 20 and rows[-1]["price"] == None
    assert next(r for r in rows if r["price"] == 25)["parts"] == [40, 0, 12]
    for mode, expected in [("Fairest", 40), ("Fastest", None), ("Cheapest", 15)]:
        q.rank = mode
        rank_rows(rows, q)
        assert rows[0]["price"] == expected


def test_hosted_catalog_without_lifespan(monkeypatch):
    from api.index import app as hosted

    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setattr(hosted, "state", type(hosted.state)())
    client = TestClient(hosted)
    response = client.get("/api/catalog")
    assert response.status_code == 200
    catalog = response.json()
    assert catalog["areas"] and catalog["stops"]
    assert all(a["station"] in catalog["stops"] for a in catalog["areas"])
    counts = Counter(bhk for area in catalog["areas"] for bhk in area["rents"])
    assert counts == {"1": 7, "2": 11, "3": 1}


def test_three_person():
    with TestClient(app) as client:
        data = example()
        start = perf_counter()
        res = client.post("/rank", json=data)
        print(
            "3 people API including serialization",
            round(perf_counter() - start, 3),
            "seconds",
        )
        assert res.status_code == 200
        results = res.json()["results"]
        print(len(results), "areas", [(r["id"], r["worst"] / 60) for r in results[:6]])
        assert results and all(r["status"] != "Over" for r in results)
        rides = [leg for row in results for j in row["journeys"]
                 for leg in j["legs"] if leg["kind"] == "ride"]
        assert {leg["mode"] for leg in rides} == {"bus", "metro", "rail"}
        for leg in rides:
            points = leg["points"]
            assert len(points) >= 2
            for point, key in [(points[0], "board_id"), (points[-1], "alight_id")]:
                _, lon, lat = app.state.db.stops[leg[key]]
                assert abs(point[0] - lon) < 0.002 and abs(point[1] - lat) < 0.002
            if leg["mode"] == "bus":
                assert len(points) == leg["sequence"][1] - leg["sequence"][0] + 1
        assert any(leg.get("normal") for leg in rides)
        assert all("_AC_" not in leg["normal"]["trip"] for leg in rides if leg.get("normal"))
        for r in results:
            for j in r["journeys"]:
                assert sum(l["seconds"] for l in j["legs"]) == j["seconds"] <= 4500
                assert all(l.get("trip") for l in j["legs"] if l["kind"] == "ride")
        data["people"] = data["people"][:2]
        # Legacy inputs must not change a published price.
        data["quotes"] = {results[0]["id"] + "|2": 100000}
        data["over"] = True
        row = next(
            r
            for r in client.post("/rank", json=data).json()["results"]
            if r["id"] == results[0]["id"]
        )
        assert row["price"] == results[0]["price"] != 100000
        data["day"] = "2020-01-01"
        assert client.post("/rank", json=data).status_code == 422
