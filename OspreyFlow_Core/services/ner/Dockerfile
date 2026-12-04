# The fast recogniser (ADR-098 decision 2): Stanza's English named-entity recogniser on the CPU.
# The model is downloaded here, at build, so a deployment recognises without network access.
FROM python:3.12-slim

ENV PIP_NO_CACHE_DIR=1 PYTHONDONTWRITEBYTECODE=1 STANZA_RESOURCES_DIR=/models
WORKDIR /srv

# Debian's fixes that the base image does not carry yet, as every other image takes them (5 November:
# apt's CVE-2026-109518 stopped v0.4.11's release on this image alone).
# The day's stamp (`harness/upgrade_stamp.py`): every build passes today's date, so this upgrade's
# layer is made again each day and a builder's cached copy cannot keep the distribution's old fixes.
ARG OSPREY_UPGRADE_STAMP=
# Debian over HTTPS, and a failed fetch is an error (release gate B3b, 4 December 2026): `apt-get
# update` only warns when it cannot reach an index, so on a builder that refuses outbound HTTP every
# upgrade below ran on the image's old lists and upgraded nothing, in silence.
RUN echo "distribution fixes as of ${OSPREY_UPGRADE_STAMP:-an unstamped build}" \
    && sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources \
    && apt-get update --error-on=any && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*

# Every package pinned by hash, as Laurium's are (4 December 2026: with five pinned by name, a build took
# whatever PyPI held that day, and opentelemetry-api 1.46.0 turned every request into a 500).
# `requirements.txt` is compiled from `requirements.in` for 3.12 on manylinux_2_28, wheels only: the CPU
# build of torch from PyTorch's own index (2.6.0 or later for CVE-2025-32434), the rest from PyPI.
COPY services/ner/requirements.txt ./requirements.txt
RUN pip install --require-hashes --only-binary :all: --no-deps \
      --extra-index-url https://download.pytorch.org/whl/cpu -r requirements.txt \
 && pip check \
 && rm requirements.txt
# The licence register (`00_ARCHITECTURE.md` §7) for this image's own packages, which
# `make licence-check` does not see: `licence_gate.py` fails the build on any GPL licence and on any
# it cannot read. Stanza 1.11 and later require udtools (GPL-2.0-or-later); this found it. Its own tool
# is installed by hash too, and removed after the check.
COPY services/ner/licence_gate.py services/ner/licence-gate.txt ./
RUN pip install --require-hashes --only-binary :all: --no-deps -r licence-gate.txt \
 && python licence_gate.py \
 && pip uninstall -y pip-licenses prettytable wcwidth \
 && rm licence_gate.py licence-gate.txt
RUN python -c "import stanza; stanza.download('en', processors='tokenize,ner', model_dir='/models')"
# The models are loaded with pickle, so a poisoned one runs code (CVE-2026-54499, which Stanza 1.12.2
# fixes but which needs the GPL udtools; ADR-098 Amendment 5): every file downloaded must be the one
# pinned here, and nothing else may be there. Re-pin only from a build whose files were checked.
COPY services/ner/models.sha256 /tmp/models.sha256
RUN cd /models \
 && sha256sum -c --strict /tmp/models.sha256 \
 && test "$(find . -type f | wc -l)" -eq "$(wc -l < /tmp/models.sha256)" \
 && rm /tmp/models.sha256

COPY services/ner/app.py ./app.py
RUN useradd --create-home --uid 10001 ner && chown -R ner /models /srv
USER 10001:10001
EXPOSE 8000
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
