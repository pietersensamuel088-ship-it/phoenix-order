"""Post announcements to Discord channels through webhooks (no bot connection needed)."""
import asyncio
import re
import httpx

WEBHOOK_URL = re.compile(r"^https://(?:canary\.|ptb\.)?(?:discord|discordapp)\.com/api(?:/v\d+)?/webhooks/(\d+)/([\w-]+)/?$")
MESSAGE_LIMIT = 2000


class WebhookError(Exception):
    pass


def parse_webhook_url(url: str) -> tuple[str, str] | None:
    match = WEBHOOK_URL.match(url.strip())
    return (match.group(1), match.group(2)) if match else None


def split_message(text: str, limit: int = MESSAGE_LIMIT) -> list[str]:
    """Split on line breaks so each Discord message stays under the 2000-character limit."""
    chunks, current = [], ""
    for line in text.splitlines():
        while len(line) > limit:  # a single very long line is cut hard
            if current:
                chunks.append(current)
                current = ""
            chunks.append(line[:limit])
            line = line[limit:]
        candidate = f"{current}\n{line}" if current else line
        if len(candidate) > limit:
            chunks.append(current)
            current = line
        else:
            current = candidate
    if current.strip():
        chunks.append(current)
    return chunks or [text[:limit]]


async def _request(client: httpx.AsyncClient, method: str, url: str, **kwargs) -> httpx.Response:
    for _ in range(3):
        response = await client.request(method, url, **kwargs)
        if response.status_code != 429:
            return response
        await asyncio.sleep(min(float(response.json().get("retry_after", 1)), 5))  # Discord rate limit
    return response


async def webhook_info(url: str) -> dict:
    """Check the URL with Discord; returns the webhook's name and channel."""
    async with httpx.AsyncClient(timeout=10) as client:
        response = await _request(client, "GET", url.strip())
    if response.status_code in (401, 404):
        raise WebhookError("Discord does not know this webhook. Copy the URL again from the channel's Integrations → Webhooks.")
    if response.status_code >= 400:
        raise WebhookError(f"Discord answered {response.status_code} while checking the webhook.")
    data = response.json()
    return {"webhook_name": data.get("name"), "channel_id": data.get("channel_id"), "guild_id": data.get("guild_id")}


async def publish(url: str, text: str, previous_ids: list[str] | None = None, *, ping: bool = True,
                  username: str = "Phoenix Order", avatar_url: str = "") -> list[str]:
    """Post `text`, or edit the messages posted earlier for the same announcement.

    Returns the Discord message IDs now holding the text. Old messages are edited
    in place; extra chunks are posted and leftover old messages are deleted.
    """
    chunks, previous = split_message(text), list(previous_ids or [])
    allowed = {"parse": ["users", "roles"] if ping else []}
    ids: list[str] = []
    async with httpx.AsyncClient(timeout=15) as client:
        for index, chunk in enumerate(chunks):
            body = {"content": chunk, "allowed_mentions": allowed}
            if index < len(previous):
                response = await _request(client, "PATCH", f"{url}/messages/{previous[index]}", json=body)
                if response.status_code < 400:
                    ids.append(previous[index])
                    continue
                if response.status_code != 404:  # 404: the message was deleted by hand, post a new one
                    raise WebhookError(f"Discord refused the edit ({response.status_code}).")
            payload = {**body, "username": username, **({"avatar_url": avatar_url} if avatar_url else {})}
            response = await _request(client, "POST", url, params={"wait": "true"}, json=payload)
            if response.status_code >= 400:
                raise WebhookError(f"Discord refused the message ({response.status_code}): {response.text[:200]}")
            ids.append(response.json()["id"])
        for stale in previous[len(chunks):]:
            await _request(client, "DELETE", f"{url}/messages/{stale}")
    return ids
