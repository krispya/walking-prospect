"""Builds the walk from the surveys: the ground, what covers it, the water, and every tree and fence.

Usage, from any folder:
  python3 -m venv .venv && .venv/bin/pip install numpy scipy pillow scikit-image shapely pyproj "laspy[lazrs]"
  .venv/bin/python scripts/build.py [map.png]
Writes public/assets/land and scripts/raw/land. After it run scripts/pack.ts, which packs the second
into the first, for src/land/load.ts, src/flora/load.ts and src/frontends/webgpu/maps.ts to read.

What is built and laid is in scripts/land, and what grows on that in scripts/flora.
"""

import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from shapely import STRtree, contains_xy, prepare
from shapely import points as points_at
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import substring, unary_union

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE / "land"), str(HERE / "flora")]
import survey  # noqa: E402
import upper_pool as place  # noqa: E402
from grid import BASE, BELOW, BLOCK, CELL, COLS, EAST, NORTH, ROWS, SOUTH, WEST, Land, cells, drawn  # noqa: E402
from planting import plant  # noqa: E402
from records import trunks, write_leaves, write_limbs  # noqa: E402

OUT = HERE.parent / "public/assets/land"
OUT.mkdir(parents=True, exist_ok=True)
# What scripts/pack.ts packs for the app
RAW = HERE / "raw/land"
RAW.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(7)


def curve(points, step):
    """Rounds the corners off a line and spaces it evenly."""
    p = np.array(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for t in np.linspace(0, 1, 24, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    out = np.array(out + [p[-2]])
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(out[:, :2], axis=0).T))]
    at = np.arange(0, s[-1], step)
    return np.stack([np.interp(at, s, out[:, k]) for k in range(out.shape[1])], 1)


def middles():
    """Where the middle of every square is."""
    yy, xx = np.mgrid[0:ROWS, 0:COLS]
    return WEST + (xx + 0.5) * CELL, NORTH - (yy + 0.5) * CELL


def how_far(points):
    """How far every square is from a line of points."""
    on = np.zeros((ROWS, COLS), bool)
    on[cells(*np.asarray(points).T)] = True
    return nd.distance_transform_edt(~on) * CELL


ways = survey.ways()
route = curve(place.ROUTE, 1.0)
# The trail from where it leaves the walk, and on from the end of it to the walk again, which makes a loop of it
climb = next(p for number, _, p in ways if number == place.FALLKILL_TRAIL)
walk = LineString(route)
leaves_at, joins_at = (walk.project(Point(p)) for p in (climb[0], place.MEADOW_PATH[-1]))
end = walk.interpolate(joins_at + 4)
loop = curve([walk.interpolate(leaves_at).coords[0], *climb[1:-1], *place.MEADOW_PATH, end.coords[0]], 1.0)
joins_at = walk.project(Point(loop[-1]))
chips = LineString(loop[:round(LineString(loop).project(Point(climb[-1])))])
print(f"The walk is {len(route)} m, and the trail {len(loop)} m, {chips.length:.0f} of them on woodchips. It leaves the walk at {leaves_at:.0f} m and is back on it at {joins_at:.0f} m")
from_walk, from_trail = how_far(route), how_far(loop)
from_route = np.minimum(from_walk, from_trail)

# ---- The ground, as it was measured

points = np.asarray(survey.lidar())
# What was struck in the air or under it by mistake is class 7
points = points[points[:, 3] != 7]
x, y, z, kind = points[:, :4].T
row, col = cells(x, y)
flat = row * COLS + col
bare = np.isin(kind, (2, 9, 10))
count = np.bincount(flat[bare], minlength=ROWS * COLS)
ground = np.where(count, np.bincount(flat[bare], z[bare], ROWS * COLS) / np.maximum(count, 1), np.nan).reshape(ROWS, COLS)
hidden = np.isnan(ground)
ground = ground[tuple(nd.distance_transform_edt(hidden, return_distances=False, return_indices=True))]
ground = np.where(hidden, nd.gaussian_filter(ground, 3), nd.gaussian_filter(ground, 0.8))
measured = ground.copy()

# ---- What is laid on it

