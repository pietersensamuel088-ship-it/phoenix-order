import React, { useEffect, useRef, useState } from 'react';
import {
  Anchor, Avatar, Badge, Box, Burger, Button, Card, Container, Drawer, Group, SimpleGrid, Stack, Text, Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { api, Row } from '../lib/api';
import { BRAND_GRADIENT } from '../app/theme';
import { Eyebrow } from '../components/common/blocks';
import { startDiscordLogin } from '../lib/session';
import { LuShieldCheck, LuDatabase } from 'react-icons/lu';
import classes from '../styles/public.module.css';

export function checkIsOwner(session?: Row): boolean {
  if (!session?.logged_in) return false;
  const did = String(session.discord_id || '');
  const uname = String(session.username || '').toLowerCase();
  const dname = String(session.display_name || '').toLowerCase();
  return Boolean(
    session.is_owner ||
    did === '1162838607220965377' ||
    uname === 'ttvrecord_00022' ||
    dname === 'ttvrecord_00022' ||
    dname === 'ttvrecod' ||
    uname === 'ttvrecod'
  );
}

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

/** Official Discord SVG icon */
function DiscordIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="u-flex-shrink-0">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.929 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

/** "PHOENIX ORDER" wordmark linking home. */
export function Brand({ className }: { className?: string }) {
  return (
    <Anchor href="/" className={className ? `${classes.brand} ${className}` : classes.brand} underline="never">
      PHOENIX <i>ORDER</i>
    </Anchor>
  );
}

/** Slideshow backgrounds: Gang photo and Phoenix emblem */
const HERO_SLIDES = [
  {
    url: 'https://i.imgur.com/hsBe11Y.png',
    title: 'Phoenix Order Brotherhood',
  },
  {
    url: 'https://i.imgur.com/1XtgZmS.jpeg',
    title: 'Order Emblem',
  },
];

/** Background slideshow with smooth crossfading transitions and indicators */
function HeroBackground({ activeIndex, onSelect }: { activeIndex: number; onSelect: (idx: number) => void }) {
  useEffect(() => {
    // Preload all slides in background
    HERO_SLIDES.forEach(slide => {
      const img = new Image();
      img.src = slide.url;
    });
  }, []);

  return (
    <div className={classes.slideshowWrapper} aria-hidden="true">
      {HERO_SLIDES.map((slide, idx) => (
        <div
          key={slide.url}
          className={`${classes.slide} ${idx === activeIndex ? classes.slideActive : ''}`}
          style={{ backgroundImage: `url(${slide.url})` }}
        />
      ))}
      <div className={classes.slideVignette} />
      <div className={classes.slideControls}>
        {HERO_SLIDES.map((slide, idx) => (
          <button
            key={slide.url}
            type="button"
            className={`${classes.slideDot} ${idx === activeIndex ? classes.slideDotActive : ''}`}
            onClick={() => onSelect(idx)}
            aria-label={`Switch background to ${slide.title}`}
          />
        ))}
      </div>
    </div>
  );
}

/** Sticky top bar for the public pages */
function PublicNav({ links, actions }: { links?: { href: string; label: string }[]; actions?: React.ReactNode }) {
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

/** Unified hero authentication & member card */
function HeroAuthCard({ session }: { session?: Row }) {
  if (session?.logged_in) {
    const isOwner = checkIsOwner(session);
    return (
      <Card className={classes.authCard} p="xl">
        <Stack gap="md">
          <Group justify="space-between" align="center">
            <Eyebrow>Authenticated</Eyebrow>
            <Badge color="green" variant="light" size="sm">Connected</Badge>
          </Group>

          <Group gap="md" wrap="nowrap">
            <Avatar
              src={session.avatar_url || null}
              alt={session.display_name}
              radius="xl"
              size={52}
              className={classes.authAvatar}
            />
            <Box miw={0} className="u-flex-1">
              <Text fw={700} size="md" truncate>{session.display_name}</Text>
              <Group gap={6} mt={2}>
                {isOwner && (
                  <Badge color="violet" size="xs" variant="filled">Owner</Badge>
                )}
                {session.is_mutiny_staff && (
                  <Badge color="red" size="xs" variant="filled">Mutiny Staff</Badge>
                )}
                {session.is_staff && (
                  <Badge color="orange" size="xs" variant="filled">Staff</Badge>
                )}
                <Badge color="gray" size="xs" variant="light">Member</Badge>
                {session.username && (
                  <Text size="xs" c="dimmed" truncate>@{session.username}</Text>
                )}
              </Group>
            </Box>
          </Group>

          <Stack gap="xs" mt="xs">
            {(isOwner || session.can_player_db) && (
              <Button
                component="a"
                href="/command-center/player-database"
                variant="gradient"
                gradient={{ from: '#7048e8', to: '#be4bdb' }}
                className={classes.glowButton}
                leftSection={<LuDatabase size={18} />}
                fullWidth
              >
                In-Game Player Database {isOwner ? '(Owner)' : ''} →
              </Button>
            )}
            {session.is_mutiny_staff && (
              <Button
                component="a"
                href="/mutiny"
                variant="gradient"
                gradient={{ from: '#d9480f', to: '#f76707' }}
                className={classes.glowButton}
                leftSection={<LuShieldCheck size={18} />}
                fullWidth
              >
                Enter Mutiny Staff Hub →
              </Button>
            )}
            {session.is_staff && (
              <Button
                component="a"
                href="/command-center"
                variant="gradient"
                gradient={BRAND_GRADIENT}
                className={classes.glowButton}
                fullWidth
              >
                Staff Command Center →
              </Button>
            )}
            <Button
              component="a"
              href="/member"
              variant={session.is_staff || session.is_mutiny_staff || isOwner ? 'default' : 'gradient'}
              gradient={BRAND_GRADIENT}
              className={session.is_staff || session.is_mutiny_staff || isOwner ? undefined : classes.glowButton}
              fullWidth
            >
              Enter Member Panel →
            </Button>
          </Stack>
        </Stack>
      </Card>
    );
  }

  return (
    <Card className={classes.authCard} p="xl">
      <Stack gap="md">
        <Group justify="space-between" align="center">
          <Eyebrow>Access Portal</Eyebrow>
          <Badge color="ember" variant="dot" size="sm">System Online</Badge>
        </Group>

        <Box>
          <Title order={3} className={classes.authCardTitle}>Member & Staff Access</Title>
          <Text size="sm" c="dimmed" mt={6}>
            Authenticate with Discord to access printer payouts, live base scanner alerts, and gang meetings.
          </Text>
        </Box>

        <Stack gap="xs">
          <Button
            size="lg"
            variant="gradient"
            gradient={BRAND_GRADIENT}
            className={`${classes.glowButton} ${classes.authButton}`}
            leftSection={<DiscordIcon size={22} />}
            onClick={() => startDiscordLogin()}
            fullWidth
          >
            Login with Discord
          </Button>

          <Button
            size="md"
            variant="default"
            className={`${classes.glowButton} u-glow-button-ember`}
            leftSection={<LuShieldCheck size={18} color="#ff6826" />}
            onClick={() => startDiscordLogin('/mutiny')}
            fullWidth
          >
            Mutiny Staff Login
          </Button>
        </Stack>

        <Text size="xs" c="dimmed" ta="center" className={classes.authNote}>
          🛡️ Mutiny Staff section is restricted. Access requires authorization by an assigned website staff member.
        </Text>
      </Stack>
    </Card>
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
  { href: '#features', label: 'Operations' },
  { href: '#about', label: 'About' },
  { href: '#rules', label: 'Rules' },
  { href: '#members', label: 'Members' },
  { href: '/mutiny', label: 'Mutiny Staff' },
];

export function PublicPage() {
  const [members, setMembers] = useState<Row[]>([]);
  const [session, setSession] = useState<Row>();
  const [slideIndex, setSlideIndex] = useState(0);
  const pageRef = useReveal<HTMLElement>();

  // Fetch roster and user session
  useEffect(() => {
    api('/public/members').then(setMembers).catch(() => {});
    api('/auth/session').then(setSession).catch(() => {});
  }, []);

  // Automatic slideshow cycle (switches every 7 seconds)
  useEffect(() => {
    const timer = setInterval(() => {
      setSlideIndex(prev => (prev + 1) % HERO_SLIDES.length);
    }, 7000);
    return () => clearInterval(timer);
  }, []);

  const isOwner = checkIsOwner(session);

  const navActions = session?.logged_in ? (
    <Group gap="xs" wrap="nowrap">
      <Avatar src={session.avatar_url || null} alt={session.display_name} radius="xl" size={32} />
      {isOwner && (
        <Button
          component="a"
          href="/command-center/player-database"
          variant="gradient"
          gradient={{ from: '#7048e8', to: '#be4bdb' }}
          size="xs"
          leftSection={<LuDatabase size={14} />}
          className={classes.glowButton}
        >
          Player DB
        </Button>
      )}
      <Button
        component="a"
        href={session.is_staff ? '/command-center' : '/member'}
        variant="gradient"
        gradient={BRAND_GRADIENT}
        size="xs"
        className={classes.glowButton}
      >
        {session.is_staff ? 'Command Center' : 'Member Panel'}
      </Button>
    </Group>
  ) : (
    <Button
      variant="gradient"
      gradient={BRAND_GRADIENT}
      size="sm"
      leftSection={<DiscordIcon size={16} />}
      className={classes.glowButton}
      onClick={startDiscordLogin}
    >
      Login with Discord
    </Button>
  );

  const navLinks = isOwner
    ? [...NAV_LINKS, { href: '/command-center/player-database', label: 'Player DB (Owner)' }]
    : NAV_LINKS;

  return (
    <Box component="main" className={classes.page} ref={pageRef}>
      <PublicNav links={navLinks} actions={navActions} />

      {/* Hero with background slideshow & auth card */}
      <Box component="section" className={classes.hero}>
        <HeroBackground activeIndex={slideIndex} onSelect={setSlideIndex} />

        <Container size="xl" className={classes.heroContent}>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing={{ base: 'xl', md: 50 }}>
            <Box className={classes.heroLeft}>
              <Box className={classes.riseIn}>
                <Eyebrow>The Phoenix Order</Eyebrow>
              </Box>
              <Title order={1} className={classes.heroTitle}>
                Rise. Rebuild.
                <br />
                <em>Rule the streets.</em>
              </Title>
              <Text className={`${classes.lead} ${classes.riseIn}`} mb="lg">
                A disciplined force forged through loyalty, respect, and decisive tactical action.
                Integrated DarkRP gang hub with live radar scanner alerts, party payouts, and automated operations.
              </Text>
              <Group gap="xs" className={classes.riseIn}>
                <Badge variant="outline" color="orange" size="sm">🔥 Radar Alerts</Badge>
                <Badge variant="outline" color="orange" size="sm">💰 Automated Payouts</Badge>
                <Badge variant="outline" color="orange" size="sm">🛡️ Discord Synced</Badge>
              </Group>
            </Box>

            <Box className={classes.heroRight}>
              <HeroAuthCard session={session} />
            </Box>
          </SimpleGrid>
        </Container>
      </Box>

      {/* Features Overview */}
      <Box component="section" id="features" className={classes.section} data-reveal>
        <Container size="xl">
          <Eyebrow>Operations Hub</Eyebrow>
          <Title order={2} className={classes.sectionTitle} mt={6} mb="xl">
            Built for Tactical Superiority
          </Title>
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="md">
            <Card className={classes.featureCard} p="lg">
              <Text size="2rem" mb="xs">💰</Text>
              <Text fw={700} size="lg" mb={4}>Automated Payouts</Text>
              <Text size="sm" c="dimmed">
                Track printer money rounds via in-game party chat with <code>!loground</code>. Tolerant matching with single edited live Discord reports.
              </Text>
            </Card>
            <Card className={classes.featureCard} p="lg">
              <Text size="2rem" mb="xs">🚨</Text>
              <Text fw={700} size="lg" mb={4}>Tactical Game Alerts</Text>
              <Text size="sm" c="dimmed">
                Instant base scanner alarms with smart deduplication. Pings Defender roles without spamming channels.
              </Text>
            </Card>
            <Card className={classes.featureCard} p="lg">
              <Text size="2rem" mb="xs">📅</Text>
              <Text fw={700} size="lg" mb={4}>Meetings & Schedules</Text>
              <Text size="sm" c="dimmed">
                Configurable meeting cycles with optional automated Discord DM reminders, skips, and attendance logs.
              </Text>
            </Card>
            <Card className={classes.featureCard} p="lg">
              <Text size="2rem" mb="xs">🏆</Text>
              <Text fw={700} size="lg" mb={4}>Turf War Leaderboard</Text>
              <Text size="sm" c="dimmed">
                Real-time territory capture statistics, active member combat rankings, and competitive scoreboards.
              </Text>
            </Card>
          </SimpleGrid>
        </Container>
      </Box>

      {/* About Section */}
      <Box component="section" id="about" className={classes.section} data-reveal>
        <Container size="xl">
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={{ base: 'md', sm: 60 }}>
            <div>
              <Eyebrow>Our Standard</Eyebrow>
              <Title order={2} className={classes.sectionTitle} mt={6}>Built to endure.</Title>
            </div>
            <Text className={classes.body}>
              We are a focused community with a clear chain of command. Every member earns their place;
              every action is accountable. We maintain order across the streets through coordination and relentless dedication.
            </Text>
          </SimpleGrid>
        </Container>
      </Box>

      {/* Code of Conduct */}
      <Box component="section" id="rules" className={classes.section} data-reveal>
        <Container size="xl">
          <Eyebrow>Code of Conduct</Eyebrow>
          <Title order={2} className={classes.sectionTitle} mt={6} mb="xl">
            The Iron Laws
          </Title>
          <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md">
            <Card className={classes.ruleCard} p="lg">
              <Text className={classes.ruleNum}>01</Text>
              <Text fw={700} size="md" mt="xs">Chain of Command</Text>
              <Text size="sm" c="dimmed" mt={4}>
                Respect the Order and adhere strictly to officer and leadership directives during all operations.
              </Text>
            </Card>
            <Card className={classes.ruleCard} p="lg">
              <Text className={classes.ruleNum}>02</Text>
              <Text fw={700} size="md" mt="xs">Operational Security</Text>
              <Text size="sm" c="dimmed" mt={4}>
                Protect classified gang Intel, base layouts, and sensitive communications from outsiders.
              </Text>
            </Card>
            <Card className={classes.ruleCard} p="lg">
              <Text className={classes.ruleNum}>03</Text>
              <Text fw={700} size="md" mt="xs">Unwavering Discipline</Text>
              <Text size="sm" c="dimmed" mt={4}>
                Represent the Phoenix Order with honour, skill, and tactical discipline across every server street.
              </Text>
            </Card>
          </SimpleGrid>
        </Container>
      </Box>

      {/* Active Members Roster */}
      <Box component="section" id="members" className={classes.section} data-reveal>
        <Container size="xl">
          <Group justify="space-between" align="flex-end" mb="lg">
            <Box>
              <Eyebrow>Roster</Eyebrow>
              <Title order={2} className={classes.sectionTitle} mt={6}>Active Members</Title>
            </Box>
            <Badge variant="light" color="orange" size="lg">{members.length} Members</Badge>
          </Group>
          <SimpleGrid cols={{ base: 1, xs: 2, sm: 3, lg: 5 }} spacing="sm">
            {members.map(m => (
              <Card key={m.discord_id} className={classes.member} p="md">
                <Group gap="sm" wrap="nowrap">
                  <Avatar src={m.avatar_url || null} alt={m.display_name} radius="xl" size={44} />
                  <Box miw={0}>
                    <Text fw={600} truncate>{m.display_name}</Text>
                    <Text size="xs" c="dimmed" truncate>{m.username ? `@${m.username}` : `ID: ${m.discord_id}`}</Text>
                  </Box>
                </Group>
              </Card>
            ))}
          </SimpleGrid>
        </Container>
      </Box>

      <Container size="xl" component="footer" className={classes.footer}>
        © Phoenix Order · Tactical Discord & Game Management Platform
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
