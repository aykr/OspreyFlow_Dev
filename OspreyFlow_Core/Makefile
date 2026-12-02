.PHONY: check lint typecheck no-react-check trivy trivy-image-ingest trivy-image-api trivy-image-pages trivy-image-harness trivy-image-ner trivy-image-worker trivy-image-report-sync trivy-image-superset trivy-image-laurium test-js dev-up dev-down docker-clean

# The day's stamp each image's upgrade layer is keyed on (`harness/upgrade_stamp.py`, v0.6.0): an
# upgrade layer is made again each day, never kept from a builder's cache.
UPGRADE_STAMP ?= $(shell date -u +%F)
PY := .venv/bin/python
RUFF := .venv/bin/ruff
MYPY := .venv/bin/mypy

# What runs from this folder alone (`06_DECISIONS.md` ADR-114 Amendment 2). The specification's own
# gates and the test suites are the developer repository's, in its Makefile; its `ci` runs this
# `check` first. A user of this repository needs nothing from it.
check: lint typecheck no-react-check trivy trivy-image-ingest trivy-image-api trivy-image-pages trivy-image-harness trivy-image-ner trivy-image-worker trivy-image-report-sync trivy-image-superset trivy-image-laurium

lint:
	$(RUFF) check .
	npm run lint

typecheck:
# `harness` joined this target on 24 September 2026 (ADR-049 Stage 2 §3/§4): seven real errors, every
# one an untyped `dict`/`list` crossing a boundary the harness passes compose documents across.
	$(MYPY) packages services harness
	npm run typecheck

# ADR-152 I1 (no React in `apps/pages` or `packages/glass-shared`) and I13 (the shared package imports no `sigma`,
# `@sigma/*` or `maplibre-gl`; each front end's bundle holds a drawing library only at the version its own manifest
# asks for). Each is shown red then green by the developer repository's `tests/glass_trees/` before it is wired in (rule 15).
# I13's type half is the `no-restricted-imports` block for `packages/glass-shared/**` in `eslint.config.js`, run by `lint`.
no-react-check:
	node scripts/no_react_check.mjs

# The shared package's unit tests. The page service's own run from the developer repository (`make test-pages`).
test-js:
	npm test --workspace packages/glass-shared

trivy:
	trivy fs --exit-code 1 --severity HIGH,CRITICAL --include-dev-deps --skip-dirs node_modules,.venv .

# `trivy image` per service, added in the phase that gives it a Dockerfile
# (process/07_BUILD_PLAN.md, "Standing rules for the whole build") — not
# batched into Phase 8. `--ignore-unfixed`: unlike the fs scan above, an
# image scan turns up base-OS packages this service never touches (login,
# mount, ncurses) with no upstream fix yet; failing CI on those forever is
# noise, not a gate. A vulnerability in a package we actually chose — a
# Python dependency, or an OS package with a fix available — still fails.
trivy-image-ingest:
	docker build --pull --build-arg OSPREY_UPGRADE_STAMP=$(UPGRADE_STAMP) -f services/ingest/Dockerfile -t ospreyflow/ingest:ci .
	trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed ospreyflow/ingest:ci

# services/api's Dockerfile, Phase 3's own — same reasoning as
# trivy-image-ingest above.
trivy-image-api:
	docker build --pull --build-arg OSPREY_UPGRADE_STAMP=$(UPGRADE_STAMP) -f services/api/Dockerfile -t ospreyflow/api:ci .
	trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed ospreyflow/api:ci

# apps/pages' Dockerfile: the page service, the Glass on every install from 0.7.5 (ADR-152 Amendment 7). It takes the
# place of the deleted workspace's scan, with the same reasoning as the two above.
trivy-image-pages:
	docker build --pull --build-arg OSPREY_UPGRADE_STAMP=$(UPGRADE_STAMP) -f apps/pages/Dockerfile -t ospreyflow/pages:ci .
	trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed ospreyflow/pages:ci

# harness/Dockerfile — Stage 2 §5b's own bootstrap image (spec/05_DEPLOYMENT.md §2's "one Docker
# command"), paid here as a rule-8 repayment the same way apps/workspace's was at Stage 2 §5a.
trivy-image-harness:
	docker build --pull --build-arg OSPREY_UPGRADE_STAMP=$(UPGRADE_STAMP) -f harness/Dockerfile -t ospreyflow/harness:ci .
	trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed ospreyflow/harness:ci