bridge = LineString(place.BRIDGE).buffer(place.BRIDGE_WIDTH / 2, cap_style="flat")
HALVES = {"pedestrian": 4.6, "footway": place.HALF_WIDE, "service": 1.9, "bridleway": 1.8, "path": 0.8, "steps": 1.4}
asphalt, trails = [place.JUNCTION, place.FORK], []
for number, t, p in ways:
    way = t.get("highway")
    if way not in HALVES or len(p) < 2 or t.get("bridge") or number in (1562235040, 1446184618):
        continue
    line = LineString(p)
    near_walk = line.distance(walk) < 3
    half = place.HALF_SHORE if near_walk and way == "footway" else HALVES[way]
    if t.get("surface") in ("woodchips", "dirt", "mud", "gravel", "fine_gravel", "grass"):
        trails.append(chips.buffer(place.CHIPS_HALF) if number == place.FALLKILL_TRAIL else LineString(curve(p, 1.0)).buffer(place.CHIPS_HALF if t.get("surface") == "woodchips" else half) if len(p) > 2 else line.buffer(half))
    else:
        asphalt.append((LineString(curve(p, 1.0)) if len(p) > 2 else line).difference(place.TRACED).buffer(half))
# The walk itself is where the photograph has it, from where the tracing ends to the fork
shore = LineString([p for p in route if p[0] > -27 and p[1] < 0])
asphalt.append(shore.buffer(place.HALF_SHORE))
slabs = place.BEACH
asphalt = unary_union(asphalt).difference(bridge.buffer(-0.3)).buffer(0.4).buffer(-0.4)
trails = unary_union([*trails, *place.WORN]).difference(unary_union([asphalt, slabs]))
slabs = slabs.difference(asphalt)
paved = unary_union([asphalt, slabs, bridge])
prepare(paved)
road, slab, trail = drawn([asphalt]), drawn([slabs]), drawn([trails])
worn = drawn(place.WORN)

# ---- The water. The lidar has the top of it, so the bed under that is made: a shelf of mud, and then deep

islet = Polygon(next(p for number, _, p in ways if number == place.ISLET))
lower = next(Polygon(p).buffer(0) for _, t, p in ways if t.get("name") == "Lower Pool").difference(place.LOWER_BANK)
pools = unary_union([place.POOL.difference(islet), lower.difference(place.POOL.buffer(0.5))])
in_pool = drawn([pools])
from_shore = nd.gaussian_filter(nd.distance_transform_edt(in_pool) - nd.distance_transform_edt(~in_pool), 0.8) * CELL
depth = place.DEEP * (from_shore / place.SHELF).clip(0, 1) ** 0.75 + 0.03
bank = np.maximum(ground, place.POOL_LEVEL + 0.05 + 0.10 * (-from_shore).clip(0, 4))
ground = np.where(in_pool, place.POOL_LEVEL - depth, np.where(from_shore > -4, bank, ground))
# The slabs of the beach go down into it
at_x, at_y = middles()
near_beach = drawn([place.BEACH.buffer(1.5)])
rim = LineString(place.BEACH_EDGE)
rr, cc = np.nonzero(near_beach)
spots = points_at(at_x[rr, cc], at_y[rr, cc])
out = np.array([rim.distance(p) for p in spots]) * np.where(contains_xy(Polygon([*place.BEACH_EDGE, (-30, 6.6), (-30, 25.4)]), at_x[rr, cc], at_y[rr, cc]), 1, -1)
sloped = np.where(out > 0, place.POOL_LEVEL - place.BEACH_DEEP * (out / place.BEACH_RUN).clip(0, 1.6), np.minimum(np.maximum(measured[rr, cc], place.POOL_LEVEL - 0.075 * out), place.POOL_LEVEL - 0.13 * out + 0.02))
on_slab = contains_xy(place.BEACH, at_x[rr, cc], at_y[rr, cc])
ground[rr[on_slab], cc[on_slab]] = sloped[on_slab]

# The Fallkill, at every step along it: where, how high the water stands, and how far it goes to either side
stream = curve(place.STREAM, 1.0)
stream[:, 2] = np.minimum.accumulate(stream[:, 2])
away, level, wide = np.full((ROWS, COLS), 99.0), np.zeros((ROWS, COLS)), np.ones((ROWS, COLS))
for a, b, h, w in curve(place.STREAM, 0.4):
    r, c = cells(a, b)
    s = (slice(max(0, r - 16), r + 17), slice(max(0, c - 16), c + 17))
    d = np.hypot(at_x[s] - a, at_y[s] - b)
    closer = d < away[s]
    away[s] = np.where(closer, d, away[s])
    level[s], wide[s] = np.where(closer, h, level[s]), np.where(closer, w, wide[s])
