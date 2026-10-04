import React, { useEffect, useState } from 'react';
import { api, Row } from './api';
import { notify } from './ui';
import { navigate, linkHandler } from './router';
import { LuCalendarClock, LuCalendarPlus, LuClipboardPen, LuCrown, LuGamepad2, LuHistory, LuInbox, LuMegaphone, LuNotebookText, LuUserRound, LuUsers } from 'react-icons/lu';
import { Select } from './select';

const date = (s: any) => s ? new Date(s).toLocaleString() : '—';
const dateShort = (s: any) => s ? new Date(s).toLocaleDateString() : '—';
const pretty = (s: string) => String(s || '').replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
const statusDot: Record<string, string> = { online: '#23a559', idle: '#f0b232', dnd: '#f23f43', offline: '#80848e' };
const statusLabel: Record<string, string> = { online: 'Online', idle: 'Idle', dnd: 'Do Not Disturb', offline: 'Offline' };

const MP = '/member';

const navItems = [
  { slug: 'profile',       label: 'My Profile',       icon: <LuUserRound /> },
  { slug: 'steam',         label: 'Steam Account',     icon: <LuGamepad2 /> },
  { slug: 'meeting-form',  label: 'Weekly Meeting',    icon: <LuClipboardPen /> },
  { slug: 'forms',         label: 'Forms & Tickets',  icon: <LuInbox /> },
  { slug: 'my-loa',        label: 'My LOA',            icon: <LuCalendarClock /> },
  { slug: 'history',       label: 'My Activity',       icon: <LuHistory /> },
  { slug: 'roster',        label: 'Roster',            icon: <LuUsers /> },
  { slug: 'ranks',         label: 'Rank Hierarchy',    icon: <LuCrown /> },
  { slug: 'announcements', label: 'Announcements',     icon: <LuMegaphone /> },
  { slug: 'meetings',      label: 'Meeting Notes',     icon: <LuNotebookText /> },
  { slug: 'submit-loa',    label: 'Request LOA',       icon: <LuCalendarPlus /> },
];
const navGroups = [
  { label: 'My Account', slugs: ['profile', 'steam', 'forms', 'my-loa', 'history'] },
  { label: 'The Order', slugs: ['roster', 'ranks'] },
  { label: 'Updates', slugs: ['announcements', 'meetings'] },
  { label: 'Actions', slugs: ['meeting-form', 'forms', 'submit-loa'] },
];

// ─────────── Profile ───────────
function ProfilePage({ me }: { me: Row }) {
  const st = me.status || 'offline';
  return <>
    <section className="page-head"><h2>My Profile</h2><p>Your Phoenix Order member details synced from Discord.</p></section>
    <div className="mp-profile-card">
      <div className="mp-avatar-wrap">
        {me.avatar_url ? <img src={me.avatar_url} alt="" /> : <div className="mp-avatar-placeholder">PO</div>}
        <span className="mp-status-dot" style={{ background: statusDot[st] || statusDot.offline }} title={statusLabel[st] || 'Offline'} />
      </div>
      <div className="mp-profile-info">
        <h2>{me.display_name}</h2>
        <p className="mp-username">@{me.username} · <code>{me.discord_id}</code></p>
        <div className="mp-badges">
          {me.rank && <span className="mp-badge rank">{me.rank.name}</span>}
          {me.is_staff && <span className="mp-badge staff">⚡ Staff</span>}
          {me.active_loa && <span className="mp-badge loa">◷ On LOA</span>}
        </div>
      </div>
    </div>
    <div className="mp-details-grid">
      <article><small>Joined</small><b>{dateShort(me.joined_at)}</b></article>
      <article><small>Status</small><b style={{ color: statusDot[st] }}>{statusLabel[st] || 'Offline'}</b></article>
      <article><small>Steam ID</small><b>{me.steam_id64 || <button className="link-button" onClick={() => navigate(`${MP}/steam`)}>Link your Steam account →</button>}</b></article>
      <article><small>Rank</small><b>{me.rank?.name || 'Unranked'}</b></article>
    </div>
    {me.active_loa && (
      <div className="mp-loa-notice">
        <b>◷ You are currently on LOA</b>
        <p>{me.active_loa.reason}</p>
        <small>Until {date(me.active_loa.ends_at)}</small>
      </div>
    )}
    {me.is_staff && (
      <a className="mp-staff-link button" href="/command-center">⚡ Enter Staff Command Center →</a>
    )}
  </>;
}

