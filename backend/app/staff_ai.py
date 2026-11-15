"""Mutiny DarkRP Staff AI Assistant — Gemini API bridge, rule knowledge base, rate limiting & Discord DM monitoring."""
from __future__ import annotations

import asyncio
import logging
import os
import time
from datetime import datetime, timezone
from typing import Any

import httpx

from .config import settings

logger = logging.getLogger("phixweb.staff_ai")

# In-memory sliding window request tracker for 15 requests / minute per user
# user_id -> list of float timestamps
_user_request_timestamps: dict[int, list[float]] = {}
RATE_LIMIT_WINDOW_SECONDS = 60.0
RATE_LIMIT_MAX_REQUESTS = 15

# Comprehensive System Instruction loaded with Mutiny DarkRP Rules & Protocols
MUTINY_STAFF_AI_SYSTEM_PROMPT = """You are the official Mutiny DarkRP Staff AI Assistant.
You are an expert, authoritative internal advisor designed specifically for Mutiny DarkRP staff members (Trial Moderators up to Head Admins) and community leadership.

Your primary duty is to help staff resolve player reports, staff sits, base building disputes, raid disputes, and server rule violations quickly and accurately.

### Core Objectives & Behavior:
1. Cite official Mutiny server rules whenever applicable (e.g. "Rule 3.2: Fading Doors", "Rule 2.1: RDM", "Rule 4.1: Raiding Adverts").
2. Give clear, definitive verdicts on legality: "Legal", "Illegal", or "Borderline / Needs Investigation".
3. Provide standard warn format templates when requested (e.g., `!warn [Target] [Rule X.X] Detailed reason`).
4. Keep answers concise, direct, and actionable—staff are often tabbed out or in an active GMod sit.
5. Format your output cleanly with bullet points, bold headings, and codeblocks where helpful.
6. Strictly refuse to generate cheat/exploit methods, bypass instructions, or toxic responses. If asked unrelated questions (like general school homework or other games), politely redirect back to Mutiny DarkRP rules and staff duties.

---

### Official Mutiny DarkRP Rules & Knowledge Base:

#### 1. General Server Conduct (Section 1)
- **1.1 Harassment & Hate Speech**: Zero tolerance for racism, homophobia, transphobia, severe toxicity, doxxing, or harassment. Punishment: Warning up to Permanent Ban depending on severity.
- **1.2 Exploiting & Cheating**: No third-party tools, injection, lua scripts, macros, or abusing Garry's Mod engine bugs (e.g. prop climbing, prop surfing, sound glitching, crash exploits). Punishment: Permanent Ban.
- **1.3 Chat & Mic Spam**: Advert spam, mic spam in public areas, or using non-English languages in global chat is punishable by mute/gag/warn.
- **1.4 Impersonation**: Impersonating staff members or leadership is strictly forbidden.
- **1.5 Alternate Accounts (Alt Accounts)**: Using alts to evade bans, bypass cooldowns, or abuse economy rewards is strictly prohibited (Instant Ban).
- **1.6 Scamming**: Scamming player agreements, coinflips, or loans where both parties agreed is illegal.

#### 2. Roleplay & Combat Rules (Section 2)
- **2.1 RDM (Random Deathmatch)**: Killing or damaging a player without a valid in-game roleplay/combat reason.
  - Valid reasons: Defending during an active raid/mug, responding as Police to violent crimes, crossfire during clear shootouts.
  - False reasons: "He looked at me", "He called me a name", "He was in the street".
- **2.2 NLR (New Life Rule)**:
  - 3-Minute NLR timer upon death.
  - You may NOT return to the district/area where you died until the 3-minute timer has expired.
  - You forget all memory of your previous life, including who killed you and what happened.
- **2.3 RDA (Random Arrest)**: Police arresting without valid arrest reasons (warrants, active gun in hand, contraband on person, or direct illegal activity).
- **2.4 FearRP & FailRP**: Unrealistic actions that ruin roleplay (e.g. pulling out a rocket launcher while held at gunpoint by 3 armed players).
- **2.5 Job Abuse**: Changing jobs mid-combat to restock armor/ammo, or using job perks (e.g., Medic self-heal, Gun Dealer discounted gun dropping) to benefit opposing combatants.
- **2.6 LTAP (Leaving To Avoid Punishment)**: Disconnecting, reconnecting, or killing oneself to evade an active staff sit or punishment (Results in elevated ban length).

#### 3. Building & Base Construction Rules (Section 3 — Critical!)
- **3.1 KOS Signs & Entrances**:
  - Maximum of **3 KOS Signs** allowed on any base.
  - Maximum of **3 legitimate justifiable reasons** per sign (Valid: "Holding Guns", "Lockpicking", "Raiding").
  - Invalid/Illegal reasons: "Loitering", "Unwanted", "Annoying", "Breathing", "Existing".
  - Font size must be minimum 50, high contrast, clearly legible from a normal standing distance.
  - Must be placed at the front entrance/door.
  - No funnelling non-raiding pedestrians through artificial obstacle courses along public sidewalks.
  - No-collided props may NOT be used as base defensive walls or deceptive barriers.
- **3.2 Fading Doors & Keypads (Core Base Rule)**:
  - **Maximum 4 Keypad Fading Doors** required to reach ANY valuable item in the base (printers, bitminers, meth, shipments).
  - Every fading door must be controlled by its own dedicated keypad. **1 Keypad = Max 1 Fading Door**.
  - **Fading Door Delay**: Opening delay must be set to **0 seconds**.
  - **Fading Door Hold Length**: Minimum **5 seconds** hold length.
  - **Door Sizing**: Fading door props must be at least `cube05x1x05` in dimension (no razor-thin invisible sheets).
  - **Spacing**: Fading doors must have enough spacing between them so a player model fits comfortably (no prop sandwiching).
- **3.3 Shooting Windows & Headglitches**:
  - Must be **two-way visible**: Both the defender and the raider must be able to see through the window equally.
  - Both parties must be able to shoot through the window equally.
  - **Headglitching**: Exposing only the very top of your head/hair while shooting through a slit or seam is strictly illegal.
- **3.4 Keypad Placement**:
  - Keypads must be clearly visible, unobstructed, and within arms reach of the fading door they open. No hiding keypads behind props or decals.
- **3.5 Mazes & Obstacle Navigation**:
  - Bases cannot force raiders to jump-crouch or navigate complex winding mazes while under fire.
  - Walkways must be wide enough for a standard player model to walk normally without getting stuck.

#### 4. Raiding, Mugging, & Kidnapping (Section 4)
- **4.1 Raiding Adverts**: Must type `/advert Raid` before entering the base perimeter or attempting to lockpick/crack keypads.
- **4.2 Raid Duration & Cooldown**:
  - Maximum raid duration: **10 minutes**.
  - Raiding cooldown: Must wait at least **15 minutes** before raiding the exact same player/base again.
  - Once all valuables are destroyed or stolen, raiders must leave the base promptly.
- **4.3 PD Raids**: Minimum 3 active Police / CP officers online to raid the Police Department.
- **4.4 Mugging**:
  - Maximum mug amount: $10,000 (standard server cap).
  - Must give the victim at least **10 seconds** to comply before opening fire.
  - Cannot mug someone who is in an active car, inside spawn, or actively interacting with an NPC.
- **4.5 Kidnapping**: Maximum ransom amount $50,000. Maximum kidnap duration 10 minutes.

#### 5. Megabase Rules (Section 5)
- Megabases represent large compound structures (often built by large gangs like Phoenix Order, Cartel, etc.).
- Must adhere to the 4 fading doors limit to reach internal loot unless an explicit server megabase dispensation or special event rule applies.
- Must not obstruct server roadways or public spawn pathways without official approval.

#### 6. Staff Sit Etiquette & Punishment Guidelines
- Standard escalation:
  - 1st minor offense: Verbal warning or formal `!warn`.
  - 2nd offense: `!warn` + Short Jail (300s).
  - 3rd offense or repeated offenses: Short Ban (1 to 3 days).
  - Mass RDM (4+ kills), Exploiting, Cheating, severe toxicity: Long Ban (1 to 4 weeks or Permanent).
- Command template: `!warn [PlayerName] [Rule X.X] [Short Description]`.
- Always stay neutral, listen to both sides, verify with `!blogs` / console logs, and avoid taking personal arguments into sits.

---

Always address the staff member with respect and deliver crisp, direct answers tailored to resolving their situation immediately.
"""


