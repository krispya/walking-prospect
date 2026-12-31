"""Draws a map of the trails: those that can be walked, from what was built, and the others that the park has.

  .venv/bin/python scripts/trails.py

Run it after scripts/build.py and scripts/pack.ts. Writes references/trails.svg. The woods, the slope and the
trees of the near one are those of the app, and the whole park is from OpenStreetMap.
"""

import json
import sys
from pathlib import Path
from urllib.parse import urlencode

import numpy as np
from scipy import ndimage as nd
from shapely import box, make_valid
from shapely.geometry import LineString, MultiLineString, Polygon
from shapely.ops import linemerge, polygonize, unary_union
from skimage.measure import find_contours

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE / "land"), str(HERE / "flora")]
import survey  # noqa: E402
from grid import BELOW, EAST, NORTH, WEST  # noqa: E402

AROUND = "(40.6475,-73.9830,40.6750,-73.9570)"
WANTED = ('way["highway"~"footway|path|bridleway|steps|pedestrian"]', 'relation["route"~"hiking|foot"]', 'way["natural"~"water|wood"]', 'relation["natural"~"water|wood"]', 'nwr["leisure"="park"]["name"="Prospect Park"]')
PARK = "https://overpass-api.de/api/interpreter?" + urlencode(dict(data="[out:json];(" + "".join(f"{it}{AROUND};" for it in WANTED) + ");out body geom;"))

INK, PALE, PAPER, WOODS, GRASS, WATER, STONE = "#2c3530", "#6f7770", "#f7f4ec", "#c9d9b9", "#e6ecd3", "#b5d0db", "#d9d5ca"
WALK, NEW = "#0b7a68", "#c4571a"
# What the park has: its color here, what to call it, where that goes from the middle of it, and what the way is made of
TRAILS = {
    "Midwood Loop": ("#5f7d1c", "Midwood Loop", (164, -86, "end"), "a quarter paved"),
    "Ravine Loop": ("#7a4aa8", "Ravine Loop", (-64, -46, "end"), "paved, with stairs"),
    "Lullwater Trail": ("#1f66a8", "Lullwater Trail", (46, 18, "start"), "mostly paved"),
    "Peninsula Trail": ("#9a6a12", "Peninsula Trail", (0, 56, "middle"), "half paved"),
    "Golden Stairs Nature Trail": ("#b0305c", "Golden Stairs", (-6, 46, "end"), "earth and stairs"),
}


def shapes(elements, wanted):
    """The areas of a kind on the street map. Some are one line, and others many with holes in them."""
    out = []
    for it in elements:
        if not wanted(it.get("tags", {})):
            continue
        if it["type"] == "way" and len(it["geometry"]) > 3:
            out.append(Polygon([survey.local(p["lat"], p["lon"]) for p in it["geometry"]]))
        elif it["type"] == "relation":
            rings = {role: list(polygonize(unary_union([line_of(m) for m in it["members"] if m.get("geometry") and m["role"] == role]))) for role in ("outer", "inner")}
            out.append(unary_union(rings["outer"]).difference(unary_union(rings["inner"])))
    return unary_union([make_valid(shape) for shape in out])


line_of = lambda it: LineString([survey.local(p["lat"], p["lon"]) for p in it["geometry"]])


