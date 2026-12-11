"""The model allow list's check (`06_DECISIONS.md` ADR-154; the owner's landing M step 3; C-0433), shown red
before it is trusted (`CLAUDE.md` rule 15).

Every plant is a real file in the shape the check reads: the model catalogue as its own strict reader loads
it, and the licence register's `weight` rows as the register holds them, one change at a time. A clean copy of
the same two files passes, so each red below is that change and not a check that refuses everything.

What a mistake in the check would be, and the case that catches it (rule 12):
- a publisher off the list passed (`test_a_publisher_seated_off_the_list_is_refused`);
- the origin never read, so a European conversion of a model from elsewhere passes on its converter's seat
  (`test_an_origin_off_the_list_is_refused_though_its_publisher_is_on_it`, where only the origin is off);
- "European" read as Europe, not the EU and EEA and Switzerland
  (`test_a_european_country_outside_the_eu_eea_and_switzerland_is_refused`);
- a licence off the list passed (`test_a_licence_off_the_list_is_refused`);
- the register's rows outside the catalogue never read, Stanza's among them
  (`test_a_register_only_row_is_checked_too`);
- an unread seat passed as though read (`test_an_unread_seat_is_unconfirmed_and_refused_at_release`), or
  allowed with nothing to read (`test_a_seat_neither_read_nor_owed_is_refused`);
- the catalogue and the register drifting apart (`test_a_catalogue_party_unlike_its_register_rows_is_refused`,
  `test_a_catalogued_model_with_no_register_row_is_refused`);
- an unconfirmed row that writes a licence passed at release, or a confirmed row with none taken for unconfirmed
  (`test_an_unconfirmed_licence_holds_a_release_whatever_licence_it_writes`,
  `test_a_confirmed_row_with_no_licence_is_refused`: the clearing review's S5);
- every plant passing on synthetic rows while the real register's shape goes unread
  (`test_a_seat_off_the_list_in_the_real_register_is_refused`, on the register's own rows: S6).
"""

from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

import pytest
import yaml

from tools import model_allow_check
from tools.layout import CORE

CATALOGUE = CORE / "packages" / "schemas" / "model_catalogue.yaml"

#: ADR-154's table: each catalogued model's publisher and origin, as read on 7 December 2026, with Microsoft's
#: seat read on 11 December 2026 (R273). An unread seat is planted by `_unread_minilm` where a test needs one.
PARTIES: dict[str, tuple[tuple[str, str | None], tuple[str, str | None]]] = {
    "granite4:micro": (("IBM", "US"), ("IBM", "US")),
    "granite4:tiny-h": (("IBM", "US"), ("IBM", "US")),
    "granite4:small-h": (("IBM", "US"), ("IBM", "US")),
    "granite4:1b": (("IBM", "US"), ("IBM", "US")),
    "smollm2:360m": (("Hugging Face", "US"), ("Hugging Face", "US")),
    "all-minilm:22m-l6-v2-fp16": (
        ("sentence-transformers (Hugging Face)", "US"),
        ("Microsoft", "US"),
    ),
    "moondream:1.8b-v2-q4_K_M": (("M87 Labs", "US"), ("M87 Labs", "US")),
    "Systran/faster-whisper-tiny.en": (("SYSTRAN", "FR"), ("OpenAI", "US")),
}


def _party(name: str, country: str | None, *, register: bool) -> dict[str, Any]:
    party: dict[str, Any] = {"name": name, "country": country}
    if register:
        if country is None:
            party["must_read"] = f"{name}'s registered seat, on its own legal page"
        else:
            party["read"] = f"{name}'s legal page, 7 December 2026"
    return party


def _catalogue_document() -> dict[str, Any]:
    """The shipped catalogue, with ADR-154's parties in place."""
    document = yaml.safe_load(CATALOGUE.read_text(encoding="utf-8"))
    for model in document["models"]:
        (pub, pub_c), (org, org_c) = PARTIES[model["name"]]
        model["publisher"] = _party(pub, pub_c, register=False)
        model["origin"] = _party(org, org_c, register=False)
    return document


