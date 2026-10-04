import React, { useEffect, useRef, useState } from 'react';
import {
  Anchor, Avatar, Box, Burger, Button, Card, Container, Drawer, Group, SimpleGrid, Stack, Text, Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { api, Row } from '../api';
import { BRAND_GRADIENT } from '../theme';
import { Eyebrow } from '../components';
import { startDiscordLogin } from './session';
import classes from './public.module.css';

const PHOENIX_PATH =
  'M80 145c-9-24-8-42 0-60 8 18 9 36 0 60Zm0-60C54 71 38 53 30 25c24 9 41 22 50 43C89 47 106 34 130 25c-8 28-24 46-50 60';
const PHOENIX_WINGS =
  'Zm-4-7C53 54 41 43 22 42c9 24 25 39 54 45m8-9c23-17 35-28 54-29-9 24-25 39-54 45M68 105c-14-5-25-4-39 4 14 4 25 12 37 24m26-28c14-5 25-4 39 4-14 4-25 12-37 24';

/** The stroked phoenix mark; `full` adds the inner feathers used in the hero. */
function PhoenixMark({ className, full = false }: { className?: string; full?: boolean }) {
  return (
    <svg className={className} viewBox="0 0 160 160" aria-hidden="true">
      <path
        d={full ? PHOENIX_PATH + PHOENIX_WINGS : PHOENIX_PATH}
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** "PHOENIX ORDER" wordmark linking home. Also used by the standalone wheel page. */
export function Brand({ className }: { className?: string }) {
  return (
    <Anchor href="/" className={className ? `${classes.brand} ${className}` : classes.brand} underline="never">
      PHOENIX <i>ORDER</i>
    </Anchor>
  );
}

/** Sticky top bar for the public pages; `links` (collapsed into a drawer on mobile). */
export function PublicNav({ links, actions }: { links?: { href: string; label: string }[]; actions?: React.ReactNode }) {
  const [opened, { toggle, close }] = useDisclosure(false);
  const hasMenu = !!links?.length || !!actions;
  return (
    <Box component="nav" aria-label="Main" className={classes.nav}>
      <Container size="xl" w="100%">
        <Group justify="space-between" wrap="nowrap">
          <Brand />
          <Group gap="lg" visibleFrom="sm" wrap="nowrap">
            {links?.map(link => (
              <Anchor key={link.href} href={link.href} className={classes.navLink} underline="never">
                {link.label}
              </Anchor>
            ))}
            {actions}
          </Group>
          {hasMenu && (
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Toggle navigation" />
          )}
        </Group>
      </Container>
      {hasMenu && (
        <Drawer opened={opened} onClose={close} position="right" size="80%" hiddenFrom="sm" title={<Brand />}>
          <Stack gap="lg" mt="md">
            {links?.map(link => (
              <Anchor key={link.href} href={link.href} className={classes.drawerLink} underline="never" onClick={close}>
                {link.label}
              </Anchor>
            ))}
            {actions && <Box mt="md">{actions}</Box>}
          </Stack>
        </Drawer>
      )}
    </Box>
  );
}

export function LoginButtons() {
  return (
    <Group gap="sm" wrap="wrap">
      <Button variant="gradient" gradient={BRAND_GRADIENT} className={classes.glowButton} onClick={startDiscordLogin}>
        Staff Login
      </Button>
      <Button variant="default" onClick={startDiscordLogin}>
        Member Login
      </Button>
    </Group>
  );
}

export function PortalLinks({ session }: { session: Row }) {
  return (
    <Group gap="sm" wrap="wrap">
      {session.is_staff && (
        <Button component="a" href="/command-center" variant="gradient" gradient={BRAND_GRADIENT} className={classes.glowButton}>
          Staff Command Center
        </Button>
      )}
      <Button
        component="a"
        href="/member"
        variant={session.is_staff ? 'default' : 'gradient'}
        gradient={BRAND_GRADIENT}
        className={session.is_staff ? undefined : classes.glowButton}
      >
        {session.is_staff ? 'Member Panel' : 'Enter Member Panel →'}
      </Button>
    </Group>
  );
}

/** Fades in every [data-reveal] element under the returned ref once it scrolls into view. */
function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const targets = root.querySelectorAll<HTMLElement>('[data-reveal]');
    if (typeof IntersectionObserver === 'undefined') {
      targets.forEach(el => el.setAttribute('data-visible', ''));
      return;
    }
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.setAttribute('data-visible', '');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12 });
    targets.forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  return ref;
}

