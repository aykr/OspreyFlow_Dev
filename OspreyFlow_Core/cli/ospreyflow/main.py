"""The `ospreyflow` command (`06_DECISIONS.md` ADR-114 Amendment 3, stage B2b).

A small command over the harness: it decides nothing about what a deployment is. Rendering,
preflight, build, up and verify stay in `harness.apply`; this runs them inside the checkout's own
environment, drives `docker compose` against the rendered deployment, and says what happened in
words. Every outside dependency (the runner, the machine probes, the prompt, the browser) is
injectable, which is how the tests drive it without Docker.
"""

from __future__ import annotations

import argparse
import dataclasses
import getpass
import importlib.util
import json
import os
import re
import subprocess
import sys
import time
import webbrowser
from collections.abc import Callable, Mapping, Sequence
from pathlib import Path
from typing import Any

import yaml

from . import conduit_client, demo, local_models, starters
from . import deployments as named
from . import grading as grading_verb
from . import images as image_verbs
from . import maps as map_verbs
from . import models as engine_keys
from .answers import (
    MODES,
    ORGANISATION_SECRET_VARIABLE,
    Answers,
    AnswersRefused,
    load_answers,
    osprey_config,
)
from .cloud import build_enterprise, build_small
from .doctor import (
    TRUST_EMAIL_FIX,
    TRUST_EMAIL_SAYS,
    Check,
    GpuPlan,
    Probes,
    ServerPlan,
    SystemProbes,
    backups_checks,
    deployment_name_of,
    format_check,
    gpu_checks,
    gpu_plan,
    joins_by_email,
    retired_model_checks,
    run_doctor,
)
from .home import (
    CommandRefused,
    deployment_dir,
    find_product,
    public_origin,
    python_for,
    read_config,
    read_recorded_home,
)
from .run import (
    Capture,
    Redactor,
    Runner,
    StepFailed,
    SubprocessRunner,
    compose,
    locked_out,
    subprocess_capture,
    unset_required,
)
from .run import (
    project as compose_env_project,
)

VERBS = (
    "doctor", "install", "start", "stop", "status", "open", "logs", "demo", "backup", "restore",
    "update", "uninstall", "repair-sign-in", "switch", "models", "apply", "deployments",
    "starters", "map", "grading", "release", "run", "images", "appearance",
)  # fmt: skip
_NOT_INSTALLED = "Nothing is installed here yet — run ospreyflow install."

Ask = Callable[[str, str], str]
#: A prompt whose answer is not shown as it is typed (a model provider's key, ADR-135).
AskSecret = Callable[[str], str]


def _ask(prompt: str, default: str = "") -> str:
    reply = input(f"{prompt} [{default}] " if default else f"{prompt} ").strip()
    return reply or default


def _yes(reply: str) -> bool:
    return reply.strip().lower() in ("y", "yes")


class _Context:
    """What a verb needs, resolved once."""

    def __init__(
        self,
        product: Path,
        env: Mapping[str, str],
        run: Runner,
        capture: Capture,
        probes: Probes,
        ask: Ask,
        open_url: Callable[[str], object],
        ask_secret: AskSecret = getpass.getpass,
        target: named.Target | None = None,
    ) -> None:
        #: ADR-138: the deployment the verb acts on — `default` (the checkout's) or one by name.
        self.target = target or named.default_target(product)
        #: `install --quiet`: no stage lines, and `harness.apply` is not asked for progress.
        self.quiet = False
        #: What a stage's time is read from; a test sets it so a timing is exact.
        self.clock: Callable[[], float] = time.monotonic
        #: A new deployment's address and graph-store port, chosen before anything is written.
        self.named_install: tuple[str, int] = ("", 0)
        self.ask_secret = ask_secret
        self.product = product
        self.env = env
        # Every step runs a module of the checkout (`harness.*`, `scripts.*`), which imports the
        # checkout's own packages (`schemas`, `ports`), as the Makefile's `PYTHONPATH=.:packages`
        # allowed. Found running `ospreyflow backup` for B2e: without it the first import failed.
        # Given to every step, so no verb can forget it.
        importable = {"PYTHONPATH": os.pathsep.join((str(product), str(product / "packages")))}

        def run_in_checkout(
            argv: Sequence[str], *, env: Mapping[str, str] | None = None, cwd: Path | None = None
        ) -> int:
            return run(argv, env={**importable, **(env or {})}, cwd=cwd)

        def capture_in_checkout(
            argv: Sequence[str], *, env: Mapping[str, str] | None = None, cwd: Path | None = None
        ) -> tuple[int, str]:
            return capture(argv, env={**importable, **(env or {})}, cwd=cwd)

        self.run: Runner = run_in_checkout
        self.capture: Capture = capture_in_checkout
        self.probes = probes
        self.ask = ask
        self.open_url = open_url
        self.python = python_for(product)

    @property
    def deployment(self) -> Path:
        return self.target.rendered if self.target.named else deployment_dir(self.product)

    @property
    def config_path(self) -> Path:
        """The target's `osprey.yaml`: the checkout's, or its own folder's (ADR-138)."""
        return self.target.config_path

    def origin(self) -> str:
        return self.target.origin() if self.target.named else public_origin(self.product)

    def named_args(self, out_flag: str = "--out-root") -> list[str]:
        """For a step of the checkout's own, the arguments that point it at a deployment kept by
        name: its `osprey.yaml` and the folder it is rendered under. None for `default`, so the
        checkout's deployment runs every step exactly as before."""
        if not self.target.named:
            return []
        return ["--config", str(self.config_path), out_flag, str(self.target.rendered.parent)]

    def named_env(self) -> dict[str, str]:
        """For a script that finds the deployment itself (`scripts.refresh`, the seeds)."""
        if not self.target.named:
            return {}
        return {"OSPREYFLOW_DEPLOYMENT_DIR": str(self.target.rendered)}

    def deployed(self) -> Path:
        directory = self.deployment
        if not (directory / "compose.yaml").is_file():
            raise CommandRefused(_NOT_INSTALLED)
        return directory

    def step(self, name: str, argv: Sequence[str], **kwargs: Any) -> None:
        code = self.run(list(argv), cwd=self.product, **kwargs)
        if code != 0:
            raise StepFailed(name, code)


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="ospreyflow",
        description="Install, run and look after an OspreyFlow deployment.",
    )
    verbs = parser.add_subparsers(dest="verb", required=True, metavar="VERB")
    # ADR-138 decision 2: every verb acts on one deployment, chosen by name.
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument(
        # SUPPRESS, so a nested parser (`demo add`) given no --name keeps the one given before it.
        "--name", dest="deployment_name", default=argparse.SUPPRESS,
        help="the deployment to act on: one installed with --name, or 'default' (the checkout's); "
        "default: the only one, or the one last used",
    )  # fmt: skip
    original = verbs.add_parser

    def add_parser(name: str, **kwargs: Any) -> argparse.ArgumentParser:
        return original(name, parents=[common], **kwargs)

    verbs.add_parser = add_parser  # type: ignore[method-assign]

    doctor = verbs.add_parser("doctor", help="check the machine's prerequisites")
    doctor.add_argument("--mode", choices=MODES, default="lite")
    doctor.add_argument("--cloud", choices=("aws", "azure"))
    doctor.add_argument(
        "--config", type=Path,
        help="small, on a server of your own: the answers file whose server: section to check",
    )  # fmt: skip

    install = verbs.add_parser("install", help="install a deployment")
    install.add_argument("--mode", choices=MODES)
    # ADR-138 decision 1: a theme and a domain, pre-filling the answers.
    install.add_argument(
        "--starter", metavar="THEME-DOMAIN", help="a starter (ospreyflow starters)"
    )
    install.add_argument(
        "--list-starters", action="store_true", help="list the starters; install nothing"
    )
    install.add_argument("--service-name", help="GOV.UK: the service's name, in the page title")
    install.add_argument("--organisation", help="GOV.UK: the organisation in its footer")
    install.add_argument("--phase", choices=starters.PHASES, help="GOV.UK: the phase banner")
    install.add_argument(
        "--address", help="with --name: the address it answers at (default "
        "https://<name>.localhost:<next free port>)",
    )  # fmt: skip
    install.add_argument("--config", type=Path, help="an answers file (install.yaml)")
    install.add_argument("--yes", action="store_true", help="ask nothing; take the defaults")
    install.add_argument("--force", action="store_true", help="replace a different osprey.yaml")
    install.add_argument("--no-demo-accounts", action="store_true")
    install.add_argument(
        "--quiet", action="store_true",
        help="show no progress: each step's output is kept and shown only if it fails (for scripts "
        "and CI). Without it, each stage is said as it starts and ends with the time it took, and "
        "Docker's build and start output is shown as it is made",
    )  # fmt: skip
    install.add_argument(
        "--chart-values", type=Path, action="append", default=[],
        help="enterprise: a site's own Helm values, applied over the rendered ones",
    )  # fmt: skip
    install.add_argument(
        "--build", action="store_true", help="build from this checkout even on a release tag"
    )
    install.add_argument(
        "--cloud", choices=("aws", "azure"),
        help="small or enterprise: build the server or cluster on this cloud with OpenTofu, from "
        "this machine",
    )  # fmt: skip
    install.add_argument(
        "--first-admin-code-file", type=Path,
        help="small, on the server: where the first boot collects the first administrator's code",
    )  # fmt: skip

    # ADR-137 decision 1: a changed osprey.yaml, applied to the deployment installed from it.
    verbs.add_parser(
        "apply",
        help="apply a changed osprey.yaml to the installed deployment: keep every secret, ask "
        "for a newly enabled provider's key, restart only what changed",
    )

    start = verbs.add_parser("start", help="bring the deployment up")
    start.add_argument("--build", action="store_true", help="rebuild from the checkout first")
    verbs.add_parser("stop", help="stop the deployment")
    # ADR-114 Amendment 22: what `make register-sign-in` did, as the operator's own verb.
    repair = verbs.add_parser(
        "repair-sign-in",
        help="register the sign-in again (its clients, roles and demo accounts); safe to repeat",
    )
    repair.add_argument(
        "--no-demo-accounts", action="store_true", help="for an install made without them"
    )
    verbs.add_parser("status", help="say each service's state")
    switch = verbs.add_parser(
        "switch",
        help="make this the deployment running: stop any other OspreyFlow deployment, then start "
        "and open this one",
    )
    switch.add_argument(
        "deployment", nargs="?", help="the deployment to switch to (as --name takes it)"
    )
    switch.add_argument(
        "--list",
        action="store_true",
        help="list this machine's OspreyFlow deployments; change nothing",
    )
    verbs.add_parser("open", help="open the Glass in the browser")
    verbs.add_parser(
        "deployments", help="list this machine's deployments: name, starter, address, state"
    )
    verbs.add_parser("starters", help="list the starters (a theme and a domain) an install offers")

    logs = verbs.add_parser("logs", help="show service logs")
    logs.add_argument("service", nargs="?")
    logs.add_argument("--follow", action="store_true")
    logs.add_argument("--tail", type=int, default=200)

    demo_verb = verbs.add_parser("demo", help="list or add demo packs")
    actions = demo_verb.add_subparsers(dest="action", required=True, metavar="ACTION")
    actions.add_parser("list", help="the demo packs", parents=[common])
    add = actions.add_parser("add", help="add a demo pack", parents=[common])
    add.add_argument("pack")
    add.add_argument("--file", type=Path, help="the downloaded file (PaySim, Enron, public)")
    add.add_argument(
        "--manifest",
        help="public: the dataset's manifest (a path, or a catalogue id such as vast-2012-mc2)",
    )
    add.add_argument(
        "--accept-real-data", action="store_true",
        help="enron, or a public dataset holding real personal data: accept, without being asked "
        "(a scripted run)",
    )  # fmt: skip

    verbs.add_parser("backup", help="back up every store (arguments go to harness.backup)")
    verbs.add_parser("restore", help="restore a backup (arguments go to harness.restore)")
    verbs.add_parser(
        "update", help="check for or move to a newer release (arguments go to harness.update)"
    )

    # ADR-135 decision 3: the model engines, and each provider's key, on a running deployment.
    models = verbs.add_parser(
        "models",
        help="list the model engines, each role's default and whether each key is present; set or "
        "remove a provider's key",
    )
    key_actions = models.add_subparsers(dest="action", metavar="ACTION")
    set_key = key_actions.add_parser(
        "key",
        help="set or rotate a provider's key (from OSPREY_MODEL_KEY_<NAME>, else asked for)",
        parents=[common],
    )
    set_key.add_argument("name", help="the provider, as osprey.yaml names it (gemini, openai, …)")
    remove = key_actions.add_parser("remove-key", help="remove a provider's key", parents=[common])
    remove.add_argument("name")
    # ADR-114 Amendment 51: a local model installed or removed, through apply's own path.
    add_local = key_actions.add_parser(
        "add",
        help="install a local model from the model catalogue for Ask (models.local), then apply",
        parents=[common],
    )
    add_local.add_argument(
        "name", help="the model, as the model catalogue names it"
    )
    remove_local = key_actions.add_parser(
        "remove",
        help="remove an installed local model (models.local), apply, and delete its weights",
        parents=[common],
    )
    remove_local.add_argument("name")

    # ADR-147 decision 6: the basemap providers and the local basemap, for headless use.
    maps = verbs.add_parser(
        "map", help="list the map providers, verify them, run the prefetch areas, build the basemap"
    )
    map_actions = maps.add_subparsers(dest="action", metavar="ACTION", required=True)
    map_actions.add_parser("list", help="each provider, its tier, its key's state and its state")
    map_actions.add_parser("verify", help="check attribution, and a tier-4 service's CRS and zooms")
    map_actions.add_parser("prefetch", help="fetch every prefetch area's tiles now")
    # WP part A, M1c: Admin › Maps' second routes, through the same code.
    map_key = map_actions.add_parser(
        "key", help="set or replace a tile server's key (from OSPREY_MAP_KEY, else asked for)"
    )
    map_key.add_argument("provider", help="the base map, as Admin › Maps' address names it")
    map_remove_key = map_actions.add_parser("remove-key", help="remove a tile server's key")
    map_remove_key.add_argument("provider")
    map_add = map_actions.add_parser(
        "add", help="add a base map from a tile file in the service's map folder, checked first"
    )
    map_add.add_argument("file", help="a tile file in the service's map folder")
    map_add.add_argument("--name", required=True, help="the name people see")
    map_add.add_argument("--credit", required=True, help="the credit shown on the map")
    map_add.add_argument("--licence", required=True, help="the licence's identifier")
    build = map_actions.add_parser("build", help="build the tier-1 basemap in the Conduit")
    build.add_argument("region", help="a named region (rutland, great-britain, …)")
    build.add_argument(
        "--unit",
        help="the unit the gazetteer's places are held by: one that holds a case or a dataset "
        "(default: the one the install recorded in osprey.yaml, deployment.map_unit)",
    )
    build.add_argument(
        "--planetiler-jar", type=Path, help="planetiler's release jar, copied into the tiles folder"
    )

    # ADR-152 Amendment 6 point 10: what Admin › Themes holds, and osprey.yaml back in charge.
    appearance = verbs.add_parser(
        "appearance", help="say which appearance is in force, or put osprey.yaml's back in force"
    )
    appearance_actions = appearance.add_subparsers(dest="action", metavar="ACTION", required=True)
    appearance_actions.add_parser(
        "show", help="what is in force, and whether Admin › Themes set it"
    )
    appearance_actions.add_parser(
        "reset", help="remove Admin › Themes' settings and logo, so osprey.yaml's are in force"
    )

    # ADR-148 decision 8: a cloud-platform render's images into the namespace's registry.
    image_verbs.add_parser(verbs)

    # ADR-143 decision 11 and Amendment 6: the grading scheme, the drawn items and the setting.
    grading = verbs.add_parser("grading", help="change the grading scheme of every drawn item")
    grading_actions = grading.add_subparsers(dest="action", metavar="ACTION", required=True)
    regrade = grading_actions.add_parser(
        "change", help="a dry run, then the change with its token: items and setting together"
    )
    regrade.add_argument("--to", required=True, help="5x5x5, 3x5x2, or a scheme file (.yaml)")
    regrade.add_argument("--mapping", required=True, type=Path, help="the old-to-new mapping")
    first = regrade.add_mutually_exclusive_group(required=True)
    first.add_argument("--dry-run", action="store_true", help="what it would change; no writes")
    first.add_argument("--confirm", help="the token the dry run of this mapping gave")
    regrade.add_argument(
        "--stop-api", action="store_true", help="stop the Conduit for the change, start it after"
    )

    # ADR-140 Amendment 9 decision 4: a dataset's release, as the Studio's Export and Import do.
    release = verbs.add_parser("release", help="export or import a dataset's release (YAML)")
    release_actions = release.add_subparsers(dest="action", metavar="ACTION", required=True)
    export = release_actions.add_parser("export", help="the dataset's release, into a new folder")
    export.add_argument("dataset", help="the dataset's id")
    export.add_argument("--name", required=True, help="the release's name (lower case, '-', '.')")
    export.add_argument("--release-version", required=True, help="the release's own version")
    export.add_argument("--out", required=True, type=Path, help="a new, empty folder")
    imported = release_actions.add_parser("import", help="a release's folder, as drafts")
    imported.add_argument("folder", type=Path, help="the folder an export made")
    imported.add_argument("--dataset", required=True, help="the receiving dataset's id")
    imported.add_argument("--dry-run", action="store_true", help="what it would write; no writes")
    imported.add_argument(
        "--replace-own-draft",
        type=int,
        metavar="VERSION",
        help="replace your own in-progress draft of the domain model, at the version the dry run "
        "names (never another person's)",
    )
    # ADR-141 decision 9: a run triggered by the deployment's service identity, as its owner.
    run_verb = verbs.add_parser("run", help="run a deployed pipeline, as its owner")
    run_verb.add_argument("dataset", help="the dataset's id")
    run_verb.add_argument("pipeline", help="the pipeline's id")
    run_verb.add_argument("--version", default="latest", help="a deployed version, or latest")
    run_verb.add_argument(
        "--external-run-id", required=True, help="the orchestrator's run id: a retry loads once"
    )
    run_verb.add_argument("--wait", action="store_true", help="wait for the run to finish")
    run_verb.add_argument("--fail-on", help="held, or rejections>N%%: exit 2 when met")

    uninstall = verbs.add_parser("uninstall", help="remove the deployment")
    uninstall.add_argument("--keep-data", action="store_true")
    uninstall.add_argument("--yes", action="store_true")
    return parser


