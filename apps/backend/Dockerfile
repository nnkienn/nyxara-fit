FROM docker.io/library/python:3.11-slim

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /workspace/apps/backend
RUN useradd --system --create-home fit
COPY . .
RUN python -m pip install --no-cache-dir '.[dev]'
USER fit
