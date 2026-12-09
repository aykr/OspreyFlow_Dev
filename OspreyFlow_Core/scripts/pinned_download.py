"""One pinned release fetched over HTTP for the install (R207).

The map fonts (`scripts.fetch_basemap_glyphs`) and planetiler (`scripts.fetch_planetiler`) both
download through here, so they give up alike (the review of 246b75b2a, S2 and S7):

- A server that does not answer is given up on after `DOWNLOAD_TIMEOUT_SECONDS`, at connecting and
  at each read (`urllib`'s own timeout, raised as `URLError` or `TimeoutError`).
- A download that keeps answering but never ends (a trickle, each read inside that timeout) is given
  up on at `DOWNLOAD_LIMIT_SECONDS` for the whole download: `DownloadTooSlow`.
- A download that ends before the length the server gave, or that the HTTP layer breaks off
  (`http.client.IncompleteRead` and the rest of `HTTPException`), is `DownloadBrokeOff`. It is never
  left to fail the release's checksum, which would say "not the release this version pins" of a
  file that only arrived in part.

Each script turns these into its exit code: 2 for a server not reached, not answering or too slow
(the install says so and goes on), 3 for a download that broke off (its own words; the install goes
on too).
"""

from __future__ import annotations

import http.client
import time
import urllib.request
from collections.abc import Callable
from pathlib import Path

#: How long a download waits for the network, at connecting and at each read.
DOWNLOAD_TIMEOUT_SECONDS = 60
#: How long a whole download may take, however steadily it answers: about 50 kB/s for planetiler's
#: 90 MB jar, the slowest a working link gives, and no longer, so a trickle never holds an install.
DOWNLOAD_LIMIT_SECONDS = 1800
#: `read1` returns what one read of the network gave, so the limit is checked as the bytes arrive.
_CHUNK = 1 << 16


class DownloadTooSlow(Exception):
    """The download was still going at the limit; what arrived is not kept."""


class DownloadBrokeOff(Exception):
    """The download ended before the whole release arrived; what arrived is not kept."""


def fetch(url: str, target: Path, *, clock: Callable[[], float] = time.monotonic) -> Path:
    """`url` downloaded to `target`, whole; or this module's errors, or `urllib`'s own for a server
    not reached."""
    deadline = clock() + DOWNLOAD_LIMIT_SECONDS
    received = 0
    length: str | None = None
    try:
        response = urllib.request.urlopen(url, timeout=DOWNLOAD_TIMEOUT_SECONDS)  # noqa: S310
        with response, target.open("wb") as out:
            length = response.headers.get("Content-Length")
            while True:
                if clock() > deadline:
                    minutes = DOWNLOAD_LIMIT_SECONDS // 60
                    raise DownloadTooSlow(
                        f"it was still arriving after {minutes} minutes ({received} bytes)"
                    )
                chunk = response.read1(_CHUNK)
                if not chunk:
                    break
                out.write(chunk)
                received += len(chunk)
    except http.client.HTTPException as broke:
        raise DownloadBrokeOff(
            f"the connection broke off after {received} bytes ({type(broke).__name__})"
        ) from broke
    if length is not None and length.isdigit() and received != int(length):
        raise DownloadBrokeOff(f"the connection broke off: {received} of {length} bytes arrived")
    return target
