import os
import re
import shutil
import subprocess
import textwrap
import uuid
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from PIL import Image, ImageDraw, ImageFont

APP_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = Path(os.getenv("VIDEO_OUTPUT_DIR", str(APP_DIR / "output"))).resolve()
WORK_DIR = Path(os.getenv("VIDEO_WORK_DIR", str(APP_DIR / "work"))).resolve()
WIDTH, HEIGHT = 720, 1280
FPS = 30
FFMPEG = os.getenv("FFMPEG_BINARY", "ffmpeg")
MAX_IMAGE_BYTES = 8 * 1024 * 1024

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
WORK_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="ShrikantAI Video Engine", version="1.1.0")


@app.api_route("/", methods=["GET", "HEAD"])
def root():
    return {
        "ok": True,
        "service": "ShrikantAI Video Engine",
        "status": "running",
        "version": "1.1.0"
    }


class TextVideoRequest(BaseModel):
    prompt: str = Field(min_length=5, max_length=1200)
    script: str = Field(default="", max_length=3000)


def font_path(prefer_devanagari: bool = True):
    """Return the best available font path."""
    candidates = []

    # Highest priority
    if os.getenv("VIDEO_FONT"):
        candidates.append(os.getenv("VIDEO_FONT"))

    if prefer_devanagari:
        candidates.extend([
            "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Bold.ttf",
            "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf",
            "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
            "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
        ])
    else:
        candidates.extend([
            "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
            "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
        ])

    # Fallbacks
    candidates.extend([
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ])

    for path in candidates:
        if path and Path(path).is_file():
            print(f"[Font] Using: {path}")
            return path

    print("[Font] WARNING: No good font found → falling back to default")
    return None


def load_font(size: int):
    path = font_path(prefer_devanagari=True)
    try:
        if path:
            return ImageFont.truetype(path, size=size)
    except Exception as e:
        print(f"[Font Warning] Failed to load {path}: {e}")
    return ImageFont.load_default()


def render_scene(text_value: str, index: int, total: int, output: Path):
    # Dark blue gradient background
    image = Image.new("RGB", (WIDTH, HEIGHT), (8, 17, 43))
    pixels = image.load()
    for y in range(HEIGHT):
        t = y / HEIGHT
        color = (
            int(8 + 13 * t),
            int(17 + 30 * t),
            int(43 + 50 * t)
        )
        for x in range(WIDTH):
            pixels[x, y] = color

    draw = ImageDraw.Draw(image)
    accent = (68, 190, 170)

    # Top accent bar
    draw.rounded_rectangle((48, 90, WIDTH - 48, 98), radius=4, fill=accent)

    # Header
    draw.text((56, 135), "SHRIKANTAI VIDEO STUDIO", font=load_font(24), fill=(170, 210, 220))
    draw.text((56, 205), f"SCENE {index + 1:02d} / {total:02d}", font=load_font(20), fill=(115, 165, 190))

    # Main text - better wrapping for Hindi
    wrapped = []
    for paragraph in text_value.splitlines() or [text_value]:
        wrapped.extend(textwrap.wrap(paragraph, width=18) or [""])

    font = load_font(52)
    line_height = 78
    block_height = max(1, len(wrapped)) * line_height
    y = max(340, (HEIGHT - block_height) // 2)

    for line in wrapped[:8]:
        # Soft shadow
        draw.text((58, y + 2), line, font=font, fill=(0, 0, 0))
        draw.text((56, y), line, font=font, fill=(255, 255, 255))
        y += line_height

    # Bottom info box
    draw.rounded_rectangle(
        (48, HEIGHT - 175, WIDTH - 48, HEIGHT - 90),
        radius=18,
        outline=(80, 130, 160),
        width=2
    )
    draw.text(
        (72, HEIGHT - 148),
        "Every Promise. Every Task. Every Proof.",
        font=load_font(18),
        fill=(190, 215, 225)
    )

    image.save(output, quality=92)


def run_ffmpeg(args, timeout=240):
    if not shutil.which(FFMPEG):
        raise HTTPException(status_code=503, detail="FFmpeg is not installed on the video engine host.")
    try:
        subprocess.run(
            [FFMPEG, "-y", *args],
            check=True,
            capture_output=True,
            text=True,
            timeout=timeout
        )
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=504, detail="Video rendering timed out.")
    except subprocess.CalledProcessError as exc:
        detail = (exc.stderr or "FFmpeg rendering failed.")[-1200:]
        raise HTTPException(status_code=500, detail=detail)


@app.get("/health")
def health():
    return {
        "ok": True,
        "service": "ShrikantAI Video Engine",
        "ffmpeg_available": bool(shutil.which(FFMPEG)),
        "font_found": bool(font_path())
    }


@app.post("/api/video/text")
def text_video(payload: TextVideoRequest):
    lines = [line.strip() for line in payload.script.splitlines() if line.strip()]
    if not lines:
        lines = textwrap.wrap(payload.prompt, width=42)
    lines = lines[:8]

    if not lines:
        raise HTTPException(status_code=400, detail="Add at least one scene or prompt.")

    job = uuid.uuid4().hex
    job_dir = WORK_DIR / job
    job_dir.mkdir(parents=True, exist_ok=True)
    output_name = f"{job}.mp4"
    output = OUTPUT_DIR / output_name

    try:
        scene_files = []
        for index, line in enumerate(lines):
            scene = job_dir / f"scene-{index:02d}.png"
            render_scene(line, index, len(lines), scene)
            scene_files.append(scene)

        concat = job_dir / "concat.txt"
        with concat.open("w", encoding="utf-8") as handle:
            for scene in scene_files:
                handle.write(f"file '{scene.as_posix()}'\n")
                handle.write("duration 3.5\n")
            handle.write(f"file '{scene_files[-1].as_posix()}'\n")

        run_ffmpeg([
            "-f", "concat",
            "-safe", "0",
            "-i", str(concat),
            "-vf", f"fps={FPS},format=yuv420p",
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "23",
            "-an",
            "-movflags", "+faststart",
            str(output)
        ])
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)

    return {
        "ok": True,
        "filename": output_name,
        "mode": "text_scene_video",
        "ai_motion_generated": False
    }


@app.post("/api/video/image")
async def image_video(request: Request):
    mime = request.headers.get("content-type", "").lower()
    extensions = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp"
    }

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

    try:
        source.write_bytes(raw)

        try:
            with Image.open(source) as im:
                im.verify()
        except Exception:
            raise HTTPException(status_code=400, detail="The uploaded image could not be decoded.")

        run_ffmpeg([
            "-loop", "1",
            "-framerate", str(FPS),
            "-i", str(source),
            "-vf",
            "scale=900:1600:force_original_aspect_ratio=increase,"
            "crop=900:1600,"
            "zoompan=z='min(zoom+0.0012,1.12)':"
            "x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
            f"d=1:s={WIDTH}x{HEIGHT}:fps={FPS},format=yuv420p",
            "-t", "6",
            "-an",
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "23",
            "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",
            str(output)
        ])
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)

    return {
        "ok": True,
        "filename": output_name,
        "mode": "image_motion_effect",
        "ai_motion_generated": False
    }


@app.get("/media/{filename}")
def media(filename: str):
    if not re.fullmatch(r"[a-f0-9]{32}\.mp4", filename):
        raise HTTPException(status_code=404, detail="Video not found.")

    path = OUTPUT_DIR / filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Video not found.")

    return FileResponse(path, media_type="video/mp4", filename=filename)