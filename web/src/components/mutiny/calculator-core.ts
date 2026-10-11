import type { Dispatch, SetStateAction } from 'react';
import { computeLtapJailConversion, generatePunishmentActionCommands, PunishmentRule } from './data/punishment-data';
import type { ResolvedSteamPlayer, validateSteamInput } from './steam-validation';

type SteamValidation = ReturnType<typeof validateSteamInput>;

/** Everything the calculator screens share: the form state, its setters and the computed result. */
export interface CalculatorCtx {
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  priorWarnings: number;
  setPriorWarnings: Dispatch<SetStateAction<number>>;
  stackCount: number;
  setStackCount: Dispatch<SetStateAction<number>>;
  isLtap: boolean;
  setIsLtap: Dispatch<SetStateAction<boolean>>;
  steamInput: string;
  setSteamInput: Dispatch<SetStateAction<string>>;
  playerName: string;
  setPlayerName: Dispatch<SetStateAction<string>>;
  lookupLoading: boolean;
  lookupError: string | null;
  setLookupError: Dispatch<SetStateAction<string | null>>;
  resolvedPlayer: ResolvedSteamPlayer | null;
  setResolvedPlayer: Dispatch<SetStateAction<ResolvedSteamPlayer | null>>;
  steamValidation: SteamValidation;
  selectedRule: PunishmentRule;
  handleSelectRule: (rule: PunishmentRule) => void;
  handleReset: () => void;
  filteredRules: PunishmentRule[];
  staffCanBan: boolean;
  staffRankName: string;
  calc: Calculation;
}

export type Calculation = ReturnType<typeof computeCalculation>;

export function computeCalculation({ selectedRule, priorWarnings, stackCount, isLtap, resolvedPlayer, playerName, steamValidation }: {
  selectedRule: PunishmentRule;
  priorWarnings: number;
  stackCount: number;
  isLtap: boolean;
  resolvedPlayer: ResolvedSteamPlayer | null;
  playerName: string;
  steamValidation: SteamValidation;
}) {
  const effectiveStack = selectedRule.stackable ? Math.max(1, stackCount) : 1;
  const baseLevel = priorWarnings + effectiveStack;
  const ltapAdded = isLtap ? 1 : 0;
  const rawLevel = baseLevel + ltapAdded;
  const clampedLevel = Math.min(10, Math.max(1, rawLevel));
  const rawStep = selectedRule.steps[clampedLevel - 1];

  const isAutoEscalated = Boolean(
    rawStep.escalateTo &&
    (rawStep.punishment.toLowerCase().startsWith('n/a') ||
      rawStep.punishment.toLowerCase().startsWith('(escalate'))
  );

  const finalLevel = isAutoEscalated && rawStep.escalateTo ? rawStep.escalateTo : clampedLevel;
  const finalStep = selectedRule.steps[finalLevel - 1];

  const finalPunishmentText = isLtap
    ? computeLtapJailConversion(finalStep.punishment)
    : finalStep.punishment;

  const requiresSlt = Boolean(finalStep.requiresSlt || rawStep.requiresSlt);

  const cleanName = playerName.trim() || resolvedPlayer?.persona_name?.trim() || '<PlayerName>';
  const cleanSteamId =
    resolvedPlayer?.steam_id32 ||
    steamValidation.steamId32 ||
    resolvedPlayer?.steam_id64 ||
    steamValidation.steamId64 ||
    '<SteamID>';

  const stackSuffix = selectedRule.stackable && effectiveStack > 1 ? ` x${effectiveStack}` : '';
  const ltapSuffix = isLtap ? ' + LTAP' : '';
  const ruleLabel = `${selectedRule.shortName}${stackSuffix}${ltapSuffix}`;

  // Warning Description Format:
  // e.g. MRDM + LTAP | [2nd] [12h Jail] or RDM | [2nd] [30m Dmgban/Weapon Blacklist]
  const warnDescription = `${ruleLabel} | [${finalStep.label}] [${finalPunishmentText}]`;

  // Warning Command Format using Player Name:
  // !warn <PlayerName> <Points> <Rule> | [<Offence>] [<Punishment>]
  const warnCommand = `!warn ${cleanName} ${selectedRule.points} ${warnDescription}`;

  // Generate matching punishment action commands (!dmgban, !jail, !jailid, !mute, !gag, !cpban, Ban Reason)
  const actionCommands = generatePunishmentActionCommands({
    ruleId: selectedRule.id,
    ruleLabel,
    offenceLabel: finalStep.label,
    punishmentText: finalPunishmentText,
    playerName: cleanName,
    steamId: cleanSteamId,
    isLtap,
  });

  const isServerBan = actionCommands.some(a => a.id === 'ban_reason');

  return {
    effectiveStack,
    clampedLevel,
    finalLevel,
    rawStep,
    finalStep,
    isAutoEscalated,
    finalPunishmentText,
    requiresSlt,
    isServerBan,
    cleanName,
    cleanSteamId,
    warnCommand,
    warnDescription,
    actionCommands,
    suggestMassRule: selectedRule.stackable && effectiveStack >= 5 && selectedRule.massEquivalentId,
  };
}
