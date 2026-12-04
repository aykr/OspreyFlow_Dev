"""Lite's own certificate authority (`harness.local_ca`; backlog B20, the owner's ruling of 1
December 2026): the root made once, the leaf for exactly the deployment's names, and the leaf made
again when it nears its end or its names change, the root kept.

**What is asked, and which case fails if it is broken (rule 12).**

* The leaf chains to the root and carries exactly the deployment's names, as DNS names, for
  `serverAuth`; a verifier given the root accepts it for each name and refuses any other:
  `test_the_leaf_chains_to_the_root_for_exactly_the_names`, and a real TLS handshake (Python's
  OpenSSL, over a socket pair, no network) trusting `root.pem` alone:
  `test_a_tls_client_trusting_root_pem_alone_accepts_the_leaf_for_the_identity_name`.
* The root is a CA with a path length of 0 and may sign only under the deployment's names:
  `test_the_root_is_a_constrained_authority`, `test_the_root_cannot_vouch_for_another_site`.
* The keys are `600` from the start and the certificates `644`: `test_the_keys_are_private`.
* Near its end (under 30 days) or with other names the leaf is made again, the root kept; neither
  is touched otherwise: `test_the_leaf_is_made_again_near_its_end_the_root_kept`,
  `test_the_leaf_is_made_again_when_the_names_change_the_root_kept`,
  `test_nothing_is_made_again_when_nothing_changed`.
* The root is never made again unasked: a key without its root's certificate, or a key that is not
  the root's, is refused in words: `test_a_root_without_its_certificate_is_refused_not_replaced`,
  `test_a_root_key_that_is_not_the_roots_is_refused`. A root without its key, which is what a
  deployment brought back from a backup has (R13: no backup carries the key), is made again with a
  new leaf: `test_a_root_without_its_key_is_made_again_with_a_new_leaf`.
* Carried through the staging folder and moved back, the root is the same and the modes hold:
  `test_carried_through_the_stage_the_root_is_kept_and_the_modes_hold`.

It writes only to `tmp_path` and reads nothing else.
"""

from __future__ import annotations

import datetime as dt
import socket
import ssl
import stat
import threading
from pathlib import Path

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509 import verification
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID
from harness import local_ca

NAMES = ("alpha.localhost", "id.alpha.localhost", "bi.alpha.localhost")


def _load(folder: Path, name: str) -> x509.Certificate:
    return x509.load_pem_x509_certificate((folder / name).read_bytes())


def _verifier(root: x509.Certificate, name: str, when: dt.datetime | None = None) -> object:
    builder = verification.PolicyBuilder().store(verification.Store([root]))
    if when is not None:
        builder = builder.time(when)
    return builder.build_server_verifier(verification.DNSName(name))


def _made(tmp_path: Path, names: tuple[str, ...] = NAMES) -> Path:
    folder = tmp_path / "pki"
    local_ca.ensure(folder, names)
    return folder


def test_the_leaf_chains_to_the_root_for_exactly_the_names(tmp_path: Path) -> None:
    folder = _made(tmp_path)
    root, leaf = _load(folder, local_ca.ROOT), _load(folder, local_ca.SITE)
    assert local_ca.leaf_names(leaf) == set(NAMES)
    for name in NAMES:
        chain = _verifier(root, name).verify(leaf, [])  # type: ignore[attr-defined]
        assert chain[-1] == root
    for other in ("alpha.example.org", "other.localhost", "localhost"):
        with pytest.raises(verification.VerificationError):
            _verifier(root, other).verify(leaf, [])  # type: ignore[attr-defined]
    usage = leaf.extensions.get_extension_for_class(x509.ExtendedKeyUsage).value
    assert list(usage) == [ExtendedKeyUsageOID.SERVER_AUTH]
    assert leaf.extensions.get_extension_for_class(x509.BasicConstraints).value.ca is False
    days = (leaf.not_valid_after_utc - leaf.not_valid_before_utc).days
    assert 396 <= days <= 397
    assert isinstance(leaf.public_key(), ec.EllipticCurvePublicKey)


