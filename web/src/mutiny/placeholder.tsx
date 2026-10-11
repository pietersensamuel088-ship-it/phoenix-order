import React from 'react';
import { Badge, Box, Button, Card, Container, Group, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { LuConstruction, LuArrowLeft } from 'react-icons/lu';
import { MutinyNavItem } from './shared';
import { Eyebrow } from '../components';

export function PlaceholderTab({ item, onReturnHome }: { item: MutinyNavItem; onReturnHome: () => void }) {
  return (
    <Container size="md" py="xl">
      <Card p="xl" radius="md" style={{ textAlign: 'center' }}>
        <Stack align="center" gap="md" py="lg">
          <ThemeIcon color="orange" variant="light" size={64} radius="xl">
            <LuConstruction size={32} />
          </ThemeIcon>

          <Box>
            <Group justify="center" gap="xs" mb={6}>
              <Eyebrow>Future Module</Eyebrow>
              <Badge color="orange" variant="light" size="sm">Coming Soon</Badge>
            </Group>
            <Title order={2}>{item.label}</Title>
            <Text c="dimmed" maw={480} mt={6}>
              {item.description || 'This section is structured for upcoming expansion and will be released in an upcoming update.'}
            </Text>
          </Box>

          <Card
            p="md"
            radius="sm"
            maw={480}
            w="100%"
            style={{
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px dashed rgba(255, 104, 38, 0.3)',
              textAlign: 'left',
            }}
          >
            <Text size="xs" fw={700} c="orange" tt="uppercase" mb={4}>Architecture Ready</Text>
            <Text size="xs" c="dimmed">
              The routing and authorization foundation for <strong>{item.label}</strong> is already configured in the Mutiny Staff Hub registry. Content can be plugged directly into this tab.
            </Text>
          </Card>

          <Button variant="default" leftSection={<LuArrowLeft />} onClick={onReturnHome} mt="sm">
            Back to Welcome Dashboard
          </Button>
        </Stack>
      </Card>
    </Container>
  );
}