// ─────────── Steam account ───────────
function SteamPage({ me, onChanged }: { me: Row; onChanged: () => void }) {
  const [value, setValue] = useState(''), [preview, setPreview] = useState<Row>(), [busy, setBusy] = useState('');
  const lookup = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy('lookup'); setPreview(undefined);
    try { setPreview(await api('/member/steam/lookup', { method: 'POST', body: JSON.stringify({ steam: value }) })); }
    catch (err: any) { notify.error(err.message); } finally { setBusy(''); }
  };
  const link = async () => {
    if (!preview) return; setBusy('link');
    try { await api('/member/steam', { method: 'PUT', body: JSON.stringify({ steam: preview.steam_id64 }) }); notify.success('Steam account linked.'); setValue(''); setPreview(undefined); onChanged(); }
    catch (err: any) { notify.error(err.message); } finally { setBusy(''); }
  };
  const unlink = async () => {
    setBusy('unlink');
    try { await api('/member/steam', { method: 'DELETE' }); notify.success('Steam account unlinked.'); onChanged(); }
    catch (err: any) { notify.error(err.message); } finally { setBusy(''); }
  };
  return <>
    <section className="page-head"><h2>Steam Account</h2><p>Link your Steam account so staff can match your in-game identity to your Discord profile, for LOAs, blacklist checks and base access.</p></section>
    <div className="mp-steam">
      <article className="mp-steam-current">
        <small>Linked account</small>
        {me.steam_id64
          ? <><b><a href={`https://steamcommunity.com/profiles/${me.steam_id64}`} target="_blank" rel="noreferrer">{me.steam_id64}</a></b><button className="secondary" disabled={busy === 'unlink'} onClick={unlink}>{busy === 'unlink' ? 'Unlinking…' : 'Unlink'}</button></>
          : <b className="mp-muted">Not linked yet</b>}
      </article>
      <form className="form mp-steam-form" onSubmit={lookup}>
        <label>{me.steam_id64 ? 'Link a different account' : 'Your SteamID64 or Steam profile link'}
          <input required value={value} onChange={e => { setValue(e.target.value); setPreview(undefined); }} placeholder="76561198… or https://steamcommunity.com/id/yourname" />
        </label>
        <small className="mp-hint">Open your Steam profile, copy the address from the browser or Steam client (<b>Copy Page URL</b>) and paste it here.</small>
        <div className="actions"><button className="secondary" disabled={busy === 'lookup'}>{busy === 'lookup' ? 'Checking…' : 'Find account'}</button></div>
      </form>
      {preview && <article className="mp-steam-preview">
        {preview.avatar_url ? <img src={preview.avatar_url} alt="" /> : <span className="mp-avatar-placeholder">S</span>}
        <div><b>{preview.persona_name || 'Steam account'}</b><small>{preview.steam_id64} · <a href={preview.profile_url} target="_blank" rel="noreferrer">open profile</a></small></div>
        <button disabled={busy === 'link'} onClick={link}>{busy === 'link' ? 'Linking…' : 'This is me, link it'}</button>
      </article>}
    </div>
  </>;
}

// ─────────── Weekly meeting form ───────────
const ATTENDANCE = [
  { value: 'yes', label: "Yes, I'll be there" },
  { value: 'maybe', label: 'Maybe' },
  { value: 'no', label: "No, I can't make it" },
];
const formStatusLabel: Record<string, string> = { pending: 'Waiting for staff review', approved: 'Approved by staff', rejected: 'Declined by staff' };

function countdown(to: string) {
  const ms = new Date(to).getTime() - Date.now();
  if (ms <= 0) return 'now';
  const h = Math.floor(ms / 3600000), d = Math.floor(h / 24);
  return d ? `in ${d}d ${h % 24}h` : h ? `in ${h}h ${Math.floor(ms / 60000) % 60}m` : `in ${Math.floor(ms / 60000)}m`;
}

