"""ShrikantAI Video Engine v2: viral-style vertical Reels, rendered locally.

No paid API. Pillow draws every frame, numpy synthesizes an original beat, ffmpeg encodes.

What makes the output feel like a real Reel rather than a slideshow:
  * Hook-first pacing: scene cuts land exactly on the kick drum of the soundtrack.
  * Kinetic captions: words pop in one by one with an overshoot, key words in an accent colour.
  * Living background: drifting colour blobs, bokeh sparkles, beat-synced pulse and zoom punch.
  * Cut effects: flash, shock-wave ring, whoosh sound; a story-style progress bar on top.
  * A branded call-to-action end card with a pulsing button and an impact hit.
"""
import base64
import io
import math
import os
import re
import shutil
import subprocess
import textwrap
import threading
import time
import uuid
import wave
from functools import lru_cache
from pathlib import Path

import numpy as np
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

APP_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = Path(os.getenv("VIDEO_OUTPUT_DIR", str(APP_DIR / "output"))).resolve()
WORK_DIR = Path(os.getenv("VIDEO_WORK_DIR", str(APP_DIR / "work"))).resolve()
WIDTH = int(os.getenv("VIDEO_WIDTH", "720"))
HEIGHT = WIDTH * 16 // 9
W, H = WIDTH, HEIGHT
FPS = int(os.getenv("VIDEO_FPS", "30"))
FFMPEG = os.getenv("FFMPEG_BINARY", "ffmpeg")
PRESET = os.getenv("VIDEO_PRESET", "veryfast")
RENDER_TIMEOUT = int(os.getenv("VIDEO_TIMEOUT", "240"))
BRAND = os.getenv("VIDEO_BRAND", "ShrikantAI")
TAGLINE = os.getenv("VIDEO_TAGLINE", "Every Promise. Every Task. Every Proof.")
DEFAULT_CTA = os.getenv("VIDEO_CTA", "Follow for more")
MAX_IMAGE_BYTES = 8 * 1024 * 1024
BPM = 110
BEAT = 60.0 / BPM
VOICE_LEAD = 0.18  # silence before a voice line starts in its scene
VOICE_TAIL = 0.32
SR = 44100
KEEP_DAYS = int(os.getenv("VIDEO_KEEP_DAYS", "7"))

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
WORK_DIR.mkdir(parents=True, exist_ok=True)

# One render at a time by default: it is CPU heavy and the host is usually small.
RENDER_SLOTS = threading.BoundedSemaphore(int(os.getenv("VIDEO_MAX_JOBS", "1")))

app = FastAPI(title="ShrikantAI Video Engine", version="2.2.0")


class TextVideoRequest(BaseModel):
    prompt: str = Field(min_length=5, max_length=1200)
    script: str = Field(default="", max_length=3000)
    cta: str = Field(default="", max_length=60)
    style: int = Field(default=-1, ge=-1, le=100_000_000)         # look seed: same number = same look, -1 = random


class VoicedScene(BaseModel):
    text: str = Field(min_length=1, max_length=200)               # on-screen text
    voice_text: str = Field(default="", max_length=300)           # spoken line; the engine records it (free neural voice)
    audio_b64: str = Field(default="", max_length=8_000_000)      # or a ready WAV; empty + no voice_text = music-only scene


class VoicedRequest(BaseModel):
    scenes: list[VoicedScene] = Field(min_length=1, max_length=10)
    cta: str = Field(default="", max_length=60)
    lang: str = Field(default="mr", pattern="^(mr|hi|en)$")
    style: int = Field(default=-1, ge=-1, le=100_000_000)         # look seed: same number = same look, -1 = random


# --------------------------------------------------------------------------- fonts

