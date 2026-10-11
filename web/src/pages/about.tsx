import React from 'react';
import { Anchor, Box, Container, Paper, Stack, Text, Title } from '@mantine/core';
import { PageHeader } from '../components/common/blocks';
import { linkHandler } from '../app/router';

export function GuideLink({ to, children }: { to: string; children: React.ReactNode }) {
  return <Anchor href={to} onClick={linkHandler(to)}>{children}</Anchor>;
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <Paper p="md" radius="md" component="section">
    <Title order={3} mb="xs">{title}</Title>
    {children}
  </Paper>;
}

export function Code({ children }: { children: React.ReactNode }) {
  return <Box component="pre" p="sm" m={0} style={{ overflowX: 'auto', borderRadius: 6, background: 'rgba(0,0,0,0.35)' }}><code>{children}</code></Box>;
}

/** Shared shell for About and the guides. */
export function InfoPage({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return <Box component="main" py="xl">
    <Container size="md">
      <PageHeader title={title} subtitle={subtitle} actions={<GuideLink to="/">Back to Phoenix Order</GuideLink>} />
      <Stack gap="md">{children}</Stack>
    </Container>
  </Box>;
}

export function AboutPage() {
  return <InfoPage title="About Phoenix Tray" subtitle="A small Windows app that sends your game events to this site.">
    <Section title="What it does">
      <Text size="sm">It reads your Garry's Mod <code>console.log</code>, keeps only the lines that match the site rules (payouts, turf, events, kills) and sends them to the server. Setup: <GuideLink to="/guide/console-log">GMod console logging</GuideLink>.</Text>
    </Section>
    <Section title="Why it is safe">
      <Text size="sm">No keyboard capture, no screenshots, no clipboard. It only reads the game console file and its only network traffic is to this site's API, using your token. See <GuideLink to="/guide/tray-file-loading">file loading and settings</GuideLink>.</Text>
    </Section>
    <Section title="Why antivirus may flag it">
      <Text size="sm">The exe is unsigned, starts with Windows, uses the network and deletes its own <code>state.json.tmp</code> file. Those traits look alike to some scanners. Windows may warn on first run.</Text>
    </Section>
    <Section title="Alternative: browser file picker">
      <Text size="sm">If the tray app isn't working, you can still use the <GuideLink to="/guide/browser-picker">browser file picker</GuideLink> to read your console.log manually on this site.</Text>
    </Section>
  </InfoPage>;
}
