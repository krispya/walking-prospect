"""What grows low: the shrubs along the fences, the herbs and ferns on the floor of the woods, and what stands in the water.

It is the first week of May. The kinds are those that people have photographed and named by the Upper Pool in
April and May, on iNaturalist, and those that show in the film of the walk: garlic mustard is in flower along every
path, wild geranium and a few Virginia bluebells are where the woods were replanted, mayapples have put up their
umbrellas, the ferns have just unrolled, and the leaves of the water lilies are coming up. Mugwort and goldenrod
have the open ground to the right of the path, and bittersweet has the fences.

Along the Fallkill Trail what had no business there was pulled up before it was opened, and seed of what belongs there was
sown. Each of those is thickest where people have found it: phlox, jumpseed and golden Alexanders by the still water,
ferns on the climb, and asters all the way.
"""

import math

import numpy as np
from scipy.spatial import cKDTree
from shapely import contains_xy, prepare
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import substring, unary_union

import upper_pool as place
from grid import cells

# How far from the walk they are worth having
SIGHT = 26.0
# and from the trail, which is narrower, with the woods close about it
CLOSE = 20.0
# As high as the rails, or a little over
FENCE_HIGH = 1.22

# Of each: how high it stands and how far out, in meters, and how many stems or clumps of leaves it has
HABITS = dict(mustard=(0.62, 0.17, 3), fern=(0.62, 0.42, 1), ivy=(0.16, 0.5, 4), geranium=(0.36, 0.26, 1), bluebell=(0.4, 0.2, 3), mugwort=(0.46, 0.2, 4), goldenrod=(0.42, 0.17, 4),
              flag=(0.74, 0.2, 1), spatterdock=(0.12, 0.55, 2), mayapple=(0.38, 0.5, 1), starOfBethlehem=(0.2, 0.12, 1), violet=(0.17, 0.14, 1),
              phlox=(0.3, 0.17, 3), columbine=(0.4, 0.18, 1), jumpseed=(0.24, 0.24, 4), woodAster=(0.22, 0.2, 1), goldenAlexanders=(0.42, 0.18, 4), christmasFern=(0.46, 0.4, 1), bittersweet=(1.2, 0.3, 1), porcelainBerry=(1.2, 0.3, 1))
# Those with a stem to every clump, which goes to the top of it, and those whose leaves all come from one place. In step
# with the habits in src/frontends/webgpu/foliage.ts
STEMMED = ("mustard", "bluebell", "mugwort", "goldenrod", "phlox", "jumpseed", "goldenAlexanders")
ROSETTES = ("fern", "geranium", "flag", "starOfBethlehem", "violet", "columbine", "woodAster", "christmasFern")
WATER = ("flag", "spatterdock")
# Those that feet and wheels keep back from the path
TENDER = ("ivy", "fern", "christmasFern", "mayapple", "bluebell")


def herb(rng, name, a, b, big):
    """One plant: a few clumps of leaves in a tuft, no higher than it stands, and how large each is."""
    high, wide, many = HABITS[name]
    high, wide = high * big, wide * big
    turn = rng.random() * 6.283 + np.arange(many) * 2.39996
    out = wide * np.sqrt((np.arange(many) + 0.3) / many) * 0.8
    way_out = np.stack([np.cos(turn), np.sin(turn)], 1)
    if name in ROSETTES:
        # The middle of it is over its foot, and halfway up
        return np.array([[a, b]]), way_out, np.array([high / 2]), high
    spots = np.array([a, b]) + way_out * out[:, None]
    up = high * (0.7 + 0.3 * rng.random(many) if name in STEMMED else 0.85 + 0.15 * rng.random(many) if name == "mayapple" else 0.42 + 0.4 * rng.random(many))
    return spots, way_out, up, max(0.24, min(0.62, 1.15 * wide + 0.16))


