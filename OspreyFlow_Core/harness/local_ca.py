"""Lite's own certificate authority (backlog B20; the owner's ruling of 1 December 2026).

A Lite deployment whose `network.public_origin` is `https://` is served over HTTPS with a
certificate signed by an authority made on this computer, for this deployment alone, so that the
page service (`apps/pages`), which signs people in only over HTTPS or exact loopback, can verify the
identity name's certificate: it is given the authority's **public root alone** (`root.pem`, mounted
read-only, named by node's trust variable: `harness.page_addresses`). The person trusts the same
root once in their browser or system (`ospreyflow install` says where it is and how).

Why not Caddy's own internal authority: its root sits in the proxy's data volume beside its private
key, and handing it out would mean taking it from there; here the root's key is a file of the
deployment's own folder, `600`, mounted into **no** container.

**What is made, once per deployment, in `<the deployment's folder>/pki/`:**

* `root.pem` and `root-key.pem`: the root, ECDSA P-256, about ten years, `basicConstraints`
  CA:true with a path length of 0, `keyUsage` keyCertSign and cRLSign, and a name constraint that
  lets it sign only under the deployment's own names (`localhost` and every name under it for a
  `.localhost` deployment; the host and the names under it otherwise), so a root a person has
  trusted cannot be made to vouch for any other site. **Never made again unless asked**
  (`ensure(..., new_root=True)`): a root already trusted in someone's browser stays trusted.
  **Except where its key is gone** (R13, the owner's ruling of 2 December 2026): `root-key.pem` is
  in no backup (`harness.backup` copies nothing of `pki/`), so a deployment brought back has no
  key, and a root without its key can sign nothing; a new root and leaf are made, and the install
  and the restore say which root to trust once more.
* `site.pem` and `site-key.pem`: the leaf the front proxy serves, ECDSA P-256, about 397 days, for
  exactly the deployment's names (the site, the identity name and the dashboards' name, from
  `harness.site.sites`, which takes them from `harness.page_addresses`), as DNS names, `serverAuth`.
  Made again when it has under thirty days left, when its names are not exactly the deployment's,
  or when it was not signed by the root beside it.

The keys are `600` from their first byte (`harness.atomic.replace_whole`); the two certificates
`644`. `root-key.pem` is read only here, to sign a leaf.
"""

from __future__ import annotations

import datetime as dt
from dataclasses import dataclass
from pathlib import Path

from cryptography import x509
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

from schemas.deployment import OspreyConfig, Profile

#: The folder, inside the deployment's own, that holds the authority and the leaf.
FOLDER = "pki"
ROOT = "root.pem"
ROOT_KEY = "root-key.pem"
SITE = "site.pem"
SITE_KEY = "site-key.pem"
#: The files no container may mount: the two private keys.
PRIVATE = (ROOT_KEY, SITE_KEY)
#: Each file and its mode.
MODES = {ROOT: 0o644, ROOT_KEY: 0o600, SITE: 0o644, SITE_KEY: 0o600}

ROOT_DAYS = 3650
LEAF_DAYS = 397
#: A leaf with fewer days left than this is made again.
RENEW_WITHIN_DAYS = 30


class LocalCaRefused(ValueError):
    """The authority in a deployment's `pki/` folder cannot be used as it is, and is not replaced
    unasked: said in words, with what to do."""


def applies(config: OspreyConfig) -> bool:
    """Whether the deployment is served with its own authority: Lite over `https://`. Lite over
    plain HTTP is not (and the page service stays refused there: `harness.page_addresses`)."""
    from harness.page_addresses import parse_origin

    return config.profile is Profile.LOCAL_LITE and parse_origin(config)[0] == "https"


def names(config: OspreyConfig) -> tuple[str, ...]:
    """The names the leaf carries: the deployment's site, its identity name and its dashboards'
    name, as `harness.site.sites` makes them (lower case, no port)."""
    from harness.site import sites

    found = sites(config)
    return (found.host, found.identity_host, found.dashboards_host)


def permitted_subtree(host: str) -> str:
    """The one DNS subtree the root may sign under: `localhost` (itself and every name under it)
    for a `.localhost` deployment, which a browser resolves to this computer alone; the host
    itself, and the names under it, otherwise."""
    bare = host.rstrip(".").lower()
    return "localhost" if bare == "localhost" or bare.endswith(".localhost") else bare


