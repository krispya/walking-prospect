"""The wood that holds up the leaves: a trunk for each tree, and boughs from it to every part of its crown."""

import math

import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from shapely import contains_xy

import wood as growth
from grid import own_numbers
from shapes import axis_of
from species import HERBS

# How the boughs of whatever has a single trunk leave it. For each meter out, how much lower down the
# trunk than its end a bough begins, how far it arches over the straight way, how thick a trunk is for
# its height, how much of the trunk is bare, and how many boughs there are to a meter of it
# A white pine has lost its lowest boughs, and the rest go out level in tiers and turn up at the ends
SPIRES = dict(whitePine=(0.06, -0.07, 0.019, 0.3, 1.3), holly=(0.1, 0.02, 0.013, 0.05, 2.4))


def unit(v):
    return np.asarray(v, float) / max(np.linalg.norm(v), 1e-6)


class Boughs:
    """The limbs that have grown so far. Each is where it begins and ends, how thick it is there, and its tree."""

    def __init__(self, grove):
        self.grove, self.rng, self.limbs = grove, grove.rng, []

    def bow(self, a, middle, b, wide, tree, pieces=5):
        """A branch that bends: from its foot, through the middle, to its end, and tapering all the way."""
        straight, gap = (a + b) / 2, np.linalg.norm(b - a)
        aside = middle - straight
        # No bough bends back on itself
        pull = straight + 2 * aside * min(1, 0.22 * gap / max(np.linalg.norm(aside), 1e-6))
        t = np.linspace(0, 1, pieces + 1)[:, None]
        line = (1 - t) ** 2 * a + 2 * t * (1 - t) * pull + t * t * b
        # One that crosses the path rises to it slowly, and as slowly comes down past it
        rise = np.array([self.grove.over(p.copy())[2] - p[2] for p in line])
        if rise.max() > 0:
            line[1:, 2] += growth.rising(line, rise, 0.45)[1:]
        girth = np.interp(t[:, 0], np.linspace(0, 1, len(wide)), wide)
        for i in range(pieces):
            self.limbs.append((line[i], line[i + 1], girth[i], girth[i + 1], tree))
        return line

    def grow_spire(self, tree, crown, foot):
        """A trunk that goes all the way up, and boughs that come off it on every side."""
        rng, limbs = self.rng, self.limbs
        H, (lift, arch, stout, bare, many) = tree["H"], SPIRES[tree["name"]]
        # It wanders a little on the way up, and spreads where it goes into the ground
        steps = np.unique(np.r_[0, 0.35, 0.9, np.arange(2.2, H * 0.97, 2.4), H * 0.97])
        sway = nd.gaussian_filter1d(rng.normal(0, 0.012 * H, (len(steps), 2)), 1.6, axis=0) * np.minimum(1, steps / 4)[:, None]
        if "lean" in tree:
            sway += axis_of(tree, steps)
        stem = foot + np.c_[sway, steps]
        thick = tree.get("thick") or stout * H
        girth = thick * (1 - steps / H) ** 0.85 + 0.012 + 0.45 * thick * np.exp(-steps / 0.45)
        limbs.append((foot - [0, 0, 0.4], stem[0], girth[0] * 1.15, girth[0], tree))
        for i in range(len(steps) - 1):
            limbs.append((stem[i], stem[i + 1], girth[i], girth[i + 1], tree))
        if tree["away"] > 100 or not many or len(crown) < 6:
            return
        on_stem = lambda h: np.array([np.interp(h, steps, stem[:, k]) for k in range(3)])
        out = np.hypot(*(crown[:, :2] - np.array([np.interp(crown[:, 2] - foot[2], steps, stem[:, k]) for k in (0, 1)]).T).T)
        # What is far outside the rest was struck on some other tree
        left = out < 1.25 * np.percentile(out, 88)
        low = max(bare * H, np.percentile(crown[:, 2], 3) - foot[2])
        began = []
        for _ in range(int(many * H)):
            if left.sum() < 4:
                break
            # Toward whichever of the leaves that are not on a bough yet is about the furthest out
            k = rng.choice(np.flatnonzero(left)[np.argsort(-out[left])[: max(1, left.sum() // 7)]])
            end, reach = crown[k], max(out[k], 0.4)
            h = end[2] - foot[2] - lift * reach + rng.normal(0, 0.25)
            # No two of them leave from one place: those that would start too low are strung out over the first of the crown
            if h < low:
                h = low + 0.16 * H * rng.random()
            h = min(h, H * 0.94)
            for _ in range(8):
                if all(abs(h - other) > 0.22 for other in began):
                    break
                h = min(h + 0.23, H * 0.95)
            began.append(h)
            a = on_stem(h)
            gap = np.linalg.norm(end - a)
            if a[2] - end[2] > (0.4 if gap > 2 else 0.6) * gap:
                # It would hang straight down
                left &= np.linalg.norm(crown - end, axis=1) > 0.8
                continue
            # Over the path it starts from higher up the trunk too
            need = max(self.grove.over(p.copy())[2] - p[2] for p in a + (end - a) * np.linspace(0, 1, 6)[:, None])
            a = on_stem(min(h + 0.8 * need, H * 0.95))
            middle = (a + end) / 2 + [0, 0, arch * gap] + rng.normal(0, 0.07 * gap, 3) * [1, 1, 0.5]
            thick = min(0.02 + 0.0125 * gap, 0.5 * float(np.interp(h, steps, girth)))
            line = self.bow(a, middle, np.array(end), (thick, thick * 0.62, 0.012), tree)
            # and whatever is close by is on side shoots of it
            away_, at = cKDTree(line).query(crown)
            mine = left & (away_ < (1.0 + 0.12 * gap))
            shoots = np.flatnonzero(mine & (away_ > 0.35))
            for j in rng.permutation(shoots)[: int(2 + 1.4 * gap)]:
                # They leave it one after another, each some way back from what it reaches for
                t = np.clip(at[j] / (len(line) - 1) - 0.4 * rng.random() - 0.08, 0.15, 0.92) * (len(line) - 1)
                start = line[int(t)] + (line[int(t) + 1] - line[int(t)]) * (t % 1)
                gap_ = np.linalg.norm(crown[j] - start)
                # None of them hang straight down
                if gap_ > 2.4 or start[2] - crown[j, 2] > 0.6 * gap_:
                    continue
                self.bow(start, (start + crown[j]) / 2 + [0, 0, 0.10 * gap_] + rng.normal(0, 0.06 * gap_, 3), crown[j], (min(thick * 0.4, 0.034), 0.007), tree, 3)
            left &= ~mine

    def grow(self, tree, crown):
        """Runs branches from the foot of a tree to the middle of each part of its crown."""
        grove, limbs, rng = self.grove, self.limbs, self.rng
        tree["x"], tree["y"] = grove.beside(np.array([tree["x"], tree["y"]]), 2.7)
        if not tree.get("set"):
            grove.rooted(tree, tree["R"] + 1)
        foot = grove.foot_of(tree)
        name, H, tree["foot"], known = tree["name"], tree["H"], foot, None
        if name in SPIRES:
            self.grow_spire(tree, crown, foot)
            return
        # The further from the walk, the longer the steps and the fewer the twigs
        stride, finest = (1, 0.019) if tree["away"] < 45 else (1.7, 0.042) if tree["away"] < 80 else (2.6, 0.085)
        step = max(min(0.45, 0.15 * H), 0.045 * H + 0.08) * stride
        # The stems of a bush are no thicker than the twigs of a tree
        finest = min(finest, 0.0045 * H) if tree["away"] < 45 else finest
        if name in growth.WANDERS and H > 7:
            known = growth.wandering(name, H, np.median(crown[:, :2], 0) - foot[:2], rng, float(np.clip(2.3 - 5.5 * (tree.get("thick") or 0.24), 1, 1.8)))
        if known is not None:
            tree["traced"] = growth.traced(foot, known)
        limbs.extend((*length, tree) for length in growth.colonize(foot, crown, name, H, step, finest, rng, grove.over, known, tree.get("thick")))

    def hold(self, tree, crown, mine):
        """Runs a bough to whatever leaves are far from all the wood of their tree, and says which are too few to be worth one."""
        kept = np.ones(len(crown), bool)
        t = np.linspace(0, 1, 6)[:, None]
        wood = np.vstack([a + (b - a) * t for a, b, *_ in mine])
        runs = np.vstack([np.repeat(unit(b - a)[None], len(t), 0) for a, b, *_ in mine])
        for _ in range(40):
            gap, at = cKDTree(wood).query(crown)
            # Leaves hold on to one another over a step or so. See twigs.ts.
            held = gap < 1.7
            groups = growth.groups(crown, 1.5)
            loose = np.flatnonzero(kept & ~np.isin(groups, np.unique(groups[held])))
            far = loose if len(loose) else np.flatnonzero(kept & (gap > 2.9))
            if not len(far):
                break
            near_by = np.flatnonzero(kept & (np.linalg.norm(crown - crown[far[gap[far].argmax()]], axis=1) < 2.2))
            k = near_by[np.argmin(np.linalg.norm(crown[near_by] - crown[near_by].mean(0), axis=1))]
            if len(near_by) < 5 or gap[k] > 7:
                kept[near_by if len(near_by) < 5 else far[groups[far] == groups[k]] if len(loose) else near_by] = False
                continue
            # From where it goes on much as the wood there does, and does not turn back
            b = self.grove.over(growth.drawn_in(crown[k], tree["foot"], tree["name"], tree["H"]))
            there = b - wood
            far = np.linalg.norm(there, axis=1)
            a = wood[np.argmin(far * (1.7 - (there * runs).sum(1) / np.maximum(far, 1e-6)) + 0.5 * (there[:, 2] < -0.6 * far) * far)]
            reach = np.linalg.norm(b - a)
            thick = 0.012 + 0.009 * reach
            line = self.bow(a, (a + b) / 2 + [0, 0, 0.10 * reach] + self.rng.normal(0, 0.05 * reach, 3), b, (thick, thick * 0.6, 0.008), tree, 4)
            ways = np.array([unit(v) for v in np.diff(line, axis=0)])
            wood = np.vstack([wood, line, (line[1:] + line[:-1]) / 2])
            runs = np.vstack([runs, ways[:1], ways, ways])
        return kept


# How high leaves are that do not stand on the ground, and how far from any wood they can be. In step with twigs.ts
OVERHEAD, TWIG = 2.6, 3.4


def grow_wood(grove, clumps):
    """The limbs of every tree, and the leaves in the order of their trees, with which of them are held."""
    trees = grove.trees
    order = np.argsort(clumps[:, 8], kind="stable")
    clumps = clumps[order]
    starts = np.searchsorted(clumps[:, 8], sorted(trees))
    ends = np.searchsorted(clumps[:, 8], sorted(trees), side="right")
    kept, boughs = np.ones(len(clumps), bool), Boughs(grove)
    for (k, tree), a, b in zip(sorted(trees.items()), starts, ends):
        tree["clumps"] = b - a
        # Numbers of its own, for no other tree to grow differently when one does
        boughs.rng = own_numbers(tree["x"], tree["y"], tree["H"])
        # From close by it shows that a bush too has branches, and that they come up from one place
        if b > a and tree["away"] < 170 and tree["name"] not in HERBS and (tree["H"] > 2.6 or tree["H"] > 0.8 and tree["away"] < 45):
            before = len(boughs.limbs)
            boughs.grow(tree, clumps[a:b, :3])
            if tree["away"] < 45 and len(boughs.limbs) > before:
                kept[a:b] = boughs.hold(tree, clumps[a:b, :3], boughs.limbs[before:])
    in_the_way = [(t["name"], *np.round(t["foot"][:2], 1)) for t in trees.values() if "foot" in t and t["name"] not in HERBS and t["H"] > 1.6 and contains_xy(grove.land.paved, *t["foot"][:2])]
    assert not in_the_way, f"these grow out of a path: {in_the_way}"
    limbs = growth.bend(boughs.limbs, grove.over)
    held = np.flatnonzero(kept)
    limbs, lost = growth.trim(limbs, clumps[held, :3], np.array([id(trees[int(k)]) for k in clumps[held, 8]]))
    kept[held[lost]] = False
    # and none of it is further out than its plant goes, whatever it reached for or however it bent
    held = np.flatnonzero(kept)
    limbs, lost = growth.confine(limbs, clumps[held, :3], np.array([id(trees[int(k)]) for k in clumps[held, 8]]))
    kept[held[lost]] = False
    assert not growth.strays(limbs), "some wood is further out than its plant may go"
    # What is over people's heads and still further from its own wood than a twig goes would hang in the air
    own = {}
    for a, b, _, _, tree in limbs:
        own.setdefault(id(tree), []).append(np.linspace(a, b, 2 + int(math.dist(a, b) / 0.5)))
    for (k, tree), a, b in zip(sorted(trees.items()), starts, ends):
        up = a + np.flatnonzero(clumps[a:b, 9] > OVERHEAD)
        if len(up) and tree["away"] < 45 and tree["name"] not in HERBS:
            kept[up] &= cKDTree(np.concatenate(own[id(tree)])).query(clumps[up, :3])[0] < TWIG if id(tree) in own else False
    return limbs, clumps, kept
