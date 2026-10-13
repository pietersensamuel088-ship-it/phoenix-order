import React, { useCallback, useEffect, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Checkbox,
  Code,
  ColorInput,
  Divider,
  Group,
  MultiSelect,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import {
  LuArrowDown,
  LuArrowUp,
  LuCheck,
  LuCircleAlert,
  LuPlus,
  LuRefreshCw,
  LuRotateCcw,
  LuSend,
  LuShieldCheck,
  LuSettings,
  LuTrash2,
} from 'react-icons/lu';
import { api, Row } from '../lib/api';
import { confirmAction, notify } from '../app/ui';
import { Eyebrow, PageHeader as Header } from '../components/common/blocks';

const SNOWFLAKE_REGEX = /^[0-9]{15,21}$/;

interface TicketTypeConfig {
  key: string;
  name: string;
  category_id: string;
  description: string;
  emoji?: string | null;
  enabled: boolean;
}

interface TicketPermissionsConfig {
  create: 'everyone' | 'roles';
  allowed_create_role_ids: string[];
  claim: 'staff_and_admin' | 'admin_only';
  manage: 'staff_and_admin' | 'admin_only';
  close_request: 'owner_and_staff' | 'staff_and_admin' | 'admin_only';
  close_cancel: 'owner_and_staff' | 'staff_and_admin' | 'admin_only';
}

interface TicketSettingsData {
  panel_channel_id: string;
  panel_message_id?: string | null;
  ticket_types: TicketTypeConfig[];
  moderator_role_ids: string[];
  admin_role_ids: string[];
  extra_staff_role_ids: string[];
  default_priority: string;
  available_priorities: string[];
  available_close_delays: string[];
  permissions: TicketPermissionsConfig;
  channel_naming_format: string;
  panel_title: string;
  panel_description: string;
  panel_color: string;
  panel_placeholder: string;
  panel_footer: string;
  welcome_message: string;
  notes_thread_enabled: boolean;
  notes_thread_name_format: string;
  notes_auto_create: boolean;
  transcript_include_attachments: boolean;
  transcript_include_staff_notes: boolean;
  transcript_log_channel_id: string | null;
  log_channel_opened_id?: string | null;
  log_channel_closed_id?: string | null;
  log_channel_notes_id?: string | null;
}

function isSnowflake(val: string | null | undefined): boolean {
  return !!val && SNOWFLAKE_REGEX.test(val.trim());
}

function slugifyKey(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'ticket'
  );
}