@dataclass(frozen=True)
class Issued:
    """What `ensure` did: whether it made the root, and whether it made the leaf."""

    root_made: bool
    leaf_made: bool


def _now() -> dt.datetime:
    return dt.datetime.now(dt.UTC)


def _write(folder: Path, name: str, data: bytes) -> None:
    from harness.atomic import replace_whole

    replace_whole(folder / name, data, mode=MODES[name])


def _key_bytes(key: ec.EllipticCurvePrivateKey) -> bytes:
    return key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    )


def _make_root(folder: Path, host: str, now: dt.datetime) -> None:
    key = ec.generate_private_key(ec.SECP256R1())
    subject = x509.Name(
        [
            x509.NameAttribute(NameOID.ORGANIZATION_NAME, "OspreyFlow"),
            x509.NameAttribute(NameOID.COMMON_NAME, f"OspreyFlow local authority for {host}"),
        ]
    )
    public = key.public_key()
    certificate = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(subject)
        .public_key(public)
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - dt.timedelta(minutes=5))
        .not_valid_after(now + dt.timedelta(days=ROOT_DAYS))
        .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
        .add_extension(
            x509.KeyUsage(
                digital_signature=False,
                content_commitment=False,
                key_encipherment=False,
                data_encipherment=False,
                key_agreement=False,
                key_cert_sign=True,
                crl_sign=True,
                encipher_only=False,
                decipher_only=False,
            ),
            critical=True,
        )
        .add_extension(
            x509.NameConstraints(
                permitted_subtrees=[x509.DNSName(permitted_subtree(host))], excluded_subtrees=None
            ),
            critical=True,
        )
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(public), critical=False)
        .sign(key, hashes.SHA256())
    )
    _write(folder, ROOT_KEY, _key_bytes(key))
    _write(folder, ROOT, certificate.public_bytes(serialization.Encoding.PEM))


def _make_leaf(
    folder: Path,
    wanted: tuple[str, ...],
    root: x509.Certificate,
    root_key: ec.EllipticCurvePrivateKey,
    now: dt.datetime,
) -> None:
    key = ec.generate_private_key(ec.SECP256R1())
    public = key.public_key()
    certificate = (
        x509.CertificateBuilder()
        .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, wanted[0])]))
        .issuer_name(root.subject)
        .public_key(public)
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - dt.timedelta(minutes=5))
        .not_valid_after(now + dt.timedelta(days=LEAF_DAYS))
        .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
        .add_extension(
            x509.KeyUsage(
                digital_signature=True,
                content_commitment=False,
                key_encipherment=False,
                data_encipherment=False,
                key_agreement=False,
                key_cert_sign=False,
                crl_sign=False,
                encipher_only=False,
                decipher_only=False,
            ),
            critical=True,
        )
        .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
        .add_extension(
            x509.SubjectAlternativeName([x509.DNSName(name) for name in wanted]), critical=False
        )
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(public), critical=False)
        .add_extension(
            x509.AuthorityKeyIdentifier.from_issuer_public_key(root_key.public_key()),
            critical=False,
        )
        .sign(root_key, hashes.SHA256())
    )
    # The key first: a leaf on disk always has its key beside it.
    _write(folder, SITE_KEY, _key_bytes(key))
    _write(folder, SITE, certificate.public_bytes(serialization.Encoding.PEM))


def leaf_names(certificate: x509.Certificate) -> set[str]:
    """The DNS names a certificate carries in its subject alternative names."""
    try:
        extension = certificate.extensions.get_extension_for_class(x509.SubjectAlternativeName)
    except x509.ExtensionNotFound:
        return set()
    return set(extension.value.get_values_for_type(x509.DNSName))


def _subtrees(root: x509.Certificate) -> list[str] | None:
    """The DNS subtrees the root may sign under; None where it names no constraint."""
    try:
        constraint = root.extensions.get_extension_for_class(x509.NameConstraints).value
    except x509.ExtensionNotFound:
        return None
    return [
        name.value for name in constraint.permitted_subtrees or [] if isinstance(name, x509.DNSName)
    ]


