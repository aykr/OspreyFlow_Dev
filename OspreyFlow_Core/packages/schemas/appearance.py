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

# --- the wider list (slice AD4e; Amendment 6 point 6, Amendment 1 decision 4) ---------------------
#
# Typed data with fixed limits, drawn only through the GOV.UK tree's own macros
# (`apps/pages/tree-govuk/macros/frame.njk`), never a template. Each refusal names the link by its
# place, or the slot, and the reason, never the value sent.

LINK_LIMIT = 8
LINK_TEXT_LIMIT = 60
WORDING_LIMIT = 500
#: "No markup and no template syntax", as checked (Amendment 6 point 6 [for approval], T-1d (a)).
PLAIN_WORDS = "no < or >, no {{, {% or {#, and no line break"
_NOT_PLAIN = ("<", ">", "{{", "{%", "{#", "\n", "\r")


def is_plain(value: str) -> bool:
    return not any(mark in value for mark in _NOT_PLAIN)


def address_problem(href: str) -> str | None:
    """Why an address is not one a page may link to, or None: a same-origin path (`/` then a path,
    never `//`), or an `https://` address with a host and no name or password in it; never a
    backslash or a control character anywhere."""
    from urllib.parse import urlsplit

    if "\\" in href or any(ord(c) < 32 or ord(c) == 127 for c in href):
        return "the address must hold no backslash and no control character"
    if href.startswith("/") and not href.startswith("//"):
        return None
    if href[:8].lower() != "https://":
        return "the address must start with / or https://"
    parts = urlsplit(href)
    if "@" in parts.netloc:
        return "the address must not hold a name or a password"
    if not parts.hostname:
        return "the address must name a host"
    return None


class ThemeLink(BaseModel):
    """One header or footer link: its words and its address. Checked by the list that holds it,
    which names it by its place."""

    model_config = ConfigDict(extra="forbid")

    text: str
    href: str


def _links(label: str, plural: str) -> object:
    def check(links: list[ThemeLink] | None) -> list[ThemeLink] | None:
        if links is None:
            return None
        if len(links) > LINK_LIMIT:
            raise ValueError(f"There may be at most {LINK_LIMIT} {plural}.")
        for at, link in enumerate(links, start=1):
            if not 1 <= len(link.text) <= LINK_TEXT_LIMIT or not link.text.strip():
                raise ValueError(
                    f"{label} {at}: the link text must be 1 to {LINK_TEXT_LIMIT} characters."
                )
            if not is_plain(link.text):
                raise ValueError(f"{label} {at}: the link text must be plain text: {PLAIN_WORDS}.")
            problem = address_problem(link.href)
            if problem is not None:
                raise ValueError(f"{label} {at}: {problem}.")
        return links

    return check


def _address(label: str) -> object:
    def check(href: str | None) -> str | None:
        if href is None:
            return None
        problem = address_problem(href)
        if problem is not None:
            raise ValueError(f"{label}: {problem}.")
        return href

    return check


def _wording(label: str) -> object:
    def check(words: str | None) -> str | None:
        if words is not None and (
            not words.strip() or len(words) > WORDING_LIMIT or not is_plain(words)
        ):
            raise ValueError(
                f"{label} must be plain text of at most {WORDING_LIMIT} characters: {PLAIN_WORDS}."
            )
        return words

    return check


HeaderLinks = Annotated[
    list[ThemeLink] | None,
    AfterValidator(_links("Header link", "header links")),  # type: ignore[arg-type]
    Field(
        description=(
            "Default: none. At most 8 links after the places in the GOV.UK header: text 1 to 60 "
            "characters, a / path or an https:// address."
        )
    ),
]
FooterLinks = Annotated[
    list[ThemeLink] | None,
    AfterValidator(_links("Footer link", "footer links")),  # type: ignore[arg-type]
    Field(
        description=(
            "Default: none. At most 8 links in the GOV.UK footer, before the statement links."
        )
    ),
]
FooterStatement = Annotated[
    str | None,
    AfterValidator(_wording("The footer statement")),  # type: ignore[arg-type]
    Field(
        description=(
            "Default: none. A paragraph under the GOV.UK footer's links: plain text, at most 500 "
            "characters."
        )
    ),
]
SignInSentence = Annotated[
    str | None,
    AfterValidator(_wording("The sign-in sentence")),  # type: ignore[arg-type]
    Field(
        description=(
            "Default: none. A sentence under the sign-in form, at the next re-render: plain text, "
            "at most 500 characters."
        )
    ),
]
AccessibilityStatement = Annotated[
    str | None,
    AfterValidator(_address("Accessibility statement")),  # type: ignore[arg-type]
    Field(
        description=(
            "Default: the service's own page. The footer's accessibility statement link: a / path "
            "or an https:// address."
        )
    ),
]
PrivacyNotice = Annotated[
    str | None,
    AfterValidator(_address("Privacy notice")),  # type: ignore[arg-type]
    Field(
        description=(
            "Default: none (no link). The footer's privacy notice link: a / path or an https:// "
            "address."
        )
    ),
]
Cookies = Annotated[
    str | None,
    AfterValidator(_address("Cookies")),  # type: ignore[arg-type]
    Field(
        description=(
            "Default: the service's own page. The footer's cookies link: a / path or an https:// "
            "address."
        )
    ),
]
#: The wider list's keys, in the order the file, the form and the read hold them.
WIDER_KEYS: tuple[str, ...] = (
    "header_links", "footer_links", "footer_statement", "sign_in_sentence",
    "accessibility_statement", "privacy_notice", "cookies",
)  # fmt: skip


class ThemesSettings(BaseModel):
    """The Themes keys: what *Admin › Themes* changes and the appearance file holds, whole. A key
    left out takes its default here, never `osprey.yaml`'s (Amendment 6 point 3: no key-by-key
    overlay)."""

    model_config = ConfigDict(extra="forbid")

    service_name: ServiceName = None
    organisation: Organisation = None
    phase: Phase = "none"
    banner_text: BannerText = None
    # The wider list (slice AD4e).
    header_links: HeaderLinks = None
    footer_links: FooterLinks = None
    footer_statement: FooterStatement = None
    sign_in_sentence: SignInSentence = None
    accessibility_statement: AccessibilityStatement = None
    privacy_notice: PrivacyNotice = None
    cookies: Cookies = None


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
    #: Slice AD4e: the wider list, each left out when unset (the fixed list grows by exactly these
    #: seven).
    header_links: list[ThemeLink] | None = Field(
        default=None, exclude_if=lambda unset: unset is None
    )
    footer_links: list[ThemeLink] | None = Field(
        default=None, exclude_if=lambda unset: unset is None
    )
    footer_statement: str | None = Field(default=None, exclude_if=lambda unset: unset is None)
    sign_in_sentence: str | None = Field(default=None, exclude_if=lambda unset: unset is None)
    accessibility_statement: str | None = Field(
        default=None, exclude_if=lambda unset: unset is None
    )
    privacy_notice: str | None = Field(default=None, exclude_if=lambda unset: unset is None)
    cookies: str | None = Field(default=None, exclude_if=lambda unset: unset is None)
    #: Slice AD4a2: when a logo is set, its address and digest; left out when not.
    logo: LogoTold | None = Field(default=None, exclude_if=lambda unset: unset is None)


ALL_MODELS: tuple[type[BaseModel], ...] = (
    ThemeLink, ThemesSettings, LogoRecord, AppearanceHeld, LogoTold, AppearanceTold,
)  # fmt: skip
