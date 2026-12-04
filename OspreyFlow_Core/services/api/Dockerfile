# services/api — the Conduit's API process, process/07_BUILD_PLAN.md Phase 3.
# Standing rule (process/07_BUILD_PLAN.md, "Standing rules for the whole
# build"): each service gets its own image, and a `trivy image` CI scan,
# in the phase that creates it — not batched into Phase 8.
#
# Unlike services/ingest's batch image, this is a long-running server:
# `03_CONDUIT_MIDDLEWARE.md` §1, "stateless... kill one mid-investigation
# and the analyst notices nothing" — nothing in this image or its startup
# sequence holds session state; every request re-derives what it needs
# from ArcadeDB, Valkey and Postgres.
#
# ADR-148 decision 12: `--build-arg CONDUIT_JAVA=omitted` builds it without the Java runtime below,
# for the `cloud-platform` profile (`ospreyflow images push` passes it); BuildKit then never pulls
# the stage (the legacy builder builds every stage). Every other build takes the default, `included`.
ARG CONDUIT_JAVA=included
FROM python:3.12-slim AS builder

RUN pip install --no-cache-dir uv==0.5.14

WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY packages ./packages
COPY services ./services
# **`scripts/` is not optional for this image.** `services/api/app.py` imports
# `scripts.build_local_basemap` and `scripts.verify_map` at module top level — the geospatial
# admin routes added in round 09 — so without this the Conduit cannot import at all and the
# container crash-loops on `ModuleNotFoundError: No module named 'scripts'`. Found by round 13's
# clean install, the first time a rendered `local-lite` deployment actually reached `up` on this
# machine; every earlier attempt stopped at Preflight's memory floor, so nothing had exercised it.
# `harness/Dockerfile` already carries `scripts/` for the same reason.
COPY scripts ./scripts
# **Round 13bf.** Connector profiles are data the Conduit reads at import
# (`schemas.ingest.CONNECTOR_CATALOGUE`), not code, so nothing above pulls them in — and without
# them a rendered deployment reports *every* connector unavailable, `generic-csv` included, which
# is worse than the gap that mechanism was built to close. The same class
# `tests/test_image_imports_are_carried.py` already catches for modules;
# `tests/test_connectors_are_carried_into_the_image.py` is the case for this one.
COPY connectors ./connectors
COPY recipes ./recipes

# ADR-147 Amendment 2 (the owner's ruling 1 of 9 November 2026, option A): the tier-1 basemap build
# (planetiler) runs in the Conduit, so the image carries a Java 21 runtime: Eclipse Temurin, under
# GPL-2.0 with the Classpath exception, the licence register's one recorded runtime exception
# (`00_ARCHITECTURE.md` §7; `make licence-check` reads the label below). jlinked to the modules a JVM
# program such as planetiler uses, without its tools, debug symbols or headers; the official image
# pinned by its digest (the multi-architecture index, so arm64 and amd64 build alike): Temurin
# 21.0.13+9, October 2026's update. trivy does not see a jlinked runtime, so the version label below
# is held to the built image's /opt/java/release and `java -version` (CI's `trivy-image-api` job),
# and the digest to the one `eclipse-temurin:21-jdk` resolves to on Docker Hub now (Build's
# `make ci`), by the build folder's `java_runtime_check`; repin the digest and the label together.
FROM eclipse-temurin:21-jdk@sha256:ebfbb18d11ff163ee83b21258acf12248af48d22a0fdfdc68fa1a1516c05976a AS java
RUN jlink \
      --add-modules java.base,java.compiler,java.desktop,java.instrument,java.logging,java.management,java.naming,java.net.http,java.prefs,java.scripting,java.security.jgss,java.sql,java.xml,jdk.crypto.ec,jdk.jfr,jdk.management,jdk.unsupported,jdk.zipfs \
      --strip-debug --no-man-pages --no-header-files --compress=zip-6 \
      --output /opt/jre

