import { useEffect, useMemo, useState } from 'react';
import { Box, Button, Container, Group, SimpleGrid, Stack, Text } from '@mantine/core';
import { LuRotateCcw } from 'react-icons/lu';
import { api } from '../../lib/api';
import { MutinyMe } from './shared';
import { PUNISHMENT_RULES, PunishmentRule } from './data/punishment-data';
import { CalculatorCtx, computeCalculation, QueuedOffence } from './calculator-core';
import { OffencePicker, PlayerLookupCard } from './calculator-player';
import { OffenceCard, OutputCard } from './calculator-output';
import { LadderStrip, ReferenceCard } from './calculator-reference';
import { ResolvedSteamPlayer, validateSteamInput } from './steam-validation';
import '../../styles/mutiny.css';

const SAVED_CALC_KEY = 'mutiny_saved_calculator_v1';

interface SavedCalcState {
  selectedRuleId?: string;
  priorWarnings?: number;
  stackCount?: number;
  isLtap?: boolean;
  queuedOffences?: Array<{ ruleId: string; priorWarnings: number; stackCount: number }>;
  steamInput?: string;
  playerName?: string;
  resolvedPlayer?: ResolvedSteamPlayer | null;
}

function readSavedCalc(): SavedCalcState {
  try {
    const raw = localStorage.getItem(SAVED_CALC_KEY);
    return raw ? (JSON.parse(raw) as SavedCalcState) : {};
  } catch {
    return {};
  }
}

