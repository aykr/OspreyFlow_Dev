"""Where the product is, how to run its Python, and where its deployment is rendered
(`06_DECISIONS.md` ADR-114 Amendment 3 decision 3).

The command knows its checkout from `OSPREYFLOW_HOME`, else the folder the bootstrap recorded, else
the checkout it is run inside; it says so when the recorded one wins over a different one it is run
inside (ADR-114 Amendment 50). A "product folder" is the one holding `harness/__init__.py` and
`osprey.yaml`: the repository root in the user's repository, or `OspreyFlow_Core` inside the
developer repository.
"""

from __future__ import annotations

import os
from collections.abc import Callable, Mapping
from pathlib import Path

import yaml

#: The file the bootstrap writes the product path into, below `~/.config` (below `%APPDATA%` on
#: Windows). `install.sh` and `install.ps1` write the same place.
HOME_FILE_PARTS = ("ospreyflow", "home")
DEFAULT_PROFILE = "local-lite"


class CommandRefused(Exception):
    """Something the person can fix; the message says what, in words."""


def home_file(env: Mapping[str, str] | None = None) -> Path:
    env = os.environ if env is None else env
    if os.name == "nt" and env.get("APPDATA"):
        base = Path(env["APPDATA"])
    else:
        base = Path(env.get("XDG_CONFIG_HOME") or Path.home() / ".config")
    return base.joinpath(*HOME_FILE_PARTS)


def read_recorded_home() -> Path | None:
    """The product path the bootstrap recorded, or None when there is none."""
    try:
        text = home_file().read_text(encoding="utf-8").strip()
    except OSError:
        return None
    return Path(text) if text else None


def _is_product(folder: Path) -> bool:
    return (folder / "harness" / "__init__.py").is_file() and (folder / "osprey.yaml").is_file()


def _walk_up(start: Path | None) -> Path | None:
    """The product folder from `start` (the current folder when None) upwards, or None.

    A folder that is the developer repository stands for its `OspreyFlow_Core`. A folder the person
    cannot search holds no product they can use, so it is passed over, not allowed to end the
    command in a traceback (the recorded home may well be serving it)."""
    try:
        here = (start or Path.cwd()).resolve()
    except OSError:  # the current folder was deleted under the shell: nothing to look upwards from
        return None
    for folder in (here, *here.parents):
        for candidate in (folder, folder / "OspreyFlow_Core"):
            try:
                if _is_product(candidate):
                    return candidate
            except OSError:  # refused (EACCES, EPERM) or otherwise unreadable: not a product here
                continue
    return None


def find_product(
    start: Path | None,
    env: Mapping[str, str],
    *,
    recorded: Callable[[], Path | None] = read_recorded_home,
    notice: Callable[[str], object] | None = None,
) -> Path:
    """The product folder, from `OSPREYFLOW_HOME`, else the recorded folder, else by walking up from
    `start` (the current folder when None). A folder that is the developer repository stands for its
    `OspreyFlow_Core`.

    The order is ADR-114 Amendment 3 decision 3, and saying so does not change it (Amendment 50):
    when the recorded folder wins and the walk up from `start` finds a different product, `notice`
    is given one line in words, before anything is done. Nothing is said when `OSPREYFLOW_HOME`
    chose, when the two are the same folder, or when the current folder holds no product."""
    chosen = env.get("OSPREYFLOW_HOME")
    if chosen:
        folder = Path(chosen).expanduser()
        if not _is_product(folder):
            raise CommandRefused(
                f"OSPREYFLOW_HOME is {folder}, which holds no OspreyFlow checkout (it needs "
                "harness/__init__.py and osprey.yaml). Point it at the checkout, or unset it."
            )
        return folder
    remembered = recorded()
    found = _walk_up(start)
    if remembered is not None and _is_product(remembered):
        if notice is not None and found is not None and found.resolve() != remembered.resolve():
            notice(
                f"using the recorded folder {remembered}, not the checkout you are in ({found}). "
                f"To use this one, set OSPREYFLOW_HOME={found}."
            )
        return remembered
    if found is not None:
        return found
    raise CommandRefused(
        "No OspreyFlow checkout found here. Run the bootstrap (install.sh or install.ps1) once, "
        "run this from inside the checkout, or set OSPREYFLOW_HOME to it."
    )


def python_for(product: Path, *, windows: bool | None = None) -> list[str]:
    """The command that runs Python inside the checkout's own environment: its `.venv` when it has
    one, else `uv run`, which makes one."""
    windows = os.name == "nt" if windows is None else windows
    interpreter = product / ".venv" / ("Scripts/python.exe" if windows else "bin/python")
    if interpreter.exists():
        return [str(interpreter)]
    return ["uv", "run", "--project", str(product), "python"]


def read_config(product: Path) -> dict[str, object]:
    """The product's `osprey.yaml` as plain data; empty when it holds nothing."""
    loaded = yaml.safe_load((product / "osprey.yaml").read_text(encoding="utf-8")) or {}
    if not isinstance(loaded, dict):
        raise CommandRefused(f"{product / 'osprey.yaml'} does not hold settings.")
    return loaded


def deployment_dir(product: Path) -> Path:
    """Where the harness renders this product's deployment: `deploy/generated/<deployment.name>`,
    else `deploy/generated/<profile>` (ADR-132 Amendment 1; `schemas.deployment.generated_folder`
    is the same rule, and `test_deployment_name.py` holds the two to each other)."""
    config = read_config(product)
    deployment = config.get("deployment")
    name = deployment.get("name") if isinstance(deployment, dict) else None
    return product / "deploy" / "generated" / str(name or config.get("profile") or DEFAULT_PROFILE)


#: Where a Lite install answers (ADR-114 Amendment 4): the front proxy on this machine's port 443,
#: over HTTPS with the deployment's own certificate authority (B20, the owner's ruling of 1
#: December 2026: `harness.local_ca`), so the page service can sign people in.
LITE_ORIGIN = "https://ospreyflow.localhost"
#: What an `osprey.yaml` that names no address answers at: the schema's own default
#: (`schemas.deployment.DEFAULT_PUBLIC_ORIGIN`; `test_lite_https.py` holds the two to each other).
UNNAMED_ORIGIN = "http://ospreyflow.localhost"


def public_origin(product: Path) -> str:
    """The address the Glass is reached at: `network.public_origin`, else the schema's default."""
    network = read_config(product).get("network")
    if isinstance(network, dict) and network.get("public_origin"):
        return str(network["public_origin"])
    return UNNAMED_ORIGIN
