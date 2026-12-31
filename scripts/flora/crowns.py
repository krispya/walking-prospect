"""Which tree each bit of canopy belongs to, and of what kind that is.

Nearly every tree by the walk was counted: where its trunk is, how thick that is, and what kind it is. The laser
has the crowns, from above. So the canopy is shared out among the trunks under it, the more to one the thicker
it is, and what is over none of them is a tree of the woods, named by what grows there.
"""

import math

import numpy as np
from scipy import ndimage as nd
from skimage.feature import peak_local_max
from skimage.segmentation import watershed

import survey
from grid import CELL, COLS, NORTH, ROWS, WEST, cells
from species import known

# How much further out than most trees of its girth one may still have leaves
REACHES = 1.4


def wide_for(thick):
    """How far out from a trunk its crown goes, for how thick it is in centimeters."""
    return 1.1 + 0.082 * thick


def high_for(thick):
    """and how tall it is."""
    return 2.4 + 29 * (1 - math.exp(-0.031 * thick))


def tell_apart(canopy):
    """The number of the tree that is over each square, and which trees those are that were counted, by their numbers."""
    smooth = nd.gaussian_filter(canopy, 1.7)
    peaks = peak_local_max(smooth, min_distance=5, threshold_abs=1.0)
    marks = np.zeros((ROWS, COLS), int)
    marks[tuple(peaks.T)] = np.arange(1, len(peaks) + 1)
    pieces = watershed(-smooth, marks, mask=canopy > 0.5)
    # A low saddle between two tops makes them one crown
    parent = np.arange(len(peaks) + 1)

    def root(k):
        while parent[k] != k:
            parent[k] = parent[parent[k]]
            k = parent[k]
        return k

    saddles = {}
    for a, b, ha, hb in ((pieces[:-1], pieces[1:], smooth[:-1], smooth[1:]), (pieces[:, :-1], pieces[:, 1:], smooth[:, :-1], smooth[:, 1:])):
        m = (a != b) & (a > 0) & (b > 0)
        for i, j, h in zip(a[m], b[m], np.minimum(ha[m], hb[m])):
            key = (min(i, j), max(i, j))
            saddles[key] = max(saddles.get(key, 0), h)
    tops = np.r_[0, smooth[tuple(peaks.T)]]
    for (i, j), h in sorted(saddles.items(), key=lambda s: -s[1]):
        i, j = root(i), root(j)
        if i != j and min(tops[i], tops[j]) - h < 0.07 * min(tops[i], tops[j]) and np.hypot(*(peaks[i - 1] - peaks[j - 1])) * CELL < 6:
            i, j = (i, j) if tops[i] >= tops[j] else (j, i)
            parent[j] = i
    label = np.array([root(k) for k in range(len(parent))])[pieces]

    counted = [dict(tree) for tree in survey.census() if tree["thick"]]
    for tree in counted:
        # One that stands under others has none of the canopy. The laser went through that, and may have missed it
        r, c = cells(tree["x"], tree["y"])
        over = canopy[max(0, r - 4) : r + 5, max(0, c - 4) : c + 5]
        tree["under"] = not tree.get("stump") and bool(np.median(over) > 1.4 * high_for(tree["thick"]) or over.max() < 0.45 * high_for(tree["thick"]))
    holders = [tree for tree in counted if not tree["under"]]
    wide = np.array([wide_for(tree["thick"]) for tree in holders])
    at = np.array([(tree["x"], tree["y"]) for tree in holders])
    r, c = np.nonzero(label)
    here = np.stack([WEST + (c + 0.5) * CELL, NORTH - (r + 0.5) * CELL], 1)
    whose, share = np.full(len(here), -1), np.full(len(here), np.inf)
    for some in np.array_split(np.arange(len(here)), 40):
        away = np.hypot(here[some, None, 0] - at[None, :, 0], here[some, None, 1] - at[None, :, 1]) / wide[None]
        whose[some], share[some] = away.argmin(1), away.min(1)
    # A piece of canopy that is all close to one trunk goes with it as a whole
    piece = pieces[r, c]
    for k in range(1, len(peaks) + 1):
        its = np.flatnonzero(piece == k)
        if not len(its):
            continue
        near = whose[its][share[its] < REACHES]
        if len(near) > 0.45 * len(its) and share[its].mean() < REACHES:
            continue
        share[its[share[its] > 0.9]] = np.inf
    first = len(peaks) + 1
    held = share < np.inf
    label[r[held], c[held]] = first + whose[held]
    return label, {first + k: tree for k, tree in enumerate(holders)}, [tree for tree in counted if tree["under"]]


