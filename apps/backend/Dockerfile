FROM docker.io/library/python:3.11-slim

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /workspace/apps/backend
RUN useradd --system --create-home fit
COPY . .
ARG INSTALL_DEV=0
RUN if [ "$INSTALL_DEV" = "1" ]; then \
        python -m pip install --no-cache-dir '.[dev]'; \
    else \
        python -m pip install --no-cache-dir '.'; \
    fi
USER fit
