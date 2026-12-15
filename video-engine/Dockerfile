FROM python:3.12-slim

# System dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    fonts-dejavu-core \
    fonts-noto-core \
    fontconfig \
    libfribidi0 \
    libharfbuzz0b \
    && fc-cache -f -v \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Application
COPY app ./app
COPY fonts ./fonts

# Video storage
ENV VIDEO_OUTPUT_DIR=/var/data/output
ENV VIDEO_WORK_DIR=/tmp/video-work

# Lighter defaults for small/free hosts (512 MB RAM, shared CPU): ~55% less work per render.
# Override any of these in the host's environment settings if you move to a bigger instance.
ENV VIDEO_WIDTH=540
ENV VIDEO_FPS=24
ENV VIDEO_PRESET=ultrafast
ENV VIDEO_TIMEOUT=420

RUN mkdir -p /var/data/output /tmp/video-work

# Default port
ENV PORT=8001

EXPOSE 8001

# Dynamic Render port
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8001}"]