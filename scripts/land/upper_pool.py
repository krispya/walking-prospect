"""The west and south shores of the Upper Pool in Prospect Park: what is laid and built along the walk, on the trail that goes
up into the woods from it, and where the water stands.

Traced by hand from the state's photograph of spring 2024, with the heights of the lidar, and compared with
the pictures in references/. All of it is in meters to the east and to the north of ORIGIN in survey.py.
"""

import numpy as np
from shapely.geometry import LineString, Point, Polygon

# The walk. It starts where the path from the north runs between the trees along the Lower Pool and the lawn, joins
# another under the old elms, passes Dog Beach, bends round the end of the Long Meadow,
# and goes along the shore under the trees, over the Fallkill and past the fork beyond it.
ROUTE = [
    (-34.6, 108.2), (-36.6, 104.6), (-38.5, 100.4), (-40.3, 96), (-42.0, 91.8), (-43.8, 87.2), (-45.8, 81.8), (-47.9, 76), (-49.5, 70), (-50.6, 62), (-51.0, 54), (-51.0, 46), (-51.1, 38), (-50.9, 31), (-50.9, 25), (-52.2, 19), (-54.2, 12), (-55.6, 5.5), (-55.0, -0.5), (-52.6, -6.6),
    (-49.0, -11.4), (-45.0, -15.6), (-40.4, -19.2), (-35.5, -21.6), (-30.5, -23.2), (-25.4, -25.1), (-20.3, -26.9), (-15.6, -29.0), (-10.8, -31.6),
    (-5.6, -34.9), (-1.4, -38.0), (2.8, -41.4), (6.4, -44.2), (10.2, -46.9), (15.1, -50.4), (19.6, -52.5), (25, -53.9), (30, -55.1), (34.2, -56.4),
    (39.6, -58.9), (46, -61.8), (53.6, -65.1)]

# The Fallkill Trail, by its number on the street map. It leaves the walk short of the bridge, goes along the still water and up
# past the falls, over the hill and down to the edge of the Long Meadow. It had been behind a fence for 28 years when it was
# opened in October 2023. From the end of it the path along the meadow goes back to where the walk comes by:
FALLKILL_TRAIL = 1220636629
MEADOW_PATH = [(-73.6, -78.4), (-75.0, -75.4), (-74.6, -69.9), (-74.1, -60), (-74.2, -48.4), (-74.2, -36), (-73.7, -27), (-72.6, -21), (-70.2, -15.8), (-66.6, -10.0), (-62.4, -6.9), (-57.6, -6.1), (-53.4, -7.6)]

# ---- What is laid

# Where the paths meet, as wide as it is in the photograph. The rest of them are lines on the street map
JUNCTION = Polygon([
    (-90, 17.4), (-80, 13.8), (-70, 12.6), (-62, 14.5), (-57.4, 17.5), (-54.2, 20.8), (-53.0, 25), (-52.8, 35), (-52.8, 50), (-53.6, 65), (-54.6, 73), (-55.4, 77.4),
    (-52.0, 77.8), (-49.3, 78.4), (-45.9, 77.2), (-46.9, 73), (-48.1, 68), (-48.7, 62), (-49.2, 50), (-49.3, 35), (-49.1, 25), (-50.2, 20), (-51.6, 15), (-53.0, 10), (-53.9, 5), (-53.2, 0), (-50.8, -5.4), (-47.0, -10.4),
    (-43.4, -14.4), (-38.8, -17.8), (-34.6, -19.7), (-30, -21.3), (-24.8, -23.2),
    (-26.0, -27.0), (-31.2, -25.1), (-36.6, -23.4), (-41.8, -20.9), (-46.6, -17.2), (-50.4, -13.4), (-54.6, -10.2), (-58.6, -9.0), (-62.4, -10.0), (-66.6, -12.4), (-70, -20),
    (-71.8, -28), (-72.4, -45), (-72.2, -60), (-75.6, -60), (-76.1, -40), (-76, -28), (-75.3, -22), (-72.8, -15), (-69, -9.5), (-65.6, -5), (-64.4, -1), (-65.2, 1.8),
    (-68.2, 4.6), (-73, 7.4), (-80, 10.6), (-90, 14.2)])
