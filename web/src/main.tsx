import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

type Row = Record<string, any>;
const nav = ['Dashboard', 'Members', 'Elevate', 'Demotions', 'Blacklist', 'LOA', 'Ranks', 'Discord Roles', 'Base Info', 'Announcements', 'Audit Logs', 'Settings'];
const pretty = (s: string) => s.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
const date = (s: any) => s ? new Date(s).toLocaleString() : '—';
async function api(path: string, init: RequestInit = {}) {
  const response = await fetch(`/api${path}`, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...init });
  if (!response.ok) throw new Error((await response.text()).replaceAll('"', ''));
  return response.status === 204 ? null : response.json();
}

function LoginButton() {
  return <button onClick={async () => { try { location.href = (await api('/auth/login')).url; } catch (e: any) { alert(e.message); } }}>Discord login</button>;
}

function PublicPage() {
  const [members, setMembers] = useState<Row[]>([]); const [me, setMe] = useState<Row>();
  useEffect(() => {
    api('/public/members').then(setMembers).catch(() => {}); api('/me').then(setMe).catch(() => {});
    const observer = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); } }), { threshold: .12 });
    document.querySelectorAll('.reveal').forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  return <main className="public">
    <nav><a className="brand" href="/">PHOENIX <i>ORDER</i></a><div className="links"><a href="#about">About</a><a href="#rules">Rules</a><a href="#members">Members</a>{me ? <a className="nav-button" href="/command-center">Enter Command Center</a> : <LoginButton />}</div></nav>
    <section className="hero"><div className="hero-aura"/><svg className="phoenix-mark" viewBox="0 0 160 160" aria-hidden="true"><path d="M80 145c-9-24-8-42 0-60 8 18 9 36 0 60Zm0-60C54 71 38 53 30 25c24 9 41 22 50 43C89 47 106 34 130 25c-8 28-24 46-50 60Zm-4-7C53 54 41 43 22 42c9 24 25 39 54 45m8-9c23-17 35-28 54-29-9 24-25 39-54 45M68 105c-14-5-25-4-39 4 14 4 25 12 37 24m26-28c14-5 25-4 39 4-14 4-25 12-37 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg><p className="eyebrow">THE PHOENIX ORDER</p><h1>Rise. Rebuild.<br/><em>Rule the streets.</em></h1><p>A disciplined force forged through loyalty, respect, and decisive action.</p>{me ? <a className="button" href="/command-center">Enter Command Center →</a> : <LoginButton />}</section>
    <section id="about" className="split reveal"><div><p className="eyebrow">OUR STANDARD</p><h2>Built to endure.</h2></div><p>We are a focused community with a clear chain of command. Every member earns their place; every action is accountable.</p></section>
    <section id="rules" className="rules reveal"><h2>Code of conduct</h2><ol><li>Respect the Order and its chain of command.</li><li>Protect operational information and fellow members.</li><li>Represent Phoenix Order with discipline.</li></ol></section>
    <section id="members" className="reveal"><p className="eyebrow">ROSTER</p><h2>Active members</h2><div className="public-grid">{members.map(m => <article className="member" key={m.discord_id}>{m.avatar_url && <img src={m.avatar_url}/>}<span>{m.display_name}</span><small>Discord ID · {m.discord_id}</small></article>)}</div></section>
    <footer>© Phoenix Order · Discord-powered management platform</footer>
  </main>;
}

function Header({ title, subtitle }: { title: string; subtitle: string }) { return <section className="page-head"><h2>{title}</h2><p>{subtitle}</p></section>; }
function Table({ title, rows, columns }: { title: string; rows: Row[]; columns: string[] }) {
  return <><Header title={title} subtitle="Live records from the Phoenix Order database."/><div className="table-wrap"><table><thead><tr>{columns.map(c => <th key={c}>{pretty(c)}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={row.id || i}>{columns.map(c => <td key={c}>{typeof row[c] === 'object' && row[c] !== null ? JSON.stringify(row[c]) : String(row[c] ?? '—')}</td>)}</tr>)}</tbody></table></div></>;
}
function Activity({ items }: { items: Row[] }) { return <section><h2>Recent activity</h2><div className="activity">{items.length ? items.map((item, i) => <article key={i}><b>{pretty(item.action)}</b><span>{item.reason || 'No reason provided'}</span><small>{date(item.at)}</small></article>) : <p>No audit activity recorded yet.</p>}</div></section>; }