const NAV_LINKS = [
  { href: '#about', label: 'About' },
  { href: '#rules', label: 'Rules' },
  { href: '#members', label: 'Members' },
];

export function PublicPage() {
  const [members, setMembers] = useState<Row[]>([]);
  const [session, setSession] = useState<Row>();
  const pageRef = useReveal<HTMLElement>();

  useEffect(() => {
    api('/public/members').then(setMembers).catch(() => {});
    api('/auth/session').then(setSession).catch(() => {});
  }, []);

  const portal = session?.logged_in ? <PortalLinks session={session} /> : <LoginButtons />;

  return (
    <Box component="main" className={classes.page} ref={pageRef}>
      <PublicNav links={NAV_LINKS} actions={portal} />

      <Box component="section" className={classes.hero}>
        <div className={classes.aura} />
        <img src="https://i.imgur.com/1XtgZmS.jpeg" alt="" className={classes.logo} />
        <PhoenixMark className={classes.mark} full />
        <Container size="xl" className={classes.heroContent}>
          <Box className={classes.riseIn}>
            <Eyebrow>The Phoenix Order</Eyebrow>
          </Box>
          <Title order={1} className={classes.heroTitle}>
            Rise. Rebuild.
            <br />
            <em>Rule the streets.</em>
          </Title>
          <Text className={`${classes.lead} ${classes.riseIn}`} mb="xl">
            A disciplined force forged through loyalty, respect, and decisive action.
          </Text>
          <Box className={classes.riseIn}>{portal}</Box>
        </Container>
      </Box>

      <Box component="section" id="about" className={classes.section} data-reveal>
        <Container size="xl">
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={{ base: 'md', sm: 60 }}>
            <div>
              <Eyebrow>Our standard</Eyebrow>
              <Title order={2} className={classes.sectionTitle} mt={6}>Built to endure.</Title>
            </div>
            <Text className={classes.body}>
              We are a focused community with a clear chain of command. Every member earns their place;
              every action is accountable.
            </Text>
          </SimpleGrid>
        </Container>
      </Box>

      <Box component="section" id="rules" className={classes.section} data-reveal>
        <Container size="xl">
          <Title order={2} className={classes.sectionTitle}>Code of conduct</Title>
          <ol className={classes.rules}>
            <li>Respect the Order and its chain of command.</li>
            <li>Protect operational information and fellow members.</li>
            <li>Represent Phoenix Order with discipline.</li>
          </ol>
        </Container>
      </Box>

      <Box component="section" id="members" className={classes.section} data-reveal>
        <Container size="xl">
          <Eyebrow>Roster</Eyebrow>
          <Title order={2} className={classes.sectionTitle} mt={6} mb="lg">Active members</Title>
          <SimpleGrid cols={{ base: 1, xs: 2, sm: 3, lg: 5 }} spacing="sm">
            {members.map(m => (
              <Card key={m.discord_id} className={classes.member} p="md">
                <Group gap="sm" wrap="nowrap">
                  <Avatar src={m.avatar_url || null} alt={m.display_name} radius="xl" size={44} />
                  <Box miw={0}>
                    <Text fw={600} truncate>{m.display_name}</Text>
                    <Text size="xs" c="dimmed" truncate>Discord ID · {m.discord_id}</Text>
                  </Box>
                </Group>
              </Card>
            ))}
          </SimpleGrid>
        </Container>
      </Box>

      <Container size="xl" component="footer" className={classes.footer}>
        © Phoenix Order · Discord-powered management platform
      </Container>
    </Box>
  );
}

export function NotFound() {
  return (
    <Box component="main" className={`${classes.page} ${classes.notFound}`}>
      <Container size="xl" w="100%">
        <Brand className={classes.notFoundBrand} />
        <div className={classes.notFoundArt} aria-hidden="true">
          <span>404</span>
          <PhoenixMark />
        </div>
        <Box mt="xl">
          <Eyebrow>Off course, not lost</Eyebrow>
        </Box>
        <Title order={1} className={classes.notFoundTitle}>
          This page has
          <br />
          <em>burned away.</em>
        </Title>
        <Text className={classes.notFoundText} mb="xl">
          The address may have changed or the page may no longer exist.
        </Text>
        <Button component="a" href="/" variant="gradient" gradient={BRAND_GRADIENT} className={classes.glowButton}>
          Return to Phoenix Order
        </Button>
      </Container>
    </Box>
  );
}
