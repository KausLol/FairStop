from datetime import date

from backend.raptor import Network, Trip, fifo_patterns
from backend.transit import describe, duration, on_day, normal_local


def test_restricted_trains_and_sunday_conversion():
    sat, sun = date(2027, 1, 2), date(2027, 1, 3)
    feed = {
        "mode": "rail",
        "service": {str(sat): ["all", "sat"], str(sun): ["all"]},
        "patterns": [
            ["Western line", ["CCG", "BVI"], [
                ["sat", "WR_WESTERN_90705_MON_SAT", "Borivali", [300, 400], None, None],
                ["all", "WR_WESTERN_90737_SUN", "Virar", [450, 520], None, None],
                ["all", "other", "Ladies Special", [530, 620], None, None],
                ["all", "normal", "Borivali", [630, 700], None, None],
            ]],
        ],
    }
    for day, expected in [(sat, ["normal"]), (sun, ["WR_WESTERN_90737_SUN", "normal"])]:
        routes = list(on_day(feed, day, 0, 800, 1))
        assert [t.id for route in routes for t in route.trips] == expected


def test_normal_alternative_matches_board_alight_direction_and_cutoff():
    routes = []
    for name, stops, dep, arr in [
        ("AC local", "AB", 800, 900),
        ("ordinary", "AB", 600, 870),
        ("late", "AB", 680, 901),
        ("reverse", "BA", 690, 820),
        ("wrong stop", "CB", 700, 830),
    ]:
        routes.extend(fifo_patterns("rail", name, tuple(stops), [
            Trip(name, (dep, arr), (dep, arr))
        ]))
    net = Network(routes)
    assert normal_local(net, "A", "B", 900, 590)["trip"] == "ordinary"
    assert not normal_local(net, "A", "B", 900, 610)["fits"]
    assert normal_local(net, "A", "B", 860, 500) is None
    best = net.backwards({"B": 0}, 900, {"rail"}, 0, 0, {})["A"]
    legs = describe({"A": ["A"], "B": ["B"]}, "A", best, 900, 120, net=net)
    assert legs[1]["trip"] == "AC local"
    assert legs[1]["normal"]["leave"] == "00:08"
    assert sum(leg["seconds"] for leg in legs) == 220


def test_walk_direction_buffer_and_trace():
    routes = []
    for a, b, dep, arr, mode in [
        ("A", "B", 100, 300, "bus"),
        ("C", "D", 510, 800, "metro"),
    ]:
        routes.extend(
            fifo_patterns(mode, mode, (a, b), [Trip(mode, (dep, arr), (dep, arr))])
        )
    net = Network(routes)

    def run(wait, modes=("bus", "metro")):
        return net.backwards({"D": 60}, 900, modes, 1, wait, {"C": [("B", 150)]})

    assert "A" not in run(61)
    assert "A" not in run(60, ("metro",))
    journey = run(60)["A"]
    assert journey.latest == 100
    legs = describe({x: [x] for x in "ABCD"}, "A", journey, 900, 50)
    assert sum(x["seconds"] for x in legs) == 850
    assert [x["trip"] for x in legs if x["kind"] == "ride"] == ["bus", "metro"]
    assert duration(400) == 416


def test_window_and_bus_multiplier():
    day = date(2026, 12, 29)
    feed = {
        "mode": "bus",
        "service": {str(day): ["normal"]},
        "patterns": [
            [
                "BEST 1",
                ["A", "B"],
                [
                    ["normal", "a", "B", [300, 400], None, None],
                    ["holiday", "b", "B", [300, 400], None, None],
                    ["normal", "c", "B", [700, 800], None, None],
                ],
            ]
        ],
    }
    (lane,) = on_day(feed, day, 420, 600, 1.3)
    assert [t.arrival for t in lane.trips] == [(300, 430)]


def test_frequency_is_labelled_and_end_exclusive():
    day = date(2026, 12, 29)
    feed = {
        "mode": "metro",
        "service": {str(day): ["normal"]},
        "patterns": [
            [
                "3",
                ["A", "B"],
                [["normal", "m", "B", [300, 400], None, [[300, 900, 300]]]],
            ]
        ],
    }
    (lane,) = on_day(feed, day, 0, 1200, 1)
    assert len(lane.trips) == 2
    assert lane.trips[-1].frequency and lane.trips[-1].id == "m"