# On the street map these are lines through the middle of it
TRACED = JUNCTION.buffer(1.0)
# How wide the paths are, from the middle to an edge, from where the tracing ends
HALF_WIDE, HALF_SHORE = 1.8, 1.65
# Past the bridge it widens to where it forks
FORK = Polygon([(29, -53.3), (34, -53.9), (41, -51.2), (46, -49), (47.2, -51.6), (41.6, -54.6), (40.6, -56.8), (47, -59.9), (46, -63.4), (39.4, -60.6), (33.6, -58.2), (28.4, -56.7)])
# Woodchips where the Fallkill Trail begins, spilled a little onto the asphalt
CHIPS_HALF = 0.95

# The beach for dogs: slabs of worn stone from the path down into the water, and where each of them breaks off
BEACH = Polygon([
    (-50.4, 22.6), (-48.6, 23.6), (-46.4, 24.2), (-43.8, 24.8), (-41.4, 23.6), (-40.0, 21.0), (-39.2, 18.0), (-38.7, 14.6), (-38.9, 11.4), (-39.7, 8.8), (-41.4, 6.8),
    (-44.0, 7.0), (-46.0, 8.2), (-47.6, 10.0), (-49.2, 11.2), (-51.0, 11.4), (-52.4, 11.6), (-51.4, 15.4), (-50.1, 20)])
# How far the slabs go down into the water, over so many meters, from the line where they get wet
BEACH_EDGE = [(-43.6, 25.4), (-42.4, 22), (-41.8, 18), (-41.6, 14), (-41.9, 10.6), (-43.0, 6.6)]
BEACH_DEEP, BEACH_RUN = 0.55, 4.5

# ---- Water

# How high the pools stand, over the sea
POOL_LEVEL, FALLKILL_LEVEL = 36.33, 38.9
POOL = Polygon([
    (-37.2, 58.1), (-33.9, 53.1), (-30.1, 55.2), (-26, 57.6), (-20.8, 59.8), (-15.5, 63.5), (-9, 67.3), (1.4, 68.4), (10.6, 72.7), (23.7, 76.3), (36.7, 75.7),
    (55.1, 64.9), (61.5, 51.9), (63.4, 36.1), (62.9, 25.5), (63.5, 13.3), (52.4, -7.5), (49.7, -17.9), (43.1, -22.7), (38.9, -29.7), (33.7, -33.7), (20.3, -31.9),
    (17.3, -31.2), (1.8, -25.3), (-12.2, -19.8), (-25.7, -10.6), (-36.4, -0.3), (-41.2, 3.8), (-42.2, 8.0), (-42.4, 16), (-43.3, 24.2), (-43.3, 29.7), (-42.8, 35.1), (-39.3, 43.8), (-39, 53.5), (-39.7, 58)])
ISLET = 59664783
# The Lower Pool is as the street map has it, but not where the walk begins along it. There the photograph and the trees that
# were counted have dry land some way further out, as far as this
LOWER_BANK = Polygon([
    (-45, 72.0), (-37.6, 72.0), (-33.4, 79.0), (-30.4, 84.4), (-28.0, 89.0), (-26.4, 94.0), (-24.7, 99.0), (-23.4, 104.0), (-20.8, 108.6), (-18.0, 111.8), (-14.4, 116.6), (-10.8, 121.8), (-8.4, 125.8),
    (-20, 132), (-45, 110)])
# How deep it is, and how far out from the shore it takes to get so deep
DEEP, SHELF = 1.3, 7.0

