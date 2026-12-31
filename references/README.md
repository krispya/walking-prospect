# References

What the walk was modeled from. The pictures here are public. Those that belong to others are kept out of git, in `private`, and listed below.

## From the air

All are from the [New York State orthoimagery program](https://gis.ny.gov/orthoimagery), taken in early spring before the leaves were out.

| Year                                                                                                       | What it was used for                                                           |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [2024](aerial/2024-spring-nys.jpg)                                                                         | The edges of the asphalt, the beach, the shoreline and the color of the ground |
| [2022](aerial/2022-spring-nys.jpg), [2018](aerial/2018-spring-nys.jpg), [2016](aerial/2016-spring-nys.jpg) | To tell what stays the same from one year to the next, and what a shadow hides |

## Drawn from the lidar

The lidar is from the topobathymetric survey of 2017 by NOAA and the City of New York, in the public domain. North is up, and each picture is 220 by 230 meters.

- [The ground](lidar/ground.jpg), with every leaf taken off it: the falls and the bed of the Fallkill show at the bottom
- [The crowns](lidar/canopy.jpg), brighter the higher they are, up to 30 meters

## Kept out of git

| Folder               | What it is                                                                       | Whose                                                                    |
| -------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `private/walk`       | The stretch marked on the tree map, a film of the whole walk and stills from it  | Google Street View of 2013, shown in TreeKeeper                          |
| `private/treekeeper` | Every tree round the pool as it was exported, before it was put in `census.json` | [Prospect Park Alliance](https://prospectparkny.treekeepersoftware.com/) |

## The season

It is the first week of May. In Brooklyn the leaves are then about half grown and still a yellow green, and most of the light comes through them.

- **Red, pin and white oaks** are in tassel, with small leaves the color of olives. The tassels come down in the rain and lie along the paths.
- **Elms and maples** have set seed already. It lies about under them with the brown oak leaves of last fall, which never quite go from the floor of these woods.
- **Crabapples, hawthorns, dogwoods, viburnums** and the garlic mustard are white with flowers.
- **Tulip trees, sweetgums and sycamores** are behind, and the sky shows through them.
- **The ferns** have unrolled, and the water lilies are coming up at the edge of the pool.
- **The bark** is nearly black where the rain runs down it, and green on the north side.

## How the trees were placed

- **Where the count and the lidar agree**, a tree has the trunk that was counted and the crown that was measured. That is so for most of the large ones.
- **A tree that was counted under others** has no crown in the lidar. It has one like that of the tree nearest to it in kind and size, made slighter for standing in the shade.
- **A tree that was never counted** has a kind that is common among those that were, of its height.
- **None grows out of asphalt.** The count is good to a meter or two, so one that comes out on a path goes to the nearest ground beside it.
- **A few names stand for several.** A pagoda tree is drawn as a locust, a hickory as an ash, and a serviceberry as a dogwood. `KNOWN` in `scripts/flora/species.py` has all of them.
- `tests/trees.test.ts` holds every tree within 28 meters of the walk to the count, by its place, its kind and how thick it is.

## Less sure

- **The film is of 2013.** The paths, fences and bridge are taken to be as they were then, but where the later pictures from the air show otherwise. The slabs of the beach are from those.
- **The falls** are under leaves in every picture from the air. How they come down is from the lidar, and the rocks on them are made up.
- **The bed of the pool** was not measured. It slopes from the shore as the beach does.
- **The shrubs** are the kinds that grow there, but where each one stands is made up.
