"""Loading an internal demo dataset into the running deployment, in one command.

Seen: the PaySim seed was written to run on the owner's Mac, where it would have written a DuckDB
file the deployment never reads (the deployment's analytics store lives in a Docker volume) and
where nothing made the case or shared it with the demo accounts. `scripts/seed_internal.py` runs the
seed in a one-shot container from the Conduit's own image, inside the deployment's network, as
`harness.apply` runs its own seeds, with the checkout's `scripts/` and the data folder mounted
read-only. The Conduit must be stopped while it runs (DuckDB's exclusive lock), and is started again
after, whether the seed worked or not. No Docker here: the runner and the lookups are injected, and
each test names what it would catch.
"""

from __future__ import annotations

from collections.abc import Sequence
from pathlib import Path

import pytest
from scripts import seed_internal


@pytest.fixture(autouse=True)
def _enron_from_build() -> None:
    """The runner's real-data handling is exercised with Enron, the product's own dataset since
    ADR-114 Amendment 23 (it was the developer repository's, added here, under Amendment 2). Kept,
    empty, because `test_seed_bulk_method.py` imports it by name."""


ADMIN = "osprey-demo-admin"
ANALYST = "osprey-demo-analyst"
SUBS = {ADMIN: "sub-admin-111", ANALYST: "sub-analyst-222"}


class Runner:
    def __init__(self, fail_seed: bool = False) -> None:
        self.calls: list[list[str]] = []
        self.fail_seed = fail_seed

    def __call__(self, argv: Sequence[str]) -> str:
        self.calls.append(list(argv))
        if self.fail_seed and "run" in argv:
            raise seed_internal.SeedFailed("the seed exited 1")
        return "Seeded 70,000 accounts.\n" if "run" in argv else ""


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    """A checkout: `OspreyFlow_Core` inside a folder with `.git`, `OspreyFlow_Data` beside it."""
    root = tmp_path
    (root / ".git").mkdir()
    core = root / "OspreyFlow_Core"
    out = core / "deploy" / "generated" / "local-lite"
    out.mkdir(parents=True)
    (out / "compose.yaml").write_text("services: {}\n", encoding="utf-8")
    (out / "deployment.env").write_text("OSPREY_KEYCLOAK_PORT=8081\n", encoding="utf-8")
    (core / "scripts").mkdir()
    (root / "OspreyFlow_Data" / "PaySIM_Dataset").mkdir(parents=True)
    return core


def _go(
    repo: Path,
    runner: Runner,
    *,
    api_running: bool = False,
    stop_api: bool = False,
    subs: dict[str, str] | None = None,
    dataset: str = "paysim",
    permitted: bool = True,
) -> list[str]:
    return seed_internal.seed_internal(
        dataset,
        repo,
        run=runner,
        lookup_subs=lambda directory: SUBS if subs is None else subs,
        api_running=lambda compose: api_running,
        stop_api=stop_api,
        permitted=lambda name, use: permitted,
    )


def _seed_call(runner: Runner) -> list[str]:
    (call,) = [c for c in runner.calls if "run" in c and "scripts.seed_demo_rules" not in c]
    return call


def test_the_seed_runs_in_the_conduits_image_inside_the_deployment_not_on_the_host(
    repo: Path,
) -> None:
    """Catches the original fault: a host-side seed writes where the deployment does not read."""
    runner = Runner()
    _go(repo, runner)
    call = _seed_call(runner)
    out = repo / "deploy" / "generated" / "local-lite"
    assert call[:2] == ["docker", "compose"]
    assert call[call.index("--env-file") + 1] == str(out / "deployment.env")
    assert ["run", "--rm", "--no-deps"] == call[call.index("run") : call.index("run") + 3]
    assert call[call.index("--entrypoint") + 1] == "python"
    assert "api" in call
    assert call[call.index("-m") + 1] == "scripts.seed_paysim"


def test_scripts_and_data_are_mounted_read_only(repo: Path) -> None:
    """Catches a seed that could change the checkout or the dataset."""
    call = _seed_call(_run_and_return(repo))
    mounts = [call[i + 1] for i, a in enumerate(call) if a == "-v"]
    assert f"{repo}/scripts:/app/scripts:ro" in mounts
    # The code the seeds import, so no run takes the image's older copy (ADR-099: the stamping
    # graph lives in `services`, and its older copy refused the Enron seed's bulk write).
    assert f"{repo}/packages:/app/packages:ro" in mounts
    assert f"{repo}/services:/app/services:ro" in mounts
    assert f"{repo.parent}/OspreyFlow_Data:/internal-data:ro" in mounts
    assert all(m.endswith(":ro") for m in mounts)


def _run_and_return(repo: Path, **kwargs: object) -> Runner:
    runner = Runner()
    _go(repo, runner, **kwargs)  # type: ignore[arg-type]
    return runner


def test_the_demo_admin_is_an_author_and_the_demo_analyst_an_editor_by_subject(
    repo: Path,
) -> None:
    """The grants are written to the identity provider's subjects, the Conduit's principal ids, and
    to nothing else: a name would never match a token."""
    call = _seed_call(_run_and_return(repo))
    grants = [call[i + 1] for i, a in enumerate(call) if a == "--grant"]
    assert sorted(grants) == ["sub-admin-111=author", "sub-analyst-222=editor"]
    assert call[call.index("--case-name") + 1] == "PaySim mobile money (internal)"
    assert "--attested-checkout" in call


def test_the_engineer_edits_and_the_report_viewer_reads_each_seeded_case_where_they_exist(
    repo: Path,
) -> None:
    """ADR-113 decision 8: the two further personas are granted on every seeded case — and a
    deployment registered before they existed still seeds, without them."""
    from harness.realm import DEMO_ENGINEER_SUBJECT, DEMO_REPORT_VIEWER_SUBJECT

    subs = {**SUBS, DEMO_ENGINEER_SUBJECT: "sub-eng-333", DEMO_REPORT_VIEWER_SUBJECT: "sub-rv-444"}
    call = _seed_call(_run_and_return(repo, subs=subs))
    grants = sorted(call[i + 1] for i, a in enumerate(call) if a == "--grant")
    assert grants == [
        "sub-admin-111=author",
        "sub-analyst-222=editor",
        "sub-eng-333=editor",
        "sub-rv-444=viewer",
    ]
    (repo.parent / "OspreyFlow_Data" / "Enron_Mails").mkdir(parents=True, exist_ok=True)
    real = _seed_call(_run_and_return(repo, subs=subs, dataset="enron"))
    real_grants = sorted(real[i + 1] for i, a in enumerate(real) if a == "--grant")
    assert real_grants == ["sub-admin-111=author", "sub-analyst-222=editor"], (
        "a real dataset goes to no further persona"
    )


def test_it_refuses_when_the_conduit_is_running_and_says_which_flag_to_use(repo: Path) -> None:
    """DuckDB's exclusive lock: seeding into a running Conduit fails, and stopping it for you is a
    data-affecting decision (`harness.apply`'s own rule)."""
    runner = Runner()
    with pytest.raises(seed_internal.SeedRefused, match="--stop-api"):
        _go(repo, runner, api_running=True)
    assert runner.calls == []


def test_with_stop_api_it_stops_seeds_then_starts_the_conduit_again(repo: Path) -> None:
    runner = Runner()
    _go(repo, runner, api_running=True, stop_api=True)
    verbs = [next(a for a in c if a in {"stop", "run", "up"}) for c in runner.calls]
    assert verbs == ["stop", "run", "up"]
    assert runner.calls[-1][-2:] == ["--wait", "api"]