def low_plants(grove, canopy):
    """All of them, in drifts, with one number for all of a kind in a patch."""
    land, rng, rows = grove.land, grove.rng, []
    walk = LineString(land.route)
    west, south, east, north = walk.buffer(SIGHT).bounds
    fences = unary_union([LineString(line) for line in place.FENCES])
    prepare(fences)
    keep_off, keep_well_off = land.paved.buffer(0.12), land.paved.buffer(0.7)
    prepare(keep_off)
    prepare(keep_well_off)
    numbers = {}

    def number(name, a, b):
        key = (name, int(a // 9), int(b // 9))
        if key not in numbers:
            numbers[key] = grove.plant_one(name, a, b, HABITS[name][0] * 1.3, HABITS[name][1])[0]
        return numbers[key]

    def put(name, a, b, big, level=None):
        if name not in WATER and contains_xy(keep_well_off if name in TENDER else keep_off, a, b):
            return
        spots, way_out, up, size = herb(rng, name, a, b, big)
        k = number(name, a, b)
        ground = land.height_at(*spots.T) if level is None else np.full(len(spots), level)
        column = np.ones(len(spots))
        shade = 0.55 if canopy[cells(a, b)] > 2 else 0.9
        rows.append(np.c_[spots, ground + up, way_out * 0.45, 0.85 * column, shade * column, size * column, k * column, up])

    drift = lambda a, b, long, salt: 0.5 + 0.27 * math.sin(a / long + 1.7 * math.sin(b / long * 0.6 + salt)) + 0.27 * math.sin(b / long * 1.2 + 1.3 * math.sin(a / long * 0.5 + 2 * salt))
    a, b = np.meshgrid(np.arange(west, east, 0.62), np.arange(south, north, 0.62))
    a, b = (v.ravel() + rng.uniform(-0.3, 0.3, v.size) for v in (a, b))
    r, c = cells(a, b)
    off = land.from_walk[r, c]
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
            elif drift(x, y, 3.3, 17) > 0.7 and draw < 0.4:
                put("starOfBethlehem" if drift(x, y, 6.0, 12) > 0.45 else "violet", x, y, big)
            continue
        if contains_xy(place.WEDGE, x, y):
            if edge > 0.35 and draw < 0.3 + 0.7 * drift(x, y, 4.0, 2):
                # Each has patches of its own, and the mustard has what they leave it
                put("mugwort" if drift(x, y, 4.2, 5) > 0.55 else "goldenrod" if drift(x, y, 5.0, 8) > 0.3 else "mustard", x, y, big)
            continue
        # Along the foot of a fence nobody mows and nobody treads
        if edge < 0.95 and draw < 0.66:
            weed = drift(x, y, 5.0, 19)
            put("mugwort" if weed > 0.62 else ("mustard", "mustard", "mustard", "goldenrod", "violet", "ivy")[int(rng.integers(6))], x, y, big)
        elif drift(x, y, 6.0, 1) > 0.84:
            put("ivy", x, y, big)
        elif drift(x, y, 4.4, 4) > 0.82 and draw < 0.5:
            put("fern", x, y, big)
        elif drift(x, y, 3.6, 7) > 0.76 and draw < 0.46:
            put("mustard" if drift(x, y, 9.0, 2) > 0.3 else "geranium", x, y, big)
        elif drift(x, y, 5.6, 15) > 0.84 and draw < 0.6 and edge > 1.5:
            put("mayapple", x, y, big)
        elif drift(x, y, 5.2, 9) > 0.97 and draw < 0.42:
            put("bluebell", x, y, big)
        elif drift(x, y, 3.0, 23) > 0.86 and draw < 0.4:
            put("violet", x, y, big)
        # and for the rest there are only the leaves of last year
        elif draw < 0.03:
            put(("fern", "mustard", "geranium", "violet")[int(rng.integers(4))], x, y, big)

    # Over the fences, wherever nobody has pulled the vines off them
    grown_over = place.WEDGE.exterior.buffer(1.5).union(substring(walk, *place.WEEDY).buffer(5))
    for line in map(LineString, place.FENCES):
        for s in np.arange(0.15, line.length, 0.27):
            p = line.interpolate(s)
            # Further into the woods there is hardly any
            bare = 0.44 if grown_over.contains(p) else 0.8
            if walk.distance(p) > SIGHT or drift(p.x, p.y, 4.6, 21) < bare or rng.random() > 0.86:
                continue
            # They hang thickest from the rail
            up = rng.uniform(0.12, 1.0) ** 0.6 * FENCE_HIGH
            # Two kinds, that run into one another
            name = "bittersweet" if drift(p.x, p.y, 3.4, 6) + rng.uniform(-0.15, 0.15) > 0.34 else "porcelainBerry"
            x, y = np.array([p.x, p.y]) + rng.normal(0, 0.1, 2)
            k, ground = number(name, x, y), land.height_at(x, y)
            turn = rng.uniform(0, 6.283)
            shade = 0.6 if canopy[cells(x, y)] > 2 else 0.95
            rows.append(np.array([[x, y, ground + up, math.cos(turn) * 0.5, math.sin(turn) * 0.5, 0.6, shade, rng.uniform(0.3, 0.46), k, up]]))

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
    # and thickest beyond the cables that keep the dogs to the beach
    for a, b in rng.uniform((-40, -3), (-22, 21), (260, 2)):
        out = min(LineString(line).distance(Point(a, b)) for line in place.CABLES)
        kept_in = any(Polygon([*line, line[0]]).contains(Point(a, b)) for line in place.CABLES)
        if not kept_in and 0.7 < out < 4.6 and place.POOL.contains(Point(a, b)) and drift(a, b, 3.1, 14) > 0.36:
            put("spatterdock", a, b, rng.uniform(0.8, 1.3), place.POOL_LEVEL - 0.03)
    many = sum(map(len, rows))
    # From here on the numbers are its own, so that what is by the walk stays as it is whatever is done here
    rng = np.random.default_rng(2023)
    for name, x, y, big in along_the_trail(land, canopy, drift, rng):
        put(name, x, y, big)
    print(many, "clumps of herbs by the walk, and", sum(map(len, rows)) - many, "by the trail")
    return rows


def along_the_trail(land, canopy, drift, rng):
    """What stands on either side of the trail: its kind, where, and how large it is for one of those."""
    line = LineString(land.trail)
    west, south, east, north = line.buffer(CLOSE).bounds
    a, b = np.meshgrid(np.arange(west, east, 0.5), np.arange(south, north, 0.5))
    a, b = (v.ravel() + rng.uniform(-0.25, 0.25, v.size) for v in (a, b))
    r, c = cells(a, b)
    here = (land.from_trail[r, c] < CLOSE) & ~land.pool[r, c] & ~land.meadow[r, c] & ~contains_xy(land.trodden.buffer(0.18), a, b)
    a, b, r, c = a[here], b[here], r[here], c[here]
    along = cKDTree(land.trail).query(np.stack([a, b], 1))[1]
    for x, y, s, away, off_walk, wet in zip(a, b, along, land.from_trail[r, c], land.from_walk[r, c], land.from_water[r, c]):
        draw = rng.random()
        # By the walk there is something already, and past the end of the woodchips it is as it is along any path
        if draw > (0.66 - 0.5 * away / CLOSE) * (1 if off_walk > SIGHT else 0.8 if away < 6 else 0) * (1 if s < 146 else 0.45):
            continue
        # They came as seed or in small pots, and have not been there as long as those by the walk
        big = rng.uniform(0.55, 1.05)
        # How much each place is by the still water, on the climb, on the hill, and on the way down to the meadow
        low, up, hill = max(0, 1 - max(0, s - 18) / 14), max(0, 1 - abs(s - 44) / 24), max(0, 1 - abs(s - 86) / 34)
        down = max(0, min(1, (s - 104) / 14))
        for name, long, salt, over, share in (
            ("phlox", 2.1, 31, 0.99 - 0.22 * low - 0.06 * up, 0.24), ("columbine", 1.8, 43, 0.985 - 0.07 * low - 0.08 * up, 0.13), ("goldenAlexanders", 1.9, 35, 1 - 0.13 * low, 0.16),
            ("jumpseed", 3.2, 33, 0.93 - 0.24 * low - 0.1 * hill - 0.1 * down, 0.6), ("christmasFern", 3.6, 41, 0.92 - 0.2 * up - 0.06 * low, 0.36), ("fern", 4.2, 45, 0.93 - 0.2 * up - 0.1 * low - (0.12 if wet < 5 else 0), 0.4),
            ("geranium", 2.8, 39, 0.95 - 0.17 * low, 0.5), ("violet", 2.6, 47, 0.93 - 0.1 * up - 0.12 * down, 0.5), ("mustard", 3.6, 49, 0.99 - 0.12 * low - 0.27 * down, 0.4),
            ("woodAster", 3.9, 37, 0.8 - 0.06 * hill - 0.08 * down - (0.1 if wet < 4 else 0), 0.52), ("mayapple", 5.0, 51, 0.985 - 0.09 * hill, 0.5)):
            if draw < share and drift(x, y, long, salt) > over:
                yield name, x, y, big
                break
        else:
            if draw < 0.035:
                yield ("woodAster", "woodAster", "violet", "christmasFern", "jumpseed", "fern")[int(rng.integers(6))], x, y, big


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
        away, wet = land.from_walk[r, c], land.from_water[r, c]
        if away > 38 or away < 2.9 or land.from_trail[r, c] < 2.4 or land.pool[r, c] or land.meadow[r, c] or wet < 1.3 or contains_xy(keep_off, a, b) or contains_xy(place.UNDER_ELMS, a, b) or contains_xy(place.WEDGE, a, b) and rng.random() < 0.9:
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
    many = len(rows)
    # and by the trail, where the thickets of what had seeded itself have been cleared
    rng = np.random.default_rng(1868)
    west, south, east, north = LineString(land.trail).buffer(30).bounds
    many_more = round((east - west) * (north - south) * 0.12)
    for a, b in zip(rng.uniform(west, east, many_more), rng.uniform(south, north, many_more)):
        r, c = cells(a, b)
        away, wet = land.from_trail[r, c], land.from_water[r, c]
        if away > 30 or away < 2.3 or land.from_walk[r, c] < 38 or land.pool[r, c] or land.meadow[r, c] or wet < 1.3 or contains_xy(keep_off, a, b):
            continue
        thicket = 0.5 + 0.5 * math.sin(a * 0.31 + 1.9 * math.sin(b * 0.19)) * math.cos(b * 0.27 + 1.4 * math.sin(a * 0.21))
        if rng.random() > 0.1 + 0.5 * thicket**2:
            continue
        high = rng.uniform(0.8, 2.4)
        wide = high * rng.uniform(0.42, 0.62)
        if away - wide < 1.5 or any(math.hypot(a - x, b - y) < 0.76 * (wide + w) for x, y, w in taken) or struck.query_ball_point([a, b], 0.7 * wide, return_length=True) > 5:
            continue
        taken.append((a, b, wide))
        draw = rng.random()
        name = "spicebush" if draw < 0.56 else "viburnum" if draw < 0.86 else "rhododendron" if draw < 0.95 else "jetbead"
        rows.append(kin.bush(name, float(a), float(b), float(high), float(wide)))
    # The dark ones that hang over the first bend of it are in the pictures of the day that it was opened
    for a, b, high, wide in place.RHODODENDRONS:
        rows.append(kin.bush("rhododendron", a, b, high, wide))
    print(many, "bushes under the trees by the walk, and", len(rows) - many, "by the trail, of", sum(map(len, rows)), "clumps")
    return rows
