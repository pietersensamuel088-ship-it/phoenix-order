import type { Dispatch, SetStateAction } from 'react';
import {
  computeLtapJailConversion,
  generatePunishmentActionCommands,
  PunishmentRule,
  scorePunishmentSeverity,
} from './data/punishment-data';
import type { ResolvedSteamPlayer, validateSteamInput } from './steam-validation';

type SteamValidation = ReturnType<typeof validateSteamInput>;

export interface QueuedOffence {
  rule: PunishmentRule;
  priorWarnings: number;
  stackCount: number;
}

export interface EvaluatedOffence {
  rule: PunishmentRule;
  priorWarnings: number;
  effectiveStack: number;
  clampedLevel: number;
  finalLevel: number;
  rawStep: PunishmentRule['steps'][number];
  finalStep: PunishmentRule['steps'][number];
  isAutoEscalated: boolean;
  finalPunishmentText: string;
  requiresSlt: boolean;
  ruleToken: string;
  severityScore: number;
}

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
  queuedOffences: QueuedOffence[];
  handleLockInCurrentRule: () => void;
  handleRemoveQueuedRule: (ruleId: string) => void;
  handleClearQueuedRules: () => void;
  handleSelectQueuedRule: (item: QueuedOffence) => void;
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

function evaluateSingleRule(item: QueuedOffence, isLtap: boolean): EvaluatedOffence {
  const { rule, priorWarnings, stackCount } = item;
  const effectiveStack = rule.stackable ? Math.max(1, stackCount) : 1;
  const baseLevel = priorWarnings + effectiveStack;
  const ltapAdded = isLtap ? 1 : 0;
  const rawLevel = baseLevel + ltapAdded;
  const clampedLevel = Math.min(10, Math.max(1, rawLevel));
  const rawStep = rule.steps[clampedLevel - 1];

  const isAutoEscalated = Boolean(
    rawStep.escalateTo &&
      (rawStep.punishment.toLowerCase().startsWith('n/a') ||
        rawStep.punishment.toLowerCase().startsWith('(escalate'))
  );

  const finalLevel = isAutoEscalated && rawStep.escalateTo ? rawStep.escalateTo : clampedLevel;
  const finalStep = rule.steps[finalLevel - 1];

  const finalPunishmentText = isLtap
    ? computeLtapJailConversion(finalStep.punishment)
    : finalStep.punishment;

  const requiresSlt = Boolean(finalStep.requiresSlt || rawStep.requiresSlt);
  const stackSuffix = rule.stackable && effectiveStack > 1 ? ` x${effectiveStack}` : '';
  const ruleToken = `${rule.shortName}${stackSuffix}`;
  const severityScore = scorePunishmentSeverity(finalPunishmentText, requiresSlt, rule.points, finalLevel);

  return {
    rule,
    priorWarnings,
    effectiveStack,
    clampedLevel,
    finalLevel,
    rawStep,
    finalStep,
    isAutoEscalated,
    finalPunishmentText,
    requiresSlt,
    ruleToken,
    severityScore,
  };
}