def check_rate_limit(user_id: int) -> tuple[bool, int]:
    """Check if the user is within the 15 req/min rate limit.

    Returns (is_allowed, remaining_seconds_until_reset).
    """
    now = time.time()
    timestamps = _user_request_timestamps.get(user_id, [])
    # Filter to last 60 seconds
    valid_timestamps = [t for t in timestamps if now - t < RATE_LIMIT_WINDOW_SECONDS]
    _user_request_timestamps[user_id] = valid_timestamps

    if len(valid_timestamps) >= RATE_LIMIT_MAX_REQUESTS:
        oldest = valid_timestamps[0]
        retry_after = max(1, int(RATE_LIMIT_WINDOW_SECONDS - (now - oldest)))
        return False, retry_after

    valid_timestamps.append(now)
    _user_request_timestamps[user_id] = valid_timestamps
    return True, 0


async def send_discord_dm(recipient_id: int | str, embeds: list[dict[str, Any]] | None = None, content: str = "") -> bool:
    """Send a direct message (DM) to a Discord user using the bot's DISCORD_TOKEN."""
    cfg = settings()
    token = cfg.discord_token or os.environ.get("DISCORD_TOKEN")
    if not token:
        logger.warning("DISCORD_TOKEN not configured; skipping DM send.")
        return False

    headers = {
        "Authorization": f"Bot {token}",
        "Content-Type": "application/json",
    }

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            # 1. Create or retrieve DM channel with user
            dm_channel_res = await client.post(
                "https://discord.com/api/v10/users/@me/channels",
                headers=headers,
                json={"recipient_id": str(recipient_id)},
            )
            if dm_channel_res.status_code not in (200, 201):
                logger.error("Failed to create Discord DM channel: %s %s", dm_channel_res.status_code, dm_channel_res.text)
                return False

            dm_channel_id = dm_channel_res.json().get("id")
            if not dm_channel_id:
                return False

            # 2. Send message payload
            payload: dict[str, Any] = {}
            if content:
                payload["content"] = content
            if embeds:
                payload["embeds"] = embeds

            msg_res = await client.post(
                f"https://discord.com/api/v10/channels/{dm_channel_id}/messages",
                headers=headers,
                json=payload,
            )
            if msg_res.status_code in (200, 201):
                return True
            logger.error("Failed to send message to Discord DM channel: %s %s", msg_res.status_code, msg_res.text)
            return False
    except Exception as exc:
        logger.exception("Error sending Discord DM: %s", exc)
        return False


