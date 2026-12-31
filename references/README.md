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

| Folder               | What it is                                                                                      | Whose                                                                                                                                                               |
| -------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `private/walk`       | The stretch marked on the tree map, a film of the whole walk and stills from it                 | Google Street View of 2013, shown in TreeKeeper                                                                                                                     |
| `private/treekeeper` | Every tree round the pool as it was exported, before it was put in `census.json`                | [Prospect Park Alliance](https://prospectparkny.treekeepersoftware.com/)                                                                                            |
| `private/water`      | How the falls of the park run, and what is wet round them. Its pictures are listed below        | See below                                                                                                                                                           |
| `private/plants`     | 184 photographs of 48 kinds of plant, taken in and round New York in the first two weeks of May | Those who took them, under open licenses, by way of [iNaturalist](https://www.inaturalist.org). `list.json` there names each of them, with the page and the license |

## How the water looks

All of these are in `private/water`.

| Picture                                                                          | What it shows                                                                           | From                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `fallkill-upper-falls.jpg`                                                       | The Fallkill coming over a ledge into its first pool, in early spring                   | Wally Gobetz, in [Time Out](https://www.timeout.com/newyork/news/this-beautiful-waterfall-in-prospect-park-is-finally-open-again-103023)                                                               |
| `falls-under-rustic-bridge-1.jpg`, `-2.jpg`                                      | Falls below one of the park's rustic bridges. The page does not say which of them it is | [Wanderlog](https://wanderlog.com/place/details/4713723/prospect-park-waterfall)                                                                                                                       |
| `park-waterways-falls.jpg`                                                       | One of the falls further down, in summer                                                | Elizabeth Keegin Colley, for the [Prospect Park Alliance](https://www.prospectpark.org/learn-more/what-we-do/sustaining-the-environment/explore-prospect-parks-waterways/)                             |
| `loch-falls-central-park-1.jpg`, `-2.jpg`                                        | The same kind of falls in Central Park, for how white they are in sun                   | Jim.henderson, CC BY 4.0: [one](https://commons.wikimedia.org/wiki/File:Loch_high_waterfall_2021_jeh.jpg), [two](https://commons.wikimedia.org/wiki/File:Loch_waterfall_below_footbridge_2021_jeh.jpg) |
| `fallkill-trail-boulders.jpg`, `fallkill-trail-visitors.jpg`                     | The boulders and the woods beside the falls, with the sun coming through                | Caroline Ourso, in [6sqft](https://www.6sqft.com/?p=173482)                                                                                                                                            |
| `park-meadow-pines.jpg`, `park-boathouse-spring.png`, `park-boathouse-night.jpg` | The park elsewhere, found along with the rest                                           | [Prospect Park Alliance](https://www.prospectpark.org/?p=22987), Time Out and Wanderlog                                                                                                                |

- **It is white only where it falls**, in strands with wet black rock between them, and for a step or so where it lands.
- **Past that it is dark and clear** and shows the woods. There is hardly any foam on it.
- **There is not much of it.** The Fallkill is let in by the city, and does not rise with the rain.
- **The rock is nearly black** as far up as it is splashed, and pale above that.

## The season

It is the first week of May. In Brooklyn the leaves are then about half grown and still a yellow green, and most of the light comes through them.

- **Red, pin and white oaks** are in tassel, with small leaves the color of olives. The tassels come down in the rain and lie along the paths.
- **Elms and maples** have set seed already. It lies about under them with the brown oak leaves of last fall, which never quite go from the floor of these woods.
- **Crabapples, hawthorns, dogwoods, viburnums** and the garlic mustard are in flower.
- **Tulip trees** are among the first, and the brightest. Ash, locust and sycamore are hardly begun, and the sky shows through them.
- **The ferns** have unrolled, and the water lilies are coming up at the edge of the pool.
- **The bark** is nearly black where the rain runs down it, and green on the north side.

## How each plant looks

Every kind has leaves, and most have flowers or seed, of a shape of their own in `src/frontends/webgpu/cuts.ts`. Their colors and the way they stand are in `foliage.ts` beside it. This is what to know them by.

| Plant                                | What the photographs show                                                                                                        |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Red, pin and swamp white oak         | Points a third of the way in, nearly to the rib, or blunt. All three hang with yellow tassels                                    |
| Tulip tree, sweetgum                 | A leaf that looks cut off at the end, and a star of five points                                                                  |
| Red and Norway maple                 | Three points and red keys, and five broad ones with yellow flowers                                                               |
| Elm, hackberry, beech, birch, linden | Rough and in rows with bunches of pale seed, lopsided, silky and pleated, small and three-cornered with catkins, and a heart     |
| Sycamore, cottonwood, willow         | Late and gray with down beside last year's balls, a triangle with strings of green beads, and narrow leaves with wool            |
| Ash, locust                          | Leaflets in pairs, pointed on the one and round on the other, both only just open                                                |
| Black cherry, crabapple              | A white spike, and pink flowers in bunches along the twig                                                                        |
| Hawthorn, dogwood, blackhaw, jetbead | White bunches, four large white leaves round each head, flat domes, and one flower of four petals on each twig                   |
| White pine, holly                    | Long needles in soft bundles with pale new shoots, and dark leaves with spines                                                   |
| Garlic mustard                       | A stem with toothed three-cornered leaves up to the knee, and small white flowers of four petals at the top                      |
| Wild geranium, bluebells, violets    | Leaves cut in five with flat pink flowers over them, blue bells that hang from the end of a stem, and hearts close to the ground |
| Mayapple, star-of-Bethlehem          | Umbrellas on stalks, and grassy leaves with white stars                                                                          |
| Mugwort, goldenrod                   | Both only leaves this early: cut deep and gray on the one, and narrow and all the way up the stem on the other                   |
| Ostrich fern, ivy                    | A vase of fronds, and last year's dark leaves with pale ones just out                                                            |
| Bittersweet, porcelain berry         | Round leaves, and cut ones that are pink when they open, heaped over the fences                                                  |
| Blue flag, spatterdock               | Blades that stand in the shallows with a few flowers, and pads with yellow globes                                                |

- **Where they grow is from the film** as far as it shows. The wedge between the two paths is fenced, with vines over the rail and weeds as high as it. Both edges of the path are rough there. Further into the woods the fences are clean. The spatterdock begins just beyond the cables at the beach.
- **There was no photograph of goldenrod.** It is drawn as it is known to look before it flowers.
- **A few more were looked at and left out**, trout lilies and Virginia creeper among them.

## How the trees were placed

- **Where the count and the lidar agree**, a tree has the trunk that was counted and the crown that was measured. That is so for most of the large ones.
- **A tree that was counted under others** has no crown in the lidar. It has one like that of the tree nearest to it in kind and size, made slighter for standing in the shade.
- **A tree that was never counted** has a kind that is common among those that were, of its height.
- **None grows out of asphalt.** The count is good to a meter or two, so one that comes out on a path goes to the nearest ground beside it.
- **A few names stand for several.** A pagoda tree is drawn as a locust, a hickory as an ash, and a serviceberry as a dogwood. `KNOWN` in `scripts/flora/species.py` has all of them.
- `tests/trees.test.ts` holds every tree within 28 meters of the walk to the count, by its place, its kind and how thick it is.

## Less sure

- **The film is of 2013.** The paths, fences and bridge are taken to be as they were then, but where the later pictures from the air show otherwise. The slabs of the beach are from those.
- **The first 57 meters are not in the film.** The path, the lawns and the shore of the Lower Pool there are from the photograph of 2024, and the trees from the count. A thin line along the water side of the path is taken to be the same fence as further on.
- **The falls** are under leaves in every picture from the air. How they come down is from the lidar, and the rocks on them are made up.
- **The bed of the pool** was not measured. It slopes from the shore as the beach does.
- **The shrubs** are the kinds that grow there, but where each one stands is made up.
