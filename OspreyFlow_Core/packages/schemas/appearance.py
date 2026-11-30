"""*Admin › Themes*' settings (`06_DECISIONS.md` ADR-152 Amendment 6): the Themes keys, held to one
set of types, limits and validators, shared by `osprey.yaml`'s `appearance:` (`AppearanceConfig`,
`schemas/deployment.py`) and the Conduit's appearance file (`appearance.yaml`,
`services/api/appearance_admin.py`), so the two can never drift; and the public read's answer,
`AppearanceTold`, whose keys are a fixed list (Amendment 6 point 7).

`brand` and `govuk_identity` are not Themes keys: they are deployment settings, changed only by a
re-render (point 4), and `ThemesSettings` refuses either (`extra="forbid"`; the Conduit's route
refuses them in words of their own first).
"""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

#: The longest banner, in characters (ADR-132 Amendment 7).
BANNER_LIMIT = 200
BANNER_WORDS = f"appearance.banner_text must be one line of at most {BANNER_LIMIT} characters"


def one_line_banner(value: str | None) -> str | None:
    """One line of at most 200 characters, not blank (ADR-132 Amendment 7)."""
    one_line = "\n" not in value and "\r" not in value if value is not None else True
    if value is not None and (not value.strip() or len(value) > BANNER_LIMIT or not one_line):
        raise ValueError(BANNER_WORDS)
    return value


ServiceName = Annotated[
    str | None,
    Field(min_length=1, description="Default: none. The service's name, in the page title."),
]
Organisation = Annotated[
    str | None,
    Field(
        min_length=1,
        description="Default: none. The organisation in the GOV.UK footer and the page title.",
    ),
]
Phase = Annotated[
    Literal["alpha", "beta", "live", "none"],
    Field(description="Default: none. The phase banner shows at alpha or beta."),
]
BannerText = Annotated[
    str | None,
    AfterValidator(one_line_banner),
    Field(
        description=(
            'Default: none. The banner\'s own words, in place of "This is a new service.", in '
            "the Glass and on the sign-in page: after the phase's tag at alpha or beta, alone at "
            "live or none. One line of at most 200 characters (ADR-132 Amendment 7)."
        ),
    ),
]
Brand = Literal["ospreyflow", "govuk"]


class ThemesSettings(BaseModel):
    """The Themes keys: what *Admin › Themes* changes and the appearance file holds, whole. A key
    left out takes its default here, never `osprey.yaml`'s (Amendment 6 point 3: no key-by-key
    overlay)."""

    model_config = ConfigDict(extra="forbid")

    service_name: ServiceName = None
    organisation: Organisation = None
    phase: Phase = "none"
    banner_text: BannerText = None


class LogoRecord(BaseModel):
    """The logo, as the appearance file records it (Amendment 6 point 5): its kind and the SHA-256
    digest of its bytes, never the bytes, which sit beside the file."""

    model_config = ConfigDict(extra="forbid")

    kind: Literal["png", "svg"]
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")


class AppearanceHeld(ThemesSettings):
    """The appearance file: the Themes keys, whole, and the logo's record when one is set. Never
    `brand` or `govuk_identity`."""

    logo: LogoRecord | None = None


class LogoTold(BaseModel):
    """The logo as the public read tells it: its fixed address and its digest, no path on disk."""

    model_config = ConfigDict(extra="forbid")

    address: Literal["/v1/appearance/logo"]
    sha256: str


#: The Themes keys, in the order the file and the form hold them.
THEMES_KEYS: tuple[str, ...] = tuple(ThemesSettings.model_fields)  # never `logo`
#: The two keys of `appearance:` that are deployment settings, never the file's (point 4).
IDENTITY_KEYS: tuple[str, ...] = ("brand", "govuk_identity")


class AppearanceTold(BaseModel):
    """`GET /v1/appearance`'s answer, to everyone, before sign-in as well as after (Amendment 6
    point 7): the presentational keys only, a fixed list in its test. Never the file's path,
    whether the file exists, the audit, who changed anything or when. `brand` and `govuk_identity`
    are `osprey.yaml`'s, told as facts that no change made here moves; `banner_text` is left out
    when unset, as `AppearanceConfig.told()` leaves it."""

    model_config = ConfigDict(extra="forbid")

    brand: Brand
    govuk_identity: bool
    service_name: str | None
    organisation: str | None
    phase: Literal["alpha", "beta", "live", "none"]
    banner_text: str | None = Field(default=None, exclude_if=lambda unset: unset is None)
    #: Slice AD4a2: when a logo is set, its address and digest; left out when not.
    logo: LogoTold | None = Field(default=None, exclude_if=lambda unset: unset is None)


ALL_MODELS: tuple[type[BaseModel], ...] = (
    ThemesSettings, LogoRecord, AppearanceHeld, LogoTold, AppearanceTold,
)  # fmt: skip