# ---- verbs -------------------------------------------------------------------------------------


def _print_checks(checks: list[Check]) -> bool:
    for check in checks:
        print(format_check(check))
    return all(check.ok for check in checks)


def _doctor(args: argparse.Namespace, probes: Probes, product: Path, env: Mapping[str, str]) -> int:
    server = None
    base = _product_config(product)
    made: Mapping[str, Any] = base
    gpu = gpu_plan(base)
    if args.config is not None:
        raw = _file_or_default_answers(args)
        home = Path(env["HOME"]) if env.get("HOME") else None
        answers = load_answers(raw, packs=[str(p) for p in raw.get("demo_packs") or ()], home=home)
        server = server_plan(answers)
        gpu = _gpu_of(answers, base)
        # ADR-114 Amendment 37: the backups folder these answers name, before the install.
        made = osprey_config(answers, base)
    ok = _print_checks(
        run_doctor(
            args.mode, probes, product=product, cloud=args.cloud, server=server, gpu=gpu,
            # ADR-114 Amendment 33, "Step 33": the installed deployment's own setting, when the
            # answers are not given (their own setting is checked with the server's).
            joins_by_email=server is None and joins_by_email(base),
            # ADR-135 Amendment 2 decision 9: an installed deployment's model keys, as it says.
            model_states=getattr(probes, "model_key_states", lambda: None)(),
            # Review3's second S2: submitted items the Conduit could not read the markings of.
            submissions_waiting=getattr(probes, "submissions_waiting", lambda: None)(),
        )
        + _backups_checks(probes, product, made, env)
        + retired_model_checks(made)
    )  # fmt: skip
    return 0 if ok else 1


def _backups_checks(
    probes: Probes, product: Path, base: Mapping[str, object], env: Mapping[str, str]
) -> list[Check]:
    """ADR-114 Amendment 37 decisions 4 and 5, for the checkout's deployment and each one kept by
    name (ADR-138): sets left behind, and a backups folder a sync client copies."""
    deployments: list[tuple[str, Mapping[str, object]]] = []
    if base:
        deployments.append((deployment_name_of(base), base))
    unread: list[Check] = []
    for name in named.named(env):
        try:
            own = read_config(named.named_target(env, name).folder)
        except (OSError, yaml.YAMLError) as failed:
            unread.append(Check(
                "backups-unread", True,
                f"The deployment {name}'s osprey.yaml could not be read, so its backups were not "
                f"checked ({type(failed).__name__})",
                f"fix {named.named_target(env, name).folder / 'osprey.yaml'}", warn=True,
            ))  # fmt: skip
            continue
        deployments.append((deployment_name_of(own), own))
    home = Path(env["HOME"]) if env.get("HOME") else Path.home()
    return unread + backups_checks(probes, product, deployments, home=home)


def _product_config(product: Path) -> dict[str, object]:
    """The product's `osprey.yaml`, or nothing where there is none yet (`doctor` may come first)."""
    return read_config(product) if (product / "osprey.yaml").is_file() else {}


def _gpu_of(answers: Answers, base: Mapping[str, Any]) -> GpuPlan | None:
    """ADR-135 Amendment 1: what the `osprey.yaml` these answers make asks of the GPU."""
    return gpu_plan(osprey_config(answers, base))


def server_plan(answers: Answers) -> ServerPlan | None:
    """ADR-114 Amendment 33: what the server's own checks need from `server:`, or None."""
    if not answers.server:
        return None
    from urllib.parse import urlsplit

    origin = urlsplit(answers.server["public_origin"])
    tls = answers.server["tls"]
    return ServerPlan(
        host=origin.hostname or "",
        port=origin.port or 443,
        dashboards=answers.dashboards,
        certificate=tls["certificate"],
        key=tls["key"],
        ca=tls.get("ca"),
        redirect_http=bool(answers.server.get("redirect_http")),
        govuk=answers.appearance.get("brand") == "govuk",
        backups=str(answers.backups) if answers.backups is not None else None,
        organisation=dict(answers.organisation) or None,
        organisation_secret_given=bool(os.environ.get(ORGANISATION_SECRET_VARIABLE)),
    )


def _govuk_flags(args: argparse.Namespace) -> dict[str, str]:
    given = {
        "service_name": args.service_name,
        "organisation": args.organisation,
        "phase": args.phase,
    }
    return {k: v for k, v in given.items() if v}


