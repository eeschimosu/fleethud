"""Cuts the 15-second demo from the stills that render-launch-media.mjs captured.

Pillow moves the camera and fades the captions, a few sine waves make the sound, and ffmpeg
encodes H.264 (yuv420p) with AAC and the index in front. Run it through render-launch-media.mjs.
"""

import math
import subprocess
import sys
import wave
from array import array
from multiprocessing import get_context
from pathlib import Path

from PIL import Image

W, H, FPS, SECONDS, RATE = 1920, 1080, 30, 15, 48_000
stills, brand, out = (Path(p) for p in sys.argv[1:4])

# The plate is enlarged until its display has the pixels of the laptop capture.
DISPLAY = (1281, 351, 1194, 812)
OPENING = (150, 60, 2602)  # x, y, width of the first view, in plate pixels

PUSH = (1.7, 3.1)  # the camera moves into the display
OFFLINE, QUOTA, END = 6.7, 10.3, 12.9
FADE = 0.3

# When each capture appears, in seconds
SHOTS = [
    (PUSH[1], "live-0"),
    (3.9, "live-2"),
    (5.3, "live-4"),
    (OFFLINE, "offline-0"),
    (8.6, "offline-2"),
    (QUOTA, "quota-0"),
    (11.0, "quota-1"),
    (12.0, "quota-2"),
    (END, "end"),
]
CAPTIONS = [
    ("title", -1.0, 1.75),
    ("cap-live", 3.1, OFFLINE),
    ("cap-offline", OFFLINE + 0.1, 8.6),
    ("cap-units", 8.7, QUOTA),
    ("cap-quota", QUOTA + 0.1, END),
]


def ease(x):
    x = min(1.0, max(0.0, x))
    return x * x * x * (x * (x * 6 - 15) + 10)


def still(name, cache={}):
    if name not in cache:
        cache[name] = Image.open(stills / f"{name}.png").convert("RGB")
    return cache[name]


def caption(name, cache={}):
    if name not in cache:
        cache[name] = Image.open(stills / f"{name}.png").convert("RGBA")
    return cache[name]


def studio(cache={}):
    if "scene" not in cache:
        laptop = still("laptop")
        k = laptop.width / DISPLAY[2]
        plate = Image.open(brand / "studio" / "plate-og.webp").convert("RGB")
        scene = plate.resize((round(plate.width * k), round(plate.height * k)), Image.BICUBIC)
        screen = laptop.resize((round(DISPLAY[2] * k), round(DISPLAY[3] * k)), Image.LANCZOS)
        scene.paste(screen, (round(DISPLAY[0] * k), round(DISPLAY[1] * k)))
        cache["scene"] = (scene, k)
    return cache["scene"]


def view(image, box):
    return image.resize((W, H), Image.LANCZOS, box=box)


def opening(t):
    """The desk, drifting a little, then straight into the display."""
    scene, k = studio()
    x0, y0, w0 = OPENING
    drift = 0.012 * min(t, PUSH[1])
    x0, y0, w0 = x0 + w0 * drift / 2, y0 + w0 * drift / 4, w0 * (1 - drift)
    p = ease((t - PUSH[0]) / (PUSH[1] - PUSH[0]))
    # Zoom at a constant rate, and keep the fixed point of the move still
    w = w0 * (DISPLAY[2] / w0) ** p
    q = (w0 - w) / (w0 - DISPLAY[2])
    x, y = x0 + (DISPLAY[0] - x0) * q, y0 + (DISPLAY[1] - y0) * q
    return view(scene, (x * k, y * k, (x + w) * k, (y + w * H / W) * k))


def shot(name, t):
    """A full-frame capture. Inside a scene the camera creeps towards the interface."""
    image = still(name)
    if name == "end":
        return image
    # The Mac scenes share one move, so a cut between them does not jump
    start, stop = (QUOTA, END) if name.startswith("quota") else (PUSH[1], QUOTA)
    zoom = 1 + 0.045 * ease((t - start) / (stop - start))
    w, h = image.width / zoom, image.height / zoom
    x = image.width - w
    return view(image, (x, 0, x + w, h))


def frame(i):
    t = i / FPS
    now = max((n for n, (at, _) in enumerate(SHOTS) if t >= at), default=None)
    if now is None:
        picture = opening(t)
    else:
        at, name = SHOTS[now]
        picture = shot(name, t)
        if now > 0 and t < at + FADE:
            picture = Image.blend(shot(SHOTS[now - 1][1], t), picture, ease((t - at) / FADE))
    for name, start, stop in CAPTIONS:
        shown = min(ease((t - start) / 0.45), 1 - ease((t - stop + 0.1) / 0.3))
        if shown > 0:
            layer = caption(name)
            alpha = layer.getchannel("A").point(lambda a, s=shown: round(a * s))
            rise = round(22 * (1 - ease((t - start) / 0.6)))
            picture = picture.copy()
            picture.paste(layer.convert("RGB"), (0, rise), alpha)
    return picture.tobytes()


