"""How the wood of a tree grows into the leaves that the laser struck."""

import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

from species import BUSHES, HERBS

# How each kind goes up. One that has a leader keeps its trunk nearly to the top. The rest part, low
# down, into about so many. The other numbers are how high they do, for the height of the tree, how much
# a branch goes on as it went, and how much it turns up.
LEADER, PARTED, SHRUB = "leader", "parted", "shrub"
HABITS = dict(
    redOak=(PARTED, 4, 0.34, 0.8, 0.10), pinOak=(LEADER, 1, 0.26, 0.85, 0.0), whiteOak=(PARTED, 4, 0.24, 0.7, 0.05), tulipTree=(LEADER, 1, 0.42, 0.95, 0.26), sweetgum=(LEADER, 1, 0.3, 0.9, 0.16),
    blackCherry=(PARTED, 2, 0.36, 0.8, 0.2), elm=(PARTED, 4, 0.28, 1.0, 0.3), hackberry=(PARTED, 4, 0.28, 0.8, 0.12), redMaple=(PARTED, 4, 0.26, 0.95, 0.34), sugarMaple=(PARTED, 5, 0.24, 0.95, 0.38),
    beech=(LEADER, 1, 0.18, 0.8, 0.1), sycamore=(LEADER, 1, 0.3, 0.7, 0.12), ash=(LEADER, 1, 0.32, 0.92, 0.26), linden=(LEADER, 1, 0.22, 0.85, 0.18), birch=(PARTED, 3, 0.1, 1.0, 0.28),
    cottonwood=(LEADER, 1, 0.28, 0.9, 0.22), willow=(PARTED, 5, 0.1, 0.9, 0.16), locust=(PARTED, 3, 0.38, 0.7, 0.2), hornbeam=(PARTED, 3, 0.14, 0.85, 0.2), hawthorn=(PARTED, 4, 0.18, 0.65, 0.04),
    dogwood=(PARTED, 4, 0.2, 0.7, 0.0), crabapple=(PARTED, 4, 0.2, 0.7, 0.1), spicebush=(SHRUB, 6, 0.05, 0.85, 0.15), viburnum=(SHRUB, 7, 0.04, 0.95, 0.25), jetbead=(SHRUB, 7, 0.04, 0.8, 0.08), rhododendron=(SHRUB, 6, 0.05, 0.75, 0.05))
# What is not here has none: a tree that nobody could name goes up as a cherry does
OTHER = HABITS["blackCherry"]
# How much a bough may turn from one step to the next: the cosine of 28 degrees
STRAIGHT = 0.883
# and how far from the way the wood goes it may leave it: of 60
FORWARD = 0.5
SPIRES = ("whitePine", "holly")
# How far out from its foot each goes where it is widest, for its height. An elm is as broad as it is tall.
SPREAD = {LEADER: 0.5, PARTED: 0.65, SHRUB: 0.9}
BROAD = dict(elm=0.72, whiteOak=0.75, pinOak=0.55, beech=0.6, sycamore=0.6, hawthorn=0.75, dogwood=0.75, crabapple=0.75, hornbeam=0.75)
# and how far past the end of the wood the leaves on it hang
HANG = 0.8

unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def outmost(name, H, up):
    """How far out from its foot a plant may go at some height above it. No wood of it is further out than that.

    A bough that starts low is short, however far off there are leaves: those are on some other plant. Only
    from half of the way up do boughs go out as far as the kind does. What goes up to a point is widest low
    down, but not at the ground, and a thicket comes up in many places, each of them no wider than this."""
    up = np.clip(up, 0, None)
    if name in SPIRES:
        return np.minimum(0.10 * H + 0.25 * np.clip(H - up, 0, None) + 0.8, 1.5 + 2.2 * up)
    habit = SHRUB if name in HERBS else HABITS.get(name, OTHER)[0]
    if habit == SHRUB:
        widest = max(SPREAD[SHRUB] * H, 1.2)
    elif H < 5:
        widest = max(SPREAD[PARTED] * H, 1.5)
    else:
        widest = BROAD.get(name, SPREAD[habit]) * H
    return widest * np.clip(0.3 + 1.4 * up / H, 0.3, 1)


def drawn_in(p, foot, name, H):
    """The same place, or the nearest to it that the plant may reach."""
    out = np.hypot(*(p - foot)[:2])
    most = outmost(name, H, p[2] - foot[2])
    if out <= most:
        return p
    q = np.array(p, float)
    q[:2] = foot[:2] + (q - foot)[:2] * most / out
    return q


def groups(points, reach):
    tree = cKDTree(points)
    return connected_components(tree.sparse_distance_matrix(tree, reach))[1]