def _register_document(catalogue: dict[str, Any]) -> dict[str, Any]:
    """A register whose weight rows are the catalogue's models, as `spec/LICENCE_REGISTER.yaml` holds a row,
    and one recogniser's weights the catalogue does not hold, as Stanza's row is."""
    rows = []
    for i, model in enumerate(catalogue["models"], start=1):
        (pub, pub_c), (org, org_c) = PARTIES[model["name"]]
        rows.append(
            {
                "id": f"W{i}",
                "kind": "weight",
                "name": model["name"],
                "pin": model["digest"],
                "ships": "pulled at install",
                "named_in": ["packages/schemas/model_catalogue.yaml"],
                "licence": model["licence"],
                "where_read": "its model card at the pin, 7 December 2026",
                "test": "osi-weights",
                "status": "confirmed",
                "publisher": _party(pub, pub_c, register=True),
                "origin": _party(org, org_c, register=True),
            }
        )
    rows.append(
        {
            "id": "W99",
            "kind": "weight",
            "name": "stanza:en",
            "pin": "1.10.0",
            "ships": "the ner image",
            "named_in": ["services/ner/Dockerfile"],
            "licence": "Apache-2.0",
            "where_read": "its model card at the pin, 7 December 2026",
            "test": "osi-weights",
            "status": "confirmed",
            "publisher": _party("Stanford NLP Group", "US", register=True),
            "origin": _party("Stanford NLP Group", "US", register=True),
        }
    )
    # A row that is not a weight is not the allow list's.
    rows.append(
        {
            "id": "F1",
            "kind": "font",
            "name": "a font",
            "licence": "OFL-1.1",
            "status": "confirmed",
        }
    )
    return {"schema": 1, "definitions": {}, "rows": rows}


def _write(
    tmp_path: Path, catalogue: dict[str, Any], register: dict[str, Any]
) -> tuple[Path, Path]:
    catalogue_path, register_path = (
        tmp_path / "model_catalogue.yaml",
        tmp_path / "register.yaml",
    )
    catalogue_path.write_text(
        yaml.safe_dump(catalogue, sort_keys=False), encoding="utf-8"
    )
    register_path.write_text(
        yaml.safe_dump(register, sort_keys=False), encoding="utf-8"
    )
    return catalogue_path, register_path


def _clean() -> tuple[dict[str, Any], dict[str, Any]]:
    catalogue = _catalogue_document()
    return catalogue, _register_document(catalogue)


def _unread_minilm() -> tuple[dict[str, Any], dict[str, Any]]:
    """Clean copies with one seat not read yet, as all-minilm's origin was until 11 December 2026: the
    shape the shipped files take for a party whose seat is owed (`country: null` and a `must_read`)."""
    catalogue, register = _clean()
    _model(catalogue, "all-minilm:22m-l6-v2-fp16")["origin"]["country"] = None
    origin = _row(register, "all-minilm:22m-l6-v2-fp16")["origin"]
    origin["country"] = None
    origin.pop("read", None)
    origin["must_read"] = "Microsoft's registered seat, on its own legal page"
    return catalogue, register


def _row(register: dict[str, Any], name: str) -> dict[str, Any]:
    return next(r for r in register["rows"] if r.get("name") == name)


def _model(catalogue: dict[str, Any], name: str) -> dict[str, Any]:
    return next(m for m in catalogue["models"] if m["name"] == name)


def _run(
    tmp_path: Path, catalogue: dict[str, Any], register: dict[str, Any]
) -> model_allow_check.Result:
    return model_allow_check.check(*_write(tmp_path, catalogue, register))


def test_clean_copies_pass_with_nothing_unconfirmed(tmp_path: Path) -> None:
    result = _run(tmp_path, *_clean())
    assert result.refused == [], result.refused
    assert result.unconfirmed == [], result.unconfirmed


def test_one_unread_seat_is_unconfirmed_not_refused(tmp_path: Path) -> None:
    result = _run(tmp_path, *_unread_minilm())
    assert result.refused == [], result.refused
    assert len(result.unconfirmed) == 1 and "Microsoft" in result.unconfirmed[0], (
        result.unconfirmed
    )


def _set_both(
    catalogue: dict[str, Any],
    register: dict[str, Any],
    name: str,
    role: str,
    country: str,
) -> None:
    """The same change in the catalogue and in the register, as a real change of model would make it."""
    _model(catalogue, name)[role]["country"] = country
    _row(register, name)[role]["country"] = country
    _row(register, name)[role].pop("must_read", None)
    _row(register, name)[role]["read"] = "planted"


def test_a_publisher_seated_off_the_list_is_refused(tmp_path: Path) -> None:
    catalogue, register = _clean()
    _set_both(catalogue, register, "granite4:micro", "publisher", "CN")
    refused = _run(tmp_path, catalogue, register).refused
    assert any(
        "granite4:micro" in r and "publisher" in r and "CN" in r for r in refused
    ), refused


