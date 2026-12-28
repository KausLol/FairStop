from backend.raptor import Network, Trip, fifo_patterns


def line(stops, *runs):
    return list(
        fifo_patterns(
            "rail",
            stops,
            tuple(stops),
            [Trip(name, times, times) for name, times in runs],
        )
    )


def search(routes, changes=1, buffer=60, deadline=1000):
    return Network(routes).backwards({"D": 50}, deadline, {"rail"}, changes, buffer, {})


def test_latest_and_all_origins():
    routes = line(
        "ABD",
        ("early", (100, 300, 700)),
        ("last", (200, 500, 950)),
        ("miss", (300, 600, 951)),
    )
    result = search(routes, changes=0)
    assert {s: path.latest for s, path in result.items()} == {
        "A": 200,
        "B": 500,
        "D": 950,
    }
    assert result["A"].ride.trip.id == "last"


def test_transfer_buffer_and_round_limit():
    routes = line("AB", ("catch", (300, 640)), ("miss", (400, 641)))
    routes += line("BD", ("connect", (700, 910)))
    assert "A" not in search(routes, changes=0)
    assert search(routes)["A"].latest == 300
    assert search(routes, buffer=59)["A"].latest == 400
    assert search(routes)["A"].tail.tail.ride.trip.id == "connect"
    assert "A" not in search(routes, deadline=959)


def test_overtaking_and_direction():
    routes = line("ABD", ("local", (100, 600, 980)), ("fast", (200, 400, 850)))
    routes += line("DC", ("wrong", (300, 800)))
    result = search(routes, deadline=1050)
    assert result["A"].latest == 200 and result["B"].latest == 600
    assert "C" not in result


def test_arrival_and_departure_differ():
    trip = Trip("r", (300, 550, 900), (310, 575, 970))
    routes = list(fifo_patterns("rail", "r", tuple("ABD"), [trip]))
    assert search(routes)["B"].latest == 575
    assert "B" not in Network(routes).backwards({"D": 0}, 1000, {"metro"}, 1, 0, {})