# The Fallkill: over the rocks at its head, still as far as the bridge, and down again into the Upper Pool. The still water is as
# wide as the lidar has the ground level at that height.
# Where it runs, how high the water is and how far it goes to either side
STREAM = [
    (-8.9, -86.0, 44.2, 0.7), (-8.7, -84.4, 43.7, 0.8), (-8.9, -82.9, 42.9, 1.0), (-8.4, -81.4, 42.2, 1.2), (-8.9, -80.0, 41.1, 1.3), (-8.4, -78.6, 40.4, 1.4), (-8.8, -77.4, 39.4, 1.7),
    (-9.0, -75.8, 39.0, 2.2), (-9.0, -73.6, FALLKILL_LEVEL, 2.8), (-8.0, -70.0, FALLKILL_LEVEL, 3.3), (-7.6, -67.0, FALLKILL_LEVEL, 4.3), (-6.9, -64.0, FALLKILL_LEVEL, 4.8), (-5.4, -61.0, FALLKILL_LEVEL, 4.9),
    (-4.2, -58.2, FALLKILL_LEVEL, 5.1), (-3.4, -55.8, FALLKILL_LEVEL, 4.7), (-0.6, -54.7, FALLKILL_LEVEL, 3.6), (3.6, -54.2, FALLKILL_LEVEL, 2.3), (8.6, -52.6, FALLKILL_LEVEL, 1.9), (11.4, -50.9, FALLKILL_LEVEL, 1.9), (13.0, -48.8, 38.86, 1.8), (14.2, -46.6, 38.8, 1.7), (15.0, -44.7, 38.45, 1.5),
    (15.6, -43.3, 37.7, 1.4), (16.0, -42.2, 37.2, 1.5), (16.5, -40.9, 36.62, 1.8), (17.2, -38.6, 36.4, 2.0), (18.0, -35.4, 36.35, 2.2), (18.8, -31.6, POOL_LEVEL, 2.6)]

# ---- What is built

# The Fallkill Bridge, from one bank to the other: heavy planks on beams, and round posts with rails between them
BRIDGE = [(9.6, -46.5), (15.7, -50.8)]
BRIDGE_WIDTH, CAMBER = 3.7, 0.16
BRIDGE_CLEAR = 0.5
# The black steel fences that keep people and dogs to the paths: posts, a round rail on top, and wire mesh, waist high
FENCE_HIGH = 1.12
FENCES = [
    # The shore, from past the beach to the bridge
    [(-51.4, 9.0), (-52.2, 4.6), (-51.6, 0.4), (-49.4, -4.6), (-45.8, -9.4), (-42.2, -13.3), (-37.9, -16.6), (-33.9, -18.4), (-29.3, -20.0), (-24.4, -21.9), (-19.0, -23.9), (-13.9, -26.3), (-8.9, -29.0),
     (-3.7, -32.4), (0.7, -35.7), (5.0, -39.1), (8.6, -41.9), (10.6, -43.5)],
    # Round the wedge between the two paths
    [(-46.6, -18.4), (-50.9, -14.5), (-54.9, -11.4), (-58.6, -10.2), (-61.9, -11.2), (-65.4, -13.3), (-68.7, -20.4), (-70.4, -28)],
    # and the woods across from it, with a way in to the Fallkill Trail
    [(-46.6, -18.4), (-42.4, -21.9), (-37.0, -24.5), (-31.6, -26.2), (-26.4, -28.1), (-21.6, -30.0), (-17.2, -32.0), (-12.8, -34.4), (-7.8, -37.6), (-3.8, -40.6), (-1.7, -42.0)],
    [(3.4, -45.2), (6.0, -47.3), (8.4, -49.2)],
    # Past the bridge, on both sides as far as the fork
    [(16.8, -48.1), (20.6, -50.0), (25.6, -51.4), (30.2, -52.4), (34.2, -52.8), (40.0, -50.4)],
    [(14.6, -53.7), (18.6, -55.4), (24.2, -57.0), (28.0, -57.8), (33.2, -59.4), (39.0, -61.8), (45.4, -64.6), (54.0, -68.4)],
    [(42.9, -55.4), (48.0, -58.2), (55.0, -61.2)],
    # The path from the north and on under the elms, on the side of the water
    [(-12.4, 131.2), (-19.0, 124.8), (-25.6, 117.4), (-30.6, 110.8), (-33.4, 106.3), (-36.0, 100.9), (-38.0, 95.6), (-39.8, 90.9), (-41.6, 86.3), (-43.7, 80.7), (-45.3, 76), (-46.4, 71.4), (-47.3, 65), (-47.6, 58), (-47.9, 50), (-48.0, 38), (-47.9, 29.5), (-47.2, 26.2)]]
# Low posts with two cables, out in the water round the beach
CABLES = [[(-43.2, 26.1), (-39.9, 26.4), (-36.1, 24.9), (-33.9, 22.7), (-33.1, 20.2), (-31.8, 14.2), (-33.9, 8.1), (-35.8, 4.9), (-41.6, 6.1)]]
CABLE_HIGH = 0.62

