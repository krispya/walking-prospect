"""Cuts field recordings into rain, creek water, distant calls and footsteps.

Every recording is from Freesound and in the public domain (CC0), which asks for no credit. These are
the previews that Freesound serves to anyone, kept in node_modules/.cache/sound.

- pavement: 664162, soft rain drops.wav, by bruno.auzet
- leaves: 818347, RAIN_Late Spring.Residential Area.Lawn.Under The Shade Of Trees.Drops On Vegetation 1_EM, by newlocknew
- raincoat: 760054, Light Rain on Umbrella Canvas, by Colonnades
- hood: 521017, Light rain under umbrella, by richwise
- calls, of the birds that sing in Prospect Park at the start of May:
  - wood thrush: 156826, WoodThrushinMorningShawneeForestMay272012, by kvgarlic
  - robin: 616969, 210504 American Robin, dawn song close, by TRP
  - cardinal: 572738, Northern Cardinal machine gun song longer 6am 180522, by TRP
  - red-winged blackbird, which nests in the reeds by the pool: 616947, 210324 Red-winged Blackbird, by TRP
- creek: 231536, Creek 06 (loop), by VKProduktion
- path: 455061, footsteps-wet-dirt-and-leaves, by audioninja001
- paving: 205817, footsteps pavement street, by Yuval
- grass: 760861, Walking through long grass and brush on wet ground, by Whats_T
- bridge: 253090, Footsteps over Wooden Bridge, by OBXJohn
- splash: 249911, footsteps in a water puddle, by launemax

Usage: python scripts/sound.py, with numpy, scipy and ffmpeg.
Writes public/assets/sound, which src/frontends/audio/samples.ts reads.
"""

import subprocess
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
from scipy.ndimage import gaussian_filter, uniform_filter1d
from scipy.signal import butter, find_peaks, istft, sosfiltfilt, stft

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "node_modules/.cache/sound"
OUT = ROOT / "public/assets/sound"
RATE = 44100

# In step with src/frontends/audio/samples.ts
LOOP, MARGIN = 20.0, 0.2
SLOT, TAKES = 0.5, 8
# And with src/frontends/audio/scape.ts
CALL = 4.0

FADE = 1.6


def fetch(number, uploader):
    path = CACHE / f"{number}.ogg"
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        url = f"https://cdn.freesound.org/previews/{number // 1000}/{number}_{uploader}-hq.ogg"
        with urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=600) as response:
            path.write_bytes(response.read())
    return path


def load(number, uploader, channels):
    command = ["ffmpeg", "-v", "error", "-i", str(fetch(number, uploader)), "-f", "f32le", "-ac", str(channels), "-ar", str(RATE), "-"]
    raw = subprocess.run(command, capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, channels).astype(float)


def above(x, hertz, order=2):
    return sosfiltfilt(butter(order, hertz, "highpass", fs=RATE, output="sos"), x, axis=0)


def softened(x, hertz, share):
    """Takes the edge off, by leaving only a share of what is above a pitch."""
    low = sosfiltfilt(butter(1, hertz, "lowpass", fs=RATE, output="sos"), x, axis=0)
    return low + (x - low) * share


def level(x):
    return np.sqrt((x**2).mean())


def rounded(x, top=0.89):
    """Bends the few highest peaks over instead of clipping them."""
    knee = top * 0.6
    high = np.abs(x) > knee
    y = x.copy()
    y[high] = np.sign(x[high]) * (knee + (top - knee) * np.tanh((np.abs(x[high]) - knee) / (top - knee)))
    return y


def save(name, x, kilobits, opus=56):
    """Writes it as Opus, and larger as MP3 for a browser that cannot read that.

    At these rates the Opus of rain is nearer to the recording than the MP3 is, band by band."""
    OUT.mkdir(parents=True, exist_ok=True)
    sizes = []
    for end, how in ("webm", ["libopus", "-fflags", "+bitexact", "-vbr", "constrained", "-b:a", f"{opus}k"]), ("mp3", ["libmp3lame", "-b:a", f"{kilobits}k"]):
        path = OUT / f"{name}.{end}"
        command = ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ac", str(x.shape[1]), "-ar", str(RATE), "-i", "-",
                   "-map_metadata", "-1", "-c:a", *how, str(path)]
        subprocess.run(command, input=rounded(x).astype(np.float32).tobytes(), check=True)
        sizes.append(f"{path.stat().st_size // 1024} KB")
    print(f"{name}: {len(x) / RATE:.2f} s, {x.shape[1]} ch, {20 * np.log10(level(x)):.1f} dB, {' or '.join(sizes)}")