def test_the_root_is_a_constrained_authority(tmp_path: Path) -> None:
    root = _load(_made(tmp_path), local_ca.ROOT)
    basic = root.extensions.get_extension_for_class(x509.BasicConstraints)
    assert basic.critical and basic.value.ca is True and basic.value.path_length == 0
    usage = root.extensions.get_extension_for_class(x509.KeyUsage).value
    assert usage.key_cert_sign and not usage.digital_signature
    constraint = root.extensions.get_extension_for_class(x509.NameConstraints)
    assert constraint.critical
    assert constraint.value.permitted_subtrees == [x509.DNSName("localhost")]
    public = root.public_key()
    assert isinstance(public, ec.EllipticCurvePublicKey) and public.curve.name == "secp256r1"
    assert 3649 <= (root.not_valid_after_utc - root.not_valid_before_utc).days <= 3650


def test_the_root_cannot_vouch_for_another_site(tmp_path: Path) -> None:
    """The name constraint is what a verifier enforces: a leaf for another site, signed with the
    root's own key, is refused. Shown green first for a name under `localhost`, then red for a
    public name, signed the same way (rule 15: the same shape, one name changed)."""
    folder = _made(tmp_path)
    root = _load(folder, local_ca.ROOT)
    from cryptography.hazmat.primitives import serialization

    root_key = serialization.load_pem_private_key(
        (folder / local_ca.ROOT_KEY).read_bytes(), password=None
    )
    assert isinstance(root_key, ec.EllipticCurvePrivateKey)

    def forged(name: str) -> x509.Certificate:
        key = ec.generate_private_key(ec.SECP256R1())
        now = dt.datetime.now(dt.UTC)
        return (
            x509.CertificateBuilder()
            .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, name)]))
            .issuer_name(root.subject)
            .public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(now - dt.timedelta(minutes=1))
            .not_valid_after(now + dt.timedelta(days=30))
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
            .add_extension(x509.SubjectAlternativeName([x509.DNSName(name)]), critical=False)
            .add_extension(
                x509.AuthorityKeyIdentifier.from_issuer_public_key(root_key.public_key()),
                critical=False,
            )
            .sign(root_key, hashes.SHA256())
        )

    _verifier(root, "beta.localhost").verify(forged("beta.localhost"), [])  # type: ignore[attr-defined]
    with pytest.raises(verification.VerificationError):
        _verifier(root, "bank.example.com").verify(forged("bank.example.com"), [])  # type: ignore[attr-defined]


def test_a_deployment_on_another_name_is_constrained_to_its_own_host(tmp_path: Path) -> None:
    root = _load(_made(tmp_path, ("osprey.lan", "id.osprey.lan", "bi.osprey.lan")), local_ca.ROOT)
    constraint = root.extensions.get_extension_for_class(x509.NameConstraints).value
    assert constraint.permitted_subtrees == [x509.DNSName("osprey.lan")]


def test_a_tls_client_trusting_root_pem_alone_accepts_the_leaf_for_the_identity_name(
    tmp_path: Path,
) -> None:
    """What node does with `NODE_EXTRA_CA_CERTS` and a browser with the root trusted: a TLS client
    whose only trusted root is `root.pem` completes a handshake with a server serving `site.pem`,
    checking the identity name. Over a socket pair, so no network and no loopback is used. Red for
    a name the leaf does not carry."""
    folder = _made(tmp_path)

    def handshake(name: str) -> str | None:
        server_context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        server_context.load_cert_chain(folder / local_ca.SITE, folder / local_ca.SITE_KEY)
        client_context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        client_context.load_verify_locations(cafile=folder / local_ca.ROOT)
        left, right = socket.socketpair()
        problems: list[str] = []

        def serve() -> None:
            try:
                with server_context.wrap_socket(right, server_side=True) as wrapped:
                    wrapped.recv(1)
            except (ssl.SSLError, OSError) as error:
                problems.append(str(error))

        thread = threading.Thread(target=serve)
        thread.start()
        try:
            with client_context.wrap_socket(left, server_hostname=name) as wrapped:
                wrapped.sendall(b"x")
            return None
        except ssl.SSLError as error:
            return str(error)
        finally:
            left.close()
            thread.join(timeout=10)
            right.close()

    assert handshake("id.alpha.localhost") is None
    assert handshake("alpha.localhost") is None
    refused = handshake("id.other.localhost")
    assert refused is not None and "certificate verify failed" in refused


def test_the_keys_are_private(tmp_path: Path) -> None:
    folder = _made(tmp_path)
    modes = {p.name: stat.S_IMODE(p.stat().st_mode) for p in folder.iterdir()}
    assert modes == {"root.pem": 0o644, "root-key.pem": 0o600, "site.pem": 0o644,
                     "site-key.pem": 0o600}  # fmt: skip