function MembersPage({ rows, ranks, onProfile }: { rows: Row[]; ranks: Row[]; onProfile: (id: string) => void }) {
  const [query, setQuery] = useState(''), [rank, setRank] = useState(''), [status, setStatus] = useState(''), [loa, setLoa] = useState(''), [blacklist, setBlacklist] = useState(''), [sort, setSort] = useState('display_name');
  const filtered = useMemo(() => rows.filter(m => (!query || `${m.display_name} ${m.username} ${m.discord_id}`.toLowerCase().includes(query.toLowerCase())) && (!rank || m.rank?.role_id === rank) && (!status || (status === 'online') === m.online) && (!loa || (loa === 'yes') === m.loa) && (!blacklist || (blacklist === 'yes') === m.blacklisted)).sort((a,b) => String(a[sort] || '').localeCompare(String(b[sort] || ''))), [rows, query, rank, status, loa, blacklist, sort]);
  return <><Header title="Members" subtitle="Search, filter, sort, and inspect the active Discord roster."/><div className="filters"><input placeholder="Search name, username, or ID" value={query} onChange={e => setQuery(e.target.value)}/><select value={rank} onChange={e => setRank(e.target.value)}><option value="">All ranks</option>{ranks.map(r => <option key={r.role_id} value={r.role_id}>{r.name}</option>)}</select><select value={status} onChange={e => setStatus(e.target.value)}><option value="">Any status</option><option value="online">Online</option><option value="offline">Offline</option></select><select value={loa} onChange={e => setLoa(e.target.value)}><option value="">LOA: any</option><option value="yes">On LOA</option><option value="no">Not on LOA</option></select><select value={blacklist} onChange={e => setBlacklist(e.target.value)}><option value="">Blacklist: any</option><option value="yes">Blacklisted</option><option value="no">Not blacklisted</option></select><select value={sort} onChange={e => setSort(e.target.value)}><option value="display_name">Sort: display name</option><option value="username">Sort: username</option><option value="joined_at">Sort: join date</option></select></div><div className="member-list">{filtered.map(m => <button className="member-row" onClick={() => onProfile(m.discord_id)} key={m.discord_id}>{m.avatar_url ? <img src={m.avatar_url}/> : <i/>}<span><b>{m.display_name}</b><small>@{m.username} · {m.discord_id}</small></span><em>{m.rank?.name || 'Unranked'}</em><small>{m.online ? 'Online' : 'Offline'} · {m.loa ? 'LOA' : 'Available'} · {m.blacklisted ? 'Blacklisted' : 'Clear'}</small></button>)}</div></>;
}

function ActionForm({ mode, members, ranks, onDone }: { mode: 'promote'|'demote'; members: Row[]; ranks: Row[]; onDone: () => void }) {
  const [target, setTarget] = useState(''), [rank, setRank] = useState(''), [reason, setReason] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => { e.preventDefault(); const m = members.find(x => x.discord_id === target); const r = ranks.find(x => x.role_id === rank); if (!confirm(`${pretty(mode)} ${m?.display_name || 'member'} from ${m?.rank?.name || 'current rank'} to ${r?.name || 'new rank'}?\nReason: ${reason}`)) return; setBusy(true); try { await api(`/members/${target}/${mode}`, { method:'POST', body:JSON.stringify({new_rank_role_id:rank,reason}) }); alert(`${pretty(mode)} request queued for Discord verification.`); onDone(); } catch (error:any) { alert(error.message); } finally { setBusy(false); } };
  return <form className="form" onSubmit={submit}><label>Member<select required value={target} onChange={e=>setTarget(e.target.value)}><option value="">Select member</option>{members.map(m=><option key={m.discord_id} value={m.discord_id}>{m.display_name} — {m.rank?.name||'Unranked'}</option>)}</select></label><label>New rank<select required value={rank} onChange={e=>setRank(e.target.value)}><option value="">Select rank</option>{ranks.map(r=><option key={r.role_id} value={r.role_id}>{r.name}</option>)}</select></label><label>Reason<textarea required minLength={3} value={reason} onChange={e=>setReason(e.target.value)}/></label><button disabled={busy}>{busy?'Submitting…':`Confirm ${pretty(mode)}`}</button></form>;
}

