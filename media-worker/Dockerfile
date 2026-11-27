ARG BASE_IMAGE=kenh-studio:base
FROM ${BASE_IMAGE}
USER root
RUN apt-get update \
  && apt-get install --no-install-recommends -y ffmpeg fonts-noto-core python3-venv libsndfile1 \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /srv/studio
COPY media-worker/ ./media-worker/
RUN python3 -m venv media-worker/.venv \
  && media-worker/.venv/bin/python -m pip install --no-cache-dir -r media-worker/requirements.txt \
  && install -d -o node -g node -m 0700 media-worker/.models
USER node
