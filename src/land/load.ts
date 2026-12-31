import type { Vec3 } from 'math';
import { holdBreath } from '../stream/breather.ts';
import { countColumns, readColumns, type Column } from '../stream/columns.ts';
import { creekProfile } from './creek.ts';

/**
 * What scripts/build.py wrote to land.json. x is to the east, y up and z to the south. What it says of the
 * plants is in there too, and src/flora reads it.
 */
export type Survey = {
  /** The corner of the ground in the north-west, how many metres it goes on for, and the size of a block. */
  area: { west: number; north: number; columns: number; rows: number; block: number };
  /** A point for every metre of the walk. */
  route: [x: number, z: number][];
  /** The footbridge, from one end to the other. */
  decks: { width: number; points: Vec3[] }[];
  /** The surface of the stream, from its head to where it runs into the pool, and how far it goes to either side. */
  creek: [x: number, y: number, z: number, half: number][];
  /** Still water: how high it stands, the line round it, and those round what stands in it. */
  pools: { level: number; shore: [x: number, z: number][]; islets: [x: number, z: number][][] }[];
  /** Black posts with wire mesh between them, or low ones out in the water with two cables. */
  fences: { kind: 'mesh' | 'cable'; points: Vec3[] }[];
  /** The way whoever sits on a bench looks is turned from the east toward the north. */
  benches: [x: number, y: number, z: number, turn: number][];
  baskets: Vec3[];
  boulders: [x: number, y: number, z: number, across: number, height: number, turn: number][];
  /** Trees that were left where they fell: the two ends of each, and how thick it is halfway through. */
  logs: [ax: number, ay: number, az: number, bx: number, by: number, bz: number, radius: number][];
  /** What is left of those that were sawn off. */
  stumps: [x: number, y: number, z: number, radius: number][];
};

/** Reads a file of public/assets/land by its name. */
export type ReadAsset = (name: string) => Promise<ArrayBuffer>;

/** A picture of the land from above, with so many bytes to a point of it. */
export type Chart = {
  width: number;
  height: number;
  channels: number;
  data: Uint8Array<ArrayBuffer>;
};

/** The ground, the way over it, and where things stand. */
export type LandMap = ReturnType<typeof layMap>;
/** The same with all there is on the ground. */
export type WholeLand = Awaited<ReturnType<typeof loadWhole>>;

/** How far under where the game counts from the heights in the files begin. In step with BELOW in grid.py. */
export const BELOW = 20;

/** Turns whole numbers from the files back into metres. In step with packed() in grid.py. */
export function unpack(area: Survey['area'], x: number, y: number, z: number): Vec3 {
  return [area.west + x / 64, y / 256 - BELOW, area.north + z / 64];
}

/** Lays the columns of a file side by side, as a picture. The numbers in it go up to `most`. */
async function readChart(
  file: ArrayBuffer,
  width: number,
  most = 255,
  breathe = holdBreath
): Promise<Chart> {
  const channels = countColumns(file);
  let data = new Uint8Array(0);
  let k = 0;
  for (const column of readColumns(file)) {
    await breathe();
    if (!k) data = new Uint8Array(column.length * channels);
    for (let i = 0; i < column.length; i++) data[i * channels + k] = (column[i]! * 255) / most;
    k++;
    await breathe();
  }
  return { width, height: data.length / channels / width, channels, data };
}

export async function loadSurvey(read: ReadAsset) {
  return JSON.parse(new TextDecoder().decode(await read('land.json'))) as Survey;
}

/**
 * All of the ground is in opening.bin, but only so many metres apart, and in steps so many times larger.
 * Round the first of the walk it is there in full as well, for somebody is on it before the rest of it
 * has come.
 */
export const OPENING = { apart: 4, coarse: 8, ahead: 100, room: 44 };

/** Which of the ground is there in full from the first: the first point across and down, and how many. */
export function findOpening({ route, area: { west, north, columns, rows } }: Survey) {
  const { ahead, room } = OPENING;
  const first = route.slice(0, ahead);
  const [xs, zs] = [first.map(([x]) => x - west), first.map(([, z]) => z - north)];
  const [i, j] = [xs, zs].map((v) => Math.max(0, Math.floor(Math.min(...v) - room)));
  return {
    i: i!,
    j: j!,
    wide: Math.min(columns, Math.ceil(Math.max(...xs) + room)) - i!,
    deep: Math.min(rows, Math.ceil(Math.max(...zs) + room)) - j!,
  };
}

/** Points that are so far apart over so many metres, with one at either end. */
export const countApart = (long: number) => Math.ceil((long - 1) / OPENING.apart) + 1;

/** From steps of two millimetres. */
const toHeight = (step: number) => step / 500 - BELOW;

/** Reads the ground as well as it is known at first. In step with scripts/pack.ts. */
function readOpening(file: ArrayBuffer, survey: Survey) {
  const { columns, rows } = survey.area;
  const [broad, full] = [...readColumns(file)] as [Column, Column];
  const heights = new Float32Array(columns * rows);
  const across = countApart(columns);
  for (let j = 0; j < rows; j++) {
    const v = Math.min(countApart(rows) - 1.001, j / OPENING.apart);
    const above = Math.floor(v) * across;
    for (let i = 0; i < columns; i++) {
      const u = Math.min(across - 1.001, i / OPENING.apart);
      const at = above + Math.floor(u);
      const [s, t] = [u % 1, v % 1];
      const top = broad[at]! * (1 - s) + broad[at + 1]! * s;
      const bottom = broad[at + across]! * (1 - s) + broad[at + across + 1]! * s;
      heights[j * columns + i] = toHeight((top * (1 - t) + bottom * t) * OPENING.coarse);
    }
  }
  const { i, j, wide } = findOpening(survey);
  for (const [k, step] of full.entries())
    heights[(j + Math.floor(k / wide)) * columns + i + (k % wide)] = toHeight(step);
  return heights;
}