class Sheet:
    """Part of the map: so many meters of ground, on so much of the paper."""

    def __init__(self, name, left, top, scale, west, north, wide, deep):
        self.name, self.left, self.top, self.scale, self.west, self.north = name, left, top, scale, west, north
        self.wide, self.deep, self.frame, self.out = wide * scale, deep * scale, box(west, north - deep, west + wide, north), []

    def at(self, x, y):
        return self.left + (x - self.west) * self.scale, self.top + (self.north - y) * self.scale

    def path(self, shape, close, plain, **style):
        """Whatever of a shape is on the sheet, with no more points than show."""
        shape = shape.intersection(self.frame).simplify(plain)
        parts = [part for part in getattr(shape, "geoms", [shape]) if not part.is_empty and part.geom_type in ("Polygon", "LineString")]
        lines = [line.coords for part in parts for line in ([part.exterior, *part.interiors] if part.geom_type == "Polygon" else [part])]
        d = "".join("M" + "L".join("%.1f %.1f" % self.at(*p[:2]) for p in line) + ("Z" if close else "") for line in lines)
        if d:
            self.out.append(f'<path d="{d}" {attributes(style)}/>')

    def fill(self, shape, color, plain=0.4, **style):
        self.path(shape, True, plain, fill=color, fill_rule="evenodd", **style)

    def line(self, shape, color, width, plain=0.4, **style):
        self.path(shape, False, plain, fill="none", stroke=color, stroke_width=width, stroke_linecap="round", stroke_linejoin="round", **style)

    def dot(self, x, y, r, **style):
        a, b = self.at(x, y)
        self.out.append(f'<circle cx="{a:.1f}" cy="{b:.1f}" r="{r}" {attributes(style)}/>')

    def label(self, x, y, text, dx=0, dy=0, **style):
        a, b = self.at(x, y)
        self.out.append(words(a + dx, b + dy, text, **style))

    def scale_bar(self, meters):
        a, b, long = self.left + 18, self.top + self.deep - 18, meters * self.scale
        self.out.append(f'<path d="M{a} {b - 6}V{b}H{a + long:.1f}V{b - 6}" fill="none" stroke="{INK}" stroke-width="1.6"/>' + words(a + long + 9, b, f"{meters} m", size=14))
        a, b = self.left + self.wide - 26, self.top + 24
        self.out.append(f'<path d="M{a} {b}l-7 20l7-5l7 5z" fill="{INK}"/>' + words(a, b + 38, "N", size=14, anchor="middle", weight=600))

    def svg(self):
        size = f'x="{self.left}" y="{self.top}" width="{self.wide:.0f}" height="{self.deep:.0f}"'
        return f'<clipPath id="{self.name}"><rect {size} rx="6"/></clipPath><g clip-path="url(#{self.name})"><rect {size} fill="{PAPER}"/>{"".join(self.out)}</g><rect {size} rx="6" fill="none" stroke="{INK}" stroke-width="1.2"/>'


def attributes(style):
    return " ".join(f'{name.replace("_", "-")}="{value}"' for name, value in style.items())


def words(x, y, text, size=16, color=INK, anchor="start", weight=400, italic=False, halo=True):
    slant = ' font-style="italic"' if italic else ""
    around = f' stroke="{PAPER}" stroke-width="{size * 0.24:.1f}" stroke-linejoin="round" paint-order="stroke"' if halo else ""
    return f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{color}" text-anchor="{anchor}" font-weight="{weight}"{slant}{around}>{text}</text>'


land = json.loads((HERE.parent / "public/assets/land/land.json").read_text())
elements = json.loads(survey.cached("park.json", lambda: survey.get(PARK)).read_text())["elements"]
# The app has south where this has north
flat = lambda points: LineString([(p[0], -p[-1]) for p in points])
walk = flat(land["route"])
trail = land["trails"][0]
loop = flat(trail["path"])
chips = LineString(loop.coords[:149])
back = LineString(loop.coords[148:])
water = shapes(elements, lambda t: t.get("natural") == "water")
park = shapes(elements, lambda t: t.get("leisure") == "park")
footways = MultiLineString([line_of(it) for it in elements if it["type"] == "way" and "highway" in it.get("tags", {})])

