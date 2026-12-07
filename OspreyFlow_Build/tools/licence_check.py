"""`make licence-check` — enforces the allowlist in `spec/00_ARCHITECTURE.md` §7.

Runs `pip-licenses` against a Python environment and fails, naming every
offending package, if any reported licence is not on the allowlist. Exit 1 on
any offender, 0 otherwise.

**A licence is read as an expression** (the review of 18 October 2026). A package's licences are
one expression — pip-licenses joins them with "; ", SPDX writes `AND`, `OR` and parentheses — and
the expression passes only as a whole: under OR one allowed alternative is enough, under AND (and
`;` and `,`) every term must be allowed. Each term is matched by whole words. GPL and AGPL are
never allowed. LGPL is not on the allowlist (`00_ARCHITECTURE.md` §7: linkage cannot be seen in
metadata), so an LGPL term passes only for a package named in `RECORDED_LGPL_EXCEPTIONS`, each one
assessed in §7. Before this, any text containing "lgpl" passed — `"AGPL-3.0 AND LGPL-2.1"` with
it — every LGPL package passed, and "limited" counted as MIT.

Also allows PSF-2.0 (Python Software Foundation Licence 2.0), which is not
itemised in `00_ARCHITECTURE.md` §7 but is OSI-approved and permissive, and is
an unavoidable transitive licence of `typing_extensions`. Noted rather than
silently absorbed: flag to the spec owner as a missing allowlist entry.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

from tools.layout import CORE
from tools.layout import REPO as REPO_ROOT

# `make licence-check` runs this file as a plain script (`$(PY) tools/licence_check.py`, no
# `-m`, no `PYTHONPATH`), which puts only `scripts/`'s own directory on `sys.path`, not the
# repository root — the same problem `tools/product_tree_link_check.py` already solved for
# importing a sibling `scripts.*` module, and the identical fix, not a second one.

sys.path.insert(0, str(CORE))

from internal_demos.registry import ALL as REGISTRY  # noqa: E402
from scripts.demo_registry import DemoManifest  # noqa: E402

from tools.packaging_gate import check_license_and_notice  # noqa: E402

ALLOWED_MARKERS = (
    "mit",
    "apache",
    "bsd",
    "isc",
    "mozilla public license",
    "mpl-2.0",
    "sil open font",
    "open font license",
    # `00_ARCHITECTURE.md` §7 allows SIL-OFL-1.1 and Python-2.0 outright, and the Node half of this gate
    # already read both spellings; this half read neither (DC1a, 20 November 2026; PL11 adds them).
    "ofl-1.1",
    "psf-2.0",
    "python-2.0",
    "python software foundation",
    "unlicense",
    "cc0",
    "cc-by-3.0",
    "cc-by-4.0",
    # Added 19 October 2026, the owner's choice (§7): permissive, transitive only.
    "0bsd",
    "zlib",
    "cnri-python",
    "bsl-1.0",
    "boost software license",
)

#: `00_ARCHITECTURE.md` §7's recorded LGPL exceptions: package name -> where it was assessed. An
#: exception admits the package's LGPL and nothing else it declares.
RECORDED_LGPL_EXCEPTIONS: dict[str, str] = {
    "deepparse": "ADR-108, 10 October 2026: imported unmodified as a separate installed package",
    "psycopg2-binary": "ADR-111 Amendment 2, 11 October 2026: Superset's driver, its image only",
    # deepparse's own dependencies, under its exception on the same terms (the owner, 19 October).
    "gensim": "deepparse's dependency, under its exception (19 October 2026)",
    "poutyne": "deepparse's dependency, under its exception (19 October 2026)",
}


#: `00_ARCHITECTURE.md` §7's recorded licence evidence (ADR-135 Amendment 6 decision 7; the owner's
#: ruling 2 of 11 November 2026 on P12's licence check): a package whose licence is MIT on the
#: evidence of its own licence file, which its metadata does not say in a form this gate reads.
#: (normalised name, version) -> the evidence. An entry admits that package at that version, whatever
#: unreadable text it declares, and nothing else: another version is judged afresh, and a declared
#: GPL still fails. Laurium's packages are installed only in Laurium's own image
#: (`services/laurium/licence_gate.py` carries a copy, held to this one by
#: `tests/services/laurium/test_licence_gate.py`).
RECORDED_LICENCE_EVIDENCE: dict[tuple[str, str], str] = {
    ("laurium", "0.6.0"): "MIT, 'Copyright (c) 2025 Ministry of Justice', in its LICENSE file and "
    "the wheel's License-File; no licence in its metadata (P12's licence check, 11 November 2026)",
    ("arrow-pd-parser", "2.2.0"): "MIT, Ministry of Justice, in LICENCE.md inside the wheel; no "
    "licence in its metadata (P12's licence check, 11 November 2026)",
    ("tiktoken", "0.14.0"): "MIT, its full text in the License field, which this gate's expression "
    "parser refuses (P12's licence check, 11 November 2026)",
}


def _normalised(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def recorded(package: dict[str, str]) -> bool:
    """A package admitted by its recorded evidence: its name and version an entry's, and what it
    declares is what the evidence was for, nothing readable (`UNKNOWN`) or MIT's own text, with no
    GPL or LGPL term in it."""
    key = (_normalised(package.get("Name", "")), package.get("Version", ""))
    declared = package.get("License", "").strip().lower()
    return (
        key in RECORDED_LICENCE_EVIDENCE
        and (declared in ("", "unknown") or bool(_word("mit").search(declared)))
        and not _GPL.search(declared)
        and not _LGPL.search(declared)
    )


#: Recorded declared texts (R106 and R119, the owner, 6 December 2026): a package whose metadata
#: declares its licences in a text this gate's parser does not read, read by hand at its pin and
#: ruled on. (normalised name, version) -> (the declared text exactly, the ruling and the register
#: row). An entry admits that package, at that version, declaring exactly that text, and nothing
#: else; a GPL or LGPL term is never admitted by it (`test_recorded_declared_text.py`).
RECORDED_DECLARED_TEXTS: dict[tuple[str, str], tuple[str, str]] = {
    ("pypdfium2", "5.15.2"): (
        "BSD-3-Clause, Apache-2.0, dependency licenses",
        (
            "R106 and R119: its own code BSD-3-Clause or Apache-2.0; the libraries libpdfium.so "
            "carries listed in the licence register's row P3, FreeType's FTL and libjpeg-turbo's IJG "
            "among them"
        ),
    ),
}


def declared_as_recorded(package: dict[str, str]) -> bool:
    """A package admitted by its recorded declared text: its name and version an entry's, and what
    it declares exactly the text the entry was read for, with no GPL or LGPL term in it. A package
    declaring any other text fails the exact match first; the GPL and LGPL clauses refuse the one
    case the match cannot, an entry whose own recorded text carries such a term."""
    key = (_normalised(package.get("Name", "")), package.get("Version", ""))
    entry = RECORDED_DECLARED_TEXTS.get(key)
    declared = package.get("License", "").strip()
    return (
        entry is not None
        and declared == entry[0]
        and not _GPL.search(declared.lower())
        and not _LGPL.search(declared.lower())
    )


#: ADR-114 Amendment 1 decision 5: a share-alike data licence is acceptable only for a pack
#: whose data is downloaded, never bundled, so the obligation never attaches to an artefact.
DOWNLOAD_ONLY_DATA_LICENCES = ("CC-BY-SA-4.0",)

#: ADR-114 Amendment 23 point 7: data with no stated licence that each user downloads from its
#: source and accepts on their own machine. One entry, by its id and its declared licence exactly,
#: so a change to either fails the gate again; not a rule for unlicensed data in general.
USER_OBTAINED_UNLICENSED = {
    "enron": 'None stated (CMU: "a resource for researchers"); real personal data',
}


_OPERATOR = re.compile(r"(\(|\)|;|,|\band\b|\bor\b)")
_LGPL = re.compile(r"(?<![a-z])lgpl|lesser general public|library general public")
_GPL = re.compile(r"(?<![a-z])a?gpl|general public licen[cs]e|affero")


def _word(marker: str) -> re.Pattern[str]:
    return re.compile(r"(?<![a-z0-9])" + re.escape(marker) + r"(?![a-z0-9])")


_MARKERS = tuple(_word(m) for m in ALLOWED_MARKERS)


def _term_allowed(term: str, package: str | None) -> bool:
    if _LGPL.search(term):
        return package is not None and package.lower() in RECORDED_LGPL_EXCEPTIONS
    if _GPL.search(term):
        return False
    return any(marker.search(term) for marker in _MARKERS)


def _tokens(text: str) -> list[str]:
    text = text.lower().replace("library or lesser", "lesser")
    # A parenthesised aside with no operator in it ("(LGPLv3)", "(MPL 2.0)") is part of the
    # licence's name, not a group.
    text = re.sub(
        r"\(([^()]*)\)",
        lambda m: m.group(0) if _OPERATOR.search(m.group(1)) else f" {m.group(1)} ",
        text,
    )
    return [t.strip() for t in _OPERATOR.split(text) if t.strip()]


def is_allowed(license_text: str, package: str | None = None) -> bool:
    """The whole expression allowed (module docstring); `package` names the LGPL exception, if
    any. Anything that does not parse is refused."""
    tokens = _tokens(license_text)
    position = 0

    def peek() -> str | None:
        return tokens[position] if position < len(tokens) else None

    def take() -> str:
        nonlocal position
        position += 1
        return tokens[position - 1]

    def either() -> bool:
        result = both()
        while peek() == "or":
            take()
            result = both() or result
        return result

    def both() -> bool:
        result = atom()
        while peek() in ("and", ";", ","):
            take()
            result = atom() and result
        return result

    def atom() -> bool:
        token = peek()
        if token is None or token in ("and", "or", ";", ",", ")"):
            raise ValueError("expected a licence")
        take()
        if token == "(":
            result = either()
            if peek() != ")":
                raise ValueError("unbalanced parenthesis")
            take()
            return result
        return _term_allowed(token, package)

    try:
        result = either()
    except ValueError:
        return False
    return result and position == len(tokens)


#: `00_ARCHITECTURE.md` §7's recorded Classpath exceptions: a runtime carried in an image, by the
#: name its Dockerfile's label gives it -> where it was assessed. An exception admits exactly
#: `GPL-2.0(-only) WITH Classpath-exception-2.0` for that runtime, and nothing else.
RECORDED_CLASSPATH_EXCEPTIONS: dict[str, str] = {
    "java": "ADR-147 Amendment 2, the owner's ruling 1 of 9 November 2026: Temurin 21, jlinked, "
    "in the Conduit's image",
}

_CLASSPATH = re.compile(r"^gpl-2\.0(-only)?\s+with\s+classpath-exception-2\.0$")
#: A runtime an image declares: `org.ospreyflow.runtime.<name>.licence` on any `LABEL`, however it
#: is quoted or laid out (several labels on one line, continued lines, the legacy `LABEL key value`).
_RUNTIME_KEY = re.compile(r"^org\.ospreyflow\.runtime\.([a-z0-9-]+)\.licence$")
#: A Java runtime in an image, however it got there: a JDK or JRE stage, a jlinked runtime, a
#: runtime copied to `/opt/java`, or a distribution's package (`apt-get install openjdk-21-jre`,
#: `default-jre`, `apk add openjdk21`).
_JAVA_IN_IMAGE = re.compile(
    r"^FROM\s+\S*(temurin|openjdk|jdk|jre|corretto|zulu)\S*"
    r"|\bjlink\b|/opt/java"
    r"|\b(openjdk-?\d+(-jre|-jdk)?(-headless)?|default-(jre|jdk)(-headless)?)\b",
    re.M | re.I,
)
#: `git` in an image: a distribution's package (`git`, `git-core`, `git-lfs`, which brings `git`), or
#: its binary copied in from another stage. GPL-2.0, so it is declared like a runtime. A base image
#: that already carries it is beyond what a Dockerfile's text can show.
_GIT_IN_IMAGE = re.compile(
    r"\b(apt-get|apt|dnf|yum|microdnf)\b[^\n]*\binstall\b[^\n]*\bgit(-lfs|-core)?(?![\w-])"
    r"|\bapk\s+add\b[^\n]*\bgit(-lfs|-core)?(?![\w-])"
    r"|^COPY\b[^\n]*\s/usr/(local/)?bin/git(\s|$)",
    re.I | re.M,
)
#: Runtimes an image carries under a licence the register does not pass, put to the owner, and
#: either awaiting a ruling or, once ruled, awaiting the carry that removes them: named on every run
#: with the ruling and its carry (never passed silently), not failed. The register is the owner's.
#: Each entry is pinned: this runtime, in this Dockerfile, under exactly this licence; anything else
#: (another image, another licence) is an offender as usual.
AWAITING_OWNER: dict[tuple[str, str, str], str] = {
    # Empty: the Conduit's `git`, the one entry, left its image when publishing moved to dulwich
    # (the owner's ruling of 9 November 2026; ADR-140 Amendment 17, studio-b's L1.7a).
}


def _instructions(text: str) -> list[str]:
    """A Dockerfile's instructions, each whole: continued lines joined, comments left out."""
    joined = re.sub(r"\\\r?\n", " ", text)
    return [
        line.strip()
        for line in joined.splitlines()
        if line.strip() and not line.lstrip().startswith("#")
    ]