function ProfileModal({ data, close }: { data: Row; close: () => void }) {
  const m=data.member; return <div className="modal-backdrop" onClick={close}><div className="modal" onClick={e=>e.stopPropagation()}><button className="close" onClick={close}>×</button><div className="profile">{m.avatar_url&&<img src={m.avatar_url}/>}<h2>{m.display_name}</h2><p>@{m.username} · {m.discord_id}</p><dl><dt>Rank</dt><dd>{m.rank?.name||'Unranked'}</dd><dt>Joined</dt><dd>{date(m.joined_at)}</dd><dt>SteamID64</dt><dd>{m.steam_id64||'Not linked'}</dd><dt>Discord roles</dt><dd>{m.roles.join(', ')||'None'}</dd></dl><h3>LOA history</h3>{data.loas.map((x:Row,i:number)=><p key={i}>{x.reason} · until {date(x.ends_at)}</p>)}<h3>Blacklist and audit history</h3>{[...data.blacklists,...data.history].map((x:Row,i:number)=><p key={i}>{x.action||x.id} · {x.reason||'—'} · {date(x.at)}</p>)}</div></div></div>;
}

function BlacklistPage({ rows, reload }: { rows:Row[]; reload:()=>void }) {
  const [steam,setSteam]=useState(''),[name,setName]=useState(''),[reason,setReason]=useState(''); const submit=async(e:React.FormEvent)=>{e.preventDefault();if(!confirm(`Blacklist SteamID64 ${steam}?\nReason: ${reason}`))return;try{await api('/blacklists',{method:'POST',body:JSON.stringify({steam_id64:steam,in_game_name:name||null,reason})});setSteam('');setName('');setReason('');alert('Blacklist queued for Steam lookup and Discord logging.');reload()}catch(error:any){alert(error.message)}};
  return <><Header title="Blacklist" subtitle="Steam-enriched blacklist records and actions."/><form className="form compact" onSubmit={submit}><input required pattern="\d{17}" value={steam} onChange={e=>setSteam(e.target.value)} placeholder="17-digit SteamID64"/><input value={name} onChange={e=>setName(e.target.value)} placeholder="In-game name"/><textarea required minLength={3} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Reason"/><button>Add blacklist</button></form><Table title="Blacklist history" rows={rows} columns={['id','steam_id64','in_game_name','reason','active','created_at']}/></>;
}

function AnnouncementsPage() {
  const [rows,setRows]=useState<Row[]>([]),[title,setTitle]=useState(''),[body,setBody]=useState(''),[editing,setEditing]=useState<number>(); const load=()=>api('/admin/announcements').then(setRows).catch(()=>{}); useEffect(()=>{load()},[]);
  const save=async(e:React.FormEvent)=>{e.preventDefault();try{await api(editing?`/announcements/${editing}`:'/announcements',{method:editing?'PATCH':'POST',body:JSON.stringify({title,body,published:true})});setTitle('');setBody('');setEditing(undefined);load()}catch(error:any){alert(error.message)}};
  const remove=async(id:number)=>{if(confirm('Delete this announcement?')){await api(`/announcements/${id}`,{method:'DELETE'});load()}};
  return <><Header title="Announcements" subtitle="Create, edit, publish, and remove audited website announcements."/><form className="form" onSubmit={save}><input required value={title} onChange={e=>setTitle(e.target.value)} placeholder="Announcement title"/><textarea required value={body} onChange={e=>setBody(e.target.value)} placeholder="Announcement content"/><button>{editing?'Save announcement':'Publish announcement'}</button></form><div className="activity">{rows.map(r=><article key={r.id}><b>{r.title}</b><span>{r.body}</span><small>{r.published?'Published':'Draft'} · <button onClick={()=>{setEditing(r.id);setTitle(r.title);setBody(r.body)}}>Edit</button> <button onClick={()=>remove(r.id)}>Delete</button></small></article>)}</div></>;
}

