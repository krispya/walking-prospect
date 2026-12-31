"""The kinds of plant there are."""

# In step with SPECIES in src/flora/species.ts
SPECIES = ["redOak", "pinOak", "whiteOak", "tulipTree", "sweetgum", "blackCherry", "elm", "hackberry", "redMaple", "sugarMaple",
           "beech", "sycamore", "ash", "linden", "birch", "cottonwood", "willow", "locust", "hornbeam", "hawthorn", "dogwood", "crabapple",
           "whitePine", "holly", "spicebush", "viburnum", "jetbead", "rhododendron", "mustard", "fern", "ivy", "geranium", "bluebell", "mugwort", "flag", "spatterdock",
           "bittersweet", "porcelainBerry", "goldenrod", "mayapple", "starOfBethlehem", "violet",
           "phlox", "columbine", "jumpseed", "woodAster", "goldenAlexanders", "christmasFern"]
KIND = {name: i for i, name in enumerate(SPECIES)}

# What those who counted the trees called them. One name here stands for a few that are hard to tell apart from the
# path: the pagoda tree has the leaves of a locust, and the serviceberry is as slight and as white as a dogwood.
KNOWN = {"Quercus rubra": "redOak", "Quercus coccinea": "redOak", "Quercus palustris": "pinOak", "Quercus phellos": "pinOak", "Quercus alba": "whiteOak", "Quercus bicolor": "whiteOak",
         "Liriodendron": "tulipTree", "Liquidambar": "sweetgum", "Prunus": "blackCherry", "Ulmus": "elm", "Celtis": "hackberry", "Nyssa": "hackberry",
         "Acer rubrum": "redMaple", "Acer": "sugarMaple", "Fagus": "beech", "Platanus": "sycamore", "Fraxinus": "ash", "Carya": "ash", "Tilia": "linden", "Morus": "linden",
         "Betula": "birch", "Ginkgo": "birch", "Populus": "cottonwood", "Salix": "willow", "Robinia": "locust", "Styphnolobium": "locust", "Carpinus": "hornbeam",
         "Crataegus": "hawthorn", "Cornus": "dogwood", "Amelanchier": "dogwood", "Malus": "crabapple", "Pyrus": "crabapple", "Pinus": "whitePine"}


def known(kind):
    """The name here for one that they had: by its species, or else by its genus."""
    return KNOWN.get(kind) or KNOWN[kind.split()[0]]


# What comes up from the ground on many stems, and what has none of wood
BUSHES = ("spicebush", "viburnum", "jetbead", "rhododendron")
VINES = ("bittersweet", "porcelainBerry")
HERBS = ("mustard", "fern", "ivy", "geranium", "bluebell", "mugwort", "flag", "spatterdock", "goldenrod", "mayapple", "starOfBethlehem", "violet",
         "phlox", "columbine", "jumpseed", "woodAster", "goldenAlexanders", "christmasFern", *VINES)
# Trees that stay small, whatever stands over them
SMALL = ("hornbeam", "hawthorn", "dogwood", "crabapple", "holly")
# What keeps its leaves over the winter
EVERGREEN = ("whitePine", "holly", "rhododendron")
