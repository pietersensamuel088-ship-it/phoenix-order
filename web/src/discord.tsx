import React, { useEffect, useState } from 'react';
import { api, Row } from './api';
import { Select } from './select';
import { confirmAction, notify } from './ui';

// Discord channels the website can post to, through webhooks configured in Settings.
let cached: Promise<Row[]> | undefined;
const loadWebhooks = (fresh = false) => { if (fresh || !cached) cached = api('/webhooks').catch(() => []); return cached; };

const remembered = (key: string) => { try { return localStorage.getItem(key) || ''; } catch { return ''; } };
const remember = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch {} };

/** Where to post on publish. Remembers the last choice per editor (`storageKey`) for this browser. */
export function useDiscordTarget(storageKey: string) {
  const [webhooks, setWebhooks] = useState<Row[]>([]);
  const [postTo, setPostTo] = useState(() => remembered(storageKey));
  const [ping, setPing] = useState(true);
  useEffect(() => { loadWebhooks().then(list => { setWebhooks(list); setPostTo(old => list.some(h => h.id === old) ? old : ''); }); }, []);
  const choose = (value: string) => { setPostTo(value); remember(storageKey, value); };
  return { webhooks, postTo, setPostTo: choose, ping, setPing, payload: { post_to: postTo || null, ping } };
}

export function DiscordTarget({ target, compact = false }: { target: ReturnType<typeof useDiscordTarget>; compact?: boolean }) {
  const options = [{ value: '', label: 'Website only' }, ...target.webhooks.map(h => ({ value: h.id, label: `Discord · ${h.name}`, hint: '#' }))];
  return <div className={`discord-target ${compact ? 'compact' : ''}`}>
    <label>Post to<Select value={target.postTo} onChange={target.setPostTo} options={options} searchPlaceholder="Search channels…"/></label>
    {target.postTo && <label className="check"><input type="checkbox" checked={target.ping} onChange={e => target.setPing(e.target.checked)}/>Notify @mentioned members and roles</label>}
    {!target.webhooks.length && <small className="discord-target-hint">No Discord channels yet. An admin can add them in Settings → Discord webhooks.</small>}
  </div>;
}

/** Toasts for the `discord` part of a save response. */
export function reportDiscord(result?: Row) {
  if (!result) return;
  if (result.ok) notify.success(`${result.edited ? 'Updated' : 'Posted'} in Discord: ${result.channel}.`);
  else notify.error(`Saved, but not posted to Discord${result.channel ? ` (${result.channel})` : ''}: ${result.error}`);
}

export function WebhooksCard() {
  const [rows, setRows] = useState<Row[]>([]), [name, setName] = useState(''), [url, setUrl] = useState(''), [busy, setBusy] = useState('');
  const load = () => loadWebhooks(true).then(setRows);
  useEffect(() => { load(); }, []);
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy('add');
    try { const hook = await api('/webhooks', { method: 'POST', body: JSON.stringify({ name, url }) }); notify.success(`Added ${hook.name}${hook.webhook_name ? ` (Discord webhook “${hook.webhook_name}”)` : ''}.`); setName(''); setUrl(''); load(); }
    catch (error: any) { notify.error(error.message); } finally { setBusy(''); }
  };
  const test = async (hook: Row) => { setBusy(hook.id); try { await api(`/webhooks/${hook.id}/test`, { method: 'POST' }); notify.success(`Test message sent to ${hook.name}.`); } catch (error: any) { notify.error(error.message); } finally { setBusy(''); } };
  const remove = async (hook: Row) => {
    if (!await confirmAction({ title: `Remove ${hook.name}?`, message: 'Announcements can no longer be posted there. Messages already in Discord stay. To revoke the webhook itself, delete it in the channel settings on Discord.', confirmLabel: 'Remove', danger: true })) return;
    try { await api(`/webhooks/${hook.id}`, { method: 'DELETE' }); notify.success(`${hook.name} removed.`); load(); } catch (error: any) { notify.error(error.message); }
  };
  return <section className="base-card settings-card webhooks-card">
    <div className="base-card-head"><span className="eyebrow">DISCORD WEBHOOKS</span><span className="status-pill">{rows.length} channel{rows.length === 1 ? '' : 's'}</span></div>
    <p className="hint">Channels announcements can be posted to. In Discord: <b>channel settings → Integrations → Webhooks → New Webhook → Copy Webhook URL</b>, then paste it here. The URL is checked with Discord and never shown again.</p>
    {rows.length > 0 && <ul className="webhook-list">{rows.map(hook => <li key={hook.id}>
      <div><b>{hook.name}</b><small>Webhook “{hook.webhook_name || 'unnamed'}” · URL {hook.hint}</small></div>
      <div className="row-actions"><button className="secondary" disabled={busy === hook.id} onClick={() => test(hook)}>{busy === hook.id ? 'Sending…' : 'Send test'}</button><button className="danger" onClick={() => remove(hook)}>Remove</button></div>
    </li>)}</ul>}
    <form className="webhook-form" onSubmit={add}>
      <input required minLength={2} maxLength={60} value={name} onChange={e => setName(e.target.value)} placeholder="Name, e.g. Officer announcements" aria-label="Webhook name"/>
      <input required type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://discord.com/api/webhooks/…" aria-label="Webhook URL"/>
      <button disabled={busy === 'add'}>{busy === 'add' ? 'Checking…' : 'Add webhook'}</button>
    </form>
  </section>;
}
