import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Anchor, Badge, Box, Button, Group, Image, Modal, Paper, Stack, Text, TextInput, Textarea, Title } from '@mantine/core';
import { notify } from '../../app/ui';
import { BRAND_GRADIENT } from '../../app/theme';
import { Eyebrow } from '../common/blocks';
import classes from '../../styles/wheel.module.css';

// A Wheel of Names style picker. The pointer sits on the right (angle 0); a
// segment wins when it is under the pointer once the wheel stops.
const TAU = Math.PI * 2;
const SPIN_MS = 7000;
const CONFETTI_MS = 3500;
const COLORS = ['#f04418', '#ff912d', '#8f2d0e', '#ffb347', '#c2410c', '#ff6826'];
const DARK_TEXT = new Set(['#ff912d', '#ffb347', '#ff6826']);

const parseNames = (text: string) => text.split('\n').map(name => name.trim()).filter(Boolean);
const mod = (value: number, by: number) => ((value % by) + by) % by;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 4);
const randomUnit = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const indexAt = (rotation: number, count: number) => Math.floor(mod(-rotation, TAU) / (TAU / count)) % count;

function segmentColor(index: number, count: number) {
  // Keep the last segment from matching the first one it touches.
  const color = COLORS[index % COLORS.length];
  return index === count - 1 && count % COLORS.length === 1 && count > 1 ? COLORS[2] : color;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text;
  let end = text.length;
  while (end > 1 && ctx.measureText(text.slice(0, end) + '…').width > width) end--;
  return text.slice(0, end) + '…';
}

function drawWheel(canvas: HTMLCanvasElement, names: string[], rotation: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const size = canvas.clientWidth, ratio = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(size * ratio)) {
    canvas.width = Math.round(size * ratio);
    canvas.height = Math.round(size * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, size, size);
  const center = size / 2, radius = center - 18;

  ctx.save();
  ctx.translate(center, center);
  if (!names.length) {
    ctx.beginPath(); ctx.arc(0, 0, radius, 0, TAU); ctx.fillStyle = '#17181c'; ctx.fill();
    ctx.strokeStyle = '#36383e'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#979aa1'; ctx.font = '600 16px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Add names to fill the wheel', 0, radius * .55);
  } else {
    const segment = TAU / names.length;
    const fontSize = Math.min(24, segment * radius * .55);
    names.forEach((name, i) => {
      const start = rotation + i * segment, color = segmentColor(i, names.length);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, radius, start, start + segment); ctx.closePath();
      ctx.fillStyle = color; ctx.fill();
      if (names.length <= 120) { ctx.strokeStyle = '#0b0c0f55'; ctx.lineWidth = 1; ctx.stroke(); }
      if (fontSize < 6) return;
      ctx.save(); ctx.rotate(start + segment / 2);
      ctx.fillStyle = DARK_TEXT.has(color) ? '#1a0d06' : '#fff7f0';
      ctx.font = `700 ${fontSize}px Inter, sans-serif`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(fitText(ctx, name, radius * .68), radius - 16, 0);
      ctx.restore();
    });
  }
  // Rim and hub.
  ctx.beginPath(); ctx.arc(0, 0, radius, 0, TAU); ctx.strokeStyle = '#ff6826'; ctx.lineWidth = 5; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, radius * .14, 0, TAU); ctx.fillStyle = '#0b0c0f'; ctx.fill();
  ctx.strokeStyle = '#ff6826'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#ff7a33'; ctx.font = `700 ${Math.max(14, radius * .1)}px 'Barlow Condensed', sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('✦', 0, 1);
  ctx.restore();

  // Fixed pointer on the right, pointing at the wheel.
  ctx.beginPath(); ctx.moveTo(size - 34, center); ctx.lineTo(size - 4, center - 16); ctx.lineTo(size - 4, center + 16); ctx.closePath();
  ctx.fillStyle = '#fff'; ctx.shadowColor = '#000a'; ctx.shadowBlur = 8; ctx.fill(); ctx.shadowBlur = 0;
}

/** Full-screen confetti burst. Returns a function that stops it early (used on unmount). */
function launchConfetti(): () => void {
  const canvas = document.createElement('canvas');
  canvas.className = classes.confetti;
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return () => {};
  }
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  const pieces = Array.from({ length: 180 }, () => ({
    x: innerWidth / 2,
    y: innerHeight / 3,
    vx: (Math.random() - .5) * 18,
    vy: Math.random() * -16 - 4,
    size: 5 + Math.random() * 6,
    spin: Math.random() * TAU,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
  }));
  const started = performance.now();
  let raf = 0;
  const stop = () => {
    cancelAnimationFrame(raf);
    canvas.remove();
  };
  const frame = (now: number) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pieces.forEach(p => {
      p.vy += .45; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.spin += .2;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.spin);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    });
    if (now - started < CONFETTI_MS) raf = requestAnimationFrame(frame);
    else stop();
  };
  raf = requestAnimationFrame(frame);
  return stop;
}

