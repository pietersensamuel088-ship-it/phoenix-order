import type { GeneratedActionCommand } from './punishment-meta';

export * from './punishment-meta';
export { PUNISHMENT_RULES } from './punishment-rules';

/**
 * Helper to extract the duration from an escalated punishment string and convert it to a Jail for LTAP.
 */
export function computeLtapJailConversion(punishmentText: string): string {
  const trimmed = punishmentText.trim();
  if (/seek slt|consult slt/i.test(trimmed) && !/\d+[mhdwy]/i.test(trimmed)) {
    return `${trimmed} (LTAP Escalated)`;
  }

  const durationRegex = /\b(\d+\s*(?:mo|m|h|d|w|y)(?:\s*\(\d+h\))?)/gi;
  const matches = trimmed.match(durationRegex);

  if (!matches || !matches[0]) {
    return `${trimmed} → Convert to Jail`;
  }

  const primaryDuration = matches[0];
  const hasMoneyWipe = /money wipe/i.test(trimmed);
  const hasSlt = /consult slt[^)]*/i.test(trimmed);
  const sltMatch = trimmed.match(/\((Consult SLT[^)]*)\)/i);

  let result = `${primaryDuration} Jail`;
  if (hasMoneyWipe) {
    result = `Money wipe & ${result}`;
  }
  if (hasSlt && sltMatch) {
    result = `${result} (${sltMatch[1]})`;
  }
  return result;
}

/**
 * Extract quick time expression (1m, 1h, 1d, 1w, 1mo, 1y) from a punishment string or segment.
 */
function extractQuickDuration(text: string, fallback = '30m'): string {
  // Note: In AMRDM 9th offence "1m Ban" stands for 1 month ("1mo"), whereas in 30m it's minutes
  if (/\b1m\s+ban\b/i.test(text)) {
    return '1mo';
  }
  const m = text.match(/\b(\d+)\s*(mo|m|h|d|w|y)\b/i);
  if (!m) return fallback;
  return `${m[1]}${m[2].toLowerCase()}`;
}

/**
 * Generates all relevant Trial Moderator in-game commands (!dmgban, !jail, !jailid, !mute, !gag, !cpban, !jblacklist, and Ban Format)
 * based on the calculated punishment string.
 */
export function generatePunishmentActionCommands(params: {
  ruleId: string;
  ruleLabel: string; // e.g. "RDM", "RDM x2", "MRDM + LTAP"
  offenceLabel: string; // e.g. "2nd"
  punishmentText: string; // e.g. "30m Dmgban/Weapon Blacklist", "CPBan 2h & Jail 1h"
  playerName: string;
  steamId: string;
  isLtap: boolean;
}): GeneratedActionCommand[] {
  const { ruleId, ruleLabel, offenceLabel, punishmentText, playerName, steamId, isLtap } = params;
  const actions: GeneratedActionCommand[] = [];
  const p = punishmentText;
  const shortReason = `${ruleLabel} [${offenceLabel}]`;

  // If LTAP is active, the entire punishment converted to a Jail
  if (isLtap) {
    const dur = extractQuickDuration(p, '1h');
    actions.push({
      id: 'jail',
      label: `Jail Player (LTAP Converted — ${dur})`,
      badgeColor: 'red',
      command: `!jail ${playerName} ${dur} ${shortReason}`,
      altLabel: 'Jail by SteamID (!jailid)',
      altCommand: `!jailid ${steamId} ${dur} ${shortReason}`,
    });
    return actions;
  }

  // Split by '&' so compound punishments like "CPBan 2h & Jail 1h" or "Gag 2h & 1h Jail" extract accurate durations per part
  const clauses = p.split('&').map(s => s.trim());

  // Special case for RDA 6th-10th: "1w & Jail 12h" -> the first part "1w" is a 1w CPBan
  if (ruleId === 'rda' && /^1w\s*$/i.test(clauses[0])) {
    actions.push({
      id: 'cpban',
      label: 'CPBan (Government Blacklist — 1w)',
      badgeColor: 'blue',
      command: `!cpban ${playerName} 1w`,
    });
  }

  for (const clause of clauses) {
    const dur = extractQuickDuration(clause, extractQuickDuration(p, '30m'));

    // 1. Dmgban / Weapon Blacklist
    if (/dmgban/i.test(clause)) {
      actions.push({
        id: 'dmgban',
        label: `Damage Ban (${dur})`,
        badgeColor: 'orange',
        command: `!dmgban ${playerName} ${dur}`,
        altLabel: 'Weapon Blacklist Menu',
        altCommand: `!jblacklist`,
      });
    } else if (/blacklist prop/i.test(clause)) {
      // Prop / Entities Blacklist
      actions.push({
        id: 'jblacklist',
        label: `Prop / Entities Blacklist (${dur})`,
        badgeColor: 'orange',
        command: `!jblacklist`,
        note: `Blacklist player from Props/Entities for ${dur}`,
      });
    }

    // 2. CPBan (Note: could be "CPBan 1h" or "12h Jail CPBan")
    if (/\bcpban\b/i.test(clause)) {
      actions.push({
        id: 'cpban',
        label: `CPBan (${dur})`,
        badgeColor: 'blue',
        command: `!cpban ${playerName} ${dur}`,
      });
    }

    // 3. Mute / Gag
    if (/mute\s*\/?\s*gag/i.test(clause)) {
      actions.push({
        id: 'mute',
        label: `Chat Mute (${dur})`,
        badgeColor: 'grape',
        command: `!mute ${playerName} ${dur} ${shortReason}`,
      });
      actions.push({
        id: 'gag',
        label: `Voice Gag (${dur})`,
        badgeColor: 'grape',
        command: `!gag ${playerName} ${dur} ${shortReason}`,
      });
    } else {
      if (/\bmute\b/i.test(clause)) {
        actions.push({
          id: 'mute',
          label: `Chat Mute (${dur})`,
          badgeColor: 'grape',
          command: `!mute ${playerName} ${dur} ${shortReason}`,
        });
      }
      if (/\bgag\b/i.test(clause)) {
        actions.push({
          id: 'gag',
          label: `Voice Gag (${dur})`,
          badgeColor: 'grape',
          command: `!gag ${playerName} ${dur} ${shortReason}`,
        });
      }
    }

    // 4. Jail
    if (/\bjail\b/i.test(clause)) {
      actions.push({
        id: 'jail',
        label: `Jail Player (${dur})`,
        badgeColor: 'yellow',
        command: `!jail ${playerName} ${dur} ${shortReason}`,
        altLabel: 'Jail by SteamID (!jailid)',
        altCommand: `!jailid ${steamId} ${dur} ${shortReason}`,
      });
    }

    // 5. Server Ban (excluding Dmgban and CPBan)
    const strippedForBanCheck = clause.replace(/dmgban|cpban/gi, '');
    if (/\bban\b/i.test(strippedForBanCheck)) {
      const banReasonLine = `${ruleLabel} | ${offenceLabel} Offence | Appeal @ discord.gg/mutiny`;
      actions.push({
        id: 'ban_reason',
        label: `Official Ban Reason Format (${dur})`,
        badgeColor: 'red',
        command: banReasonLine,
        note: `Duration: ${dur} — Format: Reason | Number of Offence | Appeal @ discord.gg/mutiny`,
      });
    }
  }

  return actions;
}