def split(crown, up, size, name, H):
    """What of the leaves that stand in one crown, seen from above, is some other plant under it or beside it."""
    n = len(crown)
    own = np.ones(n, bool)
    if H < 5 or n < 24 or name in (*BUSHES, *HERBS):
        return own
    # What is no higher than a person, under a grown tree, is brush
    own &= up > min(1.9, 0.15 * H)
    if name in SPIRES:
        # Whatever goes up to a point is narrow, the more so the higher
        heart = np.median(crown[up > 0.5 * H, :2], 0) if (up > 0.5 * H).sum() > 6 else crown[:, :2].mean(0)
        own &= np.hypot(*(crown[:, :2] - heart).T) < 0.10 * H + 0.29 * (H - up) + 0.8
    if own.sum() < 12:
        return np.ones(n, bool)
    which = np.flatnonzero(own)
    parts = groups(crown[which], 1.9 * size)
    main = np.bincount(parts, up[which]).argmax()
    for k in np.unique(parts):
        its = which[parts == k]
        if k != main and up[its].max() < 0.55 * H:
            own[its] = False
    # and only what stands on the ground is a plant of its own
    rest = np.flatnonzero(~own)
    if len(rest):
        parts = groups(crown[rest], 1.9 * size)
        for k in np.unique(parts):
            its = rest[parts == k]
            if up[its].min() > max(1.9, 1.6 * size) or up[its].max() > 0.6 * H:
                own[its] = True
    return own


# How far up the trunk of some goes before it is lost in the crown, for its height, and how far to one side it bends
# on the way, for its length. In the shade by the path a cherry or an elm grows whichever way the light is.
WANDERS = dict(blackCherry=(0.6, 0.034), elm=(0.42, 0.018), hackberry=(0.45, 0.02), redMaple=(0.4, 0.022), locust=(0.6, 0.032), willow=(0.3, 0.05), redOak=(0.42, 0.012), sweetgum=(0.6, 0.012),
               pinOak=(0.6, 0.008), whiteOak=(0.36, 0.018), tulipTree=(0.62, 0.007), sugarMaple=(0.4, 0.018), beech=(0.5, 0.016), sycamore=(0.5, 0.020), ash=(0.55, 0.013), linden=(0.5, 0.016),
               birch=(0.3, 0.030), cottonwood=(0.5, 0.015), hornbeam=(0.35, 0.040))


def wandering(name, H, toward, rng, slim=1.0):
    """A trunk that bends a little, one way and then another, and leans `toward` the middle of its leaves, but no more than trees do.

    A slim one that came up between the others bends the more.
    """
    share, much = WANDERS[name]
    much *= slim
    top = share * H
    up = np.linspace(0, top, max(3, round(top / 0.5) + 1))
    t = up / top
    lean = np.asarray(toward, float) * 0.45
    lean *= min(1, 0.2 * top / max(np.hypot(*lean), 1e-6))
    turn, curl = rng.uniform(0, 2 * np.pi), rng.uniform(1.2, 2.4)
    # The upper of the two bends is off to another side than the lower
    one, two = (np.array([np.cos(a), np.sin(a)]) for a in (turn, turn + curl))
    bow = np.sin(np.pi * np.minimum(t / 0.62, 1)) ** 2
    back = np.sin(np.pi * ((t - 0.38) / 0.62).clip(0, 1)) ** 2
    off = lean * (t**1.5)[:, None] + much * top * rng.uniform(0.7, 1.3) * (bow[:, None] * one + 0.9 * back[:, None] * two)
    return np.c_[off, up]


def _along(line, step):
    """Places about a step apart along a line, from where it begins to its end."""
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    at = np.linspace(0, s[-1], max(2, round(s[-1] / step) + 1))
    return np.array([np.interp(at, s, axis) for axis in line.T]).T


def traced(foot, trunk):
    """Places all along such a trunk, for the rest of the work on its wood to leave that alone."""
    return _along(foot + trunk, 0.1)


