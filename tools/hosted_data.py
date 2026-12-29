"""Prepare missing Git-ignored files for hosted builds, without local rents."""

from hashlib import sha256
import subprocess

from backend.prepare import DEST, ROOT, prepare
from tools.inspect_feeds import FEEDS, RAW
from tools.map_tiles import cache_tiles, curl

SOURCES = {
    "rail": (
        "TracksideTransport/Mumbai-Suburban-Rail-GTFS/17ab14df93483195f203b79a893edffbb74ba6dc/release/",
        "3299f4b57d48fb401b77fc061b1624465695a5cba3333e5f33360cadfaaa306d",
    ),
    "bus": (
        "croyla/mumbai-gtfs/39053ca1c4315378953ac75ec1382a8649f765d4/",
        "4eb61ca5aa3448ccfaaafc6026844ae26dd1180fca2a8165995089c4b6c558b5",
    ),
    "metro": (
        "reclaimchennai/India_GTFS/47d5d2016c6eb4da7d4f06d26ca33eb87343c559/maharashtra/mumbai/",
        "d7ce43408c8848e1c9c0d6aaac2cd4a3b9ff8881bff2f85c489660a6ba868de1",
    ),
}


def ensure_data():
    required = [ROOT / "public/network.json"]
    required.extend(DEST / f"{mode}.json.gz" for mode in FEEDS)
    if not all(path.is_file() and path.stat().st_size for path in required):
        RAW.mkdir(exist_ok=True, parents=True)
        for mode, name in FEEDS.items():
            prefix, expected = SOURCES[mode]
            path = RAW / name
            if path.exists():
                data = path.read_bytes()
            else:
                url = "https://raw.githubusercontent.com/" + prefix + name
                data = subprocess.check_output(curl + [url])
            if sha256(data).hexdigest() != expected:
                raise ValueError(f"{name} differs from the inspected timetable")
            if not path.exists():
                path.write_bytes(data)
        prepare()
    cache_tiles()


if __name__ == "__main__":
    ensure_data()
