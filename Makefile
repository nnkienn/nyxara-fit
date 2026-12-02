COMPOSE ?= docker compose

.PHONY: up down migrate test test-hand lint audit

up:
	$(COMPOSE) up -d --wait postgres redis
	$(MAKE) migrate
	$(COMPOSE) up -d --wait

down:
	$(COMPOSE) down

migrate:
	$(COMPOSE) run --build --rm api alembic upgrade head

test: migrate
	$(COMPOSE) run --build --rm api pytest -q --ignore=tests/hand_coded $(patsubst backend/%,%,$(FILE))

test-hand:
	$(COMPOSE) run --build --rm --no-deps api pytest -q $(or $(patsubst backend/%,%,$(FILE)),tests/hand_coded)

lint:
	$(COMPOSE) run --build --rm --no-deps api ruff check --no-cache $(or $(patsubst backend/%,%,$(FILE)),.)

audit:
	$(COMPOSE) run --build --rm --no-deps api sh -ec 'pip freeze --exclude nyxara-fit > /tmp/requirements-audit.txt && pip-audit --strict --disable-pip --no-deps -r /tmp/requirements-audit.txt'
	pnpm audit --audit-level high