export function TicketSettingsPage() {
  const [settings, setSettings] = useState<TicketSettingsData | null>(null);
  const [defaults, setDefaults] = useState<TicketSettingsData | null>(null);
  const [allPriorities, setAllPriorities] = useState<string[]>(['Low', 'Medium', 'High', 'Critical']);
  const [allCloseDelays, setAllCloseDelays] = useState<{ key: string; label: string; seconds: number }[]>([]);
  const [channels, setChannels] = useState<{ id: string; name: string; category?: string | null }[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [roles, setRoles] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [postingPanel, setPostingPanel] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Inputs for adding role IDs manually if not in synced list
  const [newModRoleId, setNewModRoleId] = useState('');
  const [newAdminRoleId, setNewAdminRoleId] = useState('');
  const [newExtraRoleId, setNewExtraRoleId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res: Row = await api('/ticket-settings');
      setSettings(res.settings);
      setDefaults(res.defaults);
      if (Array.isArray(res.all_priorities)) setAllPriorities(res.all_priorities);
      if (Array.isArray(res.all_close_delays)) setAllCloseDelays(res.all_close_delays);
      if (Array.isArray(res.channels)) setChannels(res.channels);
      if (Array.isArray(res.categories)) setCategories(res.categories);
      if (Array.isArray(res.roles)) setRoles(res.roles);
      setValidationError(null);
    } catch (e: any) {
      notify.error(e.message || 'Could not load ticket settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const validateBeforeSave = (cfg: TicketSettingsData): string | null => {
    if (!isSnowflake(cfg.panel_channel_id)) {
      return 'Ticket panel channel ID must be a valid 15–21 digit Discord channel ID.';
    }
    if (cfg.transcript_log_channel_id && !isSnowflake(cfg.transcript_log_channel_id)) {
      return 'Transcript log channel ID must be a valid 15–21 digit Discord channel ID or left empty.';
    }
    if (cfg.log_channel_opened_id && !isSnowflake(cfg.log_channel_opened_id)) {
      return 'Tickets Opened log channel ID must be a valid 15–21 digit Discord channel ID or left empty.';
    }
    if (cfg.log_channel_closed_id && !isSnowflake(cfg.log_channel_closed_id)) {
      return 'Tickets Closed log channel ID must be a valid 15–21 digit Discord channel ID or left empty.';
    }
    if (cfg.log_channel_notes_id && !isSnowflake(cfg.log_channel_notes_id)) {
      return 'Ticket Notes Created log channel ID must be a valid 15–21 digit Discord channel ID or left empty.';
    }
    if (!cfg.moderator_role_ids.length && !cfg.admin_role_ids.length) {
      return 'At least one Moderator or Admin Discord role ID must be configured.';
    }
    for (const rid of [...cfg.moderator_role_ids, ...cfg.admin_role_ids, ...cfg.extra_staff_role_ids]) {
      if (!isSnowflake(rid)) {
        return `Invalid Discord role ID: "${rid}". Must be 15–21 digits.`;
      }
    }
    if (!cfg.ticket_types.length) {
      return 'At least one ticket type must be configured.';
    }
    const keys = new Set<string>();
    for (let i = 0; i < cfg.ticket_types.length; i++) {
      const t = cfg.ticket_types[i];
      if (!t.name.trim()) return `Ticket type #${i + 1} requires a display name.`;
      const k = t.key.trim() || slugifyKey(t.name);
      if (keys.has(k)) return `Duplicate ticket type key "${k}". Give each ticket type a distinct name or key.`;
      keys.add(k);
      if (!isSnowflake(t.category_id)) {
        return `Ticket type "${t.name}" must have a valid 15–21 digit Discord category ID.`;
      }
    }
    if (!cfg.available_priorities.length) {
      return 'Select at least one available priority level.';
    }
    if (!cfg.available_priorities.includes(cfg.default_priority)) {
      return 'Default priority must be one of the enabled available priority levels.';
    }
    if (!cfg.available_close_delays.length) {
      return 'Select at least one closure delay option.';
    }
    if (!cfg.channel_naming_format.includes('{id}') && !cfg.channel_naming_format.includes('{num}')) {
      return 'Ticket channel naming format must include {id} or {num}.';
    }
    if (cfg.permissions.create === 'roles' && !cfg.permissions.allowed_create_role_ids.length) {
      return 'Select at least one allowed creator role when ticket creation is restricted to specific roles.';
    }
    return null;
  };

  const handleSave = async () => {
    if (!settings) return;
    const err = validateBeforeSave(settings);
    if (err) {
      setValidationError(err);
      notify.error(err);
      return;
    }
    setValidationError(null);
    setSaving(true);
    try {
      const res: Row = await api('/ticket-settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setSettings(res.settings);
      notify.success('Discord Ticket System settings saved.');
    } catch (e: any) {
      setValidationError(e.message || 'Validation failed');
      notify.error(e.message || 'Failed to save ticket settings.');
    } finally {
      setSaving(false);
    }
  };

  const handlePostPanel = async () => {
    if (!settings) return;
    if (!isSnowflake(settings.panel_channel_id)) {
      notify.error('Save a valid Ticket Panel Channel ID first.');
      return;
    }
    setPostingPanel(true);
    try {
      await api('/ticket-settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      await api('/ticket-settings/post-panel', {
        method: 'POST',
        body: JSON.stringify({ channel_id: settings.panel_channel_id }),
      });
      notify.success(`Ticket panel queued for Discord channel ${settings.panel_channel_id}. The bot will post it within seconds.`);
    } catch (e: any) {
      notify.error(e.message || 'Could not queue ticket panel post.');
    } finally {
      setPostingPanel(false);
    }
  };

  const handleResetDefaults = async () => {
    if (!defaults) return;
    if (
      !(await confirmAction({
        title: 'Reset Ticket Settings to Defaults?',
        message: 'This will restore the initial Phoenix Order ticket types, category IDs, panel channel ID, and staff role IDs. Click Save Changes afterwards to persist.',
        confirmLabel: 'Restore defaults',
      }))
    ) {
      return;
    }
    setSettings(JSON.parse(JSON.stringify(defaults)));
    setValidationError(null);
    notify.info('Default settings loaded into form. Click Save Changes to apply.');
  };

  if (loading || !settings) {
    return (
      <>
        <Header
          title="Ticket Settings"
          subtitle="Configure the Phoenix Order Discord ticket panel, categories, staff roles, priorities, closure delays, and transcript options."
        />
        <Paper p="xl" radius="md">
          <Text c="dimmed">Loading Discord ticket configuration…</Text>
        </Paper>
      </>
    );
  }

  // Build role options combining synced Discord roles + any custom IDs already in settings
  const roleMap = new Map<string, string>();
  roles.forEach(r => roleMap.set(r.id, `${r.name} (${r.id})`));
  [
    ...settings.moderator_role_ids,
    ...settings.admin_role_ids,
    ...settings.extra_staff_role_ids,
    ...(settings.permissions.allowed_create_role_ids || []),
  ].forEach(id => {
    if (id && !roleMap.has(id)) roleMap.set(id, `Role ${id}`);
  });
  const roleOptions = Array.from(roleMap.entries()).map(([value, label]) => ({ value, label }));

  const updateType = (index: number, patch: Partial<TicketTypeConfig>) => {
    const next = settings.ticket_types.map((t, i) => (i === index ? { ...t, ...patch } : t));
    setSettings({ ...settings, ticket_types: next });
  };

  const addTicketType = () => {
    if (settings.ticket_types.length >= 25) {
      notify.error('Discord dropdowns support at most 25 ticket types.');
      return;
    }
    const num = settings.ticket_types.length + 1;
    setSettings({
      ...settings,
      ticket_types: [
        ...settings.ticket_types,
        {
          key: `custom_type_${num}`,
          name: `New Ticket Type ${num}`,
          category_id: settings.ticket_types[0]?.category_id || '1559425160988327976',
          description: 'Describe when members should choose this option',
          emoji: '🎫',
          enabled: true,
        },
      ],
    });
  };

  const removeTicketType = (index: number) => {
    if (settings.ticket_types.length <= 1) {
      notify.error('At least one ticket type must remain configured.');
      return;
    }
    setSettings({
      ...settings,
      ticket_types: settings.ticket_types.filter((_, i) => i !== index),
    });
  };

  const moveTicketType = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= settings.ticket_types.length) return;
    const next = [...settings.ticket_types];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setSettings({ ...settings, ticket_types: next });
  };

  const addRoleToField = (field: 'moderator_role_ids' | 'admin_role_ids' | 'extra_staff_role_ids', raw: string, clear: () => void) => {
    const clean = raw.trim();
    if (!isSnowflake(clean)) {
      notify.error('Enter a valid 15–21 digit Discord Role ID.');
      return;
    }
    if (!settings[field].includes(clean)) {
      setSettings({ ...settings, [field]: [...settings[field], clean] });
    }
    clear();
  };

  const previewChannelName = (settings.channel_naming_format || 'ticket-{id}')
    .replace('{id}', '0001')
    .replace('{num}', '1')
    .replace('{type}', 'support')
    .replace('{user}', 'member');

  return (
    <>
      <Header
        title="Discord Ticket Settings"
        subtitle="Configure the /ticket panel, categories, staff roles, priorities, closure delays, permissions, and transcript archiving."
        actions={
          <Group gap="xs">
            <Button variant="default" leftSection={<LuRotateCcw />} onClick={handleResetDefaults}>
              Reset Defaults
            </Button>
            <Button
              variant="light"
              color="ember"
              leftSection={<LuSend />}
              loading={postingPanel}
              onClick={handlePostPanel}
            >
              Post Panel to Discord
            </Button>
            <Button color="ember" leftSection={<LuCheck />} loading={saving} onClick={handleSave}>
              Save Settings
            </Button>
          </Group>
        }
      />

      <Stack gap="lg">
        {validationError && (
          <Alert color="red" icon={<LuCircleAlert />} title="Configuration Validation Error">
            {validationError}
          </Alert>
        )}

        {/* Section 1: Panel Channel & Appearance */}
        <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
          <Paper p="lg" radius="md">
            <Stack gap="md">
              <Group justify="space-between">
                <Eyebrow>1. Ticket Panel Channel & Appearance</Eyebrow>
                <Badge variant="light" color="ember">
                  /ticket panel
                </Badge>
              </Group>
              <Text size="sm" c="dimmed">
                Choose where the ticket dropdown panel is posted and customize its title, description, colour, and welcome message.
              </Text>

              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                <TextInput
                  label="Panel Discord Channel ID"
                  description="15–21 digit channel snowflake ID"
                  placeholder="1559425944886710393"
                  value={settings.panel_channel_id}
                  error={settings.panel_channel_id && !isSnowflake(settings.panel_channel_id) ? 'Must be 15–21 digits' : undefined}
                  onChange={e => setSettings({ ...settings, panel_channel_id: e.currentTarget.value.trim() })}
                />
                {channels.length > 0 && (
                  <Select
                    label="Quick-pick Server Channel"
                    description="Synced from Discord"
                    placeholder="Select a text channel…"
                    searchable
                    clearable
                    data={channels.map(c => ({
                      value: c.id,
                      label: `#${c.name}${c.category ? ` (${c.category})` : ''}`,
                    }))}
                    value={channels.some(c => c.id === settings.panel_channel_id) ? settings.panel_channel_id : null}
                    onChange={val => {
                      if (val) setSettings({ ...settings, panel_channel_id: val });
                    }}
                  />
                )}
              </SimpleGrid>

              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                <TextInput
                  label="Panel Embed Title"
                  value={settings.panel_title}
                  onChange={e => setSettings({ ...settings, panel_title: e.currentTarget.value })}
                />
                <ColorInput
                  label="Panel Embed Accent Color"
                  format="hex"
                  value={settings.panel_color}
                  onChange={val => setSettings({ ...settings, panel_color: val })}
                />
              </SimpleGrid>

              <Textarea
                label="Panel Embed Description"
                minRows={2}
                autosize
                value={settings.panel_description}
                onChange={e => setSettings({ ...settings, panel_description: e.currentTarget.value })}
              />

              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                <TextInput
                  label="Dropdown Placeholder Text"
                  value={settings.panel_placeholder}
                  onChange={e => setSettings({ ...settings, panel_placeholder: e.currentTarget.value })}
                />
                <TextInput
                  label="Panel Embed Footer"
                  value={settings.panel_footer}
                  onChange={e => setSettings({ ...settings, panel_footer: e.currentTarget.value })}
                />
              </SimpleGrid>

              <Textarea
                label="New Ticket Welcome Message"
                description="Shown at the top of newly created ticket channels"
                minRows={2}
                autosize
                value={settings.welcome_message}
                onChange={e => setSettings({ ...settings, welcome_message: e.currentTarget.value })}
              />
            </Stack>
          </Paper>

          {/* Live Embed Preview &Naming Format */}
          <Stack gap="lg">
            <Paper
              p="lg"
              radius="md"
              style={{
                borderLeft: `4px solid ${settings.panel_color || '#ff5a1f'}`,
                background: 'rgba(20, 18, 22, 0.85)',
              }}
            >
              <Stack gap="sm">
                <Group justify="space-between">
                  <Eyebrow>Live Discord Panel Preview</Eyebrow>
                  <Badge size="xs" variant="outline" color="gray">
                    Channel {settings.panel_channel_id || 'Unset'}
                  </Badge>
                </Group>
                <Title order={4}>{settings.panel_title || 'Phoenix Order — Support & Tickets'}</Title>
                <Text size="sm" c="dimmed">
                  {settings.panel_description}
                </Text>
                <Box mt="xs">
                  <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={6}>
                    Available Categories
                  </Text>
                  <Stack gap={4}>
                    {settings.ticket_types
                      .filter(t => t.enabled)
                      .map(t => (
                        <Text key={t.key} size="sm">
                          {t.emoji ? `${t.emoji} ` : '• '}
                          <Text span fw={700}>
                            {t.name}
                          </Text>
                          {t.description ? ` — ${t.description}` : ''}
                        </Text>
                      ))}
                    {settings.ticket_types.filter(t => t.enabled).length === 0 && (
                      <Text size="sm" c="red">
                        No ticket types are currently enabled!
                      </Text>
                    )}
                  </Stack>
                </Box>
                <Paper p="xs" radius="sm" withBorder mt="xs">
                  <Text size="sm" c="dimmed">
                    ▾ {settings.panel_placeholder || 'Select a ticket category…'}
                  </Text>
                </Paper>
                <Text size="xs" c="dimmed">
                  {settings.panel_footer}
                </Text>
              </Stack>
            </Paper>

            <Paper p="lg" radius="md">
              <Stack gap="md">
                <Eyebrow>2. Channel Naming & Notes Thread Format</Eyebrow>
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                  <TextInput
                    label="Ticket Channel Naming Format"
                    description="Placeholders: {id} (0001), {num} (1), {type}, {user}"
                    value={settings.channel_naming_format}
                    onChange={e => setSettings({ ...settings, channel_naming_format: e.currentTarget.value })}
                  />
                  <Box>
                    <Text size="xs" c="dimmed" mb={4}>
                      Example Channel Name
                    </Text>
                    <Code fz="sm">#{previewChannelName}</Code>
                  </Box>
                </SimpleGrid>

                <Divider />

                <Group justify="space-between">
                  <Box>
                    <Text fw={600} size="sm">
                      Enable Private Staff Notes Threads (/ticket notes)
                    </Text>
                    <Text size="xs" c="dimmed">
                      Allows staff to open a private staff-only thread inside any ticket channel
                    </Text>
                  </Box>
                  <Switch
                    checked={settings.notes_thread_enabled}
                    onChange={e => setSettings({ ...settings, notes_thread_enabled: e.currentTarget.checked })}
                  />
                </Group>

                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                  <TextInput
                    label="Notes Thread Name Format"
                    description="Placeholders: {id}, {num}, {type}"
                    value={settings.notes_thread_name_format}
                    disabled={!settings.notes_thread_enabled}
                    onChange={e => setSettings({ ...settings, notes_thread_name_format: e.currentTarget.value })}
                  />
                  <Switch
                    mt="lg"
                    label="Auto-create notes thread on ticket open"
                    disabled={!settings.notes_thread_enabled}
                    checked={settings.notes_auto_create}
                    onChange={e => setSettings({ ...settings, notes_auto_create: e.currentTarget.checked })}
                  />
                </SimpleGrid>
              </Stack>
            </Paper>
          </Stack>
        </SimpleGrid>

        {/* Section 2: Ticket Types & Discord Categories */}
        <Paper p="lg" radius="md">
          <Stack gap="md">
            <Group justify="space-between">
              <Box>
                <Eyebrow>3. Ticket Types & Discord Categories</Eyebrow>
                <Text size="sm" c="dimmed">
                  Add, edit, enable/disable, or remove ticket types. When a member selects a type, the bot creates a private ticket channel inside its matching Discord Category ID.
                </Text>
              </Box>
              <Button size="sm" variant="light" color="ember" leftSection={<LuPlus />} onClick={addTicketType}>
                Add Ticket Type
              </Button>
            </Group>

            <Table.ScrollContainer minWidth={880}>
              <Table verticalSpacing="sm" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th w={80}>Enabled</Table.Th>
                    <Table.Th w={90}>Emoji</Table.Th>
                    <Table.Th w={190}>Display Name</Table.Th>
                    <Table.Th w={150}>Key / Slug</Table.Th>
                    <Table.Th w={230}>Discord Category ID</Table.Th>
                    <Table.Th>Dropdown Description</Table.Th>
                    <Table.Th w={110}>Actions</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {settings.ticket_types.map((t, index) => (
                    <Table.Tr key={`${index}-${t.key}`}>
                      <Table.Td>
                        <Switch
                          checked={t.enabled}
                          onChange={e => updateType(index, { enabled: e.currentTarget.checked })}
                          aria-label={`Enable ${t.name}`}
                        />
                      </Table.Td>
                      <Table.Td>
                        <TextInput
                          size="xs"
                          placeholder="💬"
                          value={t.emoji || ''}
                          onChange={e => updateType(index, { emoji: e.currentTarget.value })}
                        />
                      </Table.Td>
                      <Table.Td>
                        <TextInput
                          size="xs"
                          placeholder="Support"
                          value={t.name}
                          onChange={e =>
                            updateType(index, {
                              name: e.currentTarget.value,
                              key: t.key.startsWith('custom_type_') ? slugifyKey(e.currentTarget.value) : t.key,
                            })
                          }
                        />
                      </Table.Td>
                      <Table.Td>
                        <TextInput
                          size="xs"
                          placeholder="support"
                          value={t.key}
                          onChange={e => updateType(index, { key: slugifyKey(e.currentTarget.value) })}
                        />
                      </Table.Td>
                      <Table.Td>
                        <Stack gap={4}>
                          <TextInput
                            size="xs"
                            placeholder="1559425160988327976"
                            value={t.category_id}
                            error={t.category_id && !isSnowflake(t.category_id) ? 'Invalid ID' : undefined}
                            onChange={e => updateType(index, { category_id: e.currentTarget.value.trim() })}
                          />
                          {categories.length > 0 && (
                            <Select
                              size="xs"
                              placeholder="Or pick category…"
                              searchable
                              data={categories.map(c => ({ value: c.id, label: `${c.name} (${c.id})` }))}
                              value={categories.some(c => c.id === t.category_id) ? t.category_id : null}
                              onChange={val => {
                                if (val) updateType(index, { category_id: val });
                              }}
                            />
                          )}
                        </Stack>
                      </Table.Td>
                      <Table.Td>
                        <TextInput
                          size="xs"
                          placeholder="Description shown under option…"
                          value={t.description || ''}
                          onChange={e => updateType(index, { description: e.currentTarget.value })}
                        />
                      </Table.Td>
                      <Table.Td>
                        <Group gap={4} wrap="nowrap">
                          <Tooltip label="Move up">
                            <ActionIcon
                              variant="subtle"
                              size="sm"
                              disabled={index === 0}
                              onClick={() => moveTicketType(index, -1)}
                            >
                              <LuArrowUp />
                            </ActionIcon>
                          </Tooltip>
                          <Tooltip label="Move down">
                            <ActionIcon
                              variant="subtle"
                              size="sm"
                              disabled={index === settings.ticket_types.length - 1}
                              onClick={() => moveTicketType(index, 1)}
                            >
                              <LuArrowDown />
                            </ActionIcon>
                          </Tooltip>
                          <Tooltip label="Remove ticket type">
                            <ActionIcon
                              variant="subtle"
                              color="red"
                              size="sm"
                              disabled={settings.ticket_types.length <= 1}
                              onClick={() => removeTicketType(index)}
                            >
                              <LuTrash2 />
                            </ActionIcon>
                          </Tooltip>
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Stack>
        </Paper>

        {/* Section 3: Staff Roles & Permissions */}
        <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
          <Paper p="lg" radius="md">
            <Stack gap="md">
              <Eyebrow>4. Moderator, Admin & Staff Role IDs</Eyebrow>
              <Text size="sm" c="dimmed">
                Configure which Discord role IDs receive automatic access to private ticket channels and staff commands.
              </Text>

              <MultiSelect
                label="Moderator Role IDs"
                description="Default: 1516016434088640544"
                searchable
                data={roleOptions}
                value={settings.moderator_role_ids}
                onChange={vals => setSettings({ ...settings, moderator_role_ids: vals })}
              />
              <Group gap="xs">
                <TextInput
                  size="xs"
                  style={{ flex: 1 }}
                  placeholder="Add Moderator Role ID (e.g. 1516016434088640544)"
                  value={newModRoleId}
                  onChange={e => setNewModRoleId(e.currentTarget.value)}
                />
                <Button
                  size="xs"
                  variant="default"
                  onClick={() => addRoleToField('moderator_role_ids', newModRoleId, () => setNewModRoleId(''))}
                >
                  Add ID
                </Button>
              </Group>

              <MultiSelect
                label="Admin Role IDs"
                description="Default: 1516016434151428186"
                searchable
                data={roleOptions}
                value={settings.admin_role_ids}
                onChange={vals => setSettings({ ...settings, admin_role_ids: vals })}
              />
              <Group gap="xs">
                <TextInput
                  size="xs"
                  style={{ flex: 1 }}
                  placeholder="Add Admin Role ID (e.g. 1516016434151428186)"
                  value={newAdminRoleId}
                  onChange={e => setNewAdminRoleId(e.currentTarget.value)}
                />
                <Button
                  size="xs"
                  variant="default"
                  onClick={() => addRoleToField('admin_role_ids', newAdminRoleId, () => setNewAdminRoleId(''))}
                >
                  Add ID
                </Button>
              </Group>

              <MultiSelect
                label="Additional Staff / Support Role IDs (Optional)"
                searchable
                data={roleOptions}
                value={settings.extra_staff_role_ids}
                onChange={vals => setSettings({ ...settings, extra_staff_role_ids: vals })}
              />
              <Group gap="xs">
                <TextInput
                  size="xs"
                  style={{ flex: 1 }}
                  placeholder="Add Extra Staff Role ID"
                  value={newExtraRoleId}
                  onChange={e => setNewExtraRoleId(e.currentTarget.value)}
                />
                <Button
                  size="xs"
                  variant="default"
                  onClick={() => addRoleToField('extra_staff_role_ids', newExtraRoleId, () => setNewExtraRoleId(''))}
                >
                  Add ID
                </Button>
              </Group>
            </Stack>
          </Paper>

          <Paper p="lg" radius="md">
            <Stack gap="md">
              <Eyebrow>5. Permissions & Access Rules</Eyebrow>
              <Text size="sm" c="dimmed">
                Control who can create, claim, manage, request closure, and cancel pending closures.
              </Text>

              <Select
                label="Who can create tickets?"
                data={[
                  { value: 'everyone', label: 'All server members' },
                  { value: 'roles', label: 'Only members with specific roles' },
                ]}
                value={settings.permissions.create}
                onChange={val =>
                  setSettings({
                    ...settings,
                    permissions: { ...settings.permissions, create: (val as 'everyone' | 'roles') || 'everyone' },
                  })
                }
              />

              {settings.permissions.create === 'roles' && (
                <MultiSelect
                  label="Allowed Ticket Creator Roles"
                  searchable
                  data={roleOptions}
                  value={settings.permissions.allowed_create_role_ids}
                  onChange={vals =>
                    setSettings({
                      ...settings,
                      permissions: { ...settings.permissions, allowed_create_role_ids: vals },
                    })
                  }
                />
              )}

              <Select
                label="Who can claim & release tickets? (/ticket claim)"
                data={[
                  { value: 'staff_and_admin', label: 'Moderators, Staff, and Administrators' },
                  { value: 'admin_only', label: 'Administrators only' },
                ]}
                value={settings.permissions.claim}
                onChange={val =>
                  setSettings({
                    ...settings,
                    permissions: { ...settings.permissions, claim: (val as any) || 'staff_and_admin' },
                  })
                }
              />

              <Select
                label="Who can manage tickets? (/ticket add, remove, set-priority)"
                data={[
                  { value: 'staff_and_admin', label: 'Moderators, Staff, and Administrators' },
                  { value: 'admin_only', label: 'Administrators only' },
                ]}
                value={settings.permissions.manage}
                onChange={val =>
                  setSettings({
                    ...settings,
                    permissions: { ...settings.permissions, manage: (val as any) || 'staff_and_admin' },
                  })
                }
              />

              <Select
                label="Who can request ticket closure? (/ticket close-request)"
                data={[
                  { value: 'owner_and_staff', label: 'Ticket Owner, Staff, and Administrators' },
                  { value: 'staff_and_admin', label: 'Staff and Administrators only' },
                  { value: 'admin_only', label: 'Administrators only' },
                ]}
                value={settings.permissions.close_request}
                onChange={val =>
                  setSettings({
                    ...settings,
                    permissions: { ...settings.permissions, close_request: (val as any) || 'owner_and_staff' },
                  })
                }
              />

              <Select
                label="Who can cancel a pending closure? (Cancel Closure / /ticket close-cancel)"
                data={[
                  { value: 'owner_and_staff', label: 'Ticket Owner and Staff' },
                  { value: 'staff_and_admin', label: 'Staff and Administrators only' },
                  { value: 'admin_only', label: 'Administrators only' },
                ]}
                value={settings.permissions.close_cancel}
                onChange={val =>
                  setSettings({
                    ...settings,
                    permissions: { ...settings.permissions, close_cancel: (val as any) || 'owner_and_staff' },
                  })
                }
              />
            </Stack>
          </Paper>
        </SimpleGrid>

        {/* Section 4: Priorities, Closure Delays & Transcripts */}
        <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
          <Paper p="lg" radius="md">
            <Stack gap="md">
              <Eyebrow>6. Priorities & Closure Delays</Eyebrow>
              <Select
                label="Default Priority for New Tickets"
                data={settings.available_priorities.map(p => ({ value: p, label: p }))}
                value={settings.default_priority}
                onChange={val => {
                  if (val) setSettings({ ...settings, default_priority: val });
                }}
              />

              <Box>
                <Text size="sm" fw={600} mb={6}>
                  Available Priority Levels (/ticket set-priority)
                </Text>
                <Checkbox.Group
                  value={settings.available_priorities}
                  onChange={vals => {
                    if (!vals.length) return;
                    const nextDefault = vals.includes(settings.default_priority) ? settings.default_priority : vals[0];
                    setSettings({
                      ...settings,
                      available_priorities: vals,
                      default_priority: nextDefault,
                    });
                  }}
                >
                  <Group gap="md">
                    {allPriorities.map(p => (
                      <Checkbox key={p} value={p} label={p} />
                    ))}
                  </Group>
                </Checkbox.Group>
              </Box>

              <Divider />

              <Box>
                <Text size="sm" fw={600} mb={6}>
                  Available Closure Delays (/ticket close-request)
                </Text>
                <Checkbox.Group
                  value={settings.available_close_delays}
                  onChange={vals => {
                    if (!vals.length) return;
                    setSettings({ ...settings, available_close_delays: vals });
                  }}
                >
                  <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="xs">
                    {allCloseDelays.map(d => (
                      <Checkbox key={d.key} value={d.key} label={`${d.label} (${d.key})`} />
                    ))}
                  </SimpleGrid>
                </Checkbox.Group>
                <Text size="xs" c="dimmed" mt={4}>
                  When closure is requested, members and staff can click <b>Cancel Closure</b> or <b>Close Now</b> (or run <code>/ticket close-now</code>) to immediately archive and delete the channel.
                </Text>
              </Box>
            </Stack>
          </Paper>

          <Paper p="lg" radius="md">
            <Stack gap="md">
              <Eyebrow>7. Transcript Storage & Safety Settings</Eyebrow>
              <Text size="sm" c="dimmed">
                Ticket channels are never deleted until their full transcript has been permanently saved and verified in the database.
              </Text>

              <Switch
                label="Save attachment filenames and URLs in transcripts"
                checked={settings.transcript_include_attachments}
                onChange={e => setSettings({ ...settings, transcript_include_attachments: e.currentTarget.checked })}
              />

              <Switch
                label="Archive private staff notes thread separately for Website Administrators"
                description="Private notes are stored separately from the conversation and visible only to website administrators."
                checked={settings.transcript_include_staff_notes}
                onChange={e => setSettings({ ...settings, transcript_include_staff_notes: e.currentTarget.checked })}
              />

              <TextInput
                label="Transcript Log Discord Channel ID (Optional)"
                description="Optional Discord channel ID for ticket closure audit notifications"
                placeholder="Leave blank to use default ticket log channel"
                value={settings.transcript_log_channel_id || ''}
                onChange={e =>
                  setSettings({
                    ...settings,
                    transcript_log_channel_id: e.currentTarget.value.trim() || null,
                  })
                }
              />
            </Stack>
          </Paper>
        </SimpleGrid>

        {/* Section 8: Discord Ticket Activity & Audit Logging Channels */}
        <Paper p="lg" radius="md">
          <Stack gap="md">
            <Box>
              <Eyebrow>8. Discord Ticket Activity & Audit Logging Channels</Eyebrow>
              <Text size="sm" c="dimmed">
                Configure dedicated Discord channels where ticket activity events are logged in real-time. Changes are applied by the bot immediately without redeployment.
              </Text>
            </Box>

            <SimpleGrid cols={{ base: 1, md: 3 }} spacing="lg">
              {/* Channel 1: Tickets Opened */}
              <Paper p="md" radius="sm" withBorder>
                <Stack gap="xs">
                  <Group justify="space-between" align="center">
                    <Text size="sm" fw={600}>
                      🎫 Tickets Opened Channel
                    </Text>
                    <Badge size="xs" color="green" variant="light">
                      Default: 1559560039486726194
                    </Badge>
                  </Group>
                  <Text size="xs" c="dimmed">
                    Logged when a member opens a ticket: ID, member, priority, category, channel link, and timestamp.
                  </Text>
                  {channels.length > 0 && (
                    <Select
                      size="xs"
                      label="Select Channel"
                      placeholder="Search channels…"
                      searchable
                      clearable
                      data={channels.map(c => ({
                        value: c.id,
                        label: `#${c.name}${c.category ? ` (${c.category})` : ''}`,
                      }))}
                      value={channels.some(c => c.id === settings.log_channel_opened_id) ? settings.log_channel_opened_id : null}
                      onChange={val => setSettings({ ...settings, log_channel_opened_id: val || null })}
                    />
                  )}
                  <TextInput
                    size="xs"
                    label="Channel ID"
                    placeholder="1559560039486726194"
                    value={settings.log_channel_opened_id || ''}
                    onChange={e => setSettings({ ...settings, log_channel_opened_id: e.currentTarget.value.trim() || null })}
                  />
                </Stack>
              </Paper>

              {/* Channel 2: Tickets Closed */}
              <Paper p="md" radius="sm" withBorder>
                <Stack gap="xs">
                  <Group justify="space-between" align="center">
                    <Text size="sm" fw={600}>
                      🔒 Tickets Closed Channel
                    </Text>
                    <Badge size="xs" color="red" variant="light">
                      Default: 1559560097850458112
                    </Badge>
                  </Group>
                  <Text size="xs" c="dimmed">
                    Logged when a ticket is closed: ID, who closed it, who was in it (owner, claimant, members), duration open, and reason.
                  </Text>
                  {channels.length > 0 && (
                    <Select
                      size="xs"
                      label="Select Channel"
                      placeholder="Search channels…"
                      searchable
                      clearable
                      data={channels.map(c => ({
                        value: c.id,
                        label: `#${c.name}${c.category ? ` (${c.category})` : ''}`,
                      }))}
                      value={channels.some(c => c.id === settings.log_channel_closed_id) ? settings.log_channel_closed_id : null}
                      onChange={val => setSettings({ ...settings, log_channel_closed_id: val || null })}
                    />
                  )}
                  <TextInput
                    size="xs"
                    label="Channel ID"
                    placeholder="1559560097850458112"
                    value={settings.log_channel_closed_id || ''}
                    onChange={e => setSettings({ ...settings, log_channel_closed_id: e.currentTarget.value.trim() || null })}
                  />
                </Stack>
              </Paper>

              {/* Channel 3: Ticket Notes Created */}
              <Paper p="md" radius="sm" withBorder>
                <Stack gap="xs">
                  <Group justify="space-between" align="center">
                    <Text size="sm" fw={600}>
                      📝 Ticket Notes Created Channel
                    </Text>
                    <Badge size="xs" color="yellow" variant="light">
                      Default: 1559560185813663905
                    </Badge>
                  </Group>
                  <Text size="xs" c="dimmed">
                    Logged when private staff notes are created: ticket ID, staff member who opened them, and timestamp. Messages sent inside remain private.
                  </Text>
                  {channels.length > 0 && (
                    <Select
                      size="xs"
                      label="Select Channel"
                      placeholder="Search channels…"
                      searchable
                      clearable
                      data={channels.map(c => ({
                        value: c.id,
                        label: `#${c.name}${c.category ? ` (${c.category})` : ''}`,
                      }))}
                      value={channels.some(c => c.id === settings.log_channel_notes_id) ? settings.log_channel_notes_id : null}
                      onChange={val => setSettings({ ...settings, log_channel_notes_id: val || null })}
                    />
                  )}
                  <TextInput
                    size="xs"
                    label="Channel ID"
                    placeholder="1559560185813663905"
                    value={settings.log_channel_notes_id || ''}
                    onChange={e => setSettings({ ...settings, log_channel_notes_id: e.currentTarget.value.trim() || null })}
                  />
                </Stack>
              </Paper>
            </SimpleGrid>
          </Stack>
        </Paper>
      </Stack>
    </>
  );
}