def test_an_origin_off_the_list_is_refused_though_its_publisher_is_on_it(
    tmp_path: Path,
) -> None:
    """faster-whisper's shape: a French publisher's conversion. Planted with the origin alone off the list, so a
    check that read only the publisher would pass it."""
    catalogue, register = _clean()
    _set_both(catalogue, register, "Systran/faster-whisper-tiny.en", "origin", "CN")
    assert (
        _model(catalogue, "Systran/faster-whisper-tiny.en")["publisher"]["country"]
        == "FR"
    )
    refused = _run(tmp_path, catalogue, register).refused
    assert any(
        "faster-whisper" in r and "origin" in r and "CN" in r for r in refused
    ), refused


@pytest.mark.parametrize("country", ["RU", "TR", "UA", "RS"])
def test_a_european_country_outside_the_eu_eea_and_switzerland_is_refused(
    tmp_path: Path, country: str
) -> None:
    catalogue, register = _clean()
    _set_both(catalogue, register, "moondream:1.8b-v2-q4_K_M", "publisher", country)
    refused = _run(tmp_path, catalogue, register).refused
    assert any("moondream" in r and country in r for r in refused), refused


@pytest.mark.parametrize("country", ["GB", "DE", "IE", "NO", "IS", "LI", "CH", "US"])
def test_the_uk_the_eu_and_eea_switzerland_and_the_us_pass(
    tmp_path: Path, country: str
) -> None:
    catalogue, register = _clean()
    _set_both(catalogue, register, "moondream:1.8b-v2-q4_K_M", "publisher", country)
    assert _run(tmp_path, catalogue, register).refused == []


@pytest.mark.parametrize(
    "licence", ["Llama-3.1-Community", "CC-BY-NC-4.0", "apache-2.0", "MIT AND GPL-3.0"]
)
def test_a_licence_off_the_list_is_refused(tmp_path: Path, licence: str) -> None:
    """The register writes the SPDX identifier: a lower-case `apache-2.0` is not it, and an expression naming
    a second licence (as `licence_check.mjs` once let through) is not one of the two."""
    catalogue, register = _clean()
    _model(catalogue, "granite4:tiny-h")["licence"] = licence
    _row(register, "granite4:tiny-h")["licence"] = licence
    refused = _run(tmp_path, catalogue, register).refused
    assert any("granite4:tiny-h" in r and licence in r for r in refused), refused


def test_a_register_only_row_is_checked_too(tmp_path: Path) -> None:
    catalogue, register = _clean()
    _row(register, "stanza:en")["origin"]["country"] = "CN"
    refused = _run(tmp_path, catalogue, register).refused
    assert any("stanza:en" in r and "origin" in r and "CN" in r for r in refused), (
        refused
    )
    licensed = _clean()
    _row(licensed[1], "stanza:en")["licence"] = "GPL-3.0"
    refused = _run(tmp_path, *licensed).refused
    assert any("stanza:en" in r and "GPL-3.0" in r for r in refused), refused


def test_an_unread_seat_is_unconfirmed_and_refused_at_release(tmp_path: Path) -> None:
    clean = _write(tmp_path, *_clean())
    assert (
        model_allow_check.main(
            ["--catalogue", str(clean[0]), "--register", str(clean[1]), "--release"]
        )
        == 0
    )
    paths = _write(tmp_path, *_unread_minilm())
    assert (
        model_allow_check.main(
            ["--catalogue", str(paths[0]), "--register", str(paths[1])]
        )
        == 0
    )
    assert (
        model_allow_check.main(
            ["--catalogue", str(paths[0]), "--register", str(paths[1]), "--release"]
        )
        == 1
    )


def test_a_seat_neither_read_nor_owed_is_refused(tmp_path: Path) -> None:
    catalogue, register = _unread_minilm()
    del _row(register, "all-minilm:22m-l6-v2-fp16")["origin"]["must_read"]
    refused = _run(tmp_path, catalogue, register).refused
    assert any(
        "all-minilm" in r and "origin" in r and "nothing" in r for r in refused
    ), refused
    unread = _clean()
    del _row(unread[1], "granite4:1b")["publisher"]["read"]
    refused = _run(tmp_path, *unread).refused
    assert any(
        "granite4:1b" in r and "publisher" in r and "where" in r for r in refused
    ), refused