def save_loop(name, y, loudness, kilobits):
    margin = int(MARGIN * RATE)
    y *= 10 ** (loudness / 20) / level(y)
    save(name, np.concatenate([y[-margin:], y, y[:margin]]), kilobits)


def rain(name, x, passages, kilobits):
    """Join quiet stretches away from the calls and ringing metal. Crossfade the last into the first too."""
    fade = round(0.8 * RATE)
    t = np.linspace(0, np.pi / 2, fade)[:, None]
    cuts = []
    for start, seconds in passages:
        a = round(start * RATE)
        cut = x[a : a + seconds * RATE + fade]
        cuts.append(cut / level(cut))
    for i, cut in enumerate(cuts):
        cut[:fade] = cut[:fade] * np.sin(t) + cuts[i - 1][-fade:] * np.cos(t)
    y = np.concatenate([cut[:-fade] for cut in cuts])
    if name == "pavement":
        # A few drops hit metal hard enough to mark time. Ease just those peaks down in both ears.
        power = uniform_filter1d(np.mean(y ** 2, axis=1), round(0.018 * RATE), mode="wrap")
        gain = np.maximum(1, power / (6 * power.mean())) ** -0.35
        y *= uniform_filter1d(gain, round(0.012 * RATE), mode="wrap")[:, None]
    save_loop(name, y, -31, kilobits)


def calls(phrases):
    """Lifts each phrase of song out of the air around it, and puts it in a slot of its own."""
    takes = []
    for number, uploader, start in phrases:
        x = load(number, uploader, 1)[:, 0]
        f, t, z = stft(x, fs=RATE, nperseg=1764, noverlap=1323)
        power = gaussian_filter(abs(z) ** 2, (0.8, 1.2))
        # What is always there at a pitch is the wind, the town and the insects
        air = np.percentile(power, 40, axis=1, keepdims=True)
        mask = np.clip((power / (air + 1e-16) - 9) / 40, 0, 1)
        mask[(f < 1300) | (f > 9000)] = 0
        _, song = istft(z * gaussian_filter(mask, (1, 1.8)), fs=RATE, nperseg=1764, noverlap=1323)
        a = round(start * RATE)
        call = song[a : a + round(CALL * RATE)].copy()
        # It comes from up in a tree some way off
        call = softened(call, 4200, 0.45)
        edge = np.arange(len(call)) / RATE
        call *= np.sin(np.pi / 2 * np.minimum(1, np.minimum(edge, edge[::-1]) / 0.2)) ** 2
        # As loud as one another at their loudest, however short they are
        loudest = np.sqrt(uniform_filter1d(call**2, RATE).max())
        takes.append(call * (10 ** (-28 / 20) / loudest))
    save("calls", np.concatenate(takes)[:, None], 64)


def loop(name, number, uploader, channels, low, loudness, kilobits, trim=0.5):
    """The steadiest stretch, melted into itself, with a little more of it at either end."""
    x = above(load(number, uploader, channels), low)[int(trim * RATE) : -int(trim * RATE)]
    long, fade = (int(s * RATE) for s in (LOOP, FADE))
    beat = RATE // 2
    loud = np.array([level(x[i : i + beat]) for i in range(0, len(x) - beat, beat)])
    span = (long + fade) // beat + 1
    starts = range(max(1, len(loud) - span))
    start = min(starts, key=lambda i: np.log(loud[i : i + span]).std()) * beat
    start = min(start, len(x) - long - fade)
    t = np.linspace(0, np.pi / 2, fade)[:, None]
    y = x[start : start + long].copy()
    y[:fade] = y[:fade] * np.sin(t) + x[start + long : start + long + fade] * np.cos(t)
    if name == "raincoat":
        # A short rush on the canvas gives the loop away. Ride the level over whole seconds,
        # leaving the attack and decay of each drop alone. The last second leads into the first.
        seconds = y.reshape(-1, RATE, channels)
        rms = np.sqrt(np.mean(seconds**2, axis=(1, 2)))
        gain = np.minimum(1.6, (level(y) / np.maximum(rms, 1e-9)) ** 0.65)
        y *= np.interp(np.arange(long) / RATE, np.arange(len(gain)) + 0.5, gain, period=LOOP)[:, None]
    save_loop(name, y, loudness, kilobits)


