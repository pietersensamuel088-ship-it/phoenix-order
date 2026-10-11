import React, { useMemo, useState } from 'react';
import {
  Anchor, Badge, Box, Button, Checkbox, Code, Container, CopyButton,
  Divider, Group, Paper, Progress, ScrollArea, SimpleGrid, Stack,
  Text, TextInput, Title,
} from '@mantine/core';
import {
  LuArrowLeft, LuArrowRight, LuBookOpen, LuCheck, LuClipboardCheck,
  LuCopy, LuExternalLink, LuGraduationCap, LuLightbulb, LuMonitor,
  LuRotateCcw, LuSearch, LuShieldAlert, LuSparkles,
} from 'react-icons/lu';
import {
  INTERVIEW_CHEAT_SHEETS,
  InterviewSheet,
  SCORING_GUIDELINES,
  SCORING_NOTES,
  TRAINING_GROUPS,
  TRAINING_SECTIONS,
  TrainingChecklistItem,
  TrainingSection,
} from './training-data';

type ActiveViewId =
  | 'interview-prep'
  | 'interview-conduct'
  | 'training-handbook'
  | 'training-blogs'
  | 'training-commands'
  | 'training-warns'
  | 'training-jblacklist'
  | 'training-failbase'
  | 'training-sits'
  | 'post-finishing'
  | 'cheatsheet-scoring'
  | 'cheatsheet-int1'
  | 'cheatsheet-int2'
  | 'cheatsheet-int3';

interface SubNavEntry {
  id: ActiveViewId;
  group: 'interview' | 'training' | 'post' | 'cheatsheet';
  shortLabel: string;
  badge?: string;
}

const SUB_NAV_ITEMS: SubNavEntry[] = [
  // Interview (2 sections)
  { id: 'interview-prep', group: 'interview', shortLabel: 'Preparation', badge: '1' },
  { id: 'interview-conduct', group: 'interview', shortLabel: 'Interview', badge: '2' },
  // Training (7 sections)
  { id: 'training-handbook', group: 'training', shortLabel: 'Staff Handbook', badge: '1' },
  { id: 'training-blogs', group: 'training', shortLabel: '!bLogs', badge: '2' },
  { id: 'training-commands', group: 'training', shortLabel: 'Commands', badge: '3' },
  { id: 'training-warns', group: 'training', shortLabel: 'Warns', badge: '4' },
  { id: 'training-jblacklist', group: 'training', shortLabel: 'jBlacklist', badge: '5' },
  { id: 'training-failbase', group: 'training', shortLabel: 'Fail-base Training', badge: '6' },
  { id: 'training-sits', group: 'training', shortLabel: 'Sits', badge: '7' },
  // Post Training (1 section)
  { id: 'post-finishing', group: 'post', shortLabel: 'Finishing up', badge: '✓' },
  // Interview Cheat Sheet (4 sections)
  { id: 'cheatsheet-scoring', group: 'cheatsheet', shortLabel: 'Scoring', badge: 'Pts' },
  { id: 'cheatsheet-int1', group: 'cheatsheet', shortLabel: 'Interview 1', badge: '#1' },
  { id: 'cheatsheet-int2', group: 'cheatsheet', shortLabel: 'Interview 2', badge: '#2' },
  { id: 'cheatsheet-int3', group: 'cheatsheet', shortLabel: 'Interview 3', badge: '#3' },
];

function ChecklistRow({
  item,
  checked,
  onToggle,
}: {
  item: TrainingChecklistItem;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <Box
      onClick={onToggle}
      p="md"
      style={{
        cursor: 'pointer',
        borderRadius: 14,
        transition: 'all 140ms ease',
        background: checked
          ? 'rgba(20, 184, 166, 0.1)'
          : 'rgba(255, 255, 255, 0.025)',
        border: checked
          ? '1px solid rgba(20, 184, 166, 0.4)'
          : '1px solid rgba(255, 255, 255, 0.07)',
      }}
    >
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="md">
        <Group align="flex-start" wrap="nowrap" gap="sm" style={{ flex: 1 }}>
          <Checkbox
            checked={checked}
            onChange={() => {}}
            color="teal"
            radius="md"
            size="md"
            mt={2}
            styles={{ input: { cursor: 'pointer' } }}
          />
          <Box style={{ flex: 1 }}>
            <Group gap="xs" wrap="wrap">
              <Text
                fw={700}
                size="sm"
                c={checked ? 'teal.2' : 'white'}
                style={{
                  textDecoration: checked ? 'line-through' : 'none',
                  opacity: checked ? 0.85 : 1,
                }}
              >
                {item.title}
              </Text>
              {item.badge && (
                <Badge color={item.badgeColor || 'orange'} variant="light" size="xs" radius="xl">
                  {item.badge}
                </Badge>
              )}
            </Group>
            {item.detail && (
              <Text size="xs" c="dimmed" mt={4} style={{ lineHeight: 1.5 }}>
                {item.detail}
              </Text>
            )}
          </Box>
        </Group>

        {item.copyText && (
          <Box onClick={e => e.stopPropagation()}>
            <CopyButton value={item.copyText} timeout={1600}>
              {({ copied, copy }) => (
                <Button
                  size="compact-xs"
                  radius="xl"
                  variant={copied ? 'filled' : 'light'}
                  color={copied ? 'teal' : 'orange'}
                  leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                  onClick={copy}
                >
                  {copied ? 'Copied' : item.copyLabel || 'Copy'}
                </Button>
              )}
            </CopyButton>
          </Box>
        )}
      </Group>
    </Box>
  );
}