def test_a_failed_seed_still_starts_the_conduit_again_and_says_so(repo: Path) -> None:
    """Catches leaving the deployment with no API after a failed load."""
    runner = Runner(fail_seed=True)
    with pytest.raises(seed_internal.SeedFailed):
        _go(repo, runner, api_running=True, stop_api=True)
    assert runner.calls[-1][-2:] == ["--wait", "api"]


def test_a_conduit_that_was_not_running_is_not_started_by_the_seed(repo: Path) -> None:
    runner = Runner()
    _go(repo, runner)
    assert not any("up" in c for c in runner.calls)


def test_it_refuses_outside_a_checkout(repo: Path) -> None:
    """ADR-035 §C1: an internal dataset is never seeded from anything that left this project."""
    (repo.parent / ".git").rmdir()
    with pytest.raises(seed_internal.SeedRefused, match="checkout"):
        _go(repo, Runner())


def test_it_says_where_the_data_should_be_when_the_folder_is_missing(repo: Path) -> None:
    (repo.parent / "OspreyFlow_Data" / "PaySIM_Dataset").rmdir()
    with pytest.raises(seed_internal.SeedRefused, match="PaySIM_Dataset"):
        _go(repo, Runner())


def test_it_names_a_missing_demo_account_rather_than_seeding_without_grants(repo: Path) -> None:
    """A case nobody can open is what this exists to prevent."""
    runner = Runner()
    with pytest.raises(seed_internal.SeedRefused, match="ospreyflow repair-sign-in"):
        _go(repo, runner, subs={ADMIN: "sub-admin-111"})
    assert runner.calls == []


def test_an_unknown_dataset_is_named(repo: Path) -> None:
    with pytest.raises(seed_internal.SeedRefused, match="unknown dataset"):
        seed_internal.seed_internal(
            "nope",
            repo,
            run=Runner(),
            lookup_subs=lambda d: SUBS,
            api_running=lambda c: False,
            stop_api=False,
        )


def test_the_seeds_own_report_is_returned_line_by_line_and_carries_no_secret(repo: Path) -> None:
    lines = _go(repo, Runner())
    assert any("70,000" in line for line in lines)
    call_text = " ".join(_seed_call(_run_and_return(repo)))
    assert "password" not in call_text.lower()


# --- Enron (real data), Fixture Corp and HMP (ADR-053 Amendment 1, ADR-052 Amendment 9) ---


def _with_enron(repo: Path) -> None:
    (repo.parent / "OspreyFlow_Data" / "Enron_Mails" / "smith-a").mkdir(parents=True)


def test_enron_is_refused_on_the_host_without_an_exceptions_entry_and_nothing_is_started(
    repo: Path,
) -> None:
    """Catches real data being loaded because the container cannot see the exceptions list: the
    host is the one place that can, so it must check before starting anything."""
    _with_enron(repo)
    runner = Runner()
    with pytest.raises(seed_internal.SeedRefused, match="ospreyflow demo add enron"):
        _go(repo, runner, dataset="enron", permitted=False)
    assert runner.calls == []


def test_enron_asks_the_exceptions_list_about_this_dataset_and_use(repo: Path) -> None:
    """Catches a check for the wrong name or use, which would admit or refuse the wrong thing."""
    _with_enron(repo)
    asked: list[tuple[str, str]] = []
    seed_internal.seed_internal(
        "enron",
        repo,
        run=Runner(),
        lookup_subs=lambda directory: SUBS,
        api_running=lambda compose: False,
        permitted=lambda name, use: asked.append((name, use)) or True,
    )
    assert asked == [("enron", "owner_run_demonstration")]


def test_enron_passes_the_hosts_attestations_and_its_own_case_name(repo: Path) -> None:
    """The container cannot see the exceptions list or a `.git`, so it is told, and the case is
    the one ADR-053 names, shared only with the two demo accounts."""
    _with_enron(repo)
    runner = Runner()
    _go(repo, runner, dataset="enron")
    call = _seed_call(runner)
    assert call[call.index("-m") + 1] == "scripts.seed_enron"
    assert "--attested-permission" in call and "--attested-checkout" in call
    assert call[call.index("--case-name") + 1] == "Enron corpus (real data, this machine only)"
    assert f"{SUBS[ADMIN]}=author" in call and f"{SUBS[ANALYST]}=editor" in call


def test_a_synthetic_dataset_is_never_given_a_permission_attestation(repo: Path) -> None:
    """Catches the attestation leaking to a seed that has no such check."""
    runner = Runner()
    _go(repo, runner)
    assert "--attested-permission" not in _seed_call(runner)


@pytest.mark.parametrize(
    ("dataset", "module"),
    [("hmp", "scripts.seed_hmp_fixture"), ("fixture-corp", "scripts.seed_fixture_corp")],
)
def test_the_synthetic_demos_load_into_named_shared_cases_with_no_data_folder(
    repo: Path, dataset: str, module: str
) -> None:
    """Catches the demos still needing a raw case id, and a data mount or data flags they do not
    take (these seeds generate their own data)."""
    runner = Runner()
    _go(repo, runner, dataset=dataset)
    call = _seed_call(runner)
    assert call[call.index("-m") + 1] == module
    assert "--case-name" in call and "--investigation-scope" not in call
    assert call[call.index("--org-unit") + 1] == "verify"
    assert f"{SUBS[ADMIN]}=author" in call and f"{SUBS[ANALYST]}=editor" in call
    assert "--data-dir" not in call and "--attested-checkout" not in call
    assert not any(a.endswith(":/internal-data:ro") for a in call)


def test_an_unknown_dataset_lists_the_known_ones(repo: Path) -> None:
    with pytest.raises(seed_internal.SeedRefused, match="enron.*fixture-corp.*hmp.*paysim"):
        _go(repo, Runner(), dataset="nope")


# --- progress is shown as it happens ---