# Benches of the kind there is all over the parks of the city, with cast ends and slats: where each is, and which way whoever
# sits on it looks, in degrees to the left of east
BENCHES = [(-46.5, 9.9, 62), (-49.0, 10.9, 62), (4.9, -47.2, 53), (-54.9, 33.5, 0), (-55.0, 41.5, 0), (24.6, -51.9, -104)]
# Waste baskets, of steel wire
BASKETS = [(-48.6, 24.7), (-48.0, 25.3), (-54.0, 27.4), (42.3, -55.8), (-47.9, 66.2)]

# Boulders by the way: where, how far across, how high, and by how many degrees each is turned
BOULDERS = [
    (-44.6, 24.9, 1.7, 0.85, 20), (-46.6, 25.2, 1.2, 0.62, 80), (-41.4, 5.9, 1.9, 0.9, 130), (-40.2, 7.4, 1.1, 0.5, 10), (-42.9, 7.3, 1.0, 0.45, 60),
    # The one that people sit on, against the fence at the fork
    (36.2, -59.7, 0.95, 0.62, 25), (38.2, -60.6, 0.6, 0.35, 70),
    (8.9, -43.6, 0.95, 0.55, 40), (7.6, -42.6, 0.6, 0.36, 100), (17.4, -47.3, 1.0, 0.6, 15), (8.0, -50.4, 0.9, 0.5, 75), (16.6, -53.6, 0.8, 0.46, 45),
    (-15.0, -35.2, 1.4, 0.8, 30), (-22.4, -32.6, 0.9, 0.5, 70), (-6.4, -40.6, 1.1, 0.6, 110), (-28.4, -30.6, 0.7, 0.4, 15), (24.0, -59.4, 1.2, 0.7, 55), (12.2, -56.9, 1.5, 0.85, 95), (4.9, -51.2, 1.0, 0.5, 20)]
# Logs that were left to lie: from where to where, and how thick
LOGS = [
    ((-12.4, -37.9), (-8.2, -42.9), 0.24), ((-24.6, -31.8), (-18.4, -34.9), 0.19), ((36.4, -61.4), (31.4, -62.9), 0.27), ((0.4, -49.0), (-3.6, -47.2), 0.17), ((-35.6, -28.6), (-31.4, -31.8), 0.21),
    ((21.8, -58.6), (27.2, -60.2), 0.16), ((25.6, -43.8), (31.6, -46.9), 0.2), ((-33.4, -13.6), (-29.6, -15.4), 0.15)]


# Boulders that the trail goes round or was laid up against: how far along it, how far to the left of the middle, how far across,
# how high, and which way each is turned. The first are the ones in the pictures, by the still water
TRAILSIDE = [
    (7.5, 2.5, 1.3, 0.6, 20), (14.5, 3.0, 2.1, 0.75, 145), (17.8, -2.0, 1.35, 0.55, 70), (24.0, 2.4, 1.0, 0.5, 10), (31.5, -2.5, 1.5, 0.8, 100), (43.0, 2.2, 0.9, 0.45, 60), (52.5, -2.6, 1.7, 0.95, 35), (54.4, -3.4, 1.0, 0.55, 80),
    (66.0, 2.7, 1.4, 0.7, 120), (83.5, -2.3, 1.1, 0.5, 15), (94.0, 3.2, 1.8, 0.9, 50), (109.0, -2.4, 1.0, 0.5, 130), (127.5, 2.3, 1.2, 0.6, 85)]
# Rhododendrons by the first bend of it: where, how high, and how far out
RHODODENDRONS = [(-19.6, -51.6, 2.3, 1.35), (-22.4, -51.9, 1.9, 1.2), (-13.4, -46.6, 1.7, 1.0), (4.6, -57.9, 1.6, 0.95)]
# Where there are no logs along it: to the left or to the right, from how far along to how far
OPENINGS = {1: [(33.0, 36.4), (69.0, 72.6), (112.0, 115.6)], -1: [(8.4, 11.8), (56.0, 59.4), (96.0, 99.4), (133.0, 136.4)]}


