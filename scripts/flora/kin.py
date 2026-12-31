"""Trees made out of the leaves of others, for those that the lidar has none of."""

import math

import numpy as np

from grid import own_numbers
from species import BUSHES, EVERGREEN, SMALL


class Kin:
    """The trees as the laser struck them. One that it missed is like whichever of its kind has most nearly its shape."""

    def __init__(self, grove, clumps):
        self.grove, self.struck = grove, clumps
        self.trees = [k for k, t in grove.trees.items() if not t.get("planted")]
        self.as_struck = {k: dict(grove.trees[k]) for k in self.trees}
        self.many = np.bincount(clumps[:, 8].astype(int), minlength=max(grove.trees) + 1)

    def like(self, name, a, b, high, wide, **more):
        """Plants one, with the leaves of whichever is most like it."""
        trees, as_struck, many = self.grove.trees, self.as_struck, self.many
        rng = own_numbers(a, b, high)
        k, base = self.grove.plant_one(name, a, b, high, wide, **more)
        if high < 8 or name in SMALL:
            return self.young(k, name, a, b, base, high, wide, rng)
        alike = lambda t: abs(math.log(t["H"] / high)) + 0.6 * abs(math.log(t["R"] / t["H"] * high / wide)) + 0.004 * abs(t["away"] - trees[k]["away"]) + 0.5 * (t["name"] != name)
        models = [j for j in self.trees if as_struck[j]["H"] > 8 and many[j] > min(7 * high * wide, 160) and as_struck[j]["name"] not in EVERGREEN]
        model = min(models, key=lambda j: alike(as_struck[j]))
        leaves, tree = self.struck[self.struck[:, 8] == model].copy(), as_struck[model]
        heart, turn = np.median(leaves[:, :2], 0), rng.random() * 6.283
        turned = np.array([[math.cos(turn), -math.sin(turn)], [math.sin(turn), math.cos(turn)]])
        out = (leaves[:, :2] - heart) @ turned.T
        leaves[:, :2] = np.array([a, b]) + out * wide / np.percentile(np.hypot(*out.T), 90)
        leaves[:, 2] = base + (leaves[:, 2] - self.grove.land.height_at(tree["x"], tree["y"])) * high / tree["H"]
        leaves[:, 3:5] = leaves[:, 3:5] @ turned.T
        leaves[:, 8], leaves[:, 9] = k, leaves[:, 9] * high / tree["H"]
        # As close together as they were, however large it is now
        share = min(1, (high * wide) / (tree["H"] * tree["R"]))
        # It stands in the shade of what kept the laser from it, and has none but on the ends of its boughs
        leaves = leaves[(leaves[:, 9] > 0.34 * high) & (rng.random(len(leaves)) < share)]
        leaves[:, 6] *= 0.75
        return leaves

    def young(self, k, name, a, b, base, high, wide, rng):
        """A small tree: level sprays of leaves in a crown as wide as it is high, on a bare stem or a few of them."""
        low = 0.12 if name in ("hawthorn", "crabapple", "holly") else 0.3 if name in SMALL else 0.36
        many = round(5.2 * wide * high * (1 - low))
        rise, turn = 1 - 2 * (np.arange(many) + 0.5) / many, np.arange(many) * 2.39996 + rng.random() * 6.283
        level = np.sqrt(1 - rise**2)
        deep = 0.5 + 0.52 * rng.random(many) ** 0.6
        # One side of it reached further for the light
        toward = 1 + 0.3 * np.cos(turn - rng.random() * 6.283)
        tier = 0.5 * (1 - low) * high
        up = low * high + tier * (1 + rise * deep)
        if name in ("dogwood", "hawthorn", "hornbeam"):
            apart = 0.75
            up = np.maximum(low * high, np.round(up / apart) * apart + rng.normal(0, 0.09, many))
        narrow = np.where(up > 0.62 * high, 1 - 0.5 * ((up / high - 0.62) / 0.38), 1) if name == "holly" else 1
        out = level * deep * toward * narrow * max(wide - 0.3, 0.3)
        way_out = np.stack([np.cos(turn), np.sin(turn)], 1)
        p = np.c_[np.array([a, b]) + way_out * out[:, None], base + up]
        column = np.ones(many)
        return np.c_[p, way_out * (level * 0.92)[:, None], 0.5 + 0.35 * rise, (0.55 + 0.3 * rise) * column, column * (0.8 if high > 2.6 else 0.5), column * k, up]

    def bush(self, name, a, b, high, wide):
        """Leaves all through a bush, thicker toward the outside of it, on stems that come up from one place."""
        rng = own_numbers(a, b, high)
        k, base = self.grove.plant_one(name, a, b, high, wide)
        many = max(5, round(9 * wide * high * wide**0.5))
        up = 0.16 + 0.84 * rng.random(many) ** 0.8
        turn = np.arange(many) * 2.39996 + rng.random() * 6.283
        level = np.sqrt((1 - ((up - 0.6) / 0.62) ** 2).clip(0.05, 1))
        out = wide * level * (0.45 + 0.55 * rng.random(many) ** 0.5)
        way_out = np.stack([np.cos(turn), np.sin(turn)], 1)
        spots = np.array([a, b]) + way_out * out[:, None]
        column = np.ones(many)
        ground = self.grove.land.height_at(*spots.T)
        return np.c_[spots, np.maximum(base, ground) + up * high, way_out * 0.8, 0.5 * column, 0.45 + 0.5 * up, 0.55 * column, k * column, up * high]


assert set(SMALL).isdisjoint(BUSHES)