def label_pairs(text: str) -> list[tuple[str, str]]:
    """Every `key`/`value` a Dockerfile's `LABEL`s set, however each is written (quoted or not,
    several to a line, continued lines, or the legacy `LABEL key value`), in order."""
    import shlex

    found: list[tuple[str, str]] = []
    for instruction in _instructions(text):
        word, _, rest = instruction.partition(" ")
        if word.upper() != "LABEL":
            continue
        try:
            tokens = shlex.split(rest)
        except ValueError:
            tokens = rest.split()
        pairs = [t.split("=", 1) for t in tokens if "=" in t]
        if not pairs and len(tokens) >= 2:  # the legacy form, `LABEL key value`
            pairs = [[tokens[0], " ".join(tokens[1:])]]
        found.extend((key.strip(), value.strip()) for key, value in pairs)
    return found


def declared_runtimes(text: str) -> dict[str, str]:
    """Every `org.ospreyflow.runtime.<name>.licence` a Dockerfile's `LABEL`s declare."""
    found: dict[str, str] = {}
    for key, value in label_pairs(text):
        named = _RUNTIME_KEY.match(key)
        if named:
            found[named.group(1)] = value
    return found


def find_runtimes_awaiting_owner(
    dockerfiles: dict[str, str] | None = None,
) -> list[tuple[str, str, str]]:
    """`(dockerfile, runtime, licence)` for each declared runtime the register does not pass that
    is put to the owner (`AWAITING_OWNER`): said on every run, so never passed silently."""
    return [
        (name, runtime, licence)
        for name, text in (_dockerfiles() if dockerfiles is None else dockerfiles).items()
        for runtime, licence in declared_runtimes(text).items()
        if (name, runtime, licence) in AWAITING_OWNER and not runtime_allowed(licence, runtime)
    ]