def colonize(foot, crown, name, H, step, finest, rng, over, known=None, thick=None):
    """Lengths of wood from the foot of a tree to all parts of its crown: where each begins and ends, and its radii.

    Each stretch of leaves pulls on whatever wood is nearest, which grows a step that way, until none is out of
    reach. What is `known` of its trunk is there from the start and stays. It is as `thick` as it was measured to be, from the
    middle to the bark, at the height of a chest."""
    habit, many, low, stiff, rise = HABITS.get(name, OTHER)
    if H < 5 and habit != SHRUB:
        habit, many, low = PARTED, 3, 0.2
    up = crown[:, 2] - foot[2]
    crown = crown[up > 0.3]
    up = up[up > 0.3]
    if len(crown) < 4:
        return []
    # A tall bush with nothing low on it is a small tree: one short trunk, not bare canes fanned from the ground
    if habit == SHRUB and H > 3.2 and np.percentile(up, 8) > 0.3 * H:
        habit, many, low = PARTED, 3, 0.3
    fork = max(0.15 if habit == SHRUB else 0.9, min(np.percentile(up, 8) * 0.95, H * low))
    heart = np.array([*np.median(crown[:, :2], 0), 0])
    # It leans to where its leaves are, but no more than trees do
    lean = (heart - foot)[:2] * 0.35
    lean *= min(1, 0.26 * fork / max(np.hypot(*lean), 1e-6))
    top = over(foot + [*lean, fork])
    if known is not None:
        trunk = foot + known
        tall = known[-1, 2]
        fork = max(0.12, min(max(fork, 0.9), 0.6 * tall))
        on_trunk = lambda h: np.array([np.interp(h, known[:, 2], axis) for axis in trunk.T])
        top = on_trunk(fork)
    # Leaves inside the crown shade one another out, and what carries those outside goes through there
    axis = np.c_[np.interp(crown[:, 2], (top[2], crown[:, 2].max()), (top[0], heart[0])), np.interp(crown[:, 2], (top[2], crown[:, 2].max()), (top[1], heart[1]))]
    pull = crown if len(crown) < 1400 else crown[rng.choice(len(crown), 1400, replace=False)]
    inner = rng.choice(len(crown), min(len(crown), 700))
    depth = rng.uniform(0.25, 0.85, len(inner))[:, None]
    middle = np.c_[axis[inner], top[2] + (crown[inner, 2] - top[2]) * 0.72]
    if known is not None:
        # There is a trunk in the middle of it already
        inside = up[inner] * 0.72 < tall
        middle[inside] = on_trunk(np.maximum(up[inner][inside] * 0.72, fork)).T
    pull = np.vstack([pull, middle + (crown[inner] - middle) * depth])
    pull = pull[pull[:, 2] > top[2] - 0.5 * H]
    nodes, above, way = [top], [-1], [unit(unit(top - foot) + [0, 0, 0.8])]
    follow, tip = {}, 0
    if known is not None:
        line = _along(np.vstack([top, trunk[known[:, 2] > fork + 0.1]]), min(step, 0.8))
        for n, p in enumerate(line[1:], 1):
            nodes.append(p)
            above.append(n - 1)
            way.append(unit(p - nodes[n - 1]))
            follow[n - 1] = n
        tip = len(nodes) - 1
    measured = len(nodes) if known is not None else 0
    # The rest parts where the trunk ends, and one that was traced has parted some already
    beyond = crown[crown[:, 2] > nodes[tip][2] - 0.5] if known is not None else crown
    if habit != LEADER and len(beyond) > (5 if known is not None else 0):
        top, many = nodes[tip], max(2, many - 2) if known is not None else many
        # The first few go out evenly to the sides that have the most leaves
        toward = unit(beyond - top)
        seeds = [toward[np.argmax(toward @ unit(np.array([rng.normal(), rng.normal(), 0.8])))]]
        while len(seeds) < many:
            seeds.append(toward[np.argmin((toward @ np.array(seeds).T).max(1))])
        for _ in range(5):
            mine = (toward @ np.array(seeds).T).argmax(1)
            seeds = [unit(toward[mine == k].mean(0)) if (mine == k).any() else s for k, s in enumerate(seeds)]
        # No more than two ways lead on from one place. The lowest leaves first, and the rest go up a little further together
        seeds, at = sorted(seeds, key=lambda s: s[2]), tip
        for n, s in enumerate(seeds):
            go = unit(s + [0, 0, 0.9 if habit == PARTED else 0.6])
            nodes.append(nodes[at] + go * step)
            above.append(at)
            way.append(go)
            if habit == PARTED and n < len(seeds) - 2:
                go = unit(unit(np.mean(seeds[n + 1 :], 0)) * 0.6 + way[at] * 0.6 + [0, 0, 0.5])
                nodes.append(nodes[at] + go * max(0.7 * step, 0.045 * H))
                above.append(at)
                way.append(go)
                at = len(nodes) - 1
    children = dict(zip(*(v.tolist() for v in np.unique(above[1:], return_counts=True)))) if len(above) > 1 else {}
    left = np.ones(len(pull), bool)
    for _ in range(220):
        here = np.array(nodes)
        # Nothing more grows out of the fork itself
        first = 1 if habit != LEADER and len(nodes) > 1 else 0
        gap, at = cKDTree(here[first:]).query(pull[left])
        at += first
        left[np.flatnonzero(left)[gap < 1.45 * step]] = False
        far = gap >= 1.45 * step
        if not far.any():
            break
        # Those that are nearest count for the most
        toward = unit(pull[np.flatnonzero(left)] - here[at[far]]) / gap[far, None] ** 0.7
        sums = np.zeros((len(nodes), 3))
        np.add.at(sums, at[far], toward)
        grew = 0
        for k in np.unique(at[far]):
            if children.get(k, 0) > (2 if habit == SHRUB else 1) or np.linalg.norm(sums[k]) < 1e-3:
                continue
            is_side = children.get(k, 0) > 0
            go = unit(way[k] * stiff * (0.35 if is_side else 1) + unit(sums[k]) + [0, 0, rise] + rng.normal(0, 0.10, 3))
            if is_side and go @ way[k] > 0.93:
                continue
            p = over(here[k] + go * step)
            # No further out than a plant of its kind goes at that height
            if np.hypot(*(p - foot)[:2]) > outmost(name, H, p[2] - foot[2]):
                continue
            nodes.append(p)
            above.append(int(k))
            way.append(go)
            children[k] = children.get(k, 0) + 1
            grew += 1
        if not grew:
            break
    nodes, above = np.array(nodes), np.array(above)
    # What was traced is not to be smoothed, straightened or drawn in, for it is as it is
    free = np.arange(len(nodes)) >= measured
    held = np.bincount(cKDTree(nodes).query(crown)[1], minlength=len(nodes)) * 1.0 + 0.4

    def carried():
        """What hangs on each, and which of those that leave from one place goes on from it: the one with the most."""
        load, lead = held.copy(), {}
        for k in range(len(nodes) - 1, 0, -1):
            load[above[k]] += load[k]
        for k in range(1, len(nodes)):
            if above[k] not in lead or load[k] > load[lead[above[k]]]:
                lead[above[k]] = k
        return load, lead | follow

    load, lead = carried()
    for _ in range(3):
        ends = np.array([k for k in lead if k > 0 and free[k]], int)
        smooth = nodes.copy()
        smooth[ends] = nodes[ends] * 0.5 + (nodes[above[ends]] + nodes[[lead[k] for k in ends]]) * 0.25
        nodes = smooth
    for _ in range(80):
        # No bough has an elbow. Where one turns too much at once, that place is drawn in until it does not
        ends = np.array([k for k in lead if k > 0 and free[k]], int)
        before, after = nodes[above[ends]], nodes[[lead[k] for k in ends]]
        sharp = (unit(nodes[ends] - before) * unit(after - nodes[ends])).sum(1) < STRAIGHT
        nodes[ends[sharp]] = (nodes[ends] * 0.5 + (before + after) * 0.25)[sharp]
        # and none leaves the wood it grows from backward. One that would begins further down it
        run = np.vstack([unit(nodes[:1] - foot), unit(nodes[1:] - nodes[above[1:]])])
        back = [k for k in range(max(measured, 1), len(nodes)) if above[k] > 0 and lead[above[k]] != k and run[k] @ run[above[k]] < FORWARD]
        if back:
            above[back] = above[above[back]]
            load, lead = carried()
        elif not sharp.any():
            break
    # Each is as thick as all that hangs on it needs
    girth = load ** (1 / 2.35)
    base = thick or (0.015 * H + 0.02 if habit != SHRUB else 0.007 * H + 0.006)
    girth *= base / girth[0]
    # A trunk thins on the way up, however much there is at the top of it
    girth = np.minimum(girth, base * (1 - 0.72 * ((nodes[:, 2] - foot[2]) / H).clip(0, 1) ** 1.2))
    keep = girth > finest
    keep[0] = True
    if known is not None:
        keep |= ~free
        for k in range(1, len(nodes)):
            # and nothing is thicker than what it grows from
            girth[k] = min(girth[k], girth[above[k]] * (1 if lead[above[k]] == k else 0.8))
    # A branch does not leap over the path from one side of it to the other, but rises to it from afar
    ends = np.array([k for k in lead if k > 0 and free[k]], int)
    before, after = above[ends], np.array([lead[k] for k in ends], int)
    for turns in range(24):
        need = np.array([over(p.copy())[2] - p[2] for p in nodes])
        if need.max() <= 0.02:
            break
        # Only the wood it is on goes up with it, and what grows from that. The rest of the tree stays with its leaves
        flat = np.r_[0, np.linalg.norm((nodes[1:] - nodes[above[1:]])[:, :2], axis=1)]
        lift = need.copy()
        for k in range(len(nodes) - 1, 0, -1):
            lift[above[k]] = max(lift[above[k]], lift[k] - 0.3 * flat[k])
        for k in range(1, len(nodes)):
            lift[k] = max(lift[k], lift[above[k]] - 0.3 * flat[k])
        # and every twig still ends where its leaves are, so nothing near its end goes up far
        long = np.r_[0, np.linalg.norm(nodes[1:] - nodes[above[1:]], axis=1)]
        most, ends_here = need.copy(), np.ones(len(nodes), bool)
        ends_here[above[1:]] = False
        most[~ends_here] = 0
        for k in range(len(nodes) - 1, 0, -1):
            most[above[k]] = max(most[above[k]], most[k] + long[k])
        nodes[1:, 2] += np.maximum(need, np.minimum(lift, most))[1:]
        # and bends over it rather than breaking
        sharp = (unit(nodes[ends] - nodes[before]) * unit(nodes[after] - nodes[ends])).sum(1) < STRAIGHT
        if turns < 23:
            nodes[ends[sharp]] = (nodes[ends] * 0.5 + (nodes[before] + nodes[after]) * 0.25)[sharp]
    wood = []
    # The trunk leaves the ground upright and spreads where it goes in
    top = nodes[0]
    if known is not None:
        steps = [-0.3, 0.12, 0.45, *np.linspace(0.45, fork, max(3, round(fork / 0.7)))[1:]] if fork > 0.8 else [-0.3, fork]
        stem = [foot + [0, 0, -0.3], *(on_trunk(h) for h in steps[1:-1]), top]
    else:
        steps = [-0.3, 0.12, 0.45, *np.linspace(0.45, fork, max(4, round(fork / 0.6)))[1:]] if fork > 0.8 else [-0.3, fork]
        # and is a little bent from there to where it parts, each its own way
        own = np.random.default_rng([int(abs(v) * 100) for v in foot])
        turn, much = own.uniform(0, 2 * np.pi), own.uniform(0.012, 0.03) * fork * (fork > 1.5)
        sway = lambda t: much * np.array([np.cos(turn), np.sin(turn)]) * np.sin(2 * np.pi * min(t, 1) ** 0.8) * min(1, 3 * t)
        stem = [foot + [*((top - foot)[:2] * (max(h, 0) / fork) ** 1.5 + sway(max(h, 0) / fork)), h] if h < fork else top for h in steps]
    round_ = girth[0] * (1 + 0.55 * np.exp(-np.maximum(steps, 0) / 0.3) * (fork > 0.8))
    wood += [(stem[i], stem[i + 1], round_[i], round_[i + 1]) for i in range(len(steps) - 1)]
    # Runs of steps that go nearly straight make one length
    for k in range(1, len(nodes)):
        if not keep[k] or lead.get(above[k]) == k and above[k] != 0:
            continue
        chain = [k]
        while chain[-1] in lead and keep[lead[chain[-1]]]:
            chain.append(lead[chain[-1]])
        line = [above[k], *chain]
        thick = [min(girth[k] * 1.18, girth[above[k]] * (0.95 if above[k] == 0 or lead.get(above[k]) == k else 0.8)), *girth[chain]]
        if measured and k == 1:
            thick[0] = girth[0]
        thick[-1] *= 0.55 if chain[-1] not in lead or not keep[lead[chain[-1]]] else 1
        i = 0
        while i < len(line) - 1:
            j = i + 1
            while j < len(line) - 1 and j - i < 4 and np.linalg.norm(nodes[line[j + 1]] - nodes[line[i]]) < 9:
                ahead = unit(nodes[line[j + 1]] - nodes[line[i]])
                # A bend that was traced is one to keep, however slight
                if min(unit(nodes[line[m + 1]] - nodes[line[m]]) @ ahead for m in range(i, j + 1)) < (0.9988 if line[j] < measured else 0.988):
                    break
                j += 1
            wood.append((nodes[line[i]], nodes[line[j]], thick[i], thick[j]))
            i = j
    return wood


