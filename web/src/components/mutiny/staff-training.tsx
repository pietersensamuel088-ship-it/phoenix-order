import { useEffect, useMemo, useState } from 'react';
import { Badge, Box, Button, Container, CopyButton, Group, Paper, Progress, Stack, Text, TextInput, Title } from '@mantine/core';
import { LuArrowLeft, LuArrowRight, LuCheck, LuCopy, LuGraduationCap, LuRotateCcw } from 'react-icons/lu';
import { INTERVIEW_CHEAT_SHEETS, TRAINING_GROUPS, TRAINING_SECTIONS } from './data/training-data';
import { SectionDetailView, InterviewCheatSheetView } from './training-views';
import '../../styles/mutiny.css';

const SAVED_TRAINING_KEY = 'mutiny_saved_training_v1';

type ActiveViewId =
  | 'interview-prep'
  | 'interview-conduct'
  | 'training-handbook'
  | 'training-blogs'
  | 'training-commands'
  | 'training-warns'
  | 'training-jblacklist'
  | 'training-failbase'
  | 'training-sits'
  | 'post-finishing'
  | 'cheatsheet-int1'
  | 'cheatsheet-int2'
  | 'cheatsheet-int3';

interface SubNavEntry {
  id: ActiveViewId;
  group: 'interview' | 'training' | 'post' | 'cheatsheet';
  shortLabel: string;
  badge?: string;
}

const SUB_NAV_ITEMS: SubNavEntry[] = [
  // Interview (2 sections)
  { id: 'interview-prep', group: 'interview', shortLabel: 'Preparation', badge: '1' },
  { id: 'interview-conduct', group: 'interview', shortLabel: 'Interview', badge: '2' },
  // Training (7 sections)
  { id: 'training-handbook', group: 'training', shortLabel: 'Staff Handbook', badge: '1' },
  { id: 'training-blogs', group: 'training', shortLabel: '!bLogs', badge: '2' },
  { id: 'training-commands', group: 'training', shortLabel: 'Commands', badge: '3' },
  { id: 'training-warns', group: 'training', shortLabel: 'Warns', badge: '4' },
  { id: 'training-jblacklist', group: 'training', shortLabel: 'jBlacklist', badge: '5' },
  { id: 'training-failbase', group: 'training', shortLabel: 'Fail-base Training', badge: '6' },
  { id: 'training-sits', group: 'training', shortLabel: 'Sits', badge: '7' },
  // Post Training (1 section)
  { id: 'post-finishing', group: 'post', shortLabel: 'Finishing up', badge: '✓' },
  // Interview Cheat Sheet (3 sections — clean reference only, no scoring/points system)
  { id: 'cheatsheet-int1', group: 'cheatsheet', shortLabel: 'Interview 1', badge: '#1' },
  { id: 'cheatsheet-int2', group: 'cheatsheet', shortLabel: 'Interview 2', badge: '#2' },
  { id: 'cheatsheet-int3', group: 'cheatsheet', shortLabel: 'Interview 3', badge: '#3' },
];

