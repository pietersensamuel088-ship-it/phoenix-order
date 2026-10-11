import React from 'react';
import {
  Avatar, Badge, Box, Button, Container, Group, Paper, SimpleGrid, Stack, Text, ThemeIcon, Title,
} from '@mantine/core';
import {
  LuCalculator, LuChevronRight, LuGamepad2,
  LuScrollText, LuShieldCheck, LuUserRound,
} from 'react-icons/lu';
import { MutinyMe } from './shared';
import { BRAND_GRADIENT } from '../../app/theme';
import '../../styles/mutiny.css';

export function WelcomeTab({ me, onNavigate }: { me: MutinyMe; onNavigate: (slug: string) => void }) {
  const steamConnected = Boolean(me.steam?.steam_id64);

  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        {/* Clean Rounded Greeting Card */}
        <Paper
          p={{ base: 'lg', sm: 'xl' }}
          className="welcome-1"
        >
          <Group justify="space-between" align="center" wrap="wrap" gap="md">
            <Group gap="md">
              <Avatar
                src={me.discord.avatar_url || null}
                alt={me.discord.display_name}
                size={68}
                radius="xl"
                className="u-border-2px-solid-ff6826"
              />
              <Box>
                <Badge color="green" variant="light" size="sm" radius="xl" mb={6}>
                  Mutiny Staff
                </Badge>
                <Title order={2} c="white">
                  Welcome, {me.discord.display_name}
                </Title>
                <Text size="sm" c="dimmed">
                  {me.rank?.name || 'Staff Member'}
                </Text>
              </Box>
            </Group>

            <Button
              variant="gradient"
              gradient={BRAND_GRADIENT}
              radius="xl"
              size="md"
              leftSection={<LuCalculator size={18} />}
              onClick={() => onNavigate('calculator')}
            >
              Open Punishment Calculator
            </Button>
          </Group>
        </Paper>

        {/* 3 Clean Action Cards */}
        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="lg">
          <Paper
            p="xl"
            className="welcome-2"
          >
            <Box>
              <ThemeIcon color="ember" variant="light" size={46} radius="lg" mb="md">
                <LuCalculator size={22} />
              </ThemeIcon>
              <Text fw={700} size="lg" c="white" mb={6}>
                Punishment Calculator
              </Text>
              <Text size="sm" c="dimmed">
                Get the exact punishment, stack RDM/ARDM/RDA, convert LTAPs to jails, and copy the !warn command.
              </Text>
            </Box>
            <Button
              mt="lg"
              radius="xl"
              variant="gradient"
              gradient={BRAND_GRADIENT}
              rightSection={<LuChevronRight size={16} />}
              onClick={() => onNavigate('calculator')}
              fullWidth
            >
              Open Calculator
            </Button>
          </Paper>

          <Paper
            p="xl"
            className="welcome-2"
          >
            <Box>
              <ThemeIcon color="orange" variant="light" size={46} radius="lg" mb="md">
                <LuScrollText size={22} />
              </ThemeIcon>
              <Text fw={700} size="lg" c="white" mb={6}>
                Server Rules
              </Text>
              <Text size="sm" c="dimmed">
                Search all 8 sections of the official Mutiny Server Rules and copy rule citations in one click.
              </Text>
            </Box>
            <Button
              mt="lg"
              radius="xl"
              variant="default"
              rightSection={<LuChevronRight size={16} />}
              onClick={() => onNavigate('rules')}
              fullWidth
            >
              View Rules
            </Button>
          </Paper>

          <Paper
            p="xl"
            className="welcome-2"
          >
            <Box>
              <ThemeIcon color={steamConnected ? 'teal' : 'yellow'} variant="light" size={46} radius="lg" mb="md">
                {steamConnected ? <LuShieldCheck size={22} /> : <LuGamepad2 size={22} />}
              </ThemeIcon>
              <Text fw={700} size="lg" c="white" mb={6}>
                My Details
              </Text>
              <Text size="sm" c="dimmed">
                {steamConnected
                  ? `Steam linked (${me.steam?.persona_name || me.steam?.steam_id64}). View your Discord & Steam profile.`
                  : 'Connect your Steam account and inspect your verified Discord staff details.'}
              </Text>
            </Box>
            <Button
              mt="lg"
              radius="xl"
              variant="default"
              rightSection={<LuChevronRight size={16} />}
              onClick={() => onNavigate('details')}
              fullWidth
            >
              My Profile
            </Button>
          </Paper>
        </SimpleGrid>
      </Stack>
    </Container>
  );
}