def _bytes(folder: Path) -> dict[str, bytes]:
    return {p.name: p.read_bytes() for p in sorted(folder.iterdir())}


def test_the_leaf_is_made_again_near_its_end_the_root_kept(tmp_path: Path) -> None:
    folder = _made(tmp_path)
    before = _bytes(folder)
    leaf = _load(folder, local_ca.SITE)
    # 31 days before its end: kept. 29 days before: made again.
    kept = local_ca.ensure(folder, NAMES, now=leaf.not_valid_after_utc - dt.timedelta(days=31))
    assert kept == local_ca.Issued(root_made=False, leaf_made=False)
    assert _bytes(folder) == before
    late = leaf.not_valid_after_utc - dt.timedelta(days=29)
    issued = local_ca.ensure(folder, NAMES, now=late)
    assert issued == local_ca.Issued(root_made=False, leaf_made=True)
    after = _bytes(folder)
    assert after["root.pem"] == before["root.pem"]
    assert after["root-key.pem"] == before["root-key.pem"]
    assert after["site.pem"] != before["site.pem"]
    assert after["site-key.pem"] != before["site-key.pem"]
    root, renewed = _load(folder, local_ca.ROOT), _load(folder, local_ca.SITE)
    _verifier(root, NAMES[1], late).verify(renewed, [])  # type: ignore[attr-defined]


def test_the_leaf_is_made_again_when_the_names_change_the_root_kept(tmp_path: Path) -> None:
    folder = _made(tmp_path)
    before = _bytes(folder)
    other = ("beta.localhost", "id.beta.localhost", "bi.beta.localhost")
    assert local_ca.ensure(folder, other).leaf_made
    after = _bytes(folder)
    assert after["root.pem"] == before["root.pem"]
    assert after["root-key.pem"] == before["root-key.pem"]
    assert local_ca.leaf_names(_load(folder, local_ca.SITE)) == set(other)
    # One name fewer is a change too: exactly the names, never a superset.
    assert local_ca.ensure(folder, other[:2]).leaf_made
    assert local_ca.leaf_names(_load(folder, local_ca.SITE)) == set(other[:2])


def test_nothing_is_made_again_when_nothing_changed(tmp_path: Path) -> None:
    folder = _made(tmp_path)
    before = _bytes(folder)
    assert local_ca.ensure(folder, NAMES) == local_ca.Issued(root_made=False, leaf_made=False)
    assert _bytes(folder) == before


def test_a_leaf_not_signed_by_the_root_beside_it_is_made_again(tmp_path: Path) -> None:
    folder = _made(tmp_path)
    stranger = _made(tmp_path / "other")
    (folder / local_ca.SITE).write_bytes((stranger / local_ca.SITE).read_bytes())
    (folder / local_ca.SITE_KEY).write_bytes((stranger / local_ca.SITE_KEY).read_bytes())
    assert local_ca.ensure(folder, NAMES).leaf_made
    _verifier(_load(folder, local_ca.ROOT), NAMES[0]).verify(_load(folder, local_ca.SITE), [])  # type: ignore[attr-defined]


def test_a_root_without_its_certificate_is_refused_not_replaced(tmp_path: Path) -> None:
    folder = _made(tmp_path)
    (folder / local_ca.ROOT).unlink()
    kept = _bytes(folder)
    with pytest.raises(local_ca.LocalCaRefused, match=f"has no {local_ca.ROOT}"):
        local_ca.ensure(folder, NAMES)
    assert _bytes(folder) == kept


def test_a_root_without_its_key_is_made_again_with_a_new_leaf(tmp_path: Path) -> None:
    """R13 (the owner's ruling of 2 December 2026): the root's key is in no backup, so a deployment
    brought back has the root's certificate at most, never its key. A new authority is made, root
    and leaf, and said (`root_made`), so the installer asks for the new root to be trusted once
    more; the old root can sign nothing and is not kept."""
    folder = _made(tmp_path)
    before = _bytes(folder)
    (folder / local_ca.ROOT_KEY).unlink()
    issued = local_ca.ensure(folder, NAMES)
    assert issued == local_ca.Issued(root_made=True, leaf_made=True)
    after = _bytes(folder)
    assert after[local_ca.ROOT] != before[local_ca.ROOT]
    assert after[local_ca.SITE] != before[local_ca.SITE]
    assert stat.S_IMODE((folder / local_ca.ROOT_KEY).stat().st_mode) == 0o600
    _verifier(_load(folder, local_ca.ROOT), NAMES[0]).verify(_load(folder, local_ca.SITE), [])  # type: ignore[attr-defined]