def draw_at(x, y):
    """A number from 0 to 1 of its own for each place."""
    return (math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1


def by_share(draw, *shares):
    """One of some names, each as likely as it is common."""
    for name, share in shares:
        if draw < share:
            return name
        draw -= share
    return shares[-1][0]


def brush(land, x, y, high):
    """What a bush is likely to be, or a young tree, for where it stands."""
    draw, (r, c) = draw_at(x, y), cells(x, y)
    if land.from_water[r, c] < 5:
        if high > 3.4:
            return by_share(draw, ("redMaple", 0.3), ("sweetgum", 0.16), ("elm", 0.24), ("willow", 0.16), ("dogwood", 0.14))
        return by_share(draw, ("viburnum", 0.52), ("willow", 0.14), ("spicebush", 0.34))
    if high > 3.4:
        return by_share(draw, ("blackCherry", 0.3), ("elm", 0.28), ("hornbeam", 0.12), ("dogwood", 0.12), ("sugarMaple", 0.1), ("hackberry", 0.08))
    return by_share(draw, ("spicebush", 0.42), ("viburnum", 0.34), ("jetbead", 0.24))


def tree_of_the_woods(land, x, y, high, green):
    """What a tree that nobody counted is likely to be: as those are that were, of its height."""
    if green > 0.24 and high > 4:
        return "whitePine" if high > 12 else "holly"
    draw, (r, c) = draw_at(x, y), cells(x, y)
    if high < 11 or land.islet[r, c]:
        return brush(land, x, y, high)
    if high < 19:
        return by_share(draw, ("blackCherry", 0.3), ("elm", 0.2), ("redMaple", 0.14), ("sugarMaple", 0.1), ("sweetgum", 0.1), ("redOak", 0.08), ("hackberry", 0.08))
    return by_share(draw, ("redOak", 0.27), ("tulipTree", 0.2), ("pinOak", 0.15), ("sweetgum", 0.12), ("elm", 0.08), ("ash", 0.06), ("beech", 0.06), ("sugarMaple", 0.06))


def name_trees(grove, canopy, label, counted):
    """Puts every tree in the grove. Says where the ground was only under one that has come down since the laser saw it."""
    land, trees = grove.land, grove.trees
    bared = np.zeros((ROWS, COLS), bool)
    for k, s in enumerate(nd.find_objects(label), 1):
        if s is None:
            continue
        m = label[s] == k
        h = canopy[s][m]
        tree = counted.get(k)
        if tree and tree.get("stump"):
            bared[s][m] = True
            continue
        r, c = np.nonzero(m)
        w = np.maximum(h, 0.1) ** 2
        x = WEST + (s[1].start + (c * w).sum() / w.sum() + 0.5) * CELL
        y = NORTH - (s[0].start + (r * w).sum() / w.sum() + 0.5) * CELL
        H, area = float(np.percentile(h, 98)), len(h) * CELL**2
        if area < 0.8 or H < 0.7:
            continue
        rr, cc = cells(x, y)
        if tree:
            x, y = tree["x"], tree["y"]
            name = known(tree["kind"]) if tree["kind"] else tree_of_the_woods(land, x, y, H, 0)
            trees[k] = dict(x=x, y=y, H=H, R=math.sqrt(area / math.pi), name=name, away=float(land.from_route[rr, cc]), set=True, thick=tree["thick"] / 200)
            continue
        name = tree_of_the_woods(land, x, y, H, float(np.median(land.green[s][m])))
        trees[k] = dict(x=x, y=y, H=H, R=math.sqrt(area / math.pi), name=name, away=float(land.from_route[rr, cc]))
    tally = {}
    for t in trees.values():
        if t["away"] < 60 and t["H"] > 4:
            tally[t["name"]] = tally.get(t["name"], 0) + 1
    print("Trees within 60 m:", dict(sorted(tally.items(), key=lambda one: -one[1])), "and", sum(bool(t.get("set")) for t in trees.values()), "of all of them were counted")
    print(round(bared.sum() * CELL**2), "m2 of canopy have come down since")
    return bared


