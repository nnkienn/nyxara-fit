COMPOSE ?= docker compose
BACKEND_FILES = $(patsubst apps/backend/%,%,$(FILE))

.PHONY: up down migrate seed-exercises test test-hand lint audit eval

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

eval:
	$(COMPOSE) run --build --rm --no-deps -T api sh -ec 'python -m app.presentation.cli.eval_safety; if [ -n "$$LLM_LOCAL_BASE_URL" ]; then python -m app.presentation.cli.eval_exercise_retrieval; python -m app.presentation.cli.eval_coach; fi'

audit:
	$(COMPOSE) run --build --rm --no-deps api sh -ec 'pip freeze --exclude nyxara-fit > /tmp/requirements-audit.txt && pip-audit --strict --disable-pip --no-deps -r /tmp/requirements-audit.txt'
	pnpm audit --audit-level high

.PHONY: openapi api-compose-dev web-dev web-compose-dev web-build web-test mobile-dev mobile-export typecheck

openapi:
	$(COMPOSE) build api
	@set -e; spec="$$(mktemp)"; trap 'rm -f "$$spec"' EXIT; \
	  $(COMPOSE) run --rm --no-deps -T api python -m app.presentation.cli.export_openapi > "$$spec"; \
	  pnpm --filter @nyxara-fit/shared exec openapi-typescript "$$spec" --default-non-nullable=false --output src/api/generated.ts

web-dev:
	pnpm --filter @nyxara-fit/web dev $(ARGS)

# nnkienn: chạy backend với tự tải lại khi sửa code Python, giữ nguyên Postgres/Redis
api-compose-dev:
	$(COMPOSE) -f compose.yml -f compose.api-dev.yml up -d --force-recreate --no-deps api worker beat

# nnkienn: chạy web với Fast Refresh trên cổng 3105, dùng lại API đang chạy
web-compose-dev:
	$(COMPOSE) -f compose.web-dev.yml up -d --build --wait

web-build:
	pnpm --filter @nyxara-fit/web build $(ARGS)

# nnkienn: chạy mọi kiểm tra hồi quy của web
web-test:
	pnpm --filter @nyxara-fit/web exec node --test tests/*.test.mjs

mobile-dev:
	pnpm --filter @nyxara-fit/mobile dev $(ARGS)

mobile-export:
	pnpm --filter @nyxara-fit/mobile exec expo export $(ARGS)

typecheck:
	pnpm -r --if-present typecheck

.PHONY: prod-up prod-migrate prod-seed prod-logs prod-backup

# nnkienn: chạy thật bằng compose.prod.yml và .env.production (không commit file env)
PROD = $(COMPOSE) --env-file .env.production -f compose.yml -f compose.prod.yml
BACKUP_DIR ?= $(HOME)/nyxara-fit-backups

prod-up:
	$(PROD) build
	$(PROD) up -d --wait postgres redis
	$(MAKE) prod-migrate
	$(PROD) up -d --wait

prod-migrate:
	$(PROD) run --rm --no-deps api alembic upgrade head

prod-seed:
	$(PROD) run --rm --no-deps api python -m app.presentation.cli.seed_exercises

prod-logs:
	$(PROD) logs -f --tail=200 api web worker

# nnkienn: sao lưu database ra ngoài repo vì chứa dữ liệu sức khỏe
prod-backup:
	@mkdir -p "$(BACKUP_DIR)" && chmod 700 "$(BACKUP_DIR)"
	$(PROD) exec -T postgres pg_dump -U fit -d fit --format=custom > "$(BACKUP_DIR)/fit-$$(date +%Y%m%d-%H%M%S).dump"
