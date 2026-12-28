"""Cache a small OSM overview for Mumbai. See https://openfreemap.org/."""

import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

root = Path(__file__).resolve().parents[1] / "public" / "tiles"
root.mkdir(parents=True, exist_ok=True)
curl = [
    "curl.exe",
    "-fsSL",
    "--compressed",
    "--retry",
    "2",
    "-A",
    "FairStop-Mumbai/0.1",
]
template = json.loads(
    subprocess.check_output(curl + ["https://tiles.openfreemap.org/planet"])
)["tiles"][0]
print(template, flush=True)


def fetch(xyz):
    z, x, y = xyz
    path = root / f"{z}-{x}-{y}.pbf"
    if not path.exists():
        url = template.format(z=z, x=x, y=y)
        data = subprocess.check_output(curl + [url])
        path.write_bytes(data)
    return path.stat().st_size


tiles = [
    (z, x, y)
    for z in [9, 10, 11]
    for x in range(1436 >> (11 - z), (1442 >> (11 - z)) + 1)
    for y in range(906 >> (11 - z), (916 >> (11 - z)) + 1)
]
with ThreadPoolExecutor(3) as pool:
    print(len(tiles), "tiles,", sum(pool.map(fetch, tiles)), "bytes")
