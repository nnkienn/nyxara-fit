COMPOSE ?= docker compose
BACKEND_FILES = $(patsubst apps/backend/%,%,$(FILE))

.PHONY: up down migrate seed-exercises test test-hand lint audit

up:
	$(COMPOSE) up -d --wait postgres redis
	$(MAKE) migrate
	$(COMPOSE) up -d --wait

down:
	$(COMPOSE) down

migrate:
	$(COMPOSE) run --build --rm api alembic upgrade head

seed-exercises: migrate
	$(COMPOSE) run --rm api python -m app.presentation.cli.seed_exercises

test: migrate
	$(COMPOSE) run --build --rm api pytest -q --ignore=tests/hand_coded $(BACKEND_FILES)

test-hand:
	$(COMPOSE) run --build --rm --no-deps api pytest -q $(or $(BACKEND_FILES),tests/hand_coded)

lint:
	$(COMPOSE) run --build --rm --no-deps api ruff check --no-cache $(or $(BACKEND_FILES),.)

audit:
	$(COMPOSE) run --build --rm --no-deps api sh -ec 'pip freeze --exclude nyxara-fit > /tmp/requirements-audit.txt && pip-audit --strict --disable-pip --no-deps -r /tmp/requirements-audit.txt'
	pnpm audit --audit-level high
