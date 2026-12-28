from backend.api import Query, search_person
from backend.raptor import Network, Trip, fifo_patterns
from backend.transit import windows


def test_published_service():
    windows_3 = list(windows("l3-down-0-MF-f1", [(21300, 81030, 390)]))
    assert (28800, 39600, 265) in windows_3
    assert list(windows("nm1-up-0-SU-f2", [(27600, 36060, 600)])) == [
        (27900, 36060, 900)
    ]


def test_median_hard_limit_and_scheduled_toggle():
    class StopPair:
        def __init__(self):
            self.stations = {"A": ["Station A", 72.88, 19]}
            self.stops = {**self.stations, "metro:B": ["Office", 72.82, 19]}

        def nearby(self, *args):
            return [("metro:B", 0)]

    p = {
        "name": "Pat",
        "lat": 19,
        "lon": 72.82,
        "arrive": "09:30",
        "days": 3,
        "limit": 12,
        "changes": 0,
        "modes": ["metro"],
    }
    q = Query(people=[p, p], day="2026-12-29", home=0, bhk=2, budget=60000)
    runs = [
        Trip("early", (31800, 32400), (31800, 32400), "Office", "every 15 min"),
        Trip("late", (32600, 33300), (32600, 33300), "Office", "every 15 min"),
    ]
    net = Network(fifo_patterns("metro_frequency", "3", ("A", "metro:B"), runs))

    def search():
        return search_person(StopPair(), net, {"A": []}, q.people[0], q)

    result, reason = search()
    assert not reason
    assert result["A"]["seconds"] == 700 and result["A"]["samples"] == 2
    assert result["A"]["legs"][0]["trip"] == "late"
    q.scheduled_metro_only = True
    assert not search()[0]
    q.scheduled_metro_only = False
    q.people[0].limit = 11
    assert not search()[0]
    q.home = 15
    assert "walk alone" in search()[1]