def beside(line, s, out):
    """A place so far to the left of a line, so many meters along it."""
    p, q = line.interpolate(max(0, s - 0.4)), line.interpolate(min(line.length, s + 0.4))
    x, y = q.x - p.x, q.y - p.y
    middle, long = line.interpolate(s), np.hypot(x, y)
    return middle.x - y / long * out, middle.y + x / long * out


def edging(line, trunks, rocks):
    """The logs that the trail is laid between: like LOGS.

    They are what was cut or had come down in these woods, as long as they came, one against the next on either side. Each is
    held to a split stake or two with wire. Where there is a tree or a boulder that does for an edge instead."""
    rng = np.random.default_rng(2023)
    standing = [(x, y, r) for x, y, r in [*trunks, *((x, y, across * 0.45) for x, y, across, *_ in rocks)] if line.distance(Point(x, y)) < 3]
    logs = []
    for side in (1, -1):
        s = 3.4
        while s < line.length - 3.2:
            gap = next((b for a, b in OPENINGS[side] if a - 0.6 < s < b), None)
            if gap:
                s = gap
                continue
            until = min([a for a, _ in OPENINGS[side] if a > s] + [line.length - 2.4])
            long, thick = min(rng.uniform(1.5, 4.6), until - s), rng.uniform(0.085, 0.185)
            for _ in range(8):
                a, b = (np.array(beside(line, at, side * (1.06 + thick + rng.uniform(0, 0.09)))) for at in (s, s + long))
                log = LineString([a, b])
                # One that is too long for the bend would lie across the trail
                inside = line.distance(log.interpolate(0.5, normalized=True)) < 1.0 + thick * 0.8
                if not inside and all(log.distance(Point(x, y)) > r + thick * 0.8 for x, y, r in standing):
                    break
                long *= 0.72
            else:
                s += 0.5
                continue
            if long > 0.7:
                a, b = (a, b) if rng.random() < 0.6 else (b, a)
                logs.append((tuple(a.round(2)), tuple(b.round(2)), round(thick, 3)))
            s += long + (rng.uniform(0.02, 0.16) if rng.random() < 0.75 else rng.uniform(0.3, 1.0))
    return logs


def windfall(line, trunks, off):
    """What has come down on either side of it and was left: like LOGS. `off` is where none can lie."""
    rng = np.random.default_rng(1995)
    logs = []
    while len(logs) < 17:
        s, side, turn, long, thick = rng.uniform(16, line.length - 8), rng.choice([-1, 1]), rng.uniform(0, np.pi), rng.uniform(2.2, 8.5), rng.uniform(0.09, 0.24)
        x, y = beside(line, s, side * rng.uniform(3.4, 15))
        across = np.array([np.cos(turn), np.sin(turn)]) * long / 2
        log = LineString([(x - across[0], y - across[1]), (x + across[0], y + across[1])])
        if line.distance(log) < 2.1 or log.distance(off) < 0.7 or any(log.distance(Point(a, b)) < r + thick + 0.1 for a, b, r in trunks) or any(log.distance(LineString(l[:2])) < 1 for l in logs):
            continue
        logs.append((tuple(np.round(log.coords[0], 2)), tuple(np.round(log.coords[1], 2)), round(thick, 3)))
    return logs


def falls():
    """The rocks that the two falls come down over, and those along the still water between: like BOULDERS.

    The photograph shows a horseshoe of pale boulders round the head of the stream, from (-14, -73) round to (-2, -72)."""
    rng = np.random.default_rng(1868)
    rocks = []

    def pile(line, wide, many, low, high):
        line = LineString(line)
        for _ in range(many):
            p, t = line.interpolate(rng.random(), normalized=True), rng.random()
            size = low + (high - low) * t**1.8
            x, y = p.x + rng.normal(0, wide / 2), p.y + rng.normal(0, wide / 2)
            rocks.append((round(x, 2), round(y, 2), round(size, 2), round(size * rng.uniform(0.45, 0.75), 2), int(rng.integers(0, 180))))

    pile([(-14, -72.5), (-13.6, -76), (-12.4, -79.4), (-10.4, -83.6)], 1.7, 46, 0.6, 2.1)
    pile([(-2.2, -71.6), (-3.2, -75.6), (-4.8, -79.0), (-6.8, -83.8)], 1.7, 46, 0.6, 2.1)
    # In the falls the water runs between them
    pile([(-8.7, -84.6), (-8.6, -77.2)], 1.5, 26, 0.4, 1.2)
    pile([(12.8, -45.6), (13.6, -43.0), (14.4, -40.0)], 1.0, 20, 0.5, 1.5)
    pile([(17.4, -45.6), (17.9, -43.0), (18.6, -39.6)], 1.0, 20, 0.5, 1.5)
    pile([(14.9, -44.9), (16.6, -40.4)], 0.9, 15, 0.35, 0.95)
    pile([(-11.6, -72), (-12.4, -66), (-11.8, -62), (-9.6, -58), (-8.4, -53.4), (-5.6, -50.8), (0, -51), (6, -51.4)], 0.8, 30, 0.35, 1.0)
    pile([(-4.8, -71), (-2.8, -66), (0, -61), (2, -57.8), (6, -56.2), (12.6, -53.6)], 0.8, 26, 0.35, 1.0)
    return rocks