export function computeCalculation({
  selectedRule,
  priorWarnings,
  stackCount,
  isLtap,
  queuedOffences = [],
  resolvedPlayer,
  playerName,
  steamValidation,
}: {
  selectedRule: PunishmentRule;
  priorWarnings: number;
  stackCount: number;
  isLtap: boolean;
  queuedOffences?: QueuedOffence[];
  resolvedPlayer: ResolvedSteamPlayer | null;
  playerName: string;
  steamValidation: SteamValidation;
}) {
  const currentItem: QueuedOffence = { rule: selectedRule, priorWarnings, stackCount };
  const currentEval = evaluateSingleRule(currentItem, isLtap);

  // Build the active list of rules in this sit:
  // If queuedOffences is non-empty, include all queued rules (updating the matching one if currently selected)
  // plus the currently selected rule if it isn't in queuedOffences yet.
  let activeItems: QueuedOffence[];
  if (queuedOffences.length === 0) {
    activeItems = [currentItem];
  } else {
    const existsInQueue = queuedOffences.some(q => q.rule.id === selectedRule.id);
    activeItems = existsInQueue
      ? queuedOffences.map(q => (q.rule.id === selectedRule.id ? currentItem : q))
      : [...queuedOffences, currentItem];
  }

  const evaluatedList = activeItems.map(item => evaluateSingleRule(item, isLtap));
  const isMultiRule = evaluatedList.length > 1;

  // Pick the highest-severity punishment across all combined rules in the sit
  const winningEval = evaluatedList.reduce(
    (best, cur) => (cur.severityScore > best.severityScore ? cur : best),
    evaluatedList[0]
  );

  const requiresSlt = evaluatedList.some(e => e.requiresSlt);
  const totalPoints = evaluatedList.reduce((sum, e) => sum + e.rule.points, 0);

  const cleanName = playerName.trim() || resolvedPlayer?.persona_name?.trim() || '<PlayerName>';
  const cleanSteamId =
    resolvedPlayer?.steam_id32 ||
    steamValidation.steamId32 ||
    resolvedPlayer?.steam_id64 ||
    steamValidation.steamId64 ||
    '<SteamID>';

  const ltapSuffix = isLtap ? ' + LTAP' : '';
  const ruleLabel = `${evaluatedList.map(e => e.ruleToken).join(' + ')}${ltapSuffix}`;

  const offenceBracketLabel = isMultiRule
    ? `[${evaluatedList.map(e => e.finalStep.label).join(', ')}]`
    : `[${winningEval.finalStep.label}]`;

  const offenceParenLabel = isMultiRule
    ? `(${evaluatedList.map(e => e.finalLevel).join(',')}) Offence`
    : `(${winningEval.finalStep.label}) Offence`;

  // Warning Description Format (Bracket style):
  // e.g. RDM x2 + NLR + LTAP | [4th, 3rd] [2h Jail]
  const warnDescription = `${ruleLabel} | ${offenceBracketLabel} [${winningEval.finalPunishmentText}]`;

  // YAWS / Training Table Format (Parenthesis style):
  // e.g. RDM x2 + NLR + LTAP | (4,3) Offence | 2h Jail
  const yawsTableFormat = `${ruleLabel} | ${offenceParenLabel} | ${winningEval.finalPunishmentText}`;

  // Warning Command Format using Player Name:
  // !warn <PlayerName> <Points> <Rule> | [<Offence>] [<Punishment>]
  const warnCommand = `!warn ${cleanName} ${totalPoints} ${warnDescription}`;

  const actionOffenceLabel = isMultiRule
    ? evaluatedList.map(e => e.finalStep.label).join(',')
    : winningEval.finalStep.label;

  // Generate matching punishment action commands (!dmgban, !jail, !jailid, !mute, !gag, !cpban, Ban Reason)
  const actionCommands = generatePunishmentActionCommands({
    ruleId: winningEval.rule.id,
    ruleLabel,
    offenceLabel: actionOffenceLabel,
    punishmentText: winningEval.finalPunishmentText,
    playerName: cleanName,
    steamId: cleanSteamId,
    isLtap,
  });

  const isServerBan = actionCommands.some(a => a.id === 'ban_reason');

  return {
    effectiveStack: currentEval.effectiveStack,
    clampedLevel: currentEval.clampedLevel,
    finalLevel: currentEval.finalLevel,
    rawStep: currentEval.rawStep,
    finalStep: currentEval.finalStep,
    isAutoEscalated: currentEval.isAutoEscalated,
    finalPunishmentText: winningEval.finalPunishmentText,
    winningEval,
    evaluatedList,
    isMultiRule,
    totalPoints,
    offenceBracketLabel,
    offenceParenLabel,
    yawsTableFormat,
    requiresSlt,
    isServerBan,
    cleanName,
    cleanSteamId,
    warnCommand,
    warnDescription,
    actionCommands,
    suggestMassRule:
      selectedRule.stackable && currentEval.effectiveStack >= 5 && selectedRule.massEquivalentId,
  };
}
