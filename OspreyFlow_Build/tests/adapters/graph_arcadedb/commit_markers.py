"""What a fake ArcadeDB needs to answer the client's commit proof (owner ruling R245), as the real
store does. Not a test module.

The client writes a marker row (`COMMIT_MARKER_TYPE`) as each transaction's first command, and after
the commit reads it back outside the session, then deletes it. A fake that answered every command
with the same canned result would either prove every commit (so the proof could never be shown red)
or none. This models the store: a marker written in a session is held for that session; a commit
the server applies moves the session's markers into the store; a commit it does not apply (26.10.1
answering 204 for a session it had expired) moves nothing, so the read-back finds no marker.
"""

from __future__ import annotations

import json

import httpx

from adapters.graph_arcadedb.client import COMMIT_MARKER_TYPE


class CommitMarkers:
    def __init__(self) -> None:
        #: Markers written inside each session, not yet committed.
        self.pending: dict[str, set[str]] = {}
        #: Markers the store holds: committed and not yet deleted.
        self.stored: set[str] = set()
        #: Every marker read back, in order, and whether it was found.
        self.read_back: list[tuple[str, bool]] = []
        self.deleted: list[str] = []

    def answer(self, request: httpx.Request, session: str | None) -> httpx.Response | None:
        """The answer to a command about markers, or `None` for any other request. Call it after
        the fake's own checks of the session (an expired session's insert is the fake's 404)."""
        if "/command/" not in request.url.path or not request.content:
            return None
        body = json.loads(request.content)
        command = str(body.get("command", ""))
        if COMMIT_MARKER_TYPE not in command:
            return None
        marker = (body.get("params") or {}).get("marker")
        if command.startswith("CREATE DOCUMENT TYPE"):
            return httpx.Response(200, json={"result": [{"operation": "create document type"}]})
        if command.startswith("INSERT") and session is not None:
            self.pending.setdefault(session, set()).add(str(marker))
            return httpx.Response(200, json={"result": [{"marker": marker}]})
        if command.startswith("SELECT") and session is None:
            found = marker in self.stored
            self.read_back.append((str(marker), found))
            return httpx.Response(200, json={"result": [{"n": 1 if found else 0}]})
        if command.startswith("DELETE") and session is None:
            self.stored.discard(str(marker))
            self.deleted.append(str(marker))
            return httpx.Response(200, json={"result": [{"count": 1}]})
        raise AssertionError(f"a marker command the fake does not model: {command}")

    def committed(self, session: str | None) -> None:
        """The server applied the session's transaction."""
        self.stored |= self.pending.pop(session or "", set())

    def dropped(self, session: str | None) -> None:
        """The server dropped the session's transaction (rolled back, or expired)."""
        self.pending.pop(session or "", None)

    @staticmethod
    def is_marker_command(body: str) -> bool:
        return COMMIT_MARKER_TYPE in body