# The runtime, and what declares it, only in the build that carries it (ADR-148 decision 12): the
# image's base is one of these two, chosen by the build argument, so an image built with
# `CONDUIT_JAVA=omitted` has no /opt/java, no JAVA_HOME and no Java on its path, is not labelled with
# Java's licence or version, and (under BuildKit) never pulls the stage above; neither `make
# licence-check` nor a reader of the image's labels is told it carries a runtime it does not (the
# independent review of P7, item 9).
FROM python:3.12-slim AS runtime-included
COPY --from=java /opt/jre /opt/java
# ADR-147 Amendment 6: the runtime's NOTICE and source offer travel with it, beside the `legal` tree the
# copy above takes whole. Only in this stage: the build that omits Java carries no Java notice. The file
# lives in `notices/`, not under `services/`, because the builder copies the whole of `services/` and the final
# stage takes it on, which would carry anything under `services/` into the image that has no Java.
# `tests/test_conduit_image_java_notice.py` holds this line, that route, the notice and the labels it must match.
COPY notices/JAVA_NOTICE /opt/java/NOTICE
LABEL org.ospreyflow.runtime.java.included="included"
LABEL org.ospreyflow.runtime.java.licence="GPL-2.0-only WITH Classpath-exception-2.0"
LABEL org.ospreyflow.runtime.java.version="21.0.13+9"
# On the path the Conduit's `shutil.which("java")` reads (`map_admin.MapAdmin.basemap`).
ENV PATH="/opt/java/bin:${PATH}" \
    JAVA_HOME="/opt/java"

FROM python:3.12-slim AS runtime-omitted
LABEL org.ospreyflow.runtime.java.included="omitted"

FROM runtime-${CONDUIT_JAVA}

# Base-image OS packages lag the upstream image's own last-published point
# release; picking up current Debian security patches at build time is
# what keeps `trivy image` (below) a real gate rather than permanently red
# on packages this service does not touch. In the final stage
# (`tests/test_images_built_fresh.py`), before the code's layers, so a code
# change does not repeat it.
# The day's stamp (`harness/upgrade_stamp.py`): every build passes today's date, so this upgrade's
# layer is made again each day and a builder's cached copy cannot keep the distribution's old fixes.
ARG OSPREY_UPGRADE_STAMP=
# Debian over HTTPS, and a failed fetch is an error (release gate B3b, 4 December 2026): `apt-get
# update` only warns when it cannot reach an index, so on a builder that refuses outbound HTTP every
# upgrade below ran on the image's old lists and upgraded nothing, in silence.
RUN echo "distribution fixes as of ${OSPREY_UPGRADE_STAMP:-an unstamped build}" \
    && sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources \
    && apt-get update --error-on=any && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*

# No `git`: publishing commits a recipe in-process with dulwich (Apache-2.0), so nothing this image
# carries execs the binary, which is GPL-2.0-only (the owner's ruling of 9 November 2026; ADR-140
# Amendment 17). `tests/test_connectors_are_carried_into_the_image.py` fails if `git` is installed
# again, and `make licence-check` names it as an offender.

RUN useradd --create-home --uid 10001 osprey
WORKDIR /app
COPY --from=builder /app/.venv ./.venv
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/services ./services
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/connectors ./connectors
COPY --from=builder /app/recipes ./recipes

ENV PATH="/app/.venv/bin:${PATH}" \
    PYTHONPATH="/app:/app/packages" \
    PYTHONUNBUFFERED=1 \
    HOME="/app"