def runtime_allowed(licence: str, runtime: str) -> bool:
    """A runtime's licence: the allowlist's, or the Classpath exception for a recorded runtime."""
    if _CLASSPATH.match(" ".join(licence.lower().split())):
        return runtime in RECORDED_CLASSPATH_EXCEPTIONS
    return is_allowed(licence)


def _dockerfiles(root: Path = CORE) -> dict[str, str]:
    return {
        str(path.relative_to(root)): path.read_text(encoding="utf-8")
        for path in sorted(root.rglob("Dockerfile*"))
        if not {"node_modules", ".venv"} & set(path.parts)
    }


def find_runtime_offenders(
    dockerfiles: dict[str, str] | None = None,
) -> list[tuple[str, str, str]]:
    """The image leg (ADR-147 Amendment 2): `(dockerfile, runtime, licence)` for every runtime an
    image declares whose licence is not allowed, and for a Java runtime an image carries without
    declaring it (`undeclared`). Neither pip-licenses nor license-checker sees a runtime copied
    into an image, so the image says what it carries, and this reads it."""
    offenders: list[tuple[str, str, str]] = []
    for name, text in (_dockerfiles() if dockerfiles is None else dockerfiles).items():
        declared = declared_runtimes(text)
        instructions = "\n".join(_instructions(text))
        offenders += [
            (name, runtime, licence)
            for runtime, licence in declared.items()
            if not runtime_allowed(licence, runtime)
            and (name, runtime, licence) not in AWAITING_OWNER
        ]
        if _JAVA_IN_IMAGE.search(instructions) and "java" not in declared:
            offenders.append((name, "java", "undeclared"))
        if _GIT_IN_IMAGE.search(instructions) and "git" not in declared:
            offenders.append((name, "git", "undeclared"))
    return offenders