# How far a level bough arches over the straight way, for its length, and how much it wanders on its way
# out. What is not here stands as a bush does, or has boughs of its own kind.
GAITS = dict(redOak=(0.12, 0.8), pinOak=(0.05, 0.6), whiteOak=(0.13, 1.0), tulipTree=(0.08, 0.5), sweetgum=(0.09, 0.5), blackCherry=(0.12, 0.8), elm=(0.13, 0.6), hackberry=(0.12, 0.8), redMaple=(0.10, 0.6),
             sugarMaple=(0.10, 0.5), beech=(0.10, 0.7), sycamore=(0.12, 1.0), ash=(0.10, 0.5), linden=(0.11, 0.6), birch=(0.12, 0.4), cottonwood=(0.11, 0.6), willow=(0.12, 0.8), locust=(0.12, 1.1),
             hornbeam=(0.12, 0.6), hawthorn=(0.12, 0.9), dogwood=(0.11, 0.6), crabapple=(0.12, 0.9))


# Those whose boughs leave the trunk level or hang from it, and how much of the way of a bough the rest leave it by
LEVEL = ("pinOak", *SPIRES)
AHEAD = 0.42
# How much the outer half of a bough keeps to the line from its foot to its end, by the cosine
STRAIGHTENS = 0.82


def rising(line, need, slope=0.3):
    """How far up each place along a bough goes when some of it has to go up as far as `need` to be clear of the path.

    It rises to those places from afar, and comes down again to end where it did: on its leaves."""
    apart = np.linalg.norm(line[:, None, :2] - line[None, :, :2], axis=2)
    lift = (need[None] - slope * apart).max(1).clip(0)
    return np.maximum(need, np.minimum(lift, need[-1] + np.linalg.norm(line - line[-1], axis=1)))


