import React, { useMemo, useState } from 'react';
import {
  ActionIcon, Badge, Box, Button, Container, CopyButton,
  Group, Highlight, Paper, SimpleGrid, Stack, Text, TextInput, ThemeIcon,
  Title,
} from '@mantine/core';
import {
  LuCheck, LuCopy, LuMapPin, LuSearch, LuX,
} from 'react-icons/lu';
import {
  SERVER_RULE_SECTIONS,
  SERVER_RULES_META,
  ServerRuleItem,
} from './data/rules-data';

function RuleCard({ rule, query }: { rule: ServerRuleItem; query: string }) {
  const fullCitation = `Rule ${rule.number} (${rule.title}): ${rule.paragraphs.join(' ')}`;

  return (
    <Paper
      p="lg"
      style={{
        borderRadius: 16,
        background: 'rgba(255, 255, 255, 0.025)',
        border: '1px solid rgba(255, 255, 255, 0.07)',
      }}
    >
      <Stack gap="sm">
        <Group justify="space-between" align="center" wrap="nowrap">
          <Group gap="sm" align="center" wrap="wrap">
            <Badge
              color="orange"
              variant="filled"
              size="md"
              radius="xl"
              style={{ fontFamily: 'monospace', fontWeight: 800 }}
            >
              {rule.number}
            </Badge>
            <Title order={4} c="white">
              {query ? <Highlight highlight={query}>{rule.title}</Highlight> : rule.title}
            </Title>
          </Group>

          <CopyButton value={fullCitation} timeout={1500}>
            {({ copied, copy }) => (
              <Button
                size="compact-xs"
                radius="xl"
                variant="subtle"
                color={copied ? 'teal' : 'gray'}
                leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                onClick={copy}
              >
                {copied ? 'Copied' : 'Copy'}
              </Button>
            )}
          </CopyButton>
        </Group>

        <Stack gap="xs">
          {rule.paragraphs.map((p, idx) => (
            <Text
              key={idx}
              size="sm"
              c="gray.3"
              style={{ lineHeight: 1.7, whiteSpace: 'pre-line' }}
            >
              {query ? <Highlight highlight={query}>{p}</Highlight> : p}
            </Text>
          ))}
        </Stack>

        {rule.subsections && rule.subsections.length > 0 && (
          <Stack gap="xs" mt="xs">
            {rule.subsections.map(sub => (
              <Paper
                key={sub.number}
                p="md"
                style={{
                  borderRadius: 12,
                  background: 'rgba(255, 104, 38, 0.05)',
                  border: '1px solid rgba(255, 104, 38, 0.18)',
                }}
              >
                <Group gap="xs" mb={4}>
                  <Badge color="orange" variant="light" size="sm" radius="xl" style={{ fontFamily: 'monospace' }}>
                    {sub.number}
                  </Badge>
                  <Text fw={700} size="sm" c="white">
                    {query ? <Highlight highlight={query}>{sub.title}</Highlight> : sub.title}
                  </Text>
                </Group>

                <Stack gap={6}>
                  {sub.paragraphs.map((sp, sIdx) => (
                    <Text key={sIdx} size="sm" c="gray.3" style={{ lineHeight: 1.65 }}>
                      {query ? <Highlight highlight={query}>{sp}</Highlight> : sp}
                    </Text>
                  ))}
                </Stack>
              </Paper>
            ))}
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}

export function ServerRulesTab() {
  const [search, setSearch] = useState('');
  const [activeSection, setActiveSection] = useState<number | 'all'>('all');

  const query = search.trim();

  const filteredSections = useMemo(() => {
    const q = query.toLowerCase();

    return SERVER_RULE_SECTIONS
      .filter(sec => activeSection === 'all' || sec.sectionNumber === activeSection)
      .map(sec => {
        if (!q) return sec;

        const sectionMatches =
          sec.title.toLowerCase().includes(q) ||
          `section ${sec.sectionNumber}`.includes(q) ||
          (sec.description && sec.description.toLowerCase().includes(q));

        const matchingLocations = sec.locations?.filter(loc => loc.toLowerCase().includes(q));

        const matchingRules = sec.rules.filter(rule => {
          const ruleMatch =
            rule.number.toLowerCase().includes(q) ||
            rule.title.toLowerCase().includes(q) ||
            rule.paragraphs.some(p => p.toLowerCase().includes(q));
          const subMatch = rule.subsections?.some(
            sub =>
              sub.number.toLowerCase().includes(q) ||
              sub.title.toLowerCase().includes(q) ||
              sub.paragraphs.some(p => p.toLowerCase().includes(q))
          );
          return ruleMatch || subMatch;
        });

        if (sectionMatches && matchingRules.length === 0 && (!matchingLocations || matchingLocations.length === 0)) {
          return sec;
        }

        return {
          ...sec,
          rules: matchingRules,
          locations: matchingLocations,
        };
      })
      .filter(sec => sec.rules.length > 0 || (sec.locations && sec.locations.length > 0));
  }, [query, activeSection]);

  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        {/* Clean Minimal Rules Header + Search */}
        <Paper
          p="xl"
          style={{
            borderRadius: 18,
            background: 'rgba(20, 22, 28, 0.75)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
          }}
        >
          <Stack gap="md">
            <Group justify="space-between" align="center" wrap="wrap">
              <Box>
                <Title order={2} c="white">
                  Server Rules &amp; Guidelines
                </Title>
                <Text size="sm" c="dimmed" mt={4}>
                  {SERVER_RULES_META.intro}
                </Text>
              </Box>
              <Badge color="gray" variant="light" radius="xl">
                {SERVER_RULES_META.lastUpdated}
              </Badge>
            </Group>

            <TextInput
              placeholder="Search rule number or keyword (e.g. 2.1, megabase, keypad, fear rp)…"
              leftSection={<LuSearch size={16} />}
              rightSection={
                search ? (
                  <ActionIcon
                    size="xs"
                    variant="subtle"
                    color="gray"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                  >
                    <LuX size={14} />
                  </ActionIcon>
                ) : undefined
              }
              value={search}
              onChange={e => setSearch(e.currentTarget.value)}
              radius="xl"
              size="md"
            />

            <Group gap={8} wrap="wrap">
              <Button
                size="xs"
                radius="xl"
                variant={activeSection === 'all' ? 'filled' : 'default'}
                color={activeSection === 'all' ? 'ember' : 'gray'}
                onClick={() => setActiveSection('all')}
              >
                All Sections
              </Button>
              {SERVER_RULE_SECTIONS.map(sec => {
                const isActive = activeSection === sec.sectionNumber;
                return (
                  <Button
                    key={sec.sectionNumber}
                    size="xs"
                    radius="xl"
                    variant={isActive ? 'filled' : 'default'}
                    color={isActive ? 'ember' : 'gray'}
                    onClick={() => setActiveSection(sec.sectionNumber)}
                  >
                    {sec.sectionNumber}. {sec.title}
                  </Button>
                );
              })}
            </Group>
          </Stack>
        </Paper>

        {/* Sections Content */}
        {filteredSections.length === 0 ? (
          <Paper p="xl" ta="center" style={{ borderRadius: 18 }}>
            <Stack align="center" gap="xs">
              <Title order={4}>No matching rules found</Title>
              <Button
                size="xs"
                radius="xl"
                variant="default"
                onClick={() => {
                  setSearch('');
                  setActiveSection('all');
                }}
              >
                Reset Search
              </Button>
            </Stack>
          </Paper>
        ) : (
          <Stack gap="xl">
            {filteredSections.map(section => (
              <Paper
                key={section.sectionNumber}
                p="xl"
                style={{
                  borderRadius: 18,
                  background: 'rgba(20, 22, 28, 0.75)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                }}
              >
                <Stack gap="md">
                  <Group gap="sm" align="center">
                    <Badge
                      size="lg"
                      radius="xl"
                      variant="gradient"
                      gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
                    >
                      Section {section.sectionNumber}
                    </Badge>
                    <Title order={3} c="white">
                      {section.title}
                    </Title>
                  </Group>

                  {section.description && (
                    <Text size="sm" c="dimmed">
                      {section.description}
                    </Text>
                  )}

                  {section.rules.length > 0 && (
                    <Stack gap="md">
                      {section.rules.map(rule => (
                        <RuleCard key={rule.number} rule={rule} query={query} />
                      ))}
                    </Stack>
                  )}

                  {section.locations && section.locations.length > 0 && (
                    <SimpleGrid cols={{ base: 1, xs: 2, sm: 3, md: 5 }} spacing="sm">
                      {section.locations.map(loc => (
                        <Paper
                          key={loc}
                          p="md"
                          style={{
                            borderRadius: 14,
                            background: 'rgba(255, 104, 38, 0.07)',
                            border: '1px solid rgba(255, 104, 38, 0.25)',
                          }}
                        >
                          <Stack gap={6} align="center" ta="center">
                            <ThemeIcon color="orange" variant="light" size="md" radius="xl">
                              <LuMapPin size={16} />
                            </ThemeIcon>
                            <Text fw={700} size="sm" c="white">
                              {query ? <Highlight highlight={query}>{loc}</Highlight> : loc}
                            </Text>
                          </Stack>
                        </Paper>
                      ))}
                    </SimpleGrid>
                  )}
                </Stack>
              </Paper>
            ))}
          </Stack>
        )}
      </Stack>
    </Container>
  );
}