def _covers(root: x509.Certificate, wanted: tuple[str, ...]) -> bool:
    """Whether the root's name constraint lets it sign every name wanted."""
    subtrees = _subtrees(root)
    if subtrees is None:
        return True
    return all(
        any(name == tree or name.endswith(f".{tree}") for tree in subtrees) for name in wanted
    )


def _signed_by(leaf: x509.Certificate, root: x509.Certificate) -> bool:
    try:
        leaf.verify_directly_issued_by(root)
    except (ValueError, TypeError, InvalidSignature):
        return False
    return True


def _leaf_is_good(
    folder: Path, wanted: tuple[str, ...], root: x509.Certificate, now: dt.datetime
) -> bool:
    site, site_key = folder / SITE, folder / SITE_KEY
    if not (site.is_file() and site_key.is_file()):
        return False
    try:
        leaf = x509.load_pem_x509_certificate(site.read_bytes())
        key = serialization.load_pem_private_key(site_key.read_bytes(), password=None)
    except ValueError:
        return False
    if key.public_key().public_bytes(
        serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
    ) != leaf.public_key().public_bytes(
        serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
    ):  # fmt: skip
        return False
    return (
        _signed_by(leaf, root)
        and leaf_names(leaf) == set(wanted)
        and leaf.not_valid_after_utc - now >= dt.timedelta(days=RENEW_WITHIN_DAYS)
        and leaf.not_valid_before_utc <= now
    )


def _load_root(folder: Path) -> tuple[x509.Certificate, ec.EllipticCurvePrivateKey]:
    try:
        root = x509.load_pem_x509_certificate((folder / ROOT).read_bytes())
        key = serialization.load_pem_private_key((folder / ROOT_KEY).read_bytes(), password=None)
    except ValueError as unreadable:
        raise LocalCaRefused(
            f"the deployment's own certificate authority in {folder} cannot be read "
            f"({unreadable}), and it is not replaced unasked, since a browser may already trust "
            "it: put the files back from a backup, or remove the pki folder to make a new "
            "authority, which every browser must then be told to trust again"
        ) from None
    if not isinstance(key, ec.EllipticCurvePrivateKey) or key.public_key().public_bytes(
        serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
    ) != root.public_key().public_bytes(
        serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
    ):  # fmt: skip
        raise LocalCaRefused(
            f"{folder / ROOT_KEY} is not the key of {folder / ROOT}, so no certificate can be made "
            "with it; it is not replaced unasked: put the pair back from a backup, or remove the "
            "pki folder to make a new authority, which every browser must then trust again"
        )
    return root, key


def ensure(
    folder: Path,
    wanted: tuple[str, ...],
    *,
    now: dt.datetime | None = None,
    new_root: bool = False,
) -> Issued:
    """The authority and its leaf in `folder`, made where they are missing: the root once (or
    again with `new_root`, or where its key is gone: R13), the leaf whenever it is missing, near its
    end, for other names than `wanted`, or not the root's. Refused in words where the root's
    certificate is gone but its key is there, unreadable, not its key's, or may not sign one of the
    names."""
    when = now or _now()
    folder.mkdir(parents=True, exist_ok=True)
    folder.chmod(0o755)
    root_there, key_there = (folder / ROOT).is_file(), (folder / ROOT_KEY).is_file()
    root_made = False
    # R13: the root's key is in no backup, so a root without its key (a deployment brought back)
    # can sign nothing again: a new authority is made, and the person trusts it once more.
    if new_root or not key_there:
        _make_root(folder, wanted[0], when)
        root_made = True
    elif not root_there:
        raise LocalCaRefused(
            f"the deployment's own certificate authority in {folder} has no {ROOT}, and it is "
            "not replaced unasked, since a browser may already trust it: put it back from where "
            "it was trusted, or remove the pki folder to make a new authority, which every "
            "browser must then be told to trust again"
        )
    root, root_key = _load_root(folder)
    if not _covers(root, wanted):
        allowed = " and ".join(_subtrees(root) or [])
        raise LocalCaRefused(
            f"the deployment's own certificate authority in {folder} may sign only under "
            f"{allowed}, and the deployment is now named {wanted[0]}: a new "
            "authority is needed, which every browser must then be told to trust again (remove "
            "the pki folder and apply again)"
        )
    if root_made or not _leaf_is_good(folder, wanted, root, when):
        _make_leaf(folder, wanted, root, root_key, when)
        return Issued(root_made=root_made, leaf_made=True)
    return Issued(root_made=root_made, leaf_made=False)


