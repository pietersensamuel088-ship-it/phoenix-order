import { useMemo, useState } from 'react';
import { Badge, Box, Button, Checkbox, Code, CopyButton, Group, Paper, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core';
import { LuCheck, LuClipboardCheck, LuCopy, LuExternalLink, LuLightbulb, LuMonitor, LuSearch, LuShieldAlert } from 'react-icons/lu';
import { InterviewSheet, TrainingChecklistItem, TrainingSection } from './data/training-data';
import { logMutinyCommandCopy } from './shared';
import '../../styles/mutiny.css';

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
        <Group align="flex-start" wrap="nowrap" gap="sm" className="u-flex-1">
          <Checkbox
            checked={checked}
            onChange={() => {}}
            color="teal"
            radius="md"
            size="md"
            mt={2}
            styles={{ input: { cursor: 'pointer' } }}
          />
          <Box className="u-flex-1">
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
              <Text size="xs" c="dimmed" mt={4} className="u-line-height-1-5">
                {item.detail}
              </Text>
            )}
            {item.example && (
              <Box px="sm" py={6} mt={8} className="staff-training-example">
                <Text size="11px" fw={700} c="orange.3" mb={2}>
                  Example to tell / show trainee:
                </Text>
                <Text size="xs" c="gray.2" className="u-line-height-1-5">
                  &ldquo;{item.example}&rdquo;
                </Text>
              </Box>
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
                  onClick={() => {
                    copy();
                    logMutinyCommandCopy(item.copyText!, item.copyLabel || item.title, {
                      page: '/mutiny/training',
                    });
                  }}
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

export function SectionDetailView({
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
        className="staff-training-1"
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
              className="punishment-calculator-10"
            />
            <Box>
              <Text fw={700} size="sm" c="white">
                {section.alertBanner.title}
              </Text>
              <Text size="xs" c="gray.3" mt={2} className="u-line-height-1-5">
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
              className="staff-training-2"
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
                  className="u-flex-shrink-0"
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
          className="staff-training-3"
        >
          <Text fw={700} size="sm" c="orange.3" mb="sm">
            Quick Copy Binds &amp; Responses
          </Text>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="sm">
            {section.copySnippets.map(snip => (
              <Box
                key={snip.label}
                p="sm"
                className="staff-training-4"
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
                        onClick={() => {
                          copy();
                          logMutinyCommandCopy(snip.value, `Training Snippet (${snip.label})`, {
                            page: '/mutiny/training',
                          });
                        }}
                      >
                        {copied ? 'Copied!' : 'Copy'}
                      </Button>
                    )}
                  </CopyButton>
                </Group>
                <Code
                  block
                  className="staff-training-5"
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
        className="staff-training-6"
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
            className="staff-training-6"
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
          className="staff-training-7"
        >
          <Group gap="xs" mb="xs">
            <LuLightbulb size={18} color="#2dd4bf" />
            <Text fw={700} size="sm" c="teal.3">
              S-Mod Trainer Tips &amp; Best Practices
            </Text>
          </Group>
          <Stack gap={6}>
            {section.smodTips.map((tip, i) => (
              <Text key={i} size="xs" c="gray.3" className="u-line-height-1-55">
                • {tip}
              </Text>
            ))}
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}

export function InterviewCheatSheetView({ sheet }: { sheet: InterviewSheet }) {
  const [search, setSearch] = useState('');

  const groupedQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = sheet.questions.filter(
      item =>
        !q ||
        item.question.toLowerCase().includes(q) ||
        item.fullPoint.toLowerCase().includes(q) ||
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

  return (
    <Stack gap="lg">
      {/* Header + Search Bar */}
      <Paper
        p="xl"
        radius="lg"
        className="staff-training-8"
      >
        <Group justify="space-between" align="flex-end" wrap="wrap" gap="md">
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
                Quick Answer Reference
              </Badge>
            </Group>
            <Title order={2} fw={800} c="white">
              {sheet.title}
            </Title>
            <Text size="sm" c="dimmed" mt={2}>
              Quick reference answers for Interview #{sheet.number}.
            </Text>
          </Box>

          <Group gap="xs">
            <TextInput
              placeholder="Search cheat sheet..."
              leftSection={<LuSearch size={14} />}
              size="xs"
              radius="xl"
              value={search}
              onChange={e => setSearch(e.currentTarget.value)}
              w={240}
            />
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
        </Group>
      </Paper>

      {/* Clean Reference Topics & Answers Grouped by Category (No Points System) */}
      {groupedQuestions.map(([category, items]) => (
        <Paper
          key={category}
          p="xl"
          radius="lg"
          className="staff-training-9"
        >
          <Group justify="space-between" align="center" mb="md">
            <Text fw={800} size="md" c="white">
              {category}
            </Text>
            <Badge color="orange" variant="light" radius="xl">
              {items.length} Topics
            </Badge>
          </Group>

          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="sm">
            {items.map(q => (
              <Box
                key={q.id}
                p="md"
                className="staff-training-10"
              >
                <Text fw={800} size="sm" c="orange.3" mb={4}>
                  {q.question}
                </Text>
                <Text size="xs" c="gray.2" className="u-line-height-1-55">
                  {q.fullPoint}
                </Text>
              </Box>
            ))}
          </SimpleGrid>
        </Paper>
      ))}
    </Stack>
  );
}
