FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:0.12.19 /uv /uvx /bin/

ARG WITH_BROWSER=true

ENV PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright \
    FASTEMBED_CACHE_PATH=/app/data/models \
    WEB_CONCURRENCY=2 \
    PATH="/opt/venv/bin:$PATH"

WORKDIR /app

RUN groupadd --system --gid 1000 app && useradd --system --uid 1000 --gid app --home /app app

COPY pyproject.toml uv.lock .python-version ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-install-project --no-dev

RUN if [ "$WITH_BROWSER" = "true" ]; then playwright install --with-deps chromium; fi

COPY --chown=app:app . .
RUN mkdir -p /app/data/models && chown -R app:app /app/data

USER app

EXPOSE 8000
CMD ["sh", "-c", "exec fastapi run app/main.py --host 0.0.0.0 --port 8000 --workers ${WEB_CONCURRENCY}"]
