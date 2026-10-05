import json
import time
import urllib.error
import urllib.request
from collections import deque

FLUSH_SECS, FLUSH_LINES, MAX_QUEUE, BACKOFF_MIN, BACKOFF_MAX = 2, 200, 5000, 2, 60


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None  # never forward the token to another host


_opener = urllib.request.build_opener(_NoRedirect)


def http(method, url, token, body=None, headers=None):
    """Return (status, headers, json|None). status 0 = network failure."""
    h = {"Authorization": f"Bearer {token}", **(headers or {})}
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        h["Content-Type"] = "application/json"
    try:
        with _opener.open(urllib.request.Request(url, data, h, method=method), timeout=15) as r:
            raw = r.read()
            return r.status, dict(r.headers), json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), None
    except (OSError, ValueError):
        return 0, {}, None


class Sender:
    """Queue of (entry|None, end_offset|None).

    Only the last item of a tailed chunk carries end_offset, so a batch that splits a chunk
    never commits past unsent lines. entry None = filtered-out chunk, only carries the offset.
    """

    def __init__(self, api_base, token, commit, rules_version=None, post=http, clock=time.time):
        self.url = api_base.rstrip("/") + "/api/member/console-ingest"
        self.token, self.commit, self.rules_version = token, commit, rules_version
        self.post, self.clock = post, clock
        self.q = deque(maxlen=MAX_QUEUE)  # ponytail: oldest dropped past 5000
        self.last_flush = clock()
        self.retry_at = 0.0
        self.backoff = BACKOFF_MIN
        self.error = None  # "re-pair" after 401
        self.server_rules_version = None

    def add(self, lines, end_offset):
        now = int(self.clock())
        if not lines:
            self.q.append((None, end_offset))
            return
        for i, t in enumerate(lines):
            self.q.append(({"at": now, "text": t[:1000]}, end_offset if i == len(lines) - 1 else None))

    def due(self):
        now = self.clock()
        if self.error or not self.q or now < self.retry_at:
            return False
        return len(self.q) >= FLUSH_LINES or now - self.last_flush >= FLUSH_SECS

    def _done(self, batch):
        for _ in batch:
            self.q.popleft()
        ends = [e for _, e in batch if e is not None]
        if ends:
            self.commit(ends[-1])

    def flush(self):
        """Send one batch if due. Returns True if the batch was removed from the queue."""
        if not self.due():
            return False
        batch = [self.q[i] for i in range(min(FLUSH_LINES, len(self.q)))]
        lines = [e for e, _ in batch if e]
        self.last_flush = self.clock()
        status, hdr, body = (200, {}, None) if not lines else self.post(
            "POST", self.url, self.token,
            {"sent_at": int(self.clock()), "rules_version": self.rules_version, "lines": lines})
        if 200 <= status < 300:
            self._done(batch)
            self.backoff = BACKOFF_MIN
            if body:
                self.server_rules_version = body.get("rules_version")
            return True
        if status == 401:
            self.error = "re-pair"
        elif 300 <= status < 400:
            self.error = "bad api_base"  # blocked redirect, retrying won't help
        elif status in (413, 422):
            self._done(batch)  # dropped, not retried
            return True
        else:  # network, 5xx, 429
            try:
                wait = float(hdr.get("Retry-After", 0))
            except (TypeError, ValueError):
                wait = 0
            self.retry_at = self.clock() + max(self.backoff, wait)
            self.backoff = min(self.backoff * 2, BACKOFF_MAX)
        return False
