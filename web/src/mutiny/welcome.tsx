import React from 'react';
import {
  Avatar, Badge, Box, Button, Card, Container, Group, Paper, SimpleGrid, Stack, Text, ThemeIcon, Title,
} from '@mantine/core';
import {
  LuBookOpen, LuCheckCircle2, LuChevronRight, LuGamepad2, LuGavel,
  LuShieldAlert, LuShieldCheck, LuSparkles, LuTerminal, LuUserRound,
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
                leftSection={<LuUserRound />}
                onClick={() => onNavigate('details')}
              >
                View My Details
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
              This central console will provide comprehensive access to <strong>server moderation commands</strong>, standardized <strong>punishment guidelines</strong>, step-by-step <strong>disciplinary protocols</strong>, and internal staff resources.
            </Text>
          </Stack>
        </Card>

        {/* Feature & Pillar Grid */}
        <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md">
          <Card p="lg" radius="md">
            <ThemeIcon color="ember" variant="light" size="xl" radius="md" mb="md">
              <LuTerminal size={24} />
            </ThemeIcon>
            <Text fw={700} size="lg" mb={4}>Server Commands</Text>
            <Text size="sm" c="dimmed">
              Quick-reference guide for DarkRP administration, player teleports, spectate bindings, and server command syntax.
            </Text>
            <Badge mt="md" variant="outline" color="orange" size="xs">Module In Staging</Badge>
          </Card>

          <Card p="lg" radius="md">
            <ThemeIcon color="red" variant="light" size="xl" radius="md" mb="md">
              <LuGavel size={24} />
            </ThemeIcon>
            <Text fw={700} size="lg" mb={4}>Punishment Guidelines</Text>
            <Text size="sm" c="dimmed">
              Clear, transparent offense scales covering RDM, FailRP, exploits, and verbal abuse to maintain fair disciplinary action.
            </Text>
            <Badge mt="md" variant="outline" color="orange" size="xs">Module In Staging</Badge>
          </Card>

          <Card p="lg" radius="md">
            <ThemeIcon color="blue" variant="light" size="xl" radius="md" mb="md">
              <LuBookOpen size={24} />
            </ThemeIcon>
            <Text fw={700} size="lg" mb={4}>Staff Handbook & Training</Text>
            <Text size="sm" c="dimmed">
              Operational standard operating procedures (SOP), handling tickets objectively, gathering evidence, and escalating reports.
            </Text>
            <Badge mt="md" variant="outline" color="orange" size="xs">Module In Staging</Badge>
          </Card>
        </SimpleGrid>

        {/* Status & Next Steps */}
        <Card p="lg" radius="md">
          <Group justify="space-between" align="center" wrap="wrap" gap="md">
            <Group gap="md">
              <ThemeIcon color={steamConnected ? 'green' : 'yellow'} variant="light" size="lg" radius="xl">
                {steamConnected ? <LuCheckCircle2 size={20} /> : <LuGamepad2 size={20} />}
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
