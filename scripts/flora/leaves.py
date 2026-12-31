"""Clumps of leaves, where the lidar struck them."""

import numpy as np
from scipy import ndimage as nd

from grid import EAST, NORTH, SOUTH, WEST, cells

# From how far off the walk to how far each size of clump is used, and what size that is, in meters
ZONES = ((0, 34, 0.8), (34, 85, 1.35), (85, 230, 2.7))
# The top of the tallest tree
HIGHEST = 44


def struck_leaves(grove, index, label):
    """A clump goes wherever it struck foliage, and faces out from the thick of that."""
    land = grove.land
    x, y, tall, row, col = land.x, land.y, land.tall, land.row, land.col
    clumps = []
    off = land.from_route[row[index], col[index]]
    for near_edge, far_edge, size in ZONES:
        zone = index[(off >= near_edge) & (off < far_edge)]
        i, j, k = ((x[zone] - WEST) / size).astype(int), ((y[zone] - SOUTH) / size).astype(int), (tall[zone] / size).astype(int)
        shape = (int((EAST - WEST) / size) + 2, int((NORTH - SOUTH) / size) + 2, int(HIGHEST / size) + 2)
        key = np.ravel_multi_index((i, j, k), shape)
        n = np.bincount(key, minlength=np.prod(shape))
        full = (n >= (2 if size < 1 else 3)).reshape(shape)
        dense = nd.gaussian_filter(full.astype(np.float32), 1.6)
        # Nothing shows of what is packed in on every side
        shown = full & ~nd.binary_erosion(full, iterations=1)
        # and a speck with nothing round it is a twig or a bird
        shown &= nd.uniform_filter(full.astype(np.float32), 3) > 3.5 / 27
        above = np.cumsum(nd.gaussian_filter(full.astype(np.float32), (1.6, 1.6, 0.6))[..., ::-1], -1)[..., ::-1] * size
        slope = np.gradient(dense)
        cell = np.argwhere(shown)
        keys = np.ravel_multi_index(cell.T, shape)
        mean = lambda v: (np.bincount(key, v[zone], np.prod(shape)) / np.maximum(n, 1))[keys]
        px, py, ph = mean(x), mean(y), mean(tall)
        normal = -np.stack([g[shown] for g in slope], 1)
        normal /= np.linalg.norm(normal, axis=1)[:, None] + 1e-6
        r, c = cells(px, py)
        clumps.append(np.c_[px, py, ph + land.ground[r, c], normal, np.exp(-0.28 * np.maximum(0, above[shown] - size)), np.full(len(px), size), label[r, c], ph])
        print(len(px), "clumps of", size, "m")
    return clumps