function BaseInfoPage() {
  const [data,setData]=useState<Row>(),[error,setError]=useState(''); useEffect(()=>{api('/base-info').then(setData).catch((e:any)=>setError(e.message))},[]); const info=data?.info, events=data?.events||[];
  return <><Header title="Base information" subtitle="Current Discord base embed, command history, and delivery diagnostics."/>{error&&<p className="error-text">{error}</p>}{info?<div className="base-card"><div className="base-card-head"><span className="eyebrow">CURRENT EMBED</span><span className="status-pill">{info.message_id?'MESSAGE LINKED':'NOT POSTED'}</span></div><h3>{info.party_name}</h3><div className="base-values"><article><small>Party password</small><b>{info.party_password}</b></article><article><small>Base location</small><b>{info.base_location}</b></article><article><small>Last updated by</small><b>{info.updated_by||'Phoenix Order Bot'}</b></article><article><small>Last update</small><b>{info.updated_at||'Unknown'}</b></article></div><div className="debug-row"><span>Channel ID <code>{info.channel_id||'Not recorded'}</code></span><span>Message ID <code>{info.message_id||'Not recorded'}</code></span></div></div>:!error&&<div className="empty-state"><h3>Waiting for bot sync</h3><p>Run <code>/base</code> or <code>/updatebase</code> once after deploying this update. The bot will record the current embed and command details here.</p></div>}<section className="base-history"><h2>Command history and diagnostics</h2>{events.length?events.map((event:Row)=><article className="base-event" key={event.id}><header><b>{event.command||'Base command'}</b><span className={`status-pill ${event.operation==='failed'?'error':''}`}>{event.operation||'recorded'}</span><time>{date(event.at)}</time></header><p>Used by <strong>{event.actor?.display_name||event.actor?.username||'Discord member'}</strong> · ID <code>{event.actor_id||'unknown'}</code></p>{event.old&&<details><summary>Previous values</summary><pre>{JSON.stringify(event.old,null,2)}</pre></details>}<details><summary>Embed and delivery details</summary><pre>{JSON.stringify({info:event.new,diagnostics:event.diagnostics},null,2)}</pre></details>{event.diagnostics?.error&&<p className="error-text">{event.diagnostics.error}</p>}</article>):<p>No base command history recorded yet.</p>}</section></>;
}

function Dashboard({ stats }: { stats:Row }) { return <><Header title="Command overview" subtitle="Live Discord-synchronized operational status."/><div className="stats">{['members','online_members','active_loas','active_blacklists','recent_promotions','recent_demotions'].map(key=><article key={key}><strong>{stats[key]??'—'}</strong><span>{pretty(key)}</span></article>)}</div><Activity items={stats.activity||[]}/></>; }

