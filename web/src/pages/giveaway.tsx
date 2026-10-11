import { useCallback, useEffect, useRef, useState } from 'react';
import { Anchor, Avatar, Badge, Box, Button, Code, Container, Group, Loader, Paper, Stack, Text, Title } from '@mantine/core';
import { api, Row } from '../lib/api';
import { notify } from '../app/ui';
import { Select } from '../components/common/select';
import { date } from '../lib/format';
import { PageHeader as Header } from '../components/common/blocks';
import { navigate } from '../app/router';
import { WheelOfNames } from '../components/giveaway/wheel';
import { CC } from '../components/command-center/nav';
import { Brand } from './public';
import classes from '../styles/public.module.css';
import { imageProblem, PrizeEditor, PrizeImage, usePastedImage } from '../components/giveaway/prize-editor';

const uploadImage = (id: string, file: File) => {
  const form = new FormData();
  form.append('file', file);
  return api(`/wheels/${id}/image`, { method: 'PUT', body: form });
};

/** Save a wheel with its prize and screenshot. A screenshot already on the server is copied to the new wheel. */
async function saveWheel(body: Row, image?: PrizeImage): Promise<Row> {
  const saved = await api('/wheels', { method: 'POST', body: JSON.stringify(body) });
  if (!image) return saved;
  try {
    let file = image.file;
    if (!file) {
      const blob = await (await fetch(image.url)).blob();
      file = new File([blob], 'prize', { type: blob.type });
    }
    return await uploadImage(saved.id, file);
  } catch (e: any) {
    notify.error(`The wheel was saved, but not its screenshot: ${e.message}`);
    return saved;
  }
}

/** Wheels that only exist in the browser (typed or loaded from voice) get a unique local id. */
const isUnsaved = (id: string) => /^(new|voice-)/.test(id);
const freshWheel = (): Row => ({ id: `new-${Date.now()}`, title: 'Giveaway wheel', names: [] });