# ---- The near one: what has been built
near = Sheet("near", 40, 128, 4.0, -112, 122, 196, 246)
ground = np.fromfile(HERE / "raw/land/ground.bin", "<u2").reshape(-1, EAST - WEST + 1) / 1000 - BELOW
leaves = np.fromfile(HERE / "raw/land/leaves.bin", np.dtype([("p", "<u2", 3), ("rest", "u1", 10)]))["p"]
i, j, high = leaves[:, 0] // 64, leaves[:, 2] // 64, leaves[:, 1] / 256 - BELOW
over = high - ground[j.clip(0, ground.shape[0] - 1), i.clip(0, ground.shape[1] - 1)] > 3.5
crowns = np.zeros(ground.shape)
crowns[j[over], i[over]] = 1
on_map = lambda line: [(WEST + c, NORTH - r) for r, c in line]
woods = unary_union([Polygon(on_map(ring)).buffer(0) for ring in find_contours(nd.gaussian_filter(nd.binary_closing(crowns, iterations=2).astype(float), 1.2), 0.45) if len(ring) > 14 and ring[0].tolist() == ring[-1].tolist()])
near.fill(box(*near.frame.bounds), GRASS)
near.fill(woods, WOODS)
hills = nd.gaussian_filter(ground, 2.2)
for level in np.arange(np.floor(hills.min()), hills.max()):
    for ring in find_contours(hills, level):
        if len(ring) > 24:
            near.line(LineString(on_map(ring)).difference(water), "#8f9a78", 1.3 if level % 5 == 0 else 0.6, 0.5, opacity=0.55)
near.line(footways.difference(unary_union([walk, loop]).buffer(4)), STONE, 11)
for pool in land["pools"]:
    near.fill(Polygon([(x, -z) for x, z in pool["shore"]], [[(x, -z) for x, z in islet] for islet in pool["islets"]]), WATER)
near.line(LineString([(p[0], -p[2]) for p in land["creek"]]), WATER, 9)
for x, z, radius in land["trunks"]:
    near.dot(x, -z, round(1.3 + radius * 4, 1), fill="#7d8f63")
for x, _, z, across, *_ in land["boulders"]:
    if across > 0.9:
        near.dot(x, -z, round(across * 1.7, 1), fill="#a7a49b")
near.line(walk, PAPER, 13)
near.line(loop, PAPER, 12)
near.line(back, NEW, 6, stroke_dasharray="1 10")
near.line(chips, NEW, 6.5)
near.line(walk, WALK, 7.5)
at = lambda line, s: line.interpolate(s).coords[0]
for line, color, marks in ((walk, WALK, ((50, 11, 5), (100, 11, 5), (150, 0, -13))), (loop, NEW, ((50, 11, 5), (100, -14, 23)))):
    for s, dx, dy in marks:
        near.dot(*at(line, s), 4.2, fill=PAPER, stroke=color, stroke_width=2)
        near.label(*at(line, s), f"{s} m", dx, dy, size=13, color=color, weight=600)
for s, text, dx, dy, side in ((0, "Start", 14, 4, "start"), (walk.length, "End, at the fork", -10, 26, "end")):
    near.dot(*at(walk, s), 7, fill=WALK, stroke=PAPER, stroke_width=2.5)
    near.label(*at(walk, s), text, dx, dy, anchor=side, weight=600, color=WALK)
place = dict(size=15, color=PALE, italic=True)
near.label(12, -14, "Upper Pool", anchor="middle", size=20, color="#4a7f95", italic=True)
near.label(*at(walk, 88), "Dog Beach", 16, -8, **place)
near.label(*at(walk, 117), "Where the paths meet", 18, -6, **place)
near.label(*at(walk, 196), "Fallkill Bridge", 22, -12, **place)
near.label(-10, -84, "Falls", 14, 0, **place)
near.label(*at(loop, 86), "Hilltop, %d m up" % round(max(-1e9, *[p[1] for p in [(0, ground[int(NORTH - y), int(x - WEST)]) for x, y in loop.coords]]) - ground[int(NORTH - at(loop, 0)[1]), int(at(loop, 0)[0] - WEST)]), 12, 20, **place)
near.label(-94, -20, "Long", anchor="middle", size=20, color="#71864f", italic=True)
near.label(-94, -20, "Meadow", 0, 24, anchor="middle", size=20, color="#71864f", italic=True)
near.label(*at(walk, 62), "The walk", -16, 0, size=21, color=WALK, weight=700, anchor="end")
near.label(*at(walk, 62), f"{walk.length:.0f} m, paved", -16, 20, size=15, color=WALK, anchor="end")
near.label(-53, -58, "Fallkill Trail", size=21, color=NEW, weight=700, anchor="middle")
near.label(-53, -58, f"{chips.length:.0f} m, woodchips", 0, 20, size=15, color=NEW, anchor="middle")
near.label(*at(back, 44), "Back along", -14, 0, size=15, color=NEW, anchor="end")
near.label(*at(back, 44), f"the meadow, {back.length:.0f} m", -14, 19, size=15, color=NEW, anchor="end")
near.scale_bar(50)

