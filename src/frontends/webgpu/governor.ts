/** The frame rate the picture is sized for. */
const REFRESH = 1000 / 60;
// A frame that misses a refresh arrives a whole refresh late, so count late frames
// and ignore how late they are.
const LATE = 6;
// Longer than this is a hidden tab or a pipeline compiling, not the frame rate.
const STALL = 250;
const WINDOW = 60;
/** Step down when this share of a window was late. One frame in twelve reads as stutter. */
const TOO_SLOW = 0.08;
/**
 * A display that waits for its frames shows each as soon as it is there, so none of them is late, and all of them
 * are a little slow. This is how many times a refresh they may take on the whole.
 */
const DRAGGING = 1.04;
/** What a step down has to make of that. If it does not, it is the display that is slow. */
const HELPED = 0.98;
/** Good for so many windows before that is asked again, and for twice as many each time after. */
const BELIEVED = 10;
/**
 * So many frames in a row that each take two refreshes, at the coarsest step, and it is not the pixels that hold
 * them up. A browser does that to save power, and now and then falls into it and stays there.
 */
const HALVED = 60;
/** The most of a refresh the GPU can work for and still be said to have been kept waiting. */
const KEPT = 1.1;
/** A window this clean counts towards stepping back up. */
const SMOOTH = 0.02;
/** A finer step is tried soon if its GPU time is expected to stay under this share of a refresh. */
const HEADROOM = 0.7;
/** Above this share of a refresh the GPU reads as having nothing left. */
const SPENT = 0.85;
/**
 * How many times longer to wait before trying a finer step when the GPU reads as spent. Safari
 * reports a whole refresh for every frame however little the GPU did, so the reading cannot
 * rule a finer step out. It can only make the wait a long one.
 */
const DOUBTED = 6;
/** How many times longer to wait before trying a step that the GPU times do not vouch for. */
const UNSURE = 3;
/** When the GPU works for less than this share of a refresh, late frames are not its doing. */
const IDLE = 0.5;
/** Good windows needed before a finer step is tried. About five seconds. */
const PATIENCE = 5;
/**
 * Work that comes back this long after it was sent was queued behind the frames before it.
 * Safari goes on handing out frames on time while its GPU falls behind, so the lateness
 * shows here and nowhere else: as a picture that trails the hand by a tenth of a second.
 */
const BEHIND = 3 * REFRESH;
/**
 * The most frames after a change of step that are given to the queue to empty of work sent at
 * the old size. A phone near its limit at the new one takes a second or more over it.
 */
const SETTLING = 120;
/** This many frames in a row come back promptly, and the queue has emptied. */
const EMPTIED = 12;
/** The longest a failed step is left alone, as a multiple of the usual wait. */
const LONGEST = 16;
/** A step that holds for this many windows is trusted a little more. About two minutes. */
const PROVEN = 120;

/**
 * Chooses the step of a resolution ladder. Step zero is the finest. `costs` is the GPU work
 * of each step relative to the others.
 *
 * It drops a step as soon as enough frames have run late, or have come back from the GPU
 * well after they were sent. It climbs after a smooth spell: a short one when the GPU time
 * measured at this step, scaled to the finer one, leaves room to spare, and a long one
 * otherwise, because a GPU that slows its clock under a light load reports longer times
 * than it needs. The wait is longest when the times say the GPU has nothing left. A step
 * that had to be left is tried again after twice as long each time, and after half as long
 * once it has held for a couple of minutes. After a change it judges nothing by the queue
 * until the queue has emptied of the old size, or the step it fell to would take the blame
 * for the one it left. It also drops a step when no frame is late and yet all of them are a little
 * slow, but only for as long as that helps: a display with fifty refreshes to the second is not
 * made faster by fewer pixels. Nor is a browser that has made up its mind to show every other
 * frame. When each still takes two refreshes with the fewest pixels there are, they all go back
 * to what they were, and for a while two refreshes are what a frame is given. The first `warmup`
 * frames are not judged at all, and neither are those it is told to `rest` for: pipelines are
 * compiling, scenery is on its way in or the picture has a new size, and the GPU is busy with
 * what is not the picture.
 */