function layMap(survey: Survey, heights: Float32Array<ArrayBuffer>) {
  const { route, area, decks } = survey;
  const { west, north, columns, rows } = area;

  /** The height of the bare ground. */
  function groundHeight(x: number, z: number) {
    const u = Math.min(columns - 1.001, Math.max(0, x - west));
    const v = Math.min(rows - 1.001, Math.max(0, z - north));
    const i = Math.floor(u);
    const j = Math.floor(v);
    const at = j * columns + i;
    const top = heights[at]! + (heights[at + 1]! - heights[at]!) * (u - i);
    const below = at + columns;
    const bottom = heights[below]! + (heights[below + 1]! - heights[below]!) * (u - i);
    return top + (bottom - top) * (v - j);
  }

  /**
   * The height of what a foot comes down on, which over the stream is a bridge. A bridge that is higher
   * than `head` is overhead, and does not count.
   */
  function floorHeight(x: number, z: number, head = Infinity) {
    for (const { points, width } of decks) {
      for (let i = 0; i < points.length - 1; i++) {
        const [ax, ay, az] = points[i]!;
        const [bx, by, bz] = points[i + 1]!;
        const dx = bx - ax;
        const dz = bz - az;
        const t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
        if (t < 0 || t > 1) continue;
        if (Math.hypot(x - ax - dx * t, z - az - dz * t) > width / 2) continue;
        const deck = ay + (by - ay) * t;
        if (deck > head) continue;
        return Math.max(deck, groundHeight(x, z));
      }
    }
    return groundHeight(x, z);
  }

  const length = route.length - 1;

  /** Where the walk is after so many metres. */
  function pointAt(along: number): [x: number, z: number] {
    const s = Math.min(length - 0.001, Math.max(0, along));
    const i = Math.floor(s);
    const [ax, az] = route[i]!;
    const [bx, bz] = route[i + 1]!;
    return [ax + (bx - ax) * (s - i), az + (bz - az) * (s - i)];
  }

  /** The yaw that faces along the walk, taken over a few metres so that it turns smoothly. */
  function yawAt(along: number, over = 2) {
    const middle = Math.min(length - over, Math.max(over, along));
    const [ax, az] = pointAt(middle - over);
    const [bx, bz] = pointAt(middle + over);
    return Math.atan2(ax - bx, az - bz);
  }

  /** Which point of the walk is nearest, looking near a guess when there is one, and on which side of it this is. */
  function nearest(x: number, z: number, guess?: number) {
    const from = guess === undefined ? 0 : Math.max(0, Math.floor(guess) - 12);
    const to = guess === undefined ? length : Math.min(length, Math.ceil(guess) + 12);
    let along = from;
    let across = Infinity;
    let isLeft = false;
    for (let i = from; i < to; i++) {
      const [ax, az] = route[i]!;
      const [bx, bz] = route[i + 1]!;
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      const away = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (away < across) {
        across = away;
        along = i + t;
        isLeft = (x - ax - dx * t) * dz > (z - az - dz * t) * dx;
      }
    }
    return { along, across, isLeft };
  }

  return {
    ...survey,
    length,
    heights,
    /**
     * How far inside the edge of the woodchips, the asphalt, the slabs of the beach and the bed of any
     * water it is. Not there until the land is whole.
     */
    cover: undefined as Chart | undefined,
    /** How green the ground is, how deep in the shade of trees and how thick with grass. Not there until layDamp is done. */
    damp: undefined as Chart | undefined,
    groundHeight,
    floorHeight,
    pointAt,
    yawAt,
    nearest,
  };
}

/** Loads all that it takes to set out on white paper. */
export async function loadOpening(read: ReadAsset, surveyed = loadSurvey(read)) {
  const [survey, file] = await Promise.all([surveyed, read('opening.bin')]);
  return layMap(survey, readOpening(file, survey));
}

/**
 * Loads the ground in full and all that is built on it, and makes the land that is there already whole.
 * The trees and the colors of the ground come later.
 */
export async function loadWhole(
  read: ReadAsset,
  opened: LandMap | Promise<LandMap>,
  breathe = holdBreath
) {
  const [land, groundFile, coverFile] = await Promise.all([
    opened,
    read('ground.bin'),
    read('cover.bin'),
  ]);
  const { area, heights, groundHeight } = land;
  const cover = await readChart(coverFile, (area.columns - 1) * 2, 255, breathe);
  const [packed] = readColumns(groundFile);
  await breathe();
  // All at once from here, for somebody may be standing on it
  for (const [i, step] of packed!.entries()) heights[i] = toHeight(step);
  return Object.assign(land, { channel: creekProfile(land.creek, groundHeight), cover });
}

/** Loads the whole of it at once. */
export const loadLand = (read: ReadAsset, surveyed?: Promise<Survey>) =>
  loadWhole(read, loadOpening(read, surveyed));

/**
 * Lays how green the ground is, how deep in the shade and how thick with grass on land that is there already. This
 * is asked for along with the trees. See src/flora/load.ts.
 */
export async function layDamp(land: LandMap, file: ArrayBuffer, breathe = holdBreath) {
  const damp = await readChart(file, land.area.columns - 1, 63, breathe);
  Object.assign(land, { damp });
  return damp;
}