export function GiveawayPage({ wheelId }: { wheelId?: string }) {
  const [wheels, setWheels] = useState<Row[]>([]);
  const [current, setCurrent] = useState<Row>(freshWheel);
  const [voice, setVoice] = useState<Row>({ channels: [] });
  const [channelId, setChannelId] = useState('');
  const [loadingVoice, setLoadingVoice] = useState(false);

  const load = () => api('/wheels').then(setWheels).catch(() => {});
  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!wheelId) {
      // Back on /giveaway: drop a wheel that was loaded from a URL, keep a typed / voice one.
      setCurrent(old => (isUnsaved(old.id) ? old : freshWheel()));
      return;
    }
    let stale = false; // Ignore out-of-order responses when the URL changes quickly.
    api(`/wheels/${wheelId}`)
      .then(wheel => { if (!stale) setCurrent(wheel); })
      .catch((e: any) => {
        if (stale) return;
        notify.error(e.message);
        navigate(`${CC}/giveaway`, { replace: true });
      });
    return () => { stale = true; };
  }, [wheelId]);

  const open = (id: string) => navigate(`${CC}/giveaway/${id}`);

  // Saved ids of browser-only wheels, keyed by the wheel they belong to.
  const savedIds = useRef(new Map<string, string>());

  // The prize of the wheel on screen. Saved wheels save it on demand; browser-only wheels keep it until they are saved.
  const [prize, setPrize] = useState(''), [savedPrize, setSavedPrize] = useState('');
  const [image, setImage] = useState<PrizeImage>();
  const [savedId, setSavedId] = useState<string>();
  const [savingPrize, setSavingPrize] = useState(false), [uploading, setUploading] = useState(false);
  const currentKey = useRef(current.id), prizeRef = useRef(prize), imageRef = useRef(image);
  currentKey.current = current.id; prizeRef.current = prize; imageRef.current = image;
  useEffect(() => {
    setPrize(current.prize || '');
    setSavedPrize(current.prize || '');
    setImage(current.image_url ? { url: current.image_url } : undefined);
    setSavedId(isUnsaved(current.id) ? savedIds.current.get(current.id) : current.id);
  }, [current]);
  // Local previews hold memory until revoked.
  useEffect(() => () => { if (image?.file) URL.revokeObjectURL(image.url); }, [image]);

  /** Show what was just saved for the wheel on screen. */
  const showSaved = (wheelKey: string, saved: Row) => {
    if (currentKey.current !== wheelKey) return;
    setSavedId(saved.id);
    setSavedPrize(saved.prize || '');
    if (saved.image_url) setImage({ url: saved.image_url });
  };

  const savePrize = async () => {
    if (!savedId || savingPrize) return;
    setSavingPrize(true);
    try {
      const saved = await api(`/wheels/${savedId}`, { method: 'PATCH', body: JSON.stringify({ prize }) });
      setSavedPrize(saved.prize || '');
      setPrize(saved.prize || '');
      notify.success(saved.prize ? `Prize saved: ${saved.prize}` : 'Prize cleared.');
      load();
    } catch (e: any) {
      notify.error(`Prize not saved: ${e.message}`);
    } finally {
      setSavingPrize(false);
    }
  };

  const pickImage = useCallback(async (file: File) => {
    const problem = imageProblem(file);
    if (problem) { notify.error(problem); return; }
    if (!savedId) { setImage({ url: URL.createObjectURL(file), file }); return; }
    setUploading(true);
    try {
      const saved = await uploadImage(savedId, file);
      setImage(saved.image_url ? { url: saved.image_url } : undefined);
      notify.success('Screenshot saved.');
      load();
    } catch (e: any) {
      notify.error(`Screenshot not saved: ${e.message}`);
    } finally {
      setUploading(false);
    }
  }, [savedId]);
  usePastedImage(pickImage, !uploading);

  const removeImage = async () => {
    if (savedId && !image?.file) {
      setUploading(true);
      try {
        await api(`/wheels/${savedId}/image`, { method: 'DELETE' });
        load();
      } catch (e: any) {
        notify.error(`Screenshot not removed: ${e.message}`);
        return;
      } finally {
        setUploading(false);
      }
    }
    setImage(undefined);
  };

  // Winners feed the weekly meeting notes. Unsaved wheels (voice / typed) are saved on their first win.
  // Saved ids are keyed by the wheel they belong to, so a winner always lands on its own wheel.
  const recordWinner = (wheelKey: string) => async (winner: string, title: string, names: string[]) => {
    try {
      const savedId = isUnsaved(wheelKey) ? savedIds.current.get(wheelKey) : wheelKey;
      if (savedId) {
        await api(`/wheels/${savedId}/winners`, { method: 'POST', body: JSON.stringify({ name: winner }) });
      } else {
        const saved = await saveWheel({ title, names, winners: [winner], prize: prizeRef.current || null }, imageRef.current);
        savedIds.current.set(wheelKey, saved.id);
        showSaved(wheelKey, saved);
      }
      load();
    } catch (e: any) {
      notify.error(`Winner not saved: ${e.message}`);
    }
  };

  const loadVoice = () => api('/voice-channels')
    .then((value: Row) => {
      setVoice(value);
      setChannelId(old => {
        if (old) return old;
        const preferred = value.channels.find((c: Row) => /gang\s*meeting/i.test(c.name)) || value.channels[0];
        return preferred?.id || '';
      });
    })
    .catch(() => {});
  useEffect(() => { loadVoice(); }, []);

  const channel = voice.channels.find((c: Row) => c.id === channelId);

  const fromVoice = async () => {
    setLoadingVoice(true);
    try {
      const fresh = await api('/voice-channels');
      setVoice(fresh);
      const live = fresh.channels.find((c: Row) => c.id === channelId);
      if (!live) return notify.error('Voice channel not found.');
      if (!live.members.length) return notify.info(`Nobody is in ${live.name} right now.`);
      setCurrent({
        id: `voice-${live.id}-${Date.now()}`,
        title: `Voice: ${live.name}`,
        names: live.members.map((m: Row) => m.name),
      });
    } catch (e: any) {
      notify.error(`Could not load the voice channel: ${e.message}`);
    } finally {
      setLoadingVoice(false);
    }
  };

  return (
    <>
      <Header title="Giveaway" subtitle="Spin a wheel of names. Wheels created with /spin in Discord appear here." />

      <Paper p="md" radius="md" mb="xs">
        <Group align="flex-end" gap="sm" wrap="wrap">
          <Box flex="1 1 220px" maw={420}>
            <Select
              label="Names from a voice channel"
              value={channelId}
              onChange={setChannelId}
              onOpen={loadVoice}
              placeholder="No voice channels synced yet"
              searchPlaceholder="Search voice channels…"
              options={voice.channels.map((c: Row) => ({ value: c.id, label: c.name, hint: `${c.members.length} in voice` }))}
            />
          </Box>
          <Button onClick={fromVoice} disabled={!channelId} loading={loadingVoice}>
            Load {channel ? channel.members.length : 0} names
          </Button>
          {voice.updated_at && (
            <Text size="xs" c="dimmed" pb={10}>Updated {date(voice.updated_at)}</Text>
          )}
        </Group>
      </Paper>

      <PrizeEditor
        prize={prize}
        onPrizeChange={setPrize}
        image={image}
        onPickImage={pickImage}
        onRemoveImage={removeImage}
        saved={!!savedId}
        prizeDirty={prize.trim() !== savedPrize}
        onSavePrize={savePrize}
        savingPrize={savingPrize}
        uploading={uploading}
      />

      <WheelOfNames
        key={current.id}
        initialNames={current.names}
        initialTitle={current.title}
        prize={prize.trim() || null}
        imageUrl={image?.url}
        onWinner={recordWinner(current.id)}
        onShare={async (title, names) => {
          const saved = await saveWheel({ title, names, prize: prize.trim() || null }, image);
          load();
          return `${location.origin}/wheel/${saved.id}`;
        }}
      />

      <Box component="section" py="lg">
        <Title order={3} tt="uppercase" mb="sm">Recent wheels</Title>
        {wheels.length ? (
          <Stack gap="xs">
            {wheels.map(w => (
              <Paper key={w.id} p="sm" radius="md">
                <Group justify="space-between" wrap="wrap" gap="sm">
                  {w.image_url && <Avatar src={w.image_url} alt="" radius="sm" size="lg" />}
                  <Box miw={0} flex="1 1 260px">
                    <Group gap="xs" wrap="nowrap">
                      <Text fw={700} c="ember.2" truncate>{w.title}</Text>
                      {w.prize && <Badge variant="light" className="u-flex-shrink-0">{w.prize}</Badge>}
                    </Group>
                    <Text size="sm" c="dimmed">
                      {w.count} names · {w.source === 'discord' ? 'From /spin' : 'Saved on website'}
                      {w.winners?.length
                        ? ` · Winner${w.winners.length > 1 ? 's' : ''}: ${w.winners.map((x: Row) => x.name).join(', ')}`
                        : ''}
                    </Text>
                  </Box>
                  <Group gap="sm" wrap="nowrap">
                    <Text size="xs" c="dimmed">{date(w.created_at)}</Text>
                    <Button size="xs" variant="default" onClick={() => open(w.id)}>Load</Button>
                    <Anchor href={`/wheel/${w.id}`} target="_blank" rel="noreferrer" size="sm">Open</Anchor>
                  </Group>
                </Group>
              </Paper>
            ))}
          </Stack>
        ) : (
          <Text c="dimmed">
            No wheels yet. Use <Code>/spin</Code> in Discord or share a wheel from here.
          </Text>
        )}
      </Box>
    </>
  );
}