def bend(limbs, over):
    """The same lengths of wood, with boughs that go out as those of trees do.

    They were grown straight to the leaves they carry, and where those are no higher than the fork a bough
    stuck out of the trunk like a beam. One leaves it climbing instead, levels out, and dips toward its
    end, and none is straight for long. What grows on it goes along, and all still end where they did."""
    bent, i = [], 0
    while i < len(limbs):
        j = i
        while j < len(limbs) and limbs[j][4] is limbs[i][4]:
            j += 1
        tree = limbs[i][4]
        apt = tree["name"] in GAITS and tree["away"] < 80
        bent += [(*length, tree) for length in _bend_tree([l[:4] for l in limbs[i:j]], tree, over)] if apt else limbs[i:j]
        i = j
    return bent


def trim(limbs, leaves, whose, reach=1.0):
    """The same wood without the ends of boughs that carry nothing, and without the long sticks that carry next to nothing.

    However one came to end in the open, it is bare against the sky, and so is one that goes a long way
    for a few leaves. The first ends where the last of what it holds is. The second goes, and the leaves
    with it that nothing else holds: says which, of `leaves`. `whose` says which tree each is on."""
    near = cKDTree(leaves)
    cut, lost, i = [], np.zeros(len(leaves), bool), 0
    while i < len(limbs):
        j = i
        while j < len(limbs) and limbs[j][4] is limbs[i][4]:
            j += 1
        tree = limbs[i][4]
        if tree["away"] < 45 and tree["name"] not in SPIRES:
            own = np.flatnonzero(whose == id(tree))
            kept, gone = _trim_tree([l[:4] for l in limbs[i:j]], near, leaves[own], reach, cKDTree(tree["traced"]) if "traced" in tree else None)
            cut += [(*length, tree) for length in kept]
            lost[own[gone]] = True
        else:
            cut += limbs[i:j]
        i = j
    return cut, lost


