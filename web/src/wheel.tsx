import React, { useEffect, useMemo, useRef, useState } from 'react';
import { notify } from './ui';

// A Wheel of Names style picker. The pointer sits on the right (angle 0); a
// segment wins when it is under the pointer once the wheel stops.
const TAU = Math.PI * 2;
const SPIN_MS = 7000;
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
  const ctx = canvas.getContext('2d'); if (!ctx) return;
  const size = canvas.clientWidth, ratio = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(size * ratio)) { canvas.width = Math.round(size * ratio); canvas.height = Math.round(size * ratio); }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, size, size);
  const center = size / 2, radius = center - 18;

  ctx.save(); ctx.translate(center, center);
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

function launchConfetti() {
  const canvas = document.createElement('canvas'); canvas.className = 'confetti'; document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d')!; canvas.width = innerWidth; canvas.height = innerHeight;
  const pieces = Array.from({ length: 180 }, () => ({ x: innerWidth / 2, y: innerHeight / 3, vx: (Math.random() - .5) * 18, vy: Math.random() * -16 - 4, size: 5 + Math.random() * 6, spin: Math.random() * TAU, color: COLORS[Math.floor(Math.random() * COLORS.length)] }));
  const started = performance.now();
  const frame = (now: number) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pieces.forEach(p => { p.vy += .45; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.spin += .2; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.spin); ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); ctx.restore(); });
    if (now - started < 3500) requestAnimationFrame(frame); else canvas.remove();
  };
  requestAnimationFrame(frame);
}

export function WheelOfNames({ initialNames = [], initialTitle = 'Giveaway wheel', onShare, onWinner }: { initialNames?: string[]; initialTitle?: string; onShare?: (title: string, names: string[]) => Promise<string>; onWinner?: (winner: string, title: string, names: string[]) => void }) {
  const [text, setText] = useState(initialNames.join('\n')), [title, setTitle] = useState(initialTitle);
  const [spinning, setSpinning] = useState(false), [winner, setWinner] = useState<string>(), [history, setHistory] = useState<string[]>([]);
  const [muted, setMuted] = useState(false), [shareLink, setShareLink] = useState('');
  const names = useMemo(() => parseNames(text), [text]);
  const canvasRef = useRef<HTMLCanvasElement>(null), rotation = useRef(0), audio = useRef<AudioContext>();

  useEffect(() => {
    const redraw = () => canvasRef.current && drawWheel(canvasRef.current, names, rotation.current);
    redraw(); window.addEventListener('resize', redraw); return () => window.removeEventListener('resize', redraw);
  }, [names]);

  const tick = () => {
    if (muted) return;
    const ctx = audio.current ??= new AudioContext();
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = 'square'; osc.frequency.value = 1400; gain.gain.setValueAtTime(.05, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + .03);
    osc.connect(gain).connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + .03);
  };

  const spin = () => {
    if (spinning || names.length < 2) return;
    const entries = names, count = entries.length, segment = TAU / count;
    const chosen = Math.floor(randomUnit() * count), offset = .15 + randomUnit() * .7;
    const start = rotation.current, landing = mod(-(chosen + offset) * segment, TAU);
    const end = start + (5 + Math.floor(randomUnit() * 3)) * TAU + mod(landing - mod(start, TAU), TAU);
    const startedAt = performance.now(); let lastIndex = indexAt(start, count);
    setSpinning(true); setWinner(undefined);
    const frame = (now: number) => {
      const t = Math.min(1, (now - startedAt) / SPIN_MS);
      rotation.current = start + (end - start) * easeOut(t);
      if (canvasRef.current) drawWheel(canvasRef.current, entries, rotation.current);
      const index = indexAt(rotation.current, count); if (index !== lastIndex) { lastIndex = index; tick(); }
      if (t < 1) { requestAnimationFrame(frame); return; }
      const won = entries[indexAt(rotation.current, count)];
      setSpinning(false); setWinner(won); setHistory(old => [won, ...old].slice(0, 20)); launchConfetti(); onWinner?.(won, title, entries);
    };
    requestAnimationFrame(frame);
  };

  const removeWinner = () => {
    const lines = text.split('\n'), at = lines.findIndex(line => line.trim() === winner);
    if (at >= 0) lines.splice(at, 1);
    setText(lines.join('\n')); setWinner(undefined);
  };
  const shuffle = () => { const list = [...names]; for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(randomUnit() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } setText(list.join('\n')); };
  const reset = () => { setText(initialNames.join('\n')); setHistory([]); setWinner(undefined); setShareLink(''); };
  const clear = () => { setText(''); setWinner(undefined); setShareLink(''); };
  const sort = () => setText([...names].sort((a, b) => a.localeCompare(b)).join('\n'));
  const share = async () => {
    if (!onShare || !names.length) return;
    try { const link = await onShare(title, names); setShareLink(link); await navigator.clipboard?.writeText(link).catch(() => {}); } catch (e: any) { notify.error(e.message); }
  };

  return <div className="wheel-app">
    <div className="wheel-stage">
      <input className="wheel-title" value={title} onChange={e => setTitle(e.target.value)} maxLength={200} aria-label="Wheel title"/>
      <canvas ref={canvasRef} className={spinning ? 'wheel-canvas spinning' : 'wheel-canvas'} onClick={spin} role="button" aria-label="Spin the wheel"/>
      <div className="wheel-actions">
        <button onClick={spin} disabled={spinning || names.length < 2}>{spinning ? 'Spinning…' : 'Spin'}</button>
        <button className="secondary" onClick={() => setMuted(!muted)}>{muted ? 'Sound off' : 'Sound on'}</button>
      </div>
    </div>
    <aside className="wheel-panel">
      <div className="wheel-panel-head"><b>Entries</b><span className="status-pill">{names.length}</span></div>
      <div className="wheel-tools">
        <button className="secondary" onClick={shuffle} disabled={spinning || names.length < 2}>Shuffle</button>
        <button className="secondary" onClick={sort} disabled={spinning || names.length < 2}>Sort</button>
        <button className="secondary" onClick={reset} disabled={spinning} title="Restore the loaded list and clear the results">Reset</button>
        <button className="secondary" onClick={clear} disabled={spinning || !text} title="Remove every name">Clear</button>
        {onShare && <button className="secondary" onClick={share} disabled={spinning || !names.length}>Share link</button>}
      </div>
      {shareLink && <p className="wheel-share">Link copied: <a href={shareLink} target="_blank" rel="noreferrer">{shareLink}</a></p>}
      <textarea value={text} onChange={e => setText(e.target.value)} disabled={spinning} placeholder="One name per line" spellCheck={false}/>
      {history.length > 0 && <div className="wheel-history"><b>Results</b><ol>{history.map((name, i) => <li key={i}>{name}</li>)}</ol></div>}
    </aside>
    {winner && <div className="modal-backdrop" onClick={() => setWinner(undefined)}><div className="modal wheel-winner" onClick={e => e.stopPropagation()}>
      <p className="eyebrow">WE HAVE A WINNER</p><h2>{winner}</h2>
      <div className="wheel-actions"><button onClick={() => setWinner(undefined)}>Close</button><button className="secondary" onClick={removeWinner}>Remove</button></div>
    </div></div>}
  </div>;
}