def _font_candidates():
    env = os.getenv("VIDEO_FONT")
    return [
        env,
        str(APP_DIR.parent / "fonts" / "Poppins-Bold.ttf"),  # bundled: Latin + Devanagari
        "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Bold.ttf",
        "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ]


@lru_cache(maxsize=1)
def font_path():
    for path in _font_candidates():
        if path and Path(path).is_file():
            return path
    return None


@lru_cache(maxsize=64)
def get_font(size: int):
    path = font_path()
    if path:
        try:
            return ImageFont.truetype(path, size=size)
        except Exception as exc:  # pragma: no cover
            print(f"[Font] failed to load {path}: {exc}")
    return ImageFont.load_default()


# --------------------------------------------------------------------------- helpers

def clamp(x, lo=0.0, hi=1.0):
    return lo if x < lo else hi if x > hi else x


def ease_out_back(p):
    p = clamp(p)
    c1 = 1.70158
    c3 = c1 + 1
    return 1 + c3 * (p - 1) ** 3 + c1 * (p - 1) ** 2


def ease_out_cubic(p):
    p = clamp(p)
    return 1 - (1 - p) ** 3


def ease_in_out(p):
    p = clamp(p)
    return p * p * (3 - 2 * p)


def lerp(a, b, t):
    return a + (b - a) * t


PALETTES = [
    {"top": (30, 8, 74), "bot": (96, 26, 132), "blobs": [(236, 72, 153), (99, 102, 241), (251, 146, 60)], "accent": (255, 221, 51)},
    {"top": (5, 20, 56), "bot": (8, 78, 128), "blobs": [(34, 211, 238), (59, 130, 246), (168, 85, 247)], "accent": (255, 221, 51)},
    {"top": (52, 8, 20), "bot": (128, 22, 40), "blobs": [(249, 115, 22), (244, 63, 94), (250, 204, 21)], "accent": (92, 244, 255)},
    {"top": (4, 34, 30), "bot": (8, 86, 70), "blobs": [(52, 211, 153), (45, 212, 191), (132, 204, 22)], "accent": (255, 232, 92)},
]


# Several different looks, so reels from one account do not all look like the same template.
# mode "glow": drifting light blobs. "flat": solid colour with bold geometric shapes. "paper": light, print-like, dark text.
def _pal(mode, top, bot, blobs, accent, ink=None, alpha=0.85):
    dark = ink is None
    return {"mode": mode, "top": top, "bot": bot, "blobs": blobs, "accent": accent, "ink": ink, "alpha": alpha,
            "bar": (255, 255, 255) if dark else ink, "ring": (255, 255, 255) if dark else ink}


STYLES = [
    {"name": "glow", "pals": PALETTES},
    {"name": "pop", "pals": [
        _pal("flat", (255, 214, 10), (255, 190, 30), [(255, 255, 255), (255, 150, 40), (255, 236, 120)], (214, 30, 60), ink=(16, 22, 56)),
        _pal("flat", (26, 86, 219), (18, 60, 170), [(10, 30, 100), (60, 120, 240), (255, 122, 26)], (255, 214, 10)),
        _pal("flat", (255, 106, 61), (240, 70, 60), [(120, 20, 40), (200, 40, 80), (255, 150, 60)], (255, 244, 150)),
        _pal("flat", (16, 185, 129), (5, 150, 105), [(4, 80, 60), (12, 120, 90), (20, 170, 200)], (255, 244, 150)),
    ]},
    {"name": "paper", "pals": [
        _pal("paper", (250, 246, 238), (244, 238, 226), [(255, 203, 164), (190, 215, 255), (255, 226, 150)], (210, 40, 70), ink=(20, 26, 58), alpha=0.95),
        _pal("paper", (236, 247, 242), (226, 241, 235), [(167, 225, 205), (255, 230, 170), (200, 215, 255)], (0, 120, 90), ink=(16, 40, 44), alpha=0.95),
        _pal("paper", (236, 243, 255), (226, 235, 252), [(170, 200, 255), (255, 210, 180), (220, 200, 255)], (200, 50, 60), ink=(18, 24, 70), alpha=0.95),
    ]},
    {"name": "midnight", "pals": [
        _pal("flat", (10, 16, 40), (14, 24, 64), [(36, 58, 140), (255, 122, 26), (20, 160, 200)], (255, 200, 60), alpha=0.8),
        _pal("flat", (24, 10, 40), (44, 14, 64), [(120, 40, 160), (255, 90, 120), (60, 60, 200)], (255, 214, 90), alpha=0.8),
        _pal("flat", (6, 32, 38), (8, 52, 58), [(14, 120, 120), (255, 180, 60), (40, 90, 200)], (255, 224, 110), alpha=0.8),
    ]},
]

# Soundtrack moods (chord / bass / drum pattern), so the music differs from reel to reel.
MOODS = [
    {"roots": [55.0, 43.65, 65.41, 49.0], "chords": [(220.0, 261.63, 329.63), (174.61, 220.0, 261.63), (261.63, 329.63, 392.0), (196.0, 246.94, 293.66)],
     "pat": [0, 1, 2, 3, 2, 1, 0, 1], "kick": "four"},
    {"roots": [49.0, 55.0, 41.2, 61.74], "chords": [(196.0, 246.94, 293.66), (220.0, 261.63, 329.63), (164.81, 207.65, 246.94), (246.94, 293.66, 370.0)],
     "pat": [0, 2, 1, 2, 0, 2, 3, 2], "kick": "half"},
    {"roots": [58.27, 43.65, 51.91, 65.41], "chords": [(233.08, 277.18, 349.23), (174.61, 220.0, 261.63), (207.65, 261.63, 311.13), (261.63, 311.13, 392.0)],
     "pat": [2, 1, 0, 1, 2, 3, 2, 1], "kick": "four"},
    {"roots": [61.74, 46.25, 55.0, 41.2], "chords": [(246.94, 311.13, 369.99), (185.0, 233.08, 277.18), (220.0, 277.18, 329.63), (164.81, 207.65, 246.94)],
     "pat": [0, 1, 2, 1, 3, 2, 1, 0], "kick": "syncop"},
]

_VOICE_POOL = {
    "mr": ["mr-IN-AarohiNeural", "mr-IN-ManoharNeural"],
    "hi": ["hi-IN-SwaraNeural", "hi-IN-MadhurNeural"],
    "en": ["en-IN-NeerjaNeural", "en-IN-PrabhatNeural"],
}


class Look:
    """Everything that makes one reel look and sound different from another, decided from one seed."""

    def __init__(self, seed, lang="mr"):
        if seed is None or seed < 0:
            seed = int.from_bytes(os.urandom(4), "big") % 1_000_000
        self.seed = int(seed)
        rng = np.random.default_rng(self.seed)
        self.style = STYLES[self.seed % len(STYLES)]  # neighbouring seeds always get different styles
        self.offset = int(rng.integers(0, len(self.style["pals"])))
        self.mood = MOODS[int(rng.integers(0, len(MOODS)))]
        pool = _VOICE_POOL.get(lang, _VOICE_POOL["mr"])
        self.voice = os.getenv(f"EDGE_VOICE_{lang.upper()}") or pool[(self.seed // len(STYLES)) % len(pool)]
        self.rate = ["-4%", "+0%", "+4%"][int(rng.integers(0, 3))]
        self.pitch = ["-2Hz", "+0Hz", "+2Hz"][int(rng.integers(0, 3))]
        self.icon_shift = int(rng.integers(0, 3))

    def pal(self, i):
        pals = self.style["pals"]
        return pals[(i + self.offset) % len(pals)]


# --------------------------------------------------------------------------- background

LW, LH = max(W // 8, 8), max(H // 8, 8)
_yy, _xx = np.mgrid[0:LH, 0:LW].astype(np.float32)
XX = (_xx / (LW - 1)) * (W / H)  # aspect-correct so blobs stay round
YY = _yy / (LH - 1)
_vx, _vy = (_xx / (LW - 1) - 0.5), (_yy / (LH - 1) - 0.5)
VIGNETTE = np.clip(1.08 - 1.05 * (_vx ** 2 + _vy ** 2) * 1.6, 0.38, 1.0).astype(np.float32)[..., None]


def make_gradient(pal):
    t = YY[..., None]
    top = np.array(pal["top"], np.float32)
    bot = np.array(pal["bot"], np.float32)
    return top * (1 - t) + bot * t


class Background:
    """Soft animated colour field. Drawn at 1/8 size, then smoothly upscaled."""

    def __init__(self, pal, seed):
        self.pal = pal
        self.mode = pal.get("mode", "glow")
        self.grad = make_gradient(pal)
        rng = np.random.default_rng(seed)
        self.shapes = []
        if self.mode != "glow":
            for col in pal["blobs"]:
                self.shapes.append({
                    "col": np.array(col, np.float32), "a": float(pal.get("alpha", 0.85)) * rng.uniform(0.7, 1.0),
                    "r": rng.uniform(0.16, 0.34), "cx": rng.uniform(0.0, 1.0) * (W / H), "cy": rng.uniform(0.1, 0.9),
                    "ax": rng.uniform(0.08, 0.2), "ay": rng.uniform(0.06, 0.16),
                    "wx": rng.uniform(0.25, 0.6), "wy": rng.uniform(0.25, 0.6),
                    "px": rng.uniform(0, 6.28), "py": rng.uniform(0, 6.28),
                })
        self.blobs = []
        for k, col in enumerate(pal["blobs"] if self.mode == "glow" else []):
            self.blobs.append({
                "col": np.array(col, np.float32),
                "ax": rng.uniform(0.15, 0.32), "ay": rng.uniform(0.18, 0.34),
                "wx": rng.uniform(0.5, 1.1), "wy": rng.uniform(0.4, 0.9),
                "px": rng.uniform(0, 6.28), "py": rng.uniform(0, 6.28),
                "cx": rng.uniform(0.2, 0.8) * (W / H), "cy": rng.uniform(0.25, 0.75),
                "sig": rng.uniform(0.20, 0.30), "gain": 0.62,
            })
        self.sparks = []
        for _ in range(9):
            self.sparks.append({
                "x": rng.uniform(0.05, 0.95) * (W / H), "y0": rng.uniform(0, 1.2),
                "speed": rng.uniform(0.03, 0.09), "sig": rng.uniform(0.012, 0.03),
                "gain": rng.uniform(0.35, 0.8), "wob": rng.uniform(0.01, 0.04), "ph": rng.uniform(0, 6.28),
            })

    def render(self, t, pulse):
        img = self.grad.copy()
        if self.mode != "glow":
            for sh in self.shapes:
                cx = sh["cx"] + sh["ax"] * math.sin(sh["wx"] * t + sh["px"]) * (W / H)
                cy = sh["cy"] + sh["ay"] * math.cos(sh["wy"] * t + sh["py"])
                d = np.sqrt((XX - cx) ** 2 + (YY - cy) ** 2)
                g = (np.clip((sh["r"] - d) / 0.012, 0, 1) * sh["a"])[..., None]
                img = img * (1 - g) + sh["col"] * g
            img *= 1.0 + 0.04 * pulse
            return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), "RGB")
        for b in self.blobs:
            bx = b["cx"] + b["ax"] * math.sin(b["wx"] * t + b["px"]) * (W / H)
            by = b["cy"] + b["ay"] * math.cos(b["wy"] * t + b["py"])
            g = np.exp(-(((XX - bx) ** 2) + (YY - by) ** 2) / (2 * b["sig"] ** 2))
            img += g[..., None] * b["col"] * b["gain"]
        for s in self.sparks:
            sx = s["x"] + s["wob"] * math.sin(t * 1.3 + s["ph"]) * (W / H)
            sy = 1.15 - ((s["y0"] + s["speed"] * t) % 1.3)
            g = np.exp(-(((XX - sx) ** 2) + (YY - sy) ** 2) / (2 * s["sig"] ** 2))
            img += g[..., None] * 255 * s["gain"] * 0.55
        img *= (1.0 + 0.20 * pulse) * VIGNETTE
        return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), "RGB")