def run_pip_licenses(extra_pythonpath: str | None) -> list[dict[str, str]]:
    env = os.environ.copy()
    if extra_pythonpath:
        env["PYTHONPATH"] = extra_pythonpath + os.pathsep + env.get("PYTHONPATH", "")
    result = subprocess.run(
        [sys.executable, "-m", "piplicenses", "--format=json"],
        capture_output=True,
        text=True,
        check=True,
        env=env,
    )
    return json.loads(result.stdout)


def find_offenders(packages: list[dict[str, str]]) -> list[dict[str, str]]:
    return [
        p
        for p in packages
        if not is_allowed(p["License"], package=p.get("Name"))
        and not recorded(p)
        and not declared_as_recorded(p)
    ]


def find_own_licence_violations(repo_root: Path = REPO_ROOT) -> list[str]:
    """The third `licence-check` leg — round 14a's own close-step addition, `process/
    07_BUILD_PLAN.md`'s Trigger A entry: the two legs above check third-party *dependency*
    licence metadata; nothing checked this project's own `LICENSE`/`NOTICE`. Reuses
    `packaging_gate.check_license_and_notice` (already built and unit-tested against fabricated
    text for a bundle's own copy) against the repository's real root files, rather than a second
    implementation of the same comparison. `repo_root` is a parameter, not always `REPO_ROOT`, so
    this test's own red-first case can point it at a planted, temporary copy instead of editing
    this repository's real `LICENSE`."""
    license_path = repo_root / "LICENSE"
    notice_path = repo_root / "NOTICE"
    return check_license_and_notice(
        license_path.read_text(encoding="utf-8") if license_path.is_file() else None,
        notice_path.read_text(encoding="utf-8") if notice_path.is_file() else None,
    )