export function WheelPage({ id }: { id?: string }) {
  const [wheel, setWheel] = useState<Row | undefined>(id ? undefined : freshWheel());
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) {
      setWheel(old => (old && isUnsaved(old.id) ? old : freshWheel()));
      setError('');
      return;
    }
    let stale = false;
    setWheel(undefined);
    setError('');
    api(`/wheels/${id}`)
      .then(value => { if (!stale) setWheel(value); })
      .catch((e: any) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [id]);

  return (
    <Box component="main" className={classes.page}>
      <Box component="nav" aria-label="Main" className={classes.nav}>
        <Container size="xl" w="100%">
          <Group justify="space-between" wrap="nowrap">
            <Brand />
            <Anchor href="/" className={classes.navLink} underline="never">Home</Anchor>
          </Group>
        </Container>
      </Box>
      <Container size="xl" py="xl">
        {error ? (
          <Stack gap="xs" py="xl">
            <Title order={2} tt="uppercase">Wheel not found</Title>
            <Text c="dimmed">{error}</Text>
          </Stack>
        ) : wheel ? (
          <WheelOfNames key={wheel.id} initialNames={wheel.names} initialTitle={wheel.title} prize={wheel.prize} imageUrl={wheel.image_url} />
        ) : (
          <Group gap="sm" py="xl">
            <Loader size="sm" />
            <Text c="dimmed">Loading wheel…</Text>
          </Group>
        )}
      </Container>
    </Box>
  );
}