# `analytics_duckdb/schema.py`'s `load_extension("spatial")` (Phase 5a,
# polygon geometry storage) must never touch the network at runtime — this
# platform's tier 1 default and CI both assume no network access once a
# deployment is up (`00_ARCHITECTURE.md` §1.2, `07_BUILD_PLAN.md` standing
# rule 3). Installing it here, at build time, populates DuckDB's own
# extension cache under `$HOME/.duckdb` so the runtime `load_extension`
# call only ever reads a local file — it never re-installs.
# **Over HTTPS only** (DUCK1): this must build where outbound port 80 is
# closed, and DuckDB's default repository is plain HTTP. The same function
# the runtime calls fetches it (`schema.py` says why DuckDB's own installer
# cannot) and loads it, so a bad download or signature fails the build.
RUN /app/.venv/bin/python -c "import duckdb; from adapters.analytics_duckdb.schema import load_spatial_extension; load_spatial_extension(duckdb.connect())" \
    && chown -R osprey:osprey /app

# The deployment's data root, created here and owned by the runtime user.
# Docker initialises a named volume from the image's own contents at the
# mount point: if the directory does not exist in the image, the volume is
# created root-owned and this non-root process cannot write its analytics
# DuckDB file into it. Creating it with the right owner is what makes
# `osprey-data` usable rather than merely mounted.
RUN mkdir -p /var/lib/osprey/data && chown -R osprey:osprey /var/lib/osprey
# ADR-135 Amendment 2 decision 2: the models file's folder. A named volume takes this folder's
# owner and mode on first mount, so the Conduit's user can write it on any host.
RUN mkdir -p /run/osprey/model-settings && chown osprey:osprey /run/osprey/model-settings \
    && chmod 700 /run/osprey/model-settings
# ADR-147 decision 1: the maps file's and the map key file's folder, made the same way.
RUN mkdir -p /run/osprey/map-settings && chown osprey:osprey /run/osprey/map-settings \
    && chmod 700 /run/osprey/map-settings
# ADR-152 Amendment 6 point 3: the appearance file's folder, the same way, for its own volume.
RUN mkdir -p /run/osprey/appearance-settings && chown osprey:osprey /run/osprey/appearance-settings \
    && chmod 700 /run/osprey/appearance-settings

# ADR-145 Amendment 10: the guides Home links, served by `GET /v1/guides/{guide}` (`guides.py`) to
# whoever's rights open the guide's place: the deployment's own PDFs, the version this image was
# built with, and the manifest that records it. Not the architecture guide, which is not served.
# After the `chown -R` above, so the files are not written twice into the image's layers (about
# 12.6 MB, root-owned and 0444 whatever the checkout's modes, so the Conduit's user can always
# read them).
# `tests/services/api/test_guides.py` holds this line to the three files and the folder `guides.py`
# reads.
# The folder is made first (755): `COPY --chmod` gives a folder it creates the files' mode too, and a
# 0444 folder cannot be entered by the Conduit's user, so the route would answer 503 (found by the guides'
# image check on the test server, 12 November 2026: `ls: cannot access '/app/docs/pdf': Permission denied`).
RUN mkdir -p /app/docs/pdf
COPY --chmod=0444 docs/pdf/user-guide.pdf docs/pdf/developer-guide.pdf docs/pdf/administration-guide.pdf docs/pdf/manifest.json ./docs/pdf/

USER 10001:10001
EXPOSE 8000

# `GET /healthz` — `03_CONDUIT_MIDDLEWARE.md` §3.0, the owner's decision of
# 24 September 2026. Without a declared health check `docker compose up
# --wait` has nothing to wait on, which is what stopped the scripted deploy
# reaching its own exit criterion (ADR-049 Stage 2 §3).
#
# Liveness, not readiness: this asks whether the process is up, and it
# deliberately stays true when every store is down. `start-period` is
# generous because this process applies the graph schema at startup before
# it serves anything.
HEALTHCHECK --interval=10s --timeout=3s --start-period=60s --retries=6 \
    CMD ["/app/.venv/bin/python", "-c", \
         "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/healthz', timeout=2).status==200 else 1)"]

ENTRYPOINT ["uvicorn", "services.api.app:app", "--host", "0.0.0.0", "--port", "8000"]