export function createGovernor(costs: readonly number[], start = 0, warmup = 0) {
  const steps = costs.length;
  let step = Math.min(Math.max(start, 0), steps - 1);
  let last = -1;
  let frames = 0;
  let late = 0;
  let lagging = 0;
  let good = 0;
  let held = 0;
  let settling = 0;
  let prompt = 0;
  let work = 0;
  let works = 0;
  let behind = 0;
  /** How long the frames took that were not late, and what they took before a step down that was only for that. */
  let steady = 0;
  let dragged = 0;
  /** For how many windows more it is taken to be the display that is slow, and for how many the next time. */
  let excused = 0;
  let excuse = BELIEVED;
  /** How many refreshes a frame is given, and for how many windows more it is given two. */
  let beat = 1;
  let spell = 0;
  let nextSpell = BELIEVED;
  /** The step it stood at when frames began to be late, and what each step asked for then. */
  let fell: { step: number; waits: number[] } | undefined;
  /** How many frames in a row took two refreshes at the coarsest step. */
  let halved = 0;
  /** How many times the usual wait each step asks before it is tried. */
  let waits = costs.map(() => 1);
  const report = { late: 0, gpu: 0, fps: 0, behind: 0 };
  let span = 0;

  function move(to: number) {
    step = to;
    good = 0;
    held = 0;
    lagging = 0;
    settling = SETTLING;
    prompt = 0;
    // Times measured at the old size say nothing about the new one.
    work = 0;
    works = 0;
    behind = 0;
  }

  /** Begins the window again, so that nothing from before is held against what comes. */
  function forget() {
    frames = 0;
    late = 0;
    lagging = 0;
    span = 0;
    steady = 0;
    work = 0;
    works = 0;
    behind = 0;
  }

  return {
    get step() {
      return step;
    },
    /** Whether it is leaving frames unjudged. */
    get isResting() {
      return warmup > 0;
    },
    /** Leaves the next so many frames unjudged, and forgets how the last ones went. */
    rest(count: number) {
      warmup = count;
      forget();
    },
    /**
     * The last full window: share of late frames, mean GPU milliseconds or zero, frames a
     * second, and how long after it was sent a frame's work came back, in milliseconds.
     */
    report,
    /**
     * Takes how long the GPU worked on one frame, and how long after the frame was sent its
     * work came back, both in milliseconds.
     */
    work(ms: number, after = 0) {
      if (!(ms >= 0) || ms > STALL) return;
      work += ms;
      works++;
      behind += after;
      if (settling > 0) {
        prompt = after < BEHIND ? prompt + 1 : 0;
        if (prompt >= EMPTIED) settling = 0;
      } else if (after > BEHIND && after < STALL && warmup <= 0) lagging++;
    },
    /** Takes the time of each frame in milliseconds and returns the step to draw it at. */
    frame(now: number) {
      const interval = now - last;
      const stalled = last < 0 || interval > STALL || interval <= 0;
      last = now;
      if (stalled || warmup-- > 0) return step;
      frames++;
      span += interval;
      const due = beat * REFRESH;
      if (interval > due + LATE) late++;
      else steady += interval;
      if (settling > 0) settling--;

      const gpu = works >= frames / 2 ? work / works : 0;
      // A display held to thirty frames a second, as a phone saving power is, makes every
      // frame late while the GPU sits idle. Fewer pixels would not bring any of them back.
      const idle = gpu > 0 && gpu < IDLE * due;
      // Enough late frames settle it without waiting for the window to fill. So does a queue.
      const queued = lagging > TOO_SLOW * WINDOW;
      const slow = (late > TOO_SLOW * WINDOW && !idle) || queued;
      if (frames < WINDOW && !slow) return step;

      const share = late / frames;
      const pace = frames > late ? steady / (frames - late) : 0;
      const trailing = lagging / frames;
      const mean = span / frames;
      const isHalved = Math.abs(mean / REFRESH - 2) < 0.15 && share > 0.9;
      halved = isHalved && step === steps - 1 ? halved + frames : 0;
      report.late = share;
      report.gpu = gpu;
      report.fps = 1000 / mean;
      report.behind = works ? behind / works : 0;
      frames = 0;
      late = 0;
      lagging = 0;
      span = 0;
      steady = 0;
      work = 0;
      works = 0;
      behind = 0;

      // Fewer pixels brought none of them back, so it may as well be a good picture at half the rate
      if (halved >= HALVED && beat === 1 && fell && gpu < KEPT * REFRESH) {
        beat = 2;
        spell = nextSpell;
        nextSpell *= 2;
        halved = 0;
        waits = fell.waits;
        move(fell.step);
        fell = undefined;
        return step;
      }
      // It is over as soon as they come faster, and is asked again now and then in case fewer pixels would help
      if (beat === 2 && (mean < 1.5 * REFRESH || --spell <= 0)) {
        beat = 1;
        good = 0;
        return step;
      }

      if (excused > 0) excused--;
      const isDragging = !slow && !idle && !excused && pace > DRAGGING * due;
      if (isDragging && dragged && pace > HELPED * dragged) {
        // Fewer pixels made no difference, so it may as well have them back
        excused = excuse;
        excuse *= 2;
        dragged = 0;
        move(step - 1);
        return step;
      }
      dragged = isDragging && step < steps - 1 ? pace : 0;
      if (slow || dragged) {
        if (step < steps - 1) {
          if (slow && beat === 1) fell ??= { step, waits: [...waits] };
          // This size did not hold, so it is left alone for longer the next time.
          waits[step] = Math.min(LONGEST, waits[step]! * 2);
          move(step + 1);
        }
        good = 0;
        return step;
      }
      fell = undefined;
      if (beat === 2) return step;
      if ((share > SMOOTH && !idle) || trailing > SMOOTH || isDragging) {
        good = 0;
        return step;
      }
      good++;
      if (++held % PROVEN === 0) waits[step] = Math.max(1, waits[step]! / 2);
      if (step === 0) return step;
      const fits = gpu > 0 && (gpu * costs[step - 1]!) / costs[step]! < HEADROOM * REFRESH;
      const doubt = fits ? 1 : gpu > SPENT * REFRESH ? DOUBTED : UNSURE;
      if (good >= doubt * PATIENCE * waits[step - 1]!) move(step - 1);
      return step;
    },
  };
}