type WheelProps = {
  initialNames?: string[];
  initialTitle?: string;
  onShare?: (title: string, names: string[]) => Promise<string>;
  onWinner?: (winner: string, title: string, names: string[]) => void;
  /** What the giveaway is for, e.g. "$50M" or a weapon. */
  prize?: string | null;
  /** Optional screenshot of the prize. */
  imageUrl?: string | null;
};

/** Prize line and screenshot, shown above the wheel and in the winner popup. */
function PrizeBanner({ prize, imageUrl, large = false }: { prize?: string | null; imageUrl?: string | null; large?: boolean }) {
  if (!prize && !imageUrl) return null;
  return (
    <Stack gap="xs" align="center">
      {prize && (
        <Text fw={700} fz={large ? 'xl' : 'lg'} ta="center">
          <Text span c="dimmed" fz="sm" tt="uppercase" fw={700} className="u-letter-spacing-2px">Prize · </Text>
          {prize}
        </Text>
      )}
      {imageUrl && (
        <Anchor href={imageUrl} target="_blank" rel="noreferrer" aria-label="Open the prize screenshot full size">
          <Image src={imageUrl} alt={prize ? `Screenshot of the prize: ${prize}` : 'Screenshot of the prize'}
            radius="md" mah={large ? 260 : 180} w="auto" maw="100%" fit="contain" />
        </Anchor>
      )}
    </Stack>
  );
}

