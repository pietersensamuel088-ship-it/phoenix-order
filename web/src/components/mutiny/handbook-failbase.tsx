import { Badge, Box, Group, Paper, SimpleGrid, Stack, Text } from '@mantine/core';
import { LuShieldAlert } from 'react-icons/lu';
import '../../styles/mutiny.css';
import { FAILBASE_CATEGORIES, WHITELISTED_BUILD_AREAS } from './data/handbook-data';

/** Fail-base and raid quick-check guide (third tab of the staff handbook). */
export function FailbaseGuide() {
  return (
    <Stack gap="lg">
      <Paper
        p="lg"
        radius="lg"
        className="staff-handbook-20"
      >
        <Group gap="sm" align="flex-start" wrap="nowrap">
          <LuShieldAlert size={20} color="#fb923c" className="punishment-calculator-10" />
          <Box>
            <Text fw={700} size="sm" c="white">
              Always Equip the Admin Keypad Tool First When Inspecting a Base
            </Text>
            <Text size="xs" c="gray.3" mt={2}>
              Note: Even if a player claims a Senior Admin &ldquo;approved&rdquo; their base, an illegal fail-base is still invalid and must be fixed.
            </Text>
          </Box>
        </Group>
      </Paper>

      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
        {FAILBASE_CATEGORIES.map(cat => (
          <Paper
            key={cat.title}
            p="xl"
            radius="lg"
            className="staff-handbook-13"
          >
            <Group justify="space-between" align="center" mb="md">
              <Text fw={800} size="md" c="white">
                {cat.title}
              </Text>
              <Badge color={cat.color} variant="light" radius="xl">
                {cat.badge}
              </Badge>
            </Group>

            <Stack gap="xs">
              {cat.rules.map(r => (
                <Box
                  key={r.label}
                  p="sm"
                  className="staff-handbook-21"
                >
                  <Text fw={700} size="xs" c="white">
                    {r.label}
                  </Text>
                  <Text size="xs" c="dimmed" mt={2} className="u-line-height-1-5">
                    {r.detail}
                  </Text>
                </Box>
              ))}
            </Stack>
          </Paper>
        ))}
      </SimpleGrid>

      {/* Whitelisted Free-Build Areas */}
      <Paper
        p="xl"
        radius="lg"
        className="staff-handbook-13"
      >
        <Group justify="space-between" align="center" mb="md">
          <Box>
            <Text fw={800} size="md" c="white">
              Whitelisted Free-Build Locations (5 Exceptions)
            </Text>
            <Text size="xs" c="dimmed">
              Spawn and non-whitelisted tunnels are strictly off-limits for building. Only these 5 areas permit free-building:
            </Text>
          </Box>
          <Badge color="teal" variant="light" radius="xl">
            5 Whitelisted Zones
          </Badge>
        </Group>

        <SimpleGrid cols={{ base: 1, sm: 2, md: 5 }} spacing="sm">
          {WHITELISTED_BUILD_AREAS.map(area => (
            <Box
              key={area.title}
              p="md"
              className="staff-handbook-22"
            >
              <Text fw={700} size="xs" c="teal.2">
                {area.title}
              </Text>
              <Text size="11px" c="dimmed" mt={4}>
                {area.note}
              </Text>
            </Box>
          ))}
        </SimpleGrid>
      </Paper>
    </Stack>
  );
}