def test_a_row_with_no_publisher_is_refused(tmp_path: Path) -> None:
    catalogue, register = _clean()
    del _row(register, "stanza:en")["publisher"]
    refused = _run(tmp_path, catalogue, register).refused
    assert any("stanza:en" in r and "publisher" in r for r in refused), refused


def test_a_catalogue_party_unlike_its_register_rows_is_refused(tmp_path: Path) -> None:
    catalogue, register = _clean()
    _model(catalogue, "granite4:micro")["publisher"]["name"] = "Someone else"
    refused = _run(tmp_path, catalogue, register).refused
    assert any("granite4:micro" in r and "register" in r for r in refused), refused
    licensed = _clean()
    _model(licensed[0], "Systran/faster-whisper-tiny.en")["licence"] = "Apache-2.0"
    refused = _run(tmp_path, *licensed).refused
    assert any("faster-whisper" in r and "register" in r for r in refused), refused


def test_a_catalogued_model_with_no_register_row_is_refused(tmp_path: Path) -> None:
    catalogue, register = _clean()
    register["rows"] = [
        r for r in register["rows"] if r.get("name") != "granite4:small-h"
    ]
    refused = _run(tmp_path, catalogue, register).refused
    assert any("granite4:small-h" in r and "no row" in r for r in refused), refused


def test_a_retired_name_is_not_a_model_and_is_not_checked(tmp_path: Path) -> None:
    catalogue, register = _clean()
    assert catalogue["retired"], (
        "the premise: the catalogue retires names (ADR-095 Amendment 4)"
    )
    result = _run(tmp_path, catalogue, register)
    assert not any("qwen" in line for line in result.refused + result.unconfirmed)