def path_steps():
    """The lighter steps on earth, between the louder strikes and the crunch of leaves."""
    x = softened(above(load(455061, 2699264, 1)[:, 0], 95), 620, 0.015)
    # Just before each sole touches down. Keep the little scuff as the weight comes off it.
    starts = [0.222, 3.120, 5.998, 7.234, 8.905, 10.103, 12.503, 17.753]
    slot = int(SLOT * RATE)
    takes = []
    for start in starts:
        i = int(start * RATE)
        take = x[i : i + slot]
        # Ease down the brief crackles of leaves without cutting off the soft drag of the sole.
        power = softened(take**2, 35, 0)
        takes.append(take / np.sqrt(1 + power / (1.5 * level(take)) ** 2))
    save_steps("path", takes)


def steps(name, number, uploader, low, gap, end=None, soft=1.0):
    """The takes most like one another, each in a slot of its own, starting as the foot comes down."""
    x = softened(above(load(number, uploader, 1)[:, 0], low), 900, soft)
    x = x[: int(end * RATE)] if end else x
    window = int(0.008 * RATE)
    envelope = np.sqrt(np.convolve(above(x, 300) ** 2, np.ones(window) / window, "same"))
    peaks, _ = find_peaks(envelope, distance=int(gap * RATE), height=np.percentile(envelope, 80))
    slot, lead = int(SLOT * RATE), int(0.10 * RATE)
    found = []
    for peak in peaks:
        if peak < lead or peak + slot > len(x):
            continue
        before = envelope[peak - lead : peak]
        # Back from the loudest moment to where the sound of it begins
        quiet = np.flatnonzero(before < 0.12 * envelope[peak])
        start = peak - lead + (quiet[-1] if len(quiet) else 0)
        take = x[start : start + slot].copy()
        bright = level(above(take, 2000)) / level(take)
        found.append((np.array([np.log(level(take)), np.log(bright)]), take))
    middle = np.median([f for f, _ in found], axis=0)
    spread = np.std([f for f, _ in found], axis=0) + 1e-6
    found.sort(key=lambda f: np.abs((f[0] - middle) / spread).sum())
    save_steps(name, [take for _, take in found[:TAKES]])


def save_steps(name, chosen):
    assert len(chosen) == TAKES, f"{name} has only {len(chosen)} steps"
    ramp, tail = int(0.003 * RATE), int(0.20 * RATE)
    for take in chosen:
        take *= (10 ** (-22 / 20) / level(take)) ** 0.8
        take[:ramp] *= np.linspace(0, 1, ramp)
        take[-tail:] *= np.linspace(1, 0, tail) ** 2
    y = np.concatenate(chosen)
    y *= 10 ** (-22 / 20) / level(y)
    save(name, y[:, None], 80, 40)


# Start and length in seconds. Keep whole-second loops of different lengths.
rain("pavement", above(load(664162, 11519060, 2), 140), [(7.6, 9), (51.1, 9), (87.1, 11)], 96)
rain("leaves", above(load(818347, 5828667, 2), 150), [(10, 9), (48, 10), (76, 8)], 112)
umbrella = load(521017, 1481531, 2)
rain("hood", above(umbrella, 140), [(42, 16), (5, 15)], 96)
calls([(156826, 1050391, 52.2), (616969, 97550, 52.3), (572738, 97550, 111.6), (616947, 97550, 9.0), (156826, 1050391, 71.9), (616969, 97550, 66.0)])
loop("raincoat", 760054, 11666191, 2, 140, -31, 112, 0.3)
loop("creek", 231536, 4034520, 1, 160, -23, 80)
path_steps()
steps("paving", 205817, 770707, 70, 0.35, 44)
steps("grass", 760861, 8254017, 110, 0.35, soft=0.4)
steps("bridge", 253090, 3719168, 70, 0.40)
steps("splash", 249911, 389377, 180, 0.40, soft=0.35)
