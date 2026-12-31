"""Fetches the public surveys of the walk: lidar, aerial photographs, the street map and the census of the trees.

Everything is in meters on a plane round ORIGIN, with x to the east and y to the north.

- Lidar: NOAA and the City of New York, topobathymetric survey of 2017, flown from May to July with the
  leaves out. Public domain.
- Photographs: New York State, spring of 2024, before the leaves were. Public.
- Map: OpenStreetMap contributors, under the Open Database License.
- Trees: census.json, put together by hand from the tree map of the Prospect Park Alliance and the Forestry
  Tree Points of NYC Parks, both as they stood on 30 December 2026: what each tree is, where, and how many
  centimeters thick at the height of a chest. A stump is one that they have down as removed in 2025 or 2026.
"""

import io
import json
import math
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import laspy
import numpy as np
from pyproj import Transformer

HERE = Path(__file__).resolve().parent
CACHE = HERE.parents[1] / "node_modules/.cache/land"
LIDAR = "https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/entwine/geoid18/9306/"
PHOTOS = "https://orthos.its.ny.gov/arcgis/rest/services/wms/{}/MapServer/export?"
MAP = "https://api.openstreetmap.org/api/0.6/map?bbox=-73.9756,40.6594,-73.9676,40.6652"

# On the south shore of the Upper Pool in Prospect Park, Brooklyn
ORIGIN = (40.6624, -73.9714)
RADIUS = 6378137.0
SCALE = math.cos(math.radians(ORIGIN[0]))
# West, east, south and north
AREA = (-300, 260, -290, 260)
PHOTO = (-340, 300, -330, 300)


def mercator(lat, lon):
    return math.radians(lon) * RADIUS, RADIUS * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))


X0, Y0 = mercator(*ORIGIN)


def local(lat, lon):
    x, y = mercator(lat, lon)
    return (x - X0) * SCALE, (y - Y0) * SCALE


def get(url):
    request = Request(url, headers={"User-Agent": "land-survey/1.0"})
    for attempt in range(4):
        try:
            return urlopen(request, timeout=90).read()
        except OSError:
            if attempt == 3:
                raise


def cached(name, make):
    path = CACHE / name
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        path.write_bytes(make())
    return path


def lidar():
    """Columns of x, y, height above the sea, class, return number and number of returns."""
    path = CACHE / "points.npy"
    if path.exists():
        return np.load(path, mmap_mode="r")
    west, east, south, north = AREA
    # It is laid out in the squares of UTM, which lie a little askew to these
    out, back = (Transformer.from_crs(a, b, always_xy=True) for a, b in ((3857, 26918), (26918, 3857)))
    corners = np.array([out.transform(X0 + x / SCALE, Y0 + y / SCALE) for x in (west, east) for y in (south, north)])
    low, high = corners.min(0), corners.max(0)
    bounds = json.loads(get(LIDAR + "ept.json"))["bounds"]
    size = bounds[3] - bounds[0]

    def over(key):
        depth, x, y, _ = map(int, key.split("-"))
        s = size / 2**depth
        a, b = bounds[0] + x * s, bounds[1] + y * s
        return a < high[0] and a + s > low[0] and b < high[1] and b + s > low[1]

    todo, tiles = ["0-0-0-0"], []
    while todo:
        for key, count in json.loads(get(f"{LIDAR}ept-hierarchy/{todo.pop()}.json")).items():
            if over(key):
                (todo if count == -1 else tiles).append(key)

    def load(key):
        p = laspy.read(io.BytesIO(get(f"{LIDAR}ept-data/{key}.laz")))
        x, y = np.array(p.x), np.array(p.y)
        near = (x > low[0]) & (x < high[0]) & (y > low[1]) & (y < high[1])
        x, y = back.transform(x[near], y[near])
        x, y = (np.asarray(x) - X0) * SCALE, (np.asarray(y) - Y0) * SCALE
        inside = (x > west) & (x < east) & (y > south) & (y < north)
        columns = (np.asarray(v)[near][inside] for v in (p.z, p.classification, p.return_number, p.number_of_returns))
        return np.stack([x[inside], y[inside], *columns], 1).astype(np.float32)

    with ThreadPoolExecutor(12) as pool:
        points = np.concatenate(list(pool.map(load, tiles)))
    CACHE.mkdir(parents=True, exist_ok=True)
    np.save(path, points)
    return points


def photo(name):
    """An aerial photograph over PHOTO, a quarter of a meter to a pixel. Of `2024_cir` the first band is the near infrared."""
    west, east, south, north = PHOTO
    query = dict(
        bbox=",".join(map(str, (X0 + west / SCALE, Y0 + south / SCALE, X0 + east / SCALE, Y0 + north / SCALE))),
        bboxSR=3857, imageSR=3857, size=f"{(east - west) * 4},{(north - south) * 4}", format="jpg", f="image")
    return cached(f"{name}.jpg", lambda: get(PHOTOS.format(name) + urlencode(query)))


def ways():
    """Every line and outline on the street map, as its tags and its points."""
    root = ET.parse(cached("map.osm", lambda: get(MAP))).getroot()
    nodes = {n.get("id"): local(float(n.get("lat")), float(n.get("lon"))) for n in root.iter("node")}
    out = []
    for way in root.iter("way"):
        tags = {t.get("k"): t.get("v") for t in way.iter("tag")}
        out.append((int(way.get("id")), tags, [nodes[n.get("ref")] for n in way.iter("nd") if n.get("ref") in nodes]))
    return out


def census():
    """Every tree that has been counted: its kind, how thick its trunk is in centimeters, and where it stands."""
    return json.loads((HERE / "census.json").read_text())
