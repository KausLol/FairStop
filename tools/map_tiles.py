"""Cache a small OSM overview for Mumbai. See https://openfreemap.org/."""

import json
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

root = Path(__file__).resolve().parents[1] / "public" / "tiles"
root.mkdir(parents=True, exist_ok=True)
curl = [
    "curl.exe" if os.name == "nt" else "curl",
    "-fsSL",
    "--compressed",
    "--retry",
    "2",
    "--max-time",
    "45",
    "-A",
    "FairStop-Mumbai/0.1",
]


def fetch(xyz, template):
    z, x, y = xyz
    path = root / f"{z}-{x}-{y}.pbf"
    if not path.exists() or not path.stat().st_size:
        url = template.format(z=z, x=x, y=y)
        data = subprocess.check_output(curl + [url])
        if not data or data[:1] != b"\x1a":
            raise ValueError(f"Unexpected tile response for {path.name}")
        path.write_bytes(data)
    return path.stat().st_size


tiles = [
    (z, x, y)
    for z in [9, 10, 11]
    for x in range(1436 >> (11 - z), (1442 >> (11 - z)) + 1)
    for y in range(906 >> (11 - z), (916 >> (11 - z)) + 1)
]


def cache_tiles():
    missing = any(
        not path.exists() or not path.stat().st_size
        for path in (root / f"{z}-{x}-{y}.pbf" for z,x,y in tiles)
    )
    if missing:
        template = json.loads(
            subprocess.check_output(curl + ["https://tiles.openfreemap.org/planet"])
        )["tiles"][0]
        with ThreadPoolExecutor(3) as pool:
            list(pool.map(lambda xyz: fetch(xyz, template), tiles))
    print(len(tiles), "Mumbai map tiles ready", flush=True)


if __name__ == "__main__":
    cache_tiles()
