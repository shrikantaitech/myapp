import os
import re
import shutil
import subprocess
import textwrap
import unicodedata
import uuid
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from PIL import Image, ImageDraw, ImageFont

APP_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = Path(os.getenv("VIDEO_OUTPUT_DIR", str(APP_DIR / "output"))).resolve()
WORK_DIR = Path(os.getenv("VIDEO_WORK_DIR", str(APP_DIR / "work"))).resolve()
WIDTH  = int(os.getenv("VIDEO_WIDTH",  "720"))
HEIGHT = int(os.getenv("VIDEO_HEIGHT", "1280"))
FPS    = int(os.getenv("VIDEO_FPS",    "24"))
FFMPEG = os.getenv("FFMPEG_BINARY", "ffmpeg")
MAX_IMAGE_BYTES = 8 * 1024 * 1024
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
WORK_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="ShrikantAI Video Engine", version="1.0.0")


class TextVideoRequest(BaseModel):
    prompt: str = Field(min_length=5, max_length=1200)
    script: str = Field(default="", max_length=3000)


def font_path(bold=False):
    local_font = APP_DIR / "fonts" / ("NotoSansDevanagari-Bold.ttf" if bold else "NotoSansDevanagari-Regular.ttf")
    candidates = [
        os.getenv("VIDEO_FONT"),
        str(local_font),
        "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Bold.ttf" if bold else "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for item in candidates:
        if item and Path(item).is_file():
            return item
    return None


def load_font(size, bold=False):
    path = font_path(bold)
    try:
        engine = ImageFont.Layout.RAQM if getattr(ImageFont.core, "HAVE_RAQM", False) else ImageFont.Layout.BASIC
        return ImageFont.truetype(path, size=size, layout_engine=engine) if path else ImageFont.load_default()
    except Exception:
        return ImageFont.load_default()


def load_latin_font(size, bold=False):
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    local = APP_DIR / "fonts" / name
    system = Path("/usr/share/fonts/truetype/dejavu") / name
    path = local if local.is_file() else system
    engine = ImageFont.Layout.RAQM if getattr(ImageFont.core, "HAVE_RAQM", False) else ImageFont.Layout.BASIC
    return ImageFont.truetype(str(path), size=size, layout_engine=engine)


def _mixed_runs(value):
    runs = []
    current = ""
    current_script = None
    for char in value:
        code = ord(char)
        is_deva = 0x0900 <= code <= 0x097F or 0xA8E0 <= code <= 0xA8FF or 0x1CD0 <= code <= 0x1CFF
        if unicodedata.combining(char) and current_script is not None:
            is_deva = current_script
        if current_script is None or is_deva == current_script:
            current += char
        else:
            runs.append((current, current_script))
            current = char
        current_script = is_deva
    if current:
        runs.append((current, current_script))
    return runs


def draw_mixed_text(draw, xy, value, deva_font, latin_font, fill, stroke_width=0, stroke_fill=None):
    x, y = xy
    for part, is_deva in _mixed_runs(value):
        chosen = deva_font if is_deva else latin_font
        draw.text((x, y), part, font=chosen, fill=fill, stroke_width=stroke_width, stroke_fill=stroke_fill)
        x += draw.textlength(part, font=chosen)


def render_scene(text_value: str, index: int, total: int, output: Path):
    image = Image.new("RGB", (WIDTH, HEIGHT), (7, 17, 39))
    draw = ImageDraw.Draw(image)
    # Smooth vertical gradient without per-pixel Python loops.
    for y in range(HEIGHT):
        t = y / HEIGHT
        color = (int(7 + 12 * t), int(17 + 27 * t), int(39 + 45 * t))
        draw.line((0, y, WIDTH, y), fill=color)
    accent = (66, 214, 180)
    draw.rounded_rectangle((70, 112, WIDTH - 70, 126), radius=7, fill=accent)
    draw.text((78, 180), "SHRIKANTAI INNOVATIONS", font=load_latin_font(34, True), fill=(188, 224, 226))
    draw.text((78, 244), "AI GROWTH SOLUTIONS FOR BUSINESS", font=load_latin_font(25), fill=(116, 190, 190))
    badge = (WIDTH - 250, 178, WIDTH - 78, 250)
    draw.rounded_rectangle(badge, radius=24, fill=(20, 58, 79), outline=(66, 214, 180), width=2)
    draw.text((WIDTH - 220, 194), f"{index + 1:02d} / {total:02d}", font=load_latin_font(30, True), fill=(220, 250, 245))
    wrapped = []
    for paragraph in text_value.splitlines() or [text_value]:
        wrapped.extend(textwrap.wrap(paragraph, width=20) or [""])
    wrapped = wrapped[:7]
    font = load_font(78, True)
    line_height = 112
    block_height = max(1, len(wrapped)) * line_height
    y = max(520, (HEIGHT - block_height) // 2)
    for line in wrapped:
        latin = load_latin_font(78, True)
        total_width = sum(draw.textlength(part, font=font if is_deva else latin) for part, is_deva in _mixed_runs(line))
        x = max(78, (WIDTH - total_width) // 2)
        draw_mixed_text(draw, (x, y), line, font, latin, (255, 255, 255), stroke_width=1, stroke_fill=(8, 18, 35))
        y += line_height
    draw.rounded_rectangle((70, HEIGHT - 290, WIDTH - 70, HEIGHT - 112), radius=32, fill=(19, 46, 67), outline=(66, 150, 154), width=2)
    draw.text((108, HEIGHT - 250), "BUSINESS GROWTH STARTS WITH A BETTER SYSTEM", font=load_latin_font(25, True), fill=(178, 216, 222))
    draw.text((108, HEIGHT - 188), "DM GROWTH  •  SHRIKANTAI INNOVATIONS", font=load_latin_font(34, True), fill=(91, 235, 198))
    image.save(output, quality=94)

def run_ffmpeg(args, timeout=240):
    if not shutil.which(FFMPEG):
        raise HTTPException(status_code=503, detail="FFmpeg is not installed on the video engine host.")
    # free tier साठी threads + low memory
    final_args = ["-threads", "1", "-filter_threads", "1"] + args
    try:
        subprocess.run(
            [FFMPEG, "-y", *final_args],
            check=True, capture_output=True, text=True, timeout=timeout
        )
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=504, detail="Video rendering timed out.")
    except subprocess.CalledProcessError as exc:
        detail = (exc.stderr or "FFmpeg rendering failed.")[-1200:]
        raise HTTPException(status_code=500, detail=detail)

@app.get("/health")
def health():
    return {"ok": True, "service": "ShrikantAI Video Engine", "ffmpeg_available": bool(shutil.which(FFMPEG))}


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
            "-f", "concat", "-safe", "0", "-i", str(concat),
            "-vf", f"fps={FPS},format=yuv420p",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
            "-an", "-movflags", "+faststart", str(output)
        ])
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)
    return {"ok": True, "filename": output_name, "mode": "text_scene_video", "ai_motion_generated": False}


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
    try:
        source.write_bytes(raw)
        try:
            with Image.open(source) as im:
                im.verify()
        except Exception:
            raise HTTPException(status_code=400, detail="The uploaded image could not be decoded.")
        # This is an honest free pan/zoom effect, not AI-generated object motion.
        run_ffmpeg([
            "-loop", "1", "-framerate", str(FPS), "-i", str(source),
            "-vf",
            f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,"
            f"crop={WIDTH}:{HEIGHT},"
            f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,"
f"crop={WIDTH}:{HEIGHT},"
f"zoompan=z='min(zoom+0.0008,1.08)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
f"d=1:s={WIDTH}x{HEIGHT}:fps={FPS},format=yuv420p"
            "x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
            f"d=1:s={WIDTH}x{HEIGHT}:fps={FPS},format=yuv420p",
            "-t", "6", "-an", "-c:v", "libx264", "-preset", "veryfast",
            "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output)
        ])
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)
    return {"ok": True, "filename": output_name, "mode": "image_motion_effect", "ai_motion_generated": False}


@app.get("/media/{filename}")
def media(filename: str):
    if not re.fullmatch(r"[a-f0-9]{32}\.mp4", filename):
        raise HTTPException(status_code=404, detail="Video not found.")
    path = OUTPUT_DIR / filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Video not found.")
    return FileResponse(path, media_type="video/mp4", filename=filename)
