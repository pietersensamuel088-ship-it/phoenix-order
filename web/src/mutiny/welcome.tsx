import React from 'react';
import {
  Avatar, Badge, Box, Button, Card, Container, Group, Paper, SimpleGrid, Stack, Text, ThemeIcon, Title,
} from '@mantine/core';
import {
  LuBookOpen, LuCalculator, LuChevronRight, LuGamepad2, LuGavel,
  LuScrollText, LuShieldAlert, LuShieldCheck, LuSparkles, LuTerminal, LuUserRound,
} from 'react-icons/lu';
import { MutinyMe } from './shared';
import { BRAND_GRADIENT } from '../theme';
import { Eyebrow } from '../components';

export function WelcomeTab({ me, onNavigate }: { me: MutinyMe; onNavigate: (slug: string) => void }) {
  const steamConnected = Boolean(me.steam?.steam_id64);

  return (
    <Container size="xl" py="lg">
      <Stack gap="xl">
        {/* Hero Greeting Card */}
        <Paper
          p={{ base: 'md', sm: 'xl' }}
          radius="md"
          style={{
            background: 'linear-gradient(135deg, rgba(30, 24, 25, 0.95), rgba(16, 17, 21, 0.95))',
            border: '1px solid rgba(255, 104, 38, 0.28)',
            boxShadow: '0 12px 36px rgba(0, 0, 0, 0.5), inset 0 1px rgba(255, 255, 255, 0.08)',
          }}
        >
          <Group justify="space-between" align="center" wrap="wrap" gap="md">
            <Group gap="md">
              <Avatar
                src={me.discord.avatar_url || null}
                alt={me.discord.display_name}
                size={70}
                radius="xl"
                style={{ border: '2px solid #ff6826', boxShadow: '0 0 16px rgba(255, 104, 38, 0.4)' }}
              />
              <Box>
                <Group gap="xs" mb={4}>
                  <Eyebrow>Mutiny Staff Member</Eyebrow>
                  <Badge color="green" variant="light" size="sm" leftSection={<LuShieldCheck />}>
                    Active Clearance
                  </Badge>
                </Group>
                <Title order={2} style={{ textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Welcome, {me.discord.display_name}
                </Title>
                <Text size="sm" c="dimmed">
                  {me.discord.username ? `@${me.discord.username}` : `Discord ID: ${me.discord.id}`} · {me.rank?.name || 'Staff Member'}
                </Text>
              </Box>
            </Group>

            <Group gap="sm">
              <Button
                variant="gradient"
                gradient={BRAND_GRADIENT}
                leftSection={<LuCalculator />}
                onClick={() => onNavigate('calculator')}
              >
                Punishment Calculator
              </Button>
              <Button
                variant="default"
                leftSection={<LuUserRound />}
                onClick={() => onNavigate('details')}
              >
                My Details
              </Button>
            </Group>
          </Group>
        </Paper>

        {/* Introduction & Mission Overview */}
        <Card p="xl" radius="md">
          <Stack gap="sm">
            <Group gap="xs">
              <ThemeIcon color="orange" variant="light" size="md">
                <LuSparkles />
              </ThemeIcon>
              <Eyebrow>About the Mutiny Staff Hub</Eyebrow>
            </Group>
            <Title order={3}>Your Dedicated Staff Operations Headquarters</Title>
            <Text c="dimmed" style={{ lineHeight: 1.7 }}>
              The <strong>Mutiny Staff Hub</strong> is built specifically for verified Mutiny staff members to assist you in executing your administrative duties with speed, precision, and consistency.
            </Text>
            <Text c="dimmed" style={{ lineHeight: 1.7 }}>
              Use the <strong>Punishment Calculator</strong> during sits to determine exact offence tiers, LTAP jail conversions, and <Text span ff="monospace">!warn</Text> commands, or search the full 8-section <strong>Server Rules Reference</strong> instantly.
            </Text>
          </Stack>
        </Card>

        {/* Feature & Pillar Grid */}
        <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md">
          <Card p="lg" radius="md" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <Box>
              <Group justify="space-between" mb="md">
                <ThemeIcon color="ember" variant="light" size="xl" radius="md">
                  <LuCalculator size={24} />
                </ThemeIcon>
                <Badge variant="filled" color="teal" size="xs">Live Module</Badge>
              </Group>
              <Text fw={700} size="lg" mb={4}>Punishment Calculator</Text>
              <Text size="sm" c="dimmed">
                Calculate the exact punishment based on active warnings, stack RDM/ARDM/RDA counts, convert LTAPs to jails, and copy <Text span ff="monospace">!warn</Text> commands.
              </Text>
            </Box>
            <Button
              mt="md"
              variant="gradient"
              gradient={BRAND_GRADIENT}
              size="xs"
              rightSection={<LuChevronRight />}
              onClick={() => onNavigate('calculator')}
              fullWidth
            >
              Open Calculator
            </Button>
          </Card>

          <Card p="lg" radius="md" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <Box>
              <Group justify="space-between" mb="md">
                <ThemeIcon color="orange" variant="light" size="xl" radius="md">
                  <LuScrollText size={24} />
                </ThemeIcon>
                <Badge variant="filled" color="teal" size="xs">Live Module</Badge>
              </Group>
              <Text fw={700} size="lg" mb={4}>Server Rules Reference</Text>
              <Text size="sm" c="dimmed">
                Complete searchable Mutiny Server Rules across all 8 sections, including Building, Roleplay, Purge, Job, and Custom Class rules.
              </Text>
            </Box>
            <Button
              mt="md"
              variant="default"
              size="xs"
              rightSection={<LuChevronRight />}
              onClick={() => onNavigate('rules')}
              fullWidth
            >
              Browse Server Rules
            </Button>
          </Card>

          <Card p="lg" radius="md" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <Box>
              <Group justify="space-between" mb="md">
                <ThemeIcon color="blue" variant="light" size="xl" radius="md">
                  <LuBookOpen size={24} />
                </ThemeIcon>
                <Badge variant="outline" color="orange" size="xs">Module In Staging</Badge>
              </Group>
              <Text fw={700} size="lg" mb={4}>Staff Handbook &amp; Commands</Text>
              <Text size="sm" c="dimmed">
                Operational standard operating procedures (SOP), in-game command syntax, ticket handling, and escalating reports.
              </Text>
            </Box>
            <Button
              mt="md"
              variant="subtle"
              color="gray"
              size="xs"
              rightSection={<LuChevronRight />}
              onClick={() => onNavigate('commands')}
              fullWidth
            >
              View Upcoming Modules
            </Button>
          </Card>
        </SimpleGrid>

        {/* Status & Next Steps */}
        <Card p="lg" radius="md">
          <Group justify="space-between" align="center" wrap="wrap" gap="md">
            <Group gap="md">
              <ThemeIcon color={steamConnected ? 'green' : 'yellow'} variant="light" size="lg" radius="xl">
                {steamConnected ? <LuShieldCheck size={20} /> : <LuGamepad2 size={20} />}
              </ThemeIcon>
              <Box>
                <Text fw={600}>
                  {steamConnected ? 'Steam Profile Synchronized' : 'Steam Account Pending Connection'}
                </Text>
                <Text size="xs" c="dimmed">
                  {steamConnected
                    ? `Linked SteamID64: ${me.steam?.steam_id64} (${me.steam?.persona_name || 'Profile verified'})`
                    : 'Connect your Steam account on the "My Details" page to ensure full in-game staff synchronization.'}
                </Text>
              </Box>
            </Group>
            <Button
              variant="default"
              size="sm"
              rightSection={<LuChevronRight />}
              onClick={() => onNavigate('details')}
            >
              Inspect Details
            </Button>
          </Group>
        </Card>
      </Stack>
    </Container>
  );
}