def find_data_licence_offenders(
    registry: tuple[DemoManifest, ...] = REGISTRY,
) -> list[tuple[str, str]]:
    """`06_DECISIONS.md` ADR-035 §C7: "Neither leg inspects a data file's own embedded or
    accompanying licence... This is the fourth recorded instance of a gate verifying less than its
    name implies." Extends `make licence-check` to the one class of licence neither `pip-licenses`
    nor `license-checker` can see — a data file's own declared licence, checked against the
    identical allowlist `is_allowed` already applies to package metadata, on the reasoning that a
    licence family this codebase already accepts for code (Apache/MIT/BSD/etc.) is the same family
    it should accept for data with no further review, and anything else — a share-alike obligation
    like CDLA-Sharing-1.0 (§C6's own named case) above all — needs a human decision, not a silent
    pass.

    `None` (the generated demos — ADR-035 §C3/§C5) means no third-party data licence is declared
    and there is nothing to check. ADR-114 Amendment 1 decision 5 adds one exception: a licence in
    `DOWNLOAD_ONLY_DATA_LICENCES` is fine when the manifest's `delivery` is exactly `"download"`;
    Amendment 23 point 7 adds the one entry in `USER_OBTAINED_UNLICENSED`, on the same condition.
    This function returns `(demo_id, licence)` for an entry that declares a licence which is
    neither allowed nor a download-only licence on a download pack.
    """
    return [
        (manifest.id, manifest.data_licence)
        for manifest in registry
        if manifest.data_licence
        and not is_allowed(manifest.data_licence)
        and not (
            manifest.data_licence in DOWNLOAD_ONLY_DATA_LICENCES
            and manifest.delivery == "download"
        )
        and not (
            USER_OBTAINED_UNLICENSED.get(manifest.id) == manifest.data_licence
            and manifest.delivery == "download"
        )
    ]