def test_a_root_key_that_is_not_the_roots_is_refused(tmp_path: Path) -> None:
    folder = _made(tmp_path)
    stranger = _made(tmp_path / "other")
    (folder / local_ca.ROOT_KEY).write_bytes((stranger / local_ca.ROOT_KEY).read_bytes())
    with pytest.raises(local_ca.LocalCaRefused, match="is not the key of"):
        local_ca.ensure(folder, NAMES)


def test_a_new_root_is_made_only_when_asked(tmp_path: Path) -> None:
    folder = _made(tmp_path)
    before = _bytes(folder)
    issued = local_ca.ensure(folder, NAMES, new_root=True)
    assert issued == local_ca.Issued(root_made=True, leaf_made=True)
    assert _bytes(folder)["root.pem"] != before["root.pem"]


def test_a_name_the_root_may_not_sign_is_refused(tmp_path: Path) -> None:
    folder = _made(tmp_path)
    with pytest.raises(local_ca.LocalCaRefused, match="may sign only under localhost"):
        local_ca.ensure(folder, ("osprey.lan", "id.osprey.lan", "bi.osprey.lan"))


def test_carried_through_the_stage_the_root_is_kept_and_the_modes_hold(tmp_path: Path) -> None:
    """What `harness.apply` does on every apply: the installed authority carried into the stage,
    `ensure`d there, and moved back over the deployment's folder."""
    installed = tmp_path / "deployment"
    local_ca.ensure(installed / local_ca.FOLDER, NAMES)
    before = _bytes(installed / local_ca.FOLDER)
    stage = tmp_path / ".deployment.staging"
    local_ca.carry(installed, stage)
    assert _bytes(stage / local_ca.FOLDER) == before
    assert not local_ca.ensure(stage / local_ca.FOLDER, NAMES).leaf_made
    site_inode = (installed / local_ca.FOLDER / local_ca.SITE).stat().st_ino
    local_ca.place_from(stage, installed)
    assert _bytes(installed / local_ca.FOLDER) == before
    # Unchanged, the file the proxy mounts keeps its inode.
    assert (installed / local_ca.FOLDER / local_ca.SITE).stat().st_ino == site_inode
    for name, mode in local_ca.MODES.items():
        for folder in (stage / local_ca.FOLDER, installed / local_ca.FOLDER):
            assert stat.S_IMODE((folder / name).stat().st_mode) == mode, (folder, name)


# ----- the proxy's account as its container sees it (group 1's CI run 47330105077, the self-hosted runner's rootless Docker).
# The proxy runs as the account that owns the key, so the key stays 600. Under rootful Docker that account's host ids are the
# container's. Under rootless Docker the container's uid 0 is the daemon's own user, and every other uid maps into that user's
# subordinate range: a proxy started as the host uid there is someone else, and cannot open its own key.


class _Owner:
    def __init__(self, uid: int, gid: int) -> None:
        self.st_uid, self.st_gid = uid, gid


def test_on_rootful_docker_the_proxy_runs_as_the_key_owners_own_ids() -> None:
    assert local_ca.proxy_ids(_Owner(1005, 1005), rootless=False) == (1005, 1005)


def test_on_rootless_docker_the_proxy_runs_as_the_containers_root_which_is_the_key_owner() -> None:
    import os

    assert local_ca.proxy_ids(_Owner(os.getuid(), os.getgid()), rootless=True) == (0, 0)


def test_on_rootless_docker_a_key_owned_by_another_account_is_refused_in_words() -> None:
    import os

    with pytest.raises(local_ca.LocalCaRefused, match="rootless Docker"):
        local_ca.proxy_ids(_Owner(os.getuid() + 1, os.getgid()), rootless=True)


def test_the_deployments_lines_name_the_ids_the_container_sees(tmp_path: Path) -> None:
    import os

    (tmp_path / local_ca.FOLDER).mkdir()
    key = tmp_path / local_ca.FOLDER / local_ca.SITE_KEY
    key.write_text("held", encoding="utf-8")
    key.chmod(0o600)
    assert "OSPREY_PROXY_UID=0\nOSPREY_PROXY_GID=0\n" in local_ca.owner_lines(tmp_path, rootless=True)
    assert f"OSPREY_PROXY_UID={os.getuid()}\nOSPREY_PROXY_GID={os.getgid()}\n" in local_ca.owner_lines(tmp_path, rootless=False)