def confine(limbs, leaves, whose):
    """The same wood with nothing further out than its plant may go, and which of `leaves` went with what was cut.

    However a bough came to be outside, by reaching for leaves or by bending, it ends where it would leave,
    and what grew on the rest of it goes too. `whose` says which tree each of the leaves is on."""
    cut, lost, i = [], np.zeros(len(leaves), bool), 0
    while i < len(limbs):
        j = i
        while j < len(limbs) and limbs[j][4] is limbs[i][4]:
            j += 1
        tree = limbs[i][4]
        if "H" in tree:
            own = np.flatnonzero(whose == id(tree))
            kept, gone = _confine_tree([l[:4] for l in limbs[i:j]], tree, leaves[own])
            cut += [(*length, tree) for length in kept]
            lost[own[gone]] = True
        else:
            cut += limbs[i:j]
        i = j
    return cut, lost


def strays(limbs):
    """How many lengths of wood end further out than their plant may go."""
    count = 0
    for a, b, _, _, tree in limbs:
        if "H" in tree:
            foot = tree["foot"]
            count += np.hypot(*(b - foot)[:2]) > outmost(tree["name"], tree["H"], b[2] - foot[2]) + 0.05
    return int(count)


def _sampled(runs, every=0.2):
    """Places every so often along each run of wood, how far along each is, and which run it is on."""
    steps = [np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))] for line, _ in runs]
    along = [np.linspace(0, s[-1], max(2, int(np.ceil(s[-1] / every)) + 1)) for s in steps]
    places = [np.array([np.interp(a, s, axis) for axis in line.T]).T for a, s, (line, _) in zip(along, steps, runs)]
    return steps, along, places, np.concatenate([np.full(len(p), n) for n, p in enumerate(places)])


def _grows_on(runs, places, which, where):
    """What each run of wood grows on, and how far along that: they come after it."""
    wood, on = cKDTree(np.vstack(places)), {}
    for n in range(1, len(runs)):
        gap, k = wood.query(runs[n][0][0], k=min(len(which), 32))
        first = [m for g, m in zip(np.atleast_1d(gap), np.atleast_1d(k)) if which[m] < n and g < 0.5]
        if first:
            on[n] = (which[first[0]], where[first[0]])
    return wood, on


def _shortened(line, girth, steps, far):
    """A bough up to so far along. It thins to its end over a length of some size, not over a sliver past the last joint."""
    last = int(np.searchsorted(steps, far))
    end, thin = np.array([np.interp(far, steps, axis) for axis in line.T]), 0.5 * np.interp(far, steps, girth)
    while last > 1 and far - steps[last - 1] < 0.35:
        last -= 1
    return np.vstack([line[:last], end]), np.r_[girth[:last], thin]


def _confine_tree(limbs, tree, own):
    runs, foot = _boughs(limbs), tree["foot"]
    steps, along, places, which = _sampled(runs)
    wood, on = _grows_on(runs, places, which, np.concatenate(along))
    # How far along each one is still inside. Where a length of it ends counts, and so does all between
    ends = np.full(len(runs), np.inf)
    for n in range(len(runs)):
        there = np.vstack([places[n], runs[n][0]])
        far = np.r_[along[n], steps[n]]
        # The trunk may lean out by a hair before the top of it goes
        out = np.hypot(*(there - foot)[:, :2].T) > outmost(tree["name"], tree["H"], there[:, 2] - foot[2]) + (0 if n else 0.05)
        if out.any():
            ends[n] = max(far[out].min() - 0.2, 0)
        if n in on and on[n][1] > ends[on[n][0]]:
            ends[n] = 0
    if np.isinf(ends).all():
        return limbs, np.zeros(len(own), bool)
    kept = limbs[: len(runs[0][0]) - 1] if np.isinf(ends[0]) else []
    for n in range(0 if len(kept) == 0 else 1, len(runs)):
        (line, girth), s, far = runs[n], steps[n], ends[n]
        if far < 0.3:
            continue
        if far < s[-1]:
            line, girth = _shortened(line, girth, s, far)
        kept += [(line[i], line[i + 1], girth[i], girth[i + 1]) for i in range(len(line) - 1)]
    # Leaves hold on to one another over a step or so, and to the wood that is left
    is_left = np.concatenate([a <= ends[n] for n, a in enumerate(along)])
    gone = np.zeros(len(own), bool)
    if len(own) and not is_left.all():
        gone = ~is_left[wood.query(own)[1]] & (cKDTree(np.vstack(places)[is_left]).query(own)[0] > 1.7 + HANG)
    return kept, gone