# ---- What the ground is like

# The Long Meadow, which is mown, and the bays of lawn that run up to the path from it
MEADOW = Polygon([(-300, -290), (-300, 128), (-215, 112), (-150, 78), (-104, 28), (-90, 14.2), (-80, 10.4), (-73, 7.2), (-68.4, 4.4), (-65.4, 1.6), (-64.6, -1), (-65.8, -5), (-69.2, -9.6), (-73, -15.2), (-75.6, -22),
                  (-76.3, -40), (-76, -60), (-84, -90), (-108, -130), (-150, -175), (-185, -290)])
# and between the two paths that go south of the junction, which is fenced in and nobody mows
WEDGE = Polygon([(-58.6, -9.4), (-54.8, -10.6), (-50.6, -13.8), (-46.8, -17.6), (-44.6, -21.4), (-47.6, -26.6), (-54, -31), (-62, -33.6), (-71.2, -34.4), (-71.4, -28), (-69.6, -20.2), (-66.2, -12.8), (-62.2, -10.4)])
# The lawns to the north, on either side of the path that goes off to the west. They are mown too, but trodden thin under the trees
LAWNS = [Polygon([(-50.6, 79.2), (-54.3, 91), (-58.8, 102.4), (-64.6, 112), (-72.2, 120.6), (-82.6, 130.8), (-95, 140.4), (-108, 153), (-88, 180), (-40, 210), (40, 210), (26, 161.2), (10.6, 152.4), (-0.6, 146.8), (-8.4, 140), (-18.2, 129.8), (-27.6, 118.8), (-34.6, 109.8), (-36.8, 106.0), (-40.8, 95.9), (-44.4, 87.6), (-47.6, 79.9)]),
         Polygon([(-57.4, 82.6), (-62.6, 96), (-68.4, 107.6), (-76, 116.6), (-86.4, 127.2), (-96, 122), (-118, 108), (-150, 92), (-150, 79.4), (-104, 29.4), (-108, 60), (-92, 84), (-70, 92)])]
# Where the edges of the walk are let grow, in meters along it: from the end of the beach until the woods close over it
WEEDY = (97, 154)
# The bank under the elms, which has more bare earth than grass
UNDER_ELMS = Polygon([(-104, 29), (-90, 18), (-80, 14.4), (-70, 13.2), (-62, 15.1), (-57.6, 18.1), (-54.6, 21.4), (-53.5, 26), (-53.3, 50), (-54.2, 66), (-55.2, 73), (-57.4, 82.6), (-70, 92), (-92, 84), (-108, 60)])
# The worn strip on the inside of each bend, where feet and wheels cut the corner
WORN = [LineString([(-80, 9.9), (-73, 6.7), (-68, 3.8), (-64.8, 0.6), (-64.2, -2.2), (-65.6, -6), (-69.6, -11), (-73.6, -16.8)]).buffer(0.75),
        LineString([(-71, 13.6), (-65, 14.6), (-59.4, 17.4), (-55.6, 21.4)]).buffer(0.8),
        LineString([(-47.2, 24.4), (-48.9, 25.6), (-49.4, 28.8)]).buffer(1.0),
        LineString([(-49.4, -14.9), (-46.4, -17.9)]).buffer(0.6)]

