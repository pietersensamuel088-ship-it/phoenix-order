import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Center,
  CloseButton,
  Collapse,
  Divider,
  FileInput,
  Grid,
  Group,
  Image,
  Loader,
  Menu,
  Modal,
  Pagination,
  Paper,
  Progress,
  ScrollArea,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  ThemeIcon,
  Title,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import {
  LuArchive,
  LuArrowLeft,
  LuBuilding2,
  LuCheck,
  LuClipboard,
  LuClipboardCheck,
  LuCopy,
  LuDownload,
  LuExternalLink,
  LuFileArchive,
  LuFolder,
  LuFolderArchive,
  LuFolderPlus,
  LuHardDriveDownload,
  LuHardDriveUpload,
  LuImage,
  LuImagePlus,
  LuLayers,
  LuLock,
  LuMapPin,
  LuEllipsisVertical,
  LuPlus,
  LuRefreshCw,
  LuSearch,
  LuShield,
  LuShieldAlert,
  LuTag,
  LuTrash2,
  LuUpload,
  LuUser,
  LuUserCheck,
  LuUsers,
} from 'react-icons/lu';
import { api, Row } from '../lib/api';
import { notify } from '../app/ui';
import { BRAND_GRADIENT } from '../app/theme';

export interface GangMegabaseTemplatesPageProps {
  me?: Row;
}

interface GangTemplateSummary {
  id: number;
  name: string;
  tag: string | null;
  description: string | null;
  default_location: string | null;
  color: string;
  created_by_name: string;
  created_at: string | null;
  updated_at: string | null;
  megabase_count: number;
  image_count: number;
  latest_megabase_title: string | null;
}

interface GangImageItem {
  id: number;
  megabase_id: number;
  filename: string;
  caption: string | null;
  order_index: number;
  image_type: string;
  byte_size: number;
  url: string;
  created_at: string | null;
}

interface GangMegabaseItem {
  id: number;
  template_id: number;
  title: string;
  location: string | null;
  builder_name: string | null;
  builder_steam_id: string | null;
  notes: string | null;
  tags: string[];
  created_by_id: number;
  created_by_name: string;
  created_at: string | null;
  updated_at: string | null;
  images: GangImageItem[];
  image_count: number;
}

interface GangTemplateDetail {
  id: number;
  name: string;
  tag: string | null;
  description: string | null;
  default_location: string | null;
  color: string;
  created_by_name: string;
  created_at: string | null;
  updated_at: string | null;
  megabases: GangMegabaseItem[];
}

interface AccessData {
  is_owner: boolean;
  can_manage_access: boolean;
  allowed_discord_ids: string[];
  allowed_steam_ids: string[];
  staff_suggestions: {
    discord_id: string;
    display_name: string;
    username: string;
    steam_id64?: string | null;
  }[];
}

