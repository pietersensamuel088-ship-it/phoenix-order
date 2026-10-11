import React, { useMemo, useState } from 'react';
import {
  ActionIcon, Badge, Box, Button, Card, Container, CopyButton, Divider,
  Group, Highlight, Paper, SimpleGrid, Stack, Text, TextInput, ThemeIcon,
  Title, Tooltip,
} from '@mantine/core';
import {
  LuBookOpen, LuCheck, LuCopy, LuMapPin, LuSearch, LuShieldCheck, LuX,
} from 'react-icons/lu';
import { Eyebrow } from '../components';
import {
  SERVER_RULE_SECTIONS,
  SERVER_RULES_META,
  ServerRuleItem,
  ServerRuleSection,
} from './rules-data';

function RuleCard({ rule, query }: { rule: ServerRuleItem; query: string }) {
  const fullCitation = `Rule ${rule.number} (${rule.title}): ${rule.paragraphs.join(' ')}`;

  return (
    <Paper
      p="md"
      radius="md"
      style={{
        background: 'rgba(255, 255, 255, 0.02)',
        border: '1px solid rgba(255, 255, 255, 0.07)',
      }}
    >
      <Stack gap="xs">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <Group gap="sm" align="center" wrap="wrap">
            <Badge
              color="orange"
              variant="filled"
              size="md"
              radius="sm"
              style={{ fontFamily: 'monospace', fontWeight: 800, letterSpacing: '0.5px' }}
            >
              {rule.number}
            </Badge>
            <Title order={4} style={{ letterSpacing: '0.3px' }}>
              {query ? <Highlight highlight={query}>{rule.title}</Highlight> : rule.title}
            </Title>
          </Group>

          <Group gap={6} wrap="nowrap">
            <CopyButton value={`Rule ${rule.number} - ${rule.title}`} timeout={1600}>
              {({ copied, copy }) => (
                <Tooltip label={copied ? 'Copied rule number!' : `Copy "Rule ${rule.number} - ${rule.title}"`}>
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    color={copied ? 'teal' : 'gray'}
                    leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                    onClick={copy}
                  >
                    {copied ? 'Copied' : `Cite ${rule.number}`}
                  </Button>
                </Tooltip>
              )}
            </CopyButton>

            <CopyButton value={fullCitation} timeout={1600}>
              {({ copied, copy }) => (
                <Tooltip label={copied ? 'Copied full text!' : 'Copy full rule text'}>
                  <ActionIcon
                    size="sm"
                    variant="default"
                    color={copied ? 'teal' : 'gray'}
                    onClick={copy}
                    aria-label={`Copy full text of rule ${rule.number}`}
                  >
                    {copied ? <LuCheck size={13} /> : <LuCopy size={13} />}
                  </ActionIcon>
                </Tooltip>
              )}
            </CopyButton>
          </Group>
        </Group>

        <Stack gap="xs" mt={4}>
          {rule.paragraphs.map((p, idx) => (
            <Text
              key={idx}
              size="sm"
              c="gray.3"
              style={{ lineHeight: 1.68, whiteSpace: 'pre-line' }}
            >
              {query ? <Highlight highlight={query}>{p}</Highlight> : p}
            </Text>
          ))}
        </Stack>

        {/* Subsections (e.g. 2.6.1, 2.7.1, 3.2.1, 3.16.1, 6.3.1) */}
        {rule.subsections && rule.subsections.length > 0 && (
          <Stack gap="xs" mt="xs" pl={{ base: 'xs', sm: 'md' }} style={{ borderLeft: '2px solid rgba(255, 104, 38, 0.4)' }}>
            {rule.subsections.map(sub => {
              const subCitation = `Rule ${sub.number}${sub.title ? ` (${sub.title})` : ''}: ${sub.paragraphs.join(' ')}`;
              return (
                <Paper
                  key={sub.number}
                  p="sm"
                  radius="sm"
                  style={{
                    background: 'rgba(255, 104, 38, 0.04)',
                    border: '1px solid rgba(255, 104, 38, 0.16)',
                  }}
                >
                  <Group justify="space-between" align="center" mb={4}>
                    <Group gap="xs">
                      <Badge color="orange" variant="light" size="sm" style={{ fontFamily: 'monospace' }}>
                        {sub.number}
                      </Badge>
                      <Text fw={700} size="sm" c="white">
                        {query ? <Highlight highlight={query}>{sub.title}</Highlight> : sub.title}
                      </Text>
                    </Group>

                    <CopyButton value={subCitation} timeout={1500}>
                      {({ copied, copy }) => (
                        <Button
                          size="compact-xs"
                          variant="subtle"
                          color={copied ? 'teal' : 'orange'}
                          leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                          onClick={copy}
                        >
                          {copied ? 'Copied' : `Copy ${sub.number}`}
                        </Button>
                      )}
                    </CopyButton>
                  </Group>

                  <Stack gap={6}>
                    {sub.paragraphs.map((sp, sIdx) => (
                      <Text key={sIdx} size="sm" c="gray.3" style={{ lineHeight: 1.65 }}>
                        {query ? <Highlight highlight={query}>{sp}</Highlight> : sp}
                      </Text>
                    ))}
                  </Stack>
                </Paper>
              );
            })}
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
    <Container size="xl" py="md">
      <Stack gap="lg">
        {/* Top Rules Header Banner */}
        <Paper
          p={{ base: 'md', sm: 'lg' }}
          radius="md"
          style={{
            background: 'linear-gradient(135deg, rgba(28, 20, 18, 0.96) 0%, rgba(13, 14, 18, 0.98) 100%)',
            border: '1px solid rgba(255, 104, 38, 0.32)',
            boxShadow: '0 14px 40px rgba(0, 0, 0, 0.55)',
          }}
        >
          <Stack gap="md">
            <Group justify="space-between" align="flex-start" wrap="wrap" gap="md">
              <Box maw={760}>
                <Group gap="xs" mb={4}>
                  <ThemeIcon color="ember" variant="light" size="sm" radius="xl">
                    <LuBookOpen size={14} />
                  </ThemeIcon>
                  <Eyebrow>Official Server Codex</Eyebrow>
                  <Badge color="orange" variant="light" size="xs">
                    {SERVER_RULES_META.summary}
                  </Badge>
                </Group>
                <Title order={2} tt="uppercase" style={{ letterSpacing: '0.8px' }}>
                  Rules &amp; Guidelines
                </Title>
                <Text size="sm" c="dimmed" mt={4} style={{ lineHeight: 1.6 }}>
                  {SERVER_RULES_META.intro}
                </Text>
              </Box>

              <Badge color="gray" variant="outline" size="sm">
                {SERVER_RULES_META.lastUpdated}
              </Badge>
            </Group>

            {/* Search & Section Filter Bar */}
            <Group gap="sm" align="center" wrap="wrap">
              <TextInput
                style={{ flex: 1, minWidth: 260 }}
                placeholder="Search by rule number (e.g. 2.1, 3.16, 4.14), keyword (megabase, keypad, fear rp, lockdown)…"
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
              />
            </Group>

            {/* Quick Section Pills */}
            <Group gap={6} wrap="wrap">
              <Button
                size="compact-xs"
                variant={activeSection === 'all' ? 'filled' : 'default'}
                color={activeSection === 'all' ? 'ember' : 'gray'}
                onClick={() => setActiveSection('all')}
              >
                All 8 Sections
              </Button>
              {SERVER_RULE_SECTIONS.map(sec => {
                const isActive = activeSection === sec.sectionNumber;
                return (
                  <Button
                    key={sec.sectionNumber}
                    size="compact-xs"
                    variant={isActive ? 'filled' : 'default'}
                    color={isActive ? 'ember' : 'gray'}
                    onClick={() => setActiveSection(sec.sectionNumber)}
                  >
                    §{sec.sectionNumber} {sec.title}
                  </Button>
                );
              })}
            </Group>
          </Stack>
        </Paper>

        {/* Sections Content */}
        {filteredSections.length === 0 ? (
          <Card p="xl" radius="md" ta="center">
            <Stack align="center" gap="xs">
              <Title order={4}>No matching rules found</Title>
              <Text size="sm" c="dimmed">
                No rules matched &ldquo;{search}&rdquo;. Try clearing your search or selecting &ldquo;All 8 Sections&rdquo;.
              </Text>
              <Button
                size="xs"
                variant="default"
                onClick={() => {
                  setSearch('');
                  setActiveSection('all');
                }}
              >
                Reset Filters
              </Button>
            </Stack>
          </Card>
        ) : (
          <Stack gap="xl">
            {filteredSections.map(section => (
              <Card key={section.sectionNumber} p={{ base: 'md', sm: 'lg' }} radius="md">
                <Stack gap="md">
                  {/* Section Title Header */}
                  <Group justify="space-between" align="center" wrap="wrap">
                    <Group gap="sm" align="center">
                      <Badge
                        size="lg"
                        radius="sm"
                        variant="gradient"
                        gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
                      >
                        Section {section.sectionNumber}
                      </Badge>
                      <Title order={3} tt="uppercase" style={{ letterSpacing: '0.6px' }}>
                        {section.title}
                      </Title>
                    </Group>

                    <Badge color="gray" variant="light" size="xs">
                      {section.locations
                        ? `${section.locations.length} Whitelisted Areas`
                        : `${section.rules.length} Rules`}
                    </Badge>
                  </Group>

                  {section.description && (
                    <Text size="sm" c="dimmed" style={{ lineHeight: 1.6 }}>
                      {section.description}
                    </Text>
                  )}

                  <Divider color="rgba(255, 255, 255, 0.07)" />

                  {/* Standard Rules List */}
                  {section.rules.length > 0 && (
                    <Stack gap="sm">
                      {section.rules.map(rule => (
                        <RuleCard key={rule.number} rule={rule} query={query} />
                      ))}
                    </Stack>
                  )}

                  {/* Section 8 Whitelisted Free-build Locations Single Cards */}
                  {section.locations && section.locations.length > 0 && (
                    <SimpleGrid cols={{ base: 1, xs: 2, sm: 3, md: 5 }} spacing="sm">
                      {section.locations.map(loc => (
                        <Paper
                          key={loc}
                          p="md"
                          radius="md"
                          style={{
                            background: 'linear-gradient(135deg, rgba(255, 104, 38, 0.1), rgba(255, 255, 255, 0.02))',
                            border: '1px solid rgba(255, 104, 38, 0.28)',
                          }}
                        >
                          <Stack gap="xs" align="center" ta="center">
                            <ThemeIcon color="orange" variant="light" size="lg" radius="xl">
                              <LuMapPin size={18} />
                            </ThemeIcon>
                            <Text fw={700} size="sm" c="white">
                              {query ? <Highlight highlight={query}>{loc}</Highlight> : loc}
                            </Text>
                            <Badge color="teal" variant="light" size="xs">
                              Whitelisted Free-build
                            </Badge>
                          </Stack>
                        </Paper>
                      ))}
                    </SimpleGrid>
                  )}
                </Stack>
              </Card>
            ))}
          </Stack>
        )}
      </Stack>
    </Container>
  );
}