def _trim_tree(limbs, near, own, reach, held):
    runs = _boughs(limbs)
    if len(runs) < 2 or not len(own):
        return limbs, np.zeros(len(own), bool)
    steps, along, places, which = _sampled(runs)
    wood, on = _grows_on(runs, places, which, np.concatenate(along))
    hangs = which[wood.query(own)[1]]
    carried = np.bincount(hangs, minlength=len(runs)) * 1.0
    # How far along each one something still hangs on it
    needed, stick = np.full(len(runs), -1.0), np.zeros(len(runs), bool)
    for n in range(len(runs) - 1, 0, -1):
        leafy = near.query(places[n])[0] < reach
        if leafy.any():
            needed[n] = max(needed[n], along[n][leafy].max() + 0.3)
        # What a photograph shows is there, whatever is on it
        stays = _stays(places[n], held)
        if stays:
            needed[n] = max(needed[n], along[n][stays - 1])
        bare = longest = 0
        for is_leafy in leafy:
            bare = 0 if is_leafy else bare + 1
            longest = max(longest, bare)
        stick[n] = not stays and runs[n][1][0] < 0.06 and 0.2 * longest > max(3, 2 + 0.3 * carried[n])
        if needed[n] < 0 or stick[n] or n not in on:
            continue
        needed[on[n][0]] = max(needed[on[n][0]], on[n][1])
        carried[on[n][0]] += carried[n]
    for n in range(1, len(runs)):
        stick[n] |= n in on and stick[on[n][0]]
    # What is no longer than a hand or two, with nothing on it, is a thorn, and what points back along the wood it
    # is on is a barb. The leaves there have twigs of their own
    bears = {bough for bough, _ in on.values()}
    for n in range(1, len(runs)):
        if n in bears or n not in on or runs[n][1][0] > 0.05 or _stays(places[n], held):
            continue
        long, (bough, at) = min(needed[n], steps[n][-1]), on[n]
        k = int(np.clip(np.searchsorted(steps[bough], at, side="right"), 1, len(steps[bough]) - 1))
        ahead = unit(places[n][min(4, len(places[n]) - 1)] - places[n][0]) @ unit(runs[bough][0][k] - runs[bough][0][k - 1])
        if long < 0.75 or long < 2 and ahead < 0.15:
            needed[n] = -1
    kept = limbs[: len(runs[0][0]) - 1]
    for n in range(1, len(runs)):
        (line, girth), s, far = runs[n], steps[n], needed[n]
        if far < 0 or stick[n]:
            continue
        if far < s[-1] - 0.4:
            line, girth = _shortened(line, girth, s, far)
        kept += [(line[i], line[i + 1], girth[i], girth[i + 1]) for i in range(len(line) - 1)]
    # Leaves hold on to one another over a step or so, and to the wood that is left
    gone = stick[hangs]
    if gone.any() and not stick[which].all():
        gone &= cKDTree(np.vstack(places)[~stick[which]]).query(own)[0] > 1.7
    return kept, gone


def _boughs(limbs):
    """The runs of lengths that go on from one another, and apart from those the trunk up to where it parts."""
    leaving = {}
    for a, *_ in limbs:
        leaving[tuple(a)] = leaving.get(tuple(a), 0) + 1
    runs = []
    for a, b, foot, tip in limbs:
        goes_on = runs and tuple(runs[-1][0][-1]) == tuple(a) and not (len(runs) == 1 and leaving[tuple(a)] > 1)
        if not goes_on:
            runs.append(([a], [foot]))
        runs[-1][0].append(b)
        runs[-1][1].append(tip)
    return [(np.array(line, float), np.array(girth, float)) for line, girth in runs]


def _stays(places, held):
    """How many of the places along a bough, from its foot on, are on wood that was traced. None are on one that only grows from it."""
    if held is None:
        return 0
    off = held.query(places)[0] > 0.2
    on = int(off.argmax()) if off.any() else len(places)
    return on if on > 2 or on == len(places) else 0


def _beam(line, least=1.8, most=4.5):
    """Where the longest stretch of a bough begins and ends that is about level and about straight, up to so many meters."""
    best, found = least, (0, 0)
    for a in range(len(line) - 2):
        for b in range(a + 2, len(line)):
            go = line[b] - line[a]
            far = np.linalg.norm(go)
            if far > most:
                break
            if far <= best or abs(go[2]) > 0.25 * far:
                continue
            off = line[a : b + 1] - line[a]
            off = off - (off @ go)[:, None] * go / far**2
            if np.linalg.norm(off, axis=1).max() < 0.05 * far:
                best, found = far, (a, b)
    return found