# The four images the release scans and these checks did not (ADR-111 Amendment 7): v0.4.0's release
# was the first to meet their findings. Same reasoning as the ones above; Superset builds from its own
# folder.
trivy-image-ner:
	docker build --pull --build-arg OSPREY_UPGRADE_STAMP=$(UPGRADE_STAMP) -f services/ner/Dockerfile -t ospreyflow/ner:ci .
	trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed ospreyflow/ner:ci
trivy-image-worker:
	docker build --pull --build-arg OSPREY_UPGRADE_STAMP=$(UPGRADE_STAMP) -f services/worker/Dockerfile -t ospreyflow/worker:ci .
	trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed ospreyflow/worker:ci
trivy-image-report-sync:
	docker build --pull --build-arg OSPREY_UPGRADE_STAMP=$(UPGRADE_STAMP) -f services/report_sync/Dockerfile -t ospreyflow/report-sync:ci .
	trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed ospreyflow/report-sync:ci
trivy-image-superset:
	docker build --pull --build-arg OSPREY_UPGRADE_STAMP=$(UPGRADE_STAMP) -f deploy/superset/Dockerfile -t ospreyflow/superset:ci deploy/superset
	trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed ospreyflow/superset:ci

# ADR-135 Amendments 6 and 9: Laurium's own image, built from its folder alone, scanned as every image of ours.
trivy-image-laurium:
	docker build --pull --build-arg OSPREY_UPGRADE_STAMP=$(UPGRADE_STAMP) -f services/laurium/Dockerfile -t ospreyflow/laurium:ci services/laurium
	trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed ospreyflow/laurium:ci

# Install, start, stop and update the deployment with the `ospreyflow` command (`cli/`; ADR-114):
# `ospreyflow install --mode lite`, `ospreyflow start [--build]`, `ospreyflow status`, `ospreyflow open`.
# Demo packs: `ospreyflow demo add <pack>`. The sign-in again: `ospreyflow repair-sign-in`.
# What remains here is the developer's (ADR-114 Amendment 22).

dev-up:
	docker compose -f deploy/compose/dev.yaml up -d --wait

dev-down:
	docker compose -f deploy/compose/dev.yaml down -v

# The owner's own ruling, 25 September 2026: removes every OspreyFlow-owned container (any name
# containing "osprey-" — every `docker compose up` this repository's own renderer produces names
# its project `osprey-<profile>`, so this catches a rendered deployment and every exit test's own
# clone of one alike), every OspreyFlow-owned image (`osprey/*:local`, the three owned images'
# local build tags), every named volume containing "osprey", plus dangling images and the build
# cache. **Never the airbyte container or its volumes.** Neither is named or tagged `osprey*`, so
# the name/tag filters above leave them alone unasked; the final `docker volume prune -f` is the
# one step here that is not name-scoped (an exit-test deployment's own *anonymous* volumes — an
# ArcadeDB data volume among them, found here at 2.6GB — carry a random ID, not "osprey", so no
# name filter catches them), and it is still safe for the same reason `docker volume prune`
# always is: it only removes a volume attached to **no** container, so an airbyte volume mounted
# into airbyte's own always-running container is never a candidate regardless of its name.
# Repeatable: run whenever a stale exit-test deployment or dev-up stack has left this host's
# Docker Desktop VM disk short, the condition this session's own exit tests hit twice (`CLAUDE.md`
# rule 14's own worked example, and the disk-exhaustion finding recorded in `07_BUILD_PLAN.md`'s
# Stage 2 §5b entry).
docker-clean:
	@echo "docker-clean: before —"
	@docker system df
	-docker ps -aq --filter "name=osprey-" | xargs -r docker rm -f
	-docker images --format '{{.Repository}}:{{.Tag}}' | grep -E '^osprey/.*:local$$' | xargs -r docker rmi -f
	-docker volume ls -q --filter "name=osprey" | xargs -r docker volume rm
	docker image prune -f
	docker builder prune -f
	docker volume prune -f
	@echo "docker-clean: after —"
	@docker system df