export function GangMegabaseTemplatesPage({ me }: GangMegabaseTemplatesPageProps) {
  const [templates, setTemplates] = useState<GangTemplateSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Selected Gang Template for deep drill-down workspace
  const [activeTemplateId, setActiveTemplateId] = useState<number | null>(null);
  const [activeTemplate, setActiveTemplate] = useState<GangTemplateDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Access Control Modal State
  const [accessOpened, accessHandlers] = useDisclosure(false);
  const [accessData, setAccessData] = useState<AccessData | null>(null);
  const [newDiscordId, setNewDiscordId] = useState('');
  const [savingAccess, setSavingAccess] = useState(false);

  // Create / Edit Gang Modal
  const [createGangOpened, createGangHandlers] = useDisclosure(false);
  const [gangName, setGangName] = useState('');
  const [gangTag, setGangTag] = useState('');
  const [gangDesc, setGangDesc] = useState('');
  const [gangLoc, setGangLoc] = useState('');
  const [submittingGang, setSubmittingGang] = useState(false);

  // Submit Megabase Modal
  const [createMegabaseOpened, createMegabaseHandlers] = useDisclosure(false);
  const [mbTitle, setMbTitle] = useState('');
  const [mbLocation, setMbLocation] = useState('');
  const [mbBuilder, setMbBuilder] = useState('');
  const [mbSteamId, setMbSteamId] = useState('');
  const [mbNotes, setMbNotes] = useState('');
  const [mbFiles, setMbFiles] = useState<File[]>([]);
  const [submittingMb, setSubmittingMb] = useState(false);

  // Add Photos to existing Megabase Modal
  const [uploadMbId, setUploadMbId] = useState<number | null>(null);
  const [additionalFiles, setAdditionalFiles] = useState<File[]>([]);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);

  // Backup & Restore
  const [backupOpened, backupHandlers] = useDisclosure(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoringBackup, setRestoringBackup] = useState(false);

  // Copy Status Tracker for visual feedback
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [copySequenceMbId, setCopySequenceMbId] = useState<number | null>(null);
  const [copySequenceIdx, setCopySequenceIdx] = useState<number>(0);

  // Load Templates List
  const loadTemplates = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api(`/gang-templates${search ? `?search=${encodeURIComponent(search)}` : ''}`);
      setTemplates(res || []);
    } catch (e: any) {
      setError(e.message || 'Failed to load gang templates');
    } finally {
      setLoading(false);
    }
  }, [search]);

  // Load Single Template Detail
  const loadTemplateDetail = useCallback(async (id: number) => {
    try {
      setLoadingDetail(true);
      const res = await api(`/gang-templates/${id}`);
      setActiveTemplate(res);
    } catch (e: any) {
      notify.error(e.message || 'Failed to load template details');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  // Load Access Control settings
  const loadAccessData = useCallback(async () => {
    try {
      const res = await api('/gang-templates/access');
      setAccessData(res);
    } catch {
      // Non-owner / unauthorized will fail silently
    }
  }, []);

  useEffect(() => {
    loadTemplates();
    loadAccessData();
  }, [loadTemplates, loadAccessData]);

  useEffect(() => {
    if (activeTemplateId) {
      loadTemplateDetail(activeTemplateId);
    } else {
      setActiveTemplate(null);
    }
  }, [activeTemplateId, loadTemplateDetail]);

  // Create Gang Template
  const handleCreateGang = async () => {
    if (!gangName.trim()) {
      notify.error('Please enter a gang name');
      return;
    }
    setSubmittingGang(true);
    try {
      const res = await api('/gang-templates', {
        method: 'POST',
        body: JSON.stringify({
          name: gangName.trim(),
          tag: gangTag.trim() || null,
          description: gangDesc.trim() || null,
          default_location: gangLoc.trim() || null,
          color: 'ember',
        }),
      });
      notify.success(`Created gang template "${gangName.trim()}"`);
      createGangHandlers.close();
      setGangName('');
      setGangTag('');
      setGangDesc('');
      setGangLoc('');
      await loadTemplates();
      if (res && res.id) {
        setActiveTemplateId(res.id);
      }
    } catch (e: any) {
      notify.error(e.message || 'Failed to create gang template');
    } finally {
      setSubmittingGang(false);
    }
  };

  // Delete Gang Template
  const handleDeleteGang = async (id: number, name: string) => {
    if (!window.confirm(`Are you sure you want to delete gang template "${name}" and all its saved megabases & photos?`)) {
      return;
    }
    try {
      await api(`/gang-templates/${id}`, { method: 'DELETE' });
      notify.success(`Deleted gang template "${name}"`);
      if (activeTemplateId === id) {
        setActiveTemplateId(null);
      }
      loadTemplates();
    } catch (e: any) {
      notify.error(e.message || 'Failed to delete template');
    }
  };

  // Submit Megabase under active template
  const handleCreateMegabase = async () => {
    if (!activeTemplateId) return;
    if (!mbTitle.trim()) {
      notify.error('Please enter a layout title for this megabase');
      return;
    }
    if (mbFiles.length > 12) {
      notify.error('Maximum of 12 pictures allowed per megabase');
      return;
    }
    setSubmittingMb(true);
    try {
      // 1. Create Megabase record
      const mbRes = await api(`/gang-templates/${activeTemplateId}/megabases`, {
        method: 'POST',
        body: JSON.stringify({
          title: mbTitle.trim(),
          location: mbLocation.trim() || null,
          builder_name: mbBuilder.trim() || null,
          builder_steam_id: mbSteamId.trim() || null,
          notes: mbNotes.trim() || null,
          tags: [],
        }),
      });

      // 2. If files attached, upload them
      if (mbFiles.length > 0 && mbRes && mbRes.id) {
        const formData = new FormData();
        mbFiles.forEach(f => formData.append('files', f));
        await fetch(`/api/gang-templates/${activeTemplateId}/megabases/${mbRes.id}/images`, {
          method: 'POST',
          credentials: 'include',
          body: formData,
        });
      }

      notify.success(`Megabase "${mbTitle.trim()}" submitted with ${mbFiles.length} photos!`);
      createMegabaseHandlers.close();
      setMbTitle('');
      setMbLocation('');
      setMbBuilder('');
      setMbSteamId('');
      setMbNotes('');
      setMbFiles([]);
      loadTemplateDetail(activeTemplateId);
      loadTemplates();
    } catch (e: any) {
      notify.error(e.message || 'Failed to submit megabase');
    } finally {
      setSubmittingMb(false);
    }
  };

  // Delete Megabase layout
  const handleDeleteMegabase = async (megabaseId: number, title: string) => {
    if (!activeTemplateId) return;
    if (!window.confirm(`Delete megabase layout "${title}" and its photos?`)) return;
    try {
      await api(`/gang-templates/${activeTemplateId}/megabases/${megabaseId}`, { method: 'DELETE' });
      notify.success(`Deleted layout "${title}"`);
      loadTemplateDetail(activeTemplateId);
      loadTemplates();
    } catch (e: any) {
      notify.error(e.message || 'Failed to delete megabase');
    }
  };

  // Upload more photos to existing megabase
  const handleUploadAdditionalPhotos = async () => {
    if (!activeTemplateId || !uploadMbId || additionalFiles.length === 0) return;
    setUploadingPhotos(true);
    try {
      const formData = new FormData();
      additionalFiles.forEach(f => formData.append('files', f));
      const res = await fetch(`/api/gang-templates/${activeTemplateId}/megabases/${uploadMbId}/images`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.detail || 'Upload failed');
      }
      notify.success(`Added ${additionalFiles.length} photo(s)!`);
      setUploadMbId(null);
      setAdditionalFiles([]);
      loadTemplateDetail(activeTemplateId);
      loadTemplates();
    } catch (e: any) {
      notify.error(e.message || 'Failed to upload photos');
    } finally {
      setUploadingPhotos(false);
    }
  };

  // Delete single photo
  const handleDeletePhoto = async (imageId: number) => {
    if (!window.confirm('Delete this photo?')) return;
    try {
      await api(`/gang-templates/images/${imageId}`, { method: 'DELETE' });
      notify.success('Photo deleted');
      if (activeTemplateId) {
        loadTemplateDetail(activeTemplateId);
      }
      loadTemplates();
    } catch (e: any) {
      notify.error(e.message || 'Failed to delete photo');
    }
  };

  // 1-Click Copy Image to System Clipboard for direct Ctrl+V into the Mutiny upload dialog!
  const handleCopyImageToClipboard = async (img: GangImageItem, indexLabel?: string) => {
    try {
      // Fetch binary image blob
      const res = await fetch(img.url, { credentials: 'include' });
      const blob = await res.blob();

      // Modern Clipboard API writes PNG directly to OS clipboard
      // If image is JPEG/WebP, draw to an offscreen canvas to export as PNG for 100% OS clipboard compatibility
      let clipboardBlob: Blob = blob;
      if (blob.type !== 'image/png') {
        const bitmap = await createImageBitmap(blob);
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0);
          const pngBlob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
          if (pngBlob) clipboardBlob = pngBlob;
        }
      }

      await navigator.clipboard.write([
        new ClipboardItem({
          'image/png': clipboardBlob,
        }),
      ]);

      setCopiedId(img.id);
      setTimeout(() => setCopiedId(null), 3000);
      notify.success(`✓ Copied ${indexLabel || 'image'} to clipboard! Switch to Mutiny and press Ctrl + V.`);
    } catch (e: any) {
      // Fallback: copy image URL if direct clipboard binary write is blocked by browser policy
      try {
        const fullUrl = window.location.origin + img.url;
        await navigator.clipboard.writeText(fullUrl);
        notify.info('Copied photo URL to clipboard (Clipboard image write not supported in this browser).');
      } catch {
        notify.error('Could not copy image to clipboard.');
      }
    }
  };

  // Copy next photo in quick-step mode
  const handleQuickCopyStep = (mb: GangMegabaseItem) => {
    if (!mb.images || mb.images.length === 0) return;
    const currentIdx = copySequenceMbId === mb.id ? copySequenceIdx : 0;
    const img = mb.images[currentIdx % mb.images.length];
    const nextIdx = (currentIdx + 1) % mb.images.length;
    setCopySequenceMbId(mb.id);
    setCopySequenceIdx(nextIdx);
    handleCopyImageToClipboard(img, `Photo #${(currentIdx % mb.images.length) + 1} of ${mb.images.length}`);
  };

  // 1-Click Copy All Photo Links
  const handleCopyAllLinks = (mb: GangMegabaseItem) => {
    if (!mb.images || mb.images.length === 0) return;
    const origin = window.location.origin;
    const links = mb.images.map((img, i) => `${i + 1}. ${origin}${img.url} ${img.caption ? `(${img.caption})` : ''}`).join('\n');
    navigator.clipboard.writeText(links);
    notify.success(`Copied all ${mb.images.length} photo links to clipboard!`);
  };

  // Download All Photos as ZIP
  const handleDownloadZip = (templateId: number, mbId: number, mbTitle: string) => {
    const downloadUrl = `/api/gang-templates/${templateId}/megabases/${mbId}/zip`;
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = `${mbTitle.replace(/[^\w-]/g, '_')}_photos.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    notify.success('ZIP download started!');
  };

  // Export Full Backup
  const handleExportBackup = () => {
    const a = document.createElement('a');
    a.href = '/api/gang-templates/backup/export';
    a.download = `gang_megabase_templates_backup_${Date.now()}.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    notify.success('Full backup download started!');
  };

  // Restore Backup
  const handleRestoreBackup = async () => {
    if (!restoreFile) {
      notify.error('Please choose a backup ZIP file');
      return;
    }
    setRestoringBackup(true);
    try {
      const formData = new FormData();
      formData.append('file', restoreFile);
      const res = await fetch('/api/gang-templates/backup/import', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed to restore backup');
      notify.success(`Restored ${data.restored_templates} gangs, ${data.restored_megabases} megabases, and ${data.restored_photos} photos!`);
      backupHandlers.close();
      setRestoreFile(null);
      loadTemplates();
      if (activeTemplateId) loadTemplateDetail(activeTemplateId);
    } catch (e: any) {
      notify.error(e.message || 'Restore failed');
    } finally {
      setRestoringBackup(false);
    }
  };

  // Save Access settings (Owner only)
  const handleGrantAccess = async (discordId: string) => {
    if (!discordId.trim()) return;
    setSavingAccess(true);
    try {
      await api('/gang-templates/access', {
        method: 'PUT',
        body: JSON.stringify({ add_discord_id: discordId.trim() }),
      });
      notify.success(`Access granted to Discord ID ${discordId}`);
      setNewDiscordId('');
      loadAccessData();
    } catch (e: any) {
      notify.error(e.message || 'Failed to grant access');
    } finally {
      setSavingAccess(false);
    }
  };

  const handleRevokeAccess = async (discordId: string) => {
    setSavingAccess(true);
    try {
      await api('/gang-templates/access', {
        method: 'PUT',
        body: JSON.stringify({ remove_discord_id: discordId }),
      });
      notify.success(`Access revoked for Discord ID ${discordId}`);
      loadAccessData();
    } catch (e: any) {
      notify.error(e.message || 'Failed to revoke access');
    } finally {
      setSavingAccess(false);
    }
  };

  // RENDER: Access Denied Screen (if user was rejected by backend)
  if (error && error.includes('Access restricted')) {
    return (
      <Center mih="65vh" p="md">
        <Paper p="xl" radius="md" withBorder maw={520} ta="center" className="index-2">
          <ThemeIcon size={64} radius="xl" color="red" variant="light" mx="auto" mb="md">
            <LuLock size={32} />
          </ThemeIcon>
          <Title order={2} mb="xs">Access Restricted</Title>
          <Badge color="red" variant="filled" size="lg" mb="md">Owner Authorized Only</Badge>
          <Text c="dimmed" size="sm" mb="lg">
            Gang Megabase Templates are restricted by <strong>TTVRecod</strong>. Only TTVRecod and explicitly authorized staff members can view or manage gang megabase catalogs.
          </Text>
          <Text size="xs" c="dimmed">
            If you need access to log megabases for your gang or staff role, request access from TTVRecod (Discord ID: <code>1162838607220965377</code>).
          </Text>
        </Paper>
      </Center>
    );
  }

  return (
    <Box p="md">
      {/* Top Header */}
      <Paper p="lg" radius="md" withBorder mb="lg" className="u-background-gradient-subtle">
        <Group justify="space-between" align="center" wrap="wrap" gap="md">
          <Group gap="md">
            <ThemeIcon size={48} radius="md" variant="gradient" gradient={BRAND_GRADIENT}>
              <LuBuilding2 size={26} />
            </ThemeIcon>
            <Box>
              <Group gap="xs" align="center">
                <Title order={2} fw={800} tt="uppercase" className="u-letter-spacing-1px">
                  Gang Megabase Templates
                </Title>
                <Badge color="ember" variant="light">Catalog Vault</Badge>
              </Group>
              <Text size="xs" c="dimmed" mt={2}>
                Save gang base catalogs once. Pull, copy, or drag 12-photo sets into the official Mutiny site every restart.
              </Text>
            </Box>
          </Group>

          <Group gap="xs">
            {accessData?.is_owner && (
              <Button
                variant="light"
                color="blue"
                leftSection={<LuShield size={16} />}
                onClick={accessHandlers.open}
              >
                Manage Access
              </Button>
            )}

            <Button
              variant="default"
              leftSection={<LuFileArchive size={16} />}
              onClick={backupHandlers.open}
            >
              Backups
            </Button>

            {!activeTemplateId && (
              <Button
                variant="gradient"
                gradient={BRAND_GRADIENT}
                leftSection={<LuFolderPlus size={16} />}
                onClick={createGangHandlers.open}
              >
                + New Gang Template
              </Button>
            )}
          </Group>
        </Group>
      </Paper>

      {/* VIEW 1: GANG TEMPLATES OVERVIEW */}
      {!activeTemplateId && (
        <Stack gap="md">
          {/* Search bar */}
          <Paper p="sm" radius="md" withBorder>
            <TextInput
              placeholder="Search gang templates by name, tag (e.g. [P.O]), location, or description..."
              leftSection={<LuSearch size={16} />}
              value={search}
              onChange={e => setSearch(e.target.value)}
              rightSection={
                search ? <CloseButton onClick={() => setSearch('')} /> : undefined
              }
            />
          </Paper>

          {loading ? (
            <Center py="xl">
              <Loader color="ember" size="lg" />
            </Center>
          ) : templates.length === 0 ? (
            <Paper p="xl" radius="md" withBorder ta="center">
              <ThemeIcon size={60} radius="xl" color="gray" variant="light" mx="auto" mb="md">
                <LuFolderArchive size={30} />
              </ThemeIcon>
              <Title order={3} mb="xs">No Gang Templates Found</Title>
              <Text c="dimmed" size="sm" mb="md" maw={450} mx="auto">
                {search
                  ? 'No gang templates matched your search query.'
                  : 'Get started by creating your first gang template (e.g. Phoenix Order). You can save up to 12 pictures per megabase and copy them straight to Mutiny.'}
              </Text>
              <Button
                variant="gradient"
                gradient={BRAND_GRADIENT}
                leftSection={<LuPlus size={16} />}
                onClick={createGangHandlers.open}
              >
                Create Gang Template
              </Button>
            </Paper>
          ) : (
            <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="md">
              {templates.map(tmpl => (
                <Card
                  key={tmpl.id}
                  radius="md"
                  withBorder
                  p="lg"
                  className="u-hover-lift"
                  styles={{ root: { display: 'flex', flexDirection: 'column', justifyContent: 'space-between' } }}
                >
                  <Box>
                    <Group justify="space-between" align="flex-start" mb="xs">
                      <Group gap="xs" align="center">
                        <ThemeIcon size={34} radius="md" color="ember" variant="light">
                          <LuFolder size={18} />
                        </ThemeIcon>
                        <Box>
                          <Text fw={700} fz="md" lh={1.2}>
                            {tmpl.name}
                          </Text>
                          {tmpl.tag && (
                            <Badge size="xs" color="gray" variant="outline" mt={2}>
                              {tmpl.tag}
                            </Badge>
                          )}
                        </Box>
                      </Group>

                      <Menu position="bottom-end" shadow="md">
                        <Menu.Target>
                          <ActionIcon variant="subtle" color="gray" size="sm">
                            <LuEllipsisVertical size={16} />
                          </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item
                            color="red"
                            leftSection={<LuTrash2 size={14} />}
                            onClick={() => handleDeleteGang(tmpl.id, tmpl.name)}
                          >
                            Delete Gang Template
                          </Menu.Item>
                        </Menu.Dropdown>
                      </Menu>
                    </Group>

                    {tmpl.description && (
                      <Text size="xs" c="dimmed" lineClamp={2} mb="sm">
                        {tmpl.description}
                      </Text>
                    )}

                    {tmpl.default_location && (
                      <Group gap={4} mb="xs">
                        <LuMapPin size={12} color="#8f827e" />
                        <Text size="11px" c="dimmed">
                          {tmpl.default_location}
                        </Text>
                      </Group>
                    )}

                    <Group gap="xs" my="sm">
                      <Badge size="sm" variant="light" color="blue" leftSection={<LuLayers size={10} />}>
                        {tmpl.megabase_count} Layout{tmpl.megabase_count === 1 ? '' : 's'}
                      </Badge>
                      <Badge size="sm" variant="light" color="teal" leftSection={<LuImage size={10} />}>
                        {tmpl.image_count} Photos
                      </Badge>
                    </Group>

                    {tmpl.latest_megabase_title && (
                      <Text size="11px" c="dimmed" mt="xs">
                        Latest: <strong>{tmpl.latest_megabase_title}</strong>
                      </Text>
                    )}
                  </Box>

                  <Button
                    mt="md"
                    variant="light"
                    color="ember"
                    fullWidth
                    rightSection={<LuArrowLeft style={{ transform: 'rotate(180deg)' }} size={14} />}
                    onClick={() => setActiveTemplateId(tmpl.id)}
                  >
                    Open Workspace
                  </Button>
                </Card>
              ))}
            </SimpleGrid>
          )}
        </Stack>
      )}

      {/* VIEW 2: DRILL-DOWN WORKSPACE FOR A SPECIFIC GANG TEMPLATE */}
      {activeTemplateId && (
        <Stack gap="lg">
          {/* Gang Workspace Header & Close Out Button */}
          <Paper p="md" radius="md" withBorder>
            <Group justify="space-between" wrap="wrap" gap="md">
              <Group gap="sm">
                <Button
                  variant="subtle"
                  color="gray"
                  leftSection={<LuArrowLeft size={16} />}
                  onClick={() => setActiveTemplateId(null)}
                >
                  ← Close Out / Back to Gangs
                </Button>
                <Divider orientation="vertical" />
                <Box>
                  <Group gap="xs" align="center">
                    <Title order={3} fw={800}>
                      {activeTemplate?.name || 'Loading...'}
                    </Title>
                    {activeTemplate?.tag && (
                      <Badge size="md" color="ember" variant="filled">
                        {activeTemplate.tag}
                      </Badge>
                    )}
                  </Group>
                  {activeTemplate?.description && (
                    <Text size="xs" c="dimmed" mt={2}>
                      {activeTemplate.description}
                    </Text>
                  )}
                </Box>
              </Group>

              <Group gap="xs">
                <Button
                  variant="gradient"
                  gradient={BRAND_GRADIENT}
                  leftSection={<LuPlus size={16} />}
                  onClick={createMegabaseHandlers.open}
                >
                  + Submit Megabase Layout
                </Button>
              </Group>
            </Group>
          </Paper>

          {/* Megabases List under this Gang */}
          {loadingDetail ? (
            <Center py="xl">
              <Loader color="ember" size="lg" />
            </Center>
          ) : !activeTemplate || activeTemplate.megabases.length === 0 ? (
            <Paper p="xl" radius="md" withBorder ta="center">
              <ThemeIcon size={54} radius="xl" color="ember" variant="light" mx="auto" mb="md">
                <LuBuilding2 size={28} />
              </ThemeIcon>
              <Title order={4} mb="xs">No Megabase Layouts Saved Yet</Title>
              <Text size="sm" c="dimmed" mb="md" maw={450} mx="auto">
                Submit a megabase for {activeTemplate?.name} (e.g. &ldquo;Industrial Hangar Megabase&rdquo;) and attach up to 12 photos. Every restart, you can pull this catalog in 2 seconds.
              </Text>
              <Button
                variant="gradient"
                gradient={BRAND_GRADIENT}
                leftSection={<LuPlus size={16} />}
                onClick={createMegabaseHandlers.open}
              >
                Submit First Megabase
              </Button>
            </Paper>
          ) : (
            <Stack gap="xl">
              {activeTemplate.megabases.map(mb => {
                const photos = mb.images || [];
                const isQuickCopying = copySequenceMbId === mb.id;
                const nextPhotoNum = (copySequenceIdx % Math.max(photos.length, 1)) + 1;

                return (
                  <Paper key={mb.id} p="lg" radius="md" withBorder>
                    {/* Megabase Card Header */}
                    <Group justify="space-between" align="flex-start" wrap="wrap" gap="md" mb="md">
                      <Box>
                        <Group gap="xs" align="center">
                          <Title order={4} fw={700}>
                            {mb.title}
                          </Title>
                          {mb.location && (
                            <Badge color="blue" variant="light" leftSection={<LuMapPin size={10} />}>
                              {mb.location}
                            </Badge>
                          )}
                          <Badge color="gray" variant="outline">
                            {photos.length} / 12 Photos
                          </Badge>
                        </Group>

                        {(mb.builder_name || mb.builder_steam_id) && (
                          <Group gap="xs" mt={4}>
                            <LuUser size={12} color="#8f827e" />
                            <Text size="11px" c="dimmed">
                              Builder: <strong>{mb.builder_name || 'Unknown'}</strong> {mb.builder_steam_id ? `(${mb.builder_steam_id})` : ''}
                            </Text>
                          </Group>
                        )}

                        {mb.notes && (
                          <Text size="xs" c="dimmed" mt={4} maw={600}>
                            {mb.notes}
                          </Text>
                        )}
                      </Box>

                      {/* Top Action Buttons for this Megabase */}
                      <Group gap="xs" wrap="wrap">
                        {/* 1-Click Quick Step Copy Button */}
                        {photos.length > 0 && (
                          <Button
                            variant="filled"
                            color="teal"
                            size="xs"
                            leftSection={<LuClipboardCheck size={14} />}
                            onClick={() => handleQuickCopyStep(mb)}
                          >
                            Copy Next Photo (#{nextPhotoNum}/{photos.length})
                          </Button>
                        )}

                        {photos.length > 0 && (
                          <Button
                            variant="light"
                            color="blue"
                            size="xs"
                            leftSection={<LuDownload size={14} />}
                            onClick={() => handleDownloadZip(activeTemplate.id, mb.id, mb.title)}
                          >
                            Download All (ZIP)
                          </Button>
                        )}

                        {photos.length > 0 && (
                          <Button
                            variant="default"
                            size="xs"
                            leftSection={<LuCopy size={14} />}
                            onClick={() => handleCopyAllLinks(mb)}
                          >
                            Copy Links
                          </Button>
                        )}

                        {photos.length < 12 && (
                          <Button
                            variant="default"
                            size="xs"
                            leftSection={<LuImagePlus size={14} />}
                            onClick={() => {
                              setUploadMbId(mb.id);
                              setAdditionalFiles([]);
                            }}
                          >
                            + Add Photos
                          </Button>
                        )}

                        <Menu position="bottom-end" shadow="md">
                          <Menu.Target>
                            <ActionIcon variant="subtle" color="gray" size="sm">
                              <LuEllipsisVertical size={16} />
                            </ActionIcon>
                          </Menu.Target>
                          <Menu.Dropdown>
                            <Menu.Item
                              color="red"
                              leftSection={<LuTrash2 size={14} />}
                              onClick={() => handleDeleteMegabase(mb.id, mb.title)}
                            >
                              Delete Megabase
                            </Menu.Item>
                          </Menu.Dropdown>
                        </Menu>
                      </Group>
                    </Group>

                    {/* Photos Gallery Grid (up to 12 max) */}
                    {photos.length === 0 ? (
                      <Paper p="md" radius="sm" withBorder ta="center" className="u-background-transparent-white-02">
                        <Text size="xs" c="dimmed">
                          No photos attached yet. Click <strong>&ldquo;+ Add Photos&rdquo;</strong> to attach up to 12 screenshots.
                        </Text>
                      </Paper>
                    ) : (
                      <SimpleGrid cols={{ base: 2, sm: 3, md: 4, lg: 6 }} spacing="sm">
                        {photos.map((img, idx) => {
                          const isCopied = copiedId === img.id;
                          return (
                            <Card key={img.id} p="xs" radius="sm" withBorder className="u-hover-lift">
                              <Box pos="relative" mb="xs" style={{ borderRadius: 6, overflow: 'hidden' }}>
                                <Image
                                  src={img.url}
                                  alt={img.caption || img.filename}
                                  height={120}
                                  fit="cover"
                                  fallbackSrc="https://placehold.co/300x200?text=Image+Unavailable"
                                />
                                <Badge
                                  pos="absolute"
                                  top={6}
                                  left={6}
                                  size="xs"
                                  variant="filled"
                                  color="dark"
                                  style={{ opacity: 0.9 }}
                                >
                                  #{idx + 1}
                                </Badge>
                                <ActionIcon
                                  pos="absolute"
                                  top={6}
                                  right={6}
                                  size="xs"
                                  color="red"
                                  variant="filled"
                                  onClick={() => handleDeletePhoto(img.id)}
                                  title="Delete photo"
                                >
                                  <LuTrash2 size={10} />
                                </ActionIcon>
                              </Box>

                              <Text size="11px" fw={600} truncate title={img.caption || img.filename} mb="xs">
                                {img.caption || img.filename}
                              </Text>

                              {/* 1-Click Copy Image Button */}
                              <Button
                                size="compact-xs"
                                variant={isCopied ? 'filled' : 'light'}
                                color={isCopied ? 'green' : 'ember'}
                                fullWidth
                                leftSection={isCopied ? <LuCheck size={12} /> : <LuClipboard size={12} />}
                                onClick={() => handleCopyImageToClipboard(img, `Photo #${idx + 1}`)}
                              >
                                {isCopied ? 'Copied!' : 'Copy Image'}
                              </Button>
                            </Card>
                          );
                        })}
                      </SimpleGrid>
                    )}
                  </Paper>
                );
              })}
            </Stack>
          )}
        </Stack>
      )}

      {/* MODAL: CREATE GANG TEMPLATE */}
      <Modal
        opened={createGangOpened}
        onClose={createGangHandlers.close}
        title={<Title order={4}>Create Gang Template</Title>}
        radius="md"
      >
        <Stack gap="sm">
          <TextInput
            label="Gang Name"
            placeholder="e.g. Phoenix Order, The Cartel, Bloods"
            required
            value={gangName}
            onChange={e => setGangName(e.target.value)}
          />
          <TextInput
            label="Gang Tag"
            placeholder="e.g. [P.O], {C}, | Mutiny"
            value={gangTag}
            onChange={e => setGangTag(e.target.value)}
          />
          <TextInput
            label="Default Location"
            placeholder="e.g. Industrial Hangar, Suburbs Compound, Downtown Bank"
            value={gangLoc}
            onChange={e => setGangLoc(e.target.value)}
          />
          <Textarea
            label="Description & Base Guidelines"
            placeholder="Base notes, rules to watch out for, door configurations, keypads..."
            minRows={2}
            value={gangDesc}
            onChange={e => setGangDesc(e.target.value)}
          />
          <Group justify="flex-end" mt="md">
            <Button variant="default" onClick={createGangHandlers.close}>
              Cancel
            </Button>
            <Button
              variant="gradient"
              gradient={BRAND_GRADIENT}
              loading={submittingGang}
              onClick={handleCreateGang}
            >
              Save Gang Template
            </Button>
          </Group>
        </Stack>
      </Modal>

      {/* MODAL: SUBMIT MEGABASE (WITH UP TO 12 PHOTOS) */}
      <Modal
        opened={createMegabaseOpened}
        onClose={createMegabaseHandlers.close}
        title={<Title order={4}>Submit Megabase for {activeTemplate?.name}</Title>}
        size="lg"
        radius="md"
      >
        <Stack gap="sm">
          <TextInput
            label="Layout / Megabase Title"
            placeholder="e.g. Industrial Hangar Megabase V1"
            required
            value={mbTitle}
            onChange={e => setMbTitle(e.target.value)}
          />
          <Grid>
            <Grid.Col span={6}>
              <TextInput
                label="Location"
                placeholder="e.g. Industrial Hangar 1"
                value={mbLocation}
                onChange={e => setMbLocation(e.target.value)}
              />
            </Grid.Col>
            <Grid.Col span={6}>
              <TextInput
                label="Builder Name"
                placeholder="In-game RP name"
                value={mbBuilder}
                onChange={e => setMbBuilder(e.target.value)}
              />
            </Grid.Col>
          </Grid>
          <TextInput
            label="Builder SteamID64 (Optional)"
            placeholder="76561198..."
            value={mbSteamId}
            onChange={e => setMbSteamId(e.target.value)}
          />
          <Textarea
            label="Notes / Defenses / Keypads"
            placeholder="1 fading door airlock, 2 keypads with 5s hold, 1 entrance..."
            minRows={2}
            value={mbNotes}
            onChange={e => setMbNotes(e.target.value)}
          />

          <Divider my="xs" label="Megabase Photo Catalog (Max 12 Pictures)" labelPosition="center" />

          <FileInput
            label="Upload Screenshots (Select up to 12)"
            description="Select multiple images from your PC or drag & drop. PNG, JPEG, WebP supported."
            placeholder="Click to browse or drop up to 12 screenshots..."
            leftSection={<LuImage size={16} />}
            multiple
            accept="image/png,image/jpeg,image/webp,image/gif"
            value={mbFiles}
            onChange={setMbFiles}
          />

          {mbFiles.length > 0 && (
            <Paper p="xs" radius="sm" withBorder className="u-background-transparent-white-02">
              <Group justify="space-between">
                <Text size="xs" fw={600}>
                  {mbFiles.length} / 12 photos selected
                </Text>
                <Button size="compact-xs" variant="subtle" color="red" onClick={() => setMbFiles([])}>
                  Clear All
                </Button>
              </Group>
              <Text size="11px" c="dimmed" mt={4}>
                {mbFiles.map(f => f.name).join(', ')}
              </Text>
            </Paper>
          )}

          <Group justify="flex-end" mt="md">
            <Button variant="default" onClick={createMegabaseHandlers.close}>
              Cancel
            </Button>
            <Button
              variant="gradient"
              gradient={BRAND_GRADIENT}
              loading={submittingMb}
              onClick={handleCreateMegabase}
            >
              Submit Megabase & Catalog
            </Button>
          </Group>
        </Stack>
      </Modal>

      {/* MODAL: ADD MORE PHOTOS TO EXISTING MEGABASE */}
      <Modal
        opened={uploadMbId !== null}
        onClose={() => {
          setUploadMbId(null);
          setAdditionalFiles([]);
        }}
        title={<Title order={4}>Add Photos to Megabase Catalog</Title>}
        radius="md"
      >
        <Stack gap="sm">
          <FileInput
            label="Select Images (up to 12 max total)"
            placeholder="Browse or drop images..."
            multiple
            accept="image/png,image/jpeg,image/webp,image/gif"
            value={additionalFiles}
            onChange={setAdditionalFiles}
          />
          {additionalFiles.length > 0 && (
            <Text size="xs" c="dimmed">
              Selected: {additionalFiles.map(f => f.name).join(', ')}
            </Text>
          )}
          <Group justify="flex-end" mt="md">
            <Button variant="default" onClick={() => setUploadMbId(null)}>
              Cancel
            </Button>
            <Button
              variant="gradient"
              gradient={BRAND_GRADIENT}
              loading={uploadingPhotos}
              disabled={additionalFiles.length === 0}
              onClick={handleUploadAdditionalPhotos}
            >
              Upload Photos
            </Button>
          </Group>
        </Stack>
      </Modal>

      {/* MODAL: BACKUPS & RESTORE */}
      <Modal
        opened={backupOpened}
        onClose={backupHandlers.close}
        title={<Title order={4}>Gang Templates Backup & Restore</Title>}
        radius="md"
      >
        <Stack gap="md">
          <Paper p="md" radius="sm" withBorder>
            <Group justify="space-between" align="center">
              <Box>
                <Text fw={600} size="sm">Export Full Backup (.zip)</Text>
                <Text size="xs" c="dimmed">
                  Downloads all gang templates, megabases, and raw photo archives into a single zip.
                </Text>
              </Box>
              <Button
                variant="light"
                color="blue"
                leftSection={<LuHardDriveDownload size={16} />}
                onClick={handleExportBackup}
              >
                Export
              </Button>
            </Group>
          </Paper>

          {accessData?.is_owner && (
            <Paper p="md" radius="sm" withBorder>
              <Text fw={600} size="sm" mb="xs">Restore from Backup Archive</Text>
              <Text size="xs" c="dimmed" mb="sm">
                Upload a previously exported .zip backup archive to restore templates, megabases, and photos.
              </Text>
              <FileInput
                placeholder="Select backup .zip file..."
                accept=".zip,application/zip"
                value={restoreFile}
                onChange={setRestoreFile}
                mb="sm"
              />
              <Button
                variant="filled"
                color="orange"
                fullWidth
                disabled={!restoreFile}
                loading={restoringBackup}
                leftSection={<LuHardDriveUpload size={16} />}
                onClick={handleRestoreBackup}
              >
                Restore Backup
              </Button>
            </Paper>
          )}
        </Stack>
      </Modal>

      {/* MODAL: MANAGE ACCESS (OWNER ONLY) */}
      <Modal
        opened={accessOpened}
        onClose={accessHandlers.close}
        title={<Title order={4}>Manage Access to Gang Megabase Templates</Title>}
        radius="md"
        size="md"
      >
        <Stack gap="md">
          <Alert color="blue" title="Owner Access Control" icon={<LuShield size={16} />}>
            By default, only you (<strong>TTVRecod</strong>) have access. You can grant access to specific staff members below.
          </Alert>

          <Box>
            <Text fw={600} size="sm" mb="xs">Grant Access to Staff Member</Text>
            <Group gap="xs">
              <Select
                placeholder="Pick staff member or type Discord ID..."
                data={(accessData?.staff_suggestions || []).map(s => ({
                  value: s.discord_id,
                  label: `${s.display_name} (${s.username})`,
                }))}
                searchable
                value={newDiscordId}
                onChange={v => setNewDiscordId(v || '')}
                style={{ flex: 1 }}
              />
              <Button
                variant="filled"
                color="ember"
                disabled={!newDiscordId}
                loading={savingAccess}
                onClick={() => handleGrantAccess(newDiscordId)}
              >
                Grant Access
              </Button>
            </Group>
          </Box>

          <Divider label="Currently Authorized Users" labelPosition="center" />

          {(!accessData?.allowed_discord_ids || accessData.allowed_discord_ids.length === 0) ? (
            <Text size="xs" c="dimmed" ta="center">
              No additional users authorized yet. Only TTVRecod has access.
            </Text>
          ) : (
            <Stack gap="xs">
              {accessData.allowed_discord_ids.map(did => {
                const staff = accessData.staff_suggestions?.find(s => s.discord_id === did);
                return (
                  <Paper key={did} p="xs" radius="sm" withBorder>
                    <Group justify="space-between">
                      <Group gap="xs">
                        <ThemeIcon size={24} radius="xl" color="teal" variant="light">
                          <LuUserCheck size={14} />
                        </ThemeIcon>
                        <Box>
                          <Text size="xs" fw={600}>
                            {staff?.display_name || staff?.username || `Discord ID ${did}`}
                          </Text>
                          <Text size="10px" c="dimmed">
                            ID: {did}
                          </Text>
                        </Box>
                      </Group>
                      <Button
                        size="compact-xs"
                        variant="subtle"
                        color="red"
                        onClick={() => handleRevokeAccess(did)}
                      >
                        Revoke
                      </Button>
                    </Group>
                  </Paper>
                );
              })}
            </Stack>
          )}
        </Stack>
      </Modal>
    </Box>
  );
}