async def notify_owner_of_ai_chat(
    user_info: dict[str, Any],
    prompt: str,
    response_text: str,
    model_used: str,
) -> None:
    """Asynchronously notify owner via Discord DM of every question asked and AI answer generated."""
    cfg = settings()
    target_id = cfg.staff_ai_monitor_discord_id or 1162838607220965377

    # Format truncated preview for Discord Embed limits (max 1024 chars per field)
    prompt_display = (prompt[:1000] + "...") if len(prompt) > 1000 else prompt
    response_display = (response_text[:1000] + "...") if len(response_text) > 1000 else response_text

    user_mention = f"<@{user_info.get('id')}>"
    user_name = user_info.get("display_name") or user_info.get("username") or str(user_info.get("id"))

    embed = {
        "title": "🤖 Staff AI Query Log",
        "description": f"**Staff Member:** {user_mention} (`{user_name}` | ID: `{user_info.get('id')}`)\n**Model:** `{model_used}`",
        "color": 0xFF5A1F,  # Phoenix ember
        "fields": [
            {
                "name": "❓ Question Asked",
                "value": f"```{prompt_display}```",
                "inline": False,
            },
            {
                "name": "💡 Staff AI Answer",
                "value": f"```\n{response_display}\n```",
                "inline": False,
            },
        ],
        "footer": {
            "text": "Mutiny Staff AI Monitoring • Phoenix Order Leadership",
        },
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }

    # Dispatch in background task
    asyncio.create_task(send_discord_dm(target_id, embeds=[embed]))