function CommandCenter() {
  const [page,setPage]=useState('Dashboard'),[open,setOpen]=useState(false),[me,setMe]=useState<Row>(),[data,setData]=useState<Row>({}),[error,setError]=useState(''),[profile,setProfile]=useState<Row>();
  const reload=async()=>{try{const [members,stats,ranks,loas,blacklists,audit,roles]=await Promise.all([api('/members'),api('/dashboard'),api('/ranks'),api('/loas').catch(()=>[]),api('/blacklists').catch(()=>[]),api('/audit-logs').catch(()=>[]),api('/discord-roles').catch(()=>[])]);setData({members,stats,ranks,loas,blacklists,audit,roles});setMe(await api('/me'));setError('')}catch(e:any){setError(e.message)}};
  useEffect(()=>{reload()},[]);
  useEffect(()=>{const root=document.querySelector('.cc-content');if(!root)return;const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('scroll-visible');observer.unobserve(entry.target)}}),{threshold:.08});root.querySelectorAll('.page-head,.stats article,.activity article,.member-row,.table-wrap tr,.base-card,.base-event,.form').forEach((el,index)=>{el.classList.add('scroll-enter');(el as HTMLElement).style.setProperty('--enter-delay',`${Math.min(index*35,210)}ms`);observer.observe(el)});return()=>observer.disconnect()},[page,data,error]);
  let content:React.ReactNode;
  if(error) content=<section><h2>Command Center unavailable</h2><p>{error}</p><p>Check that your Discord account has a configured Phoenix Order staff rank.</p></section>;
  else if(page==='Dashboard') content=<Dashboard stats={data.stats||{}}/>;
  else if(page==='Members') content=<MembersPage rows={data.members||[]} ranks={data.ranks||[]} onProfile={async id=>setProfile(await api(`/members/${id}`))}/>;
  else if(page==='Elevate'||page==='Demotions') content=<><Header title={page} subtitle="Requests require a reason and receive live Discord hierarchy checks."/><ActionForm mode={page==='Elevate'?'promote':'demote'} members={data.members||[]} ranks={data.ranks||[]} onDone={reload}/></>;
  else if(page==='Blacklist') content=<BlacklistPage rows={data.blacklists||[]} reload={reload}/>;
  else if(page==='LOA') content=<Table title="LOA records" rows={data.loas||[]} columns={['member_id','starts_at','ends_at','reason','active']}/>;
  else if(page==='Ranks') content=<Table title="Phoenix Order rank hierarchy" rows={data.ranks||[]} columns={['name','role_id','position','staff_access','permissions']}/>;
  else if(page==='Discord Roles') content=<Table title="Synced Discord roles" rows={data.roles||[]} columns={['name','role_id','position','managed','is_rank']}/>;
  else if(page==='Base Info') content=<BaseInfoPage/>;
  else if(page==='Announcements') content=<AnnouncementsPage/>;
  else if(page==='Audit Logs') content=<Table title="Audit log" rows={data.audit||[]} columns={['action','actor_id','target_id','reason','at']}/>;
  else content=<><Header title="Settings" subtitle="Staff permissions come from configured Discord ranks."/><pre>{JSON.stringify(me,null,2)}</pre></>;
  return <div className="cc">{open&&<button className="sidebar-scrim" aria-label="Close navigation" onClick={()=>setOpen(false)}/>}<aside className={open?'sidebar open':'sidebar'}><a className="brand" href="/">PHOENIX <i>ORDER</i></a><p className="sidebar-caption">COMMAND CENTER</p>{nav.map(item=><button className={page===item?'active':''} onClick={()=>{setPage(item);setOpen(false)}} key={item}>{item}</button>)}<a className="return" href="/">← Public site</a></aside><div className="cc-main"><header className="cc-head"><button className="menu" onClick={()=>setOpen(!open)}>☰</button><div><p className="eyebrow">STAFF SYSTEM</p><h1>{page}</h1></div><span className="identity">ID {me?.discord_id||'…'}</span></header><div className="cc-content" key={page}>{content}</div></div>{profile&&<ProfileModal data={profile} close={()=>setProfile(undefined)}/>}</div>;
}

function NotFound() { return <main className="not-found"><a className="brand" href="/">PHOENIX <i>ORDER</i></a><div className="not-found-art"><span>404</span><svg viewBox="0 0 160 160" aria-hidden="true"><path d="M80 145c-9-24-8-42 0-60 8 18 9 36 0 60Zm0-60C54 71 38 53 30 25c24 9 41 22 50 43C89 47 106 34 130 25c-8 28-24 46-50 60" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg></div><p className="eyebrow">OFF COURSE, NOT LOST</p><h1>This page has<br/><em>burned away.</em></h1><p>The address may have changed or the page may no longer exist.</p><a className="button" href="/">Return to Phoenix Order</a></main>; }

function App() { const path=location.pathname.replace(/\/+$/,'')||'/'; if(path==='/')return <PublicPage/>; if(path==='/command-center')return <CommandCenter/>; return <NotFound/>; }
createRoot(document.getElementById('root')!).render(<App/>);