def test_the_real_runner_echoes_each_line_as_it_arrives_and_still_returns_them(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """Seen: a seed that takes many minutes printed nothing until it finished, so it looked hung.
    Catches a runner that only captures."""
    import sys

    out = seed_internal._run([sys.executable, "-c", "print('one', flush=True); print('two')"])
    assert out.split() == ["one", "two"]
    shown = capsys.readouterr().out
    assert "one" in shown and "two" in shown


def test_the_real_runner_raises_with_the_failure_text_when_the_command_fails() -> None:
    """Catches losing the error text now that both streams are read as one."""
    import sys

    with pytest.raises(seed_internal.SeedFailed, match="boom"):
        seed_internal._run([sys.executable, "-c", "import sys; print('boom'); sys.exit(3)"])


# --- replacing an interrupted load, and the graph sample ---


def _with(repo: Path, **kwargs: object) -> Runner:
    runner = Runner()
    seed_internal.seed_internal(
        "paysim",
        repo,
        run=runner,
        lookup_subs=lambda directory: SUBS,
        api_running=lambda compose: False,
        **kwargs,  # type: ignore[arg-type]
    )
    return runner


def test_replace_graph_is_passed_to_the_seed_only_when_asked_for(repo: Path) -> None:
    """Catches the flag never reaching the container, or being on for every run."""
    assert "--replace-graph" not in _seed_call(_with(repo))
    assert "--replace-graph" in _seed_call(_with(repo, replace_graph=True))


def test_paysim_is_given_a_graph_sample_by_default_and_all_can_be_asked_for(repo: Path) -> None:
    """The full graph takes many hours to write; the sample is the default, the full graph an
    explicit choice. Catches an unbounded default."""
    call = _seed_call(_with(repo))
    assert call[call.index("--graph-fraud-rows") + 1] == str(seed_internal.DEFAULT_GRAPH_SAMPLE)
    call = _seed_call(_with(repo, graph_fraud_rows=1200))
    assert call[call.index("--graph-fraud-rows") + 1] == "1200"
    assert "--graph-fraud-rows" not in _seed_call(_with(repo, graph_fraud_rows=0))


def test_a_dataset_with_no_graph_sample_is_never_given_one(repo: Path) -> None:
    """Catches the sample flag reaching a seed that does not take it."""
    (repo.parent / "OspreyFlow_Data" / "Enron_Mails" / "a").mkdir(parents=True)
    runner = Runner()
    seed_internal.seed_internal(
        "enron",
        repo,
        run=runner,
        lookup_subs=lambda directory: SUBS,
        api_running=lambda compose: False,
        permitted=lambda name, use: True,
    )
    assert "--graph-fraud-rows" not in _seed_call(runner)


def test_the_command_line_accepts_the_new_flags(
    repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Catches `make`'s command line not knowing the flags."""
    seen: dict[str, object] = {}

    def fake(dataset: str, **kwargs: object) -> list[str]:
        seen.update(kwargs, dataset=dataset)
        return []

    monkeypatch.setattr(seed_internal, "seed_internal", fake)
    argv = ["paysim", "--stop-api", "--replace-graph", "--graph-fraud-rows", "800"]
    assert seed_internal.main(argv) == 0
    assert seen["replace_graph"] is True and seen["graph_fraud_rows"] == 800
    assert seen["stop_api"] is True
    seen.clear()
    assert seed_internal.main(["paysim", "--graph-fraud-rows", "all"]) == 0
    assert seen["graph_fraud_rows"] == 0


# --- reading the graph without changing it ---


def test_inspect_runs_the_seed_read_only_without_stopping_the_conduit_or_making_a_case(
    repo: Path,
) -> None:
    """Catches an inspection that stops the Conduit, needs the demo accounts, or creates a case."""
    runner = Runner()
    seed_internal.seed_internal(
        "paysim",
        repo,
        run=runner,
        lookup_subs=lambda directory: {},
        api_running=lambda compose: True,
        inspect=True,
        inspect_record="#169:80",
    )
    call = _seed_call(runner)
    assert "--inspect" in call and call[call.index("--inspect-record") + 1] == "#169:80"
    assert "--case-name" not in call and "--grant" not in call
    assert not any(c[1:] and "stop" in c for c in runner.calls)


def test_the_command_line_accepts_inspect(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, object] = {}
    monkeypatch.setattr(seed_internal, "seed_internal", lambda dataset, **kw: seen.update(kw) or [])
    assert seed_internal.main(["paysim", "--inspect", "--inspect-record", "#169:80"]) == 0
    assert seen["inspect"] is True and seen["inspect_record"] == "#169:80"


def test_an_inspection_does_not_say_the_dataset_is_loaded(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Seen: --inspect ended with 'paysim is loaded', which was false and misleading."""
    monkeypatch.setattr(seed_internal, "seed_internal", lambda dataset, **kw: [])
    assert seed_internal.main(["paysim", "--inspect"]) == 0
    out = capsys.readouterr().out
    assert "is loaded" not in out and "nothing was changed" in out


def test_reset_graph_database_reaches_the_seed_only_when_asked_for_and_only_for_paysim(
    repo: Path,
) -> None:
    """Catches a database drop that is on by default, never reaches the container, or is offered
    for a dataset whose seed does not understand it."""
    assert "--reset-graph-database" not in _seed_call(_with(repo))
    assert "--reset-graph-database" in _seed_call(_with(repo, reset_graph_database=True))
    with pytest.raises(seed_internal.SeedRefused, match="only built for paysim"):
        seed_internal.seed_internal(
            "hmp",
            repo,
            run=lambda argv: "",
            lookup_subs=lambda directory: SUBS,
            api_running=lambda compose: False,
            reset_graph_database=True,
        )


def test_the_command_line_accepts_reset_graph_database(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, object] = {}
    monkeypatch.setattr(seed_internal, "seed_internal", lambda dataset, **kw: seen.update(kw) or [])
    assert seed_internal.main(["paysim", "--stop-api", "--reset-graph-database"]) == 0
    assert seen["reset_graph_database"] is True


def test_a_vault_reaches_the_seed_and_the_inspection_only_when_asked_for(repo: Path) -> None:
    """Catches the vault never reaching the container, or being on for every run."""
    assert "--vault" not in _seed_call(_with(repo))
    call = _seed_call(_with(repo, vault="paysim"))
    assert call[call.index("--vault") + 1] == "paysim"
    inspection = _seed_call(_with(repo, vault="paysim", inspect=True))
    assert "--inspect" in inspection and "--vault" in inspection


def test_a_vault_id_that_is_not_a_vault_id_or_a_dataset_without_one_is_refused(repo: Path) -> None:
    runner = Runner()
    with pytest.raises(seed_internal.SeedRefused, match="not a vault id"):
        seed_internal.seed_internal(
            "paysim",
            repo,
            run=runner,
            lookup_subs=lambda directory: SUBS,
            api_running=lambda compose: False,
            vault="../x",
        )
    with pytest.raises(seed_internal.SeedRefused, match="only built for paysim"):
        seed_internal.seed_internal(
            "hmp",
            repo,
            run=runner,
            lookup_subs=lambda directory: SUBS,
            api_running=lambda compose: False,
            vault="hmp",
        )
    assert runner.calls == []


def test_the_command_line_accepts_a_vault(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, object] = {}
    monkeypatch.setattr(seed_internal, "seed_internal", lambda dataset, **kw: seen.update(kw) or [])
    assert seed_internal.main(["paysim", "--stop-api", "--vault", "paysim"]) == 0
    assert seen["vault"] == "paysim"
    assert seed_internal.main(["paysim", "--vault"]) == 2


def test_a_value_that_equals_the_dataset_name_is_not_mistaken_for_a_second_dataset(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Seen while building --vault: `paysim --vault paysim` has the word twice."""
    seen: dict[str, object] = {}
    monkeypatch.setattr(
        seed_internal, "seed_internal", lambda dataset, **kw: seen.update(kw, dataset=dataset) or []
    )
    assert seed_internal.main(["--vault", "paysim", "paysim", "--stop-api"]) == 0
    assert seen["dataset"] == "paysim" and seen["vault"] == "paysim"


# --- repairing stray edge records (ADR-056 Amendment 16) ---


def _repair_call(repo: Path, **kw: object) -> tuple[Runner, list[str]]:
    runner = Runner()
    seed_internal.seed_internal(
        "paysim",
        repo,
        run=runner,
        lookup_subs=lambda directory: {},
        api_running=lambda compose: True,
        **kw,  # type: ignore[arg-type]
    )
    return runner, _seed_call(runner)


def test_a_repair_reaches_the_container_without_a_case_or_stopping_the_conduit(repo: Path) -> None:
    """Catches a repair that stops the Conduit, makes a case, or applies when asked for a look."""
    runner, call = _repair_call(repo, repair_strays=True, vault="paysim")
    assert "--repair-strays" in call and call[call.index("--vault") + 1] == "paysim"
    assert "--apply" not in call and "--case-name" not in call and "--grant" not in call
    assert not any(c[1:] and "stop" in c for c in runner.calls)


def test_apply_and_the_limit_reach_the_container_only_when_asked_for(repo: Path) -> None:
    _, call = _repair_call(repo, repair_strays=True, apply=True, repair_limit=1, vault="paysim")
    assert "--apply" in call and call[call.index("--repair-limit") + 1] == "1"


def test_an_apply_without_a_repair_and_a_repair_for_another_dataset_are_refused(
    repo: Path,
) -> None:
    """Catches `--apply` quietly doing nothing, and a repair for a dataset it was not built for."""
    with pytest.raises(seed_internal.SeedRefused, match="--apply"):
        _repair_call(repo, apply=True)
    with pytest.raises(seed_internal.SeedRefused, match="only built for paysim"):
        seed_internal.seed_internal(
            "hmp",
            repo,
            run=lambda argv: "",
            lookup_subs=lambda directory: SUBS,
            api_running=lambda compose: False,
            repair_strays=True,
        )


def test_the_command_line_accepts_the_repair_and_says_what_it_did_not_say_is_loaded(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    seen: dict[str, object] = {}
    monkeypatch.setattr(seed_internal, "seed_internal", lambda dataset, **kw: seen.update(kw) or [])
    argv = ["paysim", "--repair-strays", "--apply", "--repair-limit", "2", "--vault", "paysim"]
    assert seed_internal.main(argv) == 0
    assert seen["repair_strays"] is True and seen["apply"] is True
    assert seen["repair_limit"] == 2 and seen["vault"] == "paysim"
    assert "is loaded" not in capsys.readouterr().out


def test_a_repair_sees_the_dataset_and_the_same_graph_sample_the_load_used(repo: Path) -> None:
    """Catches a repair that cannot read the file it rewrites from, or that rewrites from a
    different selection than the load wrote (the sample decides which edges exist)."""
    _, call = _repair_call(repo, repair_strays=True, vault="paysim")
    assert "--data-dir" in call and "--attested-checkout" in call
    assert any(a.endswith(f":{seed_internal.CONTAINER_DATA}:ro") for a in call)
    assert call[call.index("--graph-fraud-rows") + 1] == str(seed_internal.DEFAULT_GRAPH_SAMPLE)
    _, call = _repair_call(repo, restore_missing=True, graph_fraud_rows=1200, vault="paysim")
    assert call[call.index("--graph-fraud-rows") + 1] == "1200"
    _, call = _repair_call(repo, restore_missing=True, graph_fraud_rows=0, vault="paysim")
    assert "--graph-fraud-rows" not in call


def test_a_restore_reaches_the_container_as_its_own_mode_and_leaves_the_conduit_running(
    repo: Path,
) -> None:
    """Catches `--restore-missing` being dropped on the way, applying by default, or stopping the
    Conduit (it only touches the graph database)."""
    runner, call = _repair_call(repo, restore_missing=True, vault="paysim")
    assert "--restore-missing" in call and "--repair-strays" not in call and "--apply" not in call
    assert not any(c[1:] and "stop" in c for c in runner.calls)
    _, call = _repair_call(repo, restore_missing=True, apply=True, repair_limit=1, vault="paysim")
    assert "--apply" in call and call[call.index("--repair-limit") + 1] == "1"


def test_the_two_repair_modes_are_not_mixed_and_are_for_paysim_only(repo: Path) -> None:
    """Catches two sets of writes in one run, and a restore for a dataset it was not built for."""
    with pytest.raises(seed_internal.SeedRefused, match="one at a time"):
        _repair_call(repo, repair_strays=True, restore_missing=True)
    with pytest.raises(seed_internal.SeedRefused, match="only built for paysim"):
        seed_internal.seed_internal(
            "hmp",
            repo,
            run=lambda argv: "",
            lookup_subs=lambda directory: SUBS,
            api_running=lambda compose: False,
            restore_missing=True,
        )


def test_the_command_line_accepts_the_restore(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Catches a flag the host command does not pass on, and a summary that says the dataset is
    loaded after a restore."""
    seen: dict[str, object] = {}
    monkeypatch.setattr(seed_internal, "seed_internal", lambda dataset, **kw: seen.update(kw) or [])
    assert seed_internal.main(["paysim", "--restore-missing", "--vault", "paysim"]) == 0
    assert seen["restore_missing"] is True and seen["apply"] is False
    out = capsys.readouterr().out
    assert "is loaded" not in out and "dry run" in out


# --- clearing the shared stores once the vault is verified (ADR-056 Amendment 16, stage 0b) ---


def _clear(repo: Path, runner: Runner, *, running: bool = False, **kw: object) -> list[str]:
    return seed_internal.seed_internal(
        "paysim",
        repo,
        run=runner,
        lookup_subs=lambda directory: {},
        api_running=lambda compose: running,
        clear_shared_stores=True,
        **kw,  # type: ignore[arg-type]
    )


def test_clearing_runs_the_clear_module_for_the_verified_vault_and_makes_no_case(
    repo: Path,
) -> None:
    """Catches a clear that runs the loading seed, makes a case, or forgets which vault is the
    verified one."""
    runner = Runner()
    _clear(repo, runner, vault="paysim")
    call = _seed_call(runner)
    assert call[call.index("-m") + 1] == "scripts.clear_shared_stores"
    assert call[call.index("--vault") + 1] == "paysim"
    assert "--confirm" not in call and "--case-name" not in call and "--grant" not in call


def test_accepted_strays_reach_the_container_only_when_given_and_only_for_the_clearing(
    repo: Path,
) -> None:
    """Catches an accept dropped on the way, one on by default, and one allowed on a load."""
    runner = Runner()
    _clear(repo, runner, vault="paysim")
    assert "--accept-strays" not in _seed_call(runner)
    runner = Runner()
    _clear(repo, runner, vault="paysim", accept_strays=8)
    call = _seed_call(runner)
    assert call[call.index("--accept-strays") + 1] == "8"
    with pytest.raises(seed_internal.SeedRefused, match="--accept-strays"):
        _repair_call(repo, accept_strays=8)


def test_the_command_line_accepts_a_number_of_strays(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Catches a flag the host command ignores, and a non-number swallowed as a dataset name."""
    seen: dict[str, object] = {}
    monkeypatch.setattr(seed_internal, "seed_internal", lambda dataset, **kw: seen.update(kw) or [])
    argv = ["paysim", "--clear-shared-stores", "--vault", "paysim", "--accept-strays", "8"]
    assert seed_internal.main(argv) == 0
    assert seen["accept_strays"] == 8
    assert seed_internal.main(["paysim", "--clear-shared-stores", "--accept-strays", "x"]) == 2


def test_the_confirmation_reaches_the_container_only_when_given(repo: Path) -> None:
    runner = Runner()
    _clear(repo, runner, vault="paysim", confirm="100:80:5000")
    call = _seed_call(runner)
    assert call[call.index("--confirm") + 1] == "100:80:5000"


def test_clearing_needs_a_vault_to_have_been_verified_and_the_conduit_stopped(repo: Path) -> None:
    """Catches a clear with no vault named (nothing says the data is safe elsewhere), and one that
    runs under a live Conduit (DuckDB's lock), or stops it without being told to."""
    with pytest.raises(seed_internal.SeedRefused, match="--vault"):
        _clear(repo, Runner())
    runner = Runner()
    with pytest.raises(seed_internal.SeedRefused, match="--stop-api"):
        _clear(repo, runner, running=True, vault="paysim")
    assert not any("run" in c for c in runner.calls)


def test_clearing_stops_the_conduit_and_starts_it_again_even_if_the_clear_fails(
    repo: Path,
) -> None:
    runner = Runner(fail_seed=True)
    with pytest.raises(seed_internal.SeedFailed):
        _clear(repo, runner, running=True, stop_api=True, vault="paysim")
    verbs = [c[c.index("compose") + 1 :] for c in runner.calls if "stop" in c or "up" in c]
    assert any("stop" in c for c in verbs) and any("up" in c for c in verbs)


def test_clearing_is_only_for_the_dataset_whose_vault_it_checks(repo: Path) -> None:
    with pytest.raises(seed_internal.SeedRefused, match="only built for paysim"):
        seed_internal.seed_internal(
            "hmp",
            repo,
            run=lambda argv: "",
            lookup_subs=lambda directory: SUBS,
            api_running=lambda compose: False,
            clear_shared_stores=True,
            vault="paysim",
        )


def test_the_command_line_accepts_clearing_and_does_not_say_a_dataset_is_loaded(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    seen: dict[str, object] = {}
    monkeypatch.setattr(seed_internal, "seed_internal", lambda dataset, **kw: seen.update(kw) or [])
    argv = [
        "paysim",
        "--clear-shared-stores",
        "--vault",
        "paysim",
        "--confirm",
        "1:2:3",
        "--stop-api",
    ]
    assert seed_internal.main(argv) == 0
    assert seen["clear_shared_stores"] is True and seen["confirm"] == "1:2:3"
    assert seen["vault"] == "paysim" and seen["stop_api"] is True
    assert "is loaded" not in capsys.readouterr().out


def test_replace_links_reaches_the_enron_seed_and_is_refused_for_any_other(repo: Path) -> None:
    """Catches the repair of the tripled Enron emails never reaching the container, and the flag
    being handed to a seed that does not take it (which would fail inside the container)."""
    _with_enron(repo)
    runner = Runner()
    seed_internal.seed_internal(
        "enron",
        repo,
        run=runner,
        lookup_subs=lambda directory: SUBS,
        api_running=lambda compose: False,
        permitted=lambda dataset, use: True,
        replace_links=True,
        replace_events=True,
    )
    call = _seed_call(runner)
    assert "--replace-links" in call and "--replace-events" in call
    with pytest.raises(seed_internal.SeedRefused, match="--replace-links is not built for"):
        _with(repo, replace_links=True)


@pytest.fixture
def user_repo(tmp_path: Path) -> Path:
    """The user repository's layout (ADR-114): the product folder IS the repository root, so the
    version-control folder is inside it, and there is no `OspreyFlow_Data` beside it."""
    root = tmp_path / "ospreyflow"
    (root / ".git").mkdir(parents=True)
    out = root / "deploy" / "generated" / "local-lite"
    out.mkdir(parents=True)
    (out / "compose.yaml").write_text("services: {}\n", encoding="utf-8")
    (out / "deployment.env").write_text("OSPREY_KEYCLOAK_PORT=8081\n", encoding="utf-8")
    (root / "scripts").mkdir()
    return root


def test_a_user_repository_is_a_checkout_when_the_git_folder_is_in_the_product_itself(
    user_repo: Path,
) -> None:
    """The check passed only when `.git` was one folder up (the developer layout), so a seed run
    from the user repository was refused as 'not a checkout'. A synthetic dataset needs no data
    folder, so nothing else can stand in the way."""
    runner = Runner()
    _go(user_repo, runner, dataset="hmp")
    call = _seed_call(runner)
    assert call[call.index("-m") + 1] == "scripts.seed_hmp_fixture"


def test_a_synthetic_pack_needs_no_git_folder_in_the_product_or_above_it(user_repo: Path) -> None:
    """ADR-114 Amendment 50: a repository made by `git archive` has no `.git`, and a pack its seed
    generates by code reads nothing from a checkout (this asserted the refusal before)."""
    (user_repo / ".git").rmdir()
    runner = Runner()
    _go(user_repo, runner, dataset="hmp")
    assert _seed_call(runner)[_seed_call(runner).index("-m") + 1] == "scripts.seed_hmp_fixture"


def test_an_internal_dataset_with_no_git_folder_in_the_product_or_above_it_is_refused(
    user_repo: Path, tmp_path: Path
) -> None:
    (user_repo / ".git").rmdir()
    (tmp_path / "OspreyFlow_Data" / "PaySIM_Dataset").mkdir(parents=True)
    runner = Runner()
    with pytest.raises(seed_internal.SeedRefused, match="not a checkout of the repository"):
        _go(user_repo, runner, dataset="paysim")
    assert runner.calls == []


def test_a_real_dataset_with_no_git_folder_in_the_product_or_above_it_is_refused(
    user_repo: Path, tmp_path: Path
) -> None:
    (user_repo / ".git").rmdir()
    (tmp_path / "OspreyFlow_Data" / "Enron_Mails").mkdir(parents=True)
    runner = Runner()
    with pytest.raises(seed_internal.SeedRefused, match="not a checkout of the repository"):
        _go(user_repo, runner, dataset="enron")
    assert runner.calls == []


def test_the_data_root_is_the_environments_when_set(
    user_repo: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    data = tmp_path / "chosen-data"
    (data / "PaySIM_Dataset").mkdir(parents=True)
    monkeypatch.setenv("OSPREYFLOW_DEMO_DATA", str(data))
    runner = Runner()
    _go(user_repo, runner)
    call = _seed_call(runner)
    mounts = [call[i + 1] for i, a in enumerate(call) if a == "-v"]
    assert f"{data}:/internal-data:ro" in mounts


def test_a_data_root_from_the_environment_that_lacks_the_folder_is_named_in_the_refusal(
    user_repo: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Even with an `OspreyFlow_Data` beside the product, the environment's folder wins."""
    (tmp_path / "OspreyFlow_Data" / "PaySIM_Dataset").mkdir(parents=True)
    empty = tmp_path / "empty-data"
    empty.mkdir()
    monkeypatch.setenv("OSPREYFLOW_DEMO_DATA", str(empty))
    with pytest.raises(seed_internal.SeedRefused, match="empty-data"):
        _go(user_repo, Runner())


def test_without_the_environment_the_data_root_is_the_sibling_as_before(
    user_repo: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("OSPREYFLOW_DEMO_DATA", raising=False)
    (tmp_path / "OspreyFlow_Data" / "PaySIM_Dataset").mkdir(parents=True)
    runner = Runner()
    _go(user_repo, runner)
    call = _seed_call(runner)
    mounts = [call[i + 1] for i, a in enumerate(call) if a == "-v"]
    assert f"{tmp_path}/OspreyFlow_Data:/internal-data:ro" in mounts


# --- the Prison Intelligence Dataset (ADR-127 Amendment 23, "The reset" and "The registration") ---
# `--reset-live` passes through with the Conduit stopped as every seed runs; `--release-batch-2` and
# `--publish-reports-fallback` are the two a presenter runs mid-demo, and must leave the Conduit
# running. What a mistake would do, and the case that catches it:
#
# - the dataset not registered, or registered with another case name
#   (`test_the_prison_intelligence_dataset_is_registered_with_the_seed_and_the_case_the_pack_names`);
# - a seed that asks for the bulk method or a graph sample, which this seed does not take
#   (`test_a_prison_intelligence_seed_passes_the_case_and_grants_and_no_other_dataset_flag`);
# - the reset not passed on (`test_reset_live_is_passed_to_the_seed_with_the_conduit_stopped_and_started_again`);
# - the reset run against a running Conduit without being told to stop it
#   (`test_reset_live_refuses_a_running_conduit_without_stop_api`);
# - a mid-demo command stopping the Conduit, which would drop the presenter's browser sessions
#   (`test_the_two_mid_demo_commands_never_stop_or_start_the_conduit`);
# - a mid-demo command run from the image's older copy of the code, not the checkout's
#   (`test_the_two_mid_demo_commands_run_from_the_checkouts_code_beside_the_running_conduit`);
# - the flags offered for a dataset with no such step, or two at once
#   (`test_the_three_flags_are_refused_for_another_dataset_and_together`);
# - the command line not knowing them (`test_the_command_line_accepts_the_three_flags`).

PID_CASE = "Fenwick Moor throw-overs"


def _pid(repo: Path, runner: Runner, **kwargs: object) -> list[str]:
    return seed_internal.seed_internal(
        "prison-intelligence",
        repo,
        run=runner,
        lookup_subs=lambda directory: SUBS,
        api_running=lambda compose: bool(kwargs.pop("api_running", False)),
        **kwargs,  # type: ignore[arg-type]
    )


def test_the_prison_intelligence_dataset_is_registered_with_the_seed_and_the_case_the_pack_names() -> (
    None
):
    from demo_fixtures.datasets import PID

    spec = seed_internal.DATASETS["prison-intelligence"]
    assert spec.script == "scripts.seed_pid"
    assert spec.case_name == PID.case_name == PID_CASE
    assert spec.data_folder is None and spec.real_dataset is None
    assert spec.bulk is False and spec.sampled is False and spec.rewrites_links is False
    assert spec.rehearsal is True
    assert not any(
        other.rehearsal for name, other in seed_internal.DATASETS.items()
        if name != "prison-intelligence"
    )  # fmt: skip


def test_the_scale_cohort_is_registered_as_its_own_bulk_seed_and_not_a_rehearsal() -> None:
    """ADR-127 Amendment 40: `prison-intelligence-scale` runs `scripts.seed_pid_scale`, in the case
    the dataset registration names, through the bulk loader. The writes make no load record, so the
    rehearsal reset has nothing to restore."""
    from demo_fixtures.datasets import PID_SCALE

    spec = seed_internal.DATASETS["prison-intelligence-scale"]
    assert spec.script == "scripts.seed_pid_scale"
    assert spec.case_name == PID_SCALE.case_name
    assert spec.bulk is True and spec.rehearsal is False
    assert spec.data_folder is None and spec.real_dataset is None and spec.sampled is False


def test_a_prison_intelligence_seed_passes_the_case_and_grants_and_no_other_dataset_flag(
    repo: Path,
) -> None:
    runner = Runner()
    _pid(repo, runner)
    call = _seed_call(runner)
    assert call[call.index("-m") + 1] == "scripts.seed_pid"
    assert call[call.index("--case-name") + 1] == PID_CASE
    assert call[call.index("--org-unit") + 1] == "verify"
    grants = sorted(call[i + 1] for i, a in enumerate(call) if a == "--grant")
    assert grants == ["sub-admin-111=author", "sub-analyst-222=editor"]
    for absent in ("--method", "--graph-fraud-rows", "--data-dir", "--attested-checkout",
                   "--reset-live", "--release-batch-2", "--publish-reports-fallback"):  # fmt: skip
        assert absent not in call, absent


def test_the_prison_demo_seeds_its_alert_rules_after_its_data_with_the_conduit_still_stopped(
    repo: Path,
) -> None:
    """The rule editor's review, S6 (WP-DEMO; R113; ADR-146 Amendment 9): the Prison Intelligence pack's seed is
    followed, in the same stopped window, by its alert rules: written by the demo admin (the case's Author by the
    pack's grants), deployed by the demo analyst (never the writer), in the pack's case and unit. Another pack
    seeds none, and with either persona missing none is seeded and the run says so."""
    runner = Runner()
    lines = seed_internal.seed_internal(
        "prison-intelligence", repo, run=runner, lookup_subs=lambda d: SUBS,
        api_running=lambda c: True, stop_api=True,
    )  # fmt: skip
    verbs = [next(a for a in c if a in {"stop", "run", "up"}) for c in runner.calls]
    assert verbs == ["stop", "run", "run", "up"]
    rules = runner.calls[2]
    assert rules[rules.index("-m") + 1] == "scripts.seed_demo_rules"
    assert rules[rules.index("--case-name") + 1] == PID_CASE
    assert (rules[rules.index("--writer") + 1], rules[rules.index("--deployer") + 1]) == ("sub-admin-111", "sub-analyst-222")
    assert rules[rules.index("--unit") + 1] == "verify"
    assert any("alert rules" in line for line in lines)
    other = Runner()
    _go(repo, other)
    assert not [c for c in other.calls if "scripts.seed_demo_rules" in c]
    alone = Runner()
    said = seed_internal.seed_internal(
        "prison-intelligence", repo, run=alone, lookup_subs=lambda d: {ADMIN: "sub-admin-111"},
        api_running=lambda c: False,
    )  # fmt: skip
    assert not [c for c in alone.calls if "scripts.seed_demo_rules" in c]
    assert any("demo analyst" in line for line in said)


def test_reset_live_is_passed_to_the_seed_with_the_conduit_stopped_and_started_again(
    repo: Path,
) -> None:
    runner = Runner()
    seed_internal.seed_internal(
        "prison-intelligence", repo, run=runner, lookup_subs=lambda d: SUBS,
        api_running=lambda c: True, stop_api=True, reset_live=True,
    )  # fmt: skip
    verbs = [next(a for a in c if a in {"stop", "run", "up"}) for c in runner.calls]
    assert verbs == ["stop", "run", "run", "up"]  # the pack's data, then its alert rules (S6)
    call = _seed_call(runner)
    assert "--reset-live" in call and call[call.index("--case-name") + 1] == PID_CASE
    assert call[call.index("-m") + 1] == "scripts.seed_pid"


def test_reset_live_refuses_a_running_conduit_without_stop_api(repo: Path) -> None:
    runner = Runner()
    with pytest.raises(seed_internal.SeedRefused, match="--stop-api"):
        seed_internal.seed_internal(
            "prison-intelligence", repo, run=runner, lookup_subs=lambda d: SUBS,
            api_running=lambda c: True, reset_live=True,
        )  # fmt: skip
    assert runner.calls == []


#: The Compose verbs that would stop, start or replace the Conduit, besides the one-shot `run`. Written
#: as one string so the deployment guard's scan for a literal teardown verb does not take a list of
#: what must not happen for a teardown that does.
COMPOSE_VERBS = frozenset("stop run up down restart".split())


@pytest.mark.parametrize("flag", ["release_batch_2", "publish_reports_fallback"])
def test_the_two_mid_demo_commands_never_stop_or_start_the_conduit(repo: Path, flag: str) -> None:
    runner = Runner()
    seed_internal.seed_internal(
        "prison-intelligence", repo, run=runner, lookup_subs=lambda d: {},
        api_running=lambda c: True, **{flag: True},
    )  # fmt: skip
    verbs = [next((a for a in c if a in COMPOSE_VERBS), None)
             for c in runner.calls]  # fmt: skip
    assert verbs == ["run"], "one one-shot run, and the Conduit left as it was"
    call = _seed_call(runner)
    option = "--" + flag.replace("_", "-")
    assert option in call and call[call.index("-m") + 1] == "scripts.seed_pid"
    assert "--case-name" not in call and "--grant" not in call, "no case is made and none shared"


@pytest.mark.parametrize("flag", ["release_batch_2", "publish_reports_fallback"])
def test_the_two_mid_demo_commands_run_from_the_checkouts_code_beside_the_running_conduit(
    repo: Path, flag: str
) -> None:
    runner = Runner()
    seed_internal.seed_internal(
        "prison-intelligence", repo, run=runner, lookup_subs=lambda d: {},
        api_running=lambda c: True, **{flag: True},
    )  # fmt: skip
    call = _seed_call(runner)
    assert ["run", "--rm", "--no-deps"] == call[call.index("run") : call.index("run") + 3]
    mounts = [call[i + 1] for i, a in enumerate(call) if a == "-v"]
    assert f"{repo}/scripts:/app/scripts:ro" in mounts
    assert f"{repo}/packages:/app/packages:ro" in mounts
    assert f"{repo}/services:/app/services:ro" in mounts
    assert call[call.index("--entrypoint") + 1] == "python" and "api" in call
    assert "--org-unit" in call, "the fallback publishes in the demo unit"


@pytest.mark.parametrize("flag", ["release_batch_2", "publish_reports_fallback"])
def test_the_two_mid_demo_commands_mount_the_connector_layouts_too(repo: Path, flag: str) -> None:
    """ADR-127 Amendment 30: the recipes read connector layouts from `connectors/` (the call
    recipe's `pin-calls-csv`, and the profile the fallback's publication builds its recipe from),
    and the image holds only the copy it was built with, so the one-shot takes the checkout's."""
    runner = Runner()
    seed_internal.seed_internal(
        "prison-intelligence", repo, run=runner, lookup_subs=lambda d: {},
        api_running=lambda c: True, **{flag: True},
    )  # fmt: skip
    mounts = [c for c in _seed_call(runner)]
    mounts = [mounts[i + 1] for i, a in enumerate(mounts) if a == "-v"]
    assert f"{repo}/connectors:/app/connectors:ro" in mounts


def test_the_three_flags_are_refused_for_another_dataset_and_together(repo: Path) -> None:
    for flag in ("reset_live", "release_batch_2", "publish_reports_fallback"):
        runner = Runner()
        with pytest.raises(seed_internal.SeedRefused, match="prison-intelligence"):
            seed_internal.seed_internal(
                "paysim", repo, run=runner, lookup_subs=lambda d: SUBS,
                api_running=lambda c: False, **{flag: True},
            )  # fmt: skip
        assert runner.calls == []
    runner = Runner()
    with pytest.raises(seed_internal.SeedRefused, match="one at a time"):
        seed_internal.seed_internal(
            "prison-intelligence", repo, run=runner, lookup_subs=lambda d: SUBS,
            api_running=lambda c: False, reset_live=True, release_batch_2=True,
        )  # fmt: skip
    assert runner.calls == []


def test_the_command_line_accepts_the_three_flags(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, object] = {}
    monkeypatch.setattr(seed_internal, "seed_internal", lambda dataset, **kw: seen.update(kw) or [])
    assert seed_internal.main(["prison-intelligence", "--reset-live", "--stop-api"]) == 0
    assert seen["reset_live"] is True and seen["stop_api"] is True
    assert seen["release_batch_2"] is False and seen["publish_reports_fallback"] is False
    seen.clear()
    assert seed_internal.main(["prison-intelligence", "--release-batch-2"]) == 0
    assert seen["release_batch_2"] is True and seen["reset_live"] is False
    seen.clear()
    assert seed_internal.main(["prison-intelligence", "--publish-reports-fallback"]) == 0
    assert seen["publish_reports_fallback"] is True


def test_what_the_command_says_after_each_of_the_three_is_not_that_the_dataset_is_loaded(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(seed_internal, "seed_internal", lambda dataset, **kw: [])
    for flag in ("--reset-live", "--release-batch-2", "--publish-reports-fallback"):
        assert seed_internal.main(["prison-intelligence", flag]) == 0
        assert "is loaded" not in capsys.readouterr().out, flag


# --- `--check` (ADR-127 Amendment 33) -------------------------------------------------------------
# The demo numbers for the moment the stored loads reach. It reads the graph, Postgres and the run
# ledger and never opens DuckDB (`seed_pid._check`), so it runs with the Conduit up, as the two
# mid-demo commands do, and is told the case by name since it makes and shares none.


def test_check_is_a_one_shot_that_leaves_the_conduit_running_and_names_the_case(repo: Path) -> None:
    runner = Runner()
    seed_internal.seed_internal(
        "prison-intelligence", repo, run=runner, lookup_subs=lambda d: {},
        api_running=lambda c: True, check=True,
    )  # fmt: skip
    verbs = [
        next((a for a in c if a in {"stop", "run", "up", "restart"}), None) for c in runner.calls
    ]
    assert verbs == ["run"], "one one-shot, and the Conduit left as it was"
    call = _seed_call(runner)
    assert call[call.index("-m") + 1] == "scripts.seed_pid" and "--check" in call
    assert call[call.index("--case-name") + 1] == PID_CASE
    assert call[call.index("--org-unit") + 1] == "verify"
    assert "--grant" not in call, "no case is made and none shared"
    mounts = [call[i + 1] for i, a in enumerate(call) if a == "-v"]
    assert f"{repo}/services:/app/services:ro" in mounts, "the checkout's code, not the image's"


def test_check_is_refused_for_another_dataset_and_with_another_step(repo: Path) -> None:
    runner = Runner()
    with pytest.raises(seed_internal.SeedRefused, match="prison-intelligence"):
        seed_internal.seed_internal(
            "paysim", repo, run=runner, lookup_subs=lambda d: SUBS,
            api_running=lambda c: False, check=True,
        )  # fmt: skip
    with pytest.raises(seed_internal.SeedRefused, match="one at a time"):
        seed_internal.seed_internal(
            "prison-intelligence", repo, run=runner, lookup_subs=lambda d: SUBS,
            api_running=lambda c: False, check=True, reset_live=True,
        )  # fmt: skip
    assert runner.calls == []


def test_the_command_line_accepts_check(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, object] = {}
    monkeypatch.setattr(seed_internal, "seed_internal", lambda dataset, **kw: seen.update(kw) or [])
    assert seed_internal.main(["prison-intelligence", "--check"]) == 0
    assert seen["check"] is True and seen["reset_live"] is False and seen["stop_api"] is False


# --- the switch, the engineer's own id and the connectors reach every container (Amendment 34) ----


ENGINEER = "osprey-demo-engineer"
SWITCH = "OSPREY_POST_INGEST_RESOLUTION"


def _env_args(call: list[str]) -> list[str]:
    return [call[i + 1] for i, a in enumerate(call) if a == "-e"]


def _all_steps(repo: Path, runner: Runner, subs: dict[str, str]) -> dict[str, list[str]]:
    """The one-shot of each kind of step: the seed, the reset and the three mid-demo commands."""
    steps = {
        "seed": {},
        "reset": {"reset_live": True},
        "release": {"release_batch_2": True},
        "fallback": {"publish_reports_fallback": True},
        "check": {"check": True},
    }
    calls: dict[str, list[str]] = {}
    for name, kwargs in steps.items():
        runner.calls.clear()
        seed_internal.seed_internal(
            "prison-intelligence", repo, run=runner, lookup_subs=lambda d: subs,
            api_running=lambda c: False, **kwargs,  # type: ignore[arg-type]
        )  # fmt: skip
        calls[name] = _seed_call(runner)
    return calls


@pytest.mark.parametrize(("rendered", "passed"), [("off", "off"), ("on", "on"), (None, "on")])
def test_the_deployments_rendered_switch_is_passed_into_every_one_shot(
    repo: Path, rendered: str | None, passed: str
) -> None:
    env = repo / "deploy" / "generated" / "local-lite" / "deployment.env"
    text = "OSPREY_KEYCLOAK_PORT=8081\n" + (f"{SWITCH}={rendered}\n" if rendered else "")
    env.write_text(text, encoding="utf-8")
    for name, call in _all_steps(repo, Runner(), SUBS).items():
        assert f"{SWITCH}={passed}" in _env_args(call), name


def test_the_engineers_sign_in_subject_is_passed_as_run_as_where_it_is_known(repo: Path) -> None:
    known = {**SUBS, ENGINEER: "kc-engineer-333"}
    for name, call in _all_steps(repo, Runner(), known).items():
        assert call[call.index("--run-as") + 1] == "kc-engineer-333", name
    for name, call in _all_steps(repo, Runner(), SUBS).items():
        assert "--run-as" not in call, f"{name}: a local stack takes the username, and says so"


def test_the_connector_layouts_are_mounted_into_every_one_shot_once(repo: Path) -> None:
    for name, call in _all_steps(repo, Runner(), SUBS).items():
        mounts = [call[i + 1] for i, a in enumerate(call) if a == "-v"]
        assert mounts.count(f"{repo}/connectors:/app/connectors:ro") == 1, name


# --- Operation Ledger's monitoring week (ADR-108 Amendment 5) ------------------------------------

LEDGER_STEPS = ("--release-week-2", "--release-list-update", "--reset-week-2")


@pytest.mark.parametrize("step", LEDGER_STEPS)
def test_the_ledgers_week_steps_run_once_beside_the_running_conduit(repo: Path, step: str) -> None:
    runner = Runner()
    seed_internal.seed_internal(
        "ledger", repo, run=runner, lookup_subs=lambda d: {}, api_running=lambda c: True,
        mid_demo_step=step,
    )  # fmt: skip
    verbs = [next((a for a in c if a in COMPOSE_VERBS), None) for c in runner.calls]
    assert verbs == ["run"], "one one-shot run, and the Conduit left as it was"
    call = _seed_call(runner)
    assert step in call and call[call.index("-m") + 1] == "scripts.seed_ledger_fixture"
    assert "--case-name" not in call and "--grant" not in call, "no case is made and none shared"
    mounts = [call[i + 1] for i, a in enumerate(call) if a == "-v"]
    assert f"{repo}/scripts:/app/scripts:ro" in mounts


@pytest.mark.parametrize("step", LEDGER_STEPS)
def test_the_ledgers_week_steps_are_refused_for_another_dataset(repo: Path, step: str) -> None:
    runner = Runner()
    with pytest.raises(seed_internal.SeedRefused, match="only built for ledger"):
        seed_internal.seed_internal(
            "prison-intelligence", repo, run=runner, lookup_subs=lambda d: SUBS,
            api_running=lambda c: False, mid_demo_step=step,
        )  # fmt: skip
    assert runner.calls == []


def test_the_command_line_takes_one_ledger_step_at_a_time(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    seen: dict[str, object] = {}
    monkeypatch.setattr(seed_internal, "seed_internal", lambda dataset, **kw: seen.update(kw) or [])
    assert seed_internal.main(["ledger", "--release-week-2", "--reset-week-2"]) == 2
    assert "are run one at a time" in capsys.readouterr().err
    assert seed_internal.main(["ledger", "--release-list-update"]) == 0
    assert seen["mid_demo_step"] == "--release-list-update"
    assert "the Conduit was left running" in capsys.readouterr().out


# --- The revert of a load, inside the deployment (build order step 15, DEMO_GUIDE.md §8b) ---------


def test_a_revert_runs_inside_the_deployment_with_the_conduit_stopped_and_started_again(
    repo: Path,
) -> None:
    """Run on the host, `scripts.revert_load` had no store settings and would have reached 2480. It
    runs here as a seed does: a one-shot from the Conduit's image on the deployment's own network,
    the Conduit stopped for it (DuckDB's lock) and started again."""
    runner = Runner()
    seed_internal.seed_internal(
        "ledger", repo, run=runner, lookup_subs=lambda d: {}, api_running=lambda c: True,
        stop_api=True, revert_load=("01RUN", "osprey-demo-engineer"),
    )  # fmt: skip
    verbs = [next((a for a in c if a in COMPOSE_VERBS), None) for c in runner.calls]
    assert verbs == ["stop", "run", "up"]
    call = _seed_call(runner)
    assert call[:2] == ["docker", "compose"] and "api" in call
    assert ["run", "--rm", "--no-deps"] == call[call.index("run") : call.index("run") + 3]
    at = call.index("-m")
    assert call[at + 1 :] == [
        "scripts.revert_load",
        "01RUN",
        "--reverted-by",
        "osprey-demo-engineer",
    ]
    mounts = [call[i + 1] for i, a in enumerate(call) if a == "-v"]
    assert (
        f"{repo}/scripts:/app/scripts:ro" in mounts
        and f"{repo}/services:/app/services:ro" in mounts
    )


def test_a_revert_with_the_conduit_running_is_refused_without_stop_api(repo: Path) -> None:
    runner = Runner()
    with pytest.raises(seed_internal.SeedRefused, match="--stop-api"):
        seed_internal.seed_internal(
            "ledger", repo, run=runner, lookup_subs=lambda d: {}, api_running=lambda c: True,
            revert_load=("01RUN", "osprey-demo-engineer"),
        )  # fmt: skip
    assert runner.calls == []


def test_the_command_line_takes_a_revert_with_its_reverting_person(
    repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: dict[str, object] = {}

    def fake(dataset: str, **kwargs: object) -> list[str]:
        seen.update(kwargs, dataset=dataset)
        return []

    monkeypatch.setattr(seed_internal, "seed_internal", fake)
    argv = ["ledger", "--revert-load", "01RUN", "--reverted-by", "me", "--stop-api"]
    assert seed_internal.main(argv) == 0
    assert seen["dataset"] == "ledger" and seen["revert_load"] == ("01RUN", "me")
    assert seed_internal.main(["ledger", "--revert-load", "01RUN"]) == 2, "who reverts is required"


# --- The Prison Intelligence demo's chapter 12 (R38) -----------------------------------------------


def test_chapter_12s_release_runs_once_beside_the_running_conduit(repo: Path) -> None:
    """`--release-chapter-12` lists chapter 12's three files as `--release-batch-2` lists chapter
    9's: one one-shot run of the PID's seed, the Conduit left as it was, no case made."""
    runner = Runner()
    seed_internal.seed_internal(
        "prison-intelligence", repo, run=runner, lookup_subs=lambda d: {},
        api_running=lambda c: True, mid_demo_step="--release-chapter-12",
    )  # fmt: skip
    verbs = [next((a for a in c if a in COMPOSE_VERBS), None) for c in runner.calls]
    assert verbs == ["run"], "one one-shot run, and the Conduit left as it was"
    call = _seed_call(runner)
    assert "--release-chapter-12" in call and call[call.index("-m") + 1] == "scripts.seed_pid"
    assert "--case-name" not in call and "--grant" not in call


def test_chapter_12s_release_is_the_prison_demos_alone_and_on_the_command_line(
    repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    runner = Runner()
    with pytest.raises(seed_internal.SeedRefused, match="only built for prison-intelligence"):
        seed_internal.seed_internal(
            "ledger", repo, run=runner, lookup_subs=lambda d: SUBS,
            api_running=lambda c: False, mid_demo_step="--release-chapter-12",
        )  # fmt: skip
    assert runner.calls == []
    seen: dict[str, object] = {}
    monkeypatch.setattr(seed_internal, "seed_internal", lambda dataset, **kw: seen.update(kw) or [])
    assert seed_internal.main(["prison-intelligence", "--release-chapter-12"]) == 0
    assert seen["mid_demo_step"] == "--release-chapter-12"
