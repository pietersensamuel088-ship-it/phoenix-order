import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Center,
  Collapse,
  CopyButton,
  Divider,
  Drawer,
  FileInput,
  Grid,
  Group,
  Image,
  Loader,
  Modal,
  Paper,
  Progress,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Tabs,
  Text,
  TextInput,
  Textarea,
  ThemeIcon,
  Title,
  Tooltip,
} from '@mantine/core';
import {
  LuArchive,
  LuClipboardCheck,
  LuTriangleAlert,
  LuCamera,
  LuCheck,
  LuCircleCheck,
  LuClock,
  LuCopy,
  LuExternalLink,
  LuFileText,
  LuFilter,
  LuHistory,
  LuHouse,
  LuInfo,
  LuPlus,
  LuRefreshCw,
  LuSearch,
  LuShieldAlert,
  LuShieldCheck,
  LuTrash2,
  LuUpload,
  LuUsers,
  LuX,
} from 'react-icons/lu';
import { api, Row } from '../lib/api';
import { confirmAction, notify } from '../app/ui';

export interface ChecklistItem {
  id: string;
  rule_number: string;
  title: string;
  description: string;
  rule_url: string;
  category?: string;
  status: 'compliant' | 'issue' | 'pending';
  note?: string;
  needs_fixing?: boolean;
  verified_at?: string | null;
  verified_by?: string | null;
}

export const CATEGORY_MAP: Record<
  string,
  { label: string; icon: string; color: string; description: string }
> = {
  entrance: {
    label: 'Entrance & Walkway',
    icon: '🚪',
    color: 'cyan',
    description: 'Pathways, one walkway to loot, real-world doors, and spacing',
  },
  fading_doors: {
    label: 'Fading Doors & Keypads',
    icon: '🔢',
    color: 'blue',
    description: 'Max fading doors limit, visible keypad placement, and open timers',
  },
  defenses: {
    label: 'Defenses & Visibility',
    icon: '🛡️',
    color: 'orange',
    description: 'Shooting windows, crop circles, material opacity, and headshot rules',
  },
  location: {
    label: 'Location & Territory',
    icon: '📍',
    color: 'yellow',
    description: 'Territory flag accessibility, non-owned build bounds, and entity locks',
  },
  megabase: {
    label: 'Megabase Rules',
    icon: '🏰',
    color: 'violet',
    description: 'Party player limits (6-15), 3 max buildings, Mod+ approval, and gang area',
  },
  general: {
    label: 'General Base Rules',
    icon: '📋',
    color: 'gray',
    description: 'Standard DarkRP building and inspection requirements',
  },
};

export const CATEGORY_ORDER = ['entrance', 'fading_doors', 'defenses', 'location', 'megabase', 'general'];

export function getItemCategory(item: ChecklistItem): string {
  if (item.category && CATEGORY_MAP[item.category]) return item.category;
  const num = item.rule_number || '';
  if (num.includes('4.1') || num.includes('4.2') || num.includes('4.3') || num.includes('4.6')) return 'entrance';
  if (num.includes('4.4') || num.includes('4.5') || num.includes('4.7') || num.includes('4.8') || num.includes('4.9') || num.includes('4.10')) return 'fading_doors';
  if (num.includes('4.11') || num.includes('4.13') || num.includes('4.14') || num.includes('4.15') || num.includes('4.16') || num.includes('4.17') || num.includes('4.18')) return 'defenses';
  if (num.includes('4.12') || num.includes('4.19')) return 'location';
  if (num.includes('Megabase') || item.id.includes('megabase')) return 'megabase';
  return 'general';
}

export interface BaseCheckImage {
  id: number;
  filename: string;
  image_type: string;
  byte_size: number;
  created_by_id: number;
  created_by_name: string;
  created_at: string;
}

export interface RecheckEvent {
  timestamp: string;
  action: string;
  staff_id: number;
  staff_name: string;
  status_before?: string;
  status_after?: string;
  notes?: string;
  filename?: string;
  byte_size?: number;
  summary?: {
    total: number;
    compliant: number;
    issues_count: number;
    pending_count: number;
    outstanding_issues: { id: string; rule_number: string; title: string; note: string }[];
  };
}

export interface BaseCheckSummary {
  id: number;
  base_type: 'normal' | 'megabase';
  owner_name?: string | null;
  steam_id64?: string | null;
  reset_period?: string | null;
  status: 'in_progress' | 'issues_found' | 'awaiting_recheck' | 'passed';
  notes?: string | null;
  total_items: number;
  compliant_count: number;
  issues_count: number;
  pending_count: number;
  outstanding_issues: { id: string; rule_number: string; title: string; note: string }[];
  image_count: number;
  created_by_id: number;
  created_by_name: string;
  last_checked_by_id?: number | null;
  last_checked_by_name?: string | null;
  last_checked_at?: string | null;
  created_at: string;
  updated_at: string;
  is_active_reset?: boolean;
  reset_cycle_start?: string;
  reset_cycle_end?: string;
}

export interface BaseCheckDetail extends BaseCheckSummary {
  items: ChecklistItem[];
  recheck_history: RecheckEvent[];
  images: BaseCheckImage[];
}

export interface BaseCheckStats {
  total: number;
  active_count?: number;
  past_count?: number;
  in_progress: number;
  issues_found: number;
  awaiting_recheck: number;
  passed: number;
  reset_cycle_start?: string;
  reset_cycle_end?: string;
}

const STATUS_CONFIG: Record<
  string,
  { label: string; color: string; icon: React.ReactNode; bg: string; border: string }
> = {
  in_progress: {
    label: 'In Progress',
    color: 'blue',
    icon: <LuClock size={14} />,
    bg: 'rgba(34, 139, 230, 0.12)',
    border: 'rgba(34, 139, 230, 0.35)',
  },
  issues_found: {
    label: 'Issues Found',
    color: 'red',
    icon: <LuTriangleAlert size={14} />,
    bg: 'rgba(250, 82, 82, 0.12)',
    border: 'rgba(250, 82, 82, 0.35)',
  },
  awaiting_recheck: {
    label: 'Awaiting Recheck',
    color: 'orange',
    icon: <LuRefreshCw size={14} />,
    bg: 'rgba(253, 126, 20, 0.12)',
    border: 'rgba(253, 126, 20, 0.35)',
  },
  passed: {
    label: 'Passed',
    color: 'green',
    icon: <LuCircleCheck size={14} />,
    bg: 'rgba(64, 192, 87, 0.12)',
    border: 'rgba(64, 192, 87, 0.35)',
  },
};

const BASE_TYPE_CONFIG: Record<
  string,
  { label: string; color: string; doors: string; rulesInfo: string }
> = {
  normal: {
    label: 'Normal Base',
    color: 'cyan',
    doors: 'Max 4 fading doors',
    rulesInfo: 'Standard base limits, max 4 keypad fading doors, 2x2 spacing, max 4 turns.',
  },
  megabase: {
    label: 'Megabase',
    color: 'violet',
    doors: 'Max 3 fading doors',
    rulesInfo: '6-15 players in single party, Mod+ approval, max 3 buildings, max 3 fading doors, gang area limit.',
  },
};

const formatRelativeTime = (isoString?: string | null) => {
  if (!isoString) return 'Never';
  const date = new Date(isoString);
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return date.toLocaleDateString();
};