# ---- The whole park: what else there is to build
west, south, east, north = park.buffer(26).bounds
scale = near.deep / (north - south)
wide = Sheet("wide", 40 + near.wide + 28, 128, scale, west, north, east - west, north - south)
wide.fill(park, GRASS, 2)
wide.fill(shapes(elements, lambda t: t.get("natural") == "wood").intersection(park), WOODS, 2)
wide.fill(water.intersection(park), WATER, 1.5)
wide.line(park.boundary, "#9aa58a", 1.4, 2)
wide.line(footways.intersection(park), "#c3bfb2", 1.1, 1.5)
rows = []
for it in elements:
    name = it.get("tags", {}).get("name")
    if it["type"] != "relation" or name not in TRAILS or "route" not in it["tags"]:
        continue
    color, name, (dx, dy, side), made = TRAILS[name]
    line = unary_union([line_of(m) for m in it["members"] if m.get("geometry")])
    line = linemerge(line) if line.geom_type == "MultiLineString" else line
    wide.line(line, PAPER, 6.5, 1)
    wide.line(line, color, 3.4, 1, stroke_dasharray="7 6")
    rows.append((name, color, line.length, made, line.envelope.centroid, dx, dy, side))
for line, color in ((loop, NEW), (walk, WALK)):
    wide.line(line, PAPER, 7, 0.5)
    wide.line(line, color, 4, 0.5)
a, b = wide.at(near.frame.bounds[0], near.frame.bounds[3])
wide.out.append(f'<rect x="{a:.1f}" y="{b:.1f}" width="{near.wide / near.scale * scale:.1f}" height="{near.deep / near.scale * scale:.1f}" fill="none" stroke="{INK}" stroke-width="1.6"/>')
for name, color, long, made, middle, dx, dy, side in rows:
    wide.label(middle.x, middle.y, name, dx, dy, size=17, color=color, weight=700, anchor=side)
    wide.label(middle.x, middle.y, f"{long:.0f} m, {made}", dx, dy + 17, size=13, color=color, anchor=side)
wide.scale_bar(200)

# ---- And what is what
across, deep = wide.left + wide.wide + 40, 128 + near.deep + 84
keys = ((40, WALK, "", "The walk"), (200, NEW, "", "The Fallkill Trail, and the way back"), (564, INK, "7 6", "In the park, but not built yet"))
key = "".join(f'<path d="M{left} {deep - 40}h44" stroke="{color}" stroke-width="6" stroke-linecap="round" {f"""stroke-dasharray="{dash}" """ if dash else ""}/>' + words(left + 56, deep - 35, text, halo=False) for left, color, dash, text in keys)
head = words(40, 62, "The trails of Prospect Park, and what is built of them", size=32, weight=700, halo=False)
head += words(40, 98, "What can be walked so far", size=18, color=PALE, halo=False) + words(wide.left, 98, "The whole park, with that part of it marked", size=18, color=PALE, halo=False)
foot = words(across - 40, deep - 35, "Map data © OpenStreetMap contributors. Slope and trees: NOAA lidar, 2017", size=13, color=PALE, anchor="end", halo=False)
svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {across:.0f} {deep:.0f}" font-family="Avenir Next, Avenir, Segoe UI, Helvetica, sans-serif"><rect width="100%" height="100%" fill="#fffdf8"/>{head}{near.svg()}{wide.svg()}{key}{foot}</svg>'
(HERE.parent / "references/trails.svg").write_text(svg)
print(f"references/trails.svg: {len(svg) // 1024} KB, {across:.0f} by {deep:.0f}")
for name, _, long, *_ in rows:
    print(f"{name}: {long:.0f} m")
