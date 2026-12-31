"""What grows low: the shrubs along the fences, the herbs and ferns on the floor of the woods, and what stands in the water.

It is the first week of May. The kinds are those that people have photographed and named by the Upper Pool in
April and May, on iNaturalist: garlic mustard is in flower along every path, wild geranium and Virginia bluebells
are where the woods were replanted, the ferns have just unrolled, and the leaves of the water lilies are coming up.
"""

import math

import numpy as np
from shapely import contains_xy, prepare
from shapely.geometry import LineString
from shapely.ops import unary_union

import upper_pool as place
from grid import cells

# How far from the walk they are worth having
SIGHT = 26.0

# Of each: how high it stands and how far out, in meters, how many leaves deep it is, and how many stand together
HABITS = dict(mustard=(0.62, 0.17, 3, 9), fern=(0.55, 0.42, 5, 4), ivy=(0.16, 0.5, 4, 7), geranium=(0.36, 0.26, 3, 6), bluebell=(0.4, 0.24, 3, 5), mugwort=(0.5, 0.22, 4, 8),
              flag=(0.78, 0.2, 4, 7), spatterdock=(0.1, 0.55, 3, 5))


def herb(grove, name, a, b, big):
    """One plant: a few clumps of leaves in a tuft, no higher than it stands."""
    rng = grove.rng
    high, wide, many, _ = HABITS[name]
    high, wide = high * big, wide * big
    turn = rng.random() * 6.283 + np.arange(many) * 2.39996
    out = wide * np.sqrt((np.arange(many) + 0.3) / many) * 0.8
    way_out = np.stack([np.cos(turn), np.sin(turn)], 1)
    spots = np.array([a, b]) + way_out * out[:, None]
    up = high * (0.42 + 0.4 * rng.random(many))
    return spots, way_out, up, wide