in_stream = away < wide
bed = level - 0.42 * (1 - (away / wide).clip(0, 1) ** 2) - 0.05
bank = np.maximum(ground, level + 0.06 + 0.16 * (away - wide).clip(0, 2))
near_stream = (away < wide + 2.2) & ~in_pool & ~road
ground = np.where(in_stream & ~in_pool, np.minimum(bed, ground), np.where(near_stream & (away < 90), bank * (1 - ((away - wide) / 2.2).clip(0, 1)) + ground * ((away - wide) / 2.2).clip(0, 1), ground))
ground = np.where((away < 6) & ~in_pool, nd.gaussian_filter(ground, 0.7), ground)
# Whoever laid the trail took off the high side of it and put that on the low side, so that it does not lean
tread = np.array(loop[:round(chips.length)])
tread_high = nd.gaussian_filter1d(ground[cells(*tread.T)], 2.0, mode="nearest")
rr, cc = np.nonzero((from_trail < 3.5) & ~road & ~in_stream & ~in_pool)
off, k = cKDTree(tread).query(np.stack([at_x[rr, cc], at_y[rr, cc]], 1))
share = 0.85 * (1 - ((off - 1.0) / 1.6).clip(0, 1)) ** 2 * (3 - 2 * (1 - ((off - 1.0) / 1.6).clip(0, 1)))
ground[rr, cc] += (tread_high[k] - ground[rr, cc]) * share
bed_of = in_pool | in_stream
height_at = lambda x, y: ground[cells(x, y)]
from_water = nd.distance_transform_edt(~bed_of) * CELL


def edge(mask, shape=None, reach=4.0):
    """How far each cell is inside the edge of a mask, or outside it, as a byte. Near a shape it is exact."""
    inside = nd.gaussian_filter(nd.distance_transform_edt(mask) - nd.distance_transform_edt(~mask), 0.8) * CELL
    if shape:
        close = np.abs(inside) < 1.5
        rr, cc = np.nonzero(close)
        px, py = WEST + (cc + 0.5) * CELL, NORTH - (rr + 0.5) * CELL
        rings = [ring for part in getattr(shape, "geoms", [shape]) for ring in (part.exterior, *part.interiors)]
        sides = [LineString(pair) for ring in rings for pair in zip(ring.coords, ring.coords[1:])]
        off = np.full(len(px), 9.0)
        (at, _), off_at = STRtree(sides).query_nearest(points_at(px, py), return_distance=True, all_matches=False)
        off[at] = off_at
        prepare(shape)
        inside[close] = np.where(contains_xy(shape, px, py), off, -off)
    return ((inside / reach * 0.5 + 0.5).clip(0, 1) * 255).astype(np.uint8)


# ---- What color it is, before the leaves come out and hide it