def _bend_tree(limbs, tree, over):
    arch, gnarl = GAITS[tree["name"]]
    # Numbers of its own, for the rest of the park to stay as it is
    rng = np.random.default_rng([int(abs(v) * 100) for v in limbs[0][0]])
    piece = 0.5 if tree["away"] < 45 else 0.8
    held = cKDTree(tree["traced"]) if "traced" in tree else None
    before, after, lengths, taken = [], [], [], {}
    for n, (line, girth) in enumerate(_boughs(limbs)):
        steps = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
        L = steps[-1]
        s = np.linspace(0, L, max(2, round(L / piece)) + 1)
        was = np.array([np.interp(s, steps, axis) for axis in line.T]).T
        thick = np.interp(s, steps, girth)
        now, t = was.copy(), s / max(L, 1e-6)
        # What was measured stays where it is, and what goes on from the end of it bends the more the further it is from there
        stays = _stays(was, held)
        loose = ((s - s[stays - 1]) / 1.5).clip(0, 1) if stays else np.ones(len(was))
        if len(now) > 4:
            now[1:-1] = gaussian_filter1d(was, 0.9, axis=0, mode="nearest")[1:-1]
        way = unit(was[-1] - was[0])
        if not n:
            # The trunk stays as it is
            lengths += limbs[: len(line) - 1]
            before.append(was)
            after.append(was)
            continue
        if L > 0:
            # From where it leaves the wood it is on, which has moved
            gaps = [np.linalg.norm(run - was[0], axis=1) for run in before]
            on = int(np.argmin([g.min() for g in gaps]))
            at = float(gaps[on].argmin())
            run, moved = before[on], after[on]
            along = unit(run[min(int(at) + 1, len(run) - 1)] - run[max(int(at) - 1, 0)])
            level = np.clip(1.25 - 1.6 * abs(way[2]), 0, 1)
            # A level one starts further down a trunk, and climbs from there
            down = level * min(0.9, 0.18 * L) * np.clip(2 * along[2] - 0.8, 0, 1) * rng.uniform(0.5, 1)
            pace = np.linalg.norm(run[1] - run[0])
            low = 0.62 * (len(run) - 1) if on == 0 else 0
            to = max(at - down / max(pace, 1e-6), min(at, low))
            place = lambda k: np.array([np.interp(k, np.arange(len(moved)), axis) for axis in moved.T])
            if tree["name"] not in LEVEL:
                # Leaves that are behind where it would start are for a bough from further back
                for back in np.arange(0, 2.8, 0.2) / max(pace, 1e-6):
                    if to - back < min(at, low):
                        break
                    goes = unit(place(to - back + 0.5) - place(to - back - 0.5))
                    if unit(was[-1] - place(to - back)) @ goes > AHEAD:
                        to -= back
                        break
            # No two leave from one place. This one goes to the nearest that is free, further out if it can
            room = min(0.4, 0.14 + 2.5 * float(girth[0])) / max(pace, 1e-6)
            others = np.array(taken.get(on, []))
            for shift in (0, 1, -1, 2, -2, 3, -3, 4):
                if not len(others) or np.abs(others - to - shift * room).min() > 0.95 * room and min(at, low) <= to + shift * room <= len(run) - 1:
                    to += shift * room
                    break
            taken.setdefault(on, []).append(to)
            foot = np.array([np.interp(to, np.arange(len(moved)), axis) for axis in moved.T])
            now += (foot - was[0]) * ((1 - t) ** 1.6)[:, None]
            # It may arch already
            has = ((was - was[0])[:, 2] - t * (was[-1] - was[0])[2]).max() / max(L, 1e-6)
            now[:, 2] += min(max(arch - max(has, 0), 0) * L, 1.7) * level * 4 * t * (1 - t)
        if L > 1.2:
            side = unit(np.cross(way, [0, 0, 1]) if abs(way[2]) < 0.95 else np.array([1.0, 0, 0]))
            for across, much in ((side, 1.0), (np.cross(side, way), 1.0)):
                for wave, far in ((rng.uniform(3.4, 5.2), 0.058), (rng.uniform(1.8, 2.7), 0.040)):
                    sway = much * gnarl * far * wave * np.sin(2 * np.pi * (s / wave + rng.random()))
                    now += (sway * np.clip(s / 1.2, 0, 1))[:, None] * across
        for _ in range(6):
            # Some climb first and go on level from there. Such a stretch is humped too, or sags
            a, b = _beam(now)
            if b == a:
                break
            u = (np.arange(a, b + 1) - a) / (b - a)
            now[a : b + 1, 2] += (1 if rng.random() < 0.65 else -0.7) * 1.2 * arch * np.linalg.norm(now[b] - now[a]) * np.sin(np.pi * u) ** 2
        for _ in range(14):
            # None of it doubles back, however far its foot went
            whole = unit(now[-1] - now[0])
            if (unit(np.diff(now, axis=0)) @ whole).min() > (0.62 if L < 2.5 else 0.5):
                break
            now[1:-1] = now[1:-1] * 0.75 + (now[0] + (now[-1] - now[0]) * t[:, None])[1:-1] * 0.25
        for _ in range(8):
            # Nor does the outer half droop or rise so far from the line of it that it looks like a hook from the end
            whole = unit(now[-1] - now[0])
            if (unit(np.diff(now, axis=0)) @ whole)[len(now) // 2 :].min() > STRAIGHTENS:
                break
            much = 0.3 * np.clip((t - 0.1) / 0.4, 0, 1)[1:-1, None]
            now[1:-1] = now[1:-1] * (1 - much) + (now[0] + (now[-1] - now[0]) * t[:, None])[1:-1] * much
        for _ in range(12):
            # and none of that makes an elbow
            sharp = 1 + np.flatnonzero((unit(now[1:-1] - now[:-2]) * unit(now[2:] - now[1:-1])).sum(1) < 0.93)
            if not len(sharp):
                break
            now[sharp] = now[sharp] * 0.5 + (now[sharp - 1] + now[sharp + 1]) * 0.25
        now = was + (now - was) * loose[:, None]
        # None of it hangs lower over the path than before
        lift = np.array([over(p.copy())[2] - p[2] for p in now])
        if lift.max() > 0.02:
            now[1:, 2] += rising(now, lift)[1:]
        before.append(was)
        after.append(now)
        # In as few lengths as look round: more of them for what is thick, and close to the walk
        turn = 0.965 if tree["away"] > 45 else 0.992 if girth[0] > 0.045 and tree["away"] < 25 else 0.982
        i = 0
        while i < len(now) - 1:
            j = i + 1
            while j < len(now) - 1 and j - i < 8:
                ahead = unit(now[j + 1] - now[i])
                if min(unit(now[m + 1] - now[m]) @ ahead for m in range(i, j + 1)) < (0.9988 if j < stays else turn):
                    break
                j += 1
            lengths.append((now[i], now[j], thick[i], thick[j]))
            i = j
    return lengths