export function PunishmentCalculatorTab({ me }: { me?: MutinyMe }) {
  const initial = useMemo(() => readSavedCalc(), []);
  const [search, setSearch] = useState('');
  const [selectedRuleId, setSelectedRuleId] = useState<string>(initial.selectedRuleId || 'rdm');
  const [priorWarnings, setPriorWarnings] = useState<number>(initial.priorWarnings ?? 0);
  const [stackCount, setStackCount] = useState<number>(initial.stackCount ?? 1);
  const [isLtap, setIsLtap] = useState<boolean>(Boolean(initial.isLtap));
  const [queuedOffences, setQueuedOffences] = useState<QueuedOffence[]>(() => {
    if (!Array.isArray(initial.queuedOffences)) return [];
    const list: QueuedOffence[] = [];
    for (const item of initial.queuedOffences) {
      const rule = PUNISHMENT_RULES.find(r => r.id === item.ruleId);
      if (rule) {
        list.push({
          rule,
          priorWarnings: item.priorWarnings ?? 0,
          stackCount: rule.stackable ? Math.max(1, item.stackCount ?? 1) : 1,
        });
      }
    }
    return list;
  });

  // Target Player Steam Lookup & In-Game Name State
  const [steamInput, setSteamInput] = useState<string>(initial.steamInput || '');
  const [playerName, setPlayerName] = useState<string>(initial.playerName || '');
  const [lookupLoading, setLookupLoading] = useState<boolean>(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [resolvedPlayer, setResolvedPlayer] = useState<ResolvedSteamPlayer | null>(initial.resolvedPlayer || null);

  useEffect(() => {
    try {
      const payload: SavedCalcState = {
        selectedRuleId,
        priorWarnings,
        stackCount,
        isLtap,
        queuedOffences: queuedOffences.map(q => ({
          ruleId: q.rule.id,
          priorWarnings: q.priorWarnings,
          stackCount: q.stackCount,
        })),
        steamInput,
        playerName,
        resolvedPlayer,
      };
      localStorage.setItem(SAVED_CALC_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }, [selectedRuleId, priorWarnings, stackCount, isLtap, queuedOffences, steamInput, playerName, resolvedPlayer]);

  const steamValidation = useMemo(() => validateSteamInput(steamInput), [steamInput]);

  // Automatically fetch Steam profile data whenever a valid SteamID32 or SteamID64 is entered
  useEffect(() => {
    if (!steamValidation.valid) {
      setResolvedPlayer(null);
      setLookupLoading(false);
      return;
    }

    let cancelled = false;
    setLookupLoading(true);
    setLookupError(null);

    const timer = setTimeout(async () => {
      try {
        const data = await api('/mutiny/steam/lookup', {
          method: 'POST',
          body: JSON.stringify({ steam: steamInput.trim() }),
        });
        if (!cancelled) {
          setResolvedPlayer({
            steam_id64: data.steam_id64,
            steam_id32: data.steam_id32 || steamValidation.steamId32,
            persona_name: data.persona_name,
            avatar_url: data.avatar_url,
            profile_url: data.profile_url,
          });
          if (data.persona_name) {
            setPlayerName(prev => (prev.trim() ? prev : data.persona_name));
          }
          setLookupError(null);
        }
      } catch (err: any) {
        if (!cancelled) {
          setLookupError(err.message || 'Could not resolve Steam profile.');
          setResolvedPlayer(null);
        }
      } finally {
        if (!cancelled) {
          setLookupLoading(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [steamInput, steamValidation.valid, steamValidation.steamId32]);

  const selectedRule = useMemo(
    () => PUNISHMENT_RULES.find(r => r.id === selectedRuleId) || PUNISHMENT_RULES[0],
    [selectedRuleId]
  );

  // Keep queued item in sync when editing a rule that is already locked in the queue
  useEffect(() => {
    setQueuedOffences(prev => {
      if (!prev.some(q => q.rule.id === selectedRule.id)) return prev;
      return prev.map(q =>
        q.rule.id === selectedRule.id
          ? { rule: selectedRule, priorWarnings, stackCount: selectedRule.stackable ? stackCount : 1 }
          : q
      );
    });
  }, [selectedRule, priorWarnings, stackCount]);

  const handleSelectRule = (rule: PunishmentRule) => {
    setSelectedRuleId(rule.id);
    const existing = queuedOffences.find(q => q.rule.id === rule.id);
    if (existing) {
      setPriorWarnings(existing.priorWarnings);
      setStackCount(rule.stackable ? existing.stackCount : 1);
    } else if (queuedOffences.length > 0) {
      setPriorWarnings(0);
      setStackCount(1);
    } else if (!rule.stackable) {
      setStackCount(1);
    }
  };

  const handleLockInCurrentRule = () => {
    setQueuedOffences(prev => {
      const entry: QueuedOffence = {
        rule: selectedRule,
        priorWarnings,
        stackCount: selectedRule.stackable ? stackCount : 1,
      };
      if (prev.some(q => q.rule.id === selectedRule.id)) {
        return prev.map(q => (q.rule.id === selectedRule.id ? entry : q));
      }
      return [...prev, entry];
    });
  };

  const handleRemoveQueuedRule = (ruleId: string) => {
    setQueuedOffences(prev => prev.filter(q => q.rule.id !== ruleId));
  };

  const handleClearQueuedRules = () => {
    setQueuedOffences([]);
  };

  const handleSelectQueuedRule = (item: QueuedOffence) => {
    setSelectedRuleId(item.rule.id);
    setPriorWarnings(item.priorWarnings);
    setStackCount(item.rule.stackable ? item.stackCount : 1);
  };

  const handleReset = () => {
    setPriorWarnings(0);
    setStackCount(1);
    setIsLtap(false);
    setQueuedOffences([]);
    setSteamInput('');
    setPlayerName('');
    setResolvedPlayer(null);
    setLookupError(null);
  };

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return PUNISHMENT_RULES;
    return PUNISHMENT_RULES.filter(
      rule =>
        rule.name.toLowerCase().includes(q) ||
        rule.shortName.toLowerCase().includes(q) ||
        (rule.subtitle && rule.subtitle.toLowerCase().includes(q))
    );
  }, [search]);

  const staffCanBan = Boolean(me?.mutiny_role ? me.mutiny_role.can_ban : false);
  const staffRankName = me?.mutiny_role?.name || me?.rank?.name || 'Trial Moderator';

  // Core calculation logic
  const calc = useMemo(
    () =>
      computeCalculation({
        selectedRule,
        priorWarnings,
        stackCount,
        isLtap,
        queuedOffences,
        resolvedPlayer,
        playerName,
        steamValidation,
      }),
    [selectedRule, priorWarnings, stackCount, isLtap, queuedOffences, resolvedPlayer, playerName, steamValidation]
  );

  const ctx: CalculatorCtx = {
    search,
    setSearch,
    priorWarnings,
    setPriorWarnings,
    stackCount,
    setStackCount,
    isLtap,
    setIsLtap,
    queuedOffences,
    handleLockInCurrentRule,
    handleRemoveQueuedRule,
    handleClearQueuedRules,
    handleSelectQueuedRule,
    steamInput,
    setSteamInput,
    playerName,
    setPlayerName,
    lookupLoading,
    lookupError,
    setLookupError,
    resolvedPlayer,
    setResolvedPlayer,
    steamValidation,
    selectedRule,
    handleSelectRule,
    handleReset,
    filteredRules,
    staffCanBan,
    staffRankName,
    calc,
  };

  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        {/* Clean Minimal Header */}
        <Group justify="space-between" align="center" wrap="wrap">
          <Box>
            <Text size="xl" fw={800} c="white" className="u-letter-spacing-0-4px">
              Punishment Calculator &amp; Command Generator
            </Text>
            <Text size="sm" c="dimmed">
              Auto-generates the exact <Text span ff="monospace" c="orange.3">!warn</Text>, punishment commands (<Text span ff="monospace" c="orange.3">!dmgban</Text>, <Text span ff="monospace" c="orange.3">!jail</Text>, <Text span ff="monospace" c="orange.3">!mute</Text>, <Text span ff="monospace" c="orange.3">!gag</Text>, <Text span ff="monospace" c="orange.3">!cpban</Text>), and ban format.
            </Text>
          </Box>

          <Button
            variant="subtle"
            color="gray"
            radius="xl"
            size="sm"
            leftSection={<LuRotateCcw size={15} />}
            onClick={handleReset}
          >
            Reset
          </Button>
        </Group>

        <PlayerLookupCard {...ctx} />

        <OffencePicker {...ctx} />

        {/* STEP 3 & GENERATED OUTPUT SIDE BY SIDE */}
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl" className="u-align-items-stretch">
        <OffenceCard {...ctx} />

        <OutputCard {...ctx} />
        </SimpleGrid>

        <LadderStrip {...ctx} />

        <ReferenceCard />
      </Stack>
    </Container>
  );
}