function readSavedTraining() {
  try {
    const raw = localStorage.getItem(SAVED_TRAINING_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function StaffTrainingTab() {
  const initial = useMemo(() => readSavedTraining(), []);
  const [activeId, setActiveId] = useState<ActiveViewId>(initial.activeId || 'interview-prep');
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>(initial.checkedIds || {});
  const [traineeName, setTraineeName] = useState<string>(initial.traineeName || '');
  const [traineeSteamId, setTraineeSteamId] = useState<string>(initial.traineeSteamId || '');

  useEffect(() => {
    try {
      localStorage.setItem(
        SAVED_TRAINING_KEY,
        JSON.stringify({ activeId, checkedIds, traineeName, traineeSteamId })
      );
    } catch {
      // Ignore storage errors
    }
  }, [activeId, checkedIds, traineeName, traineeSteamId]);

  // Total checklist items across Interview, Training, and Post-Training
  const allChecklistIds = useMemo(() => {
    const ids: string[] = [];
    for (const sec of TRAINING_SECTIONS) {
      for (const item of sec.checklist) ids.push(item.id);
      if (sec.subGroups) {
        for (const sg of sec.subGroups) {
          for (const item of sg.items) ids.push(item.id);
        }
      }
    }
    return ids;
  }, []);

  const totalCompleted = useMemo(
    () => allChecklistIds.filter(id => checkedIds[id]).length,
    [allChecklistIds, checkedIds],
  );
  const progressPct = allChecklistIds.length
    ? Math.round((totalCompleted / allChecklistIds.length) * 100)
    : 0;

  const toggleCheck = (id: string) => {
    setCheckedIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const checkAllInSection = (ids: string[]) => {
    setCheckedIds(prev => {
      const next = { ...prev };
      for (const id of ids) next[id] = true;
      return next;
    });
  };

  const currentIndex = SUB_NAV_ITEMS.findIndex(i => i.id === activeId);
  const prevEntry = currentIndex > 0 ? SUB_NAV_ITEMS[currentIndex - 1] : null;
  const nextEntry =
    currentIndex >= 0 && currentIndex < SUB_NAV_ITEMS.length - 1
      ? SUB_NAV_ITEMS[currentIndex + 1]
      : null;

  const activeSection = TRAINING_SECTIONS.find(s => s.id === activeId);
  const activeCheatSheet = INTERVIEW_CHEAT_SHEETS.find(s => s.id === activeId);

  const displayTrainee = traineeName.trim() || '@NewStaff';
  const newStaffAnnouncement = `Please welcome ${displayTrainee} to the Mutiny Staff Team as our newest Trial Moderator! 🎉`;

  return (
    <Container size="xl" py="lg">
      <Stack gap="lg">
        {/* Top Banner */}
        <Group justify="space-between" align="flex-end" wrap="wrap">
          <Box>
            <Group gap="xs" mb={4}>
              <Badge color="teal" variant="light" radius="xl" leftSection={<LuGraduationCap size={12} />}>
                Senior Moderator (S-Mod)+ Clearance
              </Badge>
              <Badge color="orange" variant="light" radius="xl">
                Interactive Trainer Hub
              </Badge>
            </Group>
            <Title order={2} fw={800} c="white">
              Staff Recruitment, Interview &amp; Training Guide
            </Title>
            <Text size="sm" c="dimmed">
              Use the category sub-sidebar to step through Interviews, Live Training, Post-Training, and Cheat Sheets (with answers &amp; scoring).
            </Text>
          </Box>

          {totalCompleted > 0 && (
            <Button
              size="xs"
              radius="xl"
              variant="default"
              leftSection={<LuRotateCcw size={13} />}
              onClick={() => setCheckedIds({})}
            >
              Reset Session Progress ({totalCompleted}/{allChecklistIds.length})
            </Button>
          )}
        </Group>

        {/* Trainer Quick Copy-Paste Generator Bar */}
        <Paper
          p="md"
          radius="lg"
          className="staff-training-11"
        >
          <Group justify="space-between" align="center" wrap="wrap" gap="sm">
            <Group gap="xs" className="staff-training-12">
              <TextInput
                placeholder="Trainee Name or @Discord..."
                size="xs"
                radius="xl"
                value={traineeName}
                onChange={e => setTraineeName(e.currentTarget.value)}
                className="staff-training-13"
              />
              <TextInput
                placeholder="Trainee SteamID64 (optional)..."
                size="xs"
                radius="xl"
                value={traineeSteamId}
                onChange={e => setTraineeSteamId(e.currentTarget.value)}
                className="staff-training-13"
              />
              {traineeSteamId.trim() && (
                <CopyButton value={traineeSteamId.trim()} timeout={1500}>
                  {({ copied, copy }) => (
                    <Button
                      size="compact-xs"
                      radius="xl"
                      variant="light"
                      color={copied ? 'teal' : 'cyan'}
                      leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                      onClick={copy}
                    >
                      {copied ? 'Copied ID64' : 'Copy ID64'}
                    </Button>
                  )}
                </CopyButton>
              )}
            </Group>

            <Group gap={6} wrap="wrap">
              <CopyButton value={newStaffAnnouncement} timeout={1600}>
                {({ copied, copy }) => (
                  <Button
                    size="compact-xs"
                    radius="xl"
                    color={copied ? 'teal' : 'orange'}
                    variant={copied ? 'filled' : 'light'}
                    leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                    onClick={copy}
                  >
                    {copied ? 'Copied #new-staff!' : 'Copy #new-staff Post'}
                  </Button>
                )}
              </CopyButton>

              <CopyButton value="interview passed, training completed" timeout={1600}>
                {({ copied, copy }) => (
                  <Button
                    size="compact-xs"
                    radius="xl"
                    color={copied ? 'teal' : 'teal'}
                    variant={copied ? 'filled' : 'light'}
                    leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                    onClick={copy}
                  >
                    {copied ? 'Copied!' : 'Passed + Trained'}
                  </Button>
                )}
              </CopyButton>

              <CopyButton value="interview passed, training pending" timeout={1600}>
                {({ copied, copy }) => (
                  <Button
                    size="compact-xs"
                    radius="xl"
                    color={copied ? 'teal' : 'blue'}
                    variant={copied ? 'filled' : 'light'}
                    leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                    onClick={copy}
                  >
                    {copied ? 'Copied!' : 'Passed + Pending'}
                  </Button>
                )}
              </CopyButton>

              <CopyButton value="interview failed" timeout={1600}>
                {({ copied, copy }) => (
                  <Button
                    size="compact-xs"
                    radius="xl"
                    color={copied ? 'teal' : 'red'}
                    variant={copied ? 'filled' : 'light'}
                    leftSection={copied ? <LuCheck size={12} /> : <LuCopy size={12} />}
                    onClick={copy}
                  >
                    {copied ? 'Copied!' : 'Interview Failed'}
                  </Button>
                )}
              </CopyButton>
            </Group>
          </Group>
        </Paper>

        {/* Layout: Left Sub-Sidebar + Right Active Section Content */}
        <Box>
          <style>{`
            @media (min-width: 960px) {
              .mutiny-training-grid {
                display: grid !important;
                grid-template-columns: 270px minmax(0, 1fr) !important;
                gap: 22px !important;
                align-items: start !important;
              }
            }
          `}</style>
        </Box>

        <Box className="mutiny-training-grid u-flex-column-gap-20">
          {/* Dedicated Sub-Sidebar with All 4 Category Groups & 14 Sections */}
          <Paper
            p="md"
            radius="lg"
            className="staff-training-14"
          >
            <Stack gap="md">
              {/* Overall Session Progress */}
              <Box
                p="sm"
                className="staff-training-15"
              >
                <Group justify="space-between" mb={6}>
                  <Text size="xs" fw={700} c="white">
                    Trainer Checklist Progress
                  </Text>
                  <Text size="xs" fw={800} c="orange.3">
                    {progressPct}%
                  </Text>
                </Group>
                <Progress value={progressPct} color="orange" size="sm" radius="xl" />
                <Text size="11px" c="dimmed" mt={6}>
                  {totalCompleted} of {allChecklistIds.length} steps checked
                </Text>
              </Box>

              {/* Category Groups */}
              {TRAINING_GROUPS.map(group => {
                const items = SUB_NAV_ITEMS.filter(i => i.group === group.key);
                return (
                  <Box key={group.key}>
                    <Group justify="space-between" align="center" px={6} mb={6}>
                      <Text size="11px" fw={800} tt="uppercase" c="dimmed" className="u-letter-spacing-0-6px">
                        {group.label}
                      </Text>
                      <Text size="10px" c="dimmed" fw={600}>
                        {group.countLabel}
                      </Text>
                    </Group>

                    <Stack gap={4}>
                      {items.map(item => {
                        const isActive = activeId === item.id;
                        // Compute completion badge if it's a training section
                        const sec = TRAINING_SECTIONS.find(s => s.id === item.id);
                        let isSecDone = false;
                        if (sec) {
                          const secIds = [
                            ...sec.checklist.map(c => c.id),
                            ...(sec.subGroups ? sec.subGroups.flatMap(sg => sg.items.map(c => c.id)) : []),
                          ];
                          isSecDone = secIds.length > 0 && secIds.every(id => checkedIds[id]);
                        }

                        return (
                          <Box
                            key={item.id}
                            component="button"
                            type="button"
                            onClick={() => setActiveId(item.id)}
                            style={{
                              width: '100%',
                              textAlign: 'left',
                              cursor: 'pointer',
                              padding: '9px 12px',
                              borderRadius: 11,
                              transition: 'all 130ms ease',
                              background: isActive
                                ? 'linear-gradient(110deg, rgba(240, 68, 24, 0.22), rgba(255, 145, 45, 0.14))'
                                : 'transparent',
                              border: isActive
                                ? '1px solid rgba(255, 104, 38, 0.55)'
                                : '1px solid transparent',
                            }}
                          >
                            <Group justify="space-between" align="center" wrap="nowrap">
                              <Text
                                size="xs"
                                fw={isActive ? 800 : 600}
                                c={isActive ? 'white' : isSecDone ? 'teal.3' : 'gray.3'}
                                truncate
                              >
                                {item.shortLabel}
                              </Text>
                              <Badge
                                size="xs"
                                radius="xl"
                                variant={isActive ? 'filled' : 'light'}
                                color={isSecDone ? 'teal' : isActive ? 'orange' : 'gray'}
                              >
                                {isSecDone ? '✓' : item.badge}
                              </Badge>
                            </Group>
                          </Box>
                        );
                      })}
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          </Paper>

          {/* Right Content Pane */}
          <Box className="u-min-width-0">
            {activeSection && (
              <SectionDetailView
                section={activeSection}
                checkedIds={checkedIds}
                onToggleCheck={toggleCheck}
                onCheckAllInSection={checkAllInSection}
              />
            )}

            {activeCheatSheet && <InterviewCheatSheetView sheet={activeCheatSheet} />}

            {/* Bottom Previous / Next Navigation Bar */}
            <Paper
              p="md"
              mt="lg"
              radius="lg"
              className="staff-training-16"
            >
              <Group justify="space-between" align="center">
                {prevEntry ? (
                  <Button
                    variant="default"
                    radius="xl"
                    size="sm"
                    leftSection={<LuArrowLeft size={15} />}
                    onClick={() => setActiveId(prevEntry.id)}
                  >
                    Previous: {prevEntry.shortLabel}
                  </Button>
                ) : (
                  <Box />
                )}

                {nextEntry ? (
                  <Button
                    variant="gradient"
                    gradient={{ from: '#f04418', to: '#ff912d', deg: 110 }}
                    radius="xl"
                    size="sm"
                    rightSection={<LuArrowRight size={15} />}
                    onClick={() => setActiveId(nextEntry.id)}
                  >
                    Next: {nextEntry.shortLabel}
                  </Button>
                ) : (
                  <Badge color="teal" variant="light" size="lg" radius="xl">
                    End of Training Guide
                  </Badge>
                )}
              </Group>
            </Paper>
          </Box>
        </Box>
      </Stack>
    </Container>
  );
}