def test_the_check_says_what_it_refused_and_exits_non_zero(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    catalogue, register = _clean()
    _set_both(catalogue, register, "granite4:micro", "origin", "CN")
    paths = _write(tmp_path, copy.deepcopy(catalogue), register)
    assert (
        model_allow_check.main(
            ["--catalogue", str(paths[0]), "--register", str(paths[1])]
        )
        == 1
    )
    said = capsys.readouterr().out
    assert "granite4:micro" in said and "CN" in said and "ADR-154" in said


def test_the_shipped_catalogues_parties_are_adr_154s() -> None:
    """The shipped catalogue holds ADR-154's table. (Its register half, the owner's file, is held by the check
    itself once the owner's diff is applied: `python -m tools.model_allow_check`.)"""
    document = yaml.safe_load(CATALOGUE.read_text(encoding="utf-8"))
    for model in document["models"]:
        (pub, pub_c), (org, org_c) = PARTIES[model["name"]]
        assert model["publisher"] == {"name": pub, "country": pub_c}, model["name"]
        assert model["origin"] == {"name": org, "country": org_c}, model["name"]


def _release(
    tmp_path: Path, catalogue: dict[str, Any], register: dict[str, Any]
) -> str | None:
    """The register's own `release_refusal`, which `release-check` (the publish script) and
    `tools/release_local.py` both call, over these two files."""
    from tools import licence_register

    catalogue_path, _ = _write(tmp_path, catalogue, register)
    return licence_register.release_refusal(
        register["rows"], held=frozenset(), catalogue=catalogue_path
    )


def test_both_release_paths_wait_for_an_unread_seat(tmp_path: Path) -> None:
    """ADR-154 decision 5: an unread seat holds a release as an unconfirmed licence does."""
    catalogue, register = _unread_minilm()
    refusal = _release(tmp_path, catalogue, register)
    assert refusal is not None and "all-minilm" in refusal and "Microsoft" in refusal, (
        refusal
    )
    minilm = _row(register, "all-minilm:22m-l6-v2-fp16")["origin"]
    minilm.update({"country": "US", "read": "planted"})
    minilm.pop("must_read")
    _model(catalogue, "all-minilm:22m-l6-v2-fp16")["origin"]["country"] = "US"
    assert _release(tmp_path, catalogue, register) is None


def _all_read(catalogue: dict[str, Any], register: dict[str, Any]) -> None:
    """Every seat read, so a release refusal below is the plant's alone."""
    _set_both(catalogue, register, "all-minilm:22m-l6-v2-fp16", "origin", "US")


def test_a_release_waits_for_a_party_seated_off_the_list(tmp_path: Path) -> None:
    """Review2's M1 (05:19): a *refused* seat must hold a release too, not only an unread one."""
    catalogue, register = _clean()
    _all_read(catalogue, register)
    assert _release(tmp_path, catalogue, register) is None, (
        "the premise: clean, nothing owed"
    )
    _set_both(catalogue, register, "Systran/faster-whisper-tiny.en", "origin", "CN")
    refusal = _release(tmp_path, catalogue, register)
    assert refusal is not None and "faster-whisper" in refusal and "CN" in refusal, (
        refusal
    )


def test_a_release_waits_for_a_licence_off_the_list(tmp_path: Path) -> None:
    catalogue, register = _clean()
    _all_read(catalogue, register)
    _model(catalogue, "granite4:tiny-h")["licence"] = "Llama-3.1-Community"
    _row(register, "granite4:tiny-h")["licence"] = "Llama-3.1-Community"
    refusal = _release(tmp_path, catalogue, register)
    assert refusal is not None and "Llama-3.1-Community" in refusal, refusal


def test_a_release_waits_for_a_register_with_no_parties_as_it_stands_before_the_owners_diff() -> (
    None
):
    """The register's real rows in their shape before the owner's diff: no weight row has a publisher or
    an origin. A release must wait for every one of them (review2's M1 and S3)."""
    from tools import licence_register

    rows = copy.deepcopy(licence_register.load_register())
    for row in rows:
        row.pop("publisher", None)
        row.pop("origin", None)
    refusal = licence_register.release_refusal(rows, held=frozenset())
    assert (
        refusal is not None
        and "granite4:micro" in refusal
        and "no publisher" in refusal
    ), refusal


def test_an_unconfirmed_licence_holds_a_release_whatever_licence_it_writes(
    tmp_path: Path,
) -> None:
    """The clearing review's S5: `status: unconfirmed` is unconfirmed whether or not the row writes a
    licence, so `--release` refuses it as the docstring says. (The register's own gate refuses that
    row's shape as well; this check runs in its own CI job and holds it alone.)"""
    catalogue, register = _clean()
    _all_read(catalogue, register)
    _row(register, "granite4:tiny-h")["status"] = "unconfirmed"
    assert _row(register, "granite4:tiny-h")["licence"] == "Apache-2.0"
    result = _run(tmp_path, catalogue, register)
    assert any("granite4:tiny-h" in u and "licence" in u for u in result.unconfirmed), (
        result
    )
    paths = _write(tmp_path, catalogue, register)
    argv = ["--catalogue", str(paths[0]), "--register", str(paths[1])]
    assert model_allow_check.main(argv) == 0
    assert model_allow_check.main([*argv, "--release"]) == 1


def test_a_confirmed_row_with_no_licence_is_refused(tmp_path: Path) -> None:
    """S5's related gap: a confirmed row that writes no licence is refused, not taken for unconfirmed
    (a register-only row, so the catalogue's own licence cannot be what refuses it)."""
    catalogue, register = _clean()
    _row(register, "stanza:en")["licence"] = None
    result = _run(tmp_path, catalogue, register)
    assert any("stanza:en" in r and "licence None" in r for r in result.refused), result
    assert not any("stanza:en" in u for u in result.unconfirmed), result


def _real_rows_with_parties() -> list[dict[str, Any]]:
    """The register's real weight rows. A party the owner's diff has written is kept as written; one it
    has not yet (the tree before that diff) is filled, for a catalogued model from the catalogue's own
    party, else as a planted US seat, so the plant below is the only seat off the list either way."""
    from tools import licence_register

    by_name = {
        m["name"]: m
        for m in yaml.safe_load(CATALOGUE.read_text(encoding="utf-8"))["models"]
    }
    rows = copy.deepcopy(licence_register.load_register())
    for row in rows:
        if row.get("kind") != "weight":
            continue
        for role in ("publisher", "origin"):
            if row.get(role) is None:
                party = by_name.get(row["name"], {}).get(role) or {
                    "name": "Planted",
                    "country": "US",
                }
                row[role] = _party(party["name"], party["country"], register=True)
    return rows


def test_a_seat_off_the_list_in_the_real_register_is_refused() -> None:
    """The clearing review's S6: one plant on the register's own rows, not the synthetic ones. W8b (the
    transformers recogniser's weights, a row the catalogue does not hold) has its origin read as CN. W8b left the
    release on 11 December 2026 (R273), so the plant is on W7, the Stanza model, a row of the same shape."""
    from tools import licence_register

    rows = _real_rows_with_parties()
    row = next(r for r in rows if r.get("id") == "W7")
    clean = model_allow_check.release_lines(rows, CATALOGUE)
    assert not any("W7 " in line and "refused" in line for line in clean), clean
    row["origin"] = {"name": "Planted", "country": "CN", "read": "planted"}
    lines = model_allow_check.release_lines(rows, CATALOGUE)
    assert any(
        line.startswith("refused")
        and "W7 " in line
        and "origin" in line
        and "CN" in line
        for line in lines
    ), lines
    refusal = licence_register.release_refusal(rows, held=frozenset())
    assert refusal is not None and "W7 " in refusal and "CN" in refusal, refusal


def test_a_row_out_of_the_release_is_not_read_for_it_and_the_same_row_in_is() -> None:
    """R273: W8b stays in the register, marked `not_in_release`, and the release's model check leaves it out. The plant
    is the real row (`_real_rows_with_parties`) with a CN origin: refused while it is in, silent once it is out."""
    rows = _real_rows_with_parties()
    row = next(r for r in rows if r.get("id") == "W7")
    row["origin"] = {"name": "Planted", "country": "CN", "read": "planted"}
    assert any("W7 " in line and "refused" in line for line in model_allow_check.release_lines(rows, CATALOGUE))
    row["not_in_release"] = "0.7.5"
    assert not any("W7 " in line for line in model_allow_check.release_lines(rows, CATALOGUE))


def test_the_real_register_keeps_w8b_out_of_the_release() -> None:
    """R273: W8b stays a named row, marked out of 0.7.5, and no line of the release check is about it. Skipped, not passed,
    while the register in hand lacks the mark (before the owner applies `2026-12-11_1700_B-sol-w8b-register.owner-diff`)."""
    rows = _real_rows_with_parties()
    row = next(r for r in rows if r.get("id") == "W8b")
    if not row.get("not_in_release"):
        pytest.skip("the register in hand does not yet mark W8b not_in_release")
    assert row["not_in_release"] == "0.7.5"
    assert row.get("named_in") == ["packages/adapters/recognise_transformers/adapter.py"]  # still named: it is in the tree
    assert not any("W8b" in line for line in model_allow_check.release_lines(rows, CATALOGUE))
    del row["not_in_release"]
    assert any("W8b" in line for line in model_allow_check.release_lines(rows, CATALOGUE)), "the mark is what leaves it out"


#: The European Union's members, by ISO 3166-1 alpha-2, as the EU lists its 27 countries.
EU_MEMBERS = {
    "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE",
    "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
}  # fmt: skip


def test_the_eu_is_its_27_members() -> None:
    """Review2's M2 (05:19): the list once had 26, without Hungary."""
    assert len(EU_MEMBERS) == 27
    assert model_allow_check.EU == EU_MEMBERS


@pytest.mark.parametrize("country", sorted(EU_MEMBERS))
def test_every_eu_member_passes(tmp_path: Path, country: str) -> None:
    catalogue, register = _clean()
    _set_both(catalogue, register, "moondream:1.8b-v2-q4_K_M", "publisher", country)
    assert _run(tmp_path, catalogue, register).refused == []


def test_licence_check_says_a_refused_model_as_refused_not_as_unsettled(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Review2's S1 (05:30): `licence-check` once printed every release-refusal line as "NOT YET SETTLED",
    an allow-list refusal (a `CN` origin) among them. A refusal is said as one, naming the gate that fails on
    it; only an unread seat is not yet settled."""
    from tools import licence_check, licence_register

    refusal = (
        "the licence register (spec/LICENCE_REGISTER.yaml) is not settled:\n"
        "  model allow list, refused — W9 x: the origin Y is seated in CN, which is not on the allow list\n"
        "  model allow list, not read yet — W4 z: the origin M's seat is not read yet — read: a page\n"
    )
    monkeypatch.setattr(licence_register, "release_refusal", lambda *a, **k: refusal)
    monkeypatch.setattr(licence_check, "run_pip_licenses", lambda _path: [])
    monkeypatch.setattr(licence_check, "find_data_licence_offenders", list)
    monkeypatch.setattr(licence_check, "find_own_licence_violations", list)
    monkeypatch.setattr("sys.argv", ["licence_check"])
    licence_check.main()
    err = capsys.readouterr().err
    refused = [line for line in err.splitlines() if "seated in CN" in line]
    unread = [line for line in err.splitlines() if "M's seat" in line]
    assert refused and all("NOT YET SETTLED" not in line for line in refused), err
    assert all(
        "MODEL ALLOW LIST REFUSES" in line and "model-allow-check" in line
        for line in refused
    ), err
    assert unread and all("NOT YET SETTLED" in line for line in unread), err
