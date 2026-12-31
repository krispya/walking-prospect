"""What grows here: the kinds, where each plant stands, and its wood and leaves.

The crowns of the trees are the lidar itself: a clump of leaves goes wherever it struck foliage. Whose they are is
from a count of the trees by the walk. What it did not strike, under the crowns and on the ground, is made to be as
such plants are, and what has come down since is left out. All of it stands on the land, which knows nothing of it.
"""

from dataclasses import dataclass

import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from shapely import intersects, linestrings
from shapely.geometry import MultiLineString

from boughs import grow_wood
from crowns import high_for, name_trees, tell_apart, wide_for
from grid import COLS, ROWS, cells
from grove import Grove
from kin import Kin
from leaves import struck_leaves
from parting import join_slices, part_beside, part_under, root_all
from shapes import look_up
from species import SMALL, known
from undergrowth import low_plants, shrubs


@dataclass
class Planting:
    # Every plant by its number, all their leaves as in grove.py, their wood as in boughs.py, and how many leaves nothing held
    trees: dict
    clumps: np.ndarray
    limbs: list
    loose: int
    # Of every square: how high its leaves are, and whether it is in the shade of any
    canopy: np.ndarray
    shading: np.ndarray


def under(clumps):
    """The ground that has leaves over it, higher than a person."""
    leaves = np.zeros((ROWS, COLS), bool)
    leaves[cells(*clumps[clumps[:, 9] > 2, :2].T)] = True
    return nd.binary_dilation(leaves, iterations=2)


def plant(land, rng):
    """Everything that grows on the land. The order matters: each draws the next of the same numbers."""
    index = np.flatnonzero(land.leafy)
    canopy = np.zeros((ROWS, COLS), np.float32)
    np.maximum.at(canopy, (land.row[index], land.col[index]), land.tall[index])
    # A gap that a pulse went through is no gap between two trees
    canopy = np.maximum(canopy, np.where(canopy < 0.5, nd.median_filter(canopy, 3), 0))
    grove = Grove(land, rng)
    label, counted, hidden = tell_apart(canopy)
    bared = name_trees(grove, canopy, label, counted)
    canopy[bared] = 0
    clumps = np.concatenate(struck_leaves(grove, index, label))
    clumps = clumps[np.isin(clumps[:, 8], list(grove.trees))]
    # One that was counted is there, even where a larger one beside it has been given all of the canopy
    for k, tree in counted.items():
        if not tree.get("stump") and (clumps[:, 8] == k).sum() < 24:
            grove.trees.pop(k, None)
            clumps = clumps[clumps[:, 8] != k]
            hidden.append(tree)

    # What the laser did not strike: the smaller trees that were counted under the larger ones
    kin = Kin(grove, clumps)
    planted = []
    for tree in hidden:
        name = known(tree["kind"]) if tree["kind"] else "blackCherry"
        # In the shade they are slighter than others that are as thick, and those that stay small are broad
        high, wide = high_for(tree["thick"]) * 0.82, wide_for(tree["thick"]) * 0.8
        if name in SMALL:
            high, wide = min(high, 7.5), max(min(wide, 3.6), 1.2)
        planted.append(kin.like(name, tree["x"], tree["y"], max(high, 2.2), wide, set=True, thick=max(tree["thick"], 2) / 200))
    print(len(planted), "counted trees stand under others,", sum(map(len, planted)), "clumps")
    clumps = np.concatenate([clumps, *planted])

    # Which of them belong together
    clumps, parted = part_under(grove, clumps)
    clumps, slices = join_slices(grove, clumps)
    print(parted, "plants stood under others, and", slices, "were slices")
    low = clumps[clumps[:, 9] < 2.6]
    clumps = np.concatenate([clumps, *shrubs(grove, kin, canopy, cKDTree(low[:, :2]))])
    # Whoever looks after the path keeps it clear for people to walk under
    clumps = root_all(grove, grove.cleared(clumps))

    # A tree does not reach over the path for a few leaves that hang low on the other side: that is a bare bough
    feet = np.array([[grove.trees[int(k)]["x"], grove.trees[int(k)]["y"]] for k in clumps[:, 8]])
    over_there = intersects(linestrings(np.stack([feet, clumps[:, :2]], 1)), MultiLineString([land.route, land.trail]))
    clumps = clumps[~(over_there & (clumps[:, 9] < 3.6))]
    clumps = part_beside(grove, clumps)
    look_up(grove, clumps)
    shading = under(clumps)
    clumps = np.concatenate([clumps, *low_plants(grove, canopy)])
    print(len(clumps), "clumps of leaves")
    limbs, clumps, kept = grow_wood(grove, clumps)
    return Planting(grove.trees, clumps[kept], limbs, int((~kept).sum()), canopy, shading)