def sound(file):
    """A quiet pad, a soft tick with each new reading, two notes when a machine drops."""
    n = RATE * SECONDS
    left, right = array("d", bytes(8 * n)), array("d", bytes(8 * n))
    tau = 2 * math.pi

    def note(at, hz, length, level, attack=0.004, decay=6.0, pan=0.0, partials=((1, 1.0),)):
        first = int(at * RATE)
        for j in range(min(int(length * RATE), n - first)):
            s = j / RATE
            env = min(1.0, s / attack) * math.exp(-decay * s) * min(1.0, (length - s) / 0.05)
            v = level * env * sum(a * math.sin(tau * hz * m * s) for m, a in partials)
            left[first + j] += v * (1 - pan)
            right[first + j] += v * (1 + pan)

    def pad(start, stop, chord, level):
        for v, hz in enumerate(chord):
            pan = (-0.35, 0.35, 0.0, 0.2)[v % 4]
            first, last = int(start * RATE), min(n, int(stop * RATE))
            for j in range(first, last):
                s, rest = (j - first) / RATE, (last - j) / RATE
                env = min(1.0, s / 0.9) * min(1.0, rest / 0.9)
                x = tau * hz * s
                tone = math.sin(x + 0.6 * math.sin(tau * 0.23 * s + v)) + 0.22 * math.sin(2 * x)
                left[j] += level * env * tone * (1 - pan)
                right[j] += level * env * tone * (1 + pan)

    pad(0.0, 7.2, (110.0, 164.81, 220.0, 277.18), 0.050)
    pad(6.4, 10.9, (98.0, 146.83, 220.0, 261.63), 0.050)
    pad(10.0, 13.5, (87.31, 130.81, 220.0, 329.63), 0.048)
    pad(12.6, 15.0, (110.0, 164.81, 277.18, 329.63), 0.060)
    bell = ((1, 1.0), (2.01, 0.35), (3.02, 0.12))
    for s in range(1, SECONDS - 1):  # a clock you feel more than hear
        note(s, 62.0, 0.22, 0.10, decay=22)
    for k, (at, name) in enumerate(SHOTS):
        if name.startswith(("live", "quota")):
            note(at, 1318.5 if k % 2 else 1108.7, 0.35, 0.05, decay=14, pan=0.25, partials=bell)
    note(OFFLINE, 587.33, 0.9, 0.11, decay=5, partials=bell)
    note(OFFLINE + 0.17, 440.0, 1.2, 0.11, decay=4, partials=bell)
    note(8.6, 440.0, 0.8, 0.06, decay=6, partials=bell)
    for k, hz in enumerate((440.0, 554.37, 659.26, 880.0)):
        note(END + 0.09 * k, hz, 1.9, 0.075, decay=2.6, pan=-0.3 + 0.2 * k, partials=bell)

    peak = max(max(map(abs, left)), max(map(abs, right)))
    pcm = array("h", bytes(4 * n))
    for j in range(n):
        tail = min(1.0, (n - j) / (0.5 * RATE)) * 0.6 * 32767 / peak
        pcm[2 * j], pcm[2 * j + 1] = int(left[j] * tail), int(right[j] * tail)
    with wave.open(str(file), "wb") as w:
        w.setparams((2, 2, RATE, n, "NONE", ""))
        w.writeframes(pcm.tobytes())


def main():
    out.mkdir(parents=True, exist_ok=True)
    music, video = stills / "sound.wav", out / "demo.mp4"
    context = get_context("fork")
    # Load once, before the fork, so the workers share the pixels
    studio()
    for _, name in SHOTS:
        still(name)
    with context.Pool(8) as pool:
        made = pool.apply_async(sound, (music,))
        made.get()
        encoder = subprocess.Popen(
            ["ffmpeg", "-v", "error", "-y"]
            + ["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-"]
            + ["-i", str(music), "-af", "loudnorm=I=-20:TP=-2:LRA=7", "-ar", str(RATE)]
            + ["-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p"]
            + ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
            + ["-c:v", "libx264", "-profile:v", "high", "-level", "4.1", "-preset", "slow"]
            + ["-crf", "20", "-maxrate", "4M", "-bufsize", "8M", "-threads", "6"]
            + ["-c:a", "aac", "-b:a", "160k", "-t", str(SECONDS), "-map_metadata", "-1"]
            + ["-movflags", "+faststart", str(video)],
            stdin=subprocess.PIPE,
        )
        for i, pixels in enumerate(pool.imap(frame, range(FPS * SECONDS), chunksize=4)):
            encoder.stdin.write(pixels)
            if i == round(1.2 * FPS):
                poster = Image.frombytes("RGB", (W, H), pixels).resize((1280, 720), Image.LANCZOS)
                poster.save(out / "demo.webp", quality=84, method=6)
        encoder.stdin.close()
        if encoder.wait():
            raise SystemExit("ffmpeg failed")


main()