function MeetingFormPage() {
  const [data, setData] = useState<Row>(), [busy, setBusy] = useState(false), [editing, setEditing] = useState(false);
  const empty = { attendance: 'yes', absence_reason: '', topics: '', suggestions: '', concerns: '', shoutouts: '' };
  const [form, setForm] = useState<Row>(empty);
  const load = () => api('/member/meeting-form').then((value: Row) => { setData(value); setForm(value.form ? { ...empty, ...Object.fromEntries(Object.entries(value.form).map(([k, v]) => [k, v ?? ''])) } : empty); setEditing(!value.form); }).catch((e: any) => notify.error(e.message));
  useEffect(() => { load(); }, []);
  if (!data) return <p>Loading the meeting form…</p>;
  const { schedule, form: submitted, history } = data;
  const start = new Date(schedule.next_meeting);
  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { await api('/member/meeting-form', { method: 'PUT', body: JSON.stringify(form) }); notify.success(submitted ? 'Meeting form updated.' : 'Meeting form sent to staff.'); await load(); }
    catch (err: any) { notify.error(err.message); } finally { setBusy(false); }
  };
  return <>
    <section className="page-head"><h2>Weekly Meeting</h2><p>Every {schedule.label}. Fill this in before the meeting so staff can plan the agenda.</p></section>
    <div className="mp-meeting-banner">
      <div><small>Next meeting</small><b>{start.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} · {start.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</b><span>your local time · {countdown(schedule.next_meeting)}</span></div>
      {submitted && <span className={`status-pill ${submitted.status}`}>{formStatusLabel[submitted.status] || submitted.status}</span>}
    </div>
    {submitted && !editing && <article className="mp-meeting-summary">
      <dl>
        <dt>Attending</dt><dd>{ATTENDANCE.find(a => a.value === submitted.attendance)?.label}</dd>
        {submitted.absence_reason && <><dt>Reason</dt><dd>{submitted.absence_reason}</dd></>}
        {submitted.topics && <><dt>To bring up</dt><dd>{submitted.topics}</dd></>}
        {submitted.suggestions && <><dt>Suggestions</dt><dd>{submitted.suggestions}</dd></>}
        {submitted.concerns && <><dt>Concerns</dt><dd>{submitted.concerns}</dd></>}
        {submitted.shoutouts && <><dt>Shout-outs</dt><dd>{submitted.shoutouts}</dd></>}
        {submitted.staff_note && <><dt>Staff note</dt><dd>{submitted.staff_note}</dd></>}
      </dl>
      {schedule.forms_open && submitted.status === 'pending' && <div className="actions"><button className="secondary" onClick={() => setEditing(true)}>Edit my answers</button></div>}
      {submitted.status !== 'pending' && <p className="mp-hint">Staff have {submitted.status === 'rejected' ? 'declined' : submitted.status} this form, so it can no longer be changed. Ask staff if something needs updating.</p>}
    </article>}
    {editing && schedule.forms_open && (!submitted || submitted.status === 'pending') && <form className="form mp-meeting-form" onSubmit={submit}>
      <fieldset><legend>Will you attend?</legend>
        <div className="mp-choice">{ATTENDANCE.map(a => <label key={a.value} className={form.attendance === a.value ? 'on' : ''}><input type="radio" name="attendance" value={a.value} checked={form.attendance === a.value} onChange={set('attendance')} />{a.label}</label>)}</div>
      </fieldset>
      {form.attendance === 'no' && <label>Why can't you make it?<textarea required maxLength={1000} value={form.absence_reason} onChange={set('absence_reason')} placeholder="Work, travel, school…" /></label>}
      {form.attendance === 'maybe' && <label>Anything staff should know?<textarea maxLength={1000} value={form.absence_reason} onChange={set('absence_reason')} placeholder="Optional: e.g. I might join late" /></label>}
      <label>Anything you want to bring up?<textarea maxLength={3000} value={form.topics} onChange={set('topics')} placeholder="Topics for the agenda, questions for leadership…" /></label>
      <label>Suggestions<textarea maxLength={3000} value={form.suggestions} onChange={set('suggestions')} placeholder="Ideas for events, raids, base, rules or the Discord" /></label>
      <label>Concerns or problems <small>(only staff can see this)</small><textarea maxLength={3000} value={form.concerns} onChange={set('concerns')} placeholder="Issues with members, rules or decisions" /></label>
      <label>Shout-outs<textarea maxLength={1500} value={form.shoutouts} onChange={set('shoutouts')} placeholder="Who did great this week and deserves recognition?" /></label>
      <div className="actions"><button disabled={busy}>{busy ? 'Sending…' : submitted ? 'Save changes' : 'Send to staff'}</button>{submitted && <button type="button" className="secondary" onClick={() => setEditing(false)}>Cancel</button>}</div>
    </form>}
    {!schedule.forms_open && !submitted && <div className="empty-state"><h3>The meeting has started</h3><p>Forms for this meeting are closed. The form for next week opens when this meeting ends.</p></div>}
    {history?.length > 0 && <section className="mp-meeting-history"><h3>Your previous forms</h3>{history.map((h: Row) => <article key={h.id}><b>{new Date(`${h.meeting_date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</b><span>{ATTENDANCE.find(a => a.value === h.attendance)?.label}</span><span className={`status-pill ${h.status}`}>{h.status}</span></article>)}</section>}
  </>;
}

// ─────────── My LOA ───────────
function MyLoaPage() {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => { api('/member/loa').then(setRows).catch((e: any) => notify.error(e.message)); }, []);
  return <>
    <section className="page-head"><h2>My LOA History</h2><p>All your past and active leave records.</p></section>
    {rows.length ? (
      <div className="manage-list">
        {rows.map(r => (
          <article className="manage-card" key={r.id}>
            <div>
              <b>{r.reference} · {r.active ? 'Active' : 'Ended'}</b>
              <small>{dateShort(r.starts_at)} → {dateShort(r.ends_at)}</small>
            </div>
            <p>{r.reason}</p>
          </article>
        ))}
      </div>
    ) : <p className="mp-empty">No LOA records found.</p>}
  </>;
}

// ─────────── Submit LOA ───────────
function SubmitLoaPage({ me, onSubmitted }: { me: Row; onSubmitted: () => void }) {
  const [reason, setReason] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [busy, setBusy] = useState(false);

  if (me.active_loa) return <>
    <section className="page-head"><h2>Request LOA</h2><p>Submit a leave of absence request.</p></section>
    <div className="mp-loa-notice">
      <b>You already have an active LOA</b>
      <p>{me.active_loa.reason}</p>
      <small>Until {date(me.active_loa.ends_at)}</small>
    </div>
  </>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/member/loa', { method: 'POST', body: JSON.stringify({ reason, starts_at: new Date(startsAt).toISOString(), ends_at: new Date(endsAt).toISOString() }) });
      notify.success('LOA request submitted! The bot will assign your LOA role shortly.');
      setReason(''); setStartsAt(''); setEndsAt('');
      onSubmitted();
    } catch (err: any) { notify.error(err.message); }
    finally { setBusy(false); }
  };

  return <>
    <section className="page-head"><h2>Request LOA</h2><p>Submit a leave of absence. The bot will assign your role automatically.</p></section>
    <form className="form" onSubmit={submit}>
      <label>Start date<input required type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.target.value)} /></label>
      <label>End date<input required type="datetime-local" value={endsAt} onChange={e => setEndsAt(e.target.value)} /></label>
      <label>Reason<textarea required minLength={3} value={reason} onChange={e => setReason(e.target.value)} placeholder="Why are you requesting LOA?" /></label>
      <button disabled={busy}>{busy ? 'Submitting…' : 'Submit LOA request'}</button>
    </form>
  </>;
}

// ─────────── Roster ───────────
function RosterPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => { api('/member/roster').then(setRows).catch((e: any) => notify.error(e.message)); }, []);
  const filtered = rows.filter(m => !q || `${m.display_name} ${m.username}`.toLowerCase().includes(q.toLowerCase()));
  return <>
    <section className="page-head"><h2>Roster</h2><p>Active Phoenix Order members synced from Discord.</p></section>
    <div className="filters"><input placeholder="Search members…" value={q} onChange={e => setQ(e.target.value)} /></div>
    <div className="member-list">
      {filtered.map(m => {
        const st = m.status || 'offline';
        return (
          <div className="member-row mp-member-row" key={m.discord_id}>
            <div className="mp-avatar-sm-wrap">
              {m.avatar_url ? <img src={m.avatar_url} alt="" /> : <i />}
              <span className="mp-status-dot-sm" style={{ background: statusDot[st] || statusDot.offline }} />
            </div>
            <span><b>{m.display_name}</b><small>@{m.username}</small></span>
            <em>{m.rank?.name || 'Unranked'}</em>
            <small><span className={`presence ${st}`} />{statusLabel[st] || 'Offline'}{m.on_loa ? ' · On LOA' : ''}</small>
          </div>
        );
      })}
    </div>
    {!filtered.length && <p className="mp-empty">No members found.</p>}
  </>;
}

// ─────────── Rank hierarchy ───────────
function RanksPage({ currentRoleId }: { currentRoleId?: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => { api('/member/ranks').then(setRows).catch((e: any) => notify.error(e.message)); }, []);
  return <>
    <section className="page-head"><h2>Rank Hierarchy</h2><p>The Phoenix Order chain of command, highest rank first.</p></section>
    <div className="manage-list">
      {rows.map(r => (
        <article className={`manage-card ${r.role_id === currentRoleId ? 'mp-rank-you' : ''}`} key={r.role_id}>
          <div>
            <b>{r.name}{r.role_id === currentRoleId ? ' · You' : ''}</b>
            <small>Position {r.position}{r.staff_access ? ' · Staff access' : ''}</small>
          </div>
        </article>
      ))}
    </div>
    {!rows.length && <p className="mp-empty">No ranks configured yet.</p>}
  </>;
}

// ─────────── My activity ───────────
function HistoryPage() {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => { api('/member/audits').then(setRows).catch((e: any) => notify.error(e.message)); }, []);
  return <>
    <section className="page-head"><h2>My Activity</h2><p>Logins and actions taken on your account. These events are also posted to Discord.</p></section>
    <div className="activity">
      {rows.length ? rows.map(r => (
        <article key={r.id}>
          <b>{String(r.action || '').replaceAll('_', ' ')}</b>
          <span>{r.reason || 'No reason recorded'}</span>
          <small>{date(r.at)} · {r.id}</small>
        </article>
      )) : <p className="mp-empty">No activity recorded on your account yet.</p>}
    </div>
  </>;
}

// ─────────── Announcements ───────────
function AnnouncementsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => { api('/member/announcements').then(setRows).catch((e: any) => notify.error(e.message)); }, []);
  return <>
    <section className="page-head"><h2>Announcements</h2><p>Latest published clan announcements.</p></section>
    <div className="activity">
      {rows.length ? rows.map(r => (
        <article key={r.id}>
          <b>{r.title}</b>
          <span>{r.body}</span>
          <small>{date(r.published_at)}</small>
        </article>
      )) : <p className="mp-empty">No announcements yet.</p>}
    </div>
  </>;
}

// ─────────── Meeting Notes ───────────
function MeetingsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => { api('/member/meetings').then(setRows).catch((e: any) => notify.error(e.message)); }, []);
  return <>
    <section className="page-head"><h2>Meeting Notes</h2><p>Published clan meeting summaries.</p></section>
    <div className="activity">
      {rows.length ? rows.map(r => (
        <article key={r.id}>
          <b>{r.title}</b>
          <span style={{ whiteSpace: 'pre-wrap' }}>{r.body}</span>
          <small>{date(r.published_at)}</small>
        </article>
      )) : <p className="mp-empty">No meeting notes published yet.</p>}
    </div>
  </>;
}

// ─────────── Forms & Tickets ───────────
const FORM_CATEGORIES = [
  { id: 'report_player', label: 'Report a Player', icon: '🚨', hint: 'Report toxic behavior, cheating, or rule breaking.' },
  { id: 'report_officer', label: 'Report an Officer', icon: '🛡️', hint: 'Confidential misconduct report directly to High Command.' },
  { id: 'anonymous', label: 'Anonymous Feedback', icon: '🕵️', hint: 'Submit feedback without your Discord name attached.' },
  { id: 'general_ticket', label: 'General Support', icon: '💬', hint: 'Questions about ranks, Discord roles, or clan permissions.' },
  { id: 'suggestion', label: 'Clan Suggestion', icon: '💡', hint: 'Ideas for events, bot features, or operations.' },
  { id: 'custom_request', label: 'Custom Request', icon: '📋', hint: 'Requests for gang supplies, events, or base operations.' },
];

function FormsPage() {
  const [tab, setTab] = useState<'create' | 'history'>('create');
  const [category, setCategory] = useState('report_player');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetName, setTargetName] = useState('');
  const [targetId, setTargetId] = useState('');
  const [roster, setRoster] = useState<Row[]>([]);
  useEffect(() => { api('/member/roster').then((rows: Row[]) => Array.isArray(rows) && setRoster(rows)).catch(() => {}); }, []);
  const rosterOptions = roster.map(m => ({ value: m.discord_id, label: m.display_name, hint: `@${m.username}${m.rank ? ` · ${m.rank.name}` : ''}` }));
  const pickedMember = roster.find(m => m.discord_id === targetId && m.display_name === targetName);
  // A roster pick fills the name and Discord ID; anything typed that matches no member is kept as plain text.
  const pickTarget = (value: string) => {
    const m = roster.find(x => x.discord_id === value);
    if (m) { setTargetName(m.display_name); setTargetId(m.discord_id); }
    else { setTargetName(value); if (pickedMember) setTargetId(''); }
  };
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tickets, setTickets] = useState<Row[]>([]);
  const [replyText, setReplyText] = useState<Record<number, string>>({});
  const [replying, setReplying] = useState<number | null>(null);

  const loadTickets = () => {
    api('/member/tickets')
      .then(rows => {
        if (Array.isArray(rows)) setTickets(rows);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadTickets();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadTickets();
    }, 6000);
    return () => window.clearInterval(interval);
  }, []);

  const handleCategoryChange = (cat: string) => {
    setCategory(cat);
    if (cat === 'anonymous') setIsAnonymous(true);
  };

  const submitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/member/tickets', {
        method: 'POST',
        body: JSON.stringify({
          category,
          title,
          description,
          target_name: targetName || null,
          target_id: targetId || null,
          is_anonymous: isAnonymous || category === 'anonymous',
        }),
      });
      notify.success('Form / Ticket submitted successfully! Staff will review it.');
      setTitle('');
      setDescription('');
      setTargetName('');
      setTargetId('');
      setIsAnonymous(false);
      loadTickets();
      setTab('history');
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const sendReply = async (ticketId: number) => {
    const text = (replyText[ticketId] || '').trim();
    if (!text) return;
    setReplying(ticketId);
    try {
      const res = await api(`/member/tickets/${ticketId}/reply`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      setReplyText(prev => ({ ...prev, [ticketId]: '' }));
      setTickets(prev => prev.map(t => t.id === ticketId ? { ...t, messages: res.messages, status: t.status === 'resolved' ? 'open' : t.status } : t));
      notify.success('Reply sent to staff.');
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setReplying(null);
    }
  };

  const isReport = category === 'report_player' || category === 'report_officer';

  return (
    <>
      <section className="page-head">
        <h2>Forms & Support Tickets</h2>
        <p>Submit player reports, officer conduct inquiries, anonymous feedback, or operational requests.</p>
      </section>

      <div className="announcement-actions">
        <button className={tab === 'create' ? '' : 'secondary'} onClick={() => setTab('create')}>
          + New Form / Ticket
        </button>
        <button className={tab === 'history' ? '' : 'secondary'} onClick={() => setTab('history')}>
          My Submitted Tickets ({tickets.length})
        </button>
      </div>

      {tab === 'create' ? (
        <form className="form ticket-form" onSubmit={submitTicket}>
          <label>
            Select Form Category
            <div className="category-chips">
              {FORM_CATEGORIES.map(c => (
                <button
                  type="button"
                  key={c.id}
                  className={`category-chip ${category === c.id ? 'active' : ''}`}
                  onClick={() => handleCategoryChange(c.id)}
                >
                  <span className="cat-icon">{c.icon}</span>
                  <div>
                    <b>{c.label}</b>
                    <small>{c.hint}</small>
                  </div>
                </button>
              ))}
            </div>
          </label>

          <label>
            Subject / Title
            <input
              required
              minLength={3}
              placeholder="Brief summary of the inquiry or report"
              value={title}
              onChange={e => setTitle(e.target.value)}
            />
          </label>

          {isReport && (
            <div className="form compact">
              <label>
                Reported Member / Officer Name
                <Select
                  required
                  allowCustom
                  value={pickedMember ? pickedMember.discord_id : targetName}
                  onChange={pickTarget}
                  placeholder="Search the roster or type a name"
                  searchPlaceholder="Search members, or type a name that isn't listed…"
                  options={rosterOptions}
                />
              </label>
              <label>
                SteamID64 / Discord ID (if known)
                <input
                  placeholder={pickedMember ? 'Filled from the roster' : '17-digit Steam ID or Discord ID'}
                  value={targetId}
                  onChange={e => setTargetId(e.target.value)}
                />
              </label>
            </div>
          )}

          <label>
            Detailed Description & Evidence
            <textarea
              required
              minLength={5}
              placeholder="Provide complete details, timeline, context, and any image/clip links…"
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </label>

          <label className="check">
            <input
              type="checkbox"
              checked={isAnonymous || category === 'anonymous'}
              disabled={category === 'anonymous'}
              onChange={e => setIsAnonymous(e.target.checked)}
            />
            <span>Submit Confidentially / Anonymously (Hides your identity from non-command staff)</span>
          </label>

          <div className="actions">
            <button disabled={busy}>{busy ? 'Submitting…' : 'Submit Form / Ticket'}</button>
          </div>
        </form>
      ) : (
        <div className="ticket-list">
          {tickets.length ? (
            tickets.map(t => {
              const cat = FORM_CATEGORIES.find(c => c.id === t.category) || { label: pretty(t.category), icon: '✉' };
              const msgs = t.messages || [];
              return (
                <article className="manage-card ticket-card" key={t.id}>
                  <div className="ticket-card-head">
                    <div className="ticket-title-row">
                      <span className="cat-badge">{cat.icon} {cat.label}</span>
                      <b>#{t.id} · {t.title}</b>
                      <span className={`status-pill ${t.status === 'resolved' ? '' : t.status === 'closed' ? 'error' : ''}`}>
                        {pretty(t.status)}
                      </span>
                    </div>
                    <small>Submitted {date(t.created_at)}{t.is_anonymous ? ' · (Anonymous Submission)' : ''}</small>
                  </div>

                  {(t.target_name || t.target_id) && (
                    <div className="ticket-target">
                      <small>Reported Subject:</small> <b>{t.target_name || '—'}</b> {t.target_id ? `(${t.target_id})` : ''}
                    </div>
                  )}

                  <p className="ticket-description">{t.description}</p>

                  {t.staff_notes && (
                    <div className="ticket-staff-notes">
                      <b>Staff Resolution Note:</b>
                      <p>{t.staff_notes}</p>
                    </div>
                  )}

                  {msgs.length > 0 && (
                    <div className="ticket-messages">
                      <small className="thread-title">Conversation & Staff Replies ({msgs.length})</small>
                      {msgs.map((m: Row, idx: number) => (
                        <div className={`ticket-msg ${m.is_staff ? 'staff-msg' : 'member-msg'}`} key={idx}>
                          <div className="msg-meta">
                            <b>{m.sender_name}</b>
                            <time>{date(m.at)}</time>
                          </div>
                          <p>{m.text}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {t.status !== 'closed' ? (
                    <div className="ticket-reply-box">
                      <input
                        placeholder="Add a follow-up message to staff…"
                        value={replyText[t.id] || ''}
                        onChange={e => setReplyText({ ...replyText, [t.id]: e.target.value })}
                        onKeyDown={e => { if (e.key === 'Enter') sendReply(t.id); }}
                      />
                      <button
                        type="button"
                        className="secondary"
                        disabled={replying === t.id || !(replyText[t.id] || '').trim()}
                        onClick={() => sendReply(t.id)}
                      >
                        {replying === t.id ? 'Sending…' : 'Reply'}
                      </button>
                    </div>
                  ) : (
                    <small className="ticket-closed-note">This ticket is closed. Submit a new form if you have further inquiries.</small>
                  )}
                </article>
              );
            })
          ) : (
            <div className="empty-state">
              <h3>No submitted forms or tickets</h3>
              <p>You haven't submitted any player reports, officer inquiries, or support tickets yet.</p>
              <button onClick={() => setTab('create')}>+ Create a ticket</button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

// ─────────── Shell ───────────
export function MemberPanel({ path }: { path: string }) {
  const slug = path.slice(MP.length + 1) || 'profile';
  const [me, setMe] = useState<Row>();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  const loadMe = () => api('/member/me').then(setMe).catch((e: any) => setError(e.message));
  useEffect(() => {
    loadMe();
    document.title = 'Member Panel · Phoenix Order';
  }, []);

  if (error) return (
    <main className="not-found">
      <a className="brand" href="/">PHOENIX <i>ORDER</i></a>
      <h1>Access denied</h1>
      <p>{error}</p>
      <a className="button" href="/">Return home</a>
    </main>
  );

  let content: React.ReactNode = null;
  if (!me) content = <p>Loading your profile…</p>;
  else if (slug === 'profile')       content = <ProfilePage me={me} />;
  else if (slug === 'steam')         content = <SteamPage me={me} onChanged={loadMe} />;
  else if (slug === 'meeting-form')  content = <MeetingFormPage />;
  else if (slug === 'forms')         content = <FormsPage />;
  else if (slug === 'my-loa')        content = <MyLoaPage />;
  else if (slug === 'history')       content = <HistoryPage />;
  else if (slug === 'submit-loa')    content = <SubmitLoaPage me={me} onSubmitted={loadMe} />;
  else if (slug === 'roster')        content = <RosterPage />;
  else if (slug === 'ranks')         content = <RanksPage currentRoleId={me.rank?.role_id} />;
  else if (slug === 'announcements') content = <AnnouncementsPage />;
  else if (slug === 'meetings')      content = <MeetingsPage />;
  else content = <div className="empty-state"><h3>Not found</h3><p>Page <code>/{slug}</code> does not exist.</p><button onClick={() => navigate(`${MP}/profile`)}>Go to profile</button></div>;

  return (
    <div className="cc">
      {open && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setOpen(false)} />}
      <aside className={open ? 'sidebar open' : 'sidebar'}>
        <a className="brand sidebar-brand" href="/"><span className="brand-crest">✦</span><span>PHOENIX <i>ORDER</i><small>MEMBER PANEL</small></span></a>
        <div className="sidebar-intro">
          {me?.avatar_url ? <img src={me.avatar_url} className="sidebar-avatar" alt="" /> : <span>PO</span>}
          <div><b>{me?.display_name || 'Member'}</b><small>{me?.rank?.name || 'Unranked'}</small></div>
        </div>
        <div className="sidebar-nav">
          {navGroups.map(group => (
            <section className="sidebar-group" key={group.label}>
              <p>{group.label}</p>
              {group.slugs.map(itemSlug => {
                const item = navItems.find(n => n.slug === itemSlug)!;
                return (
                  <button key={item.slug} className={slug === item.slug ? 'active' : ''} onClick={linkHandler(`${MP}/${item.slug}`, () => setOpen(false))} onAuxClick={linkHandler(`${MP}/${item.slug}`)}>
                    <span className="nav-icon">{item.icon}</span><span>{item.label}</span><i>›</i>
                  </button>
                );
              })}
            </section>
          ))}
        </div>
        <div className="sidebar-footer">
          <div className="sidebar-status">
            <span style={{ background: statusDot[me?.status || 'offline'] }} />
            <div><b>Member session</b><small>{me ? `ID ${me.discord_id}` : 'Connecting…'}</small></div>
          </div>
          <a className="return" href="/">← Return to public site</a>
        </div>
      </aside>
      <div className="cc-main">
        <header className="cc-head">
          <button className="menu" onClick={() => setOpen(!open)}>☰</button>
          <div><p className="eyebrow">MEMBER PANEL</p><h1>{navItems.find(n => n.slug === slug)?.label || 'Member Panel'}</h1></div>
          <div className="sync-tools">
            <span className="identity">ID {me?.discord_id || '…'}</span>
          </div>
        </header>
        <div className="cc-content" key={slug}>{content}</div>
      </div>
    </div>
  );
}
