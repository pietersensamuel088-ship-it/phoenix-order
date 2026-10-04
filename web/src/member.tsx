import React, { useEffect, useState } from 'react';
import { api, Row } from './api';
import { notify } from './ui';
import { navigate, linkHandler } from './router';

const date = (s: any) => s ? new Date(s).toLocaleString() : '—';
const dateShort = (s: any) => s ? new Date(s).toLocaleDateString() : '—';
const statusDot: Record<string, string> = { online: '#23a559', idle: '#f0b232', dnd: '#f23f43', offline: '#80848e' };
const statusLabel: Record<string, string> = { online: 'Online', idle: 'Idle', dnd: 'Do Not Disturb', offline: 'Offline' };

const MP = '/member';

const navItems = [
  { slug: 'profile',       label: 'My Profile',       icon: '◎' },
  { slug: 'my-loa',        label: 'My LOA',            icon: '◷' },
  { slug: 'history',       label: 'My Activity',       icon: '≡' },
  { slug: 'roster',        label: 'Roster',            icon: '◈' },
  { slug: 'ranks',         label: 'Rank Hierarchy',    icon: '◆' },
  { slug: 'announcements', label: 'Announcements',     icon: '◉' },
  { slug: 'meetings',      label: 'Meeting Notes',     icon: '☰' },
  { slug: 'submit-loa',    label: 'Request LOA',       icon: '＋' },
];
const navGroups = [
  { label: 'My Account', slugs: ['profile', 'my-loa', 'history'] },
  { label: 'The Order', slugs: ['roster', 'ranks'] },
  { label: 'Updates', slugs: ['announcements', 'meetings'] },
  { label: 'Actions', slugs: ['submit-loa'] },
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
      <article><small>Steam ID</small><b>{me.steam_id64 || 'Not linked'}</b></article>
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