def find_register_offenders() -> list[str]:
    """The register leg (PL11, the owner's rulings of 21 November 2026): the weights, map data, font
    families and base images the code names, held to `spec/LICENCE_REGISTER.yaml`, which none of the
    legs above can see (they read packages' declared licences). Everything it fails on is in
    `tools/licence_register.py`'s docstring; an `unconfirmed` row and a name held for the owner do not
    fail it (`main` says them on every run, and the release check refuses them)."""
    from tools import licence_register

    return licence_register.find_register_violations(
        licence_register.load_register(),
        licence_register.named_by_code(licence_register.read_sources()),
    )


def register_not_yet_settled() -> list[str]:
    """Each unconfirmed row and held name, one line each: said on every run, never passed silently."""
    from tools import licence_register

    refusal = licence_register.release_refusal()
    return refusal.splitlines()[1:] if refusal else []


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--extra-pythonpath",
        default=None,
        help="Prepended to PYTHONPATH before running pip-licenses — used to point at a fixture.",
    )
    args = parser.parse_args()

    packages = run_pip_licenses(args.extra_pythonpath)
    offenders = find_offenders(packages)
    for offender in offenders:
        print(
            f"licence-check: {offender['Name']} {offender['Version']} — "
            f"{offender['License']!r} is not on the spec/00_ARCHITECTURE.md §7 allowlist",
            file=sys.stderr,
        )

    data_offenders = find_data_licence_offenders()
    for demo_id, licence in data_offenders:
        print(
            f"licence-check: demo {demo_id!r}'s own data licence {licence!r} is not on the "
            "spec/00_ARCHITECTURE.md §7 allowlist (06_DECISIONS.md ADR-035 §C7)",
            file=sys.stderr,
        )

    own_violations = find_own_licence_violations()
    for violation in own_violations:
        print(
            f"licence-check: this project's own {violation} (06_DECISIONS.md ADR-034 §B2/§B6)",
            file=sys.stderr,
        )

    runtime_offenders = find_runtime_offenders()
    for dockerfile, runtime, licence in runtime_offenders:
        print(
            f"licence-check: {dockerfile} carries the runtime {runtime!r} under {licence!r}, which "
            "is not on the spec/00_ARCHITECTURE.md §7 allowlist nor a recorded exception",
            file=sys.stderr,
        )

    awaiting = find_runtimes_awaiting_owner()
    for dockerfile, runtime, licence in awaiting:
        print(
            f"licence-check: NOT YET PASSED: {dockerfile} carries {runtime!r} under {licence!r}, "
            f"not on the allowlist ({AWAITING_OWNER[(dockerfile, runtime, licence)]})",
            file=sys.stderr,
        )

    register_offenders = find_register_offenders()
    for violation in register_offenders:
        print(
            f"licence-check: the licence register (spec/LICENCE_REGISTER.yaml): {violation}",
            file=sys.stderr,
        )
    said = register_not_yet_settled()
    # ADR-154 (review2's S1): an allow-list refusal is against the rule, not unsettled. It is said as
    # one, naming the gate that fails on it; only what is not read yet is "not yet settled".
    refused = [line for line in said if line.strip().startswith("model allow list, refused")]
    unsettled = [line for line in said if line not in refused]
    for line in refused:
        print(
            "licence-check: MODEL ALLOW LIST REFUSES (ADR-154; the model-allow-check job fails on it, "
            f"and a release refuses it): {line.strip()}",
            file=sys.stderr,
        )
    for line in unsettled:
        print(f"licence-check: NOT YET SETTLED (a release refuses it): {line.strip()}", file=sys.stderr)

    if offenders or data_offenders or own_violations or runtime_offenders or register_offenders:
        return 1
    print(
        f"licence-check: {len(packages)} packages, all allowed "
        f"({len(awaiting)} image runtime(s) not yet passed, named above) "
        f"({len(REGISTRY)} demo data licence(s) checked, all allowed or undeclared); "
        "this project's own LICENSE/NOTICE present and correct; "
        f"the licence register agrees with the code ({len(unsettled)} row(s) or name(s) not yet settled, "
        f"named above; {len(refused)} model(s) the allow list refuses, named above)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