function ChecklistRow({
  item,
  onChange,
}: {
  item: ChecklistItem;
  onChange: (status: 'compliant' | 'issue' | 'pending', note?: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const isIssue = item.status === 'issue' || item.needs_fixing;
  const isCompliant = item.status === 'compliant';

  return (
    <Paper
      p="xs"
      radius="sm"
      withBorder
      style={{
        backgroundColor: isIssue
          ? 'rgba(250, 82, 82, 0.08)'
          : isCompliant
          ? 'rgba(64, 192, 87, 0.05)'
          : 'rgba(28, 23, 22, 0.45)',
        borderColor: isIssue
          ? 'rgba(250, 82, 82, 0.4)'
          : isCompliant
          ? 'rgba(64, 192, 87, 0.3)'
          : 'rgba(255, 255, 255, 0.07)',
        transition: 'border-color 0.15s ease, background-color 0.15s ease',
      }}
    >
      <Group justify="space-between" align="center" wrap="nowrap" gap="sm">
        {/* Left: Rule info */}
        <Box style={{ flex: 1, minWidth: 0 }}>
          <Group gap={6} align="center" wrap="nowrap">
            <Badge size="xs" color={isIssue ? 'red' : isCompliant ? 'green' : 'gray'} variant="light">
              {item.rule_number}
            </Badge>
            <Text fw={600} fz="xs" c="#f4e9e2" truncate>
              {item.title}
            </Text>
            <Tooltip label="Toggle full rule text" withArrow>
              <ActionIcon
                size="xs"
                variant="subtle"
                color={expanded ? 'ember' : 'gray'}
                onClick={() => setExpanded(p => !p)}
              >
                <LuInfo size={13} />
              </ActionIcon>
            </Tooltip>
            {item.rule_url && (
              <Tooltip label="Open rule at rules.mty.gg" withArrow>
                <ActionIcon
                  size="xs"
                  variant="subtle"
                  color="gray"
                  component="a"
                  href={item.rule_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <LuExternalLink size={12} />
                </ActionIcon>
              </Tooltip>
            )}
          </Group>
        </Box>

        {/* Right: Compact 3-state Segmented Toggle */}
        <SegmentedControl
          size="xs"
          value={item.status}
          onChange={(val: any) => onChange(val)}
          data={[
            {
              label: (
                <Group gap={4} px={2}>
                  <LuCheck size={12} color={item.status === 'compliant' ? '#51cf66' : undefined} />
                  <span>Pass</span>
                </Group>
              ),
              value: 'compliant',
            },
            {
              label: (
                <Group gap={4} px={2}>
                  <LuTriangleAlert size={12} color={item.status === 'issue' ? '#ff6b6b' : undefined} />
                  <span>Issue</span>
                </Group>
              ),
              value: 'issue',
            },
            {
              label: <span style={{ opacity: item.status === 'pending' ? 1 : 0.6 }}>Pending</span>,
              value: 'pending',
            },
          ]}
        />
      </Group>

      {/* Expandable description */}
      <Collapse expanded={expanded}>
        <Box pt={6} pb={2} px={2}>
          <Text fz="xs" c="dimmed" style={{ lineHeight: 1.4 }}>
            {item.description}
          </Text>
          {item.verified_at && (
            <Text fz={10} c="dimmed" mt={4}>
              Verified by {item.verified_by || 'Staff'} ({formatRelativeTime(item.verified_at)})
            </Text>
          )}
        </Box>
      </Collapse>

      {/* Inline Issue Note Editor (when marked Issue) */}
      {isIssue && (
        <Box mt={6} pt={6} style={{ borderTop: '1px solid rgba(250, 82, 82, 0.25)' }}>
          <TextInput
            size="xs"
            placeholder="Describe what rule violation exists & how player must fix it..."
            value={item.note || ''}
            onChange={e => onChange('issue', e.currentTarget.value)}
            error={!item.note ? 'Please specify what needs fixing' : false}
            rightSection={
              item.note ? (
                <ActionIcon size="xs" variant="subtle" color="gray" onClick={() => onChange('issue', '')}>
                  <LuX size={12} />
                </ActionIcon>
              ) : null
            }
          />
        </Box>
      )}
    </Paper>
  );
}

export function BaseChecklistsPage({ me, canAdmin }: { me?: Row; canAdmin: boolean }) {
  const [checks, setChecks] = useState<BaseCheckSummary[]>([]);
  const [stats, setStats] = useState<BaseCheckStats>({
    total: 0,
    in_progress: 0,
    issues_found: 0,
    awaiting_recheck: 0,
    passed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [resetFilter, setResetFilter] = useState('all');
  const [periodMode, setPeriodMode] = useState<'active' | 'past' | 'all'>('active');

  const [nowUtc, setNowUtc] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowUtc(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  const resetCountdownText = useMemo(() => {
    // 7:00 AM GMT+2 is 05:00 UTC
    const now = new Date(nowUtc);
    const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 5, 0, 0, 0));
    if (now.getTime() >= target.getTime()) {
      target.setUTCDate(target.getUTCDate() + 1);
    }
    const diffMs = target.getTime() - now.getTime();
    const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));
    const diffMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    return `Next restart in ${diffHrs}h ${diffMins}m (7:00 AM GMT+2)`;
  }, [nowUtc]);

  // Modals & Drawers
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [activeCheckId, setActiveCheckId] = useState<number | null>(null);
  const [detail, setDetail] = useState<BaseCheckDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<string | null>('checklist');
  const [itemFilter, setItemFilter] = useState<'all' | 'issue' | 'pending' | 'compliant'>('all');

  // Create form state
  const [newBaseType, setNewBaseType] = useState<'normal' | 'megabase'>('normal');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newSteamId, setNewSteamId] = useState('');
  const [newResetPeriod, setNewResetPeriod] = useState('Active Reset');
  const [newNotes, setNewNotes] = useState('');
  const [newImages, setNewImages] = useState<File[]>([]);
  const [creating, setCreating] = useState(false);

  // Detail editor state
  const [draftItems, setDraftItems] = useState<ChecklistItem[]>([]);
  const [draftNotes, setDraftNotes] = useState('');
  const [draftOwnerName, setDraftOwnerName] = useState('');
  const [draftSteamId, setDraftSteamId] = useState('');
  const [draftResetPeriod, setDraftResetPeriod] = useState('');
  const [draftStatus, setDraftStatus] = useState<string>('in_progress');
  const [savingDetail, setSavingDetail] = useState(false);

  // Recheck form
  const [recheckNotes, setRecheckNotes] = useState('');
  const [recheckStatus, setRecheckStatus] = useState('in_progress');
  const [recordingRecheck, setRecordingRecheck] = useState(false);

  // Image upload
  const [uploadingImage, setUploadingImage] = useState(false);
  const [previewImage, setPreviewImage] = useState<{ url: string; filename: string } | null>(null);

  // Load checks
  const loadChecks = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (typeFilter !== 'all') params.set('base_type', typeFilter);
      if (resetFilter !== 'all') params.set('reset_period', resetFilter);
      if (periodMode !== 'all') params.set('period_mode', periodMode);

      const query = params.toString() ? `?${params.toString()}` : '';
      const res = await api(`/base-checks${query}`);
      setChecks(res.checks || []);
      setStats(
        res.stats || {
          total: 0,
          active_count: 0,
          past_count: 0,
          in_progress: 0,
          issues_found: 0,
          awaiting_recheck: 0,
          passed: 0,
        }
      );
    } catch (err: any) {
      notify.error(err.message || 'Failed to load base checks');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, typeFilter, resetFilter, periodMode]);

  useEffect(() => {
    loadChecks();
  }, [loadChecks]);

  // Load single check detail
  const loadCheckDetail = useCallback(async (id: number) => {
    setDetailLoading(true);
    try {
      const res: BaseCheckDetail = await api(`/base-checks/${id}`);
      setDetail(res);
      setDraftItems(res.items || []);
      setDraftNotes(res.notes || '');
      setDraftOwnerName(res.owner_name || '');
      setDraftSteamId(res.steam_id64 || '');
      setDraftResetPeriod(res.reset_period || '');
      setDraftStatus(res.status);
      setRecheckStatus(res.status);
    } catch (err: any) {
      notify.error(err.message || 'Failed to load check details');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const openInspection = (id: number) => {
    setActiveCheckId(id);
    setActiveTab('checklist');
    loadCheckDetail(id);
  };

  const closeInspection = () => {
    setActiveCheckId(null);
    setDetail(null);
  };

  // Submit Create Base Check
  const handleCreateSubmit = async () => {
    if (!newBaseType) {
      notify.error('Base type is required');
      return;
    }
    if (newSteamId.trim() && !/^\d{17}$/.test(newSteamId.trim())) {
      notify.error('SteamID64 must be a 17-digit numeric string (e.g. 76561198...)');
      return;
    }

    setCreating(true);
    try {
      const payload: Row = {
        base_type: newBaseType,
        owner_name: newOwnerName.trim() || null,
        steam_id64: newSteamId.trim() || null,
        reset_period: newResetPeriod.trim() || null,
        notes: newNotes.trim() || null,
      };

      const res = await api('/base-checks', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      // Upload screenshots if provided
      if (newImages.length > 0 && res.id) {
        for (const file of newImages) {
          const form = new FormData();
          form.append('file', file);
          try {
            await api(`/base-checks/${res.id}/images`, {
              method: 'POST',
              body: form,
            });
          } catch (e: any) {
            notify.error(`Failed to upload ${file.name}: ${e.message}`);
          }
        }
      }

      notify.success('Base inspection checklist created');
      setCreateModalOpen(false);
      // Reset form
      setNewOwnerName('');
      setNewSteamId('');
      setNewNotes('');
      setNewImages([]);
      // Refresh list and open newly created check
      await loadChecks();
      if (res.id) {
        openInspection(res.id);
      }
    } catch (err: any) {
      notify.error(err.message || 'Failed to create base check');
    } finally {
      setCreating(false);
    }
  };

  // Handle draft item change
  const handleItemStatusChange = (
    itemId: string,
    status: 'compliant' | 'issue' | 'pending',
    note?: string
  ) => {
    setDraftItems(prev =>
      prev.map(it => {
        if (it.id !== itemId) return it;
        return {
          ...it,
          status,
          note: note !== undefined ? note : it.note,
          needs_fixing: status === 'issue',
        };
      })
    );
  };

  // Quick mark all pending as compliant
  const handleQuickMarkAllCompliant = async () => {
    const ok = await confirmAction({
      title: 'Mark All Compliant',
      message: 'Are you sure you want to mark all remaining items as verified compliant? Use this only after completing a full on-site physical inspection.',
      confirmLabel: 'Mark Compliant',
    });
    if (!ok) return;
    setDraftItems(prev =>
      prev.map(it => (it.status === 'issue' ? it : { ...it, status: 'compliant' }))
    );
    notify.info('All pending rules marked as compliant. Click "Save Checklist Changes" to save.');
  };

  // Quick mark an entire category of rules as compliant
  const handlePassCategory = (categoryKey: string) => {
    const catLabel = CATEGORY_MAP[categoryKey]?.label || categoryKey;
    setDraftItems(prev =>
      prev.map(it => {
        const cat = getItemCategory(it);
        if (cat === categoryKey && it.status !== 'issue') {
          return {
            ...it,
            status: 'compliant',
            verified_at: new Date().toISOString(),
            verified_by: me?.display_name || me?.username || 'Staff',
          };
        }
        return it;
      })
    );
    notify.info(`All pending rules in "${catLabel}" marked as Pass.`);
  };

  // Save Checklist Updates
  const handleSaveChecklist = async () => {
    if (!detail) return;
    const issuesCount = draftItems.filter(it => it.status === 'issue' || it.needs_fixing).length;
    const compliantCount = draftItems.filter(it => it.status === 'compliant').length;
    const totalCount = draftItems.length;

    if (draftStatus === 'passed') {
      if (issuesCount > 0) {
        notify.error('Official server rules prohibit passing a base with unresolved issues.');
        return;
      }
      if (compliantCount < totalCount) {
        notify.error('All checklist rules must be verified compliant before passing.');
        return;
      }
    }

    setSavingDetail(true);
    try {
      const payload: Row = {
        owner_name: draftOwnerName.trim() || null,
        steam_id64: draftSteamId.trim() || null,
        reset_period: draftResetPeriod.trim() || null,
        notes: draftNotes.trim() || null,
        status: draftStatus,
        items: draftItems.map(it => ({
          id: it.id,
          status: it.status,
          note: it.note || '',
          needs_fixing: it.needs_fixing,
        })),
      };

      const updated = await api(`/base-checks/${detail.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });

      setDetail(updated);
      setDraftItems(updated.items || []);
      setDraftStatus(updated.status);
      notify.success('Base inspection saved');
      loadChecks();
    } catch (err: any) {
      notify.error(err.message || 'Failed to save base check');
    } finally {
      setSavingDetail(false);
    }
  };

  // Record Recheck
  const handleRecordRecheck = async () => {
    if (!detail) return;
    const issuesCount = draftItems.filter(it => it.status === 'issue' || it.needs_fixing).length;
    const compliantCount = draftItems.filter(it => it.status === 'compliant').length;
    const totalCount = draftItems.length;

    if (recheckStatus === 'passed') {
      if (issuesCount > 0) {
        notify.error('A base cannot be marked as Passed while rule issues remain unresolved.');
        return;
      }
      if (compliantCount < totalCount) {
        notify.error('All checklist rules must be verified compliant before passing.');
        return;
      }
    }

    setRecordingRecheck(true);
    try {
      const payload: Row = {
        notes: recheckNotes.trim() || 'Recheck performed',
        status: recheckStatus,
        items: draftItems.map(it => ({
          id: it.id,
          status: it.status,
          note: it.note || '',
          needs_fixing: it.needs_fixing,
        })),
      };

      const updated = await api(`/base-checks/${detail.id}/recheck`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setDetail(updated);
      setDraftItems(updated.items || []);
      setDraftStatus(updated.status);
      setRecheckNotes('');
      notify.success('Recheck inspection logged successfully');
      loadChecks();
    } catch (err: any) {
      notify.error(err.message || 'Failed to record recheck');
    } finally {
      setRecordingRecheck(false);
    }
  };

  // Upload Screenshot in detail drawer
  const handleImageUpload = async (file: File | null) => {
    if (!file || !detail) return;
    if (file.size > 5 * 1024 * 1024) {
      notify.error('Image must be 5 MB or smaller');
      return;
    }

    setUploadingImage(true);
    const form = new FormData();
    form.append('file', file);
    try {
      await api(`/base-checks/${detail.id}/images`, {
        method: 'POST',
        body: form,
      });
      notify.success('Screenshot uploaded');
      loadCheckDetail(detail.id);
      loadChecks();
    } catch (err: any) {
      notify.error(err.message || 'Failed to upload screenshot');
    } finally {
      setUploadingImage(false);
    }
  };

  // Delete Screenshot
  const handleDeleteImage = async (imageId: number) => {
    if (!detail) return;
    const ok = await confirmAction({
      title: 'Delete Screenshot',
      message: 'Are you sure you want to delete this screenshot?',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/base-checks/${detail.id}/images/${imageId}`, {
        method: 'DELETE',
      });
      notify.info('Screenshot deleted');
      loadCheckDetail(detail.id);
      loadChecks();
    } catch (err: any) {
      notify.error(err.message || 'Failed to delete screenshot');
    }
  };

  // Delete Check
  const handleDeleteCheck = async (checkId: number) => {
    const ok = await confirmAction({
      title: 'Delete Base Check',
      message: 'Are you sure you want to permanently delete this base check and all associated images and recheck history?',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/base-checks/${checkId}`, {
        method: 'DELETE',
      });
      notify.info('Base check deleted');
      if (activeCheckId === checkId) {
        closeInspection();
      }
      loadChecks();
    } catch (err: any) {
      notify.error(err.message || 'Failed to delete base check');
    }
  };

  // Copy issues list to clipboard for player / Discord
  const handleCopyIssuesText = () => {
    if (!detail) return;
    const issues = draftItems.filter(it => it.status === 'issue' || it.needs_fixing);
    if (issues.length === 0) {
      notify.info('No outstanding issues on this base.');
      return;
    }
    const lines = [
      `🏰 **Phoenix Order Base Inspection Report**`,
      `**Base Type:** ${detail.base_type === 'megabase' ? 'Megabase' : 'Normal Base'}`,
      detail.owner_name ? `**Owner:** ${detail.owner_name}` : null,
      detail.steam_id64 ? `**SteamID64:** \`${detail.steam_id64}\`` : null,
      `**Status:** ⚠️ Issues Found (${issues.length} item${issues.length === 1 ? '' : 's'} need fixing)`,
      `\n**Required Fixes (Official Server Rules https://rules.mty.gg):**`,
      ...issues.map(
        (it, idx) =>
          `${idx + 1}. **${it.rule_number} - ${it.title}**\n   ${it.note || 'Non-compliant with rule specification.'}\n   *Ref:* ${it.rule_url}`
      ),
      `\nPlease update your base and notify staff or request a recheck once resolved!`,
    ]
      .filter(Boolean)
      .join('\n');

    navigator.clipboard.writeText(lines);
    notify.success('Formatted issues copied to clipboard for Discord / Chat!');
  };

  // Filtered draft items for detail drawer
  const visibleItems = useMemo(() => {
    if (itemFilter === 'all') return draftItems;
    if (itemFilter === 'issue') return draftItems.filter(it => it.status === 'issue' || it.needs_fixing);
    if (itemFilter === 'compliant') return draftItems.filter(it => it.status === 'compliant');
    return draftItems.filter(it => it.status === 'pending');
  }, [draftItems, itemFilter]);

  // Group visible items by category
  const groupedVisibleItems = useMemo(() => {
    const groups: Record<string, ChecklistItem[]> = {};
    visibleItems.forEach(item => {
      const cat = getItemCategory(item);
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(item);
    });
    return groups;
  }, [visibleItems]);

  // Derived counts for draft items
  const draftCompliantCount = draftItems.filter(it => it.status === 'compliant').length;
  const draftIssuesCount = draftItems.filter(it => it.status === 'issue' || it.needs_fixing).length;
  const draftTotal = draftItems.length;
  const draftHasUnresolvedIssues = draftIssuesCount > 0;
  const draftIsFullyCompliant = draftTotal > 0 && draftCompliantCount === draftTotal;

  // Extract distinct reset periods for filter dropdown
  const resetPeriods = useMemo(() => {
    const set = new Set<string>();
    checks.forEach(c => {
      if (c.reset_period) set.add(c.reset_period);
    });
    return Array.from(set);
  }, [checks]);

  return (
    <Box p="md" className="po-base-checklists-root">
      {/* Header */}
      <Paper p="lg" radius="md" mb="lg" className="po-glass-panel" withBorder>
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="md">
          <Box>
            <Group gap="xs">
              <ThemeIcon size={34} radius="md" color="ember" variant="light">
                <LuClipboardCheck size={20} />
              </ThemeIcon>
              <Box>
                <Title order={2} fz={{ base: 22, sm: 26 }} fw={700} c="#f4e9e2">
                  Base Checklists
                </Title>
                <Text fz="sm" c="dimmed">
                  Official rule compliance inspection and tracking for Normal Bases & Megabases across resets
                </Text>
              </Box>
            </Group>
          </Box>
          <Group gap="sm">
            <Button
              variant="default"
              leftSection={<LuRefreshCw size={16} />}
              loading={loading}
              onClick={loadChecks}
            >
              Refresh
            </Button>
            <Button
              color="ember"
              leftSection={<LuPlus size={16} />}
              onClick={() => setCreateModalOpen(true)}
            >
              New Base Check
            </Button>
          </Group>
        </Group>

        {/* Stats Row */}
        <SimpleGrid cols={{ base: 2, sm: 5 }} spacing="sm" mt="lg">
          <Paper
            p="sm"
            radius="sm"
            withBorder
            onClick={() => setStatusFilter('all')}
            style={{
              cursor: 'pointer',
              borderColor: statusFilter === 'all' ? 'var(--mantine-color-ember-6)' : undefined,
            }}
          >
            <Text fz="xs" c="dimmed" fw={600} tt="uppercase">
              Total Checks
            </Text>
            <Text fz={24} fw={700} c="#f4e9e2">
              {stats.total}
            </Text>
          </Paper>

          <Paper
            p="sm"
            radius="sm"
            withBorder
            onClick={() => setStatusFilter('in_progress')}
            style={{
              cursor: 'pointer',
              borderColor: statusFilter === 'in_progress' ? 'var(--mantine-color-blue-6)' : undefined,
            }}
          >
            <Group gap={6}>
              <LuClock size={14} color="var(--mantine-color-blue-5)" />
              <Text fz="xs" c="blue" fw={600} tt="uppercase">
                In Progress
              </Text>
            </Group>
            <Text fz={24} fw={700} c="blue">
              {stats.in_progress}
            </Text>
          </Paper>

          <Paper
            p="sm"
            radius="sm"
            withBorder
            onClick={() => setStatusFilter('issues_found')}
            style={{
              cursor: 'pointer',
              borderColor: statusFilter === 'issues_found' ? 'var(--mantine-color-red-6)' : undefined,
            }}
          >
            <Group gap={6}>
              <LuTriangleAlert size={14} color="var(--mantine-color-red-5)" />
              <Text fz="xs" c="red" fw={600} tt="uppercase">
                Issues Found
              </Text>
            </Group>
            <Text fz={24} fw={700} c="red">
              {stats.issues_found}
            </Text>
          </Paper>

          <Paper
            p="sm"
            radius="sm"
            withBorder
            onClick={() => setStatusFilter('awaiting_recheck')}
            style={{
              cursor: 'pointer',
              borderColor: statusFilter === 'awaiting_recheck' ? 'var(--mantine-color-orange-6)' : undefined,
            }}
          >
            <Group gap={6}>
              <LuRefreshCw size={14} color="var(--mantine-color-orange-5)" />
              <Text fz="xs" c="orange" fw={600} tt="uppercase">
                Awaiting Recheck
              </Text>
            </Group>
            <Text fz={24} fw={700} c="orange">
              {stats.awaiting_recheck}
            </Text>
          </Paper>

          <Paper
            p="sm"
            radius="sm"
            withBorder
            onClick={() => setStatusFilter('passed')}
            style={{
              cursor: 'pointer',
              borderColor: statusFilter === 'passed' ? 'var(--mantine-color-green-6)' : undefined,
            }}
          >
            <Group gap={6}>
              <LuCircleCheck size={14} color="var(--mantine-color-green-5)" />
              <Text fz="xs" c="green" fw={600} tt="uppercase">
                Passed
              </Text>
            </Group>
            <Text fz={24} fw={700} c="green">
              {stats.passed}
            </Text>
          </Paper>
        </SimpleGrid>
      </Paper>

      {/* Daily Reset Mode Switcher & Countdown */}
      <Paper p="sm" radius="md" mb="md" withBorder className="po-glass-panel">
        <Group justify="space-between" align="center" wrap="wrap" gap="sm">
          <SegmentedControl
            value={periodMode}
            onChange={val => setPeriodMode(val as 'active' | 'past' | 'all')}
            size="sm"
            data={[
              {
                value: 'active',
                label: (
                  <Center style={{ gap: 8 }}>
                    <LuClock size={15} />
                    <span>Active Reset (Today)</span>
                    <Badge size="xs" color="teal" variant="filled">
                      {stats.active_count ?? 0}
                    </Badge>
                  </Center>
                ),
              },
              {
                value: 'past',
                label: (
                  <Center style={{ gap: 8 }}>
                    <LuArchive size={15} />
                    <span>Past Resets (Archived)</span>
                    <Badge size="xs" color="gray" variant="filled">
                      {stats.past_count ?? 0}
                    </Badge>
                  </Center>
                ),
              },
              {
                value: 'all',
                label: (
                  <Center style={{ gap: 8 }}>
                    <span>All Checks</span>
                    <Badge size="xs" color="dark" variant="filled">
                      {stats.total}
                    </Badge>
                  </Center>
                ),
              },
            ]}
          />
          <Group gap="xs">
            <Badge color="blue" variant="dot" size="lg">
              Daily Reset 7:00 AM GMT+2
            </Badge>
            <Text fz="xs" c="dimmed">
              {resetCountdownText}
            </Text>
          </Group>
        </Group>
      </Paper>

      {/* Filter Bar */}
      <Paper p="md" radius="md" mb="md" withBorder>
        <Grid gap="sm" align="center">
          <Grid.Col span={{ base: 12, sm: 4 }}>
            <TextInput
              placeholder="Search owner, SteamID64, inspector, notes..."
              leftSection={<LuSearch size={16} />}
              value={search}
              onChange={e => setSearch(e.currentTarget.value)}
              rightSection={
                search ? (
                  <ActionIcon size="sm" variant="subtle" onClick={() => setSearch('')}>
                    <LuX size={14} />
                  </ActionIcon>
                ) : null
              }
            />
          </Grid.Col>
          <Grid.Col span={{ base: 6, sm: 2.5 }}>
            <Select
              placeholder="Base Type"
              data={[
                { value: 'all', label: 'All Base Types' },
                { value: 'normal', label: 'Normal Base' },
                { value: 'megabase', label: 'Megabase' },
              ]}
              value={typeFilter}
              onChange={v => setTypeFilter(v || 'all')}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 6, sm: 2.5 }}>
            <Select
              placeholder="Inspection Status"
              data={[
                { value: 'all', label: 'All Statuses' },
                { value: 'in_progress', label: 'In Progress' },
                { value: 'issues_found', label: 'Issues Found' },
                { value: 'awaiting_recheck', label: 'Awaiting Recheck' },
                { value: 'passed', label: 'Passed' },
              ]}
              value={statusFilter}
              onChange={v => setStatusFilter(v || 'all')}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 3 }}>
            <Group justify="flex-end" gap="xs">
              {resetPeriods.length > 0 && (
                <Select
                  placeholder="Reset Period"
                  style={{ flex: 1 }}
                  data={[{ value: 'all', label: 'All Resets' }, ...resetPeriods.map(r => ({ value: r, label: r }))]}
                  value={resetFilter}
                  onChange={v => setResetFilter(v || 'all')}
                />
              )}
              {(search || statusFilter !== 'all' || typeFilter !== 'all' || resetFilter !== 'all') && (
                <Button
                  variant="subtle"
                  size="sm"
                  color="gray"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                    setTypeFilter('all');
                    setResetFilter('all');
                  }}
                >
                  Clear
                </Button>
              )}
            </Group>
          </Grid.Col>
        </Grid>
      </Paper>

      {/* Main Inspections List */}
      {loading ? (
        <Paper p="xl" ta="center" radius="md" withBorder>
          <Loader size="md" color="ember" />
          <Text size="sm" c="dimmed" mt="sm">
            Loading base inspections...
          </Text>
        </Paper>
      ) : checks.length === 0 ? (
        <Paper p="xl" ta="center" radius="md" withBorder>
          <ThemeIcon size={48} radius="xl" color="gray" variant="light" mx="auto" mb="sm">
            <LuHouse size={26} />
          </ThemeIcon>
          <Title order={4} c="#f4e9e2">
            No base checks found
          </Title>
          <Text fz="sm" c="dimmed" maw={450} mx="auto" mt={4} mb="md">
            {search || statusFilter !== 'all' || typeFilter !== 'all' || resetFilter !== 'all'
              ? 'No inspections matched your filter criteria. Try clearing search filters.'
              : 'No base checks recorded yet. Start a new inspection to track base rule compliance.'}
          </Text>
          <Button color="ember" leftSection={<LuPlus size={16} />} onClick={() => setCreateModalOpen(true)}>
            New Base Check
          </Button>
        </Paper>
      ) : (
        <Stack gap="sm">
          {checks.map(c => {
            const statusCfg = STATUS_CONFIG[c.status] || STATUS_CONFIG.in_progress;
            const typeCfg = BASE_TYPE_CONFIG[c.base_type] || BASE_TYPE_CONFIG.normal;
            const pct = c.total_items > 0 ? Math.round((c.compliant_count / c.total_items) * 100) : 0;
            const canDelete = canAdmin || (me && me.discord_id === c.created_by_id);

            return (
              <Card
                key={c.id}
                p="md"
                radius="md"
                withBorder
                style={{
                  borderLeft: `4px solid var(--mantine-color-${statusCfg.color}-6)`,
                  backgroundColor: 'rgba(28, 23, 22, 0.65)',
                }}
              >
                <Grid align="center" gap="md">
                  {/* Left Column: Owner & Base Info */}
                  <Grid.Col span={{ base: 12, md: 4 }}>
                    <Group gap="xs" mb={4} wrap="nowrap">
                      <Badge color={typeCfg.color} variant="light" size="sm">
                        {typeCfg.label}
                      </Badge>
                      <Badge
                        color={statusCfg.color}
                        variant="filled"
                        size="sm"
                        leftSection={statusCfg.icon}
                      >
                        {statusCfg.label}
                      </Badge>
                      {c.reset_period && (
                        <Badge color="gray" variant="outline" size="sm">
                          {c.reset_period}
                        </Badge>
                      )}
                      {c.is_active_reset ? (
                        <Badge color="teal" variant="light" size="sm">
                          Active Reset
                        </Badge>
                      ) : (
                        <Badge color="gray" variant="outline" size="sm">
                          Past Reset
                        </Badge>
                      )}
                    </Group>

                    <Text fw={700} fz="md" c="#f4e9e2" className="u-ellipsis-line">
                      {c.owner_name ? c.owner_name : <span style={{ fontStyle: 'italic', color: '#928a87' }}>Unspecified Owner</span>}
                    </Text>

                    {c.steam_id64 ? (
                      <Group gap={6} mt={2}>
                        <Text fz="xs" c="dimmed" ff="monospace">
                          {c.steam_id64}
                        </Text>
                        <CopyButton value={c.steam_id64} timeout={2000}>
                          {({ copied, copy }) => (
                            <Tooltip label={copied ? 'Copied' : 'Copy SteamID64'}>
                              <ActionIcon size="xs" variant="subtle" color={copied ? 'green' : 'gray'} onClick={copy}>
                                <LuCopy size={11} />
                              </ActionIcon>
                            </Tooltip>
                          )}
                        </CopyButton>
                        <Tooltip label="Open Steam Profile">
                          <ActionIcon
                            size="xs"
                            variant="subtle"
                            color="gray"
                            component="a"
                            href={`https://steamcommunity.com/profiles/${c.steam_id64}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <LuExternalLink size={11} />
                          </ActionIcon>
                        </Tooltip>
                      </Group>
                    ) : (
                      <Text fz="xs" c="dimmed">
                        No SteamID provided
                      </Text>
                    )}
                  </Grid.Col>

                  {/* Middle Column: Progress & Issues */}
                  <Grid.Col span={{ base: 12, md: 4 }}>
                    <Group justify="space-between" mb={4}>
                      <Text fz="xs" fw={600} c="#d2c4be">
                        Rules Checked: {c.compliant_count} / {c.total_items}
                      </Text>
                      <Text fz="xs" fw={700} c={c.issues_count > 0 ? 'red' : 'green'}>
                        {c.issues_count > 0 ? `${c.issues_count} Issue${c.issues_count === 1 ? '' : 's'}` : `${pct}% Compliant`}
                      </Text>
                    </Group>
                    <Progress
                      value={pct}
                      color={c.issues_count > 0 ? 'red' : pct === 100 ? 'green' : 'blue'}
                      size="sm"
                      radius="xl"
                    />

                    {c.issues_count > 0 && c.outstanding_issues && (
                      <Group gap={4} mt={6} wrap="wrap">
                        {c.outstanding_issues.slice(0, 3).map(iss => (
                          <Badge key={iss.id} color="red" variant="dot" size="xs">
                            {iss.rule_number}
                          </Badge>
                        ))}
                        {c.outstanding_issues.length > 3 && (
                          <Badge color="red" variant="outline" size="xs">
                            +{c.outstanding_issues.length - 3} more
                          </Badge>
                        )}
                      </Group>
                    )}
                  </Grid.Col>

                  {/* Right Column: Staff, Timestamps & Actions */}
                  <Grid.Col span={{ base: 12, md: 4 }}>
                    <Group justify="space-between" align="center" wrap="nowrap">
                      <Box>
                        <Text fz="xs" c="dimmed">
                          Created by <Text span fw={600} c="#f4e9e2">{c.created_by_name}</Text>
                        </Text>
                        <Text fz="xs" c="dimmed">
                          {c.last_checked_by_name ? (
                            <>
                              Checked by <Text span fw={600} c="#f4e9e2">{c.last_checked_by_name}</Text> ({formatRelativeTime(c.last_checked_at)})
                            </>
                          ) : (
                            formatRelativeTime(c.created_at)
                          )}
                        </Text>
                        {c.image_count > 0 && (
                          <Badge size="xs" variant="light" color="gray" leftSection={<LuCamera size={10} />} mt={4}>
                            {c.image_count} screenshot{c.image_count === 1 ? '' : 's'}
                          </Badge>
                        )}
                      </Box>

                      <Group gap="xs" wrap="nowrap">
                        <Button
                          size="xs"
                          variant="light"
                          color="ember"
                          leftSection={<LuClipboardCheck size={14} />}
                          onClick={() => openInspection(c.id)}
                        >
                          Inspect
                        </Button>
                        {canDelete && (
                          <Tooltip label="Delete check">
                            <ActionIcon
                              size="md"
                              color="red"
                              variant="subtle"
                              onClick={() => handleDeleteCheck(c.id)}
                            >
                              <LuTrash2 size={16} />
                            </ActionIcon>
                          </Tooltip>
                        )}
                      </Group>
                    </Group>
                  </Grid.Col>
                </Grid>
              </Card>
            );
          })}
        </Stack>
      )}

      {/* CREATE BASE CHECK MODAL */}
      <Modal
        opened={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title={
          <Group gap="xs">
            <ThemeIcon color="ember" variant="light" size="md">
              <LuPlus size={16} />
            </ThemeIcon>
            <Title order={4} c="#f4e9e2">
              New Base Inspection Check
            </Title>
          </Group>
        }
        size="lg"
        centered
      >
        <Stack gap="md">
          <Alert color="blue" variant="light" icon={<LuInfo size={16} />}>
            Official server rules require separate checklists for Normal Bases and Megabases. Owner name,
            SteamID64, screenshots, and notes are optional.
          </Alert>

          {/* Base Type Selection (Required) */}
          <Box>
            <Text fw={600} fz="sm" mb={4}>
              Base Type <Text span c="red">*</Text>
            </Text>
            <SegmentedControl
              fullWidth
              value={newBaseType}
              onChange={(val: any) => setNewBaseType(val)}
              data={[
                {
                  label: (
                    <Box py={4}>
                      <Text fw={700} fz="sm">
                        Normal Base
                      </Text>
                      <Text fz="xs" c="dimmed">
                        Max 4 Keypad Fading Doors · Standard Limits
                      </Text>
                    </Box>
                  ),
                  value: 'normal',
                },
                {
                  label: (
                    <Box py={4}>
                      <Text fw={700} fz="sm">
                        Megabase
                      </Text>
                      <Text fz="xs" c="dimmed">
                        Max 3 Fading Doors · 6-15 Players · Mod+ Approval
                      </Text>
                    </Box>
                  ),
                  value: 'megabase',
                },
              ]}
            />
          </Box>

          <Paper p="xs" radius="sm" withBorder style={{ backgroundColor: 'rgba(0,0,0,0.2)' }}>
            <Text fz="xs" c="dimmed">
              <Text span fw={700} c="#f4e9e2">
                Rule differences:
              </Text>{' '}
              {BASE_TYPE_CONFIG[newBaseType].rulesInfo}
            </Text>
          </Paper>

          {/* Owner details */}
          <Grid gap="sm">
            <Grid.Col span={6}>
              <TextInput
                label="Base Owner Name (Optional)"
                placeholder="e.g. John Wick"
                value={newOwnerName}
                onChange={e => setNewOwnerName(e.currentTarget.value)}
              />
            </Grid.Col>
            <Grid.Col span={6}>
              <TextInput
                label="Owner SteamID64 (Optional)"
                placeholder="76561198..."
                value={newSteamId}
                onChange={e => setNewSteamId(e.currentTarget.value)}
                description="17-digit Steam ID"
              />
            </Grid.Col>
          </Grid>

          <TextInput
            label="Reset / Inspection Period (Optional)"
            placeholder="e.g. Reset 14 or Current Reset"
            value={newResetPeriod}
            onChange={e => setNewResetPeriod(e.currentTarget.value)}
          />

          <Textarea
            label="Initial Inspection Notes (Optional)"
            placeholder="e.g. Located on fountain rooftop; checking entrances and fading door delays..."
            value={newNotes}
            onChange={e => setNewNotes(e.currentTarget.value)}
            minRows={2}
          />

          <FileInput
            label="Base Screenshots / Pictures (Optional)"
            placeholder="Select PNG, JPEG, WebP or GIF photos (up to 5MB each)"
            leftSection={<LuCamera size={16} />}
            multiple
            accept="image/png,image/jpeg,image/webp,image/gif"
            value={newImages}
            onChange={files => setNewImages(files || [])}
          />

          <Group justify="flex-end" mt="md">
            <Button variant="default" onClick={() => setCreateModalOpen(false)}>
              Cancel
            </Button>
            <Button color="ember" loading={creating} onClick={handleCreateSubmit}>
              Create Inspection Checklist
            </Button>
          </Group>
        </Stack>
      </Modal>

      {/* INSPECTION DETAIL DRAWER */}
      <Drawer
        opened={!!activeCheckId}
        onClose={closeInspection}
        position="right"
        size="xl"
        title={
          detail ? (
            <Group gap="sm" wrap="wrap">
              <Badge color={BASE_TYPE_CONFIG[detail.base_type]?.color || 'cyan'} size="md">
                {BASE_TYPE_CONFIG[detail.base_type]?.label}
              </Badge>
              <Badge
                color={STATUS_CONFIG[detail.status]?.color || 'blue'}
                variant="filled"
                size="md"
                leftSection={STATUS_CONFIG[detail.status]?.icon}
              >
                {STATUS_CONFIG[detail.status]?.label}
              </Badge>
              <Title order={4} c="#f4e9e2">
                {detail.owner_name || 'Base Inspection'} #{detail.id}
              </Title>
            </Group>
          ) : (
            'Loading inspection...'
          )
        }
      >
        {detailLoading || !detail ? (
          <Box p="xl" ta="center">
            <Loader size="md" color="ember" />
            <Text size="sm" c="dimmed" mt="sm">
              Loading checklist details...
            </Text>
          </Box>
        ) : (
          <Stack gap="md" style={{ height: 'calc(100vh - 100px)' }}>
            {/* Top Quick Status Banner */}
            <Paper p="sm" radius="md" withBorder style={{ backgroundColor: 'rgba(0,0,0,0.3)' }}>
              <Grid align="center" gap="xs">
                <Grid.Col span={{ base: 12, sm: 7 }}>
                  <Group justify="space-between" mb={2}>
                    <Text fz="xs" fw={700} c="#f4e9e2">
                      Checklist Progress: {draftCompliantCount} / {draftTotal} Verified
                    </Text>
                    <Text fz="xs" fw={700} c={draftIssuesCount > 0 ? 'red' : draftIsFullyCompliant ? 'green' : 'blue'}>
                      {draftIssuesCount > 0
                        ? `⚠️ ${draftIssuesCount} Issue(s) Found`
                        : draftIsFullyCompliant
                        ? '✓ All Rules Compliant'
                        : `${draftTotal - draftCompliantCount} Remaining`}
                    </Text>
                  </Group>
                  <Progress
                    value={draftTotal > 0 ? Math.round((draftCompliantCount / draftTotal) * 100) : 0}
                    color={draftIssuesCount > 0 ? 'red' : draftIsFullyCompliant ? 'green' : 'blue'}
                    size="sm"
                    radius="xl"
                  />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 5 }}>
                  <Group justify="flex-end" gap="xs">
                    {draftIsFullyCompliant && draftStatus !== 'passed' && (
                      <Button
                        size="xs"
                        color="green"
                        variant="filled"
                        leftSection={<LuCircleCheck size={14} />}
                        loading={savingDetail}
                        onClick={() => {
                          setDraftStatus('passed');
                          setTimeout(handleSaveChecklist, 50);
                        }}
                      >
                        Pass Base
                      </Button>
                    )}
                    <Button
                      size="xs"
                      color="ember"
                      loading={savingDetail}
                      onClick={handleSaveChecklist}
                    >
                      Save Changes
                    </Button>
                  </Group>
                </Grid.Col>
              </Grid>
            </Paper>

            {/* Rule Enforcement Alert if issues exist */}
            {draftIssuesCount > 0 && (
              <Alert color="red" variant="light" icon={<LuShieldAlert size={16} />} py="xs">
                <Text fz="xs" fw={600}>
                  This base has {draftIssuesCount} unresolved issue{draftIssuesCount === 1 ? '' : 's'}. Official server rules prohibit passing a base until all issues are verified compliant.
                </Text>
              </Alert>
            )}

            {/* Tabs */}
            <Tabs value={activeTab} onChange={setActiveTab} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <Tabs.List>
                <Tabs.Tab value="checklist" leftSection={<LuClipboardCheck size={14} />}>
                  Checklist ({draftCompliantCount}/{draftTotal})
                </Tabs.Tab>
                <Tabs.Tab
                  value="issues"
                  leftSection={<LuTriangleAlert size={14} />}
                  color={draftIssuesCount > 0 ? 'red' : undefined}
                >
                  Outstanding Fixes ({draftIssuesCount})
                </Tabs.Tab>
                <Tabs.Tab value="history" leftSection={<LuHistory size={14} />}>
                  Rechecks & History ({detail.recheck_history?.length || 0})
                </Tabs.Tab>
                <Tabs.Tab value="images" leftSection={<LuCamera size={14} />}>
                  Screenshots ({detail.images?.length || 0})
                </Tabs.Tab>
                <Tabs.Tab value="info" leftSection={<LuInfo size={14} />}>
                  Base Details
                </Tabs.Tab>
              </Tabs.List>

              {/* TAB 1: CHECKLIST */}
              <Tabs.Panel value="checklist" pt="sm" style={{ flex: 1, overflowY: 'auto' }}>
                <Stack gap="md">
                  {/* Filter and Quick Actions Bar */}
                  <Group justify="space-between" wrap="wrap" gap="xs">
                    <SegmentedControl
                      size="xs"
                      value={itemFilter}
                      onChange={(v: any) => setItemFilter(v)}
                      data={[
                        { label: `All (${draftTotal})`, value: 'all' },
                        { label: `Issues (${draftIssuesCount})`, value: 'issue' },
                        { label: `Pending (${draftTotal - draftCompliantCount - draftIssuesCount})`, value: 'pending' },
                        { label: `Passed (${draftCompliantCount})`, value: 'compliant' },
                      ]}
                    />
                    <Group gap="xs">
                      <Button
                        size="xs"
                        variant="light"
                        color="green"
                        leftSection={<LuCheck size={14} />}
                        onClick={handleQuickMarkAllCompliant}
                      >
                        Quick Pass All
                      </Button>
                    </Group>
                  </Group>

                  {/* Categorized Rules List */}
                  {CATEGORY_ORDER.map(catKey => {
                    const items = groupedVisibleItems[catKey];
                    if (!items || items.length === 0) return null;
                    const catCfg = CATEGORY_MAP[catKey] || CATEGORY_MAP.general;
                    const catTotal = items.length;
                    const catCompliant = items.filter(it => it.status === 'compliant').length;
                    const catIssues = items.filter(it => it.status === 'issue' || it.needs_fixing).length;
                    const isSectionComplete = catCompliant === catTotal;

                    return (
                      <Box key={catKey}>
                        <Group justify="space-between" align="center" mb={6} px={4}>
                          <Group gap={8} align="center">
                            <Text fz="xs" fw={700} c="#f4e9e2">
                              {catCfg.icon} {catCfg.label}
                            </Text>
                            <Badge
                              size="xs"
                              variant={isSectionComplete ? 'filled' : catIssues > 0 ? 'filled' : 'light'}
                              color={isSectionComplete ? 'green' : catIssues > 0 ? 'red' : 'gray'}
                            >
                              {catCompliant}/{catTotal} Passed
                            </Badge>
                            {catIssues > 0 && (
                              <Badge size="xs" color="red" variant="light">
                                {catIssues} issue{catIssues === 1 ? '' : 's'}
                              </Badge>
                            )}
                          </Group>

                          {!isSectionComplete && (
                            <Button
                              size="compact-xs"
                              variant="subtle"
                              color="green"
                              leftSection={<LuCheck size={12} />}
                              onClick={() => handlePassCategory(catKey)}
                            >
                              Pass Section
                            </Button>
                          )}
                        </Group>

                        <Stack gap={6}>
                          {items.map(item => (
                            <ChecklistRow
                              key={item.id}
                              item={item}
                              onChange={(status, note) => handleItemStatusChange(item.id, status, note)}
                            />
                          ))}
                        </Stack>
                      </Box>
                    );
                  })}
                </Stack>
              </Tabs.Panel>

              {/* TAB 2: OUTSTANDING FIXES */}
              <Tabs.Panel value="issues" pt="sm" style={{ flex: 1, overflowY: 'auto' }}>
                <Stack gap="sm">
                  <Group justify="space-between">
                    <Text fw={700} fz="sm" c="#f4e9e2">
                      Unresolved Rule Violations ({draftIssuesCount})
                    </Text>
                    {draftIssuesCount > 0 && (
                      <Button
                        size="xs"
                        variant="light"
                        color="ember"
                        leftSection={<LuCopy size={14} />}
                        onClick={handleCopyIssuesText}
                      >
                        Copy Issues for Player / Discord
                      </Button>
                    )}
                  </Group>

                  {draftIssuesCount === 0 ? (
                    <Paper p="xl" ta="center" radius="md" withBorder>
                      <ThemeIcon size={44} radius="xl" color="green" variant="light" mx="auto" mb="sm">
                        <LuShieldCheck size={24} />
                      </ThemeIcon>
                      <Title order={5} c="#f4e9e2">
                        No Outstanding Issues
                      </Title>
                      <Text fz="xs" c="dimmed" mt={2}>
                        All evaluated requirements are compliant. Once all rules are verified, the base can pass inspection.
                      </Text>
                    </Paper>
                  ) : (
                    draftItems
                      .filter(it => it.status === 'issue' || it.needs_fixing)
                      .map((it, idx) => (
                        <Card key={it.id} p="sm" radius="sm" withBorder style={{ borderColor: 'rgba(250, 82, 82, 0.4)' }}>
                          <Group justify="space-between" mb={2}>
                            <Group gap={6}>
                              <Badge size="xs" color="red" variant="filled">
                                {it.rule_number}
                              </Badge>
                              <Text fw={700} fz="sm" c="#f4e9e2">
                                {it.title}
                              </Text>
                            </Group>
                            <Button
                              size="compact-xs"
                              variant="subtle"
                              color="green"
                              onClick={() => handleItemStatusChange(it.id, 'compliant')}
                            >
                              Mark Resolved
                            </Button>
                          </Group>

                          <Text fz="xs" c="dimmed" mb="xs">
                            {it.description}
                          </Text>

                          <Paper p="xs" radius="xs" style={{ backgroundColor: 'rgba(250, 82, 82, 0.1)' }}>
                            <Text fz="xs" fw={600} c="red">
                              Fix Needed: {it.note || 'Non-compliant with rule. Needs adjustment.'}
                            </Text>
                          </Paper>
                        </Card>
                      ))
                  )}
                </Stack>
              </Tabs.Panel>

              {/* TAB 3: RECHECKS & AUDIT HISTORY */}
              <Tabs.Panel value="history" pt="sm" style={{ flex: 1, overflowY: 'auto' }}>
                <Stack gap="md">
                  {/* Form to submit a new recheck */}
                  <Paper p="sm" radius="md" withBorder style={{ backgroundColor: 'rgba(28, 23, 22, 0.5)' }}>
                    <Text fw={700} fz="sm" c="#f4e9e2" mb="xs">
                      Record a Recheck Inspection
                    </Text>
                    <Stack gap="xs">
                      <Textarea
                        size="xs"
                        placeholder="e.g. Owner notified staff in game. Re-inspected entrance; doors spaced to 2x2. Passed."
                        value={recheckNotes}
                        onChange={e => setRecheckNotes(e.currentTarget.value)}
                        minRows={2}
                      />
                      <Group justify="space-between" align="center">
                        <Select
                          size="xs"
                          label="Set Status on Recheck"
                          data={[
                            { value: 'in_progress', label: 'In Progress' },
                            { value: 'issues_found', label: 'Issues Found' },
                            { value: 'awaiting_recheck', label: 'Awaiting Recheck' },
                            {
                              value: 'passed',
                              label: 'Passed (Requires all rules compliant)',
                              disabled: draftHasUnresolvedIssues || !draftIsFullyCompliant,
                            },
                          ]}
                          value={recheckStatus}
                          onChange={v => setRecheckStatus(v || 'in_progress')}
                          style={{ minWidth: 260 }}
                        />
                        <Button
                          size="xs"
                          color="ember"
                          loading={recordingRecheck}
                          onClick={handleRecordRecheck}
                          mt="lg"
                        >
                          Log Recheck
                        </Button>
                      </Group>
                    </Stack>
                  </Paper>

                  {/* History events */}
                  <Text fw={700} fz="xs" c="dimmed" tt="uppercase">
                    Inspection Timeline
                  </Text>
                  <Stack gap="xs">
                    {(detail.recheck_history || []).slice().reverse().map((ev, i) => (
                      <Paper key={i} p="xs" radius="sm" withBorder style={{ backgroundColor: 'rgba(0,0,0,0.2)' }}>
                        <Group justify="space-between" mb={2}>
                          <Group gap="xs">
                            <Badge size="xs" color="ember" variant="light">
                              {ev.action}
                            </Badge>
                            <Text fz="xs" fw={700} c="#f4e9e2">
                              {ev.staff_name}
                            </Text>
                          </Group>
                          <Text fz={10} c="dimmed">
                            {new Date(ev.timestamp).toLocaleString()}
                          </Text>
                        </Group>

                        {ev.notes && (
                          <Text fz="xs" c="#d2c4be" mt={2}>
                            {ev.notes}
                          </Text>
                        )}
                        {ev.filename && (
                          <Text fz="xs" c="dimmed" mt={2}>
                            Photo: {ev.filename} ({Math.round((ev.byte_size || 0) / 1024)} KB)
                          </Text>
                        )}
                        {ev.status_before && ev.status_after && (
                          <Group gap={4} mt={2}>
                            <Badge size="xs" color="gray">
                              {STATUS_CONFIG[ev.status_before]?.label || ev.status_before}
                            </Badge>
                            <Text fz={10} c="dimmed">→</Text>
                            <Badge size="xs" color={STATUS_CONFIG[ev.status_after]?.color || 'blue'}>
                              {STATUS_CONFIG[ev.status_after]?.label || ev.status_after}
                            </Badge>
                          </Group>
                        )}
                      </Paper>
                    ))}
                  </Stack>
                </Stack>
              </Tabs.Panel>

              {/* TAB 4: SCREENSHOTS */}
              <Tabs.Panel value="images" pt="sm" style={{ flex: 1, overflowY: 'auto' }}>
                <Stack gap="md">
                  <Group justify="space-between">
                    <Text fw={700} fz="sm" c="#f4e9e2">
                      Base Screenshots ({detail.images?.length || 0})
                    </Text>
                    <FileInput
                      placeholder="Add screenshot"
                      size="xs"
                      leftSection={<LuUpload size={14} />}
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      disabled={uploadingImage}
                      onChange={handleImageUpload}
                    />
                  </Group>

                  {(!detail.images || detail.images.length === 0) ? (
                    <Paper p="xl" ta="center" radius="md" withBorder>
                      <ThemeIcon size={44} radius="xl" color="gray" variant="light" mx="auto" mb="sm">
                        <LuCamera size={24} />
                      </ThemeIcon>
                      <Title order={5} c="#f4e9e2">
                        No Screenshots Attached
                      </Title>
                      <Text fz="xs" c="dimmed" mt={2}>
                        Upload base layout, fading door angles, or entrance photos to document rule compliance.
                      </Text>
                    </Paper>
                  ) : (
                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                      {detail.images.map(img => {
                        const imgUrl = `/api/base-checks/${detail.id}/images/${img.id}`;
                        const canDeleteImg =
                          canAdmin || (me && me.discord_id === img.created_by_id) || (me && me.discord_id === detail.created_by_id);

                        return (
                          <Card key={img.id} p="xs" radius="sm" withBorder>
                            <Box
                              style={{ position: 'relative', cursor: 'pointer', overflow: 'hidden', borderRadius: 4 }}
                              onClick={() => setPreviewImage({ url: imgUrl, filename: img.filename })}
                            >
                              <Image
                                src={imgUrl}
                                height={160}
                                fit="cover"
                                alt={img.filename}
                                fallbackSrc="https://placehold.co/400x200?text=No+Preview"
                              />
                            </Box>
                            <Group justify="space-between" mt="xs" wrap="nowrap">
                              <Box style={{ overflow: 'hidden' }}>
                                <Text fz="xs" fw={600} c="#f4e9e2" className="u-ellipsis-line">
                                  {img.filename}
                                </Text>
                                <Text fz={10} c="dimmed">
                                  {Math.round(img.byte_size / 1024)} KB · {img.created_by_name}
                                </Text>
                              </Box>
                              {canDeleteImg && (
                                <ActionIcon
                                  size="sm"
                                  color="red"
                                  variant="subtle"
                                  onClick={() => handleDeleteImage(img.id)}
                                >
                                  <LuTrash2 size={14} />
                                </ActionIcon>
                              )}
                            </Group>
                          </Card>
                        );
                      })}
                    </SimpleGrid>
                  )}
                </Stack>
              </Tabs.Panel>

              {/* TAB 5: BASE DETAILS & EDIT METADATA */}
              <Tabs.Panel value="info" pt="sm" style={{ flex: 1, overflowY: 'auto' }}>
                <Stack gap="md">
                  <Grid gap="sm">
                    <Grid.Col span={6}>
                      <TextInput
                        label="Owner Name"
                        value={draftOwnerName}
                        onChange={e => setDraftOwnerName(e.currentTarget.value)}
                      />
                    </Grid.Col>
                    <Grid.Col span={6}>
                      <TextInput
                        label="Owner SteamID64"
                        value={draftSteamId}
                        onChange={e => setDraftSteamId(e.currentTarget.value)}
                      />
                    </Grid.Col>
                  </Grid>

                  <TextInput
                    label="Reset Period"
                    value={draftResetPeriod}
                    onChange={e => setDraftResetPeriod(e.currentTarget.value)}
                  />

                  <Select
                    label="Current Status"
                    data={[
                      { value: 'in_progress', label: 'In Progress' },
                      { value: 'issues_found', label: 'Issues Found' },
                      { value: 'awaiting_recheck', label: 'Awaiting Recheck' },
                      {
                        value: 'passed',
                        label: 'Passed (Requires all rules compliant)',
                        disabled: draftHasUnresolvedIssues || !draftIsFullyCompliant,
                      },
                    ]}
                    value={draftStatus}
                    onChange={v => setDraftStatus(v || 'in_progress')}
                  />

                  <Textarea
                    label="General Base Notes"
                    value={draftNotes}
                    onChange={e => setDraftNotes(e.currentTarget.value)}
                    minRows={3}
                  />

                  <Divider my="xs" />

                  <Group justify="space-between">
                    <Box>
                      <Text fz="xs" c="dimmed">
                        Created by {detail.created_by_name} (ID: {detail.created_by_id})
                      </Text>
                      <Text fz="xs" c="dimmed">
                        Created at {new Date(detail.created_at).toLocaleString()}
                      </Text>
                    </Box>
                    <Button color="ember" loading={savingDetail} onClick={handleSaveChecklist}>
                      Save Metadata Changes
                    </Button>
                  </Group>
                </Stack>
              </Tabs.Panel>
            </Tabs>
          </Stack>
        )}
      </Drawer>

      {/* FULLSCREEN IMAGE PREVIEW MODAL */}
      <Modal
        opened={!!previewImage}
        onClose={() => setPreviewImage(null)}
        title={previewImage?.filename}
        size="xl"
        centered
      >
        {previewImage && (
          <Image
            src={previewImage.url}
            alt={previewImage.filename}
            fit="contain"
            mah="80vh"
          />
        )}
      </Modal>
    </Box>
  );
}