function SectionDetailView({
  section,
  checkedIds,
  onToggleCheck,
  onCheckAllInSection,
}: {
  section: TrainingSection;
  checkedIds: Record<string, boolean>;
  onToggleCheck: (id: string) => void;
  onCheckAllInSection: (ids: string[]) => void;
}) {
  const allSectionItemIds = useMemo(() => {
    const ids = section.checklist.map(i => i.id);
    if (section.subGroups) {
      for (const sg of section.subGroups) {
        for (const i of sg.items) ids.push(i.id);
      }
    }
    return ids;
  }, [section]);

  const completedInSection = allSectionItemIds.filter(id => checkedIds[id]).length;

  return (
    <Stack gap="lg">
      {/* Top Section Header Card */}
      <Paper
        p="xl"
        radius="lg"
        style={{
          background: 'linear-gradient(145deg, rgba(24, 22, 29, 0.92), rgba(15, 16, 22, 0.96))',
          border: '1px solid rgba(255, 104, 38, 0.28)',
          borderRadius: 18,
        }}
      >
        <Stack gap="sm">
          <Group justify="space-between" align="center" wrap="wrap">
            <Group gap="xs">
              <Badge
                size="md"
                radius="xl"
                variant="gradient"
                gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
              >
                {section.groupLabel} • Step {section.stepNumber}
              </Badge>
              {section.screenshareOwner && (
                <Badge
                  size="md"
                  radius="xl"
                  variant="light"
                  color={section.screenshareOwner.includes('Trainee') ? 'teal' : 'blue'}
                  leftSection={<LuMonitor size={12} />}
                >
                  {section.screenshareOwner}
                </Badge>
              )}
              {section.estimatedTime && (
                <Badge size="md" radius="xl" variant="outline" color="gray">
                  ~{section.estimatedTime}
                </Badge>
              )}
            </Group>

            <Group gap="xs">
              <Badge color="teal" variant="light" radius="xl">
                {completedInSection} / {allSectionItemIds.length} Completed
              </Badge>
              <Button
                size="compact-xs"
                radius="xl"
                variant="subtle"
                color="teal"
                onClick={() => onCheckAllInSection(allSectionItemIds)}
              >
                Mark Section Done
              </Button>
            </Group>
          </Group>

          <Title order={2} fw={800} c="white">
            {section.title}
          </Title>
          <Text size="sm" c="dimmed">
            {section.subtitle}
          </Text>
        </Stack>
      </Paper>

      {/* Optional Important Alert Banner */}
      {section.alertBanner && (
        <Paper
          p="md"
          radius="lg"
          style={{
            borderRadius: 16,
            background:
              section.alertBanner.color === 'red'
                ? 'rgba(220, 38, 38, 0.16)'
                : section.alertBanner.color === 'teal'
                  ? 'rgba(20, 184, 166, 0.13)'
                  : 'rgba(249, 115, 22, 0.14)',
            border:
              section.alertBanner.color === 'red'
                ? '1px solid rgba(248, 113, 113, 0.45)'
                : section.alertBanner.color === 'teal'
                  ? '1px solid rgba(45, 212, 191, 0.4)'
                  : '1px solid rgba(251, 146, 60, 0.45)',
          }}
        >
          <Group gap="sm" align="flex-start" wrap="nowrap">
            <LuShieldAlert
              size={20}
              color={
                section.alertBanner.color === 'red'
                  ? '#f87171'
                  : section.alertBanner.color === 'teal'
                    ? '#2dd4bf'
                    : '#fb923c'
              }
              style={{ flexShrink: 0, marginTop: 2 }}
            />
            <Box>
              <Text fw={700} size="sm" c="white">
                {section.alertBanner.title}
              </Text>
              <Text size="xs" c="gray.3" mt={2} style={{ lineHeight: 1.5 }}>
                {section.alertBanner.message}
              </Text>
            </Box>
          </Group>
        </Paper>
      )}

      {/* External Quick Links (Interview Search, New Interview, Fail-base Dupe, etc.) */}
      {section.externalLinks && section.externalLinks.length > 0 && (
        <SimpleGrid cols={{ base: 1, sm: section.externalLinks.length > 1 ? 2 : 1 }} spacing="sm">
          {section.externalLinks.map(link => (
            <Paper
              key={link.url}
              p="md"
              radius="lg"
              style={{
                borderRadius: 16,
                background: 'rgba(59, 130, 246, 0.08)',
                border: '1px solid rgba(59, 130, 246, 0.3)',
              }}
            >
              <Group justify="space-between" align="flex-start" wrap="nowrap">
                <Box>
                  <Text fw={700} size="sm" c="white">
                    {link.label}
                  </Text>
                  <Text size="xs" c="dimmed" mt={2}>
                    {link.description}
                  </Text>
                </Box>
                <Button
                  component="a"
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  size="xs"
                  radius="xl"
                  color="blue"
                  variant="light"
                  rightSection={<LuExternalLink size={13} />}
                  style={{ flexShrink: 0 }}
                >
                  Open Link
                </Button>
              </Group>
            </Paper>
          ))}
        </SimpleGrid>
      )}

      {/* Copyable Binds / Thread Messages / Answers */}
      {section.copySnippets && section.copySnippets.length > 0 && (
        <Paper
          p="lg"
          radius="lg"
          style={{
            borderRadius: 16,
            background: 'rgba(20, 22, 28, 0.85)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
          }}
        >
          <Text fw={700} size="sm" c="orange.3" mb="sm">
            Quick Copy Binds &amp; Responses
          </Text>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="sm">
            {section.copySnippets.map(snip => (
              <Box
                key={snip.label}
                p="sm"
                style={{
                  borderRadius: 12,
                  background: 'rgba(0, 0, 0, 0.35)',
                  border: '1px solid rgba(255, 255, 255, 0.07)',
                }}
              >
                <Group justify="space-between" align="center" mb={6}>
                  <Text size="xs" fw={700} c="white">
                    {snip.label}
                  </Text>
                  <CopyButton value={snip.value} timeout={1600}>
                    {({ copied, copy }) => (
                      <Button
                        size="compact-xs"
                        radius="xl"
                        color={copied ? 'teal' : 'orange'}
                        variant={copied ? 'filled' : 'light'}
                        leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                        onClick={copy}
                      >
                        {copied ? 'Copied!' : 'Copy'}
                      </Button>
                    )}
                  </CopyButton>
                </Group>
                <Code
                  block
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    background: 'rgba(255, 255, 255, 0.03)',
                    color: '#f8fafc',
                    borderRadius: 8,
                  }}
                >
                  {snip.value}
                </Code>
                {snip.note && (
                  <Text size="11px" c="dimmed" mt={4}>
                    {snip.note}
                  </Text>
                )}
              </Box>
            ))}
          </SimpleGrid>
        </Paper>
      )}

      {/* Primary Step-by-Step Trainer Checklist */}
      <Paper
        p="xl"
        radius="lg"
        style={{
          borderRadius: 18,
          background: 'rgba(18, 20, 26, 0.85)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <Group justify="space-between" align="center" mb="md">
          <Group gap="xs">
            <LuClipboardCheck size={18} color="#ff6826" />
            <Text fw={700} size="md" c="white">
              Step-by-Step Trainer Checklist
            </Text>
          </Group>
          <Text size="xs" c="dimmed">
            Click any step as you cover it with the trainee
          </Text>
        </Group>

        <Stack gap="xs">
          {section.checklist.map(item => (
            <ChecklistRow
              key={item.id}
              item={item}
              checked={Boolean(checkedIds[item.id])}
              onToggle={() => onToggleCheck(item.id)}
            />
          ))}
        </Stack>
      </Paper>

      {/* Sub-Groups (e.g. Pass vs Fail, 3 Practice Warns, 12 Fail-Base Fails, 5 Live Sits) */}
      {section.subGroups &&
        section.subGroups.map(sg => (
          <Paper
            key={sg.title}
            p="xl"
            radius="lg"
            style={{
              borderRadius: 18,
              background: 'rgba(18, 20, 26, 0.85)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <Group justify="space-between" align="center" mb="md">
              <Text fw={700} size="md" c="white">
                {sg.title}
              </Text>
              {sg.badge && (
                <Badge color={sg.color || 'orange'} variant="light" radius="xl">
                  {sg.badge}
                </Badge>
              )}
            </Group>
            <Stack gap="xs">
              {sg.items.map(item => (
                <ChecklistRow
                  key={item.id}
                  item={item}
                  checked={Boolean(checkedIds[item.id])}
                  onToggle={() => onToggleCheck(item.id)}
                />
              ))}
            </Stack>
          </Paper>
        ))}

      {/* S-Mod Trainer Pro-Tips */}
      {section.smodTips.length > 0 && (
        <Paper
          p="lg"
          radius="lg"
          style={{
            borderRadius: 16,
            background: 'linear-gradient(145deg, rgba(20, 184, 166, 0.08), rgba(15, 18, 24, 0.9))',
            border: '1px solid rgba(45, 212, 191, 0.28)',
          }}
        >
          <Group gap="xs" mb="xs">
            <LuLightbulb size={18} color="#2dd4bf" />
            <Text fw={700} size="sm" c="teal.3">
              S-Mod Trainer Tips &amp; Best Practices
            </Text>
          </Group>
          <Stack gap={6}>
            {section.smodTips.map((tip, i) => (
              <Text key={i} size="xs" c="gray.3" style={{ lineHeight: 1.55 }}>
                • {tip}
              </Text>
            ))}
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}

function CheatSheetScoringView({
  onSelectSheet,
}: {
  onSelectSheet: (id: ActiveViewId) => void;
}) {
  return (
    <Stack gap="lg">
      <Paper
        p="xl"
        radius="lg"
        style={{
          background: 'linear-gradient(145deg, rgba(24, 22, 29, 0.92), rgba(15, 16, 22, 0.96))',
          border: '1px solid rgba(255, 104, 38, 0.28)',
          borderRadius: 18,
        }}
      >
        <Badge
          size="md"
          radius="xl"
          variant="gradient"
          gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
          mb="xs"
        >
          Interview Cheat Sheet • Section 1 / 4
        </Badge>
        <Title order={2} fw={800} c="white">
          Interview Scoring System &amp; Rubric
        </Title>
        <Text size="sm" c="dimmed" mt={4}>
          How to grade answers fairly and consistently across Interview 1, Interview 2, and Interview 3.
        </Text>
      </Paper>

      <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md">
        {SCORING_GUIDELINES.map(g => (
          <Paper
            key={g.score}
            p="xl"
            radius="lg"
            style={{
              borderRadius: 16,
              background: 'rgba(18, 20, 26, 0.9)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <Badge color={g.color} variant="filled" size="lg" radius="xl" mb="sm">
              {g.score}
            </Badge>
            <Text size="sm" fw={600} c="white" style={{ lineHeight: 1.5 }}>
              {g.summary}
            </Text>
          </Paper>
        ))}
      </SimpleGrid>

      <Paper
        p="xl"
        radius="lg"
        style={{
          borderRadius: 18,
          background: 'rgba(18, 20, 26, 0.85)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <Text fw={700} size="md" c="white" mb="sm">
          Important Grading Rules for S-Mods
        </Text>
        <Stack gap="xs">
          {SCORING_NOTES.map((note, idx) => (
            <Box
              key={idx}
              p="sm"
              style={{
                borderRadius: 12,
                background: 'rgba(255, 255, 255, 0.025)',
                border: '1px solid rgba(255, 255, 255, 0.06)',
              }}
            >
              <Text size="sm" c="gray.2">
                • {note}
              </Text>
            </Box>
          ))}
        </Stack>
      </Paper>

      <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md">
        {INTERVIEW_CHEAT_SHEETS.map(sheet => (
          <Paper
            key={sheet.id}
            p="lg"
            radius="lg"
            style={{
              borderRadius: 16,
              background: 'rgba(255, 104, 38, 0.08)',
              border: '1px solid rgba(255, 104, 38, 0.3)',
            }}
          >
            <Stack justify="space-between" h="100%" gap="sm">
              <Box>
                <Badge color="orange" variant="light" radius="xl" mb={6}>
                  13 Questions
                </Badge>
                <Text fw={800} size="md" c="white">
                  {sheet.title}
                </Text>
                <Text size="xs" c="dimmed" mt={4}>
                  {sheet.subtitle}
                </Text>
              </Box>
              <Button
                fullWidth
                radius="xl"
                color="orange"
                variant="light"
                rightSection={<LuArrowRight size={14} />}
                onClick={() => onSelectSheet(sheet.id)}
              >
                Open Interview {sheet.number}
              </Button>
            </Stack>
          </Paper>
        ))}
      </SimpleGrid>
    </Stack>
  );
}

function InterviewCheatSheetView({ sheet }: { sheet: InterviewSheet }) {
  const [search, setSearch] = useState('');
  const [scores, setScores] = useState<Record<string, number>>({});

  const totalScore = useMemo(
    () => Object.values(scores).reduce((acc, v) => acc + v, 0),
    [scores],
  );
  const answeredCount = Object.keys(scores).length;
  const maxPoints = sheet.questions.length;

  const groupedQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = sheet.questions.filter(
      item =>
        !q ||
        item.question.toLowerCase().includes(q) ||
        item.fullPoint.toLowerCase().includes(q) ||
        (item.halfPoint && item.halfPoint.toLowerCase().includes(q)) ||
        item.category.toLowerCase().includes(q),
    );
    const map = new Map<string, typeof filtered>();
    for (const item of filtered) {
      const list = map.get(item.category) || [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [sheet, search]);

  const setQuestionScore = (id: string, val: number) => {
    setScores(prev => {
      if (prev[id] === val) {
        const next = { ...prev };
        delete next[id];
        return next;
      }
      return { ...prev, [id]: val };
    });
  };

  return (
    <Stack gap="lg">
      {/* Header + Live Score Tally Bar */}
      <Paper
        p="xl"
        radius="lg"
        style={{
          background: 'linear-gradient(145deg, rgba(24, 22, 29, 0.92), rgba(15, 16, 22, 0.96))',
          border: '1px solid rgba(255, 104, 38, 0.3)',
          borderRadius: 18,
        }}
      >
        <Stack gap="md">
          <Group justify="space-between" align="flex-start" wrap="wrap">
            <Box>
              <Group gap="xs" mb={6}>
                <Badge
                  size="md"
                  radius="xl"
                  variant="gradient"
                  gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
                >
                  Interview Cheat Sheet #{sheet.number}
                </Badge>
                <Badge color="gray" variant="light" radius="xl">
                  {maxPoints} Questions Total
                </Badge>
              </Group>
              <Title order={2} fw={800} c="white">
                {sheet.title}
              </Title>
              <Text size="sm" c="dimmed" mt={2}>
                {sheet.subtitle}
              </Text>
            </Box>

            <Button
              component="a"
              href={sheet.url}
              target="_blank"
              rel="noreferrer"
              size="xs"
              radius="xl"
              variant="default"
              rightSection={<LuExternalLink size={13} />}
            >
              Official Sheet Link
            </Button>
          </Group>

          {/* Interactive Live Score Tracker */}
          <Paper
            p="md"
            style={{
              borderRadius: 14,
              background: 'rgba(0, 0, 0, 0.35)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <Group justify="space-between" align="center" wrap="wrap" gap="sm">
              <Group gap="md">
                <Box>
                  <Text size="11px" c="dimmed" tt="uppercase" fw={700}>
                    Live Score Tally
                  </Text>
                  <Text fw={800} size="xl" c="orange.3">
                    {totalScore} / {maxPoints} pts
                  </Text>
                </Box>
                <Divider orientation="vertical" color="rgba(255,255,255,0.1)" />
                <Box>
                  <Text size="11px" c="dimmed" tt="uppercase" fw={700}>
                    Graded Questions
                  </Text>
                  <Text fw={700} size="sm" c="white">
                    {answeredCount} of {maxPoints} answered
                  </Text>
                </Box>
              </Group>

              <Group gap="xs">
                <TextInput
                  placeholder="Filter questions or keywords..."
                  leftSection={<LuSearch size={14} />}
                  size="xs"
                  radius="xl"
                  value={search}
                  onChange={e => setSearch(e.currentTarget.value)}
                  w={230}
                />
                {answeredCount > 0 && (
                  <Button
                    size="xs"
                    radius="xl"
                    variant="subtle"
                    color="gray"
                    leftSection={<LuRotateCcw size={13} />}
                    onClick={() => setScores({})}
                  >
                    Reset Tally
                  </Button>
                )}
              </Group>
            </Group>
          </Paper>
        </Stack>
      </Paper>

      {/* Questions Grouped by Category */}
      {groupedQuestions.map(([category, items]) => (
        <Paper
          key={category}
          p="xl"
          radius="lg"
          style={{
            borderRadius: 18,
            background: 'rgba(18, 20, 26, 0.88)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
          }}
        >
          <Group justify="space-between" align="center" mb="md">
            <Text fw={800} size="md" c="white">
              {category}
            </Text>
            <Badge color="orange" variant="light" radius="xl">
              {items.length} Questions
            </Badge>
          </Group>

          <Stack gap="sm">
            {items.map(q => {
              const currentScore = scores[q.id];
              return (
                <Box
                  key={q.id}
                  p="md"
                  style={{
                    borderRadius: 14,
                    background:
                      currentScore === 1
                        ? 'rgba(20, 184, 166, 0.09)'
                        : currentScore === 0.5
                          ? 'rgba(249, 115, 22, 0.09)'
                          : currentScore === 0
                            ? 'rgba(239, 68, 68, 0.09)'
                            : 'rgba(255, 255, 255, 0.025)',
                    border:
                      currentScore === 1
                        ? '1px solid rgba(20, 184, 166, 0.4)'
                        : currentScore === 0.5
                          ? '1px solid rgba(249, 115, 22, 0.4)'
                          : currentScore === 0
                            ? '1px solid rgba(239, 68, 68, 0.4)'
                            : '1px solid rgba(255, 255, 255, 0.07)',
                  }}
                >
                  <Group justify="space-between" align="flex-start" wrap="wrap" mb={8} gap="xs">
                    <Text fw={800} size="sm" c="white">
                      {q.question}
                    </Text>

                    {/* Quick 1 / 0.5 / 0 Point Buttons */}
                    <Group gap={6}>
                      <Button
                        size="compact-xs"
                        radius="xl"
                        color="teal"
                        variant={currentScore === 1 ? 'filled' : 'light'}
                        onClick={() => setQuestionScore(q.id, 1)}
                      >
                        1 pt
                      </Button>
                      {q.halfPoint && (
                        <Button
                          size="compact-xs"
                          radius="xl"
                          color="orange"
                          variant={currentScore === 0.5 ? 'filled' : 'light'}
                          onClick={() => setQuestionScore(q.id, 0.5)}
                        >
                          0.5 pt
                        </Button>
                      )}
                      <Button
                        size="compact-xs"
                        radius="xl"
                        color="red"
                        variant={currentScore === 0 ? 'filled' : 'light'}
                        onClick={() => setQuestionScore(q.id, 0)}
                      >
                        0 pt
                      </Button>
                    </Group>
                  </Group>

                  <Stack gap={6}>
                    <Group gap="xs" align="flex-start" wrap="nowrap">
                      <Badge
                        color="teal"
                        variant="light"
                        size="xs"
                        radius="xl"
                        style={{ flexShrink: 0, marginTop: 2 }}
                      >
                        1 Point
                      </Badge>
                      <Text size="xs" c="gray.2" style={{ lineHeight: 1.5 }}>
                        {q.fullPoint}
                      </Text>
                    </Group>

                    {q.halfPoint && (
                      <Group gap="xs" align="flex-start" wrap="nowrap">
                        <Badge
                          color="orange"
                          variant="light"
                          size="xs"
                          radius="xl"
                          style={{ flexShrink: 0, marginTop: 2 }}
                        >
                          0.5 Point
                        </Badge>
                        <Text size="xs" c="dimmed" style={{ lineHeight: 1.5 }}>
                          {q.halfPoint}
                        </Text>
                      </Group>
                    )}
                  </Stack>
                </Box>
              );
            })}
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
}

export function StaffTrainingTab() {
  const [activeId, setActiveId] = useState<ActiveViewId>('interview-prep');
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [traineeName, setTraineeName] = useState('');
  const [traineeSteamId, setTraineeSteamId] = useState('');

  // Total checklist items across Interview, Training, and Post-Training
  const allChecklistIds = useMemo(() => {
    const ids: string[] = [];
    for (const sec of TRAINING_SECTIONS) {
      for (const item of sec.checklist) ids.push(item.id);
      if (sec.subGroups) {
        for (const sg of sec.subGroups) {
          for (const item of sg.items) ids.push(item.id);
        }
      }
    }
    return ids;
  }, []);

  const totalCompleted = useMemo(
    () => allChecklistIds.filter(id => checkedIds[id]).length,
    [allChecklistIds, checkedIds],
  );
  const progressPct = allChecklistIds.length
    ? Math.round((totalCompleted / allChecklistIds.length) * 100)
    : 0;

  const toggleCheck = (id: string) => {
    setCheckedIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const checkAllInSection = (ids: string[]) => {
    setCheckedIds(prev => {
      const next = { ...prev };
      for (const id of ids) next[id] = true;
      return next;
    });
  };

  const currentIndex = SUB_NAV_ITEMS.findIndex(i => i.id === activeId);
  const prevEntry = currentIndex > 0 ? SUB_NAV_ITEMS[currentIndex - 1] : null;
  const nextEntry =
    currentIndex >= 0 && currentIndex < SUB_NAV_ITEMS.length - 1
      ? SUB_NAV_ITEMS[currentIndex + 1]
      : null;

  const activeSection = TRAINING_SECTIONS.find(s => s.id === activeId);
  const activeCheatSheet = INTERVIEW_CHEAT_SHEETS.find(s => s.id === activeId);

  const displayTrainee = traineeName.trim() || '@NewStaff';
  const newStaffAnnouncement = `Please welcome ${displayTrainee} to the Mutiny Staff Team as our newest Trial Moderator! 🎉`;

  return (
    <Container size="xl" py="lg">
      <Stack gap="lg">
        {/* Top Banner */}
        <Group justify="space-between" align="flex-end" wrap="wrap">
          <Box>
            <Group gap="xs" mb={4}>
              <Badge color="teal" variant="light" radius="xl" leftSection={<LuGraduationCap size={12} />}>
                Senior Moderator (S-Mod)+ Clearance
              </Badge>
              <Badge color="orange" variant="light" radius="xl">
                Interactive Trainer Hub
              </Badge>
            </Group>
            <Title order={2} fw={800} c="white">
              Staff Recruitment, Interview &amp; Training Guide
            </Title>
            <Text size="sm" c="dimmed">
              Use the category sub-sidebar to step through Interviews, Live Training, Post-Training, and Cheat Sheets (with answers &amp; scoring).
            </Text>
          </Box>

          {totalCompleted > 0 && (
            <Button
              size="xs"
              radius="xl"
              variant="default"
              leftSection={<LuRotateCcw size={13} />}
              onClick={() => setCheckedIds({})}
            >
              Reset Session Progress ({totalCompleted}/{allChecklistIds.length})
            </Button>
          )}
        </Group>

        {/* Trainer Quick Copy-Paste Generator Bar */}
        <Paper
          p="md"
          radius="lg"
          style={{
            borderRadius: 16,
            background: 'rgba(20, 22, 29, 0.9)',
            border: '1px solid rgba(255, 104, 38, 0.25)',
          }}
        >
          <Group justify="space-between" align="center" wrap="wrap" gap="sm">
            <Group gap="xs" style={{ flex: 1, minWidth: 260 }}>
              <TextInput
                placeholder="Trainee Name or @Discord..."
                size="xs"
                radius="xl"
                value={traineeName}
                onChange={e => setTraineeName(e.currentTarget.value)}
                style={{ flex: 1, maxWidth: 220 }}
              />
              <TextInput
                placeholder="Trainee SteamID64 (optional)..."
                size="xs"
                radius="xl"
                value={traineeSteamId}
                onChange={e => setTraineeSteamId(e.currentTarget.value)}
                style={{ flex: 1, maxWidth: 220 }}
              />
              {traineeSteamId.trim() && (
                <CopyButton value={traineeSteamId.trim()} timeout={1500}>
                  {({ copied, copy }) => (
                    <Button
                      size="compact-xs"
                      radius="xl"
                      variant="light"
                      color={copied ? 'teal' : 'cyan'}
                      leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                      onClick={copy}
                    >
                      {copied ? 'Copied ID64' : 'Copy ID64'}
                    </Button>
                  )}
                </CopyButton>
              )}
            </Group>

            <Group gap={6} wrap="wrap">
              <CopyButton value={newStaffAnnouncement} timeout={1600}>
                {({ copied, copy }) => (
                  <Button
                    size="compact-xs"
                    radius="xl"
                    color={copied ? 'teal' : 'orange'}
                    variant={copied ? 'filled' : 'light'}
                    leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                    onClick={copy}
                  >
                    {copied ? 'Copied #new-staff!' : 'Copy #new-staff Post'}
                  </Button>
                )}
              </CopyButton>

              <CopyButton value="interview passed, training completed" timeout={1600}>
                {({ copied, copy }) => (
                  <Button
                    size="compact-xs"
                    radius="xl"
                    color={copied ? 'teal' : 'teal'}
                    variant={copied ? 'filled' : 'light'}
                    leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                    onClick={copy}
                  >
                    {copied ? 'Copied!' : 'Passed + Trained'}
                  </Button>
                )}
              </CopyButton>

              <CopyButton value="interview passed, training pending" timeout={1600}>
                {({ copied, copy }) => (
                  <Button
                    size="compact-xs"
                    radius="xl"
                    color={copied ? 'teal' : 'blue'}
                    variant={copied ? 'filled' : 'light'}
                    leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                    onClick={copy}
                  >
                    {copied ? 'Copied!' : 'Passed + Pending'}
                  </Button>
                )}
              </CopyButton>

              <CopyButton value="interview failed" timeout={1600}>
                {({ copied, copy }) => (
                  <Button
                    size="compact-xs"
                    radius="xl"
                    color={copied ? 'teal' : 'red'}
                    variant={copied ? 'filled' : 'light'}
                    leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                    onClick={copy}
                  >
                    {copied ? 'Copied!' : 'Interview Failed'}
                  </Button>
                )}
              </CopyButton>
            </Group>
          </Group>
        </Paper>

        {/* Layout: Left Sub-Sidebar + Right Active Section Content */}
        <Box>
          <style>{`
            @media (min-width: 960px) {
              .mutiny-training-grid {
                display: grid !important;
                grid-template-columns: 270px minmax(0, 1fr) !important;
                gap: 22px !important;
                align-items: start !important;
              }
            }
          `}</style>
        </Box>

        <Box className="mutiny-training-grid" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Dedicated Sub-Sidebar with All 4 Category Groups & 14 Sections */}
          <Paper
            p="md"
            radius="lg"
            style={{
              background: 'rgba(15, 17, 23, 0.96)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: 18,
              position: 'sticky',
              top: 80,
            }}
          >
            <Stack gap="md">
              {/* Overall Session Progress */}
              <Box
                p="sm"
                style={{
                  borderRadius: 12,
                  background: 'rgba(255, 104, 38, 0.08)',
                  border: '1px solid rgba(255, 104, 38, 0.25)',
                }}
              >
                <Group justify="space-between" mb={6}>
                  <Text size="xs" fw={700} c="white">
                    Trainer Checklist Progress
                  </Text>
                  <Text size="xs" fw={800} c="orange.3">
                    {progressPct}%
                  </Text>
                </Group>
                <Progress value={progressPct} color="orange" size="sm" radius="xl" />
                <Text size="11px" c="dimmed" mt={6}>
                  {totalCompleted} of {allChecklistIds.length} steps checked
                </Text>
              </Box>

              {/* Category Groups */}
              {TRAINING_GROUPS.map(group => {
                const items = SUB_NAV_ITEMS.filter(i => i.group === group.key);
                return (
                  <Box key={group.key}>
                    <Group justify="space-between" align="center" px={6} mb={6}>
                      <Text size="11px" fw={800} tt="uppercase" c="dimmed" style={{ letterSpacing: '0.6px' }}>
                        {group.label}
                      </Text>
                      <Text size="10px" c="dimmed" fw={600}>
                        {group.countLabel}
                      </Text>
                    </Group>

                    <Stack gap={4}>
                      {items.map(item => {
                        const isActive = activeId === item.id;
                        // Compute completion badge if it's a training section
                        const sec = TRAINING_SECTIONS.find(s => s.id === item.id);
                        let isSecDone = false;
                        if (sec) {
                          const secIds = [
                            ...sec.checklist.map(c => c.id),
                            ...(sec.subGroups ? sec.subGroups.flatMap(sg => sg.items.map(c => c.id)) : []),
                          ];
                          isSecDone = secIds.length > 0 && secIds.every(id => checkedIds[id]);
                        }

                        return (
                          <Box
                            key={item.id}
                            component="button"
                            type="button"
                            onClick={() => setActiveId(item.id)}
                            style={{
                              width: '100%',
                              textAlign: 'left',
                              cursor: 'pointer',
                              padding: '9px 12px',
                              borderRadius: 11,
                              transition: 'all 130ms ease',
                              background: isActive
                                ? 'linear-gradient(110deg, rgba(240, 68, 24, 0.22), rgba(255, 145, 45, 0.14))'
                                : 'transparent',
                              border: isActive
                                ? '1px solid rgba(255, 104, 38, 0.55)'
                                : '1px solid transparent',
                            }}
                          >
                            <Group justify="space-between" align="center" wrap="nowrap">
                              <Text
                                size="xs"
                                fw={isActive ? 800 : 600}
                                c={isActive ? 'white' : isSecDone ? 'teal.3' : 'gray.3'}
                                truncate
                              >
                                {item.shortLabel}
                              </Text>
                              <Badge
                                size="xs"
                                radius="xl"
                                variant={isActive ? 'filled' : 'light'}
                                color={isSecDone ? 'teal' : isActive ? 'orange' : 'gray'}
                              >
                                {isSecDone ? '✓' : item.badge}
                              </Badge>
                            </Group>
                          </Box>
                        );
                      })}
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          </Paper>

          {/* Right Content Pane */}
          <Box style={{ minWidth: 0 }}>
            {activeSection && (
              <SectionDetailView
                section={activeSection}
                checkedIds={checkedIds}
                onToggleCheck={toggleCheck}
                onCheckAllInSection={checkAllInSection}
              />
            )}

            {activeId === 'cheatsheet-scoring' && (
              <CheatSheetScoringView onSelectSheet={id => setActiveId(id)} />
            )}

            {activeCheatSheet && <InterviewCheatSheetView sheet={activeCheatSheet} />}

            {/* Bottom Previous / Next Navigation Bar */}
            <Paper
              p="md"
              mt="lg"
              radius="lg"
              style={{
                borderRadius: 16,
                background: 'rgba(18, 20, 26, 0.85)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
              }}
            >
              <Group justify="space-between" align="center">
                {prevEntry ? (
                  <Button
                    variant="default"
                    radius="xl"
                    size="sm"
                    leftSection={<LuArrowLeft size={15} />}
                    onClick={() => setActiveId(prevEntry.id)}
                  >
                    Previous: {prevEntry.shortLabel}
                  </Button>
                ) : (
                  <Box />
                )}

                {nextEntry ? (
                  <Button
                    variant="gradient"
                    gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
                    radius="xl"
                    size="sm"
                    rightSection={<LuArrowRight size={15} />}
                    onClick={() => setActiveId(nextEntry.id)}
                  >
                    Next: {nextEntry.shortLabel}
                  </Button>
                ) : (
                  <Badge color="teal" variant="light" size="lg" radius="xl">
                    End of Training Guide
                  </Badge>
                )}
              </Group>
            </Paper>
          </Box>
        </Box>
      </Stack>
    </Container>
  );
}
