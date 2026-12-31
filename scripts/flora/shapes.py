"""Where the trunk of a tree goes that has a single one all the way up."""

import numpy as np


def leaning(tree, leaves):
    """How far to the east and to the north of its foot the top of a tree that goes up to a point is.

    That is where its highest leaves were struck. No trunk leans by more than one in sixteen, so whatever is
    further off than that is something else."""
    high = leaves[:, 2] - tree["foot"][2]
    off = np.median(leaves[high > 0.9 * high.max(), :2], 0) - tree["foot"][:2]
    return off * min(1, 0.06 * tree["H"] / max(np.hypot(*off), 1e-6))


def axis_of(tree, h):
    """Where the middle of it is at some heights, from its foot. It stands upright, and leans the more the higher."""
    return tree["lean"] * ((np.asarray(h, float) / tree["H"]).clip(0, 1) ** 1.6)[..., None]


def look_up(grove, clumps):
    """Notes where each of those has its foot, and which way it leans."""
    for k, tree in grove.trees.items():
        its = clumps[clumps[:, 8] == k]
        if tree["name"] in ("whitePine", "holly") and len(its):
            tree["foot"] = grove.foot_of(tree)
            tree["lean"] = leaning(tree, its[:, :3])
