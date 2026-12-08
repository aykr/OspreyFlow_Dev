"""Shared fixtures for the licence register's tests."""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml


@pytest.fixture
def settled_catalogue(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """`06_DECISIONS.md` ADR-154: a release waits for the model allow list's whole check (review2's M1), so a
    test of a release going on settles the model catalogue as it settles the register: a copy of the shipped
    catalogue with every unread seat read, put where both release paths read it."""
    from tools import model_allow_check

    document = yaml.safe_load(model_allow_check.CATALOGUE.read_text(encoding="utf-8"))
    for model in document["models"]:
        for role in ("publisher", "origin"):
            if model[role]["country"] is None:
                model[role]["country"] = "US"
    path = tmp_path / "model_catalogue.yaml"
    path.write_text(yaml.safe_dump(document, sort_keys=False), encoding="utf-8")
    monkeypatch.setattr(model_allow_check, "CATALOGUE", path)
    return path
