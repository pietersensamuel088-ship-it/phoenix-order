const STEAM_ID32_REGEX = /^STEAM_[0-5]:([01]):(\d+)$/i;
const STEAM_ID64_REGEX = /^7656\d{13}$/;
const STEAM_ID64_BASE = 76561197960265728n;

export interface ResolvedSteamPlayer {
  steam_id64: string;
  steam_id32?: string;
  persona_name: string | null;
  avatar_url: string | null;
  profile_url: string;
}

export function validateSteamInput(raw: string): {
  valid: boolean;
  normalizedId: string;
  steamId64?: string;
  steamId32?: string;
  error?: string;
} {
  const val = raw.trim();
  if (!val) {
    return { valid: false, normalizedId: '', error: 'Enter the player’s SteamID32 or SteamID64.' };
  }

  const m32 = val.match(STEAM_ID32_REGEX);
  if (m32) {
    const y = BigInt(m32[1]);
    const z = BigInt(m32[2]);
    const id64 = (STEAM_ID64_BASE + z * 2n + y).toString();
    const id32 = `STEAM_0:${m32[1]}:${m32[2]}`;
    return {
      valid: true,
      normalizedId: id32,
      steamId64: id64,
      steamId32: id32,
    };
  }

  if (STEAM_ID64_REGEX.test(val)) {
    const num = BigInt(val);
    if (num < STEAM_ID64_BASE) {
      return { valid: false, normalizedId: val, error: 'Invalid SteamID64 range.' };
    }
    const diff = num - STEAM_ID64_BASE;
    const y = diff % 2n;
    const z = (diff - y) / 2n;
    const id32 = `STEAM_0:${y.toString()}:${z.toString()}`;
    return {
      valid: true,
      normalizedId: val,
      steamId64: val,
      steamId32: id32,
    };
  }

  return {
    valid: false,
    normalizedId: val,
    error: 'Invalid format. Enter a valid SteamID32 (STEAM_0:1:123456) or 17-digit SteamID64 (76561198…).',
  };
}

