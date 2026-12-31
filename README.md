# Walking Prospect

A walk round the Upper Pool in Prospect Park, Brooklyn, on a rainy day in the first week of May. It runs in a browser with WebGPU, on a computer or a phone. An iPhone needs iOS 26 or later. It is made with the engine of [Walking in the Rain](https://github.com/krispya/walking-in-the-rain).

A child walks down a path in the rain. At first there is only white paper, their footsteps, and the shape the rain makes as it breaks on them. As they go on, the world is drawn in around them in pencil, then the color runs out over it, and last of all the child is painted too. All of that happens under the trees, so that the picture is whole by the time they come out by the water. It is a real path, 241 meters of it: along the lawn and the Lower Pool, under the old elms, past Dog Beach to where the paths meet at the corner of the Long Meadow, along the shore under the oaks and elms, and over the Fallkill Bridge to the fork in the woods.

Just short of the bridge a trail goes off into the woods. It is the Fallkill Trail, which had been behind a fence for 28 years when it was opened in 2023: woodchips between logs, along the still water below the falls, up over the hill among oaks and cherries, and out at the edge of the Long Meadow. From there a path along the meadow leads back to where the paths meet. That is another 238 meters, and the child can go round it either way.

![A map of the walk and the trail, and of the other trails in the park](references/trails.svg)

Leave the controls alone and the child walks by themselves, along the trail too if that is where they are. At the end of the walk the rain washes the picture away and it begins again.

The child can leave the path, go down the beach to the edge of the water, out on the meadow and up to the fences. Left alone out there they stand for a while and then find their way back.

## Controls

On a computer, click to take control and start the sound. Move with WASD or the arrow keys, look with the mouse, and hold Shift to run. Press Escape to release the mouse. The number keys go to the stages of the picture, from 1 for white paper to 4 for the finished painting, and the ones after that to places along the walk, with the trail last.

On a phone, touch anywhere and drag to walk. Swipe with a second finger to look around. To run, push up to the runner above the stick and hold there until it turns gold. The sound starts with your first touch.

The walk starts without sound. The loudspeaker in the top right corner turns it on and off, and so does M. Turned off by hand, it stays off. It grows fainter when you leave it alone.

The screen stays on while the walk is open, once you have touched it. To play with no browser round the picture, add the page to your home screen: in Safari, Share and then Add to Home Screen.

Add `?stage=3` to the address to start further into the painting, `?at=155` to start so many metres along the walk, `?trail=20` to start on the trail, and `?stats` to see the frame rate.

## Running it

```sh
pnpm install
pnpm dev
```

Every push to `main` is tested, built and published to GitHub Pages.

The files in `public/assets` are made by the scripts in `scripts`. After `scripts/build.py`, `scripts/child.py` or `scripts/child-light.ts`, run `node scripts/pack.ts` to pack what they made for the app. `scripts/trails.py` draws the map of the trails.

## How it loads

The walk starts before most of it is here. Each part is asked for when the one before it has come:

1. The child, the shape of the ground in rough and where the walk begins in full, about half a megabyte with the code. The page asks for these before its script has arrived, and the child sets out on white paper.
2. The rest of the ground, the grass and the trees within 80 m of the start, about 0.6 MB. Then the first lines are drawn.
3. All the other trees, and last the color of the ground, about 1.3 MB.

The sound is another 1.2 MB, and is heard as it comes. Whatever is far from the walk and the trail is stored more coarsely than what is beside it: `scripts/pack.ts` says how much.

The lines spread out from the child as they walk, and are held back to where all the trees have come, so none is seen to appear. The color waits for everything. Once it is all here, the light that comes up off the ground is worked out for every metre of it, from its color and the shadows that lie on it, for a fence to be green at the foot where it stands in grass. The sun does not move, so that is done once, in `src/frontends/webgpu/soil.ts`. What there is to work out goes a few milliseconds at a time, with frames in between. The code for this is in `src/stream` and `src/flora/nearby.ts`.

The ring before the walk is mostly for the shaders, which a browser compiles the first time it gets them. In Safari nothing else is answered while one of them compiles, neither a frame nor a buffer, and it gives up on an answer after a quarter of a minute. So they go one at a time, the walk begins when they are done, and the trees are planted meanwhile. See `createTurns` in `src/frontends/webgpu/pipelines.ts`. Most of what there is to compile in any of them is the light, so all that grows has two between them: one for what is solid, and one for what has holes in it.

It is made to run at 60 frames a second. When frames come late, or all of them a little slowly, fewer pixels are drawn, and more again when there is time to spare. If fewer do not help, because the browser itself shows only every other frame, they all go back. The edges are smoothed over a few frames, on a phone and on a desk alike, and the picture is never larger than 1920 by 1080. The wire of the fences is too fine for that, so it goes on afterwards, with the rain. Four samples to a pixel would do that too, and `?samples=4` brings them back to compare, but Safari takes eight times as long over the scene with them. See `src/frontends/webgpu/governor.ts` and `quality.ts`.

A build puts a mark in the name of every file that goes by what is in it, and the browser keeps the files under those names. Someone who comes back only downloads what has changed, however often a new version is published. If the signal drops, whatever was on its way is asked for again. If the picture is held up for more than a few seconds a line at the foot of the view says what it waits for, and if something fails, what that was.

## How the water runs

The stream is worked out as it goes, on the GPU, in cells of six centimeters. Water comes up at the head of the falls, and from there on it finds its own way: it piles up before the boulders, parts round them, breaks where it lands and comes to rest in the pool. Nothing in it is drawn beforehand.

- **The bed** is the ground beside the stream, laid more finely than the survey has it, with every rock that is drawn. `src/frontends/webgpu/water` has both.
- **The flow** is shallow water, in 240 steps to the second. It stands still while nobody is near. See `shaders/flow.wgsl`.
- **The foam** comes from how fast the water falls and how hard it runs into slower water, and goes with it. See `shaders/froth.wgsl`.
- **The surface** is drawn over a finished picture of the rest, and bends and dims what is under it. It has no edge, and gets thinner until it is gone. See `shaders/water.wgsl`.
- **The banks** are wet where the water has been lately, and as far up as it splashes.

A phone has cells twice as wide and half as many steps. [What it was made to look like](references/README.md#how-the-water-looks) is with the other references.

## Where it comes from

- **The map.** The paths and the water are from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). What is derived from it, in `public/assets/land`, is available under the same license.
- **The trees.** Which trees there are, where each stands and how thick it is, is from the [tree map of the Prospect Park Alliance](https://www.prospectpark.org/learn-more/what-we-do/sustaining-the-environment/prospect-park-trees/treekeeper-database/) and the [Forestry Tree Points](https://data.cityofnewyork.us/d/hn5i-inap) of NYC Parks, both as they stood in December of 2026. Those that have come down since the lidar was flown are left out, with a stump where there is one.
- **The ground and the crowns.** The shape of the ground and of every crown is from the lidar that NOAA and the City of New York flew from May to July of 2017, in the public domain. The wood of each tree is grown from its foot out to the leaves that the lidar struck. The color of the ground is from the [New York State orthoimagery](https://gis.ny.gov/orthoimagery) of the spring of 2024.
- **What grows under them.** The shrubs and flowers are those that people have found by the pool in April and May, on [iNaturalist](https://www.inaturalist.org/observations?iconic_taxa=Plantae&swlat=40.6605&swlng=-73.9742&nelat=40.6650&nelng=-73.9685): spicebush and viburnum, garlic mustard along every path, wild geranium, violets, mayapples and ferns that have just unrolled. How each looks in the first week of May is from [photographs taken round New York](references/README.md#how-each-plant-looks), also from iNaturalist. Along the trail it is what has been found within thirty meters of it: spicebush, blue phlox, columbine, jumpseed and Christmas fern. The vines and the weeds are where the film of the walk has them, and where each of the rest stands is made up.
- **The trail.** Its line is from OpenStreetMap and its slope from the lidar. The woodchips, the logs and the stakes behind them, the boulders and the rhododendrons are from [photographs of it](references/README.md#how-the-trail-looks).
- **The child.** Modeled in Blender, with a head and hands from [MakeHuman](http://www.makehumancommunity.org) ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)).
- **The sound.** Cut from [Freesound](https://freesound.org) recordings, all CC0, by bruno.auzet, newlocknew, Colonnades, richwise, VKProduktion, audioninja001, Yuval, Whats_T, OBXJohn, launemax, kvgarlic and TRP. `scripts/sound.py` lists each of them. The birds are a wood thrush, a robin, a cardinal and a red-winged blackbird.
- **The upscaler.** [@pmndrs/upscaler](https://github.com/pmndrs/upscaler), under the MIT license in `vendor/upscaler`, with the changes listed there.

The look owes a lot to _rain_ (2013) and _Mixtape_ (2025).