def carry(installed: Path | None, stage: Path) -> None:
    """The authority a deployment already has (`installed/pki`), put into the staging folder
    (`stage/pki`) with each file's own mode from its first byte, so `ensure` there keeps its root
    and the move puts back what it found."""
    if installed is None or not (installed / FOLDER).is_dir():
        return
    target = stage / FOLDER
    target.mkdir(parents=True, exist_ok=True)
    for name in MODES:
        found = installed / FOLDER / name
        if found.is_file():
            _write(target, name, found.read_bytes())


def place_from(stage: Path, out_dir: Path) -> None:
    """The staged `pki/` put into the deployment's folder: each file that differs replaced whole,
    with its own mode from its first byte (never copied with the umask's mode and then narrowed).
    A file that has not changed is left as it is, so a proxy's mount of it keeps its inode."""
    staged = stage / FOLDER
    if not staged.is_dir():
        return
    target = out_dir / FOLDER
    target.mkdir(parents=True, exist_ok=True)
    target.chmod(0o755)
    for name in MODES:
        found = staged / name
        if not found.is_file():
            continue
        data = found.read_bytes()
        there = target / name
        if there.is_file() and there.read_bytes() == data:
            there.chmod(MODES[name])
            continue
        _write(target, name, data)


def prepare(config: OspreyConfig, stage: Path, installed: Path | None) -> Issued | None:
    """For a deployment served with its own authority (`applies`): the authority it has, carried
    into `stage`, and `ensure`d there for its names. None for any other deployment."""
    if not applies(config):
        return None
    carry(installed, stage)
    return ensure(stage / FOLDER, names(config))


def docker_is_rootless() -> bool:
    """Whether the Docker this deployment runs on is rootless: `docker info` names it among its
    security options. A Docker that cannot be asked is taken as rootful, the ids as before."""
    import subprocess

    try:
        done = subprocess.run(  # noqa: S603, S607
            ["docker", "info", "--format", "{{json .SecurityOptions}}"],
            capture_output=True, text=True, timeout=30, check=False,
        )  # fmt: skip
    except (OSError, subprocess.SubprocessError):
        return False
    return done.returncode == 0 and "name=rootless" in done.stdout


def proxy_ids(owner: object, rootless: bool) -> tuple[int, int]:
    """The uid and gid the front proxy runs as, so it is the account that owns the key **as the
    container sees it**, and the key can stay `600`. On rootful Docker those are the owner's own.
    On rootless Docker the container's 0 is the daemon's own user, and every other id maps into that
    user's subordinate range, so the owner, if it is the daemon's user, is 0; a key owned by any
    other account cannot be read by any id the container has, and is refused in words."""
    import os

    uid, gid = owner.st_uid, owner.st_gid  # type: ignore[attr-defined]
    if not rootless:
        return uid, gid
    if uid != os.getuid() or gid != os.getgid():
        raise LocalCaRefused(
            "the proxy's key must belong to the account that runs rootless Docker "
            f"(uid {os.getuid()}), because no account inside its containers can be another one; it "
            f"belongs to uid {uid}. Give it to that account, keeping it readable by its owner "
            "alone (600)."
        )
    return 0, 0


def owner_lines(stage: Path, rootless: bool | None = None) -> str:
    """The `deployment.env` lines naming the account that owns `site-key.pem`, which the front
    proxy runs as, so the key can stay `600` (as with the organisation's own certificate: ADR-114
    Amendment 33 decision 3): its ids as the proxy's container sees them (`proxy_ids`). `rootless`
    left as None asks the Docker in use."""
    held = (stage / FOLDER / SITE_KEY).stat()
    uid, gid = proxy_ids(held, docker_is_rootless() if rootless is None else rootless)
    return (
        "# The account that owns pki/site-key.pem, as the proxy's container sees it; "
        "the proxy runs as it (B20).\n"
        f"OSPREY_PROXY_UID={uid}\nOSPREY_PROXY_GID={gid}\n"
    )