def upscale_bg(lowres, zoom, cx=0.5, cy=0.5):
    bw, bh = LW / zoom, LH / zoom
    x0 = clamp(cx * LW - bw / 2, 0, LW - bw)
    y0 = clamp(cy * LH - bh / 2, 0, LH - bh)
    return lowres.resize((W, H), Image.BICUBIC, box=(x0, y0, x0 + bw, y0 + bh))


# --------------------------------------------------------------------------- text sprites

def text_sprite(text, size, fill=(255, 255, 255), stroke=(14, 10, 40), shadow=True, stroke_div=11):
    font = get_font(size)
    sw = max(2, size // stroke_div)
    asc, desc = font.getmetrics()
    advance = int(math.ceil(font.getlength(text)))
    pad = sw * 2 + 8 + (size // 7 if shadow else 0)
    w, h = advance + pad * 2, asc + desc + pad * 2
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    if shadow:
        sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        ImageDraw.Draw(sh).text((pad, pad + asc + size // 14), text, font=font, fill=(0, 0, 0, 170),
                                anchor="ls", stroke_width=sw, stroke_fill=(0, 0, 0, 170))
        layer.alpha_composite(sh.filter(ImageFilter.GaussianBlur(max(2, size // 16))))
    ImageDraw.Draw(layer).text((pad, pad + asc), text, font=font, fill=tuple(fill) + (255,),
                               anchor="ls", stroke_width=sw, stroke_fill=tuple(stroke) + (255,))
    return layer, advance, pad


def fade_sprite(sp, alpha):
    if alpha >= 0.995:
        return sp
    out = sp.copy()
    out.putalpha(sp.getchannel("A").point(lambda v: int(v * alpha)))
    return out


def draw_sprite(frame, sp, cx, cy, scale=1.0, alpha=1.0, dy=0.0):
    if alpha <= 0.01 or scale <= 0.02:
        return
    if scale != 1.0:
        sp = sp.resize((max(1, int(sp.width * scale)), max(1, int(sp.height * scale))), Image.BICUBIC)
    sp = fade_sprite(sp, alpha)
    frame.paste(sp, (int(cx - sp.width / 2), int(cy - sp.height / 2 + dy)), sp)


class Word:
    __slots__ = ("sprite", "cx", "cy", "t0")

    def __init__(self, sprite, cx, cy, t0):
        self.sprite, self.cx, self.cy, self.t0 = sprite, cx, cy, t0


class Item:
    """A custom animated element (used by the end card)."""
    __slots__ = ("sprite", "cx", "cy", "t0", "pulse")

    def __init__(self, sprite, cx, cy, t0, pulse=0.0):
        self.sprite, self.cx, self.cy, self.t0, self.pulse = sprite, cx, cy, t0, pulse


class Scene:
    def __init__(self, kind, start, dur, pal, index, seed=0):
        self.kind, self.start, self.dur, self.pal, self.index = kind, start, dur, pal, index
        self.words = []
        self.bg = Background(pal, seed=100 + index * 13 + seed * 7)
        self.drift = (0.5 + 0.06 * math.sin(index * 2.1), 0.5 + 0.05 * math.cos(index * 1.7))

    @property
    def end(self):
        return self.start + self.dur


def pick_highlights(words):
    n = len(words)
    idx = [i for i, w in enumerate(words) if re.search(r"[\d%₹$]", w)]
    if not idx and n >= 3:
        idx = [max(range(n), key=lambda i: len(re.sub(r"\W", "", words[i])))]
    return set(idx[:2])


def layout_text_scene(scene, text, first, voice_dur=0.0):
    words = [w.upper() if w.isascii() else w for w in text.split()]
    if not words:
        words = ["..."]
    n = len(words)
    maxw = int(W * 0.86)
    hi = pick_highlights(words)
    start_size = int((112 if n <= 3 else 98 if n <= 6 else 84) * (W / 720) * (1.08 if first else 1.0))
    size = start_size
    while True:
        space = int(size * 0.30)
        widths = [int(math.ceil(get_font(size).getlength(w))) for w in words]
        lines, cur, cur_w = [], [], 0
        for i, wd in enumerate(widths):
            add = wd + (space if cur else 0)
            if cur and cur_w + add > maxw:
                lines.append(cur)
                cur, cur_w = [i], wd
            else:
                cur.append(i)
                cur_w += add
        if cur:
            lines.append(cur)
        line_h = int(size * 1.30)
        fits = max(widths) <= maxw and len(lines) * line_h <= H * 0.46
        if fits or size <= 34 * (W / 720):
            break
        size -= 4

    block_h = len(lines) * line_h
    top = H * 0.47 - block_h / 2
    gap = clamp((scene.dur * 0.55 - 0.1) / max(n, 1), 0.07, 0.28)
    if voice_dur > 0:  # words appear as they are spoken
        weights = [len(w) + 1 for w in words]
        cum, acc = [], 0
        for wt in weights:
            cum.append(acc)
            acc += wt
        t0s = [max(0.05, VOICE_LEAD - 0.04 + voice_dur * c / acc) for c in cum]
    else:
        t0s = [0.10 + i * gap for i in range(n)]
    for li, line in enumerate(lines):
        total = sum(widths[i] for i in line) + space * (len(line) - 1)
        x = (W - total) / 2
        cy = top + li * line_h + line_h / 2
        for i in line:
            accent = scene.pal["accent"]
            ink = scene.pal.get("ink")
            base = ink or (255, 255, 255)
            sp, adv, pad = text_sprite(words[i], size, fill=accent if i in hi else base,
                                       stroke=(ink or (14, 10, 40)), shadow=ink is None, stroke_div=30 if ink else 11)
            scene.words.append(Word(sp, x + adv / 2, cy, t0s[i]))
            x += widths[i] + space


# --------------------------------------------------------------------------- pictograms

ICON_WORDS = [
    ("rupee", ["₹", "पैसे", "पैसा", "महाग", "cost", "price", "sales", "विक्री", "नुकसान", "loss", "हिशोब", "रुपये", "बिल", "कमाई"]),
    ("moon", ["रात्री", "रात", "night", "झोप", "24"]),
    ("gift", ["फ्री", "free", "ऑफर", "offer", "audit", "ऑडिट"]),
    ("chat", ["whatsapp", "मेसेज", "message", "संदेश", "dm", "instagram", "chat", "मैसेज"]),
    ("clock", ["वेळ", "time", "तास", "minute", "मिनिट", "सेकंद", "मिनट", "घंटे"]),
    ("person", ["ग्राहक", "customer", "patient", "रुग्ण", "donor", "क्लायंट", "पेशंट"]),
    ("question", ["?", "कसे", "कसा", "कुठे", "कोण", "how"]),
    ("check", ["सेट", "सोपा", "आपोआप", "auto", "done", "मिळ", "सेव्ह", "तयार"]),
]
ICON_DEFAULTS = ["bolt", "check", "chat"]


def pick_icon(text, index, shift):
    low = text.lower()
    for kind, keys in ICON_WORDS:
        if any(k in low for k in keys):
            return kind
    return ICON_DEFAULTS[(index + shift) % len(ICON_DEFAULTS)]


@lru_cache(maxsize=48)
def make_icon(kind, size, fill, glyph):
    """A round badge with a simple drawn symbol. Drawn big, then shrunk, so the edges are smooth."""
    c = size * 3
    k = c / 100.0
    P = lambda *v: [x * k for x in v]
    disc_col = tuple(fill) + (255,)
    gcol = tuple(glyph) + (255,)
    g = Image.new("RGBA", (c, c), (0, 0, 0, 0))
    d = ImageDraw.Draw(g)
    lw = int(7 * k)
    if kind == "chat":
        d.rounded_rectangle(P(20, 26, 80, 64), radius=int(10 * k), fill=gcol)
        d.polygon(P(34, 62, 30, 80, 52, 62), fill=gcol)
        for cx in (36, 50, 64):
            d.ellipse(P(cx - 4.5, 40.5, cx + 4.5, 49.5), fill=disc_col)
    elif kind == "moon":
        d.ellipse(P(26, 22, 74, 70), fill=gcol)
        d.ellipse(P(40, 14, 88, 62), fill=disc_col)
        d.ellipse(P(66, 62, 72, 68), fill=gcol)
        d.ellipse(P(74, 46, 79, 51), fill=gcol)
    elif kind == "rupee":
        d.line(P(32, 30, 68, 30), fill=gcol, width=lw)
        d.line(P(32, 44, 68, 44), fill=gcol, width=lw)
        d.arc(P(24, 30, 62, 58), start=270, end=90, fill=gcol, width=lw)
        d.line(P(40, 56, 64, 80), fill=gcol, width=lw)
    elif kind == "person":
        d.ellipse(P(37, 22, 63, 48), fill=gcol)
        d.ellipse(P(24, 54, 76, 108), fill=gcol)
    elif kind == "question":
        f = ImageFont.truetype(font_path(), int(70 * k)) if font_path() else ImageFont.load_default()
        d.text((c / 2, c / 2 + 3 * k), "?", font=f, fill=gcol, anchor="mm")
    elif kind == "gift":
        d.rectangle(P(26, 46, 74, 78), fill=gcol)
        d.rectangle(P(22, 36, 78, 48), fill=gcol)
        d.rectangle(P(47, 36, 53, 78), fill=disc_col)
        d.ellipse(P(32, 20, 50, 38), outline=gcol, width=int(5 * k))
        d.ellipse(P(50, 20, 68, 38), outline=gcol, width=int(5 * k))
    elif kind == "clock":
        d.ellipse(P(24, 24, 76, 76), outline=gcol, width=lw)
        d.line(P(50, 50, 50, 34), fill=gcol, width=int(5 * k))
        d.line(P(50, 50, 62, 57), fill=gcol, width=int(5 * k))
    elif kind == "bolt":
        d.polygon(P(56, 16, 30, 54, 47, 54, 41, 84, 70, 44, 53, 44), fill=gcol)
    else:  # check
        pts = P(28, 52, 44, 68, 74, 32)
        d.line(pts, fill=gcol, width=int(10 * k))
        for x, y in zip(pts[0::2], pts[1::2]):
            r = 5 * k
            d.ellipse((x - r, y - r, x + r, y + r), fill=gcol)
    mask = Image.new("L", (c, c), 0)
    ImageDraw.Draw(mask).ellipse(P(4, 4, 96, 96), fill=255)
    out = Image.new("RGBA", (c, c), (0, 0, 0, 0))
    out.paste(Image.new("RGBA", (c, c), disc_col), (0, 0), mask)
    out.alpha_composite(Image.composite(g, Image.new("RGBA", (c, c), (0, 0, 0, 0)), mask))
    return out.resize((size, size), Image.LANCZOS)


def add_icon(scene, text, look):
    pal = scene.pal
    fill = pal["accent"]
    lum = 0.299 * fill[0] + 0.587 * fill[1] + 0.114 * fill[2]
    glyph = (20, 26, 58) if lum > 150 else (255, 255, 255)
    kind = pick_icon(text, scene.index, look.icon_shift)
    scene.words.insert(0, Word(make_icon(kind, int(W * 0.19), tuple(fill), glyph), W / 2, H * 0.165, 0.04))


# --------------------------------------------------------------------------- timeline

def split_lines(prompt, script):
    lines = [l.strip() for l in script.splitlines() if l.strip()]
    if not lines:
        parts = [p.strip() for p in re.split(r"(?<=[.!?।])\s+|\n+", prompt) if p.strip()]
        lines = parts or [prompt.strip()]
    out = []
    for line in lines:
        words = line.split()
        for i in range(0, len(words), 7):  # no scene longer than 7 words: fast, readable
            out.append(" ".join(words[i:i + 7]))
    return out[:10]


def beats_for(n_words):
    return int(min(max(3, round((1.0 + 0.30 * n_words) / BEAT)), 10))


def build_timeline(lines, cta, voices=None, look=None):
    """voices: optional list (same length as lines) of float32 mono arrays at SR, or None entries."""
    look = look or Look(-1)
    scenes, t = [], 0.0
    for i, line in enumerate(lines):
        v = voices[i] if voices else None
        if v is not None and len(v):
            vdur = len(v) / SR
            dur = max(1.5, VOICE_LEAD + vdur + VOICE_TAIL)
        else:
            vdur = 0.0
            dur = beats_for(len(line.split())) * BEAT
        sc = Scene("text", t, dur, look.pal(i), i, look.seed)
        sc.voice = v if vdur else None
        layout_text_scene(sc, line, first=(i == 0), voice_dur=vdur)
        add_icon(sc, line, look)
        scenes.append(sc)
        t += dur
    end = Scene("cta", t, 5 * BEAT, PALETTES[1], len(lines), look.seed)
    end.voice = None
    layout_cta_scene(end, cta)
    scenes.append(end)
    return scenes, t + end.dur


def layout_cta_scene(scene, cta):
    accent = scene.pal["accent"]
    # Badge: gradient disc with the brand initial.
    d = int(W * 0.30)
    badge = Image.new("RGBA", (d + 60, d + 60), (0, 0, 0, 0))
    glow = Image.new("RGBA", badge.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((20, 20, d + 40, d + 40), fill=accent + (150,))
    badge.alpha_composite(glow.filter(ImageFilter.GaussianBlur(18)))
    grad = Image.new("RGB", (d, d))
    gd = ImageDraw.Draw(grad)
    for y in range(d):
        k = y / d
        gd.line((0, y, d, y), fill=(int(lerp(255, 236, k)), int(lerp(221, 72, k)), int(lerp(51, 153, k))))
    mask = Image.new("L", (d, d), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, d - 1, d - 1), fill=255)
    badge.paste(grad, (30, 30), mask)
    initial = (BRAND[:1] or "S").upper()
    f = get_font(int(d * 0.62))
    ImageDraw.Draw(badge).text((badge.width / 2, badge.height / 2 + d * 0.02), initial, font=f,
                               fill=(20, 12, 50, 255), anchor="mm")
    scene.words.append(Item(badge, W / 2, H * 0.31, 0.05, pulse=0.04))

    name, _, _ = text_sprite(BRAND.upper(), int(W * 0.115), fill=(255, 255, 255))
    scene.words.append(Item(name, W / 2, H * 0.47, 0.25))

    tag_size = int(W * 0.040)
    lines = textwrap.wrap(TAGLINE, 30) or [TAGLINE]
    for i, ln in enumerate(lines[:2]):
        tg, _, _ = text_sprite(ln, tag_size, fill=(225, 232, 248), stroke_div=18)
        scene.words.append(Item(tg, W / 2, H * 0.535 + i * tag_size * 1.5, 0.45 + i * 0.08))

    label = (cta or DEFAULT_CTA).strip()[:40]
    cf = get_font(int(W * 0.056))
    tw = int(cf.getlength(label))
    pw, ph = tw + int(W * 0.12), int(W * 0.15)
    pill = Image.new("RGBA", (pw + 80, ph + 80), (0, 0, 0, 0))
    pg = Image.new("RGBA", pill.size, (0, 0, 0, 0))
    ImageDraw.Draw(pg).rounded_rectangle((40, 40, 40 + pw, 40 + ph), radius=ph // 2, fill=accent + (170,))
    pill.alpha_composite(pg.filter(ImageFilter.GaussianBlur(16)))
    ImageDraw.Draw(pill).rounded_rectangle((40, 40, 40 + pw, 40 + ph), radius=ph // 2, fill=accent + (255,))
    ImageDraw.Draw(pill).text((pill.width / 2, pill.height / 2 + 1), label, font=cf, fill=(22, 14, 52, 255), anchor="mm")
    scene.words.append(Item(pill, W / 2, H * 0.67, 0.75, pulse=0.05))


# --------------------------------------------------------------------------- overlays

def make_brand_pill():
    f = get_font(int(W * 0.036))
    label = BRAND
    tw = int(f.getlength(label))
    dot = int(W * 0.03)
    pw, ph = tw + dot + int(W * 0.09), int(W * 0.082)
    img = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, pw - 1, ph - 1), radius=ph // 2, fill=(0, 0, 0, 110))
    d.ellipse((ph // 2 - dot // 2, ph // 2 - dot // 2, ph // 2 + dot // 2, ph // 2 + dot // 2), fill=(255, 221, 51, 255))
    d.text((ph // 2 + dot, ph // 2 + 1), label, font=f, fill=(255, 255, 255, 235), anchor="lm")
    return img


def make_progress_track():
    h = max(6, W // 100)
    img = Image.new("RGBA", (W, h), (0, 0, 0, 0))
    return img, h


def draw_progress(frame, t, total, scenes):
    margin, gap = int(W * 0.05), 6
    y = int(H * 0.045)
    h = max(6, W // 100)
    avail = W - 2 * margin - gap * (len(scenes) - 1)
    x = margin
    over = Image.new("RGBA", frame.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(over)
    bar = tuple(scenes[0].pal.get("bar", (255, 255, 255)))
    fills = []
    for sc in scenes:
        w = avail * sc.dur / total
        od.rounded_rectangle((x, y, x + w, y + h), radius=h // 2, fill=bar + (70,))
        frac = clamp((t - sc.start) / sc.dur)
        if frac > 0:
            fills.append((x, x + max(h, w * frac)))
        x += w + gap
    for x0, x1 in fills:
        od.rounded_rectangle((x0, y, x1, y + h), radius=h // 2, fill=bar + (235,))
    frame.paste(over, (0, 0), over)


def draw_ring(frame, ts, color=(255, 255, 255)):
    if ts > 0.38:
        return
    k = ts / 0.38
    r = ease_out_cubic(k) * W * 0.95
    a = int((1 - k) * 150)
    layer = Image.new("RGBA", frame.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).ellipse((W / 2 - r, H * 0.47 - r, W / 2 + r, H * 0.47 + r),
                                  outline=tuple(color) + (a,), width=max(3, int(8 * (1 - k)) + 2))
    frame.paste(layer, (0, 0), layer)


WHITE = Image.new("RGB", (W, H), (255, 255, 255))
DARKISH = Image.new("RGB", (W, H), (30, 30, 60))


# --------------------------------------------------------------------------- audio

def synth_audio(total, cuts, ticks, impact_at=None, path=None, voice_track=None, mood=None):
    """An original, copyright-free beat: kick, clap, hats, ducked bass, plucked arp, whooshes."""
    mood = mood or MOODS[0]
    n = int(total * SR)
    out = np.zeros(n, np.float32)
    rng = np.random.default_rng(11)

    def add(bus, sig, at, gain=1.0):
        i = int(at * SR)
        if i >= n or i + len(sig) <= 0:
            return
        j = min(n, i + len(sig))
        bus[i:j] += sig[: j - i] * gain

    kt = np.arange(int(0.42 * SR)) / SR
    kick = np.sin(2 * np.pi * np.cumsum(46 + 140 * np.exp(-kt * 26)) / SR) * np.exp(-kt * 7.0)
    kick[:160] += rng.standard_normal(160) * 0.25 * np.linspace(1, 0, 160)
    ht = np.arange(int(0.09 * SR)) / SR
    hat = np.diff(rng.standard_normal(len(ht)), prepend=0) * np.exp(-ht * 65)
    ct = np.arange(int(0.20 * SR)) / SR
    clap = (np.diff(rng.standard_normal(len(ct)), prepend=0) * np.exp(-ct * 24)
            + 0.5 * np.sin(2 * np.pi * 190 * ct) * np.exp(-ct * 32))

    n_beats = int(total / BEAT) + 2
    drums = np.zeros(n, np.float32)
    for b in range(n_beats):
        tb = b * BEAT
        kp = mood["kick"]
        if kp == "four" or (kp == "half" and b % 2 == 0) or (kp == "syncop" and b % 4 in (0, 2)):
            add(drums, kick, tb, 0.95)
        if kp == "syncop" and b % 4 == 2:
            add(drums, kick, tb + BEAT / 2, 0.6)
        add(drums, hat, tb + BEAT / 2, 0.20)
        if b % 2 == 1:
            add(drums, clap, tb, 0.34)
        if b % 4 == 3:
            add(drums, hat, tb + BEAT * 0.75, 0.10)

    # Bass on every eighth note, ducked by the kick so the beat punches through.
    roots = mood["roots"]
    bass = np.zeros(n, np.float32)
    nt = np.arange(int(BEAT / 2 * 0.95 * SR)) / SR
    for e in range(n_beats * 2):
        f0 = roots[(e // 8) % 4] * (2 if e % 8 in (3, 7) else 1)
        tone = (np.sin(2 * np.pi * f0 * nt) + 0.35 * np.sin(4 * np.pi * f0 * nt)) * np.minimum(1, nt * 300) * np.exp(-nt * 3.5)
        add(bass, tone, e * BEAT / 2, 0.30)
    tt = np.arange(n) / SR
    bass *= (1 - 0.90 * np.exp(-(tt % BEAT) * 9)).astype(np.float32)

    # Plucked arpeggio with a dotted echo.
    chords = mood["chords"]
    pat = mood["pat"]
    pt = np.arange(int(0.38 * SR)) / SR
    arp = np.zeros(n, np.float32)
    for e in range(n_beats * 2):
        ch = chords[(e // 8) % 4]
        k = pat[e % 8]
        f = ch[k % 3] * (2 if k >= 3 else 1)
        pluck = (np.sin(2 * np.pi * f * pt) + 0.5 * np.sin(4 * np.pi * f * pt)) * np.exp(-pt * 9) * np.minimum(1, pt * 500)
        add(arp, pluck, e * BEAT / 2, 0.075)
        add(arp, pluck, e * BEAT / 2 + BEAT * 0.75, 0.028)

    out += drums + bass + arp

    if voice_track is not None:
        # Music sits low and ducks further under the speech so the voice is always clear.
        frame = 441
        m = n // frame
        env = np.abs(voice_track[: m * frame]).reshape(m, frame).max(1)
        env = np.convolve(env, np.ones(14) / 14, mode="same")
        duck_small = 1 - 0.62 * np.clip(env * 5, 0, 1)
        duck = np.interp(np.arange(n) / frame, np.arange(m), duck_small).astype(np.float32)
        out *= 0.50 * duck

    # Transition whooshes that peak on each cut.
    wn = int(0.5 * SR)
    noise = rng.standard_normal(wn)
    spec = np.fft.rfft(noise)
    fr = np.fft.rfftfreq(wn, 1 / SR)

    def band(lo, hi):
        sig = np.fft.irfft(spec * ((fr >= lo) & (fr < hi)), wn)
        return sig / (sig.std() + 1e-9)

    low, mid, high = band(0, 700), band(700, 3200), band(3200, 12000)
    s = np.linspace(0, 1, wn)
    whoosh = (low * (1 - s) ** 1.5 + mid * np.sin(np.pi * s) + high * s ** 1.5) * s ** 2.0
    whoosh *= np.minimum(1, (1 - s) * 40)
    for c in cuts:
        add(out, whoosh, c - 0.5, 0.20)

    for k, tk in enumerate(ticks):
        bt = np.arange(int(0.07 * SR)) / SR
        blip = np.sin(2 * np.pi * (950 + 110 * (k % 5)) * bt) * np.exp(-bt * 52)
        add(out, blip, tk, 0.10)

    if impact_at is not None:
        it = np.arange(int(1.1 * SR)) / SR
        boom = np.sin(2 * np.pi * np.cumsum(38 + 70 * np.exp(-it * 7)) / SR) * np.exp(-it * 3.2)
        boom += np.diff(rng.standard_normal(len(it)), prepend=0) * np.exp(-it * 14) * 0.5
        add(out, boom, impact_at, 0.55)

    if voice_track is not None:
        out += voice_track * 0.95
    out = np.tanh(out * 1.25) / np.tanh(1.25)
    out /= max(1e-6, float(np.max(np.abs(out)))) / 0.80
    fade_in, fade_out = int(0.015 * SR), int(0.6 * SR)
    out[:fade_in] *= np.linspace(0, 1, fade_in)
    out[-fade_out:] *= np.linspace(1, 0, fade_out)
    pcm = (out * 32767).astype("<i2")
    stereo = np.repeat(pcm[:, None], 2, axis=1)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(stereo.tobytes())
    return path


# --------------------------------------------------------------------------- encoding

class Encoder:
    def __init__(self, audio, output, job_dir):
        if not shutil.which(FFMPEG):
            raise HTTPException(status_code=503, detail="FFmpeg is not installed on the video engine host.")
        self.output = output
        self.tmp = output.with_name(output.stem + ".part.mp4")
        self.err_path = job_dir / "ffmpeg.log"
        self.err = open(self.err_path, "wb")
        cmd = [FFMPEG, "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
               "-i", str(audio),
               "-c:v", "libx264", "-preset", PRESET, "-crf", "20", "-pix_fmt", "yuv420p", "-profile:v", "high",
               "-threads", "1", "-x264-params", "rc-lookahead=5:ref=2:bframes=2",
               "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-shortest", "-movflags", "+faststart", str(self.tmp)]
        self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=self.err, stdout=subprocess.DEVNULL)

    def write(self, frame):
        try:
            self.proc.stdin.write(frame.tobytes())
        except BrokenPipeError:
            self.abort("FFmpeg stopped early.")

    def abort(self, why):
        self.proc.kill()
        self.err.close()
        tail = self.err_path.read_text(errors="ignore")[-900:]
        self.tmp.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"{why} {tail}".strip())

    def finish(self):
        self.proc.stdin.close()
        code = self.proc.wait(timeout=120)
        self.err.close()
        if code != 0:
            tail = self.err_path.read_text(errors="ignore")[-900:]
            self.tmp.unlink(missing_ok=True)
            raise HTTPException(status_code=500, detail=f"FFmpeg failed: {tail}")
        os.replace(self.tmp, self.output)  # only a complete file ever gets the final name

    def cancel(self):
        if self.proc.poll() is None:
            self.proc.kill()
        if not self.err.closed:
            self.err.close()
        self.tmp.unlink(missing_ok=True)


# --------------------------------------------------------------------------- text reel

def draw_scene_tag(frame, scene, ts):
    """Small editorial chapter marker gives each beat a clear story role."""
    roles = ["THE HOOK", "THE MOMENT", "THE PROBLEM", "THE FIX", "THE PAYOFF", "YOUR NEXT STEP"]
    label = roles[min(scene.index, len(roles) - 1)]
    accent = tuple(scene.pal["accent"])
    font = get_font(max(15, int(W * 0.027)))
    text_w = int(font.getlength(label))
    pad_x, pad_y = int(W * 0.035), int(H * 0.012)
    font_h = max(1, font.getbbox(label)[3] - font.getbbox(label)[1])
    box_w, box_h = text_w + pad_x * 2, int(font_h * 1.55) + pad_y * 2
    x, y = (W - box_w) // 2, int(H * 0.285)
    alpha = int(220 * min(1.0, max(0.0, ts / 0.16)))
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    d.rounded_rectangle((x, y, x + box_w, y + box_h), radius=box_h // 2,
                        fill=(8, 12, 28, alpha), outline=accent + (min(220, alpha),), width=max(1, W // 360))
    d.text((W / 2, y + box_h / 2), label, font=font, fill=(255, 255, 255, alpha), anchor="mm")
    frame.alpha_composite(overlay) if frame.mode == "RGBA" else frame.paste(overlay, (0, 0), overlay)


def render_text_frame(f, scenes, total, brand_pill, scene_cache):
    t = f / FPS
    sc = next((s for s in scenes if t < s.end), scenes[-1])
    ts = t - sc.start
    pulse = math.exp(-((t % BEAT) / BEAT) * 5)
    punch = 0.11 * math.exp(-ts * 9)
    zoom = 1.04 + 0.025 * (ts / sc.dur) + 0.012 * pulse + punch
    low = sc.bg.render(t, pulse)
    frame = upscale_bg(low, zoom, *sc.drift)

    if sc.kind == "text":
        draw_scene_tag(frame, sc, ts)
        for w in sc.words:
            p = (ts - w.t0) / 0.24
            if p < 0:
                continue
            if p >= 1:
                frame.paste(w.sprite, (int(w.cx - w.sprite.width / 2), int(w.cy - w.sprite.height / 2)), w.sprite)
            else:
                e = ease_out_back(p)
                draw_sprite(frame, w.sprite, w.cx, w.cy, scale=0.45 + 0.55 * e, alpha=min(1, p * 4),
                            dy=(1 - ease_out_cubic(p)) * 0.035 * H)
    else:
        for it in sc.words:
            p = (ts - it.t0) / 0.30
            if p < 0:
                continue
            e = ease_out_back(p) if p < 1 else 1.0
            beat_pulse = 1 + it.pulse * pulse if it.pulse else 1.0
            draw_sprite(frame, it.sprite, it.cx, it.cy, scale=(0.4 + 0.6 * e) * beat_pulse, alpha=min(1, p * 4),
                        dy=(1 - ease_out_cubic(min(1, p))) * 0.03 * H)

    if ts < 0.22:
        a = 0.55 * (1 - ts / 0.22) ** 2
        if sc.index == 0:
            a *= 0.5  # first frame: don't blast the viewer
        frame = Image.blend(frame, WHITE if not sc.pal.get("ink") else DARKISH, a * (0.6 if sc.pal.get("ink") else 1))
    draw_ring(frame, ts, sc.pal.get("ring", (255, 255, 255)))
    draw_progress(frame, t, total, scenes)
    frame.paste(brand_pill, ((W - brand_pill.width) // 2, int(H * 0.835)), brand_pill)
    return frame


def render_text_reel(lines, cta, output, job_dir, voices=None, look=None):
    look = look or Look(-1)
    scenes, total = build_timeline(lines, cta, voices, look)
    cuts = [s.start for s in scenes[1:]]
    voiced = bool(voices) and any(v is not None for v in voices)
    ticks = [] if voiced else [s.start + w.t0 for s in scenes if s.kind == "text" for w in s.words]
    track = None
    if voiced:
        track = np.zeros(int(total * SR) + SR, np.float32)
        for s in scenes:
            if s.kind == "text" and getattr(s, "voice", None) is not None:
                i0 = int((s.start + VOICE_LEAD) * SR)
                track[i0:i0 + len(s.voice)] += s.voice
        track = track[: int(total * SR)]
    audio = synth_audio(total, cuts, ticks, impact_at=scenes[-1].start, path=job_dir / "music.wav", voice_track=track, mood=look.mood)
    total_frames = int(round(total * FPS))
    brand_pill = make_brand_pill()
    enc = Encoder(audio, output, job_dir)
    deadline = time.monotonic() + RENDER_TIMEOUT
    try:
        for f in range(total_frames):
            if time.monotonic() > deadline:
                raise HTTPException(status_code=504, detail="Video rendering timed out.")
            enc.write(render_text_frame(f, scenes, total, brand_pill, None))
        enc.finish()
    except BaseException:
        enc.cancel()
        raise
    return total


# --------------------------------------------------------------------------- image reel

def rounded_mask(size, radius):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), radius=radius, fill=255)
    return m


def render_image_reel(source, output, job_dir):
    dur = 12 * BEAT  # ~6.5 s
    total_frames = int(round(dur * FPS))
    with Image.open(source) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
    iw, ih = im.size
    wide = iw / ih > 0.80  # landscape/square: blurred backdrop + floating card, not a harsh crop

    if wide:
        s = max(W / iw, H / ih)
        cover = im.resize((max(W, int(iw * s)), max(H, int(ih * s))), Image.BICUBIC)
        left, top = (cover.width - W) // 2, (cover.height - H) // 2
        backdrop = cover.crop((left, top, left + W, top + H)).filter(ImageFilter.GaussianBlur(26))
        backdrop = Image.blend(backdrop, Image.new("RGB", (W, H), (10, 8, 30)), 0.45)
        cw = int(W * 0.90)
        ch = int(cw * ih / iw)
        if ch > H * 0.62:
            ch = int(H * 0.62)
            cw = int(ch * iw / ih)
        card = im.resize((cw, ch), Image.LANCZOS).convert("RGBA")
        card.putalpha(rounded_mask((cw, ch), int(W * 0.04)))
        shadow = Image.new("RGBA", (cw + 120, ch + 120), (0, 0, 0, 0))
        shadow.paste((0, 0, 0, 190), (60, 80, 60 + cw, 80 + ch), rounded_mask((cw, ch), int(W * 0.04)))
        shadow = shadow.filter(ImageFilter.GaussianBlur(26))
    else:
        s = max(W * 1.25 / iw, H * 1.25 / ih)
        base = im.resize((int(iw * s), int(ih * s)), Image.BICUBIC)

    brand_pill = make_brand_pill()
    vignette = Image.fromarray((np.clip((1.0 - VIGNETTE[..., 0]) * 255 * 1.1, 0, 255)).astype(np.uint8), "L").resize((W, H), Image.BICUBIC)
    black = Image.new("RGB", (W, H), (0, 0, 0))

    # CTA that slides in for the last two beats.
    label = DEFAULT_CTA
    cf = get_font(int(W * 0.052))
    pw, ph = int(cf.getlength(label)) + int(W * 0.11), int(W * 0.14)
    cta = Image.new("RGBA", (pw + 80, ph + 80), (0, 0, 0, 0))
    glow = Image.new("RGBA", cta.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).rounded_rectangle((40, 40, 40 + pw, 40 + ph), radius=ph // 2, fill=(255, 221, 51, 160))
    cta.alpha_composite(glow.filter(ImageFilter.GaussianBlur(14)))
    ImageDraw.Draw(cta).rounded_rectangle((40, 40, 40 + pw, 40 + ph), radius=ph // 2, fill=(255, 221, 51, 255))
    ImageDraw.Draw(cta).text((cta.width / 2, cta.height / 2 + 1), label, font=cf, fill=(22, 14, 52, 255), anchor="mm")

    audio = synth_audio(dur, [], [], impact_at=None, path=job_dir / "music.wav")
    enc = Encoder(audio, output, job_dir)
    deadline = time.monotonic() + RENDER_TIMEOUT
    drift_dir = 1 if (iw * 7 + ih) % 2 else -1
    try:
        for f in range(total_frames):
            if time.monotonic() > deadline:
                raise HTTPException(status_code=504, detail="Video rendering timed out.")
            t = f / FPS
            k = t / dur
            pulse = math.exp(-((t % BEAT) / BEAT) * 5)
            intro = 0.10 * math.exp(-t * 8)
            if wide:
                frame = backdrop.copy()
                z = 1.0 + 0.08 * ease_in_out(k) + 0.012 * pulse + intro
                cx, cy = W / 2 + drift_dir * 14 * math.sin(k * math.pi), H * 0.44
                sh = shadow.resize((int(shadow.width * z), int(shadow.height * z)), Image.BILINEAR)
                frame.paste(sh, (int(cx - sh.width / 2), int(cy - sh.height / 2 + 18)), sh)
                c = card.resize((int(cw * z), int(ch * z)), Image.BICUBIC)
                frame.paste(c, (int(cx - c.width / 2), int(cy - c.height / 2)), c)
            else:
                z = 1.0 + 0.16 * ease_in_out(k) + 0.015 * pulse + intro
                bw, bh = W * 1.25 / z, H * 1.25 / z
                # Pan slowly across the picture while zooming in.
                mx, my = base.width - bw, base.height - bh
                x0 = clamp(mx * (0.5 + drift_dir * 0.35 * (k - 0.5)), 0, mx)
                y0 = clamp(my * (0.5 - 0.25 * (k - 0.5)), 0, my)
                frame = base.resize((W, H), Image.BICUBIC, box=(x0, y0, x0 + bw, y0 + bh))
            # Vignette for a cinematic feel.
            frame = Image.composite(black, frame, vignette.point(lambda v: int(v * 0.8)))
            if t < 0.2:
                frame = Image.blend(frame, WHITE, 0.45 * (1 - t / 0.2) ** 2)
            # Progress bar
            margin = int(W * 0.05)
            y = int(H * 0.045)
            hh = max(6, W // 100)
            over = Image.new("RGBA", frame.size, (0, 0, 0, 0))
            od = ImageDraw.Draw(over)
            od.rounded_rectangle((margin, y, W - margin, y + hh), radius=hh // 2, fill=(255, 255, 255, 70))
            od.rounded_rectangle((margin, y, margin + max(hh, (W - 2 * margin) * k), y + hh), radius=hh // 2, fill=(255, 255, 255, 235))
            frame.paste(over, (0, 0), over)
            frame.paste(brand_pill, ((W - brand_pill.width) // 2, int(H * 0.835)), brand_pill)
            # CTA slide-in
            cs = (t - (dur - 2.2 * BEAT)) / 0.35
            if cs > 0:
                e = ease_out_back(cs)
                draw_sprite(frame, cta, W / 2, H * 0.74, scale=(0.5 + 0.5 * e) * (1 + 0.04 * pulse),
                            alpha=min(1, cs * 3), dy=(1 - ease_out_cubic(min(1, cs))) * H * 0.04)
            enc.write(frame)
        enc.finish()
    except BaseException:
        enc.cancel()
        raise
    return dur


def decode_wav_bytes(raw):
    """WAV (any rate, mono/stereo 16-bit) -> trimmed, level-matched float32 mono at SR, or None when silent."""
    with wave.open(io.BytesIO(raw), "rb") as wf:
        ch, width, rate, frames = wf.getnchannels(), wf.getsampwidth(), wf.getframerate(), wf.readframes(wf.getnframes())
    if width != 2:
        raise ValueError("16-bit WAV required")
    x = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0
    if ch > 1:
        x = x.reshape(-1, ch).mean(1)
    if rate != SR and len(x):
        x = np.interp(np.arange(int(len(x) * SR / rate)) * rate / SR, np.arange(len(x)), x).astype(np.float32)
    loud = np.where(np.abs(x) > 0.02)[0]
    if not len(loud):
        return None
    margin = int(0.04 * SR)
    x = x[max(0, loud[0] - margin): loud[-1] + margin]
    peak = float(np.max(np.abs(x)))
    return (x * (0.9 / peak)).astype(np.float32) if peak > 0 else None


def decode_voice(b64):
    if not b64:
        return None
    try:
        return decode_wav_bytes(base64.b64decode(b64))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Voice audio could not be read: {exc}")


# Free Microsoft neural voices through edge-tts: no API key and no daily quota.
EDGE_VOICES = {
    "mr": os.getenv("EDGE_VOICE_MR", "mr-IN-AarohiNeural"),
    "hi": os.getenv("EDGE_VOICE_HI", "hi-IN-SwaraNeural"),
    "en": os.getenv("EDGE_VOICE_EN", "en-IN-NeerjaNeural"),
}


def edge_speak(text, lang, look=None):
    """Speak one line. Returns trimmed float32 audio at SR, or None if the voice service is unreachable."""
    try:
        import asyncio
        import edge_tts

        async def go():
            data = bytearray()
            if look is not None:
                comm = edge_tts.Communicate(text, look.voice, rate=look.rate, pitch=look.pitch)
            else:
                comm = edge_tts.Communicate(text, EDGE_VOICES.get(lang, EDGE_VOICES["mr"]), rate="+6%")
            async for chunk in comm.stream():
                if chunk["type"] == "audio":
                    data.extend(chunk["data"])
            return bytes(data)

        mp3 = asyncio.run(asyncio.wait_for(go(), 30))
        if not mp3:
            return None
        wav = subprocess.run([FFMPEG, "-v", "error", "-i", "pipe:0", "-ac", "1", "-ar", str(SR), "-f", "wav", "pipe:1"],
                             input=mp3, capture_output=True, timeout=40, check=True).stdout
        return decode_wav_bytes(wav)
    except Exception as exc:
        print(f"[voice] could not record '{text[:30]}': {exc}")
        return None


# --------------------------------------------------------------------------- housekeeping

def prune_outputs():
    cutoff = time.time() - KEEP_DAYS * 86400
    for p in OUTPUT_DIR.glob("*.mp4"):
        try:
            if p.stat().st_mtime < cutoff:
                p.unlink()
        except OSError:
            pass
    for p in OUTPUT_DIR.glob("*.part.mp4"):
        try:
            if p.stat().st_mtime < time.time() - 3600:
                p.unlink()
        except OSError:
            pass


prune_outputs()


# --------------------------------------------------------------------------- API

@app.api_route("/", methods=["GET", "HEAD"])
def root():
    return {"ok": True, "service": "ShrikantAI Video Engine", "status": "running", "version": app.version}


@app.get("/health")
def health():
    from PIL import features
    return {
        "ok": True,
        "service": "ShrikantAI Video Engine",
        "version": app.version,
        "ffmpeg_available": bool(shutil.which(FFMPEG)),
        "font_found": bool(font_path()),
        "complex_text_layout": bool(features.check("raqm")),
    }


def run_text(payload: TextVideoRequest):
    lines = split_lines(payload.prompt, payload.script)
    if not lines:
        raise HTTPException(status_code=400, detail="Add at least one scene or prompt.")

    job = uuid.uuid4().hex
    job_dir = WORK_DIR / job
    job_dir.mkdir(parents=True, exist_ok=True)
    output_name = f"{job}.mp4"
    output = OUTPUT_DIR / output_name
    if not RENDER_SLOTS.acquire(timeout=RENDER_TIMEOUT):
        shutil.rmtree(job_dir, ignore_errors=True)
        raise HTTPException(status_code=503, detail="The video engine is busy. Try again in a minute.")
    try:
        duration = render_text_reel(lines, payload.cta, output, job_dir, None, Look(payload.style))
    finally:
        RENDER_SLOTS.release()
        shutil.rmtree(job_dir, ignore_errors=True)
    prune_outputs()
    return {"ok": True, "filename": output_name, "mode": "text_scene_video",
            "duration": round(duration, 1), "ai_motion_generated": False}


@app.post("/api/video/text")
def text_video(payload: TextVideoRequest):
    return run_text(payload)


def run_voiced(payload: VoicedRequest):
    """Reel with a human voice-over: scene length and word pop-ins follow the speech."""
    lines = [sc.text.strip() for sc in payload.scenes]
    look = Look(payload.style, payload.lang)
    voices = []
    for sc in payload.scenes:
        v = decode_voice(sc.audio_b64)
        if v is None and not sc.audio_b64 and sc.voice_text.strip():
            v = edge_speak(sc.voice_text.strip(), payload.lang, look)
        voices.append(v)
    job = uuid.uuid4().hex
    job_dir = WORK_DIR / job
    job_dir.mkdir(parents=True, exist_ok=True)
    output_name = f"{job}.mp4"
    output = OUTPUT_DIR / output_name
    if not RENDER_SLOTS.acquire(timeout=RENDER_TIMEOUT):
        shutil.rmtree(job_dir, ignore_errors=True)
        raise HTTPException(status_code=503, detail="The video engine is busy. Try again in a minute.")
    try:
        duration = render_text_reel(lines, payload.cta, output, job_dir, voices, look)
    finally:
        RENDER_SLOTS.release()
        shutil.rmtree(job_dir, ignore_errors=True)
    prune_outputs()
    return {"ok": True, "filename": output_name, "mode": "viral_voiceover_reel", "style": look.style["name"], "look": look.seed,
            "duration": round(duration, 1), "voice_scenes": sum(v is not None for v in voices),
            "total_scenes": len(voices),
            "ai_motion_generated": False}


@app.post("/api/video/voiced")
def voiced_video(payload: VoicedRequest):
    return run_voiced(payload)


# Async jobs: a render takes longer than the ~100 s a hosting proxy waits, so the client starts a job and polls it.
JOBS = {}


def _container_memory_mb():
    """Memory the whole container uses (what the host's out-of-memory limit counts), or None if unreadable."""
    for path in ("/sys/fs/cgroup/memory.current", "/sys/fs/cgroup/memory/memory.usage_in_bytes"):
        try:
            return int(Path(path).read_text().strip()) / 1048576
        except (OSError, ValueError):
            continue
    return None


def _log_memory(job_id, done):
    """Prints memory use every 5 s while a render runs, so the host's logs show where it climbs before a crash."""
    t0 = time.monotonic()
    while not done.wait(5):
        mb = _container_memory_mb()
        if mb is not None:
            print(f"[mem] job {job_id[:8]} +{int(time.monotonic() - t0)}s container={mb:.0f}MB", flush=True)


def _start_job(fn, payload):
    job_id = uuid.uuid4().hex
    JOBS[job_id] = {"status": "working", "at": time.time()}
    for k in [k for k, v in JOBS.items() if time.time() - v["at"] > 3600]:
        JOBS.pop(k, None)

    def work():
        done = threading.Event()
        threading.Thread(target=_log_memory, args=(job_id, done), daemon=True).start()
        try:
            JOBS[job_id].update(status="done", result=fn(payload))
        except HTTPException as exc:
            JOBS[job_id].update(status="failed", error=str(exc.detail))
        except Exception as exc:  # noqa: BLE001
            JOBS[job_id].update(status="failed", error=f"Render failed: {exc}")
        finally:
            done.set()

    threading.Thread(target=work, daemon=True).start()
    return {"jobId": job_id}


@app.post("/api/video/voiced/async")
def voiced_async(payload: VoicedRequest):
    return _start_job(run_voiced, payload)


@app.post("/api/video/text/async")
def text_async(payload: TextVideoRequest):
    return _start_job(run_text, payload)


@app.get("/api/video/job/{job_id}")
def job_status(job_id: str):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found (the video engine restarted). Start again.")
    return job


@app.post("/api/video/image")
async def image_video(request: Request):
    mime = request.headers.get("content-type", "").lower()
    extensions = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
    if mime not in extensions:
        raise HTTPException(status_code=415, detail="Upload a JPG, PNG, or WebP image.")
    raw = await request.body()
    if not raw or len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be between 1 byte and 8 MB.")

    job = uuid.uuid4().hex
    job_dir = WORK_DIR / job
    job_dir.mkdir(parents=True, exist_ok=True)
    source = job_dir / f"source{extensions[mime]}"
    output_name = f"{job}.mp4"
    output = OUTPUT_DIR / output_name

    def work():
        source.write_bytes(raw)
        try:
            with Image.open(source) as im:
                im.verify()
        except Exception:
            raise HTTPException(status_code=400, detail="The uploaded image could not be decoded.")
        if not RENDER_SLOTS.acquire(timeout=RENDER_TIMEOUT):
            raise HTTPException(status_code=503, detail="The video engine is busy. Try again in a minute.")
        try:
            return render_image_reel(source, output, job_dir)
        finally:
            RENDER_SLOTS.release()

    from starlette.concurrency import run_in_threadpool
    try:
        duration = await run_in_threadpool(work)
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)
    prune_outputs()
    return {"ok": True, "filename": output_name, "mode": "image_motion_effect",
            "duration": round(duration, 1), "ai_motion_generated": False}


@app.get("/media/{filename}")
def media(filename: str):
    if not re.fullmatch(r"[a-f0-9]{32}\.mp4", filename):
        raise HTTPException(status_code=404, detail="Video not found.")
    path = OUTPUT_DIR / filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Video not found.")
    return FileResponse(path, media_type="video/mp4", filename=filename)
