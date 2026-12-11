"""One start that brings a running deployment up to date with the checkout.

Seen on the owner's deployment: after a code change the Glass, the API and the sign-in page all
stayed as they were, because the launcher's Start only ran `docker compose up`, which never
rebuilds an image and never rewrites the mounted sign-in theme. Each fix then needed its own
command, and one of them (restarting Keycloak) silently removed the demo administrator, whose
password `deployment.env` still named, so the password "stopped working".

`scripts/refresh.py` is the one sequence: write the theme, build the owned images, bring the stack
up, restart Keycloak when its theme changed, and register the sign-in accounts again. It never
re-renders the deployment, so no secret is regenerated. Each test names what it would catch.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from pathlib import Path

import pytest
from harness.keycloak_theme import (
    KEYCLOAK_GZIP_CACHE,
    THEME_DIRECTORY,
    THEME_NAME,
    login_theme_options,
    write_login_theme,
)
from schemas.deployment import OspreyConfig
from scripts import refresh

SECRETS = "OSPREY_POSTGRES_PASSWORD=pg-secret-77\nOSPREY_KEYCLOAK_PORT=8081\n"
TOKENS = ":root { --brass: #c08a34; }\n"


class Recorder:
    def __init__(self, fail_on: str | None = None) -> None:
        self.calls: list[list[str]] = []
        self.fail_on = fail_on

    def __call__(self, argv: Sequence[str]) -> None:
        self.calls.append(list(argv))
        if self.fail_on and self.fail_on in argv:
            raise refresh.RefreshFailed(" ".join(argv))


class Registrar:
    def __init__(self, *, ok: bool = True) -> None:
        self.calls: list[list[str]] = []
        self.ok = ok

    def __call__(self, argv: list[str]) -> int:
        self.calls.append(argv)
        return 0 if self.ok else 1


def _a_model_line(line: str) -> bool:
    """A `deployment.env` line naming the deployment's models, by the refresh's own list
    (`scripts/refresh.py`'s `_MODEL_LINES`), which ADR-135 Amendment 17's `OSPREY_LOCAL_MODELS` joined."""
    from scripts import refresh

    return line.split("=", 1)[0] in refresh._MODEL_LINES


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    out = tmp_path / "deploy" / "generated" / "local-lite"
    out.mkdir(parents=True)
    (out / "deployment.env").write_text(SECRETS, encoding="utf-8")
    (out / "compose.yaml").write_text("services: {}\n", encoding="utf-8")
    tokens = tmp_path / "packages" / "design" / "tokens.css"
    tokens.parent.mkdir(parents=True)
    tokens.write_text(TOKENS, encoding="utf-8")
    # The theme is already current: written with the options the refresh itself derives from a deployment
    # with no `osprey.yaml` (N9 added the Glass's address and the help link to the page, so a theme
    # written with none is no longer the one refresh finds).
    write_login_theme(out, tokens_css=TOKENS, **login_theme_options(OspreyConfig()))
    return tmp_path


def _subcommands(calls: list[list[str]]) -> list[str]:
    """The compose verb of each call, e.g. build / up / exec / restart."""
    verbs = {"build", "up", "exec", "restart"}
    return [next(a for a in c if a in verbs) for c in calls]


def test_it_builds_the_owned_images_then_brings_the_stack_up_in_that_order(repo: Path) -> None:
    """Catches the original fault: `up` alone starts the old image."""
    run, register = Recorder(), Registrar()
    refresh.refresh(repo, run=run, register=register)
    assert _subcommands(run.calls) == ["build", "up"]
    out = repo / "deploy" / "generated" / "local-lite"
    for argv in run.calls:
        assert argv[argv.index("--env-file") + 1] == str(out / "deployment.env")
        assert argv[argv.index("-f") + 1] == str(out / "compose.yaml")
    assert run.calls[1][-3:] == ["up", "-d", "--wait"]


def test_it_never_renders_again_so_no_secret_changes(repo: Path) -> None:
    """Catches a refresh that calls `harness.apply`: that mints new passwords for stores that
    keep the old ones (the database, the identity provider), locking the owner out."""
    env = repo / "deploy" / "generated" / "local-lite" / "deployment.env"
    before = env.read_bytes()
    run = Recorder()
    refresh.refresh(repo, run=run, register=Registrar())
    assert env.read_bytes() == before
    assert not any("harness.apply" in " ".join(c) for c in run.calls)


def test_it_never_removes_volumes_or_forces_containers_to_be_recreated(repo: Path) -> None:
    """Catches a refresh that could destroy the owner's data: no `down`, no `-v`, no
    `--force-recreate`."""
    run = Recorder()
    refresh.refresh(repo, run=run, register=Registrar())
    flat = " ".join(" ".join(c) for c in run.calls)
    for forbidden in ("down", " -v", "--force-recreate", "--volumes", "prune"):
        assert forbidden not in flat


def test_an_unchanged_theme_does_not_restart_the_identity_provider(repo: Path) -> None:
    """Catches a restart on every start: it signs everyone out and removes registered accounts."""
    run = Recorder()
    refresh.refresh(repo, run=run, register=Registrar())
    assert "restart" not in _subcommands(run.calls)


def test_a_changed_theme_is_written_and_the_identity_provider_restarted_then_waited_on(
    repo: Path,
) -> None:
    """Catches the theme staying stale: Keycloak reads a mounted theme at start, so rewriting the
    files alone changes nothing on screen. And it serves each theme file from a gzip copy it keeps
    in the container (`kc-gzip-cache`), which a restart does not clear: found 31 October 2026, when
    the GOV.UK sign-in theme's rewritten script was served stale through the proxy after a restart
    (ADR-132 Amendment 2). The cache is cleared before the restart."""
    (repo / "packages" / "design" / "tokens.css").write_text(
        ":root { --brass: #aa8833; }\n", encoding="utf-8"
    )
    run = Recorder()
    refresh.refresh(repo, run=run, register=Registrar())
    written = (
        repo / "deploy/generated/local-lite" / THEME_DIRECTORY / THEME_NAME / "login/resources/css"
    ).joinpath("osprey.css")
    assert "#aa8833" in written.read_text(encoding="utf-8")
    assert _subcommands(run.calls) == ["build", "up", "exec", "restart", "up"]
    assert run.calls[2][-5:] == ["keycloak", "rm", "-rf", "--", KEYCLOAK_GZIP_CACHE]
    assert "keycloak" in run.calls[3]


def test_sign_in_accounts_are_registered_after_everything_has_been_restarted(repo: Path) -> None:
    """Catches the lost administrator: Keycloak's database is not persisted, so a restart removes
    the demo administrator while `deployment.env` still names their password."""
    (repo / "packages/design/tokens.css").write_text(":root {}\n", encoding="utf-8")
    events: list[str] = []
    run = Recorder()
    register = Registrar()
    original_call = run.__call__

    def tracking_run(argv: Sequence[str]) -> None:
        events.append("compose")
        original_call(argv)

    def tracking_register(argv: list[str]) -> int:
        events.append("register")
        return register(argv)

    refresh.refresh(repo, run=tracking_run, register=tracking_register)
    assert events[-1] == "register"
    assert events.count("register") == 1
    argv = register.calls[0]
    assert argv[argv.index("--out-root") + 1] == str(repo / "deploy" / "generated")
    assert argv[argv.index("--profile") + 1] == "local-lite"
    assert argv[argv.index("--keycloak-url") + 1] == "http://127.0.0.1:8081"


def test_a_failed_registration_is_reported_by_name_and_the_stack_is_left_up(repo: Path) -> None:
    """Catches a silent failure: the stack is up but nobody can sign in as the administrator, and
    the message must say which command repairs it."""
    with pytest.raises(refresh.RefreshFailed, match="ospreyflow repair-sign-in"):
        refresh.refresh(repo, run=Recorder(), register=Registrar(ok=False))


def test_a_failed_build_stops_before_anything_is_started(repo: Path) -> None:
    """Catches starting a half-updated stack after a broken build."""
    run = Recorder(fail_on="build")
    with pytest.raises(refresh.RefreshFailed):
        refresh.refresh(repo, run=run, register=Registrar())
    assert _subcommands(run.calls) == ["build"]


def test_with_no_rendered_deployment_it_says_what_to_run_instead_of_guessing(
    tmp_path: Path,
) -> None:
    run = Recorder()
    with pytest.raises(refresh.NothingToRefresh, match="harness.apply"):
        refresh.refresh(tmp_path, run=run, register=Registrar())
    assert run.calls == []


# --- ADR-095: the deployment's own models brought up to date, nothing else re-rendered ---------


def _rendered(repo: Path, extraction: str = "granite4:tiny-h") -> Path:
    """A deployment rendered before ADR-095: the developer stack's pull script, no route for the
    chosen model, no model lines in `deployment.env`, and secrets that must survive."""
    import yaml
    from harness.render import _OLLAMA_PULL_SCRIPT, render

    from schemas.deployment import ModelsConfig, OspreyConfig

    out = repo / "deploy" / "generated" / "local-lite"
    config = OspreyConfig(models=ModelsConfig(extraction=extraction))  # type: ignore[arg-type]
    artefacts = render(config, allow_unpinned=True).artefacts
    compose = artefacts["compose.yaml"]
    banner = compose[: compose.index("\nname:") + 1]
    document = yaml.safe_load(compose)
    # ADR-114 Amendment 7: the weights are pulled by the one-shot `ollama-models`, not the server.
    document["services"]["ollama-models"]["command"] = [
        _OLLAMA_PULL_SCRIPT.replace("wait\n", "exec sleep infinity\n")
    ]
    old = banner + yaml.safe_dump(document, sort_keys=False, default_flow_style=False)
    assert old != compose  # the old file really lacks the line
    (out / "compose.yaml").write_text(old, encoding="utf-8")
    env = "\n".join(
        line for line in artefacts["deployment.env"].splitlines() if not _a_model_line(line)
    )
    # Every secret the compose file requires, held as an applied deployment holds them (`render`
    # alone writes none, `harness.apply` mints them): refresh refuses a compose file Compose could
    # not interpolate (ADR-114 Amendment 39), which no applied deployment is.
    named = {line.partition("=")[0] for line in (env + "\n" + SECRETS).splitlines()}
    required = set(re.findall(r"\$\{([A-Za-z_][A-Za-z0-9_]*):\?", compose))
    held = "".join(f"{n}=held-{n.lower()}\n" for n in sorted(required - named))
    (out / "deployment.env").write_text(env + "\n" + SECRETS + held, encoding="utf-8")
    (out / "litellm.yaml").write_text("model_list: []\n", encoding="utf-8")
    # Every rendered deployment has its routing table; it is not what these cases are about.
    (out / "Caddyfile").write_text(artefacts["Caddyfile"], encoding="utf-8")
    # A file written before Ask had a model of its own (R129) holds no `models.ask`; dumped whole it
    # would name today's default, which an old file never did.
    (out / "osprey.yaml").write_text(
        yaml.safe_dump(
            config.model_dump(mode="json", exclude={"models": {"ask"}}), sort_keys=False
        ),
        encoding="utf-8",
    )
    return out


def test_the_chosen_models_are_brought_up_to_date_and_no_secret_changes(repo: Path) -> None:
    """Catches the gap found building ADR-095: refresh never renders, so a running deployment
    never learnt its extraction model, and the Conduit asked the proxy for a model it had no route
    to. Only the model parts change; every secret line stays byte for byte."""
    import yaml
    from harness.render import render, render_litellm_config

    from schemas.deployment import ModelsConfig, OspreyConfig

    out = _rendered(repo, "granite4:micro")
    secrets_before = [
        line for line in (out / "deployment.env").read_text().splitlines() if not _a_model_line(line)
    ]
    run = Recorder()
    refresh.refresh(repo, run=run, register=Registrar())

    config = OspreyConfig(models=ModelsConfig(extraction="granite4:micro"))
    assert (out / "compose.yaml").read_text() == render(config, allow_unpinned=True).artefacts[
        "compose.yaml"
    ]
    assert (out / "litellm.yaml").read_text() == render_litellm_config(config)
    env = (out / "deployment.env").read_text().splitlines()
    assert [line for line in env if not _a_model_line(line)] == secrets_before
    assert "OSPREY_EXTRACTION_MODEL=granite4:micro" in env
    services = yaml.safe_load((out / "compose.yaml").read_text())["services"]
    assert "pull_and_verify granite4:micro" in services["ollama-models"]["command"][0]
    assert services["ollama"]["command"] == ["serve"]  # the server itself never pulls
    # The new model fetched and waited on first (defect 9); then the proxy, which reads its routing
    # table at start: restarted after `up`, and waited on. Last, the search index rebuilt, as the
    # rendered deployment searches with OpenSearch (`test_refresh_search_rebuild.py`).
    assert _subcommands(run.calls) == ["build", "up", "exec", "up", "restart", "up", "exec"]
    assert run.calls[4][-1] == "litellm"


def test_start_build_writes_the_installed_models_line_back(repo: Path) -> None:
    """ADR-135 Amendment 17 (review2's S3): `refresh()` brings `OSPREY_LOCAL_MODELS` up to date from
    `osprey.yaml`'s `models.local`, as it does the other model lines. A key it strips and never writes
    back drops the line from every refreshed deployment, as this step's first build did."""
    import yaml

    out = _rendered(repo)
    document = yaml.safe_load((out / "osprey.yaml").read_text(encoding="utf-8"))
    document["models"]["local"] = ["granite4:small-h"]
    (out / "osprey.yaml").write_text(yaml.safe_dump(document, sort_keys=False), encoding="utf-8")
    refresh.refresh(repo, run=Recorder(), register=Registrar())
    env = (out / "deployment.env").read_text().splitlines()
    # The file names its extraction model and not Ask's, so Ask runs on it (Amendment 16).
    assert "OSPREY_LOCAL_MODELS=granite4:tiny-h,granite4:small-h" in env, env


def test_a_newly_chosen_model_is_fetched_and_waited_on_before_anything_that_uses_it_starts(
    repo: Path,
) -> None:
    """Defect 9 (ADR-114 Amendment 33, found on the first server): the gateway and the Conduit
    started on the new model while nothing had fetched it. `ollama-models` is started again by
    name, then waited on until its script idles, before the `up` that starts the rest; not forced,
    since its changed command is what makes Compose recreate it."""
    _rendered(repo, "granite4:micro")
    run = Recorder()
    refresh.refresh(repo, run=run, register=Registrar())
    fetch, wait = run.calls[1], run.calls[2]
    assert fetch[fetch.index("up") :] == ["up", "-d", "--no-deps", "ollama-models"]
    assert wait[wait.index("exec") : wait.index("exec") + 3] == ["exec", "-T", "ollama-models"]
    assert run.calls[3][-3:] == ["up", "-d", "--wait"]
    # Fetched once: the next start, with nothing changed, fetches nothing.
    again = Recorder()
    refresh.refresh(repo, run=again, register=Registrar())
    assert not any("ollama-models" in c for c in again.calls)


def test_a_refused_download_stops_before_the_rest_starts(repo: Path) -> None:
    _rendered(repo, "granite4:micro")
    run = Recorder(fail_on="exec")
    with pytest.raises(refresh.RefreshFailed, match="ollama-models"):
        refresh.refresh(repo, run=run, register=Registrar())
    assert _subcommands(run.calls) == ["build", "up", "exec"]


def test_bringing_the_models_up_to_date_twice_changes_nothing_the_second_time(repo: Path) -> None:
    out = _rendered(repo)
    refresh.refresh(repo, run=Recorder(), register=Registrar())
    before = {p.name: p.read_bytes() for p in out.iterdir() if p.is_file()}
    run = Recorder()
    refresh.refresh(repo, run=run, register=Registrar())
    assert {p.name: p.read_bytes() for p in out.iterdir() if p.is_file()} == before
    assert _subcommands(run.calls) == ["build", "up", "exec"]  # the search index rebuilt


def test_the_glass_settings_are_brought_up_to_date(repo: Path) -> None:
    """Found deploying ADR-115 E1: `/deployment.json` gained the deployment's marking, and refresh,
    which never renders, left the old file — so the signed-out page drew no strip. It holds no
    secret, so it is written as the checkout renders it; nothing restarts (it is read per visit)."""
    import json

    import yaml
    from harness.site import render_glass_settings

    from schemas.deployment import OspreyConfig

    out = _rendered(repo)
    refresh.refresh(repo, run=Recorder(), register=Registrar())  # the models settled first
    config_path = out / "osprey.yaml"
    raw = yaml.safe_load(config_path.read_text(encoding="utf-8"))
    raw.setdefault("governance", {})["marking"] = "OFFICIAL"
    config_path.write_text(yaml.safe_dump(raw, sort_keys=False), encoding="utf-8")
    (out / "glass.json").write_text(
        json.dumps({"identity_provider": "http://id.ospreyflow.localhost", "realm": "osprey"}),
        encoding="utf-8",
    )
    run = Recorder()
    refresh.refresh(repo, run=run, register=Registrar())
    written = (out / "glass.json").read_text(encoding="utf-8")
    assert written == render_glass_settings(OspreyConfig.model_validate(raw))
    assert json.loads(written)["marking"] == "OFFICIAL"
    assert _subcommands(run.calls) == ["build", "up", "exec"]  # the search index rebuilt


def test_the_proxys_routing_table_is_brought_up_to_date_and_the_proxy_restarted(repo: Path) -> None:
    """ADR-132 Amendment 2: a deployment switched to the GOV.UK brand needs `/assets/govuk/` routed
    on its `id.` name, and refresh, which never rendered the Caddyfile, left the old table, so the
    sign-in page would have loaded with no GOV.UK stylesheet. The proxy reads its table at start."""
    import yaml
    from harness.render import render

    from schemas.deployment import OspreyConfig

    out = _rendered(repo)
    refresh.refresh(repo, run=Recorder(), register=Registrar())  # the models settled first
    config_path = out / "osprey.yaml"
    raw = yaml.safe_load(config_path.read_text(encoding="utf-8"))
    raw["appearance"] = {"brand": "govuk", "service_name": "Prison Intelligence"}
    config_path.write_text(yaml.safe_dump(raw, sort_keys=False), encoding="utf-8")
    run = Recorder()
    refresh.refresh(repo, run=run, register=Registrar())
    wanted = render(OspreyConfig.model_validate(raw), resolver=lambda _i: None, allow_unpinned=True)
    written = (out / "Caddyfile").read_text(encoding="utf-8")
    assert written == wanted.artefacts["Caddyfile"]
    assert "handle /assets/govuk/*" in written
    assert ["restart", "proxy"] in [call[-2:] for call in run.calls]


@pytest.mark.parametrize("identity", [True, False])
def test_a_govuk_deployment_whose_sign_in_theme_has_no_switch_key_gets_it_when_refreshed(
    repo: Path, identity: bool
) -> None:
    """PL7c round 8 (the owner's ruling of 23 November 2026): a settings object with no `govukIdentity` key means off, so a
    GOV.UK deployment made before the switch existed draws no GOV.UK identity until its theme is rewritten. Refresh is one of
    the paths that rewrites it (`_theme_changed` writes whenever a file differs; `ospreyflow start --build` and `update`'s
    files step both run it). The shape on disk: the settings line the renderer wrote before the switch, four keys. With the
    identity on, the deployment is built from the checkout, which the pulled `local-lite` fixture is not (refresh refuses
    the identity there in words), so that case runs the theme step refresh runs, `_theme_changed`; the off case runs the
    whole `refresh.refresh`."""
    import json

    import yaml
    from harness.keycloak_theme import GOVUK_CHROME_SCRIPT, login_theme_options

    from schemas.deployment import OspreyConfig

    out = _rendered(repo)
    config_path = out / "osprey.yaml"
    raw = yaml.safe_load(config_path.read_text(encoding="utf-8"))
    raw["appearance"] = {
        "brand": "govuk",
        "service_name": "Prison Intelligence",
        "govuk_identity": identity,
    }
    config_path.write_text(yaml.safe_dump(raw, sort_keys=False), encoding="utf-8")
    # The theme as it was before this version: the chrome script's settings line holds no switch key.
    write_login_theme(
        out, tokens_css=TOKENS, **login_theme_options(OspreyConfig.model_validate(raw))
    )
    chrome = out / THEME_DIRECTORY / THEME_NAME / GOVUK_CHROME_SCRIPT
    prefix = "window.OSPREY_GOVUK = "
    line, _, rest = chrome.read_text(encoding="utf-8").partition("\n")
    settings = json.loads(line.removeprefix(prefix).rstrip(";"))
    assert settings.pop("govukIdentity") is identity
    chrome.write_text(f"{prefix}{json.dumps(settings)};\n{rest}", encoding="utf-8")
    assert "govukIdentity" not in chrome.read_text(encoding="utf-8").split("\n", 1)[0]

    run = Recorder()
    if identity:
        assert refresh._theme_changed(out, repo) is True
    else:
        refresh.refresh(repo, run=run, register=Registrar())
        assert "restart" in _subcommands(run.calls)  # Keycloak reads the theme at start

    after = chrome.read_text(encoding="utf-8").split("\n", 1)[0].removeprefix(prefix).rstrip(";")
    assert json.loads(after)["govukIdentity"] is identity


# --- services a later render adds reach an existing deployment (ADR-098 decision 2) -------------


def test_a_service_added_since_the_deployment_was_rendered_is_brought_in_and_nothing_else_moves(
    repo: Path,
) -> None:
    """Catches the gap found adding the recogniser: refresh never renders, so a deployment made
    before `ner` existed would never run it, and the Conduit would never be told where it is. The
    new service and the Conduit's new setting are added; every existing service and every secret
    stays byte for byte."""
    import yaml

    out = _rendered(repo)
    document = yaml.safe_load((out / "compose.yaml").read_text())
    document["services"].pop("ner")
    document["services"]["api"]["environment"].pop("OSPREY_RECOGNISER_URL")
    document["services"]["api"]["environment"]["OSPREY_LOCAL_SETTING"] = "kept"
    text = (out / "compose.yaml").read_text()
    banner = text[: text.index("\nname:") + 1]
    (out / "compose.yaml").write_text(banner + yaml.safe_dump(document, sort_keys=False))
    before = yaml.safe_load((out / "compose.yaml").read_text())
    secrets_before = (out / "deployment.env").read_text()

    refresh.refresh(repo, run=Recorder(), register=Registrar())

    after = yaml.safe_load((out / "compose.yaml").read_text())
    assert "ner" in after["services"]
    assert after["services"]["api"]["environment"]["OSPREY_RECOGNISER_URL"] == "http://ner:8000"
    # What the deployment already had is left exactly as it was, including a local setting.
    assert after["services"]["api"]["environment"]["OSPREY_LOCAL_SETTING"] == "kept"
    for name, service in before["services"].items():
        if name in {"api", "ollama-models"}:  # the model step brings its pull up to date
            continue
        assert after["services"][name] == service
    assert (out / "deployment.env").read_text().splitlines()[: len(secrets_before.splitlines())]
    assert [
        line for line in (out / "deployment.env").read_text().splitlines() if not _a_model_line(line)
    ] == [line for line in secrets_before.splitlines() if not _a_model_line(line)]


def test_a_new_owned_service_is_built_like_the_deployments_others_when_it_was_rendered_to_build(
    repo: Path,
) -> None:
    """Found running it on the owner's deployment: `apply --build` builds the owned images from
    the checkout but leaves the copied `osprey.yaml` without `source_path`, so refresh rendered the
    recogniser in pull mode, a registry image that does not exist (`denied`). A deployment whose
    owned services build from source gets the new one built from source too."""
    import yaml
    from harness.render import render

    from schemas.deployment import OspreyConfig

    out = _rendered(repo)
    for dockerfile in (
        "apps/pages/Dockerfile",
        "services/api/Dockerfile",
        "services/ingest/Dockerfile",
        "services/ner/Dockerfile",
        "deploy/litellm/Dockerfile",  # the model gateway is ours too (21 November 2026)
    ):
        (repo / dockerfile).parent.mkdir(parents=True, exist_ok=True)
        (repo / dockerfile).write_text("FROM scratch\n", encoding="utf-8")
    building = OspreyConfig().model_copy(
        update={
            "components": OspreyConfig().components.model_copy(update={"source_path": str(repo)})
        }
    )
    document = yaml.safe_load(render(building, allow_unpinned=True).artefacts["compose.yaml"])
    document["services"].pop("ner")
    text = (out / "compose.yaml").read_text()
    banner = text[: text.index("\nname:") + 1]
    (out / "compose.yaml").write_text(banner + yaml.safe_dump(document, sort_keys=False))

    refresh.refresh(repo, run=Recorder(), register=Registrar())

    ner = yaml.safe_load((out / "compose.yaml").read_text())["services"]["ner"]
    assert ner["image"] == "osprey/ner:local"
    assert ner["build"]["dockerfile"] == "services/ner/Dockerfile"


def _pinned_before(out: Path) -> None:
    """The deployment as rendered before ADR-101: ArcadeDB 25.5.1, without the Groovy engine, with
    an operator's own setting beside it and the lock naming the old tag."""
    import yaml

    text = (out / "compose.yaml").read_text()
    banner = text[: text.index("\nname:") + 1]
    document = yaml.safe_load(text)
    arcadedb = document["services"]["arcadedb"]
    arcadedb["image"] = "arcadedata/arcadedb:25.5.1"
    arcadedb["environment"]["JAVA_OPTS"] = (
        "-Darcadedb.server.rootPassword=${OSPREY_ARCADEDB_PASSWORD:?}"
    )
    arcadedb["environment"]["OPERATOR_SETTING"] = "kept"
    arcadedb["healthcheck"]["test"] = ["CMD-SHELL", "curl -fsS http://127.0.0.1:2480/api/v1/ready"]
    (out / "compose.yaml").write_text(banner + yaml.safe_dump(document, sort_keys=False))
    lock = (out / "versions.lock").read_text() if (out / "versions.lock").exists() else ""
    (out / "versions.lock").write_text(
        lock + "images:\n- service: arcadedb\n  repository: arcadedata/arcadedb\n  tag: 25.5.1\n"
        "  digest: unresolved\n  source: unresolved\n"
    )


def test_a_third_party_service_moves_to_the_checkouts_pin_with_its_launch_options(
    repo: Path,
) -> None:
    """ADR-101: refresh never renders, so a store the checkout moved to a new version (ArcadeDB
    26.10.1, whose Gremlin needs `-Darcadedb.gremlin.engine=groovy`) stayed on the old one. The
    service takes the rendered image and the rendered values of the settings the render names; a
    setting of the operator's own stays, no secret changes, and the lock names the new tag."""
    import yaml
    from harness.render import load_config, render

    out = _rendered(repo)
    _pinned_before(out)
    secrets_before = (out / "deployment.env").read_text()
    before = yaml.safe_load((out / "compose.yaml").read_text())

    refresh.refresh(repo, run=Recorder(), register=Registrar())

    wanted = yaml.safe_load(
        render(load_config(out / "osprey.yaml"), allow_unpinned=True).artefacts["compose.yaml"]
    )["services"]["arcadedb"]
    after = yaml.safe_load((out / "compose.yaml").read_text())
    arcadedb = after["services"]["arcadedb"]
    assert arcadedb["image"] == wanted["image"] != "arcadedata/arcadedb:25.5.1"
    assert arcadedb["environment"]["JAVA_OPTS"] == wanted["environment"]["JAVA_OPTS"]
    assert arcadedb["environment"]["OPERATOR_SETTING"] == "kept"
    # A new version's probe comes with it (26.10.1's image has no `curl`).
    assert arcadedb["healthcheck"] == wanted["healthcheck"]
    for name, service in before["services"].items():
        if name in {"arcadedb", "ollama-models"}:  # the model step brings its pull up to date
            continue
        assert after["services"][name] == service
    lock = yaml.safe_load((out / "versions.lock").read_text())
    (entry,) = [i for i in lock["images"] if i["service"] == "arcadedb"]
    assert entry["tag"] == wanted["image"].rsplit(":", 1)[1]
    assert [
        line for line in (out / "deployment.env").read_text().splitlines() if not _a_model_line(line)
    ] == [line for line in secrets_before.splitlines() if not _a_model_line(line)]


def test_an_operators_edit_to_a_service_on_the_checkouts_pin_stays(repo: Path) -> None:
    """The move happens only when the pin changed: an operator's heap or option on a store already
    at the checkout's version is theirs."""
    import yaml

    out = _rendered(repo)
    text = (out / "compose.yaml").read_text()
    banner = text[: text.index("\nname:") + 1]
    document = yaml.safe_load(text)
    document["services"]["arcadedb"]["environment"]["JAVA_OPTS"] = "-Doperator=own"
    (out / "compose.yaml").write_text(banner + yaml.safe_dump(document, sort_keys=False))

    refresh.refresh(repo, run=Recorder(), register=Registrar())

    after = yaml.safe_load((out / "compose.yaml").read_text())
    assert after["services"]["arcadedb"]["environment"]["JAVA_OPTS"] == "-Doperator=own"


def test_a_service_running_an_image_built_here_is_never_moved_to_a_registry(repo: Path) -> None:
    """Found refreshing the owner's deployment for ADR-111 Amendment 4: report-sync runs the
    Conduit's own image, built from the checkout, and has no `build` of its own. The step that moves
    a store to the checkout's pinned version rendered the copied `osprey.yaml` (no `source_path`) in
    pull mode, saw `osprey/api:local` differ from `ghcr.io/ospreyflow/api:<commit>`, and moved
    report-sync to a registry image that does not exist (`denied`)."""
    import yaml
    from harness.render import render

    from schemas.deployment import OspreyConfig

    out = repo / "deploy" / "generated" / "local-lite"
    for dockerfile in ("apps/pages/Dockerfile", "services/api/Dockerfile",
                       "services/ingest/Dockerfile", "services/ner/Dockerfile",
                       "deploy/litellm/Dockerfile"):  # fmt: skip
        (repo / dockerfile).parent.mkdir(parents=True, exist_ok=True)
        (repo / dockerfile).write_text("FROM scratch\n", encoding="utf-8")
    settings = {"reporting": {"sync": True}}
    (out / "osprey.yaml").write_text(yaml.safe_dump(settings), encoding="utf-8")
    plain = OspreyConfig.model_validate(settings)
    building = plain.model_copy(
        update={"components": plain.components.model_copy(update={"source_path": str(repo)})}
    )
    compose = render(building, allow_unpinned=True).artefacts["compose.yaml"]
    (out / "compose.yaml").write_text(compose, encoding="utf-8")
    required = sorted(set(re.findall(r"\$\{([A-Za-z_][A-Za-z0-9_]*):\?", compose)))
    with (out / "deployment.env").open("a", encoding="utf-8") as env:  # as applied: every secret
        env.writelines(f"{name}=held-{name.lower()}\n" for name in required)
    assert yaml.safe_load(compose)["services"]["report-sync"]["image"] == "osprey/api:local"

    refresh.refresh(repo, run=Recorder(), register=Registrar())

    after = yaml.safe_load((out / "compose.yaml").read_text())["services"]
    assert after["report-sync"]["image"] == "osprey/api:local"
    assert after["api"]["image"] == "osprey/api:local"


# --- the model gateway: the publisher's image, until this checkout builds OspreyFlow's own ---------

#: The gateway's image in every deployment rendered before PL13b, built from source or not: the
#: publisher's, by digest (the one the render named, in `harness/render.py`, until 21 November 2026).
_PUBLISHERS_GATEWAY = (
    "ghcr.io/berriai/litellm@sha256:"
    "d295634e09c648dcdb72c4cc2dd226f5fb87823a73e88cbbed6f205e4deb044b"
)


def _gateway_before_pl13b(repo: Path, *, from_source: bool) -> Path:
    """A deployment as `apply` left it before the gateway became our own image: the render's own
    compose file and lock, with the gateway's stanza as the old render wrote it (the publisher's
    image by digest, no `build`, no `env_file`; the rest of the stanza is what the new render
    gives it, which `test_own_gateway_image.py` holds equal) and an operator's own setting beside
    the rest. Mirrors `apply --build`: the copied `osprey.yaml` carries no `source_path`, so the
    mode is read from the Conduit's own `build`."""
    import yaml
    from harness.render import render

    from schemas.deployment import OspreyConfig

    out = repo / "deploy" / "generated" / "local-lite"
    for dockerfile in (
        "apps/pages/Dockerfile",
        "services/api/Dockerfile",
        "services/ingest/Dockerfile",
        "services/ner/Dockerfile",
        "deploy/litellm/Dockerfile",
    ):
        (repo / dockerfile).parent.mkdir(parents=True, exist_ok=True)
        (repo / dockerfile).write_text("FROM scratch\n", encoding="utf-8")
    plain = OspreyConfig()
    (out / "osprey.yaml").write_text(
        yaml.safe_dump(plain.model_dump(mode="json"), sort_keys=False), encoding="utf-8"
    )
    config = (
        plain.model_copy(
            update={"components": plain.components.model_copy(update={"source_path": str(repo)})}
        )
        if from_source
        else plain
    )
    artefacts = render(config, allow_unpinned=True).artefacts
    document = yaml.safe_load(artefacts["compose.yaml"])
    gateway = document["services"]["litellm"]
    assert "env_file" not in gateway
    assert ("build" in gateway) is from_source
    gateway.pop("build", None)
    gateway["image"] = _PUBLISHERS_GATEWAY
    gateway["environment"]["OPERATOR_SETTING"] = "kept"
    text = artefacts["compose.yaml"]
    (out / "compose.yaml").write_text(
        text[: text.index("\nname:") + 1]
        + yaml.safe_dump(document, sort_keys=False, default_flow_style=False),
        encoding="utf-8",
    )
    lock = yaml.safe_load(artefacts["versions.lock"])
    for row in lock["images"]:
        if row["service"] == "litellm":
            row.clear()
            row.update(
                service="litellm",
                repository="ghcr.io/berriai/litellm",
                tag="",
                digest=_PUBLISHERS_GATEWAY.partition("@")[2],
                source="reference",
            )
    (out / "versions.lock").write_text(yaml.safe_dump(lock, sort_keys=False), encoding="utf-8")
    required = sorted(set(re.findall(r"\$\{([A-Za-z_][A-Za-z0-9_]*):\?", text)))
    with (out / "deployment.env").open("a", encoding="utf-8") as env:  # as applied: every secret
        env.writelines(f"{name}=held-{name.lower()}\n" for name in required)
    return out


def test_a_deployment_built_from_source_moves_its_gateway_to_the_one_we_build(repo: Path) -> None:
    """The finding of PL13b's round 3: `refresh` changed an existing service only when the render
    pulls it (`_pins_moved` skips every service with a `build`), and added only services the
    deployment lacks, so `git pull` and `ospreyflow start --build` left every deployment built from
    source on the publisher's image, with the commercial folder, for ever. The stanza becomes the
    render's own (our image and its `build`), the operator's settings and the rest stay, and the
    gateway is given no `env_file`, which would hand it the whole deployment's secrets."""
    import yaml

    out = _gateway_before_pl13b(repo, from_source=True)
    before = yaml.safe_load((out / "compose.yaml").read_text())["services"]
    secrets_before = (out / "deployment.env").read_text()

    recorder = Recorder()
    refresh.refresh(repo, run=recorder, register=Registrar())

    after = yaml.safe_load((out / "compose.yaml").read_text())["services"]
    gateway = after["litellm"]
    assert gateway["image"] == "osprey/litellm:local"
    assert gateway["build"] == {"context": "../../../deploy/litellm", "dockerfile": "Dockerfile"}
    assert "env_file" not in gateway
    assert gateway["environment"]["OPERATOR_SETTING"] == "kept"
    for key in set(before["litellm"]) - {"image", "build"}:
        assert gateway[key] == before["litellm"][key], key
    for name, service in before.items():
        if name not in {"litellm", "ollama-models"}:  # the model step brings its pull up to date
            assert after[name] == service, name
    assert "berriai" not in (out / "compose.yaml").read_text()
    # The build step that follows the files builds it: it is a service with a `build` now.
    assert "build" in _subcommands(recorder.calls)
    lock = yaml.safe_load((out / "versions.lock").read_text())["images"]
    (row,) = [r for r in lock if r["service"] == "litellm"]
    assert row["repository"] == "osprey/litellm"
    assert row["digest"] == row["source"] == "local-build"
    assert row["dockerfile"] == "Dockerfile" and row["build_context"].endswith("deploy/litellm")
    assert "berriai" not in (out / "versions.lock").read_text()
    # No secret is written or changed by it.
    env_after = (out / "deployment.env").read_text().splitlines()
    assert set(secrets_before.splitlines()) <= set(env_after)


def _pages_built_with(repo: Path, *, identity: bool) -> Path:
    """A deployment built from source (`apply --build`: the copied `osprey.yaml` carries no `source_path`, the mode is
    read from the Conduit's own `build`) whose compose file was rendered with the GOV.UK identity switch as given."""
    import yaml

    out = _gateway_before_pl13b(repo, from_source=True)
    config = yaml.safe_load((out / "osprey.yaml").read_text())
    config["appearance"] = {"brand": "govuk", "govuk_identity": identity}
    (out / "osprey.yaml").write_text(yaml.safe_dump(config), encoding="utf-8")
    return out


def _pages_build(out: Path) -> dict:
    import yaml

    return yaml.safe_load((out / "compose.yaml").read_text())["services"]["pages"]["build"]


def _pages_image(out: Path) -> str:
    import yaml

    return yaml.safe_load((out / "compose.yaml").read_text())["services"]["pages"]["image"]


def _pages_lock_tag(out: Path) -> str:
    import yaml

    rows = yaml.safe_load((out / "versions.lock").read_text())["images"]
    return next(r["tag"] for r in rows if r["service"] == "pages")


def test_turning_the_identity_on_reaches_the_pages_build_of_a_deployment_built_from_source(
    repo: Path,
) -> None:
    """A finding of PL7c's round 3: `_pins_moved` skipped every service that already had a `build`, so the new argument
    never reached the stanza, the default image was rebuilt and the type fell back to arial in silence. Since 0.7.5 (D2,
    D3) the page service is the one build the switch reaches (`harness.render.GOVUK_IDENTITY_SERVICES`)."""
    out = _pages_built_with(repo, identity=True)
    assert "args" not in _pages_build(out)  # as the render before the switch left it

    refresh.refresh(repo, run=Recorder(), register=Registrar())

    assert _pages_build(out)["args"] == {"OSPREY_GOVUK_IDENTITY": "1"}
    # Round 4: the image is per deployment as the switch is, so the stanza's tag and the lock's row move with the argument
    # (the tag the default build holds would otherwise be rebuilt over, or run, by a deployment that wants the other).
    assert _pages_image(out) == "osprey/pages:local-govuk"
    assert _pages_lock_tag(out) == "local-govuk"


def test_turning_the_identity_off_takes_the_argument_off_and_leaves_an_operators_own(
    repo: Path,
) -> None:
    import yaml

    out = _pages_built_with(repo, identity=True)
    refresh.refresh(repo, run=Recorder(), register=Registrar())
    assert "OSPREY_GOVUK_IDENTITY" in _pages_build(out)["args"]
    document = yaml.safe_load((out / "compose.yaml").read_text())
    document["services"]["pages"]["build"]["args"]["OPERATOR_ARG"] = "kept"
    text = (out / "compose.yaml").read_text()
    (out / "compose.yaml").write_text(
        text[: text.index("\nname:") + 1] + yaml.safe_dump(document, sort_keys=False)
    )
    config = yaml.safe_load((out / "osprey.yaml").read_text())
    config["appearance"] = {"brand": "govuk", "govuk_identity": False}
    (out / "osprey.yaml").write_text(yaml.safe_dump(config), encoding="utf-8")

    refresh.refresh(repo, run=Recorder(), register=Registrar())

    assert _pages_build(out)["args"] == {"OPERATOR_ARG": "kept"}
    assert _pages_image(out) == "osprey/pages:local"
    assert _pages_lock_tag(out) == "local"


def test_a_deployment_with_the_identity_off_keeps_a_pages_build_with_no_args_as_it_was(
    repo: Path,
) -> None:
    out = _pages_built_with(repo, identity=False)
    before = (out / "compose.yaml").read_text()
    refresh.refresh(repo, run=Recorder(), register=Registrar())
    assert "args" not in _pages_build(out)
    assert "OSPREY_GOVUK_IDENTITY" not in (out / "compose.yaml").read_text()
    assert before.count("pages") == (out / "compose.yaml").read_text().count("pages")


def _pulled_with_identity(repo: Path, *, identity: bool) -> Path:
    """A deployment installed from a release (no `build` on any service, so refresh keeps it in pull mode) whose
    `osprey.yaml` has the GOV.UK identity switch as given."""
    import yaml

    out = _gateway_before_pl13b(repo, from_source=False)
    config = yaml.safe_load((out / "osprey.yaml").read_text())
    config["appearance"] = {"brand": "govuk", "govuk_identity": identity}
    (out / "osprey.yaml").write_text(yaml.safe_dump(config), encoding="utf-8")
    return out


def test_refresh_refuses_in_words_a_pulled_deployment_with_the_identity_on(repo: Path) -> None:
    """The finding of PL7c's round 5: refresh does not go through `render()`, so a deployment that pulls the release's
    images with the switch on had its workspace image moved to `<sha>-govuk`, which no release publishes, and failed on
    a missing image with none of the render's words. It says the render's words, and writes and runs nothing."""
    out = _pulled_with_identity(repo, identity=True)
    compose_before = (out / "compose.yaml").read_text()
    lock_before = (out / "versions.lock").read_text()
    recorder = Recorder()

    with pytest.raises(refresh.RefreshFailed, match="appearance.govuk_identity is on"):
        refresh.refresh(repo, run=recorder, register=Registrar())

    assert recorder.calls == []
    assert (out / "compose.yaml").read_text() == compose_before
    assert (out / "versions.lock").read_text() == lock_before
    assert "-govuk" not in compose_before + (out / "compose.yaml").read_text()


def test_the_files_only_refresh_of_an_update_refuses_the_same_deployment_in_words(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """`ospreyflow update` runs `refresh --files-only`: its exit code is 1, with the words on stderr."""
    out = _pulled_with_identity(repo, identity=True)
    compose_before = (out / "compose.yaml").read_text()

    code = refresh.main(["--files-only"], repo_root=repo)

    assert code == 1
    assert "appearance.govuk_identity is on" in capsys.readouterr().err
    assert (out / "compose.yaml").read_text() == compose_before


def test_a_pulled_deployment_with_the_identity_off_is_not_refused(repo: Path) -> None:
    out = _pulled_with_identity(repo, identity=False)
    refresh.refresh(repo, run=Recorder(), register=Registrar())
    assert "-govuk" not in (out / "compose.yaml").read_text()


def test_moving_the_gateway_twice_changes_nothing_the_second_time(repo: Path) -> None:
    out = _gateway_before_pl13b(repo, from_source=True)
    refresh.refresh(repo, run=Recorder(), register=Registrar())
    compose_once = (out / "compose.yaml").read_text()
    assert "image: osprey/litellm:local" in compose_once  # it moved, so this is not a no-op
    lock_once = (out / "versions.lock").read_text()

    refresh.refresh(repo, run=Recorder(), register=Registrar())

    assert (out / "compose.yaml").read_text() == compose_once
    assert (out / "versions.lock").read_text() == lock_once


def test_a_gateway_already_built_here_keeps_an_operators_edit(repo: Path) -> None:
    """Only a gateway that is not built here is converted: one already ours is the operator's."""
    import yaml

    out = _gateway_before_pl13b(repo, from_source=True)
    refresh.refresh(repo, run=Recorder(), register=Registrar())
    document = yaml.safe_load((out / "compose.yaml").read_text())
    document["services"]["litellm"]["environment"]["OPERATOR_SETTING"] = "edited"
    text = (out / "compose.yaml").read_text()
    (out / "compose.yaml").write_text(
        text[: text.index("\nname:") + 1] + yaml.safe_dump(document, sort_keys=False)
    )

    refresh.refresh(repo, run=Recorder(), register=Registrar())

    after = yaml.safe_load((out / "compose.yaml").read_text())["services"]["litellm"]
    assert after["environment"]["OPERATOR_SETTING"] == "edited"
    assert after["image"] == "osprey/litellm:local"


def test_a_deployment_installed_from_a_release_moves_its_gateway_to_our_registry_image(
    repo: Path,
) -> None:
    """The pull-mode half of the same move: no `build`, the image the render names."""
    import yaml
    from harness.render import load_config, render

    out = _gateway_before_pl13b(repo, from_source=False)

    refresh.refresh(repo, run=Recorder(), register=Registrar())

    wanted = yaml.safe_load(
        render(load_config(out / "osprey.yaml"), allow_unpinned=True).artefacts["compose.yaml"]
    )["services"]["litellm"]
    gateway = yaml.safe_load((out / "compose.yaml").read_text())["services"]["litellm"]
    assert gateway["image"] == wanted["image"]
    assert gateway["image"].startswith("ghcr.io/ospreyflow/litellm:")
    assert "build" not in gateway and "env_file" not in gateway
    assert gateway["environment"]["OPERATOR_SETTING"] == "kept"


# --- a deployment rendered before the internal network (ADR-114 Amendment 7) ------------------


def _before_the_internal_network(repo: Path) -> Path:
    """A deployment rendered before Amendment 7: no networks of its own (every service on the
    default one), no model-download steps, and the Ollama server pulling its own weights — the
    shape of the owner's deployment on 13 October 2026, where a refresh broke it."""
    import yaml
    from harness.render import _OLLAMA_PULL_SCRIPT

    out = _rendered(repo)
    text = (out / "compose.yaml").read_text()
    banner = text[: text.index("\nname:") + 1]
    document = yaml.safe_load(text)
    document.pop("networks")
    for service in document["services"].values():
        service.pop("networks", None)
    for step in ("ollama-models", "whisper-models"):
        document["services"].pop(step)
    document["services"]["ollama"]["entrypoint"] = ["/bin/sh", "-c"]
    document["services"]["ollama"]["command"] = [_OLLAMA_PULL_SCRIPT]
    document["services"].pop("ner")  # a service this checkout adds that the deployment lacks
    (out / "compose.yaml").write_text(banner + yaml.safe_dump(document, sort_keys=False))
    return out


def test_a_deployment_before_the_internal_network_is_not_given_half_of_it(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Found deploying 13 October 2026: refresh copied the two model-download steps, with their
    `networks`, into a deployment that defines none, and `docker compose build` refused the file.
    They come with the layout a fresh render brings, so they are left out and named; a service
    that is simply new still arrives, on the default network like the rest."""
    import yaml

    out = _before_the_internal_network(repo)
    refresh.refresh(repo, run=Recorder(), register=Registrar())

    after = yaml.safe_load((out / "compose.yaml").read_text())
    assert "networks" not in after
    assert {"ollama-models", "whisper-models"}.isdisjoint(after["services"])
    assert "ner" in after["services"] and "networks" not in after["services"]["ner"]
    assert all("networks" not in s for s in after["services"].values())
    said = capsys.readouterr().out
    assert "ollama-models" in said and "whisper-models" in said and "Amendment 7" in said


def test_before_the_internal_network_the_server_still_pulls_the_chosen_model(repo: Path) -> None:
    import yaml
    from harness.render import load_config, render_ollama_pull_script

    out = _before_the_internal_network(repo)
    raw = yaml.safe_load((out / "osprey.yaml").read_text())
    raw["models"]["extraction"] = "granite4:micro"
    (out / "osprey.yaml").write_text(yaml.safe_dump(raw, sort_keys=False))
    refresh.refresh(repo, run=Recorder(), register=Registrar())

    ollama = yaml.safe_load((out / "compose.yaml").read_text())["services"]["ollama"]
    assert ollama["command"] == [render_ollama_pull_script(load_config(out / "osprey.yaml"))]
    assert "pull_and_verify granite4:micro" in ollama["command"][0]


# --- the version and the update notice reach a deployment rendered before them (Amendment 8) ---


def test_the_version_and_the_state_folder_reach_an_existing_deployment(repo: Path) -> None:
    """Refresh never renders, so a deployment made before B5 would never learn its version nor
    see the notice. The Conduit's version line is kept current, its read-only `state/` mount
    added, and the folder made (Docker would otherwise make it, as root, and a check could not
    write there)."""
    import yaml
    from harness.render import load_config, release_version

    out = _rendered(repo)
    text = (out / "compose.yaml").read_text()
    banner = text[: text.index("\nname:") + 1]
    document = yaml.safe_load(text)
    document["services"]["api"]["volumes"].remove("./state:/var/lib/osprey/state:ro")
    (out / "compose.yaml").write_text(banner + yaml.safe_dump(document, sort_keys=False))
    env = [
        line
        for line in (out / "deployment.env").read_text().splitlines()
        if not line.startswith(("OSPREY_RELEASE_VERSION=", "OSPREY_STATE_DIR="))
    ]
    (out / "deployment.env").write_text("\n".join(env + ["OSPREY_RELEASE_VERSION=v0.0.1"]) + "\n")

    refresh.refresh(repo, run=Recorder(), register=Registrar())

    api = yaml.safe_load((out / "compose.yaml").read_text())["services"]["api"]
    assert "./state:/var/lib/osprey/state:ro" in api["volumes"]
    lines = (out / "deployment.env").read_text().splitlines()
    version = release_version(load_config(out / "osprey.yaml"))
    assert lines.count(f"OSPREY_RELEASE_VERSION={version}") == 1
    assert not any(line == "OSPREY_RELEASE_VERSION=v0.0.1" for line in lines)
    assert "OSPREY_STATE_DIR=/var/lib/osprey/state" in lines
    assert (out / "state").is_dir()


def test_the_post_ingest_resolution_switch_reaches_an_existing_deployment(repo: Path) -> None:
    """ADR-127 Amendment 35, found on the owner's deployment: refresh never renders, so a deployment
    made before Amendment 33 never got `OSPREY_POST_INGEST_RESOLUTION`, and the Conduit took its
    default, on, whatever the deployment's `osprey.yaml` said. Set off, the line reads off; set back
    on, it reads on; either way exactly once, and no secret moves."""
    import yaml

    out = _rendered(repo)
    env = [
        line
        for line in (out / "deployment.env").read_text().splitlines()
        if not line.startswith("OSPREY_POST_INGEST_RESOLUTION=")
    ]
    (out / "deployment.env").write_text("\n".join(env) + "\n")
    config = yaml.safe_load((out / "osprey.yaml").read_text())

    for setting, wanted in ((False, "off"), (True, "on")):
        config["components"]["post_ingest_resolution"] = setting
        (out / "osprey.yaml").write_text(yaml.safe_dump(config, sort_keys=False))

        refresh.refresh(repo, run=Recorder(), register=Registrar())

        lines = (out / "deployment.env").read_text().splitlines()
        switch = [line for line in lines if line.startswith("OSPREY_POST_INGEST_RESOLUTION=")]
        assert switch == [f"OSPREY_POST_INGEST_RESOLUTION={wanted}"]
        assert "OSPREY_POSTGRES_PASSWORD=pg-secret-77" in lines


def test_files_only_brings_the_files_up_to_date_and_runs_nothing(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """ADR-114 Amendment 8 point 6a: `update` runs the new checkout's refresh for its files alone,
    then pins the release's images itself and brings the stack up once. It must start, build and
    restart nothing, and say which services must restart for what changed."""
    import json

    out = _rendered(repo, "granite4:micro")
    changed = refresh.files_up_to_date(repo)
    assert changed == {"proxy_changed": True, "theme_changed": False, "routing_changed": False}
    assert "pull_and_verify granite4:micro" in (out / "compose.yaml").read_text()
    # The pass above restarted nothing, so the restart it found is still owed (ADR-114 Amendment
    # 39's pending record): `--files-only` hands it to `update`, and it stays owed until `update`
    # has done its restarts and cleared the record (the lane review of the carries, item 7).
    for owed in (True, True, False):
        if not owed:  # as `update` does once its restarts are done
            (out / "state" / refresh.PENDING_RESTARTS).unlink()
        assert refresh.main(["--files-only"], repo_root=repo) == 0
        said = capsys.readouterr().out.strip().splitlines()[-1]
        assert json.loads(said) == {
            "proxy_changed": owed,
            "theme_changed": False,
            "routing_changed": False,
        }


def _proxy_published_bare(out: Path, ports: list[str]) -> None:
    """The deployment as rendered before S10: the proxy's ports with no host address."""
    import yaml

    text = (out / "compose.yaml").read_text()
    banner = text[: text.index("\nname:") + 1]
    document = yaml.safe_load(text)
    document["services"]["proxy"]["ports"] = ports
    (out / "compose.yaml").write_text(banner + yaml.safe_dump(document, sort_keys=False))


def test_a_lite_deployment_rendered_before_s10_is_published_on_loopback_at_its_next_start(
    repo: Path,
) -> None:
    """S10 (`05_DEPLOYMENT.md` §7): found at the step 11 rehearsal, both of the owner's Lite
    deployments still published `80:8080` on every interface after `start --build`, because refresh
    never rewrites a service the deployment already has. Each bare port gains `127.0.0.1`; the
    operator's own port number and an address already given stay as they are."""
    import yaml

    out = _rendered(repo)
    _proxy_published_bare(
        out,
        [
            "8081:8080",
            "${OSPREY_API_PORT:-8000}:8000",
            "127.0.0.1:${OSPREY_ARCADEDB_PORT:-2480}:2480",
        ],
    )

    refresh.refresh(repo, run=Recorder(), register=Registrar())

    after = yaml.safe_load((out / "compose.yaml").read_text())
    assert after["services"]["proxy"]["ports"] == [
        "127.0.0.1:8081:8080",
        "127.0.0.1:${OSPREY_API_PORT:-8000}:8000",
        "127.0.0.1:${OSPREY_ARCADEDB_PORT:-2480}:2480",
    ]
    assert "OSPREY_POSTGRES_PASSWORD=pg-secret-77" in (out / "deployment.env").read_text()


def test_a_deployment_reached_by_other_people_keeps_its_ports_on_every_interface(
    repo: Path,
) -> None:
    """Small and Enterprise are reached by other people (S10): their 80 and 443 stay on every
    interface, so refresh adds no address to them (planted: binding every profile)."""
    import yaml

    out = _rendered(repo)
    raw = yaml.safe_load((out / "osprey.yaml").read_text())
    raw["profile"] = "small"
    raw.setdefault("network", {})["public_origin"] = "https://osprey.example.org"
    (out / "osprey.yaml").write_text(yaml.safe_dump(raw, sort_keys=False))
    _proxy_published_bare(out, ["80:80", "443:443"])

    refresh._published_on_loopback(out)

    after = yaml.safe_load((out / "compose.yaml").read_text())
    assert after["services"]["proxy"]["ports"] == ["80:80", "443:443"]


# --- step 20 unit 10 (4 November): an update keeps a release's own registry -----------------------


def _installed_from_a_release(out: Path, registry: str) -> dict[str, str]:
    """The deployment as an install from a release leaves it: each owned service runs the release's
    image from the user repository's registry, pinned by digest, and the lock names them there."""
    import yaml

    text = (out / "compose.yaml").read_text()
    banner = text[: text.index("\nname:") + 1]
    document = yaml.safe_load(text)
    pinned: dict[str, str] = {}
    rows = []
    for number, name in enumerate(("api", "pages", "ingest", "ner"), start=1):
        service = document["services"][name]
        service.pop("build", None)
        digest = f"sha256:{number:064x}"
        pinned[name] = f"{registry}/{name}@{digest}"
        service["image"] = pinned[name]
        rows.append(f"- service: {name}\n  repository: {registry}/{name}\n  tag: abc\n"
                    f"  digest: {digest}\n  source: registry\n")  # fmt: skip
    (out / "compose.yaml").write_text(banner + yaml.safe_dump(document, sort_keys=False))
    (out / "versions.lock").write_text("images:\n" + "".join(rows))
    return pinned


def test_an_update_keeps_the_owned_images_in_the_releases_own_registry(
    repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Red before 4 November: `update` brings the files up to date with `refresh --files-only`,
    whose render named the owned images in the built-in registry (`ghcr.io/ospreyflow`), not the
    release's (`ghcr.io/aykr`). They no longer matched the lock, were left unpinned, and the pull
    asked for `ghcr.io/ospreyflow/api:<sha>`, which the registry refused ("denied"), so every update
    of a release install rolled back. `apply` takes the registry from the lock; so must this."""
    import yaml
    from harness.update import pin_images

    monkeypatch.delenv("OSPREY_IMAGE_REGISTRY", raising=False)
    out = _rendered(repo)
    pinned = _installed_from_a_release(out, "ghcr.io/acme")

    refresh.files_up_to_date(repo)
    pin_images(out, (out / "versions.lock").read_text())

    services = yaml.safe_load((out / "compose.yaml").read_text())["services"]
    assert {name: services[name]["image"] for name in pinned} == pinned


# --- ADR-114 Amendment 35: the stores' named volumes reach a deployment rendered before them ------


def _without_store_volumes(out: Path) -> None:
    """The deployment as rendered up to v0.4.10: the stores on their images' anonymous volumes."""
    import yaml
    from harness.render import STORE_VOLUMES

    text = (out / "compose.yaml").read_text()
    banner = text[: text.index("\nname:") + 1]
    document = yaml.safe_load(text)
    for row in STORE_VOLUMES:
        service = document["services"].get(row.service)
        if service is None:
            continue
        service["volumes"] = [v for v in service.get("volumes", []) if not v.startswith(row.volume)]
        if not service["volumes"]:
            del service["volumes"]
        document["volumes"].pop(row.volume, None)
    (out / "compose.yaml").write_text(banner + yaml.safe_dump(document, sort_keys=False))


def test_the_stores_named_volumes_reach_a_deployment_rendered_before_them(repo: Path) -> None:
    """`update` and `start --build` take the deployment's files from `files_up_to_date`; without
    this the stores would stay on anonymous volumes for ever on every existing deployment."""
    import yaml

    out = _rendered(repo)
    rendered = yaml.safe_load((out / "compose.yaml").read_text())
    _without_store_volumes(out)
    refresh.files_up_to_date(repo)
    after = yaml.safe_load((out / "compose.yaml").read_text())
    for service in ("postgres", "arcadedb", "valkey", "opensearch"):
        assert sorted(after["services"][service].get("volumes", [])) == sorted(
            rendered["services"][service].get("volumes", [])
        ), service
    assert after["volumes"] == rendered["volumes"]
    before = (out / "compose.yaml").read_bytes()
    refresh.files_up_to_date(repo)
    assert (out / "compose.yaml").read_bytes() == before, "a second time changes nothing"


def test_start_build_moves_the_stores_before_it_starts_them(
    repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The move after the build (the images it may need are there) and before anything is
    started; a refused move starts nothing."""
    from harness import store_volumes

    run = Recorder()

    def move(compose_file: Path, **kwargs: object) -> store_volumes.Moved:
        run.calls.append(["move", str(compose_file)])
        return store_volumes.Moved()

    monkeypatch.setattr(refresh.store_volumes, "move", move)
    refresh.refresh(repo, run=run, register=Registrar())
    order = [
        c[0] if c[0] == "move" else next(a for a in c if a in {"build", "up"}) for c in run.calls
    ]
    assert order == ["build", "move", "up"]

    def refuse(compose_file: Path, **kwargs: object) -> store_volumes.Moved:
        raise store_volumes.StoresNotMoved("postgres: No space left on device", stopped=True)

    monkeypatch.setattr(refresh.store_volumes, "move", refuse)
    again = Recorder()
    with pytest.raises(refresh.RefreshFailed, match="No space left on device"):
        refresh.refresh(repo, run=again, register=Registrar())
    assert not any("up" in c for c in again.calls)


def test_a_refused_move_puts_back_every_file_start_build_wrote(
    repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """ADR-114 Amendment 35 point 7, as found on the first server: a refused move left the compose
    file naming the stores' new volumes, so the next `start` brought them up empty beside their
    data. Every file is put back byte for byte, the compose file included, and the words say so.
    (`tests/harness/test_store_volumes.py` drives the same through its Docker stand-in, and the
    next `start` with it.)"""
    from harness import store_volumes

    out = _rendered(repo)
    _without_store_volumes(out)
    before = {p: p.read_bytes() for p in out.rglob("*") if p.is_file()}

    def refuse(compose_file: Path, **kwargs: object) -> store_volumes.Moved:
        assert b"postgres-data:" in compose_file.read_bytes(), "the move sees the named volumes"
        raise store_volumes.StoresNotMoved("postgres: No space left on device", stopped=True)

    monkeypatch.setattr(refresh.store_volumes, "move", refuse)
    with pytest.raises(refresh.RefreshFailed) as refused:
        refresh.refresh(repo, run=Recorder(), register=Registrar())
    assert {p: p.read_bytes() for p in out.rglob("*") if p.is_file()} == before
    assert "the deployment's files are as they were" in str(refused.value)
    assert "ospreyflow start starts it on that data" in str(refused.value)


@pytest.mark.parametrize("linked", ["compose.yaml", "deployment.env"])
def test_a_refused_move_puts_back_a_symlinked_file_through_its_link(
    repo: Path,
    tmp_path_factory: pytest.TempPathFactory,
    monkeypatch: pytest.MonkeyPatch,
    linked: str,
) -> None:
    """The orchestrator's review of c5209b1, item 3: refresh writes through a symlinked
    `compose.yaml` or `deployment.env` (the carries), but `FilesHeld` held no symlink, so a refused
    stores' move left the linked compose file naming the new volumes while the words said the files
    were as they were (Amendment 35 point 7). The link stays a link and its target is put back."""
    from harness import store_volumes

    out = _rendered(repo)
    _without_store_volumes(out)
    real = tmp_path_factory.mktemp("kept-elsewhere") / linked
    (out / linked).rename(real)
    (out / linked).symlink_to(real)
    before = real.read_bytes()

    def refuse(compose_file: Path, **kwargs: object) -> store_volumes.Moved:
        assert b"postgres-data:" in compose_file.read_bytes(), "the move sees the named volumes"
        raise store_volumes.StoresNotMoved("postgres: No space left on device", stopped=True)

    monkeypatch.setattr(refresh.store_volumes, "move", refuse)
    with pytest.raises(refresh.RefreshFailed) as refused:
        refresh.refresh(repo, run=Recorder(), register=Registrar())
    assert "the deployment's files are as they were" in str(refused.value)
    assert (out / linked).is_symlink() and (out / linked).resolve() == real.resolve()
    assert real.read_bytes() == before


# --- ADR-114 Amendment 43: PostgreSQL's connections reach a deployment rendered before them ------


def test_postgres_connections_reach_a_deployment_rendered_before_them(repo: Path) -> None:
    """`update` and `start --build` keep the deployment's compose file; without this a deployed
    Small would keep the image's 100 connections however often it was updated, while its gateway's
    pool (in `litellm.yaml`, written whole) moved on."""
    import yaml

    out = _rendered(repo)
    rendered = yaml.safe_load((out / "compose.yaml").read_text())
    text = (out / "compose.yaml").read_text()
    banner = text[: text.index("\nname:") + 1]
    document = yaml.safe_load(text)
    del document["services"]["postgres"]["command"]
    del document["services"]["keycloak"]["environment"]["KC_DB_POOL_MAX_SIZE"]
    (out / "compose.yaml").write_text(banner + yaml.safe_dump(document, sort_keys=False))

    refresh.files_up_to_date(repo)
    after = yaml.safe_load((out / "compose.yaml").read_text())
    assert after["services"]["postgres"]["command"] == rendered["services"]["postgres"]["command"]
    assert (
        after["services"]["keycloak"]["environment"]["KC_DB_POOL_MAX_SIZE"]
        == rendered["services"]["keycloak"]["environment"]["KC_DB_POOL_MAX_SIZE"]
    )
    assert (out / "compose.yaml").read_text().startswith(banner)
    # Safe to repeat: a deployment already as rendered is not written again.
    before = (out / "compose.yaml").read_bytes()
    refresh.files_up_to_date(repo)
    assert (out / "compose.yaml").read_bytes() == before