def low_plants(grove, canopy):
    """All of them, in drifts, with one number for all of a kind in a patch."""
    land, rng, rows = grove.land, grove.rng, []
    walk = LineString(land.route)
    west, south, east, north = walk.buffer(SIGHT).bounds
    fences = unary_union([LineString(line) for line in place.FENCES])
    prepare(fences)
    keep_off = land.paved.buffer(0.12)
    prepare(keep_off)
    numbers = {}

    def number(name, a, b):
        key = (name, int(a // 9), int(b // 9))
        if key not in numbers:
            numbers[key] = grove.plant_one(name, a, b, HABITS[name][0] * 1.3, HABITS[name][1])[0]
        return numbers[key]

    def put(name, a, b, big, level=None):
        if name != "spatterdock" and name != "flag" and contains_xy(keep_off, a, b):
            return
        spots, way_out, up, wide = herb(grove, name, a, b, big)
        k = number(name, a, b)
        ground = land.height_at(*spots.T) if level is None else np.full(len(spots), level)
        size = max(0.24, min(0.62, 1.15 * wide + 0.16))
        column = np.ones(len(spots))
        shade = 0.55 if canopy[cells(a, b)] > 2 else 0.9
        rows.append(np.c_[spots, ground + up, way_out * 0.45, 0.85 * column, shade * column, size * column, k * column, up])

    drift = lambda a, b, long, salt: 0.5 + 0.27 * math.sin(a / long + 1.7 * math.sin(b / long * 0.6 + salt)) + 0.27 * math.sin(b / long * 1.2 + 1.3 * math.sin(a / long * 0.5 + 2 * salt))
    a, b = np.meshgrid(np.arange(west, east, 0.62), np.arange(south, north, 0.62))
    a, b = (v.ravel() + rng.uniform(-0.3, 0.3, v.size) for v in (a, b))
    r, c = cells(a, b)
    off = land.from_route[r, c]
    near = (off < SIGHT) & ~land.pool[r, c] & ~land.meadow[r, c] & ~land.bare[r, c]
    for x, y, away, wet, tree in zip(a[near], b[near], off[near], land.from_water[r, c][near], canopy[r, c][near]):
        draw = rng.random()
        # The further off, the fewer
        if draw > 0.8 - 0.55 * away / SIGHT:
            continue
        edge = fences.distance(LineString([(x, y), (x + 0.01, y)])) if away < 6 else 9
        big = rng.uniform(0.7, 1.25)
        elms = contains_xy(place.UNDER_ELMS, x, y)
        if elms:
            if drift(x, y, 5.1, 3) > 0.74 and draw < 0.3:
                put("mustard", x, y, big)
            continue
        if contains_xy(place.WEDGE, x, y):
            if drift(x, y, 4.0, 2) > 0.62 and draw < 0.55:
                put("mugwort" if edge < 2.4 or drift(x, y, 7.0, 5) > 0.6 else "mustard", x, y, big)
            continue
        # Along the foot of a fence nobody mows and nobody treads
        if edge < 0.75 and draw < 0.36:
            put(("mustard", "mustard", "mustard", "mugwort", "mugwort", "ivy")[int(rng.integers(6))], x, y, big)
        elif drift(x, y, 6.0, 1) > 0.84:
            put("ivy", x, y, big)
        elif drift(x, y, 4.4, 4) > 0.86 and draw < 0.42:
            put("fern", x, y, big)
        elif drift(x, y, 3.6, 7) > 0.76 and draw < 0.46:
            put("mustard" if drift(x, y, 9.0, 2) > 0.3 else "geranium", x, y, big)
        elif drift(x, y, 5.2, 9) > 0.9 and draw < 0.42:
            put("bluebell", x, y, big)
        # and for the rest there are only the leaves of last year
        elif draw < 0.022:
            put(("fern", "mustard", "geranium")[int(rng.integers(3))], x, y, big)

    # Along the shore, and in the shallows
    shore = LineString(place.POOL.exterior.coords)
    beach = place.BEACH.buffer(2.2)
    for s in np.arange(0, shore.length, 0.5):
        p, q = shore.interpolate(s), shore.interpolate(min(s + 0.3, shore.length))
        if walk.distance(p) > 60 or beach.contains(p):
            continue
        run = np.array([q.x - p.x, q.y - p.y])
        side = np.array([-run[1], run[0]]) / max(np.hypot(*run), 1e-6)
        if not place.POOL.contains(LineString([(p.x, p.y), (p.x + side[0], p.y + side[1])]).centroid):
            side = -side
        if drift(p.x, p.y, 4.0, 11) > 0.62 and rng.random() < 0.7:
            x, y = np.array([p.x, p.y]) + side * rng.uniform(0.1, 1.0)
            put("flag", x, y, rng.uniform(0.75, 1.2), place.POOL_LEVEL - 0.06)
        if drift(p.x, p.y, 7.0, 13) > 0.72 and rng.random() < 0.6:
            x, y = np.array([p.x, p.y]) + side * rng.uniform(1.2, 5.0)
            put("spatterdock", x, y, rng.uniform(0.8, 1.3), place.POOL_LEVEL - 0.03)
    print(sum(map(len, rows)), "clumps of herbs")
    return rows


def shrubs(grove, kin, canopy, struck):
    """Bushes on the floor of the woods, where the laser did not tell them from the ground or lost them under the trees."""
    land, rng, rows = grove.land, grove.rng, []
    walk = LineString(land.route)
    keep_off = unary_union([land.paved.buffer(0.9), *(LineString(line).buffer(0.5) for line in place.FENCES), place.BEACH.buffer(1.5)])
    prepare(keep_off)
    taken = []
    west, south, east, north = walk.buffer(38).bounds
    many = round((east - west) * (north - south) * 0.145)
    for a, b in zip(rng.uniform(west, east, many), rng.uniform(south, north, many)):
        r, c = cells(a, b)
        away, wet = land.from_route[r, c], land.from_water[r, c]
        if away > 38 or away < 2.9 or land.pool[r, c] or land.meadow[r, c] or wet < 1.3 or contains_xy(keep_off, a, b) or contains_xy(place.UNDER_ELMS, a, b) or contains_xy(place.WEDGE, a, b) and rng.random() < 0.9:
            continue
        # Thick by the water, and in thickets apart from one another under the trees
        thicket = 0.5 + 0.5 * math.sin(a * 0.31 + 1.9 * math.sin(b * 0.19)) * math.cos(b * 0.27 + 1.4 * math.sin(a * 0.21))
        if rng.random() > (0.55 if wet < 6 else 0.62 * thicket**2.2):
            continue
        high = rng.uniform(0.9, 2.3) if wet >= 6 else rng.uniform(1.0, 2.6)
        wide = high * rng.uniform(0.42, 0.62)
        if any(math.hypot(a - x, b - y) < 0.72 * (wide + w) for x, y, w in taken) or struck.query_ball_point([a, b], 0.7 * wide, return_length=True) > 5:
            continue
        taken.append((a, b, wide))
        draw = rng.random()
        name = ("viburnum" if draw < 0.5 else "spicebush") if wet < 6 else "jetbead" if draw < 0.24 else "spicebush" if draw < 0.62 else "viburnum"
        rows.append(kin.bush(name, float(a), float(b), float(high), float(wide)))
    print(len(rows), "bushes under the trees, of", sum(map(len, rows)), "clumps")
    return rows