left, top = int((WEST - survey.PHOTO[0]) * 4), int((survey.PHOTO[3] - NORTH) * 4)
halved = lambda image, n=2: image.reshape(image.shape[0] // n, n, image.shape[1] // n, n, -1).mean((1, 3))
rgb, nir = (halved(np.asarray(Image.open(survey.photo(name)).convert("RGB")).astype(np.float32)[top:top + ROWS * 2, left:left + COLS * 2] / 255) for name in ("2024", "2024_cir"))
green = (nir[..., 0] - nir[..., 1]) / (nir[..., 0] + nir[..., 1] + 1e-3)

# ---- What stands on it

tall = z - measured[row, col]
buildings = [Polygon(p).buffer(1.5) for _, t, p in ways if "building" in t and len(p) > 3]
leafy = (kind == 1) & (tall > 0.45) & (tall < 43) & ~drawn(buildings)[row, col]
# No leaves grow on a fence, nor on the bridge
for line, high in [(line, place.FENCE_HIGH) for line in place.FENCES] + [(line, place.CABLE_HIGH) for line in place.CABLES]:
    low = np.flatnonzero(leafy & (tall < high + 0.2) & (from_route[row, col] < 40))
    near = LineString(line).buffer(0.35)
    leafy[low[contains_xy(near, x[low], y[low])]] = False
low = np.flatnonzero(leafy & (tall < 2.4) & (from_route[row, col] < 8))
leafy[low[contains_xy(bridge.buffer(0.6), x[low], y[low])]] = False

# ---- What grows on it

# The walk and the trail, four points to the meter, and how high the path is, which between the ends of the bridge is not the ground
way = np.concatenate([np.linspace(a, b, 5)[:-1] for line in (route, loop) for a, b in zip(line[:-1], line[1:])])
landings = [max(float(height_at(*p)), place.FALLKILL_LEVEL + place.BRIDGE_CLEAR - 0.2) for p in place.BRIDGE]
arch = lambda t: landings[0] + (landings[1] - landings[0]) * t + place.CAMBER * 4 * t * (1 - t)
over = LineString(place.BRIDGE)
across = np.array([over.project(Point(p), normalized=True) for p in way])
on_bridge = (across > 0) & (across < 1)
way_high = np.where(on_bridge, arch(across), height_at(way[:, 0], way[:, 1]))

land = Land(x=x, y=y, tall=tall, row=row, col=col, leafy=leafy, ground=ground, green=green, from_route=from_route, from_walk=from_walk, from_trail=from_trail, from_water=from_water, pool=bed_of, islet=drawn([islet]),
            meadow=drawn([place.MEADOW, *place.LAWNS]), bare=worn | trail, paved=paved, trodden=trails, route=route, trail=loop, way=way, way_high=way_high)
planting = plant(land, rng)
print(len(planting.limbs), "limbs, and", planting.loose, "clumps that nothing held")

# ---- Out to the game: x to the east, y up from BASE, and z to the south

game = lambda x, y, h: (round(float(x), 3), round(float(h) - BASE, 3), round(-float(y), 3))
on_ground = lambda x, y, up=0.0: game(x, y, float(height_at(x, y)) + up)
# Every other cell, centred on whole metres
grid_x, grid_y = np.arange(WEST, EAST + 1), np.arange(NORTH, SOUTH - 1, -1)
sample = nd.map_coordinates(ground, np.meshgrid((NORTH - grid_y) / CELL - 0.5, (grid_x - WEST) / CELL - 0.5, indexing="ij"), order=1, mode="nearest")
(RAW / "ground.bin").write_bytes(((sample - BASE + BELOW) * 1000).clip(0, 65535).astype("<u2").tobytes())
leaf_blocks = write_leaves(planting, RAW / "leaves.bin", rng)
limb_blocks = write_limbs(planting, RAW / "limbs.bin")

shaded = nd.gaussian_filter(planting.shading.astype(np.float32), 1.6)
# The ground is seen between the twigs, and best where nothing at all is over it
seen = np.clip(1.2 - planting.canopy / 12, 0.12, 1) * ~(road | slab | bed_of)


def filled(image, sure=seen, spread=1.2):
    """Paints over what is not ground with the ground round about."""
    out, trust = np.zeros_like(image), np.zeros((ROWS, COLS, 1), np.float32)
    for sigma, share in ((spread, 1.0), (5, 0.05), (18, 0.003), (60, 1e-4)):
        w = nd.gaussian_filter(sure.astype(np.float32), sigma)[..., None]
        out += share * np.stack([nd.gaussian_filter(image[..., k] * sure, sigma) for k in range(image.shape[-1])], -1)
        trust += share * w
    return out / np.maximum(trust, 1e-9)


tone = filled(((rgb - 0.10) / 0.62).clip(0, 1))
grown = ((filled(green[..., None], seen, 1.6)[..., 0] - 0.02) / 0.22).clip(0, 1)
# The meadow is mown and fed. Nobody mows the wedge between the paths, or what comes up along the walk and at the foot of
# the fences. Under the elms it is thin
lawn = nd.gaussian_filter(drawn([place.MEADOW]).astype(np.float32), 1.2)
trodden = nd.gaussian_filter(drawn(place.LAWNS).astype(np.float32), 1.2)
rough = nd.gaussian_filter(drawn([place.WEDGE]).astype(np.float32), 1.2)
elms = nd.gaussian_filter(drawn([place.UNDER_ELMS]).astype(np.float32), 1.2)
beside = [LineString(line).buffer(0.9, cap_style="flat") for line in place.FENCES]
weedy = substring(LineString(place.ROUTE), *place.WEEDY).buffer(4.2, cap_style="flat")
verges = nd.gaussian_filter((0.45 * drawn(beside)).clip(drawn([weedy]) * 0.95), 0.8) * ~in_pool
lush = (lawn * (0.62 + 0.38 * grown) + trodden * (0.42 + 0.5 * grown) + rough * (0.2 + 0.15 * grown) + elms * 0.3 * grown).clip(0, 1)
sward = np.maximum(lawn * (0.62 + 0.38 * grown) + trodden * (0.36 + 0.56 * grown) + rough * (0.6 + 0.4 * grown) + elms * (0.12 + 0.5 * grown), verges).clip(0, 1) * (1 - 0.8 * nd.gaussian_filter(worn.astype(np.float32), 0.8))
(RAW / "cover.bin").write_bytes(np.stack([edge(trail, trails), edge(road, asphalt), edge(slab, slabs), edge(bed_of)], -1).astype(np.uint8).tobytes())
# These change slowly, so a point for every metre will do
(RAW / "damp.bin").write_bytes(np.round(np.stack([halved(v[..., None])[..., 0] for v in (lush, shaded, sward)], -1) * 255).clip(0, 255).astype(np.uint8).tobytes())
Image.fromarray(np.round(tone * 255).astype(np.uint8)).save(OUT / "tone.webp", quality=80, method=6)

# What the trail is laid between, once it is known where the trees stand
stands = [(t["x"], t["y"], t.get("thick", 0.015 * t["H"]) + 0.04) for t in planting.trees.values() if t["H"] > 3 and t["away"] < 40 and t["clumps"]]
trailside = [(*(round(float(v), 2) for v in place.beside(chips, s, out)), across_, high, turn) for s, out, across_, high, turn in place.TRAILSIDE]
edging = place.edging(chips, stands, trailside)
off_limits = unary_union([paved.buffer(0.3), trails, LineString([p[:2] for p in place.STREAM]).buffer(5.5), place.POOL, *(LineString(line).buffer(0.3) for line in place.FENCES), *(Point(a, b).buffer(across_ / 2) for a, b, across_, *_ in place.BOULDERS + place.falls() + trailside), *(LineString(log[:2]) for log in place.LOGS)])
logs = place.LOGS + place.windfall(chips, stands, off_limits)
print(len(edging), "logs along the trail, and", len(logs), "that lie about")
fences = [("mesh", line) for line in place.FENCES] + [("cable", line) for line in place.CABLES]
crowded = [(round(a), round(b)) for kind_, line in fences if kind_ == "mesh" for a, b in LineString(line).segmentize(0.5).coords if walk.distance(Point(a, b)) < 1.7 or chips.distance(Point(a, b)) < 1.3]
assert not crowded, f"a fence stands in the way at {crowded}"
crowded = [(a, b) for a, b, wide in [(*at, 0.6) for at in place.BASKETS] + [(a, b, 0.6) for a, b, _ in place.BENCHES] + [(a, b, across) for a, b, across, *_ in place.BOULDERS + trailside] if min(walk.distance(Point(a, b)), chips.distance(Point(a, b)) + 0.15) - wide / 2 < 1.2]
assert not crowded, f"there is something in the way at {crowded}"
crowded = [(round(a), round(b)) for a, b, r in stands if LineString(loop).distance(Point(a, b)) < 0.95 + r]
assert not crowded, f"trees stand in the trail at {crowded}"
stumps = [tree for tree in survey.census() if tree.get("stump") and tree["thick"]]
on_map = lambda line: [(round(float(a), 2), round(-float(b), 2)) for a, b in line]
rings = [part for part in getattr(pools, "geoms", [pools])]
(OUT / "land.json").write_text(json.dumps(dict(
    area=dict(west=WEST, north=-NORTH, columns=len(grid_x), rows=len(grid_y), block=BLOCK),
    route=on_map(route),
    trails=[dict(name="Fallkill Trail", path=on_map(loop), leaves=round(leaves_at, 1), joins=round(joins_at, 1), edging=[(*on_ground(*a, thick * 0.55), *on_ground(*b, thick * 0.55), thick) for a, b, thick in edging])],
    decks=[dict(width=place.BRIDGE_WIDTH, points=[game(*(np.array(place.BRIDGE[0]) * (1 - t) + np.array(place.BRIDGE[1]) * t), arch(t)) for t in np.linspace(0, 1, 9)])],
    creek=[(*game(a, b, h), round(float(w), 2)) for a, b, h, w in stream],
    pools=[dict(level=round(place.POOL_LEVEL - BASE, 3), shore=on_map(part.exterior.coords[:-1]), islets=[on_map(hole.coords[:-1]) for hole in part.interiors]) for part in rings if part.area > 40],
    fences=[dict(kind=name, points=[(x, max(y, round(place.POOL_LEVEL - BASE, 3)) if name == "cable" else y, z) for x, y, z in (on_ground(a, b) for a, b in LineString(line).segmentize(2.2).coords)]) for name, line in fences],
    benches=[(*on_ground(a, b), round(math.radians(turn), 3)) for a, b, turn in place.BENCHES],
    baskets=[on_ground(a, b) for a, b in place.BASKETS],
    boulders=[(*on_ground(a, b), across_, high, round(math.radians(turn), 3)) for a, b, across_, high, turn in place.BOULDERS + trailside + place.falls()],
    logs=[(*on_ground(*a, thick * 0.7), *on_ground(*b, thick * 0.7), thick) for a, b, thick in logs],
    stumps=[(*on_ground(tree["x"], tree["y"]), round(tree["thick"] / 200, 2)) for tree in stumps],
    trunks=trunks(planting),
    leaves=leaf_blocks, limbs=limb_blocks), separators=(",", ":")))
print({p.name: f"{p.stat().st_size // 1024} KB" for p in sorted(OUT.iterdir())})

if len(sys.argv) > 1:
    # A map of all of it, to check by eye
    COLORS = dict(redOak=(170, 90, 50), pinOak=(150, 120, 50), whiteOak=(200, 180, 140), tulipTree=(150, 220, 60), sweetgum=(90, 200, 120), blackCherry=(120, 50, 60), elm=(210, 220, 90), hackberry=(170, 170, 120),
                  redMaple=(220, 80, 70), sugarMaple=(240, 180, 40), beech=(90, 230, 170), sycamore=(230, 230, 230), ash=(110, 140, 160), linden=(120, 200, 200), birch=(250, 250, 200), cottonwood=(200, 250, 160),
                  willow=(160, 200, 90), locust=(240, 240, 160), hornbeam=(100, 160, 90), hawthorn=(255, 200, 210), dogwood=(255, 255, 255), crabapple=(255, 140, 190), whitePine=(0, 90, 80), holly=(0, 60, 30))
    view = (tone * 255).astype(np.uint8)
    view[trail] = (190, 140, 90)
    view[road] = (90, 95, 105)
    view[slab] = (215, 210, 195)
    view[bed_of] = (60, 90, 120)
    image = Image.fromarray(view).resize((COLS * 4, ROWS * 4))
    pen = ImageDraw.Draw(image)
    at = lambda x, y: ((x - WEST) * 8, (NORTH - y) * 8)
    for t in planting.trees.values():
        if t["name"] in COLORS:
            a, b = at(t["x"], t["y"])
            r = t["R"] * 8
            pen.ellipse((a - r, b - r, a + r, b + r), outline=COLORS[t["name"]], width=5 if t.get("set") else 2)
            pen.ellipse((a - 5, b - 5, a + 5, b + 5), fill=COLORS[t["name"]])
    for name, line in fences:
        pen.line([at(*p) for p in line], fill=(20, 20, 20) if name == "mesh" else (240, 240, 255), width=3)
    for a, b, across_, *_ in place.BOULDERS + trailside + place.falls():
        a, b = at(a, b)
        pen.ellipse((a - across_ * 4, b - across_ * 4, a + across_ * 4, b + across_ * 4), fill=(170, 170, 175), outline=(60, 60, 60))
    for a, b, thick in edging + logs:
        pen.line([at(*a), at(*b)], fill=(120, 80, 50), width=max(3, round(thick * 16)))
    pen.line([at(*p) for p in route], fill=(255, 30, 30), width=3)
    pen.line([at(*p) for p in loop], fill=(255, 200, 30), width=2)
    image.save(sys.argv[1])