def _prompted_answers(
    ctx: _Context,
    mode: str,
    packs: Sequence[str],
    starter: starters.Starter | None = None,
    flags: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    raw: dict[str, Any] = {"mode": mode}
    flags = dict(flags or {})
    if starter is not None:
        raw["starter"] = starter.name
        if starter.govuk:
            # ADR-138 decision 1: the GOV.UK theme asks for the service's name, organisation and
            # phase. The name offered names the whole service, never one case (step 9d finding 3).
            raw["appearance"] = {
                "service_name": flags.get("service_name")
                or ctx.ask("The service's name (page title)", starter.domain.service_name or ""),
                "organisation": flags.get("organisation")
                or ctx.ask("The organisation (GOV.UK footer)", ""),
                "phase": flags.get("phase")
                or ctx.ask("The phase (alpha, beta, live or none)", starters.DEFAULT_PHASE),
            }
    raw["components"] = {
        "dashboards": _yes(ctx.ask("Turn on dashboards (Superset and report sync)? [Y/n]", "y"))
    }
    if mode == "lite":
        raw["folders"] = {
            "ingest": ctx.ask("Folder the Ingest Studio lists", "~/OspreyFlow/ingest"),
            "tiles": ctx.ask("Folder for the basemap", "~/OspreyFlow/basemap"),
            # ADR-114 Amendment 37 decision 1: outside the checkout; each deployment's sets in
            # a subfolder of their own.
            "backups": ctx.ask("Folder for backups", "~/OspreyFlow/backups"),
        }
    else:
        raw["cloud"] = {
            "provider": ctx.ask("Cloud (aws or azure)", "aws"),
            "region": ctx.ask("Region", ""),
            "domain": ctx.ask("Domain name you control", ""),
        }
    offered_first = (
        ",".join(p for p in starter.domain.demo_packs if p in packs) if starter is not None else ""
    )
    chosen = [
        p.strip()
        for p in ctx.ask(
            f"Demo packs to load, separated by commas ({', '.join(packs)}); blank for none",
            offered_first,
        ).split(",")
        if p.strip()
    ]
    if chosen or starter is not None:
        raw["demo_packs"] = chosen
    if "paysim" in chosen:
        raw["paysim_file"] = ctx.ask("Where is the PaySIM download?", "")
    if isinstance(raw.get("appearance"), dict):
        raw["appearance"] = {k: v for k, v in raw["appearance"].items() if v}
    return {k: v for k, v in raw.items() if v != ""}


def _starter_into(raw: dict[str, Any], args: argparse.Namespace) -> dict[str, Any]:
    """`--starter` and the GOV.UK flags written into answers that came from a file or `--yes`. A
    file naming another starter is refused rather than one silently winning."""
    if args.starter:
        if raw.setdefault("starter", args.starter) != args.starter:
            raise AnswersRefused(
                f"the answers name the starter {raw['starter']}, but --starter {args.starter} was "
                "given; they must agree"
            )
    flags = _govuk_flags(args)
    if flags:
        appearance = raw.setdefault("appearance", {})
        if not isinstance(appearance, dict):
            raise AnswersRefused(f"appearance holds settings, not {appearance!r}")
        appearance.update(flags)
    return raw


def _raw_answers(args: argparse.Namespace, ctx: _Context, packs: Sequence[str]) -> dict[str, Any]:
    if args.config is None and not args.yes:
        starter = None
        if args.starter:
            try:
                starter = starters.parse(args.starter)
            except starters.UnknownStarter as unknown:
                raise AnswersRefused(str(unknown)) from None
        return _prompted_answers(ctx, args.mode, packs, starter, _govuk_flags(args))
    return _starter_into(_file_or_default_answers(args), args)


def _file_or_default_answers(args: argparse.Namespace) -> dict[str, Any]:
    if args.config is not None:
        path = args.config.expanduser()
        try:
            loaded = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        except OSError as unreadable:
            raise CommandRefused(f"Could not read {path}: {unreadable.strerror}.") from unreadable
        if not isinstance(loaded, dict):
            raise AnswersRefused(f"{path} does not hold settings")
        if loaded.setdefault("mode", args.mode) != args.mode:
            raise AnswersRefused(
                f"{path} says mode {loaded['mode']}, but --mode {args.mode} was given; "
                "they must agree"
            )
        return loaded
    return {"mode": args.mode}


def _write_config(
    ctx: _Context, answers: Answers, force: bool, map_unit: str | None = None
) -> None:
    path = ctx.config_path
    config = osprey_config(answers, read_config(ctx.product))
    if map_unit and answers.config is None:
        # R207: recorded in the deployment's own settings, for `map build` to read. Not written into
        # the owner's own settings file, which is used exactly as it is.
        config["deployment"] = {**(config.get("deployment") or {}), map_verbs.UNIT_KEY: map_unit}
    header = starters.comment(answers.starter, answers.demo_packs) if answers.starter else ""
    if config == read_config(ctx.product) and (not header or _begins_with(path, header)):
        _say_resolution_off(answers)
        return  # what the answers make is what is there, or the owner's own file used as it is
    if not force:
        raise CommandRefused(
            f"{path} already exists and differs from what these answers make. Nothing was "
            "changed; run again with --force to replace it, or put your settings in the answers "
            "file (or name your own file there with config:)."
        )
    path.write_text(header + yaml.safe_dump(config, sort_keys=False), encoding="utf-8")
    print(f"Wrote {path}.")
    _say_resolution_off(answers)


def _begins_with(path: Path, header: str) -> bool:
    try:
        return path.read_text(encoding="utf-8").startswith(header)
    except OSError:
        return False


def trust_words(deployment: Path, origin: str) -> list[str]:
    """What a person does once after a Lite install over HTTPS (B20): trust the public root of the
    deployment's own certificate authority (`pki/root.pem`, made by `harness.local_ca`) in their
    browser or system, in plain words. Nothing where the deployment has no authority of its own.
    The root's file holds no secret; its key is never named or printed."""
    from urllib.parse import urlsplit

    root = deployment / "pki" / "root.pem"
    if not root.is_file():
        return []
    host = (urlsplit(origin).hostname or "").lower()
    scope = (
        "names ending in .localhost, which a browser sends to this computer alone"
        if host == "localhost" or host.endswith(".localhost")
        else f"{host} and the names under it"
    )
    return [
        "",
        "This deployment is served over HTTPS with a certificate authority made on this computer "
        "for it alone. Before you open it, tell your browser or computer to trust that authority, "
        "once:",
        f"  {root}",
        "  - macOS: open the file, add it to the System keychain in Keychain Access, then open it "
        "there and set When using this certificate to Always Trust.",
        "  - Windows: open the file, choose Install Certificate, then Local Machine, and place it "
        "in Trusted Root Certification Authorities.",
        "  - Linux: copy it to /usr/local/share/ca-certificates/ospreyflow.crt and run sudo "
        "update-ca-certificates.",
        "  - Firefox keeps its own list: Settings, Privacy & Security, Certificates, View "
        "Certificates, Authorities, Import, then tick Trust this CA to identify websites.",
        f"That file holds no secret. The authority can vouch only for {scope}; its private key "
        "stays in that folder and is never shared.",
    ]


def _say_the_authority_after_a_restore(ctx: _Context) -> None:
    """R13 (the owner's ruling of 2 December 2026): no backup carries the authority's key
    (`harness.backup`), so a restored deployment answers with the authority its own install made
    (`harness.local_ca`), not the one the set was taken under. Said, with the trust step, where the
    deployment has an authority of its own; nothing otherwise."""
    words = trust_words(ctx.deployment, ctx.origin())
    if not words:
        return
    print()
    print(
        "No backup carries this deployment's certificate authority key, so it answers with the "
        "authority its own install made, not the one the backup was taken under. If this computer "
        "has not trusted it yet, do so now."
    )
    for line in words:
        print(line)


def _install(args: argparse.Namespace, ctx: _Context) -> int:
    if args.list_starters:
        print("\n".join(starters.listing()))
        return 0
    if args.mode is None:
        raise CommandRefused(
            "Say which mode to install: --mode lite, small or enterprise (section 1 of the "
            "administration guide)."
        )
    if ctx.target.named and args.mode != "lite":
        raise CommandRefused(
            "--name keeps a deployment beside others on this computer, which is Lite. A Small "
            "server or an Enterprise cluster is a deployment of its own: install it without --name."
        )
    if args.address and not ctx.target.named:
        raise CommandRefused(
            "--address goes with --name. To move the checkout's own deployment, change "
            "network.public_origin in its osprey.yaml and run ospreyflow apply."
        )
    packs = demo.pack_ids(ctx.product, ctx.capture)
    raw = _raw_answers(args, ctx, packs)
    # ADR-114 Amendment 23: real data is never added by an install, only on its own, after asking.
    real = sorted(set(demo.REAL_DATA_PACKS) & {str(p) for p in raw.get("demo_packs") or ()})
    if real:
        for_it = f" --name {ctx.target.name}" if ctx.target.named else ""
        raise CommandRefused(
            f"{', '.join(real)} is real people's data and is never added by an install. Install "
            "without it, then add it on its own with "
            + " / ".join(f"ospreyflow demo add{for_it} {pack}" for pack in real)
            + ", which says what it is and asks first."
        )
    answers = load_answers(raw, packs=packs)
    # ADR-114 Amendment 10 point 1: Small is built from the operator's machine (`--cloud`), and
    # installed on the server by its first boot, whose answers name the managed services.
    on_server = args.mode == "small" and not args.cloud and bool(answers.external)
    # ADR-114 Amendment 33 decision 1: or installed onto a server of your own (`server:`), every
    # store in a container.
    own_server = args.mode == "small" and bool(answers.server)
    if own_server and args.cloud:
        raise CommandRefused(
            "Build a server with --cloud, or install onto one you have with server: in the "
            "answers file, not both. Nothing was installed."
        )
    if args.mode == "enterprise" and not answers.external and not args.cloud:
        raise CommandRefused(
            "enterprise runs on the cloud's managed services: name them under external: in the "
            "answers file (postgres, valkey, and object_store or media), with the cluster's "
            "shared_storage_class under cluster: — or give --cloud aws or --cloud azure to build "
            "the cluster and its services with OpenTofu"
        )
    if args.mode == "small" and not args.cloud and not on_server and not own_server:
        raise CommandRefused(
            "small needs one of three: a server: section in the answers file, to install onto a "
            "server of your own with every store in a container (section 5a of the administration "
            "guide); --cloud aws or --cloud azure here, to build a cloud server; or, on that cloud "
            "server, the answers its first boot wrote, whose external: names its managed services"
        )
    named_ports: tuple[int, ...] | None = None
    if ctx.target.named:
        named_ports = _prepare_named(ctx, args)
    elif args.mode == "lite":
        # B20: a Lite install writes its own address (`LITE_ORIGIN`, HTTPS on 443), which need not
        # be the checkout's present one: the port it will publish is the one checked.
        written = (osprey_config(answers, _product_config(ctx.product)).get("network") or {}).get(
            "public_origin"
        )
        named_ports = (named._port_of(str(written)),) if written else None
    # The server runs the stack as Lite does, so it needs what Lite needs (Docker and its ports).
    doctor_mode = "lite" if on_server else args.mode
    checks = run_doctor(
        doctor_mode, ctx.probes, product=ctx.product, cloud=args.cloud, ports=named_ports,
        server=server_plan(answers) if own_server else None,
        gpu=_gpu_of(answers, _product_config(ctx.product)),
    )  # fmt: skip
    if not args.cloud and args.mode != "enterprise":
        # ADR-114 Amendment 38 decision 8: the folder these answers name, before anything is
        # written: one inside the checkout refused, one a sync client copies warned of.
        made = osprey_config(answers, _product_config(ctx.product))
        name = ctx.target.name if ctx.target.named else deployment_name_of(made)
        # Judged by the home `load_answers` read `~` from.
        checks = [
            *checks,
            *backups_checks(ctx.probes, ctx.product, [(name, made)], home=Path.home()),
        ]
    if not _print_checks(checks):
        print("Nothing was installed. Fix the above and run ospreyflow install again.")
        return 1
    if args.mode == "small" and args.cloud:
        return build_small(ctx, args, answers)
    if on_server or own_server:
        return _install_on_server(ctx, args, answers)
    if args.mode == "enterprise" and args.cloud:
        return build_enterprise(ctx, args, answers)
    if args.mode == "enterprise":
        return _install_on_cluster(ctx, args, answers)

    demo_accounts = answers.demo_accounts and not args.no_demo_accounts
    map_unit = map_verbs.default_unit(answers.demo_packs, bool(demo_accounts))
    if ctx.target.named:
        _write_named_config(ctx, args, answers, map_unit)
    else:
        _write_config(ctx, answers, args.force, map_unit)
    _fetch_map_assets(ctx)
    apply = _apply_argv(ctx, args)
    if demo_accounts:
        apply.append("--demo-analyst")
    ctx.step("build and start the deployment", apply)
    if ctx.target.named:
        named.remember(ctx.env, ctx.target.name)
    if demo_accounts:
        ctx.step(
            "register the sign-in",
            [*ctx.python, "-m", "harness.register_sign_in", *ctx.named_args()],
        )
    _add_demo_packs(ctx, answers)

    print()
    print(f"OspreyFlow is installed. Open it at {ctx.origin()}")
    for line in trust_words(ctx.deployment, ctx.origin()):
        print(line)
    if demo_accounts:
        print(f"Sign in with the accounts in {ctx.deployment / 'deployment.env'}")
    else:
        print(f"The sign-in details are in {ctx.deployment / 'deployment.env'}")
    if answers.starter is not None:
        missing = [p for p in answers.starter.domain.demo_packs if p not in packs]
        if missing:
            print(f"This checkout has no {', '.join(missing)} demo pack, so it was not loaded.")
        if answers.starter.domain.note:
            print(answers.starter.domain.note)
    name = f" --name {ctx.target.name}" if ctx.target.named else ""
    print(f"Look after it with: ospreyflow status{name}, ospreyflow open{name}")
    _say_the_map_command(ctx, map_unit)
    return 0


def _say_the_map_command(ctx: _Context, unit: str) -> None:
    """R207: what is left to do for a map, as the exact command with the unit filled in. Left out
    under `--quiet`."""
    if ctx.quiet:
        return
    # `--name` is the verb's, before `map`'s action: after it, argparse refuses it, and `map add`
    # has a `--name` of its own (item 1b; `test_printed_commands_parse.py` parses this very line).
    name = f" --name {ctx.target.name}" if ctx.target.named else ""
    print(f"To build the map, run: ospreyflow map{name} build <region> --unit {unit}")
    print("(ospreyflow map build --help lists the regions.)")


def _fetch_map_assets(ctx: _Context) -> None:
    """R207: the install fetches the map fonts (`scripts.fetch_basemap_glyphs`, its pin and
    checksum) and planetiler (`scripts.fetch_planetiler`, the register's M9 pin) into the tiles
    folder, each by the checkout's own script. The command has no offline setting, so an install
    that cannot reach the download is told so in one line, and goes on: the fonts and the jar are
    given by hand later (section 10a). A download that is not the pinned release is refused, said
    in words, with nothing written; **the install goes on without it**, since it is a map's names
    and its builder, not the deployment, that are missing, and a failed install after the build
    would cost more than the line that says what to do. Those lines are shown under `--quiet`
    too: they change what the operator must do."""
    tiles = map_verbs.tiles_folder(ctx.config_path)
    for what, it, module, by_hand in (
        (
            "the map fonts",
            "them",
            "scripts.fetch_basemap_glyphs",
            f"run python -m scripts.fetch_basemap_glyphs --tiles-root {tiles} --from-zip "
            "<the release's zip>",
        ),
        (
            "planetiler",
            "it",
            "scripts.fetch_planetiler",
            "give its release jar to ospreyflow map build --planetiler-jar PATH",
        ),
    ):
        began = ctx.clock()
        if not ctx.quiet:
            print(f"install: fetch {what}", flush=True)
        code, said = ctx.capture(
            [*ctx.python, "-m", module, "--tiles-root", str(tiles)], cwd=ctx.product
        )
        if code == 0:
            if not ctx.quiet:
                print(said.rstrip())
                taken = ctx.clock() - began
                print(f"install: fetch {what} done in {taken:.0f}s", flush=True)
        elif code == 1:
            was = "were" if it == "them" else "was"
            print(
                f"install: {what} {was} refused: the download is not the release this version "
                f"pins (its checksum differs), so nothing was written. The install goes on "
                f"without {it}; to add {it}, {by_hand}.",
                file=sys.stderr,
            )
        elif code == 2:
            print(
                f"install: {what} could not be fetched (the download could not be reached, did "
                f"not answer, or was too slow, or the tiles folder cannot be written), so it was "
                f"skipped; to add {it}, {by_hand}."
            )
        elif code == 3:
            # The review of 246b75b2a, S7: a download that ended part way is not a release that
            # differs from the pin, and is never said as one.
            whose = "the map fonts'" if it == "them" else f"{what}'s"
            print(
                f"install: {whose} download broke off before it was whole, so nothing was "
                f"written. The install goes on without {it}; to add {it}, try the install's fetch "
                f"again later, or {by_hand}.",
                file=sys.stderr,
            )
        else:
            print(
                f"install: {what} could not be fetched (exit {code}); the install goes on.",
                file=sys.stderr,
            )


def _add_demo_packs(ctx: _Context, answers: Answers) -> None:
    """The answers' demo packs, each into its own case, in the order given; each said as it starts
    and as it ends with its time, unless the install is `--quiet`."""
    for pack in answers.demo_packs:
        file = answers.paysim_file if pack == "paysim" else None
        began = ctx.clock()
        if not ctx.quiet:
            print(f"install: load the {pack} demo pack", flush=True)
        demo.add_pack(
            ctx.product, ctx.run, ctx.env, pack, file,
            case_domains=answers.case_domains, **_pack_target(ctx),
        )  # fmt: skip
        if not ctx.quiet:
            taken = ctx.clock() - began
            print(f"install: load the {pack} demo pack done in {taken:.0f}s", flush=True)


def _pack_target(ctx: _Context) -> dict[str, Any]:
    """Where a demo pack loads: the deployment, its `osprey.yaml` and the `apply` that applies it
    (for the Prison Intelligence pack's resolution check, ADR-127 Amendment 46)."""
    name = f" --name {ctx.target.name}" if ctx.target.named else ""
    return {
        "deployment_env": ctx.named_env(),
        "deployment": ctx.deployment,
        "settings": ctx.config_path,
        "apply_command": f"ospreyflow apply{name}",
    }


def _say_resolution_off(answers: Answers) -> None:
    """ADR-127 Amendment 46: said whenever the answers' packs turn post-ingest resolution off."""
    packs = sorted(set(answers.demo_packs) & set(demo.RESOLUTION_OFF_PACKS))
    if packs:
        print(
            f"Post-ingest resolution is off (components.post_ingest_resolution: false), because "
            f'{", ".join(packs)} needs it off: its live loads must not add automatic "same as" '
            "links. An analyst's own Resolve now still works (section 11 of the administration "
            "guide)."
        )


def _docker_projects(ctx: _Context) -> dict[str, list[Path]]:
    code, output = ctx.capture(
        ["docker", "compose", "ls", "--all", "--format", "json"], cwd=ctx.product
    )
    if code != 0:
        raise CommandRefused(
            "Could not ask Docker which Compose projects exist, so a new deployment's name cannot "
            "be checked. Is Docker running?"
        )
    return named.compose_projects(_services(output))


def _prepare_named(ctx: _Context, args: argparse.Namespace) -> tuple[int, ...]:
    """ADR-138 decision 2, before anything is written: the name is free (no Compose project of
    another folder has it, and no deployment is installed under it), and the deployment is given
    an address and a graph-store port nobody else has. Returns the ports the doctor checks."""
    target = ctx.target
    if (target.rendered / "compose.yaml").is_file():
        raise CommandRefused(
            f"A deployment called '{target.name}' is already installed, in {target.folder}. "
            f"Change a setting with ospreyflow apply --name {target.name}; start it with "
            f"ospreyflow start --name {target.name}. Nothing was changed."
        )
    named.refuse_a_taken_project(target.name, target.folder, _docker_projects(ctx))
    taken = named.ports_in_use(ctx.product, ctx.env)
    if args.address:
        named.check_address(args.address)
        address = args.address.rstrip("/")
        port = named._port_of(address)
        if port in taken:
            raise CommandRefused(
                f"Port {port} of {address} is already another deployment's. Give another "
                "--address, or leave it out to be given a free port."
            )
    else:
        port = named.next_free_port(named.FIRST_ADDRESS_PORT, taken, ctx.probes.port_free)
        address = named.default_address(target.name, port)
    graph = named.next_free_port(named.FIRST_GRAPH_PORT, taken | {port}, ctx.probes.port_free)
    ctx.named_install = (address, graph)
    return (port, graph)


def _write_named_config(
    ctx: _Context, args: argparse.Namespace, answers: Answers, map_unit: str | None = None
) -> None:
    """The deployment's own `osprey.yaml`, in its own folder (mode 700): the checkout's settings
    less what names the checkout's deployment and its look (`deployment`, `appearance`), with the
    answers over them, then its name, address and graph-store port."""
    address, graph = ctx.named_install
    base = {
        k: v for k, v in read_config(ctx.product).items() if k not in ("deployment", "appearance")
    }
    config = osprey_config(answers, base)
    config["deployment"] = {"name": ctx.target.name, "graph_port": graph}
    if map_unit and answers.config is None:
        config["deployment"][map_verbs.UNIT_KEY] = map_unit
    config.setdefault("network", {})["public_origin"] = address
    header = starters.comment(answers.starter, answers.demo_packs) if answers.starter else ""
    text = header + yaml.safe_dump(config, sort_keys=False)
    path = ctx.config_path
    if path.is_file() and path.read_text(encoding="utf-8") != text and not args.force:
        raise CommandRefused(
            f"{path} already exists and differs from what these answers make. Nothing was "
            "changed; run again with --force to replace it."
        )
    named.private_folder(ctx.target.folder)
    path.write_text(text, encoding="utf-8")
    print(f"Wrote {path}.")
    _say_resolution_off(answers)


def _apply_argv(ctx: _Context, args: argparse.Namespace) -> list[str]:
    release = None if args.build else _release_at_head(ctx)
    # Progress is asked of the apply unless the install is `--quiet`, whose argv is today's.
    progress = [] if ctx.quiet else ["--progress"]
    if release is None:
        return [*ctx.python, "-m", "harness.apply", "--build", *progress, *ctx.named_args()]
    # ADR-114 Amendment 8 point 10: a release's signed images, verified before anything starts.
    (ctx.product / ".install").mkdir(exist_ok=True)
    lock = ctx.product / ".install" / "release.lock"
    ctx.step(
        "verify the release's images",
        [*ctx.python, "-m", "harness.update", "--deployment", str(ctx.deployment),
         "--verify-install", release, "--lock-out", str(lock)],
    )  # fmt: skip
    return [
        *ctx.python, "-m", "harness.apply", "--images-from", str(lock), *progress, *ctx.named_args()
    ]  # fmt: skip


def _install_on_server(ctx: _Context, args: argparse.Namespace, answers: Answers) -> int:
    """A Small server's install, run by its first boot (ADR-114 Amendment 10 points 1 and 4): onto
    the managed services, with no demo accounts — its first administrator signs in by a one-time
    code, which goes to `--first-admin-code-file` for the first boot to hand to the secret store.

    Or run by hand on a server of your own (Amendment 33): the same steps, every store in a
    container; without `--first-admin-code-file` the code is printed once, on this terminal."""
    if answers.memory_gib == "auto":
        answers = dataclasses.replace(answers, memory_gib=_measured_memory_gib(ctx))
    map_unit = map_verbs.default_unit(answers.demo_packs, False)  # no demo accounts on a server
    _write_config(ctx, answers, args.force, map_unit)
    _fetch_map_assets(ctx)
    ctx.step("build and start the deployment", _apply_argv(ctx, args))
    # ADR-114 Amendment 16: the identity provider's settings beyond its realm import — Superset's
    # sign-in among them — with no demo account.
    ctx.step(
        "configure the sign-in",
        [*ctx.python, "-m", "harness.register_sign_in", "--profile", "small", "--no-demo-accounts"],
    )
    admin = [*ctx.python, "-m", "harness.first_admin", "--deployment", str(ctx.deployment)]
    email = answers.cloud.get("admin_email") or answers.admin_email
    if email:
        admin += ["--email", email]
    if args.first_admin_code_file is not None:
        admin += ["--code-file", str(args.first_admin_code_file)]
    ctx.step("make the first administrator", admin)
    # As Lite's, once the stack and the first administrator exist: with no demo accounts the
    # administrator is each case's Author (as found on the first server, 4 November 2026, when the
    # answer was accepted here and never loaded).
    _add_demo_packs(ctx, answers)
    print()
    print(f"OspreyFlow is installed. It answers at {public_origin(ctx.product)}")
    plan = server_plan(answers)
    if plan is not None:
        print(
            f"In the organisation's DNS, point {', '.join(plan.names)} at this server. Port "
            f"{plan.port} is the only one other machines reach; who may reach it is set in front "
            "of the server (its firewall or security group), not with ufw."
        )
        if plan.organisation:
            redirect, logout = plan.organisation_uris
            print(
                "For sign-in through the organisation, its identity team registers OspreyFlow's "
                f"application with the redirect URI {redirect} and the post-logout redirect URI "
                f"{logout}, assigned to the people who may sign in. A person signing in that way "
                "has no role until an administrator grants one in Admin, People."
            )
            if plan.organisation.get("trust_email") == "true":
                # ADR-114 Amendment 33, "Step 33": said again as the install ends.
                print(f"WARNING: {TRUST_EMAIL_SAYS} {TRUST_EMAIL_FIX}")
    _say_the_map_command(ctx, map_unit)
    return 0


def _measured_memory_gib(ctx: _Context) -> int:
    """ADR-114 Amendment 33 decision 6: the memory Docker reports, in whole GiB, measured once, at
    install, and written to `resources.memory_gib`; the render then reads the number, never the
    machine."""
    info = ctx.probes.docker_info() or {}
    total = info.get("MemTotal")
    if not isinstance(total, int | float) or total <= 0:
        raise CommandRefused(
            "server.memory_gib is auto, and Docker did not say how much memory it has. Give the "
            "number of GiB instead (for example memory_gib: 64). Nothing was installed."
        )
    gibibytes = int(total // 2**30)
    print(
        f"The stores are sized to {gibibytes} GiB of memory, as Docker reports it "
        "(resources.memory_gib in osprey.yaml; change it and run ospreyflow apply to resize)."
    )
    return gibibytes


def _install_on_cluster(
    ctx: _Context,
    args: argparse.Namespace,
    answers: Answers,
    env: Mapping[str, str] | None = None,
) -> int:
    """Enterprise (ADR-114 Amendment 16): onto the cluster `kubectl` reaches, from this machine —
    the chart, its Secret, the identity provider and the first administrator. `env` carries what
    a cluster built here hands on (Amendment 19): its kubeconfig and the managed services'
    secrets."""
    _write_config(ctx, answers, args.force)
    step = [*ctx.python, "-m", "harness.cluster_install", "--config",
            str(ctx.product / "osprey.yaml")]  # fmt: skip
    if answers.cloud.get("admin_email"):
        step += ["--email", answers.cloud["admin_email"]]
    for extra in args.chart_values:
        step += ["--values", str(extra)]
    ctx.step("install onto the cluster", step, env=dict(env or {}))
    return 0


_RELEASE_TAG = re.compile(r"^v(\d+)\.(\d+)\.(\d+)$")


def _release_at_head(ctx: _Context) -> str | None:
    """The release the checkout sits on (its newest `vX.Y.Z` tag at HEAD), or None to build."""
    code, said = ctx.capture(
        ["git", "-C", str(ctx.product), "tag", "--points-at", "HEAD"], cwd=ctx.product
    )
    tags = (
        [t.strip() for t in said.splitlines() if _RELEASE_TAG.match(t.strip())] if code == 0 else []
    )
    if not tags:
        return None
    return max(tags, key=lambda t: tuple(int(p) for p in _RELEASE_TAG.match(t).groups()))  # type: ignore[union-attr]


def _start(args: argparse.Namespace, ctx: _Context) -> int:
    directory = ctx.deployed()
    if args.build:
        # Refresh reads deployment.env alone (ADR-114 Am 39 decision 2); a value this shell sets
        # empty, which Compose takes over the file's, is refused here, before refresh moves anything
        # (my own lane review of the round, item 5).
        emptied = [name for name in unset_required(directory) if name in os.environ]
        if emptied:
            raise CommandRefused(locked_out(directory, emptied))
        ctx.step(
            "rebuild from the checkout",
            [*ctx.python, "-m", "scripts.refresh"],
            env=ctx.named_env(),
        )
    else:
        up = [*_compose_of(directory), "up", "-d", "--wait"]  # refused before any step runs
        _uploads_ready(ctx, directory)
        _stores_named(ctx, directory)
        ctx.step("start the deployment", up)
    return 0


def _uploads_ready(ctx: _Context, directory: Path) -> None:
    """ADR-114 Amendment 33, "as found on the first server": the Ingest Studio's upload folder the
    Conduit's to write before `up` (`harness.ingest_uploads`, which says why when it cannot)."""
    ctx.step(
        "prepare the upload folder",
        [*ctx.python, "-m", "harness.ingest_uploads", str(directory / "compose.yaml")],
    )


def _stores_named(ctx: _Context, directory: Path) -> None:
    """ADR-114 Amendment 35: a deployment whose stores' data is not yet in their named volumes has
    it moved there once, before `up` (`harness.store_volumes`, which says why when it cannot; the
    stores are then never started on empty named volumes beside their data)."""
    ctx.step(
        "move the stores' data to named volumes",
        [*ctx.python, "-m", "harness.store_volumes", str(directory / "compose.yaml")],
    )


def _apply_settings(ctx: _Context, *, edited: str | None = None) -> int:
    """ADR-137 decision 1: the harness's own `--reapply` — the same rendering an install does, with
    every secret kept and only the services whose files changed started again. No install step is
    run. A newly enabled provider's key comes from `OSPREY_MODEL_KEY_<NAME>` in this terminal, which
    the harness inherits, or the harness asks for it at a hidden prompt.

    ADR-135 Amendment 1 decision 4: a GPU asked for is checked first, and nothing is changed if it
    is not ready. `edited` says what a command wrote to `osprey.yaml` before calling this (ADR-114
    Amendment 51), so a refusal says that, never "Nothing was changed"."""
    directory = ctx.deployed()
    plan = gpu_plan(yaml.safe_load(ctx.config_path.read_text(encoding="utf-8")) or {})
    if plan is not None and not _print_checks(gpu_checks(ctx.probes, plan)):
        if edited is not None:
            print(f"{edited}; the apply did not run. Fix the above and run ospreyflow apply again.")
        else:
            print("Nothing was changed. Fix the above and run ospreyflow apply again.")
        return 1
    ctx.step(
        "apply the changed settings",
        [*ctx.python, "-m", "harness.apply", "--reapply",
         "--config", str(ctx.config_path), "--out-root", str(directory.parent)],
    )  # fmt: skip
    print(f"The settings in {ctx.config_path} are applied.")
    return 0


def _repair_sign_in(args: argparse.Namespace, ctx: _Context) -> int:
    """ADR-114 Amendment 22: the deployment's sign-in registered again, for its own profile."""
    step = [*ctx.python, "-m", "harness.register_sign_in", "--profile", ctx.deployed().name,
            *ctx.named_args()]  # fmt: skip
    if args.no_demo_accounts:
        step.append("--no-demo-accounts")
    ctx.step("register the sign-in", step)
    print("The sign-in is registered. Sign in again in the browser.")
    return 0


def _compose_of(directory: Path) -> list[str]:
    """`compose(directory)` for a verb acting on the deployment, **refused in words when Compose
    cannot read its compose file** (a required value nowhere: the v0.5.0 rehearsal's lockout), so
    no verb fails in Compose's words or none (CARRIES; the lane review of the carries, item 12).
    `doctor` keeps the bare `compose`: it must run on such a deployment to say what is wrong."""
    _refuse_if_locked_out(directory)
    return compose(directory)


def _refuse_if_locked_out(directory: Path) -> None:
    """Refused in words when Compose cannot read the deployment's compose file: for every verb that
    acts on it, through `_compose_of` or a harness module that asks Compose in its own child
    (`backup`, `restore`, `update`, `demo add`, `repair-sign-in`; the orchestrator's review of
    c5209b1, item 6). `start --build` hands to refresh, which refuses such a file in its own words.
    Nothing installed, nothing refused here: each verb says that in its own words."""
    if (directory / "compose.yaml").is_file():
        missing = unset_required(directory)
        if missing:
            raise CommandRefused(locked_out(directory, missing))


def _stop_by_label(ctx: _Context, folder: Path) -> None:
    """A deployment's containers stopped by its Compose project's label, which needs no compose
    file: how `switch` stops another deployment that Compose cannot read."""
    label = f"label=com.docker.compose.project={compose_env_project(folder)}"
    code, out = ctx.capture(["docker", "ps", "-q", "--filter", label], cwd=ctx.product)
    ids = out.split() if code == 0 else []
    if ids:
        ctx.step(f"stop {folder.name}'s containers", ["docker", "stop", *ids])


def _stop(ctx: _Context) -> int:
    directory = ctx.deployed()
    ctx.step("stop the deployment", [*_compose_of(directory), "stop"])
    return 0


def _deployments(ctx: _Context) -> list[tuple[str, bool, Path]] | None:
    """This machine's OspreyFlow deployments, as Docker's own Compose labels name them: `(project,
    running, rendered folder)` for each project whose compose file is a product's
    `deploy/generated/<name>/compose.yaml` (ADR-132 Amendment 3). Any other project is left out, so
    it is never stopped. `None` when Docker cannot be asked."""
    code, output = ctx.capture(
        ["docker", "compose", "ls", "--all", "--format", "json"], cwd=ctx.product
    )
    if code != 0:
        return None
    found: list[tuple[str, bool, Path]] = []
    root = named.deployments_root(ctx.env).resolve()
    for row in _services(output):
        for config in str(row.get("ConfigFiles", "")).split(","):
            compose_file = Path(config.strip())
            folder = compose_file.parent
            if compose_file.name == "compose.yaml" and folder.resolve().parent == root:
                # ADR-138: a deployment kept by name under ~/.ospreyflow/deployments/.
                if (folder / "osprey.yaml").is_file():
                    running = "running" in str(row.get("Status", ""))
                    found.append((str(row.get("Name", "")), running, folder))
                continue
            if compose_file.name != "compose.yaml" or folder.parent.name != "generated":
                continue
            if folder.parent.parent.name != "deploy":
                continue
            if not (folder.parents[2] / "osprey.yaml").is_file():
                continue
            running = "running" in str(row.get("Status", ""))
            found.append((str(row.get("Name", "")), running, folder))
    return found


def _switch(args: argparse.Namespace, ctx: _Context) -> int:
    """ADR-132 Amendment 3: one deployment running at a time on a machine with room for one. Stops
    every other OspreyFlow deployment that is running (with its own env file), then starts and
    opens this one. `--list` only says what there is."""
    own = ctx.deployed().resolve()
    deployments = _deployments(ctx)
    if deployments is None:
        print(
            "Could not ask Docker about this machine's deployments. Is Docker running?",
            file=sys.stderr,
        )
        return 1
    if args.list:
        for name, running, folder in deployments:
            state = "running" if running else "stopped"
            if folder.resolve() == own:
                print(f"{name}: {state} (this one)")
                continue
            if (folder / "osprey.yaml").is_file() and folder.resolve().parent == (
                named.deployments_root(ctx.env).resolve()
            ):
                address = named.address_of(folder / "osprey.yaml")
                print(f"{name}: {state} \u2014 {folder} \u2014 {address}")
                continue
            product = folder.parents[2]
            print(f"{name}: {state} \u2014 {product} \u2014 {public_origin(product)}")
        return 0
    # This one's own compose file first: refused before any other deployment is stopped for it.
    up = [*_compose_of(ctx.deployed()), "up", "-d", "--wait"]
    for name, running, folder in deployments:
        if running and folder.resolve() != own:
            print(f"Stopping {name}, so this one has the machine to itself.")
            try:
                ctx.step(f"stop {name}", [*_compose_of(folder), "stop"])
            except CommandRefused:
                _stop_by_label(ctx, folder)
    _uploads_ready(ctx, ctx.deployed())
    _stores_named(ctx, ctx.deployed())
    ctx.step("start the deployment", up)
    named.remember(ctx.env, ctx.target.name)
    address = ctx.origin()
    ctx.open_url(address)
    print(f"Opening {address}")
    return 0


def _list_deployments(ctx: _Context) -> int:
    """ADR-138 decision 2: every deployment this command knows — the checkout's own as `default`,
    each one kept by name — with its starter, address and whether it is running. Changes nothing."""
    code, output = ctx.capture(
        ["docker", "compose", "ls", "--all", "--format", "json"], cwd=ctx.product
    )
    projects = _services(output) if code == 0 else []
    running: dict[Path, bool] = {}
    for row in projects:
        for config in str(row.get("ConfigFiles", "")).split(","):
            if config.strip():
                running[Path(config.strip()).resolve()] = "running" in str(row.get("Status", ""))
    targets = [named.default_target(ctx.product)]
    targets += [named.named_target(ctx.env, n) for n in named.named(ctx.env)]
    chosen = ctx.target.name
    for target in targets:
        compose_file = target.rendered / "compose.yaml"
        if not compose_file.is_file():
            state = "not installed" if target.named else None
            if state is None:
                continue  # the checkout has no deployment of its own
        elif code != 0:
            state = "state unknown (Docker did not answer)"
        else:
            state = "running" if running.get(compose_file.resolve()) else "stopped"
        starter = named.starter_of(target.config_path) or "no starter"
        here = " (the one commands act on)" if target.name == chosen else ""
        print(f"{target.name}: {starter}, {target.origin()}, {state}{here}")
        print(f"  {target.folder}")
    if code != 0:
        print("Docker did not answer, so whether each is running is not known.", file=sys.stderr)
    return 0


def _services(text: str) -> list[dict[str, Any]]:
    stripped = text.strip()
    if not stripped:
        return []
    if stripped.startswith("["):  # older Compose prints one array
        loaded = json.loads(stripped)
        return [row for row in loaded if isinstance(row, dict)]
    return [json.loads(line) for line in stripped.splitlines() if line.strip()]


def _status(ctx: _Context) -> int:
    directory = ctx.deployed()
    try:
        _compose_of(directory)
    except CommandRefused as refused:
        print(str(refused), file=sys.stderr)  # not "Is Docker running?": Compose cannot read it
        return 1
    code, output = ctx.capture(
        [*_compose_of(directory), "ps", "--all", "--format", "json"], cwd=ctx.product
    )
    if code != 0:
        print("Could not ask Docker about the deployment. Is Docker running?", file=sys.stderr)
        return 1
    try:
        rows = _services(output)
    except ValueError:
        print("Docker answered in a form this command does not understand.", file=sys.stderr)
        return 1
    if not rows:
        print("Nothing is running. Start it with ospreyflow start.")
        return 1
    one_shots = _one_shot_steps(directory)
    healthy = True
    for row in sorted(rows, key=lambda r: str(r.get("Service", ""))):
        service = str(row.get("Service", "?"))
        state, health = str(row.get("State", "unknown")), str(row.get("Health") or "")
        if service in one_shots and state == "exited":
            # A step that runs once and exits (Keycloak's database, a model download).
            code = row.get("ExitCode")
            print(f"{service}: finished" if code == 0 else f"{service}: exited (code {code})")
            healthy &= code == 0
            continue
        print(f"{service}: {state}" + (f", {health}" if health else ""))
        healthy &= state == "running" and health in ("", "healthy")
    conduit = [r for r in rows if str(r.get("Service")) == "api"]
    if conduit and str(conduit[0].get("State")) == "running":
        sentence = _appearance_sentence(ctx, directory)
        if sentence is not None:
            print(sentence)
    return 0 if healthy else 1


def _one_shot_steps(directory: Path) -> set[str]:
    """The services the deployment runs once (`restart: "no"`), read from its compose file."""
    try:
        services = yaml.safe_load((directory / "compose.yaml").read_text(encoding="utf-8")) or {}
    except (OSError, yaml.YAMLError):
        return set()
    return {
        name for name, service in (services.get("services") or {}).items()
        if isinstance(service, dict) and str(service.get("restart")) in ("no", "False")
    }  # fmt: skip


def _logs(args: argparse.Namespace, ctx: _Context) -> int:
    argv = [*_compose_of(ctx.deployed()), "logs"]
    if args.follow:
        argv.append("--follow")
    argv += ["--tail", str(args.tail)]
    if args.service:
        argv.append(args.service)
    return ctx.run(argv, cwd=ctx.product)


def _uninstall(args: argparse.Namespace, ctx: _Context) -> int:
    directory = ctx.deployed()
    kept = "Your checkout, osprey.yaml and your own folders are never touched."
    if args.keep_data:
        what = f"This removes the OspreyFlow containers; the stored data volumes are kept. {kept}"
    else:
        what = (
            "This removes the OspreyFlow containers and the stored data volumes (cases, "
            f"accounts, search indexes). {kept}"
        )
    if not args.yes and not _yes(ctx.ask(f"{what} Continue? [y/N]", "n")):
        print("Nothing was removed.")
        return 1
    ctx.step(
        "remove the deployment",
        [*_compose_of(directory), "down", *([] if args.keep_data else ["-v"])],
    )
    return 0


def _map(args: argparse.Namespace, ctx: _Context) -> int:
    """ADR-147 decision 6: through the Conduit's own *Maps* code inside its container, so the
    command line and *Admin › Maps* are one code with one audit (`cli/ospreyflow/maps.py`)."""
    directory = ctx.deployed()
    in_conduit = [*_compose_of(directory), "exec", "-T", "api", *map_verbs.MAP_PATH]
    who = f"cli:{getpass.getuser()}"
    if args.action == "list":
        code, out = ctx.capture([*in_conduit, "list"])
        print(out, end="")
        return code
    if args.action == "build":
        tiles = map_verbs.tiles_folder(ctx.config_path)
        # R207: an explicit --unit wins; else the unit the install recorded; never a guess.
        unit = args.unit or map_verbs.recorded_unit(ctx.config_path)
        if not unit:
            raise CommandRefused(
                "This deployment records no unit for its map (an install made before it was "
                "recorded), so say which: ospreyflow map build <region> --unit UNIT, a unit that "
                "holds a case or a dataset."
            )
        if args.planetiler_jar is not None:
            placed = map_verbs.place_jar(args.planetiler_jar, tiles)
            print(f"The map builder is in the tiles folder: {placed}")
        # Item 1b (R218): the Conduit stays off the internet. Everything the build reads is
        # fetched here, on the deployment's machine, and checked as the licence register records
        # it (`scripts.fetch_map_sources`); the Conduit builds from those files alone.
        sources = tiles / "sources"
        print(
            f"The {args.region} map's sources are fetched on this machine into {sources}: the "
            "region's extract and planetiler's three sources, each checked before it is kept."
        )
        fetch = [*ctx.python, "-m", "scripts.fetch_map_sources", "--tiles-root", str(tiles),
                 "--region", args.region]  # fmt: skip
        code = ctx.run(fetch, cwd=ctx.product)
        if code != 0:
            why = {
                1: "a file was not the one the licence register records (said above)",
                2: "a download could not be reached, did not answer, or was too slow",
                3: "a download broke off before it was whole",
            }.get(code, f"the fetch failed (exit {code})")
            raise CommandRefused(
                f"The {args.region} map's sources could not be fetched: {why}. Nothing was "
                "written and nothing was built; run the command again when the network allows."
            )
        print(
            f"The {args.region} basemap is built by the Conduit, in its container, from those "
            "files: it runs planetiler, with its own downloads off, and loads the place names."
        )
        ctx.step(
            f"build the {args.region} basemap",
            [*in_conduit, "build", args.region, "--by", who, "--unit", unit],
        )
        return 0
    if args.action == "key":
        # The key goes by name in the Docker client's environment (`-e`), never an argument, and
        # is never printed (the owner's key rules; WP part A, M1c).
        key = ctx.env.get("OSPREY_MAP_KEY") or ctx.ask_secret(f"The key for {args.provider}: ")
        if not key:
            print("No key was given; nothing was changed.", file=sys.stderr)
            return 1
        given = map_verbs.KEY_GIVEN
        compose = [*_compose_of(directory), "exec", "-T", "-e", given, "api", *map_verbs.MAP_PATH]
        ctx.step(
            f"hand the key for {args.provider} to the Conduit",
            [*compose, "key", args.provider, "--by", who],
            env={given: key},
        )
        print(f"The key for {args.provider} is set. It is never shown again.")
        return 0
    if args.action == "remove-key":
        ctx.step(
            f"remove the key for {args.provider}",
            [*in_conduit, "remove-key", args.provider, "--by", who],
        )
        return 0
    if args.action == "add":
        ctx.step(
            f"check and add {args.file}",
            [*in_conduit, "add", args.file, "--label", args.name, "--credit", args.credit,
             "--licence", args.licence, "--by", who],
        )  # fmt: skip
        return 0
    ctx.step(f"{args.action} the maps", [*in_conduit, args.action, "--by", who])
    return 0


#: The Conduit's *Themes* code, run inside its container (ADR-152 Amendment 6 point 10).
APPEARANCE_PATH = ("python", "-m", "services.api.appearance_admin")


def _appearance(args: argparse.Namespace, ctx: _Context) -> int:
    """ADR-152 Amendment 6 point 10: through the Conduit's own *Themes* code inside its container,
    so the command line and *Admin › Themes* are one code with one audit."""
    in_conduit = [*_compose_of(ctx.deployed()), "exec", "-T", "api", *APPEARANCE_PATH]
    if args.action == "show":
        code, out = ctx.capture([*in_conduit, "show"])
        print(out, end="")
        return code
    ctx.step(
        "put osprey.yaml's appearance back in force",
        [*in_conduit, "reset", "--by", getpass.getuser()],
    )
    return 0


def _appearance_sentence(ctx: _Context, directory: Path) -> str | None:
    """`status`'s sentence (ADR-152 Amendment 6 point 10, the owner's answer 9): when *Admin ›
    Themes* holds the appearance and its Themes keys differ from this folder's `osprey.yaml` (the
    file the operator edits), it says so, with the day and the way back. Brand and identity are
    always osprey.yaml's and are not compared. Nothing is said when the Conduit cannot say."""
    code, out = ctx.capture(
        [*_compose_of(directory), "exec", "-T", "api", *APPEARANCE_PATH, "show", "--json"],
        cwd=ctx.product,
    )
    if code != 0:
        return None
    try:
        shown = json.loads(out)
        in_force = dict(shown["themes"])
        from_file = shown["in_force_from"] != "osprey.yaml"
        day = shown["changed_on"]
    except (ValueError, KeyError, TypeError):
        return None
    if not from_file:
        return None
    try:
        raw = yaml.safe_load(ctx.config_path.read_text(encoding="utf-8")) or {}
    except (OSError, yaml.YAMLError):
        return None
    ours = dict(raw.get("appearance") or {}) if isinstance(raw, dict) else {}
    defaults = {"service_name": None, "organisation": None, "phase": "none", "banner_text": None}
    written = {key: ours.get(key, default) for key, default in defaults.items()}
    if {key: in_force.get(key) for key in defaults} == written:
        return None
    return (
        f"osprey.yaml's appearance is not in force: Admin › Themes changed it on {day}. "
        "To put osprey.yaml back in charge: ospreyflow appearance reset."
    )


def _conduit_running(ctx: _Context, directory: Path) -> bool:
    code, output = ctx.capture(
        [*_compose_of(directory), "ps", "--format", "json", "api"], cwd=ctx.product
    )
    if code != 0:
        raise CommandRefused("Could not ask Docker about the Conduit. Is Docker running?")
    # Anything but stopped (restarting, paused, starting) may draw: only these are stopped.
    stopped = {"exited", "created", "dead", ""}
    return any(str(row.get("State", "")) not in stopped for row in _services(output))


#: Set on the command run again inside the checkout's environment, so it never runs itself again.
_IN_CHECKOUT = "OSPREYFLOW_IN_CHECKOUT"
_REENTER = "import sys; from ospreyflow.main import main; sys.exit(main(sys.argv[1:]))"


def _in_checkout(args: argparse.Namespace, ctx: _Context) -> int:
    """ADR-114 decision 3: the command is the standard library and PyYAML; work needing more runs
    in the checkout's own environment. `release` and `run` need httpx, so where the command is
    installed alone (`uv tool install ./cli`) they run again there, with the same words and folder.
    Found by R1 (13 November 2026): httpx imported at module level stopped every verb of such an
    install."""
    if ctx.env.get(_IN_CHECKOUT):
        raise CommandRefused(
            f"`ospreyflow {args.verb}` needs httpx, which the checkout's environment at "
            f"{ctx.product} does not have: run `uv sync --frozen` there, then try again."
        )
    folders = (ctx.product / "cli", ctx.product, ctx.product / "packages")
    path = os.pathsep.join(str(p) for p in folders)
    # The command's own words, straight to the person as when it runs here: not through `ctx.run`,
    # whose redactor hides a line naming a secret, as `run`'s refusal naming OSPREY_CLIENT_SECRET.
    again = {_IN_CHECKOUT: "1", "OSPREYFLOW_HOME": str(ctx.product), "PYTHONPATH": path}
    argv = [*ctx.python, "-c", _REENTER, *args.argv]
    return subprocess.run(argv, env={**os.environ, **again}, cwd=Path.cwd(), check=False).returncode


def _conduit_verb(args: argparse.Namespace, ctx: _Context) -> int:
    """`release` and `run`: thin clients of the Conduit's routes (`conduit_client.py`), at the
    deployment's own address unless `OSPREY_API_URL` names another."""
    if importlib.util.find_spec("httpx") is None:
        return _in_checkout(args, ctx)
    import httpx

    api = conduit_client.api_url(ctx.env, named.address_of(ctx.config_path))
    try:
        return _conduit_call(args, ctx, api)
    except httpx.TransportError as failed:
        raise CommandRefused(
            f"The Conduit at {api} could not be reached ({type(failed).__name__})."
        ) from failed


def _conduit_call(args: argparse.Namespace, ctx: _Context, api: str) -> int:
    with conduit_client.client(api) as http:
        if args.verb == "run":
            return conduit_client.run(
                http, token=conduit_client.service_token(ctx.env, http), dataset=args.dataset,
                pipeline=args.pipeline, version=args.version,
                external_run_id=args.external_run_id, wait=args.wait,
                fail_on=conduit_client.parse_fail_on(args.fail_on),
            )  # fmt: skip
        token = conduit_client.person_token(ctx.env)
        if args.action == "export":
            return conduit_client.release_export(
                http, token=token, dataset=args.dataset, name=args.name,
                version=args.release_version, out=args.out,
            )  # fmt: skip
        return conduit_client.release_import(
            http, token=token, dataset=args.dataset, folder=args.folder, dry_run=args.dry_run,
            replace_own_draft=args.replace_own_draft,
        )  # fmt: skip


def _grading(args: argparse.Namespace, ctx: _Context) -> int:
    """ADR-143 Amendment 6: `scripts.grading_change` in a one-shot from the Conduit's image, then,
    after a change, the setting, the render and the start (`cli/ospreyflow/grading.py`)."""
    directory = ctx.deployed()
    mapping = args.mapping.resolve()
    if not mapping.is_file():
        raise CommandRefused(f"There is no mapping file at {mapping}. Nothing was changed.")
    mounts = ["-v", f"{mapping}:{grading_verb.IN_CONTAINER}/mapping.yaml:ro"]
    to = args.to
    scheme_file = None
    if grading_verb.is_scheme_file(to):
        scheme_file = Path(to).resolve()
        if not scheme_file.is_file():
            raise CommandRefused(f"There is no scheme file at {scheme_file}. Nothing was changed.")
        mounts += ["-v", f"{scheme_file}:{grading_verb.IN_CONTAINER}/scheme.yaml:ro"]
        to = f"{grading_verb.IN_CONTAINER}/scheme.yaml"
    running = _conduit_running(ctx, directory)
    if not args.dry_run and running and not args.stop_api:
        raise CommandRefused(
            "The Conduit is running, and the change needs it stopped: a drawing made during the "
            "change, or before the deployment starts again in the new scheme, would be in the old "
            "one. Run again with --stop-api to stop it for the change and start it after; "
            "stopping it is your choice, so it is not done for you. Nothing was changed."
        )
    argv = [
        *_compose_of(directory), "run", "--rm", "--no-deps", "--entrypoint", "python", *mounts,
        "api", *grading_verb.GRADING_PATH, "--to", to,
        "--mapping", f"{grading_verb.IN_CONTAINER}/mapping.yaml",
        *(["--dry-run"] if args.dry_run else ["--confirm", args.confirm]),
        "--changed-by", f"cli:{getpass.getuser()}",
    ]  # fmt: skip
    if args.dry_run:
        return ctx.run(argv, cwd=ctx.product)
    if running:
        ctx.step("stop the Conduit", [*_compose_of(directory), "stop", "api"])
    code = ctx.run(argv, cwd=ctx.product)
    if code in grading_verb.NOTHING_CHANGED:
        if running:
            again = [*_compose_of(directory), "up", "-d", "--wait", "api"]
            ctx.step("start the Conduit again", again)
        return code
    if code != 0:
        # A stop part way, an unforeseen failure, a killed one-shot: some items may be changed.
        print(
            f"The change did not finish (exit {code}), and the Conduit is left stopped: run the "
            "dry run and the same change again to finish it. grading.scheme is not changed yet."
        )
        return code
    value = (
        grading_verb.scheme_file_beside(ctx.config_path, scheme_file) if scheme_file else args.to
    )
    config = ctx.config_path
    text = config.read_text(encoding="utf-8") if config.exists() else ""
    config.write_text(grading_verb.with_grading_scheme(text, value), encoding="utf-8")
    if grading_verb.scheme_set(config.read_text(encoding="utf-8")) != value:
        raise CommandRefused(
            f"The items are changed, but grading.scheme in {config} could not be set to {value}: "
            "set it by hand, then run ospreyflow apply and ospreyflow start. The Conduit is "
            "left stopped."
        )
    print(f"grading.scheme is {value} in {config}.")
    try:
        ctx.step(
            "render the deployment in the new scheme",
            [*ctx.python, "-m", "harness.apply", "--reapply",
             "--config", str(config), "--out-root", str(directory.parent)],
        )  # fmt: skip
        ctx.step("start the Conduit", [*_compose_of(directory), "up", "-d", "--wait", "api"])
    except StepFailed:
        print(
            "The items and grading.scheme are changed, but the deployment did not start again: "
            "the Conduit is stopped. Run ospreyflow apply, then ospreyflow start."
        )
        raise
    print("The Conduit is started in the new scheme; the boards offer its grades.")
    return 0


def _models(args: argparse.Namespace, ctx: _Context) -> int:
    """ADR-135 decision 3, Amendment 2 decision 8: through the Conduit's own key path inside its
    container, so the gateway, the models file and the audit are *Admin › Models*' own. The key is
    handed over by name in the Docker client's environment (`-e`), never an argument, never
    printed; nothing is restarted (`cli/ospreyflow/models.py`)."""
    directory = ctx.deployed()
    models = engine_keys.read_models(ctx.product, directory)
    wanted = engine_keys.read_wanted(ctx.config_path.parent)
    in_conduit = [*_compose_of(directory), "exec", "-T"]
    code, out = ctx.capture([*in_conduit, "api", *engine_keys.KEY_PATH, "status"])
    states = engine_keys.parse_status(out) if code == 0 else None
    if args.action in ("add", "remove"):
        return _models_local(args, ctx, directory, out if code == 0 else None)
    if args.action is None:
        defaults = engine_keys.parse_defaults(out) if code == 0 else None
        print("\n".join(engine_keys.list_engines(models, states, defaults)))
        return 0
    known = set(states or {})
    who = f"cli:{getpass.getuser()}"
    if args.action in ("key", "remove-key") and (states or {}).get(args.name) == "iam_role":
        # ADR-135 Amendment 4: refused before any key is read, so none is ever typed for it.
        print(
            f"{args.name} signs in by the gateway's own IAM role and keeps no key; nothing was "
            "changed.",
            file=sys.stderr,
        )
        return 1
    if (
        args.action in ("key", "remove-key")
        and states is None
        and engine_keys.may_sign_in_by_role(ctx.product, directory, args.name)
    ):
        # ADR-135 Amendment 7 decision 3: the Conduit did not say how the engine signs in, and it
        # may keep no key, so none is read for it until the Conduit can say.
        print(
            f"The Conduit did not answer, so whether {args.name} keeps a key or signs in by the "
            "gateway's own IAM role cannot be told; no key was read and nothing was changed. Start "
            "the deployment (ospreyflow start), then try again.",
            file=sys.stderr,
        )
        return 1
    if args.action == "key":
        label, key = engine_keys.read_key(
            models, args.name, ctx.env, ctx.ask_secret, wanted=wanted, known=known
        )
        ctx.step(
            f"hand the key for {label} to the model gateway",
            [*in_conduit, "-e", engine_keys.KEY_GIVEN, "api", *engine_keys.KEY_PATH,
             "set", args.name, "--by", who],
            env={engine_keys.KEY_GIVEN: key},
        )  # fmt: skip
        print(f"The key for {label} is set, in the model gateway.")
        return 0
    label = engine_keys.checked_name(models, args.name, wanted=wanted, known=known)
    if states is not None and states.get(args.name) == "none":
        print(f"{label} has no key here; nothing was changed.")
        return 0
    ctx.step(
        f"remove the key for {label} from the model gateway",
        [*in_conduit, "api", *engine_keys.KEY_PATH, "remove", args.name, "--by", who],
    )
    print(f"The key for {label} is removed; {label} is not offered to analysts until one is set.")
    return 0


def _models_local(
    args: argparse.Namespace, ctx: _Context, directory: Path, status: str | None
) -> int:
    """ADR-114 Amendment 51: `models add` and `models remove`. `models.local` is edited in its one
    line (`local_models.with_local`), then the deployment is applied through `apply`'s own path
    (`_apply_settings`), which pulls and verifies a new model and names it with its size; a removed
    model's weights are deleted from the model server afterwards. Every refusal is in words, with
    nothing changed and nothing run."""
    name = args.name
    text = ctx.config_path.read_text(encoding="utf-8")
    config = yaml.safe_load(text) or {}
    installed = local_models.listed(config)
    always = local_models.always_installed(config)

    def refused(words: str) -> int:
        print(f"{words}; {local_models.NOTHING_CHANGED}", file=sys.stderr)
        return 1

    if args.action == "add":
        if (refusal := local_models.refusal_to_add(name)) is not None:
            return refused(refusal)
        if name in installed or name in always.values():
            print(f"{name} is already installed; {local_models.NOTHING_CHANGED}")
            return 0
        names = [*installed, name]
    else:
        if name == always["extraction"]:
            return refused(f"{name} is the extraction model, which is always installed")
        if name == always["ask"]:
            return refused(f"{name} is Ask's model in osprey.yaml, which is always installed")
        if name not in installed:
            return refused(f"{name} is not in models.local")
        if status is None:
            # Review2's M1 of step 5a: never fail open. Unread, the choice may name this model.
            return refused(
                "Which model Ask runs on could not be read from Admin › Models: the deployment "
                "did not answer. Start it (ospreyflow start) and try again, or choose another "
                "model for Ask in Admin › Models first"
            )
        if engine_keys.parse_ask_model(status) == name:
            return refused(
                f"Ask runs on {name}, chosen in Admin › Models: choose another model there first"
            )
        names = [n for n in installed if n != name]
    try:
        edited = local_models.with_local(text, names)
    except local_models.ShapeNotEdited as shape:
        print(str(shape), file=sys.stderr)
        return 1
    ctx.config_path.write_text(edited, encoding="utf-8")
    state = "now lists" if args.action == "add" else "no longer lists"
    if args.action == "add":
        print(f"{local_models.size_words(name)} is added to models.local in {ctx.config_path}.")
    else:
        print(f"{name} is taken out of models.local in {ctx.config_path}.")
    try:
        applied = _apply_settings(ctx, edited=f"osprey.yaml {state} {name}")
    except StepFailed:
        # Review2's S2: the file is edited but not applied; say what is left and what to run.
        print(
            f"osprey.yaml {state} {name}; the apply failed, so run ospreyflow apply again."
            + ("" if args.action == "add" else " Its weights are kept until then."),
            file=sys.stderr,
        )
        raise
    if applied != 0 or args.action == "add":
        return applied
    ctx.step(
        f"delete {name}'s weights from the model server",
        [*_compose_of(directory), "exec", "-T", "ollama", "ollama", "rm", name],
    )
    print(f"{name} is removed from this deployment.")
    return 0


def _dispatch(args: argparse.Namespace, ctx: _Context) -> int:
    verb = args.verb
    if verb == "install":
        return _install(args, ctx)
    if verb == "start":
        return _start(args, ctx)
    if verb == "stop":
        return _stop(ctx)
    if verb == "status":
        return _status(ctx)
    if verb == "switch":
        return _switch(args, ctx)
    if verb == "deployments":
        return _list_deployments(ctx)
    if verb == "starters":
        print("\n".join(starters.listing()))
        return 0
    if verb == "open":
        address = ctx.origin()
        ctx.open_url(address)
        print(f"Opening {address}")
        return 0
    if verb == "logs":
        return _logs(args, ctx)
    if verb == "demo":
        if args.action == "list":
            return demo.list_packs(ctx.product, ctx.run)
        _refuse_if_locked_out(ctx.deployment)
        if args.pack == "public":
            demo.add_public(
                ctx.product, ctx.run, ctx.env, args.file, args.manifest, capture=ctx.capture,
                ask=ctx.ask, accept_real_data=args.accept_real_data,
                deployment_env=ctx.named_env(),
            )  # fmt: skip
            return 0
        demo.add_pack(
            ctx.product, ctx.run, ctx.env, args.pack, args.file,
            ask=ctx.ask, accept_real_data=args.accept_real_data, **_pack_target(ctx),
        )  # fmt: skip
        return 0
    if verb == "uninstall":
        return _uninstall(args, ctx)
    if verb == "repair-sign-in":
        _refuse_if_locked_out(ctx.deployment)
        return _repair_sign_in(args, ctx)
    if verb == "models":
        return _models(args, ctx)
    if verb == "map":
        return _map(args, ctx)
    if verb == "appearance":
        return _appearance(args, ctx)
    if verb == "grading":
        return _grading(args, ctx)
    if verb in ("release", "run"):
        return _conduit_verb(args, ctx)
    if verb == "images":
        return image_verbs.main_action(args, ctx.product, ctx.run)
    if verb == "apply":
        return _apply_settings(ctx)
    raise AssertionError(verb)  # pragma: no cover - argparse refuses any other verb


def _say_on_stderr(line: str) -> None:
    print(f"ospreyflow: {line}", file=sys.stderr)


def main(
    argv: Sequence[str] | None = None,
    *,
    runner: Runner | None = None,
    probes: Probes | None = None,
    home_env: Mapping[str, str] | None = None,
    recorded_home: Callable[[], Path | None] = read_recorded_home,
    capture: Capture | None = None,
    clock: Callable[[], float] = time.monotonic,
    ask: Ask = _ask,
    ask_secret: AskSecret = getpass.getpass,
    open_url: Callable[[str], object] = webbrowser.open,
    start: Path | None = None,
) -> int:
    args_in = list(sys.argv[1:] if argv is None else argv)
    if args_in and args_in[0].startswith("--") and args_in[0][2:] in VERBS:
        args_in[0] = args_in[0][2:]  # `--install` is `install`
    env = os.environ if home_env is None else home_env

    passthrough: list[str] = []
    if args_in and args_in[0] in ("backup", "restore", "update"):
        args_in, passthrough = args_in[:1], args_in[1:]
        # ADR-138: `--name` is the command's own, whatever else goes to the harness.
        for index, word in enumerate(passthrough):
            if word == "--name" and index + 1 < len(passthrough):
                args_in += passthrough[index : index + 2]
                passthrough = passthrough[:index] + passthrough[index + 2 :]
                break
            if word.startswith("--name="):
                args_in.append(word)
                passthrough = passthrough[:index] + passthrough[index + 1 :]
                break
    try:
        args = _parser().parse_args(args_in)
    except SystemExit as stop:
        return stop.code if isinstance(stop.code, int) else 2
    args.argv = args_in  # as given, for a verb run again in the checkout's environment

    try:
        try:
            product = find_product(start, env, recorded=recorded_home, notice=_say_on_stderr)
        except CommandRefused:
            if args.verb != "doctor":
                raise
            product = Path.cwd()
        given = getattr(args, "deployment_name", None)
        wanted = args.deployment if args.verb == "switch" and args.deployment else given
        if args.verb == "switch" and args.deployment and given and given != args.deployment:
            raise CommandRefused("Name the deployment once: ospreyflow switch <name>.")
        target = (
            named.resolve(wanted, product, env, creating=args.verb == "install")
            if args.verb not in ("doctor", "starters")
            else named.default_target(product)
        )
        if target.named:
            directory = target.rendered
        elif (product / "osprey.yaml").is_file():
            directory = deployment_dir(product)
        else:
            directory = product
        real_probes = probes or SystemProbes(
            compose(directory) if (directory / "compose.yaml").is_file() else None
        )
        if args.verb == "doctor":
            return _doctor(args, real_probes, product, env)
        ctx = _Context(
            product,
            env,
            runner or SubprocessRunner(Redactor(directory / "deployment.env")),
            capture or subprocess_capture,
            real_probes,
            ask,
            open_url,
            ask_secret,
            target,
        )
        ctx.quiet = bool(getattr(args, "quiet", False))
        ctx.clock = clock
        if wanted is not None and args.verb != "install":
            named.remember(env, target.name)
        if args.verb == "update":
            # ADR-114 Amendment 8: the checkout's own `harness.update`, told which deployment.
            asks_no_compose = any(
                a in ("--check", "--help", "-h") or a.startswith("--make-bundle")
                for a in passthrough
            )
            if not asks_no_compose:
                _refuse_if_locked_out(ctx.deployment)
            directory = ctx.deployed()
            return ctx.run(
                [*ctx.python, "-m", "harness.update", "--deployment", str(directory), *passthrough],
                cwd=product,
            )
        if args.verb in ("backup", "restore"):
            _refuse_if_locked_out(ctx.deployment)
            module = f"harness.{args.verb}"
            # ADR-138: a deployment kept by name is named to the harness by its own osprey.yaml and
            # rendered folder. Its sets go to its own subfolder of its backups folder, which the
            # harness reads there (ADR-114 Amendment 37 decision 3), never mixed with another's.
            pointed = ctx.named_args("--generated-root")
            code = ctx.run([*ctx.python, "-m", module, *pointed, *passthrough], cwd=product)
            if code == 0 and args.verb == "restore" and "--yes" in passthrough:
                _say_the_authority_after_a_restore(ctx)
            return code
        return _dispatch(args, ctx)
    except (CommandRefused, AnswersRefused) as refusal:
        print(f"ospreyflow: {refusal}", file=sys.stderr)
        return 1
    except StepFailed as failed:
        print(f"ospreyflow: {failed}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
