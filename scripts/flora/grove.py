"""Everything that grows, by its number, and the rules for where it may stand and how far it may reach.

The leaves are clumps, in rows of ten numbers: where one is, which way it faces, how much of the sky it
sees, how large it is, the number of its tree, and how high it is over the ground.
"""

import numpy as np
from scipy.spatial import cKDTree
from shapely import contains_xy
from shapely.geometry import LineString

from grid import CELL, NORTH, WEST, cells, drawn
from species import HERBS

# The room that whoever goes by has: so far to each side of the middle of the path, and so high over it
ROOM, HEADROOM = 2.1, 3.1


class Grove:
    def __init__(self, land, rng):
        self.land, self.rng, self.trees = land, rng, {}
        self.way_tree = cKDTree(land.way)
        # Where a tree can come out of the ground, with some of it all round
        self.unpaved = ~drawn([land.paved.buffer(0.35), LineString(land.trail).buffer(1.5)]) & ~land.pool

    def foot_of(self, tree):
        return np.array([tree["x"], tree["y"], float(self.land.height_at(tree["x"], tree["y"]))])

    def rooted(self, tree, reach):
        """Whether there is a place for the trunk of a tree. One that is over a path or the water goes to the nearest ground beside it.

        The laser has the crown, and its middle is only a guess at where the trunk is: a tree that leans out
        over the pool has its middle over the water. No tree here grows out of that."""
        r, c = cells(tree["x"], tree["y"])
        if tree["name"] in HERBS or tree["H"] < 1.6 or self.unpaved[r, c]:
            return True
        out = int(reach / CELL) + 1
        r0, c0 = max(0, r - out), max(0, c - out)
        rr, cc = np.nonzero(self.unpaved[r0 : r + out + 1, c0 : c + out + 1])
        a, b = WEST + (cc + c0 + 0.5) * CELL, NORTH - (rr + r0 + 0.5) * CELL
        away = np.hypot(a - tree["x"], b - tree["y"])
        if not len(away) or away.min() > reach:
            return False
        tree["x"], tree["y"] = float(a[away.argmin()]), float(b[away.argmin()])
        return True

    def plant_one(self, name, a, b, high, wide, **more):
        """A tree or a bush that the lidar did not strike: its number, and how high the ground is under it."""
        k = max(self.trees, default=0) + 1
        away = float(self.land.from_route[cells(a, b)])
        self.trees[k] = dict(x=a, y=b, H=high, R=wide, name=name, away=away, planted=True, **more)
        return k, float(self.land.height_at(a, b))

    def cleared(self, clumps):
        """Without what would be in the way of whoever goes by."""
        way_high = self.land.way_high
        off, k = self.way_tree.query(clumps[:, :2])
        clumps = clumps[(off > ROOM) | (clumps[:, 2] > way_high[k] + HEADROOM) | (clumps[:, 2] < way_high[k] - 0.8)]
        # On the other paths too, and on the slabs of the beach
        paved = contains_xy(self.land.paved, clumps[:, 0], clumps[:, 1])
        return clumps[~paved | (clumps[:, 9] > 2.7)]

    def beside(self, p, reach):
        """Moves a point off the path, to one side, if it is on it."""
        away, k = self.way_tree.query(p[:2])
        if away >= reach:
            return p
        out = np.array(p, float)
        out[:2] = self.land.way[k] + (out[:2] - self.land.way[k]) / max(away, 0.05) * reach
        return out

    def over(self, p):
        """Lifts a branch that crosses the path over the heads of the people on it.

        That is where no leaves are left, so none of the wood that goes to leaves is lifted off them. Toward
        the edge it is lifted less, and what is under the boards of the bridge stays there."""
        away, k = self.way_tree.query(p[:2])
        if away < ROOM and p[2] > self.land.way_high[k] - 0.3:
            p[2] = max(p[2], self.land.way_high[k] + HEADROOM * min(1, (ROOM - away) / 0.6))
        return p