export function WheelOfNames({ initialNames = [], initialTitle = 'Giveaway wheel', onShare, onWinner, prize, imageUrl }: WheelProps) {
  const [text, setText] = useState(initialNames.join('\n'));
  const [title, setTitle] = useState(initialTitle);
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<string>();
  const [winnerOpen, setWinnerOpen] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [muted, setMuted] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [share, setShare] = useState<{ link: string; copied: boolean }>();
  const names = useMemo(() => parseNames(text), [text]);
  const entriesId = useId();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rotation = useRef(0);
  const audio = useRef<AudioContext | undefined>(undefined);
  const spinFrame = useRef(0);
  const spinningRef = useRef(false); // Synchronous guard: a double click must not start two spins.
  const mutedRef = useRef(muted); // Read live by the running animation, so toggling mid-spin works.
  const stopConfetti = useRef<(() => void) | undefined>(undefined);
  mutedRef.current = muted;

  useEffect(() => {
    const redraw = () => canvasRef.current && drawWheel(canvasRef.current, names, rotation.current);
    redraw();
    window.addEventListener('resize', redraw);
    return () => window.removeEventListener('resize', redraw);
  }, [names]);

  // Stop everything on unmount: a wheel replaced mid-spin must never report a winner.
  useEffect(() => () => {
    cancelAnimationFrame(spinFrame.current);
    spinningRef.current = false;
    stopConfetti.current?.();
    audio.current?.close().catch(() => {});
    audio.current = undefined;
  }, []);

  const tick = () => {
    if (mutedRef.current) return;
    try {
      const ctx = audio.current ??= new AudioContext();
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 1400;
      gain.gain.setValueAtTime(.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + .03);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + .03);
    } catch {
      // Audio is a nice-to-have; never let it break the spin.
    }
  };

  const spin = () => {
    if (spinningRef.current || names.length < 2) return;
    spinningRef.current = true;
    const entries = names, count = entries.length, segment = TAU / count;
    const chosen = Math.floor(randomUnit() * count), offset = .15 + randomUnit() * .7;
    const start = rotation.current, landing = mod(-(chosen + offset) * segment, TAU);
    const end = start + (5 + Math.floor(randomUnit() * 3)) * TAU + mod(landing - mod(start, TAU), TAU);
    const startedAt = performance.now();
    let lastIndex = indexAt(start, count);
    setSpinning(true);
    setWinnerOpen(false);
    setWinner(undefined);

    const frame = (now: number) => {
      const t = Math.min(1, (now - startedAt) / SPIN_MS);
      rotation.current = start + (end - start) * easeOut(t);
      if (canvasRef.current) drawWheel(canvasRef.current, entries, rotation.current);
      const index = indexAt(rotation.current, count);
      if (index !== lastIndex) {
        lastIndex = index;
        tick();
      }
      if (t < 1) {
        spinFrame.current = requestAnimationFrame(frame);
        return;
      }
      const won = entries[indexAt(rotation.current, count)];
      spinningRef.current = false;
      setSpinning(false);
      setWinner(won);
      setWinnerOpen(true);
      setHistory(old => [won, ...old].slice(0, 20));
      stopConfetti.current?.();
      stopConfetti.current = launchConfetti();
      onWinner?.(won, title, entries);
    };
    spinFrame.current = requestAnimationFrame(frame);
  };

  const closeWinner = () => setWinnerOpen(false);

  const removeWinner = () => {
    const lines = text.split('\n'), at = lines.findIndex(line => line.trim() === winner);
    if (at >= 0) lines.splice(at, 1);
    setText(lines.join('\n'));
    setWinnerOpen(false);
  };

  const shuffle = () => {
    const list = [...names];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(randomUnit() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    setText(list.join('\n'));
  };

  const reset = () => {
    setText(initialNames.join('\n'));
    setHistory([]);
    setWinner(undefined);
    setShare(undefined);
  };

  const clear = () => {
    setText('');
    setWinner(undefined);
    setShare(undefined);
  };

  const sort = () => setText([...names].sort((a, b) => a.localeCompare(b)).join('\n'));

  const shareWheel = async () => {
    if (!onShare || !names.length || sharing) return;
    setSharing(true);
    try {
      const link = await onShare(title, names);
      let copied = false;
      try {
        await navigator.clipboard.writeText(link);
        copied = true;
      } catch {
        // Clipboard unavailable (insecure origin / denied): still show the link.
      }
      setShare({ link, copied });
    } catch (e: any) {
      notify.error(`Could not share the wheel: ${e.message}`);
    } finally {
      setSharing(false);
    }
  };

  const canSpin = !spinning && names.length >= 2;

  return (
    <div className={classes.app}>
      <div className={classes.stage}>
        <TextInput
          className={classes.titleInput}
          classNames={{ input: classes.titleField }}
          variant="unstyled"
          value={title}
          onChange={e => setTitle(e.currentTarget.value)}
          maxLength={200}
          aria-label="Wheel title"
        />
        <PrizeBanner prize={prize} imageUrl={imageUrl} />
        <canvas
          ref={canvasRef}
          className={classes.canvas}
          data-spinning={spinning || undefined}
          data-disabled={(!spinning && names.length < 2) || undefined}
          onClick={spin}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              spin();
            }
          }}
          role="button"
          tabIndex={0}
          aria-disabled={!canSpin}
          aria-label={spinning ? 'Wheel spinning' : 'Spin the wheel'}
        />
        <Group gap="sm" justify="center">
          <Button
            variant="gradient"
            gradient={BRAND_GRADIENT}
            size="md"
            onClick={spin}
            disabled={!canSpin}
            loading={spinning}
            miw={120}
          >
            Spin
          </Button>
          <Button variant="default" size="md" onClick={() => setMuted(!muted)} aria-pressed={muted}>
            {muted ? 'Sound off' : 'Sound on'}
          </Button>
        </Group>
      </div>

      <Paper className={classes.panel} p="md" radius="md">
        <Stack gap="sm">
          <Group justify="space-between">
            <Text component="label" htmlFor={entriesId} fw={700}>Entries</Text>
            <Badge variant="light" radius="xl">{names.length}</Badge>
          </Group>
          <Group gap={6}>
            <Button variant="default" size="xs" onClick={shuffle} disabled={spinning || names.length < 2}>
              Shuffle
            </Button>
            <Button variant="default" size="xs" onClick={sort} disabled={spinning || names.length < 2}>
              Sort
            </Button>
            <Button
              variant="default"
              size="xs"
              onClick={reset}
              disabled={spinning}
              title="Restore the loaded list and clear the results"
            >
              Reset
            </Button>
            <Button variant="default" size="xs" onClick={clear} disabled={spinning || !text} title="Remove every name">
              Clear
            </Button>
            {onShare && (
              <Button variant="default" size="xs" onClick={shareWheel} disabled={spinning || !names.length} loading={sharing}>
                Share link
              </Button>
            )}
          </Group>
          {share && (
            <Text size="xs" c="dimmed" className={classes.shareLink}>
              {share.copied ? 'Link copied: ' : 'Share link: '}
              <Anchor href={share.link} target="_blank" rel="noreferrer" size="xs">{share.link}</Anchor>
            </Text>
          )}
          <Textarea
            id={entriesId}
            value={text}
            onChange={e => setText(e.currentTarget.value)}
            disabled={spinning}
            placeholder="One name per line"
            spellCheck={false}
            autosize={false}
            classNames={{ input: classes.entries }}
            styles={{ input: { resize: 'vertical' } }}
          />
          {history.length > 0 && (
            <Box>
              <Text fw={700}>Results</Text>
              <ol className={classes.history}>
                {history.map((name, i) => <li key={i}>{name}</li>)}
              </ol>
            </Box>
          )}
        </Stack>
      </Paper>

      <Modal opened={winnerOpen && !!winner} onClose={closeWinner} withCloseButton={false} size="md">
        <Stack align="center" gap="xs" ta="center" py="md">
          <Eyebrow>We have a winner</Eyebrow>
          <Title order={2} className={classes.winnerName}>{winner}</Title>
          {prize && <Text c="dimmed">wins <Text span c="ember.3" fw={700}>{prize}</Text></Text>}
          {imageUrl && <PrizeBanner imageUrl={imageUrl} large />}
          <Group gap="sm" mt="md">
            <Button variant="gradient" gradient={BRAND_GRADIENT} onClick={closeWinner} data-autofocus>
              Close
            </Button>
            <Button variant="default" onClick={removeWinner}>
              Remove
            </Button>
          </Group>
        </Stack>
      </Modal>
    </div>
  );
}
