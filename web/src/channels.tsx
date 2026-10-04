import React, { useEffect, useMemo, useState } from 'react';
import { api, Row } from './api';
import { Select } from './select';
import { notify } from './ui';

// Settings card: which Discord channel each bot message goes to. Empty = the default from the code / .env.
export function ChannelsCard() {
  const [data, setData] = useState<Row>(), [draft, setDraft] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false);
  const load = () => api('/channel-settings').then((value: Row) => { setData(value); setDraft(Object.fromEntries(value.settings.map((s: Row) => [s.key, s.override || '']))); }).catch((e: any) => notify.error(e.message));
  useEffect(() => { load(); }, []);
  const byId = useMemo(() => new Map<string, Row>((data?.channels || []).map((c: Row) => [c.id, c])), [data]);
  const options = useMemo(() => (data?.channels || []).map((c: Row) => ({ value: c.id, label: `#${c.name}`, hint: c.category || '' })), [data]);
  if (!data) return <section className="base-card settings-card channels-card"><p>Loading channels…</p></section>;
  const changed = data.settings.filter((s: Row) => (draft[s.key] || '') !== (s.override || ''));
  const label = (id?: string | null) => !id ? 'not set' : byId.get(id) ? `#${byId.get(id)!.name}` : `unknown channel ${id}`;
  const save = async () => {
    setBusy(true);
    try {
      await api('/channel-settings', { method: 'PUT', body: JSON.stringify({ values: Object.fromEntries(changed.map((s: Row) => [s.key, draft[s.key] || null])) }) });
      notify.success(`Saved ${changed.length} channel${changed.length === 1 ? '' : 's'}. The bot applies them within a minute.`); load();
    } catch (e: any) { notify.error(e.message); } finally { setBusy(false); }
  };
  const groups = [...new Set<string>(data.settings.map((s: Row) => s.group))];
  return <section className="base-card settings-card channels-card">
    <div className="base-card-head"><span className="eyebrow">DISCORD CHANNELS</span><span className="status-pill">{data.settings.filter((s: Row) => s.override).length} customised</span></div>
    <p className="hint">Where the bot posts each kind of message. Leave a channel on its default to use the value from the bot's configuration. Changes apply within a minute, no restart needed.</p>
    {!data.bot_reported && <p className="linked-warning">The bot hasn't reported its channels yet. Start the bot once so defaults and the channel list appear.</p>}
    {groups.map(group => <div className="channel-group" key={group}>
      <h4>{group}</h4>
      {data.settings.filter((s: Row) => s.group === group).map((s: Row) => {
        const current = draft[s.key] || '', isCustom = Boolean(current);
        return <div className="channel-row" key={s.key}>
          <div className="channel-info"><b>{s.label}</b><small>{s.description}</small><small className="channel-default">Default: {label(s.default)}</small></div>
          <div className="channel-pick">
            <Select value={current || s.default || ''} onChange={value => setDraft({ ...draft, [s.key]: value === s.default ? '' : value })} placeholder="Choose a channel" searchPlaceholder="Search channels…" options={options}/>
            {isCustom && <button type="button" className="secondary" onClick={() => setDraft({ ...draft, [s.key]: '' })} title="Go back to the default channel">Use default</button>}
          </div>
        </div>;
      })}
    </div>)}
    <div className="actions"><button disabled={busy || !changed.length} onClick={save}>{busy ? 'Saving…' : changed.length ? `Save ${changed.length} change${changed.length === 1 ? '' : 's'}` : 'No changes'}</button>{changed.length > 0 && <button className="secondary" onClick={load}>Discard</button>}</div>
  </section>;
}