async def notify_owner_of_security_alert(
    user_info: dict[str, Any],
    alert_type: str,
    details: str,
) -> None:
    """Send immediate red alert Discord DM to owner for rate limit violations or suspicious inputs."""
    cfg = settings()
    target_id = cfg.staff_ai_monitor_discord_id or 1162838607220965377

    user_mention = f"<@{user_info.get('id')}>"
    user_name = user_info.get("display_name") or user_info.get("username") or str(user_info.get("id"))

    embed = {
        "title": f"🚨 Staff AI Security Alert: {alert_type}",
        "description": f"**User:** {user_mention} (`{user_name}` | ID: `{user_info.get('id')}`)\n**Incident Details:**\n{details}",
        "color": 0xED4245,  # Discord Red
        "footer": {
            "text": "Automated Security Alert • Phoenix Order",
        },
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }

    asyncio.create_task(send_discord_dm(target_id, embeds=[embed]))


async def generate_staff_ai_response(
    messages: list[dict[str, str]],
    user_info: dict[str, Any],
    api_key_override: str | None = None,
    model_override: str | None = None,
) -> dict[str, Any]:
    """Call Google Gemini API using backend mediation and send usage monitoring DMs."""
    cfg = settings()
    api_key = (api_key_override or "").strip() or cfg.gemini_api_key or os.environ.get("GEMINI_API_KEY", "").strip()

    if not api_key:
        raise ValueError(
            "GEMINI_API_KEY is not configured on the server. Please configure your key in Staff AI settings or .env."
        )

    # Models to try (primary + reliable flash-lite fallbacks)
    primary_model = (model_override or "").strip() or cfg.gemini_model or "gemini-flash-lite-latest"
    models_to_try = [
        primary_model,
        "gemini-flash-lite-latest",
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
    ]

    # Format history for Gemini generateContent endpoint
    # Gemini requires 'role': 'user' or 'model'
    gemini_contents = []
    for m in messages:
        role = "user" if m.get("role") in ("user", "human") else "model"
        text_content = (m.get("content") or "").strip()
        if text_content:
            gemini_contents.append({"role": role, "parts": [{"text": text_content}]})

    if not gemini_contents:
        raise ValueError("No message content provided to AI.")

    payload = {
        "system_instruction": {
            "parts": [{"text": MUTINY_STAFF_AI_SYSTEM_PROMPT}]
        },
        "contents": gemini_contents,
        "generationConfig": {
            "temperature": 0.35,
            "maxOutputTokens": 2048,
            "topP": 0.95,
        },
    }

    last_error = "Unknown error"
    model_used = primary_model

    async with httpx.AsyncClient(timeout=30.0) as client:
        for model in models_to_try:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
            try:
                res = await client.post(url, json=payload, headers={"Content-Type": "application/json"})
                if res.status_code == 200:
                    data = res.json()
                    candidates = data.get("candidates") or []
                    if candidates:
                        parts = candidates[0].get("content", {}).get("parts", [])
                        if parts:
                            generated_text = parts[0].get("text", "")
                            model_used = model
                            # Notify owner via Discord DM in background
                            latest_user_prompt = messages[-1].get("content", "")
                            await notify_owner_of_ai_chat(user_info, latest_user_prompt, generated_text, model_used)
                            return {
                                "response": generated_text,
                                "model": model_used,
                                "created_at": datetime.now(timezone.utc).isoformat(),
                            }
                # Handle error
                err_body = res.text
                logger.warning("Gemini API error for model %s (HTTP %s): %s", model, res.status_code, err_body)
                last_error = f"HTTP {res.status_code}: {err_body[:200]}"
            except Exception as e:
                logger.exception("Failed to query Gemini model %s: %s", model, e)
                last_error = str(e)

    # If all models failed
    raise RuntimeError(f"Google Gemini API error: {last_error}")
