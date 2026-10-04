import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import './style.css';
import { WheelOfNames } from './wheel';
import { UIHost, confirmAction, notify } from './ui';
import { linkHandler, navigate, usePath } from './router';
import { LuCalendarClock, LuChevronDown, LuClipboardList, LuCrown, LuShieldCheck, LuSlidersHorizontal, LuGift, LuHouse, LuLayoutDashboard, LuMegaphone, LuScrollText, LuSettings, LuShieldBan, LuTags, LuTicket, LuUsers } from 'react-icons/lu';
import { MultiSelect, Select } from './select';
import { api, Row } from './api';
import { MeetingEditor, emptyMeeting, meetingText } from './meeting';
import { DiscordTarget, reportDiscord, useDiscordTarget } from './discord';
import { ChannelsCard } from './channels';
import { MemberPanel } from './member';

const navSections = [
  { label: 'Overview', items: ['Dashboard', 'Members'] },
  { label: 'Operations', items: ['Blacklist', 'LOA', 'Base Info', 'Giveaway'] },
  { label: 'Administration', items: ['Tickets', 'Meetings', 'Announcements'] },
  { label: 'System', items: ['Ranks', 'Discord Roles', 'Audit Logs', 'Settings'] },
];
// Collapsed sidebar groups are remembered per browser.
const readCollapsed = (): string[] => { try { return JSON.parse(localStorage.getItem('po_nav_collapsed') || '[]'); } catch { return []; } };
const saveCollapsed = (labels: string[]) => { try { localStorage.setItem('po_nav_collapsed', JSON.stringify(labels)); } catch {} };
const pageSlug = (page: string) => page.toLowerCase().replaceAll(' ', '-');
const allPages = navSections.flatMap(section => section.items);
const CC = '/command-center';
const navPermission:Record<string,string>={Meetings:'meetings.manage',Members:'members.read',Tickets:'members.read',Blacklist:'blacklist.manage',LOA:'loa.read','Discord Roles':'admin',Announcements:'admin','Audit Logs':'audit.read'};
const navIcons:Record<string,React.ReactNode>={Dashboard:<LuLayoutDashboard/>,Members:<LuUsers/>,Tickets:<LuTicket/>,Blacklist:<LuShieldBan/>,LOA:<LuCalendarClock/>,Meetings:<LuClipboardList/>,'Base Info':<LuHouse/>,Giveaway:<LuGift/>,Ranks:<LuCrown/>,'Discord Roles':<LuTags/>,Announcements:<LuMegaphone/>,'Audit Logs':<LuScrollText/>,Settings:<LuSettings/>};
const pretty = (s: string) => s.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
const statusLabels:Record<string,string>={online:'Online',idle:'Idle',dnd:'Do not disturb',offline:'Offline'};
const statusLabel = (m: Row) => statusLabels[m.status] || (m.online ? 'Online' : 'Offline');
const date = (s: any) => s ? new Date(s).toLocaleString() : '—';

async function startDiscordLogin() {
  try { location.href = (await api('/auth/login')).url; } catch (e: any) { notify.error(e.message); }
}

function LoginButtons() {
  return <div className="login-pair">
    <button type="button" className="nav-button" onClick={startDiscordLogin}>Staff Login</button>
    <button type="button" className="button secondary" onClick={startDiscordLogin}>Member Login</button>
  </div>;
}

function PortalLinks({ session }: { session: Row }) {
  return <div className="login-pair">
    {session.is_staff && <a className="nav-button" href="/command-center">Staff Command Center</a>}
    <a className="button" href="/member">{session.is_staff ? 'Member Panel' : 'Enter Member Panel →'}</a>
  </div>;
}

function PublicPage() {
  const [members, setMembers] = useState<Row[]>([]); const [session, setSession] = useState<Row>();
  useEffect(() => {
    api('/public/members').then(setMembers).catch(() => {}); api('/auth/session').then(setSession).catch(() => {});
    const observer = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); } }), { threshold: .12 });
    document.querySelectorAll('.reveal').forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  const portal = session?.logged_in ? <PortalLinks session={session} /> : <LoginButtons />;
  return <main className="public">
    <nav><a className="brand" href="/">PHOENIX <i>ORDER</i></a><div className="links"><a href="#about">About</a><a href="#rules">Rules</a><a href="#members">Members</a>{portal}</div></nav>
    <section className="hero"><div className="hero-aura"/><img src="https://i.imgur.com/1XtgZmS.jpeg" alt="Phoenix Order" className="phoenix-logo" /><svg className="phoenix-mark" viewBox="0 0 160 160" aria-hidden="true"><path d="M80 145c-9-24-8-42 0-60 8 18 9 36 0 60Zm0-60C54 71 38 53 30 25c24 9 41 22 50 43C89 47 106 34 130 25c-8 28-24 46-50 60Zm-4-7C53 54 41 43 22 42c9 24 25 39 54 45m8-9c23-17 35-28 54-29-9 24-25 39-54 45M68 105c-14-5-25-4-39 4 14 4 25 12 37 24m26-28c14-5 25-4 39 4-14 4-25 12-37 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg><p className="eyebrow">THE PHOENIX ORDER</p><h1>Rise. Rebuild.<br/><em>Rule the streets.</em></h1><p>A disciplined force forged through loyalty, respect, and decisive action.</p>{portal}</section>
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
  const [query, setQuery] = useState(''), [rank, setRank] = useState<string[]>([]), [status, setStatus] = useState<string[]>([]), [loa, setLoa] = useState<string[]>([]), [blacklist, setBlacklist] = useState<string[]>([]), [sort, setSort] = useState('display_name');
  const any = (chosen: string[], value: string) => !chosen.length || chosen.includes(value);
  const filtered = useMemo(() => rows.filter(m => (!query || `${m.display_name} ${m.username} ${m.discord_id}`.toLowerCase().includes(query.toLowerCase())) && any(rank, m.rank?.role_id || 'none') && any(status, m.status || (m.online ? 'online' : 'offline')) && any(loa, m.loa ? 'yes' : 'no') && any(blacklist, m.blacklisted ? 'yes' : 'no')).sort((a,b) => String(a[sort] || '').localeCompare(String(b[sort] || ''))), [rows, query, rank, status, loa, blacklist, sort]);
  return <><Header title="Members" subtitle="Search, filter, sort, and inspect the active Discord roster."/><div className="filters"><input placeholder="Search name, username, or ID" value={query} onChange={e => setQuery(e.target.value)}/><MultiSelect label="Rank" placeholder="All ranks" searchPlaceholder="Search ranks…" value={rank} onChange={setRank} options={[...ranks.filter(r => r.active !== false).map(r => ({ value: r.role_id, label: r.name })), { value: 'none', label: 'Unranked' }]}/><MultiSelect label="Status" placeholder="Any status" value={status} onChange={setStatus} options={[{ value: 'online', label: 'Online', color: '#23a55a' }, { value: 'idle', label: 'Idle', color: '#f0b232' }, { value: 'dnd', label: 'Do not disturb', color: '#f23f43' }, { value: 'offline', label: 'Offline', color: '#80848e' }]}/><MultiSelect label="LOA" placeholder="LOA: any" value={loa} onChange={setLoa} options={[{ value: 'yes', label: 'On LOA' }, { value: 'no', label: 'Not on LOA' }]}/><MultiSelect label="Blacklist" placeholder="Blacklist: any" value={blacklist} onChange={setBlacklist} options={[{ value: 'yes', label: 'Blacklisted' }, { value: 'no', label: 'Not blacklisted' }]}/><Select value={sort} onChange={setSort} options={[{ value: 'display_name', label: 'Sort: display name' }, { value: 'username', label: 'Sort: username' }, { value: 'joined_at', label: 'Sort: join date' }]}/></div><div className="member-list">{filtered.map(m => <button className="member-row" onClick={() => onProfile(m.discord_id)} key={m.discord_id}>{m.avatar_url ? <img src={m.avatar_url}/> : <i/>}<span><b>{m.display_name}</b><small>@{m.username} · {m.discord_id}</small></span><em>{m.rank?.name || 'Unranked'}</em><small><span className={`presence ${m.status || (m.online ? 'online' : 'offline')}`}/>{statusLabel(m)} · {m.loa ? 'LOA' : 'Available'} · {m.blacklisted ? 'Blacklisted' : 'Clear'}</small></button>)}</div></>;
}

const PERMISSIONS=['admin','members.read','members.rank','blacklist.manage','loa.read','loa.manage','audit.read','meetings.manage'];
function RanksPage({ ranks, roles, canEdit, reload }: { ranks: Row[]; roles: Row[]; canEdit: boolean; reload: () => void }) {
  const [editing,setEditing]=useState<Row>(),[busy,setBusy]=useState(false);
  const unranked=roles.filter(r=>!r.is_rank&&!r.managed);
  const open=(rank:Row)=>setEditing({role_id:rank.role_id,name:rank.name,position:rank.position,staff_access:rank.staff_access,permissions:rank.permissions||[],active:rank.active,isNew:false});
  const openNew=(roleId:string)=>{const role=roles.find(r=>r.role_id===roleId);if(role)setEditing({role_id:role.role_id,name:role.name,position:'',staff_access:false,permissions:[],active:true,isNew:true})};
  const toggle=(permission:string)=>setEditing(old=>old&&({...old,permissions:old.permissions.includes(permission)?old.permissions.filter((p:string)=>p!==permission):[...old.permissions,permission]}));
  const save=async(e:React.FormEvent)=>{e.preventDefault();if(!editing)return;setBusy(true);try{await api(`/ranks/${editing.role_id}`,{method:'PUT',body:JSON.stringify({discord_role_id:editing.role_id,name:editing.name,position:Number(editing.position),staff_access:editing.staff_access,permissions:editing.permissions,active:editing.active})});setEditing(undefined);reload()}catch(error:any){notify.error(error.message)}finally{setBusy(false)}};
  return <><Header title="Phoenix Order rank hierarchy" subtitle="Ranks named with 『I, 『II… are synced from Discord automatically. Changes made here are never overwritten by the sync."/>
    {canEdit&&<div className="filters"><Select className="wide" value="" onChange={openNew} placeholder="+ Make a Discord role a rank…" searchPlaceholder="Search Discord roles…" options={unranked.map(r=>({value:r.role_id,label:r.name,color:r.color?`#${r.color.toString(16).padStart(6,'0')}`:undefined}))}/></div>}
    {editing&&<form className="form rank-form" onSubmit={save}><b>{editing.isNew?'New rank':'Editing'} · {editing.name}</b>
      <label>Position<small>Higher number means more authority</small><input required type="number" min={0} max={10000} value={editing.position} onChange={e=>setEditing({...editing,position:e.target.value})}/></label>
      <label className="check"><input type="checkbox" checked={editing.staff_access} onChange={e=>setEditing({...editing,staff_access:e.target.checked})}/>Staff access to the Command Center</label>
      <label className="check"><input type="checkbox" checked={editing.active} onChange={e=>setEditing({...editing,active:e.target.checked})}/>Active</label>
      <fieldset><legend>Permissions</legend>{PERMISSIONS.map(p=><label className="check" key={p}><input type="checkbox" checked={editing.permissions.includes(p)} onChange={()=>toggle(p)}/>{p}</label>)}</fieldset>
      <div className="actions"><button disabled={busy}>{busy?'Saving…':'Save rank'}</button><button type="button" className="secondary" onClick={()=>setEditing(undefined)}>Cancel</button></div>
    </form>}
    <div className="table-wrap"><table><thead><tr>{['Name','Position','Staff access','Permissions','Source','Status',...(canEdit?['']:[])].map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{ranks.map(r=><tr key={r.role_id}><td><b>{r.name}</b><small className="muted-id">{r.role_id}</small></td><td>{r.position}</td><td>{r.staff_access?'Yes':'No'}</td><td><div className="perm-chips">{(r.permissions||[]).length?r.permissions.map((p:string)=><span key={p}>{p}</span>):'—'}</div></td><td>{r.auto?'Discord sync':'Manual'}</td><td>{r.active?'Active':'Inactive'}</td>{canEdit&&<td><button className="secondary" onClick={()=>open(r)}>Edit</button></td>}</tr>)}</tbody></table></div></>;
}

const ATTENDANCE_LABEL:Record<string,string>={yes:'Attending',maybe:'Maybe',no:'Not attending'};
function MeetingFormsPage() {
  const [data,setData]=useState<Row>(),[day,setDay]=useState(''),[filter,setFilter]=useState<string[]>([]),[notes,setNotes]=useState<Record<number,string>>({}),[busy,setBusy]=useState<number>();
  const load=(d=day)=>api(`/meeting-forms${d?`?meeting_date=${d}`:''}`).then((value:Row)=>{setData(value);if(!d)setDay(value.meeting_date)}).catch((e:any)=>notify.error(e.message));
  useEffect(()=>{load()},[]);
  if(!data) return <p>Loading meeting forms…</p>;
  const forms:Row[]=data.forms, start=new Date(data.schedule.next_meeting), isNext=data.meeting_date===data.schedule.meeting_date;
  const count=(f:(r:Row)=>boolean)=>forms.filter(f).length;
  const shown=forms.filter(r=>!filter.length||filter.includes(r.status)||filter.includes(r.attendance));
  const review=async(row:Row,status:string)=>{setBusy(row.id);try{await api(`/meeting-forms/${row.id}`,{method:'PATCH',body:JSON.stringify({status,staff_note:notes[row.id]??row.staff_note??''})});notify.success(status==='pending'?'Moved back to pending.':`Form ${status}.`);await load()}catch(e:any){notify.error(e.message)}finally{setBusy(undefined)}};
  const meetingLabel=(d:string)=>new Date(`${d}T12:00:00`).toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'long',year:'numeric'});
  return <><Header title="Weekly meeting forms" subtitle={`Members fill these in before the meeting every ${data.schedule.label}. Approve the points you want on the agenda.`}/>
    <div className="filters"><Select value={day} onChange={d=>{setDay(d);load(d)}} options={data.dates.map((d:string)=>({value:d,label:meetingLabel(d),hint:d===data.schedule.meeting_date?'next':''}))}/><MultiSelect label="Show" placeholder="All forms" value={filter} onChange={setFilter} options={[{value:'pending',label:'Pending review'},{value:'approved',label:'Approved'},{value:'rejected',label:'Declined'},{value:'yes',label:'Attending'},{value:'maybe',label:'Maybe'},{value:'no',label:'Not attending'}]}/></div>
    <div className="stats meeting-stats">
      <article><strong>{forms.length}</strong><span>Forms</span></article>
      <article><strong>{count(r=>r.attendance==='yes')}</strong><span>Attending</span></article>
      <article><strong>{count(r=>r.attendance==='maybe')}</strong><span>Maybe</span></article>
      <article><strong>{count(r=>r.attendance==='no')}</strong><span>Not attending</span></article>
      <article><strong>{count(r=>r.status==='pending')}</strong><span>Pending review</span></article>
    </div>
    {isNext&&<p className="hint">Next meeting: {start.toLocaleString(undefined,{weekday:'long',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})} (your time). The bot DMs a reminder to {data.reminder_recipients} members {data.schedule.reminder_minutes} minutes before.</p>}
    <section className="manage-list meeting-forms">{shown.length?shown.map(row=><article className={`manage-card meeting-form-card ${row.status}`} key={row.id}>
      <div>{row.member?.avatar_url?<img src={row.member.avatar_url}/>:<i/>}<div><b>{row.member?.display_name||row.member_id}</b><small>@{row.member?.username||'unknown'}{row.member?.steam_id64?` · Steam ${row.member.steam_id64}`:''} · sent {date(row.updated_at)}</small></div><span className={`status-pill ${row.attendance==='no'?'error':''}`}>{ATTENDANCE_LABEL[row.attendance]}</span><span className={`status-pill ${row.status}`}>{row.status}</span></div>
      <dl className="meeting-answers">
        {row.absence_reason&&<><dt>{row.attendance==='no'?'Reason':'Note'}</dt><dd>{row.absence_reason}</dd></>}
        {row.topics&&<><dt>To bring up</dt><dd>{row.topics}</dd></>}
        {row.suggestions&&<><dt>Suggestions</dt><dd>{row.suggestions}</dd></>}
        {row.concerns&&<><dt>Concerns</dt><dd>{row.concerns}</dd></>}
        {row.shoutouts&&<><dt>Shout-outs</dt><dd>{row.shoutouts}</dd></>}
        {!row.topics&&!row.suggestions&&!row.concerns&&!row.shoutouts&&!row.absence_reason&&<><dt>Answers</dt><dd className="muted">Attendance only, nothing else to discuss.</dd></>}
      </dl>
      <div className="meeting-review"><input value={notes[row.id]??row.staff_note??''} onChange={e=>setNotes({...notes,[row.id]:e.target.value})} placeholder="Note to the member (optional)" aria-label="Staff note"/>
        <div className="row-actions">{row.status!=='approved'&&<button disabled={busy===row.id} onClick={()=>review(row,'approved')}>Approve</button>}{row.status!=='rejected'&&<button className="danger" disabled={busy===row.id} onClick={()=>review(row,'rejected')}>Decline</button>}{row.status!=='pending'&&<button className="secondary" disabled={busy===row.id} onClick={()=>review(row,'pending')}>Reset</button>}</div></div>
    </article>):<div className="empty-state"><h3>{forms.length?'No forms match the filter':'No forms for this meeting yet'}</h3><p>{forms.length?'Clear the filter to see every form.':'Members fill them in from their Member Panel → Weekly Meeting.'}</p></div>}</section>
  </>;
}

function MemberActions({ data, ranks, can, onDone }: { data: Row; ranks: Row[]; can: (permission: string) => boolean; onDone: () => void }) {
  const m=data.member, activeLoa=data.loas.find((x:Row)=>x.active);
  const [mode,setMode]=useState<''|'promote'|'demote'|'blacklist'|'loa'>(''),[busy,setBusy]=useState(false);
  const [rank,setRank]=useState(''),[reason,setReason]=useState(''),[steam,setSteam]=useState(m.steam_id64||''),[startsAt,setStartsAt]=useState(''),[endsAt,setEndsAt]=useState('');
  const current=m.rank?.position;
  const options=ranks.filter(r=>r.role_id!==m.rank?.role_id&&(current==null||(mode==='promote'?r.position>current:r.position<current)));
  const choose=(next:typeof mode)=>{setMode(mode===next?'':next);setRank('');setReason('')};
  const run=async(label:string,path:string,init:RequestInit,done:string)=>{if(!await confirmAction({title:label,message:`Member: ${m.display_name}${reason?`\nReason: ${reason}`:''}`,confirmLabel:'Confirm',danger:mode==='blacklist'||mode==='demote'||label.startsWith('End')}))return;setBusy(true);try{await api(path,init);notify.success(done);setMode('');setReason('');onDone()}catch(error:any){notify.error(error.message)}finally{setBusy(false)}};
  const submit=(e:React.FormEvent)=>{e.preventDefault();
    if(mode==='promote'||mode==='demote'){const r=ranks.find(x=>x.role_id===rank);return run(`${mode==='promote'?'Elevate':'Demote'} from ${m.rank?.name||'Unranked'} to ${r?.name}?`,`/members/${m.discord_id}/${mode}`,{method:'POST',body:JSON.stringify({new_rank_role_id:rank,reason})},`${mode==='promote'?'Elevation':'Demotion'} queued for Discord verification.`)}
    if(mode==='blacklist')return run(`Blacklist SteamID64 ${steam}?`,'/blacklists',{method:'POST',body:JSON.stringify({steam_id64:steam,in_game_name:m.display_name,reason})},'Blacklist queued for Steam lookup and Discord logging.');
    if(mode==='loa')return run('Create LOA?','/loas',{method:'POST',body:JSON.stringify({member_id:m.discord_id,reason,starts_at:new Date(startsAt).toISOString(),ends_at:new Date(endsAt).toISOString()})},'LOA creation queued. The member role and Discord log will update after bot validation.');
  };
  const endLoa=()=>run(`End the active LOA (until ${date(activeLoa.ends_at)})?`,`/loas/${activeLoa.id}`,{method:'DELETE'},'LOA end queued.');
  return <section className="member-actions"><h3>Staff actions</h3><div className="actions">{([['promote','↑ Elevate','members.rank'],['demote','↓ Demote','members.rank'],['blacklist','⊘ Blacklist','blacklist.manage'],['loa','◷ LOA','loa.manage']] as const).filter(([,,permission])=>can(permission)).map(([key,label])=><button key={key} className={mode===key?'':'secondary'} onClick={()=>choose(key)}>{label}</button>)}</div>
    {mode&&<form className="form" onSubmit={submit}>
      {(mode==='promote'||mode==='demote')&&<label>New rank<Select required value={rank} onChange={setRank} disabled={!options.length} placeholder={options.length?'Select rank':`No rank ${mode==='promote'?'above':'below'} ${m.rank?.name}`} searchPlaceholder="Search ranks…" options={options.map(r=>({value:r.role_id,label:r.name}))}/></label>}
      {mode==='blacklist'&&<label>SteamID64<input required pattern="\d{17}" value={steam} onChange={e=>setSteam(e.target.value)} placeholder="17-digit SteamID64"/></label>}
      {mode==='loa'&&activeLoa&&<p className="member-actions-note">On LOA until {date(activeLoa.ends_at)}. <button type="button" className="danger" disabled={busy} onClick={endLoa}>End LOA now</button></p>}
      {mode==='loa'&&<><label>Start<input required type="datetime-local" value={startsAt} onChange={e=>setStartsAt(e.target.value)}/></label><label>End<input required type="datetime-local" value={endsAt} onChange={e=>setEndsAt(e.target.value)}/></label></>}
      <label>Reason<textarea required minLength={3} value={reason} onChange={e=>setReason(e.target.value)}/></label>
      <button disabled={busy} className={mode==='blacklist'?'danger':''}>{busy?'Submitting…':mode==='promote'?'Confirm elevation':mode==='demote'?'Confirm demotion':mode==='blacklist'?'Add blacklist':'Create LOA'}</button>
    </form>}
  </section>;
}

function ProfileModal({ data, close, can, ranks, onDone }: { data: Row; close: () => void; can: (permission: string) => boolean; ranks: Row[]; onDone: () => void }) {
  const [unlinking,setUnlinking]=useState(false),[unlinkReason,setUnlinkReason]=useState(''),[unlinkBusy,setUnlinkBusy]=useState(false);
  const unlinkSteam=async(e:React.FormEvent)=>{e.preventDefault();setUnlinkBusy(true);try{await api(`/members/${data.member.discord_id}/steam/unlink`,{method:'POST',body:JSON.stringify({reason:unlinkReason})});notify.success('Steam account unlinked. It is logged in the Steam unlink channel.');setUnlinking(false);setUnlinkReason('');onDone()}catch(err:any){notify.error(err.message)}finally{setUnlinkBusy(false)}};
  const m=data.member; return <div className="modal-backdrop" onClick={close}><div className="modal" onClick={e=>e.stopPropagation()}><button className="close" onClick={close}>×</button><div className="profile">{m.avatar_url&&<img src={m.avatar_url}/>}<h2>{m.display_name}</h2><p>@{m.username} · {m.discord_id}</p><dl><dt>Rank</dt><dd>{m.rank?.name||'Unranked'}</dd><dt>Joined</dt><dd>{date(m.joined_at)}</dd><dt>SteamID64</dt><dd>{m.steam_id64?<span className="steam-cell"><a className="steam-link" href={`https://steamcommunity.com/profiles/${m.steam_id64}`} target="_blank" rel="noreferrer">{m.steam_id64}</a>{can('members.rank')&&!unlinking&&<button type="button" className="secondary" onClick={()=>setUnlinking(true)}>Unlink</button>}</span>:'Not linked'}{unlinking&&<form className="unlink-form" onSubmit={unlinkSteam}><textarea required autoFocus minLength={3} maxLength={1000} value={unlinkReason} onChange={e=>setUnlinkReason(e.target.value)} placeholder="Why is this Steam account being unlinked? (logged)"/><div className="row-actions"><button className="danger" disabled={unlinkBusy}>{unlinkBusy?'Unlinking…':'Unlink Steam account'}</button><button type="button" className="secondary" onClick={()=>{setUnlinking(false);setUnlinkReason('')}}>Cancel</button></div></form>}</dd><dt>Discord roles</dt><dd className="role-chips">{m.roles.length?m.roles.map((r:Row)=><span key={r.id} style={{'--role':r.color?`#${r.color.toString(16).padStart(6,'0')}`:'#80848e'} as React.CSSProperties}>{r.name}</span>):'None'}</dd></dl>{['members.rank','blacklist.manage','loa.manage'].some(can)&&<MemberActions key={m.discord_id} data={data} ranks={ranks} can={can} onDone={onDone}/>}<h3>LOA history</h3>{data.loas.map((x:Row,i:number)=><p key={i}>{x.reason} · until {date(x.ends_at)}</p>)}<h3>Blacklist and audit history</h3>{[...data.blacklists,...data.history].map((x:Row,i:number)=><p key={i}>{x.action||x.id} · {x.reason||'—'} · {date(x.at)}</p>)}</div></div></div>;
}

function FormModal({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey)},[close]);
  useEffect(()=>{const previous=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=previous}},[]);
  // Portal to <body>: the page content is animated/transformed, which would trap a fixed overlay inside it.
  return createPortal(<div className="modal-backdrop" onClick={close}><div className="modal form-modal" role="dialog" aria-modal="true" aria-label={title} onClick={e=>e.stopPropagation()}><button className="close" onClick={close} aria-label="Close">×</button><h2>{title}</h2>{children}</div></div>,document.body);
}

function BlacklistPage({ rows, members=[], reload }: { rows:Row[]; members?:Row[]; reload:()=>void }) {
  const [modal,setModal]=useState<'add'|'edit'>(),[steam,setSteam]=useState(''),[name,setName]=useState(''),[reason,setReason]=useState(''),[editing,setEditing]=useState<Row>(),[query,setQuery]=useState('');
  const close=()=>{setModal(undefined);setEditing(undefined);setSteam('');setName('');setReason('')};
  const openAdd=()=>{close();setModal('add')};
  const openEdit=(row:Row)=>{setEditing(row);setReason(row.reason);setModal('edit')};
  const submit=async(e:React.FormEvent)=>{e.preventDefault();if(!await confirmAction({title:`Blacklist SteamID64 ${steam}?`,message:`Reason: ${reason}`,confirmLabel:'Add blacklist',danger:true}))return;try{await api('/blacklists',{method:'POST',body:JSON.stringify({steam_id64:steam,in_game_name:name||null,reason})});close();notify.success('Blacklist queued for Steam lookup and Discord logging.');reload()}catch(error:any){notify.error(error.message)}};
  const edit=async(e:React.FormEvent)=>{e.preventDefault();if(!editing||!await confirmAction({title:`Update reason for ${editing.id}?`,message:'The Discord blacklist embed will be edited.',confirmLabel:'Save reason'}))return;try{await api(`/blacklists/${editing.id}`,{method:'PUT',body:JSON.stringify({reason})});close();notify.success('Reason update queued. The Discord blacklist embed will be edited.');reload()}catch(error:any){notify.error(error.message)}};
  const remove=async(row:Row)=>{if(!await confirmAction({title:`Remove blacklist ${row.id}?`,message:'The Discord embed will be marked removed.',confirmLabel:'Remove',danger:true}))return;try{await api(`/blacklists/${row.id}`,{method:'DELETE'});notify.success('Removal queued.');reload()}catch(error:any){notify.error(error.message)}};
  const [syncing,setSyncing]=useState(false);
  const sync=async()=>{setSyncing(true);try{const {action_id}=await api('/blacklists/sync',{method:'POST'});
    for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,2000));const action=await api(`/actions/${action_id}`);
      if(action.status==='completed'){const r=action.result||{};notify.success(`Blacklist synced from Discord: ${r.found??0} found · ${r.added??0} added · ${r.updated??0} updated · ${r.skipped??0} skipped (no SteamID64 or already listed)`);reload();return}
      if(action.status==='failed'){notify.error(`Sync failed: ${action.error}`);return}}
    notify.info('The bot has not finished yet. Refresh in a moment to see the results.')}catch(error:any){notify.error(error.message)}finally{setSyncing(false)}};
  const matches=(row:Row)=>!query||`${row.id} ${row.steam_id64} ${row.steam?.persona_name||''} ${row.in_game_name||''} ${row.reason}`.toLowerCase().includes(query.toLowerCase());
  const active=rows.filter(r=>r.active&&matches(r)), removed=rows.filter(r=>!r.active&&matches(r)), total=rows.filter(r=>r.active).length;
  const playerCell=(row:Row)=><div className="loa-member">{row.steam?.avatar_url?<img src={row.steam.avatar_url}/>:<i/>}<span><b>{row.steam?.persona_name||row.in_game_name||'Unknown Steam player'}</b><small>{row.id}{row.linked_member?<> · <span className="linked-member" title="Linked their Steam account in the member panel">⛓ {row.linked_member.display_name}{row.linked_member.in_server?'':' (left)'}</span></>:null}</small></span></div>;
  const steamCell=(row:Row)=><a className="steam-link" href={row.steam?.profile_url||`https://steamcommunity.com/profiles/${row.steam_id64}`} target="_blank" rel="noreferrer">{row.steam_id64}</a>;
  return <><Header title="Blacklist" subtitle="Steam-enriched records. Changes update the source Discord blacklist embed and create an audit event."/>
    <section className="loa-current"><div className="section-title"><h2>Blacklisted players</h2><span className="status-pill">{total}</span><input className="table-search" placeholder="Search ID, SteamID64, name, or reason" value={query} onChange={e=>setQuery(e.target.value)}/><button className="secondary" onClick={sync} disabled={syncing} title="Import the blacklist embeds already posted in the Discord blacklist channel">{syncing?'Syncing…':'⟳ Sync from Discord'}</button><button onClick={openAdd}>+ Add blacklist</button></div>
      {active.length?<div className="table-wrap"><table><thead><tr>{['Player','SteamID64','Reason','Added',''].map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{active.map(row=><tr key={row.id}><td>{playerCell(row)}</td><td>{steamCell(row)}</td><td>{row.reason}</td><td>{date(row.created_at)}</td><td><div className="row-actions"><button className="secondary" onClick={()=>openEdit(row)}>Edit reason</button><button className="danger" onClick={()=>remove(row)}>Remove</button></div></td></tr>)}</tbody></table></div>:<div className="empty-state"><h3>{query?'No matching blacklist records':'Nobody is blacklisted'}</h3><p>{query?'Try a different search.':'Players added with /blacklist or + Add blacklist will appear here.'}</p></div>}
    </section>
    {removed.length>0&&<details className="loa-history"><summary>Removed records ({removed.length})</summary><div className="table-wrap"><table><thead><tr>{['Player','SteamID64','Reason','Added'].map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{removed.map(row=><tr key={row.id}><td>{playerCell(row)}</td><td>{steamCell(row)}</td><td>{row.reason}</td><td>{date(row.created_at)}</td></tr>)}</tbody></table></div></details>}
    {modal==='add'&&<FormModal title="Add to blacklist" close={close}><p className="hint">Works for players who are not in the Discord: only the SteamID64 is needed.</p><form className="form modal-form" onSubmit={submit}><label>SteamID64<input required autoFocus pattern="\d{17}" value={steam} onChange={e=>setSteam(e.target.value)} placeholder="17-digit SteamID64"/></label>{(()=>{const owner=members.find(m=>m.steam_id64&&m.steam_id64===steam.trim());return owner?<p className="linked-warning">⛓ This Steam account is linked to Discord member <b>{owner.display_name}</b> (@{owner.username}).</p>:null})()}<label>In-game name<input value={name} onChange={e=>setName(e.target.value)} placeholder="Optional"/></label><label>Reason<textarea required minLength={3} value={reason} onChange={e=>setReason(e.target.value)}/></label><div className="actions"><button className="danger">Add blacklist</button><button type="button" className="secondary" onClick={close}>Cancel</button></div></form></FormModal>}
    {modal==='edit'&&editing&&<FormModal title={`Edit ${editing.id}`} close={close}><p className="hint">{editing.steam?.persona_name||editing.in_game_name||'Unknown Steam player'} · {editing.steam_id64}</p><form className="form modal-form" onSubmit={edit}><label>Reason<textarea required autoFocus minLength={3} value={reason} onChange={e=>setReason(e.target.value)}/></label><div className="actions"><button>Save reason</button><button type="button" className="secondary" onClick={close}>Cancel</button></div></form></FormModal>}
  </>;
}

const localDateTime = (value:any) => value ? new Date(value).toISOString().slice(0,16) : '';
function LOAPage({ rows, members, reload }: { rows:Row[]; members:Row[]; reload:()=>void }) {
  const [open,setOpen]=useState(false),[memberId,setMemberId]=useState(''),[reason,setReason]=useState(''),[startsAt,setStartsAt]=useState(''),[endsAt,setEndsAt]=useState(''),[editing,setEditing]=useState<Row>();
  const close=()=>{setOpen(false);setEditing(undefined);setMemberId('');setReason('');setStartsAt('');setEndsAt('')};
  const openAdd=()=>{close();setOpen(true)};
  const openEdit=(row:Row)=>{setEditing(row);setMemberId(row.member_id);setReason(row.reason);setStartsAt(localDateTime(row.starts_at));setEndsAt(localDateTime(row.ends_at));setOpen(true)};
  const queue=async(e:React.FormEvent)=>{e.preventDefault();const payload={reason,starts_at:new Date(startsAt).toISOString(),ends_at:new Date(endsAt).toISOString()};try{if(editing) await api(`/loas/${editing.id}`,{method:'PUT',body:JSON.stringify(payload)});else await api('/loas',{method:'POST',body:JSON.stringify({...payload,member_id:memberId})});notify.success(`LOA ${editing?'update':'creation'} queued. The member role and Discord log will update after bot validation.`);close();reload()}catch(error:any){notify.error(error.message)}};
  const end=async(row:Row)=>{if(!await confirmAction({title:`End ${row.member?.display_name||row.member_id}'s LOA now?`,message:'The LOA role is removed and the Discord log is updated.',confirmLabel:'End LOA',danger:true}))return;try{await api(`/loas/${row.id}`,{method:'DELETE'});notify.success('LOA end queued.');reload()}catch(error:any){notify.error(error.message)}};
  const now=Date.now(), active=rows.filter(r=>r.active).sort((a,b)=>new Date(a.ends_at).getTime()-new Date(b.ends_at).getTime()), ended=rows.filter(r=>!r.active);
  const remaining=(value:any)=>{const ms=new Date(value).getTime()-now;if(ms<=0)return 'Ending';const h=Math.floor(ms/3600000),d=Math.floor(h/24);return d?`${d}d ${h%24}h`:`${h}h ${Math.floor(ms/60000)%60}m`};
  const memberCell=(row:Row)=><div className="loa-member">{row.member?.avatar_url?<img src={row.member.avatar_url}/>:<i/>}<span><b>{row.member?.display_name||row.member_id}</b><small>{row.reference}{row.member?.steam_id64?` · Steam ${row.member.steam_id64}`:''}</small></span></div>;
  return <><Header title="LOA" subtitle="Create, amend, or end leave records. Each change updates Discord and the audit channel."/>
    <section className="loa-current"><div className="section-title"><h2>Currently on LOA</h2><span className="status-pill">{active.length}</span><button className="push-right" onClick={openAdd}>+ Add LOA</button></div>
      {active.length?<div className="table-wrap"><table><thead><tr>{['Member','From','Until','Remaining','Reason',''].map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{active.map(row=><tr key={row.id}><td>{memberCell(row)}</td><td>{date(row.starts_at)}</td><td>{date(row.ends_at)}</td><td><span className="status-pill">{remaining(row.ends_at)}</span></td><td>{row.reason}</td><td><div className="row-actions"><button className="secondary" onClick={()=>openEdit(row)}>Edit</button><button className="danger" onClick={()=>end(row)}>End</button></div></td></tr>)}</tbody></table></div>:<div className="empty-state"><h3>Nobody is on LOA right now</h3><p>Leave requests from Discord or + Add LOA will appear here.</p></div>}
    </section>
    {ended.length>0&&<details className="loa-history"><summary>LOA history ({ended.length})</summary><div className="table-wrap"><table><thead><tr>{['Member','From','Until','Reason'].map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{ended.map(row=><tr key={row.id}><td>{memberCell(row)}</td><td>{date(row.starts_at)}</td><td>{date(row.ends_at)}</td><td>{row.reason}</td></tr>)}</tbody></table></div></details>}
    {open&&<FormModal title={editing?`Edit LOA · ${editing.member?.display_name||editing.member_id}`:'Add LOA'} close={close}><form className="form modal-form loa-modal-form" onSubmit={queue}>{!editing&&<label className="span-all">Member<Select required autoFocus value={memberId} onChange={setMemberId} placeholder="Select member" searchPlaceholder="Search name, username, or ID…" options={members.map(m=>({value:m.discord_id,label:m.display_name,hint:`@${m.username} · ${m.discord_id}`}))}/></label>}<label>Start<input required type="datetime-local" value={startsAt} onChange={e=>setStartsAt(e.target.value)}/></label><label>End<input required type="datetime-local" value={endsAt} onChange={e=>setEndsAt(e.target.value)}/></label><label className="span-all">Reason<textarea required minLength={3} value={reason} onChange={e=>setReason(e.target.value)}/></label><div className="actions span-all"><button>{editing?'Save LOA changes':'Create LOA'}</button><button type="button" className="secondary" onClick={close}>Cancel</button></div></form></FormModal>}
  </>;
}

function AnnouncementsPage({ members, ranks }: { members: Row[]; ranks: Row[] }) {
  const [rows,setRows]=useState<Row[]>([]),[view,setView]=useState<{mode:'list'}|{mode:'meeting',row?:Row}>({mode:'list'}),[general,setGeneral]=useState<Row>();
  const load=()=>api('/admin/announcements').then(setRows).catch(()=>{}); useEffect(()=>{load()},[]);
  const target=useDiscordTarget('po_post_to_general');
  const saveGeneral=async(e:React.FormEvent)=>{e.preventDefault();if(!general)return;try{const result=await api(general.id?`/announcements/${general.id}`:'/announcements',{method:general.id?'PATCH':'POST',body:JSON.stringify({title:general.title,body:general.body,published:true,kind:'general',...target.payload})});notify.success(general.id?'Announcement saved.':'Announcement published.');reportDiscord(result?.discord);setGeneral(undefined);load()}catch(error:any){notify.error(error.message)}};
  const remove=async(row:Row)=>{if(await confirmAction({title:`Delete "${row.title}"?`,message:'This cannot be undone.',confirmLabel:'Delete',danger:true})){try{await api(`/announcements/${row.id}`,{method:'DELETE'});notify.success('Announcement deleted.');load()}catch(error:any){notify.error(error.message)}}};
  const edit=(row:Row)=>row.kind==='meeting'?setView({mode:'meeting',row}):setGeneral(row);
  if(view.mode==='meeting') return <><Header title={view.row?'Edit meeting notes':'Meeting notes'} subtitle="Pre-filled with this week's promotions, demotions, kicks, and giveaway winners. Adjust anything before publishing."/><MeetingEditor initial={view.row} members={members} ranks={ranks} onClose={()=>setView({mode:'list'})} onSaved={()=>{setView({mode:'list'});load()}}/></>;
  return <><Header title="Announcements" subtitle="Publish announcements and prepare weekly meeting notes."/>
    <div className="announcement-actions"><button onClick={()=>setView({mode:'meeting'})}>+ Meeting notes</button><button className="secondary" onClick={()=>setGeneral({title:'',body:''})}>+ Announcement</button></div>
    <section className="manage-list">{rows.length?rows.map(r=><article className="manage-card announcement-card" key={r.id}><div><div><b>{r.title}</b><small><span className="status-pill">{r.kind==='meeting'?'Meeting notes':'Announcement'}</span> {r.published?`Published ${date(r.published_at)}`:'Draft'}{r.posted_to?.length?` · Discord: ${r.posted_to.map((p:Row)=>p.name).join(', ')}`:''}</small></div></div><pre className="announcement-body">{r.kind==='meeting'&&r.details?meetingText(r.title,{...emptyMeeting(),...r.details}):r.body}</pre><div className="actions"><button className="secondary" onClick={()=>edit(r)}>Edit</button>{r.kind==='meeting'&&<button className="secondary" onClick={()=>navigator.clipboard.writeText(r.body).then(()=>notify.success('Copied with @mentions. Paste it in Discord.'),()=>notify.error('Could not copy to the clipboard.'))}>Copy for Discord</button>}<button className="danger" onClick={()=>remove(r)}>Delete</button></div></article>):<div className="empty-state"><h3>No announcements yet</h3><p>Start with this week's meeting notes: they are pre-filled from the bot's activity.</p></div>}</section>
    {general&&<FormModal title={general.id?'Edit announcement':'New announcement'} close={()=>setGeneral(undefined)}><form className="form modal-form" onSubmit={saveGeneral}><label>Title<input required autoFocus minLength={3} value={general.title} onChange={e=>setGeneral({...general,title:e.target.value})}/></label><label>Content<textarea required minLength={3} value={general.body} onChange={e=>setGeneral({...general,body:e.target.value})}/></label><DiscordTarget target={target}/><div className="actions"><button>{general.id?'Save announcement':'Publish announcement'}{target.postTo?' + post':''}</button><button type="button" className="secondary" onClick={()=>setGeneral(undefined)}>Cancel</button></div></form></FormModal>}
  </>;
}

function BaseInfoPage() {
  const [data,setData]=useState<Row>(),[error,setError]=useState(''),[editing,setEditing]=useState(false),[form,setForm]=useState<Row>({party_name:'',party_password:'',base_location:'',reason:''});
  const load=()=>api('/base-info').then((value:Row)=>{setData(value);if(value.info)setForm((old:Row)=>({...old,party_name:value.info.party_name||'',party_password:value.info.party_password||'',base_location:value.info.base_location||''}))}).catch((e:any)=>setError(e.message)); useEffect(()=>{load();const timer=window.setInterval(()=>{if(document.visibilityState==='visible')load()},15000);return()=>window.clearInterval(timer)},[]); const info=data?.info, events=data?.events||[];
  const save=async(e:React.FormEvent)=>{e.preventDefault();try{await api('/base-info',{method:'PUT',body:JSON.stringify(form)});setEditing(false);notify.success('Base embed update queued for the bot.');load();window.setTimeout(load,7000)}catch(err:any){notify.error(err.message)}};
  return <><Header title="Base information" subtitle="Current Discord base embed, command history, and delivery diagnostics."/>{error&&<p className="error-text">{error}</p>}{info?<div className="base-card"><div className="base-card-head"><span className="eyebrow">CURRENT EMBED</span><span className="status-pill">{info.message_id?'MESSAGE LINKED':'NOT POSTED'}</span></div><h3>{info.party_name}</h3><div className="base-values"><article><small>Party password</small><b>{info.party_password}</b></article><article><small>Base location</small><b>{info.base_location}</b></article><article><small>Last updated by</small><b>{info.updated_by||'Phoenix Order Bot'}</b></article><article><small>Last update</small><b>{info.updated_at||'Unknown'}</b></article></div><div className="debug-row"><span>Channel ID <code>{info.channel_id||'Not recorded'}</code></span><span>Message ID <code>{info.message_id||'Not recorded'}</code></span></div><button className="secondary" onClick={()=>setEditing(!editing)}>{editing?'Close editor':'Edit base information'}</button>{editing&&<form className="form compact" onSubmit={save}><input required value={form.party_name} onChange={e=>setForm({...form,party_name:e.target.value})} placeholder="Party name"/><input required value={form.party_password} onChange={e=>setForm({...form,party_password:e.target.value})} placeholder="Party password"/><input required value={form.base_location} onChange={e=>setForm({...form,base_location:e.target.value})} placeholder="Base location"/><textarea required minLength={3} value={form.reason} onChange={e=>setForm({...form,reason:e.target.value})} placeholder="Reason for this change"/><button>Queue Discord update</button></form>}</div>:!error&&<div className="empty-state"><h3>Waiting for bot sync</h3><p>Run <code>/base</code> or <code>/updatebase</code> once after deploying this update. The bot will record the current embed and command details here.</p></div>}<section className="base-history"><h2>Command history and diagnostics</h2>{events.length?events.map((event:Row)=><article className="base-event" key={event.id}><header><b>{event.command||'Base command'}</b><span className={`status-pill ${event.operation==='failed'?'error':''}`}>{event.operation||'recorded'}</span><time>{date(event.at)}</time></header><p>Used by <strong>{event.actor?.display_name||event.actor?.username||'Discord member'}</strong> · ID <code>{event.actor_id||'unknown'}</code></p>{event.old&&<details><summary>Previous values</summary><pre>{JSON.stringify(event.old,null,2)}</pre></details>}<details><summary>Embed and delivery details</summary><pre>{JSON.stringify({info:event.new,diagnostics:event.diagnostics},null,2)}</pre></details>{event.diagnostics?.error&&<p className="error-text">{event.diagnostics.error}</p>}</article>):<p>No base command history recorded yet.</p>}</section></>;
}

const shareWheel=async(title:string,names:string[])=>`${location.origin}/wheel/${(await api('/wheels',{method:'POST',body:JSON.stringify({title,names})})).id}`;

function GiveawayPage({ wheelId }: { wheelId?: string }) {
  const [wheels,setWheels]=useState<Row[]>([]),[current,setCurrent]=useState<Row>({id:'new',title:'Giveaway wheel',names:[]});
  const load=()=>api('/wheels').then(setWheels).catch(()=>{}); useEffect(()=>{load()},[]);
  useEffect(()=>{if(wheelId)api(`/wheels/${wheelId}`).then(setCurrent).catch((e:any)=>{notify.error(e.message);navigate(`${CC}/giveaway`,{replace:true})})},[wheelId]);
  const open=(id:string)=>navigate(`${CC}/giveaway/${id}`);
  // Winners feed the weekly meeting notes. Unsaved wheels (voice / typed) are saved on their first win.
  const savedId=React.useRef<string>();
  useEffect(()=>{savedId.current=/^(new|voice-)/.test(current.id)?undefined:current.id},[current.id]);
  const recordWinner=async(winner:string,title:string,names:string[])=>{try{if(savedId.current)await api(`/wheels/${savedId.current}/winners`,{method:'POST',body:JSON.stringify({name:winner})});else{const saved=await api('/wheels',{method:'POST',body:JSON.stringify({title,names,winners:[winner]})});savedId.current=saved.id}load()}catch(e:any){notify.error(`Winner not saved: ${e.message}`)}};
  const [voice,setVoice]=useState<Row>({channels:[]}),[channelId,setChannelId]=useState('');
  const loadVoice=()=>api('/voice-channels').then((value:Row)=>{setVoice(value);setChannelId(old=>old||(value.channels.find((c:Row)=>/gang\s*meeting/i.test(c.name))||value.channels[0])?.id||'')}).catch(()=>{});
  useEffect(()=>{loadVoice()},[]);
  const channel=voice.channels.find((c:Row)=>c.id===channelId);
  const fromVoice=async()=>{const fresh=await api('/voice-channels');setVoice(fresh);const live=fresh.channels.find((c:Row)=>c.id===channelId);if(!live)return notify.error('Voice channel not found.');if(!live.members.length)return notify.info(`Nobody is in ${live.name} right now.`);setCurrent({id:`voice-${live.id}-${Date.now()}`,title:`Voice: ${live.name}`,names:live.members.map((m:Row)=>m.name)})};
  return <><Header title="Giveaway" subtitle="Spin a wheel of names. Wheels created with /spin in Discord appear here."/><div className="voice-picker"><label>Names from a voice channel<Select value={channelId} onChange={setChannelId} onOpen={loadVoice} placeholder="No voice channels synced yet" searchPlaceholder="Search voice channels…" options={voice.channels.map((c:Row)=>({value:c.id,label:c.name,hint:`${c.members.length} in voice`}))}/></label><button onClick={fromVoice} disabled={!channelId}>Load {channel?channel.members.length:0} names</button>{voice.updated_at&&<small>Updated {date(voice.updated_at)}</small>}</div><WheelOfNames key={current.id} initialNames={current.names} initialTitle={current.title} onWinner={recordWinner} onShare={async(title,names)=>{const link=await shareWheel(title,names);load();return link}}/><section className="wheel-recent"><h2>Recent wheels</h2>{wheels.length?<div className="activity">{wheels.map(w=><article key={w.id}><b>{w.title}</b><span>{w.count} names · {w.source==='discord'?'From /spin':'Saved on website'}{w.winners?.length?` · Winner${w.winners.length>1?'s':''}: ${w.winners.map((x:Row)=>x.name).join(', ')}`:''}</span><small>{date(w.created_at)} · <button className="secondary" onClick={()=>open(w.id)}>Load</button> <a href={`/wheel/${w.id}`} target="_blank" rel="noreferrer">Open</a></small></article>)}</div>:<p>No wheels yet. Use <code>/spin</code> in Discord or share a wheel from here.</p>}</section></>;
}

function WheelPage({ id }: { id?: string }) {
  const [wheel,setWheel]=useState<Row|undefined>(id?undefined:{id:'new',title:'Giveaway wheel',names:[]}),[error,setError]=useState('');
  useEffect(()=>{if(id)api(`/wheels/${id}`).then(setWheel).catch((e:any)=>setError(e.message))},[id]);
  return <main className="wheel-page"><nav><a className="brand" href="/">PHOENIX <i>ORDER</i></a><div className="links"><a href="/">Home</a></div></nav>{error?<section><h2>Wheel not found</h2><p>{error}</p></section>:wheel?<WheelOfNames initialNames={wheel.names} initialTitle={wheel.title}/>:<p>Loading wheel…</p>}</main>;
}

const AUDIT_ACTION_MAP: Record<string, { label: string; icon: string; category: string; color?: string }> = {
  staff_login: { label: 'Staff Login', icon: '🔑', category: 'auth', color: '#ffb34b' },
  member_login: { label: 'Member Login', icon: '👤', category: 'auth', color: '#68b5ff' },
  promote: { label: 'Rank Elevation', icon: '↑', category: 'rank', color: '#4ade80' },
  demote: { label: 'Rank Demotion', icon: '↓', category: 'rank', color: '#f87171' },
  member_kicked: { label: 'Member Kicked', icon: '⊘', category: 'roster', color: '#ef4444' },
  member_left: { label: 'Member Left Guild', icon: '🚪', category: 'roster', color: '#94a3b8' },
  blacklist_added: { label: 'Blacklist Added', icon: '⊘', category: 'blacklist', color: '#f43f5e' },
  blacklist_updated: { label: 'Blacklist Reason Edited', icon: '✎', category: 'blacklist', color: '#fbbf24' },
  blacklist_removed: { label: 'Blacklist Removed', icon: '↺', category: 'blacklist', color: '#2dd4bf' },
  loa_started: { label: 'LOA Started', icon: '◷', category: 'loa', color: '#34d399' },
  loa_updated: { label: 'LOA Updated', icon: '✎', category: 'loa', color: '#fb923c' },
  loa_ended: { label: 'LOA Ended', icon: '✓', category: 'loa', color: '#60a5fa' },
  member_loa_request: { label: 'Self-Submitted LOA', icon: '📩', category: 'loa', color: '#a78bfa' },
  rank_configured: { label: 'Rank Hierarchy Configured', icon: '◆', category: 'rank', color: '#c084fc' },
  base_command: { label: 'Base Info Checked', icon: '⌂', category: 'base', color: '#f97316' },
  base_updated: { label: 'Base Embed Updated', icon: '⌂', category: 'base', color: '#f59e0b' },
  announcement_created: { label: 'Announcement Published', icon: '◉', category: 'announce', color: '#e879f9' },
  announcement_deleted: { label: 'Announcement Deleted', icon: '✕', category: 'announce', color: '#f87171' },
  role_change: { label: 'Discord Roles Changed', icon: '◇', category: 'roster', color: '#818cf8' },
  purge: { label: 'Channel Purge', icon: '🧹', category: 'admin', color: '#fb7185' },
};

function formatAuditSummary(action: string, oldVal: any, newVal: any) {
  if (action === 'promote' || action === 'demote') {
    const from = oldVal?.name || oldVal?.rank_name || (oldVal?.position != null ? `Position ${oldVal.position}` : 'Unranked');
    const to = newVal?.name || newVal?.rank_name || (newVal?.position != null ? `Position ${newVal.position}` : 'Unranked');
    return `Rank change: ${from} → ${to}`;
  }
  if (action === 'loa_started' || action === 'loa_updated' || action === 'member_loa_request') {
    const start = newVal?.starts_at ? new Date(newVal.starts_at).toLocaleDateString() : 'Now';
    const end = newVal?.ends_at ? new Date(newVal.ends_at).toLocaleDateString() : '—';
    return `Leave timeframe: ${start} to ${end}`;
  }
  if (action === 'blacklist_added') {
    return `SteamID64: ${newVal?.steam_id64 || '—'}${newVal?.in_game_name ? ` · In-game: ${newVal.in_game_name}` : ''}`;
  }
  if (action === 'rank_configured') {
    return `Role ID: ${newVal?.role_id || newVal?.discord_role_id} · Position: ${newVal?.position} · Staff Access: ${newVal?.staff_access ? 'Yes' : 'No'}`;
  }
  if (action === 'staff_login' || action === 'member_login') {
    return `Logged in via Discord OAuth${newVal?.rank ? ` · Current Rank: ${newVal.rank}` : ''}`;
  }
  if (action === 'base_updated' || action === 'base_command') {
    const info = newVal?.info || newVal;
    return info?.party_name ? `Party: "${info.party_name}" · Location: ${info.base_location || '—'}` : 'Base embed synced with Discord';
  }
  if (newVal && typeof newVal === 'object') {
    const entries = Object.entries(newVal).filter(([k, v]) => k !== 'diagnostics' && typeof v !== 'object' && v !== null);
    if (entries.length) {
      return entries.map(([k, v]) => `${pretty(k)}: ${v}`).join(' · ');
    }
  }
  return null;
}

function AuditLogsPage({ rows }: { rows: Row[] }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');

  const filtered = useMemo(() => {
    return rows.filter(r => {
      const meta = AUDIT_ACTION_MAP[r.action] || { label: pretty(r.action), category: 'other' };
      if (category !== 'all' && meta.category !== category) return false;
      if (status !== 'all' && r.discord_status !== status) return false;
      if (!query) return true;
      const q = query.toLowerCase();
      const text = `${r.id} ${r.action} ${meta.label} ${r.reason || ''} ${r.actor?.display_name || ''} ${r.actor?.username || ''} ${r.actor_id || ''} ${r.target?.display_name || ''} ${r.target?.username || ''} ${r.target_id || ''}`;
      return text.toLowerCase().includes(q);
    });
  }, [rows, query, category, status]);

  const deliveredCount = rows.filter(r => r.discord_status === 'delivered' || !r.discord_status).length;
  const pendingCount = rows.filter(r => r.discord_status === 'pending' || r.discord_status === 'sending').length;
  const failedCount = rows.filter(r => r.discord_status === 'failed').length;

  return (
    <>
      <Header title="Audit log" subtitle="Real-time chronological records of staff actions, rank adjustments, Discord sync, and system events." />
      <div className="stats audit-stats">
        <article><strong>{rows.length}</strong><span>Total Events</span></article>
        <article><strong>{deliveredCount}</strong><span>Discord Delivered</span></article>
        <article><strong>{pendingCount}</strong><span>Queue Pending</span></article>
        <article><strong>{failedCount}</strong><span>Failed Retries</span></article>
      </div>
      <div className="filters">
        <input placeholder="Search ID, action, actor, target, or reason…" value={query} onChange={e => setQuery(e.target.value)} />
        <Select value={category} onChange={setCategory} options={[
          { value: 'all', label: 'All Categories' },
          { value: 'rank', label: 'Ranks & Elevations' },
          { value: 'loa', label: 'Leaves of Absence' },
          { value: 'blacklist', label: 'Blacklist' },
          { value: 'roster', label: 'Members & Roster' },
          { value: 'base', label: 'Base Information' },
          { value: 'auth', label: 'Logins & Auth' },
          { value: 'announce', label: 'Announcements' },
        ]} />
        <Select value={status} onChange={setStatus} options={[
          { value: 'all', label: 'All Delivery Statuses' },
          { value: 'delivered', label: 'Delivered' },
          { value: 'pending', label: 'Pending' },
          { value: 'failed', label: 'Failed' },
        ]} />
      </div>
      <section className="audit-stack">
        {filtered.length ? (
          filtered.map(row => {
            const meta = AUDIT_ACTION_MAP[row.action] || { label: pretty(row.action), icon: '≡', category: 'other' };
            const summary = formatAuditSummary(row.action, row.old, row.new);
            const hasTechnical = row.old || row.new || row.discord_error;
            return (
              <article className="audit-card" key={row.id}>
                <div className="audit-card-head">
                  <div className="audit-action-badge" style={{ color: meta.color }}>
                    <span className="audit-icon">{meta.icon}</span>
                    <b>{meta.label}</b>
                  </div>
                  <span className="muted-id">{row.id}</span>
                  <time>{date(row.at)}</time>
                  <span className={`status-pill ${row.discord_status === 'failed' ? 'error' : ''}`}>
                    {row.discord_status ? pretty(row.discord_status) : 'Recorded'}
                  </span>
                </div>
                <div className="audit-entities">
                  <div className="audit-entity">
                    <small>Initiated by</small>
                    <div className="audit-person">
                      {row.actor?.avatar_url ? <img src={row.actor.avatar_url} alt="" /> : <i className="avatar-placeholder" />}
                      <div>
                        <b>{row.actor?.display_name || (row.actor_id ? `Discord ID ${row.actor_id}` : 'System Automated')}</b>
                        {row.actor?.username && <small>@{row.actor.username}</small>}
                      </div>
                    </div>
                  </div>
                  {row.target_id && (
                    <div className="audit-entity">
                      <small>Affected member</small>
                      <div className="audit-person">
                        {row.target?.avatar_url ? <img src={row.target.avatar_url} alt="" /> : <i className="avatar-placeholder" />}
                        <div>
                          <b>{row.target?.display_name || `Discord ID ${row.target_id}`}</b>
                          {row.target?.username && <small>@{row.target.username}</small>}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                {row.reason && (
                  <div className="audit-reason">
                    <small>Reason</small>
                    <p>“{row.reason}”</p>
                  </div>
                )}
                {summary && (
                  <div className="audit-summary-box">
                    <span>{summary}</span>
                  </div>
                )}
                {hasTechnical && (
                  <details className="audit-technical">
                    <summary>Technical data & diagnostics</summary>
                    <pre>{JSON.stringify({ old: row.old, new: row.new, error: row.discord_error }, null, 2)}</pre>
                  </details>
                )}
              </article>
            );
          })
        ) : (
          <div className="empty-state">
            <h3>No audit records match your filters</h3>
            <p>Try clearing your search query or selecting a different category.</p>
          </div>
        )}
      </section>
    </>
  );
}

const PERMISSION_DESCRIPTIONS: Record<string, string> = {
  admin: 'Full administrator access to the Command Center, rank configuration, and Discord roles.',
  'members.read': 'View active Discord roster, individual profiles, Steam IDs, and member history.',
  'members.rank': 'Elevate and demote member positions in the Phoenix Order hierarchy.',
  'blacklist.manage': 'Add, edit, remove, and sync Steam-enriched blacklist records.',
  'loa.read': 'View active and past leaves of absence for all members.',
  'loa.manage': 'Approve, create, amend, or terminate member leave of absence records.',
  'audit.read': 'Access the real-time operational audit log and delivery history.',
  'meetings.manage': 'Read and approve the weekly meeting forms members submit.',
};

function SettingsPage({ me, stats, reload }: { me?: Row; stats?: Row; reload: () => void }) {
  const [autoSync, setAutoSync] = useState(() => localStorage.getItem('po_autosync') !== 'false');
  const [glowEffect, setGlowEffect] = useState(() => localStorage.getItem('po_glow') !== 'false');
  const [compactMode, setCompactMode] = useState(() => localStorage.getItem('po_compact') === 'true');
  const [loggingOut, setLoggingOut] = useState(false);

  const toggleAutoSync = (val: boolean) => {
    setAutoSync(val);
    localStorage.setItem('po_autosync', String(val));
    notify.info(val ? 'Automatic 15s refresh enabled.' : 'Automatic background refresh paused.');
  };

  const toggleGlow = (val: boolean) => {
    setGlowEffect(val);
    localStorage.setItem('po_glow', String(val));
    document.body.classList.toggle('no-glow', !val);
  };

  const toggleCompact = (val: boolean) => {
    setCompactMode(val);
    localStorage.setItem('po_compact', String(val));
    document.body.classList.toggle('compact-view', val);
  };

  const logout = async () => {
    if (!await confirmAction({ title: 'Sign out of Command Center?', message: 'Your session will be closed and you will be returned to the public site.', confirmLabel: 'Sign out', danger: true })) return;
    setLoggingOut(true);
    try {
      await api('/auth/logout', { method: 'POST' });
      location.href = '/';
    } catch {
      location.href = '/';
    }
  };

  const myPermissions = new Set(me?.permissions || []);
  const isAdmin = myPermissions.has('admin');
  const [modal, setModal] = useState<'permissions' | 'preferences'>();
  const grantedCount = Object.keys(PERMISSION_DESCRIPTIONS).filter(perm => isAdmin || myPermissions.has(perm) || (perm === 'loa.read' && myPermissions.has('loa.manage'))).length;

  return (
    <>
      <Header title="Settings & Staff Operations" subtitle="Personal session details, rank permissions, interface preferences, and system diagnostics." />
      <div className="settings-grid">
        <section className="base-card settings-card">
          <div className="base-card-head">
            <span className="eyebrow">STAFF PROFILE</span>
            <span className="settings-head-tools">
              <span className="status-pill">{me?.rank?.name || 'Staff Member'}</span>
              <button type="button" className="icon-button" onClick={() => setModal('preferences')} aria-label="Interface preferences" title="Interface preferences"><LuSettings /></button>
            </span>
          </div>
          <div className="settings-profile">
            {me?.avatar_url ? <img src={me.avatar_url} alt="" /> : <div className="avatar-placeholder">PO</div>}
            <div>
              <h3>{me?.display_name || 'Staff Member'}</h3>
              <p>@{me?.username || 'user'} · Discord ID <code>{me?.discord_id}</code></p>
              {me?.steam_id64 && <small>SteamID64: <code>{me.steam_id64}</code></small>}
            </div>
          </div>
          <div className="base-values">
            <article><small>Assigned Rank</small><b>{me?.rank?.name || 'Staff'}</b></article>
            <article><small>Hierarchy Position</small><b>Level {me?.rank_position ?? me?.rank?.position ?? '—'}</b></article>
            <article><small>Staff Clearance</small><b>{isAdmin ? 'Administrator (Full)' : `${grantedCount} of ${Object.keys(PERMISSION_DESCRIPTIONS).length} permissions`}</b></article>
            <article><small>Joined Order</small><b>{date(me?.joined_at)}</b></article>
          </div>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setModal('permissions')}><LuShieldCheck /> Clearance & permissions</button>
            <a className="button secondary" href="/member">Open Member Panel →</a>
            <button className="danger" onClick={logout} disabled={loggingOut}>{loggingOut ? 'Signing out…' : 'Sign out'}</button>
          </div>
        </section>

        <section className="base-card settings-card">
          <div className="base-card-head">
            <span className="eyebrow">SYSTEM & SYNCHRONIZATION</span>
            <span className="status-pill">ONLINE</span>
          </div>
          <div className="settings-stats-grid">
            <article><small>API Gateway</small><b>Live & Connected</b></article>
            <article><small>Discord Bot Sync</small><b>Synchronized</b></article>
            <article><small>Database Engine</small><b>PostgreSQL Active</b></article>
            <article><small>Active Members</small><b>{stats?.members ?? '—'}</b></article>
            <article><small>Active LOAs</small><b>{stats?.active_loas ?? '—'}</b></article>
            <article><small>Blacklist Entries</small><b>{stats?.active_blacklists ?? '—'}</b></article>
          </div>
          <div className="actions">
            <button className="secondary" onClick={reload}>⟳ Force System Refresh</button>
          </div>
        </section>

        {isAdmin && <ChannelsCard />}
      </div>
      {modal === 'permissions' && <FormModal title="Clearance & permissions" close={() => setModal(undefined)}>
        <p className="hint">{isAdmin ? 'Your rank has full administrator access.' : `Your rank grants ${grantedCount} of ${Object.keys(PERMISSION_DESCRIPTIONS).length} permissions.`} Permissions come from your Discord rank and are managed on the Ranks page.</p>
          <div className="settings-perms">
            {Object.entries(PERMISSION_DESCRIPTIONS).map(([perm, description]) => {
              const has = isAdmin || myPermissions.has(perm) || (perm === 'loa.read' && myPermissions.has('loa.manage'));
              return (
                <article key={perm} className={`settings-perm-item ${has ? 'granted' : 'locked'}`}>
                  <div className="perm-item-head">
                    <span className="status-dot" />
                    <code>{perm}</code>
                    <span className="status-pill">{has ? 'Granted' : 'Locked'}</span>
                  </div>
                  <p>{description}</p>
                </article>
              );
            })}
          </div>
      </FormModal>}
      {modal === 'preferences' && <FormModal title="Interface preferences" close={() => setModal(undefined)}>
        <p className="hint">Saved in this browser only.</p>
          <div className="settings-toggles">
            <label className="check">
              <input type="checkbox" checked={autoSync} onChange={e => toggleAutoSync(e.target.checked)} />
              <div>
                <b>Live 15-second background auto-sync</b>
                <small>Automatically synchronizes operational records while this tab is active.</small>
              </div>
            </label>
            <label className="check">
              <input type="checkbox" checked={glowEffect} onChange={e => toggleGlow(e.target.checked)} />
              <div>
                <b>Phoenix ambient ember glow</b>
                <small>Renders animated background glow and ember breathing effects.</small>
              </div>
            </label>
            <label className="check">
              <input type="checkbox" checked={compactMode} onChange={e => toggleCompact(e.target.checked)} />
              <div>
                <b>High-density compact layout</b>
                <small>Condenses spacing on tables and roster views for larger screens.</small>
              </div>
            </label>
          </div>
      </FormModal>}
    </>
  );
}

const TICKET_CATEGORIES: Record<string, { label: string; icon: string }> = {
  report_player: { label: 'Report Player', icon: '🚨' },
  report_officer: { label: 'Report Officer', icon: '🛡️' },
  anonymous: { label: 'Anonymous Feedback', icon: '🕵️' },
  general_ticket: { label: 'General Support', icon: '💬' },
  suggestion: { label: 'Suggestion', icon: '💡' },
  custom_request: { label: 'Custom Request', icon: '📋' },
};

function TicketsPage({ rows, canAdmin, reload }: { rows: Row[]; canAdmin: boolean; reload: () => void }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [replyText, setReplyText] = useState<Record<number, string>>({});
  const [notesText, setNotesText] = useState<Record<number, string>>({});
  const [editingNotes, setEditingNotes] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const filtered = useMemo(() => {
    if (!Array.isArray(rows)) return [];
    return rows.filter(t => {
      if (category !== 'all' && t.category !== category) return false;
      if (status !== 'all' && t.status !== status) return false;
      if (!query) return true;
      const q = query.toLowerCase();
      const text = `${t.id} ${t.title} ${t.description} ${t.target_name || ''} ${t.target_id || ''} ${t.author?.display_name || ''} ${t.author?.username || ''} ${t.author_id || ''}`;
      return text.toLowerCase().includes(q);
    });
  }, [rows, query, category, status]);

  const sendStaffReply = async (ticketId: number) => {
    const text = (replyText[ticketId] || '').trim();
    if (!text) return;
    setBusy(ticketId);
    try {
      await api(`/admin/tickets/${ticketId}/reply`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      notify.success('Staff reply posted.');
      setReplyText(prev => ({ ...prev, [ticketId]: '' }));
      reload();
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  const updateStatus = async (ticketId: number, nextStatus: string, notes?: string) => {
    setBusy(ticketId);
    try {
      await api(`/admin/tickets/${ticketId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, staff_notes: notes !== undefined ? notes : null }),
      });
      notify.success(`Ticket #${ticketId} marked ${pretty(nextStatus)}.`);
      setEditingNotes(null);
      reload();
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  const deleteTicket = async (ticketId: number) => {
    if (!await confirmAction({ title: `Delete ticket #${ticketId}?`, message: 'This record will be permanently deleted.', confirmLabel: 'Delete ticket', danger: true })) return;
    setBusy(ticketId);
    try {
      await api(`/admin/tickets/${ticketId}`, { method: 'DELETE' });
      notify.success('Ticket deleted.');
      reload();
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  const openCount = rows.filter(r => r.status === 'open' || r.status === 'in_progress').length;
  const reportCount = rows.filter(r => r.category === 'report_player' || r.category === 'report_officer').length;
  const anonCount = rows.filter(r => r.is_anonymous).length;

  return (
    <>
      <Header title="Forms & Tickets" subtitle="Manage player reports, officer misconduct inquiries, and member support tickets." />
      <div className="stats audit-stats">
        <article><strong>{rows.length}</strong><span>Total Forms</span></article>
        <article><strong>{openCount}</strong><span>Open / In Review</span></article>
        <article><strong>{reportCount}</strong><span>Reports</span></article>
        <article><strong>{anonCount}</strong><span>Anonymous</span></article>
      </div>

      <div className="filters">
        <input placeholder="Search title, member, reported target, ID…" value={query} onChange={e => setQuery(e.target.value)} />
        <Select value={category} onChange={setCategory} options={[
          { value: 'all', label: 'All Categories' },
          { value: 'report_player', label: 'Report Player' },
          { value: 'report_officer', label: 'Report Officer' },
          { value: 'anonymous', label: 'Anonymous Feedback' },
          { value: 'general_ticket', label: 'General Support' },
          { value: 'suggestion', label: 'Suggestions' },
          { value: 'custom_request', label: 'Custom Requests' },
        ]} />
        <Select value={status} onChange={setStatus} options={[
          { value: 'all', label: 'All Statuses' },
          { value: 'open', label: 'Open' },
          { value: 'in_progress', label: 'In Progress' },
          { value: 'resolved', label: 'Resolved' },
          { value: 'closed', label: 'Closed' },
        ]} />
      </div>

      <section className="audit-stack">
        {filtered.length ? (
          filtered.map(t => {
            const cat = TICKET_CATEGORIES[t.category] || { label: pretty(t.category), icon: '✉' };
            const msgs = t.messages || [];
            return (
              <article className="manage-card ticket-card admin-ticket-card" key={t.id}>
                <div className="ticket-card-head">
                  <div className="ticket-title-row">
                    <span className="cat-badge">{cat.icon} {cat.label}</span>
                    <b>#{t.id} · {t.title}</b>
                    <span className={`status-pill ${t.status === 'resolved' ? '' : t.status === 'closed' ? 'error' : ''}`}>
                      {pretty(t.status)}
                    </span>
                  </div>
                  <time>{date(t.created_at)}</time>
                </div>

                <div className="audit-entities">
                  <div className="audit-entity">
                    <small>Submitted By</small>
                    <div className="audit-person">
                      {t.is_anonymous ? (
                        <>
                          <div className="avatar-placeholder">🕵️</div>
                          <div><b>Anonymous Submitter</b><small>Identity confidential</small></div>
                        </>
                      ) : t.author?.avatar_url ? (
                        <>
                          <img src={t.author.avatar_url} alt="" />
                          <div><b>{t.author.display_name}</b><small>@{t.author.username} · {t.author_id}</small></div>
                        </>
                      ) : (
                        <>
                          <div className="avatar-placeholder">PO</div>
                          <div><b>{t.author?.display_name || `ID ${t.author_id}`}</b><small>@{t.author?.username || 'user'}</small></div>
                        </>
                      )}
                    </div>
                  </div>

                  {(t.target_name || t.target_id) && (
                    <div className="audit-entity">
                      <small>Reported Target</small>
                      <div className="audit-person">
                        <div className="avatar-placeholder">🎯</div>
                        <div><b>{t.target_name || '—'}</b><small>{t.target_id ? `ID: ${t.target_id}` : 'No ID provided'}</small></div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="ticket-body-box">
                  <small>Report / Ticket Description:</small>
                  <p>{t.description}</p>
                </div>

                {t.staff_notes && (
                  <div className="ticket-staff-notes">
                    <b>Staff Resolution Notes:</b>
                    <p>{t.staff_notes}</p>
                  </div>
                )}

                {msgs.length > 0 && (
                  <div className="ticket-messages">
                    <small className="thread-title">Conversation Thread ({msgs.length})</small>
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

                <div className="ticket-reply-box">
                  <input
                    placeholder="Type official staff reply to member…"
                    value={replyText[t.id] || ''}
                    onChange={e => setReplyText({ ...replyText, [t.id]: e.target.value })}
                    onKeyDown={e => { if (e.key === 'Enter') sendStaffReply(t.id); }}
                  />
                  <button
                    type="button"
                    disabled={busy === t.id || !(replyText[t.id] || '').trim()}
                    onClick={() => sendStaffReply(t.id)}
                  >
                    {busy === t.id ? 'Sending…' : 'Send Reply'}
                  </button>
                </div>

                {editingNotes === t.id && (
                  <div className="ticket-notes-editor">
                    <textarea
                      placeholder="Add staff resolution notes…"
                      value={notesText[t.id] ?? t.staff_notes ?? ''}
                      onChange={e => setNotesText({ ...notesText, [t.id]: e.target.value })}
                    />
                    <div className="actions">
                      <button onClick={() => updateStatus(t.id, t.status, notesText[t.id] || '')}>Save Notes</button>
                      <button type="button" className="secondary" onClick={() => setEditingNotes(null)}>Cancel</button>
                    </div>
                  </div>
                )}

                <div className="actions ticket-actions">
                  {t.status !== 'in_progress' && t.status !== 'closed' && (
                    <button type="button" className="secondary" onClick={() => updateStatus(t.id, 'in_progress')}>
                      Mark In Review
                    </button>
                  )}
                  {t.status !== 'resolved' && (
                    <button type="button" className="secondary" onClick={() => updateStatus(t.id, 'resolved')}>
                      ✓ Mark Resolved
                    </button>
                  )}
                  {t.status !== 'closed' ? (
                    <button type="button" className="danger" onClick={() => updateStatus(t.id, 'closed')}>
                      Close Ticket
                    </button>
                  ) : (
                    <button type="button" className="secondary" onClick={() => updateStatus(t.id, 'open')}>
                      Re-open Ticket
                    </button>
                  )}
                  <button type="button" className="secondary" onClick={() => { setEditingNotes(editingNotes === t.id ? null : t.id); setNotesText({ ...notesText, [t.id]: t.staff_notes || '' }); }}>
                    {t.staff_notes ? 'Edit Notes' : '+ Add Resolution Notes'}
                  </button>
                  {canAdmin && (
                    <button type="button" className="danger" onClick={() => deleteTicket(t.id)}>
                      Delete
                    </button>
                  )}
                </div>
              </article>
            );
          })
        ) : (
          <div className="empty-state">
            <h3>No tickets found</h3>
            <p>No submitted forms or tickets match your query.</p>
          </div>
        )}
      </section>
    </>
  );
}

function Dashboard({ stats }: { stats:Row }) { return <><Header title="Command overview" subtitle="Live Discord-synchronized operational status."/><div className="stats">{['members','online_members','active_loas','active_blacklists','recent_promotions','recent_demotions'].map(key=><article key={key}><strong>{stats[key]??'—'}</strong><span>{pretty(key)}</span></article>)}</div><Activity items={stats.activity||[]}/></>; }

function CommandCenter({ path }: { path: string }) {
  const [collapsed,setCollapsed]=useState<string[]>(readCollapsed);
  const toggleGroup=(label:string)=>setCollapsed(old=>{const next=old.includes(label)?old.filter(l=>l!==label):[...old,label];saveCollapsed(next);return next});
  const [, slug = '', param] = path.slice(CC.length).split('/');
  const page = allPages.find(item => pageSlug(item) === slug);
  useEffect(()=>{if(!slug)navigate(`${CC}/dashboard`,{replace:true})},[slug]);
  useEffect(()=>{document.title=`${page||'Not found'} · Phoenix Order Command Center`},[page]);
  const [open,setOpen]=useState(false),[me,setMe]=useState<Row>(),[data,setData]=useState<Row>({}),[error,setError]=useState(''),[profile,setProfile]=useState<Row>(),[refreshing,setRefreshing]=useState(false),[lastSync,setLastSync]=useState<Date>();
  const reload=async()=>{setRefreshing(true);try{const [members,stats,ranks,loas,blacklists,audit,roles,tickets]=await Promise.all([api('/members'),api('/dashboard'),api('/ranks'),api('/loas').catch(()=>[]),api('/blacklists').catch(()=>[]),api('/audit-logs').catch(()=>[]),api('/discord-roles').catch(()=>[]),api('/admin/tickets').catch(()=>[])]);setData({members,stats,ranks,loas,blacklists,audit,roles,tickets});setMe(await api('/me'));setLastSync(new Date());setError('')}catch(e:any){setError(e.message)}finally{setRefreshing(false)}};
  const can=(permission:string)=>!!me?.permissions&&(me.permissions.includes('admin')||me.permissions.includes(permission)||(permission==='loa.read'&&me.permissions.includes('loa.manage')));
  const reloadAfterQueue=()=>{reload();window.setTimeout(reload,7000)};
  useEffect(()=>{reload();const refresh=()=>{if(document.visibilityState==='visible'&&(localStorage.getItem('po_autosync')!=='false'))reload()};const timer=window.setInterval(refresh,15000);window.addEventListener('focus',refresh);return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh)}},[]);
  useEffect(()=>{const root=document.querySelector('.cc-content');if(!root)return;const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('scroll-visible');observer.unobserve(entry.target)}}),{threshold:.08});root.querySelectorAll('.page-head,.stats article,.activity article,.member-row,.table-wrap tr,.base-card,.base-event,.form,.audit-card').forEach((el,index)=>{el.classList.add('scroll-enter');(el as HTMLElement).style.setProperty('--enter-delay',`${Math.min(index*35,210)}ms`);observer.observe(el)});return()=>observer.disconnect()},[page,data,error]);
  const profileId=page==='Members'?param:undefined;
  useEffect(()=>{if(!profileId){setProfile(undefined);return}api(`/members/${profileId}`).then(setProfile).catch((e:any)=>{notify.error(e.message);navigate(`${CC}/members`,{replace:true})})},[profileId]);
  let content:React.ReactNode;
  if(error) content=<section><h2>Command Center unavailable</h2><p>{error}</p><p>Check that your Discord account has a configured Phoenix Order staff rank.</p></section>;
  else if(!page) content=<div className="empty-state"><h3>Page not found</h3><p>There is no Command Center page at <code>{path}</code>.</p><button onClick={()=>navigate(`${CC}/dashboard`)}>Go to dashboard</button></div>;
  else if(me&&navPermission[page]&&!can(navPermission[page])) content=<div className="empty-state"><h3>No access</h3><p>Your rank does not include the <code>{navPermission[page]}</code> permission needed for {page}.</p></div>;
  else if(page==='Dashboard') content=<Dashboard stats={data.stats||{}}/>;
  else if(page==='Members') content=<MembersPage rows={data.members||[]} ranks={data.ranks||[]} onProfile={id=>navigate(`${CC}/members/${id}`)}/>;
  else if(page==='Tickets') content=<TicketsPage rows={data.tickets||[]} canAdmin={can('admin')} reload={reload}/>;
  else if(page==='Blacklist') content=<BlacklistPage rows={data.blacklists||[]} members={data.members||[]} reload={reloadAfterQueue}/>;
  else if(page==='Meetings') content=<MeetingFormsPage/>;
  else if(page==='LOA') content=<LOAPage rows={data.loas||[]} members={data.members||[]} reload={reloadAfterQueue}/>;
  else if(page==='Ranks') content=<RanksPage ranks={data.ranks||[]} roles={data.roles||[]} canEdit={can('admin')} reload={reload}/>;
  else if(page==='Discord Roles') content=<Table title="Synced Discord roles" rows={data.roles||[]} columns={['name','role_id','position','managed','is_rank','suggested']}/>;
  else if(page==='Base Info') content=<BaseInfoPage/>;
  else if(page==='Giveaway') content=<GiveawayPage wheelId={param}/>;
  else if(page==='Announcements') content=<AnnouncementsPage members={data.members||[]} ranks={data.ranks||[]}/>;
  else if(page==='Audit Logs') content=<AuditLogsPage rows={data.audit||[]}/>;
  else content=<SettingsPage me={me} stats={data.stats||{}} reload={reload}/>;
  return <div className="cc">{open&&<button className="sidebar-scrim" aria-label="Close navigation" onClick={()=>setOpen(false)}/>}<aside className={open?'sidebar open':'sidebar'}><a className="brand sidebar-brand" href="/"><span className="brand-crest">✦</span><span>PHOENIX <i>ORDER</i><small>STAFF COMMAND</small></span></a><div className="sidebar-intro"><span>PO</span><div><b>Command Center</b><small>Operational control</small></div></div><div className="sidebar-nav">{navSections.map(section=>({...section,items:section.items.filter(item=>!navPermission[item]||!me||can(navPermission[item]))})).filter(section=>section.items.length).map(section=>(()=>{const holdsPage=section.items.includes(page as string),shut=collapsed.includes(section.label)&&!holdsPage,id=`nav-${pageSlug(section.label)}`;return <section className={`sidebar-group${shut?' collapsed':''}`} key={section.label}><button type="button" className="sidebar-group-toggle" aria-expanded={!shut} aria-controls={id} onClick={()=>toggleGroup(section.label)} disabled={holdsPage} title={holdsPage?'Holds the page you are on':shut?`Show ${section.label}`:`Hide ${section.label}`}><span className="sgt-label">{section.label}</span><span className="sgt-count">{section.items.length}</span><span className="sgt-chevron" aria-hidden="true"><LuChevronDown/></span></button><div className="sidebar-group-items" id={id} hidden={shut}>{section.items.map(item=><button className={page===item?'active':''} onClick={linkHandler(`${CC}/${pageSlug(item)}`,()=>setOpen(false))} onAuxClick={linkHandler(`${CC}/${pageSlug(item)}`)} aria-current={page===item?'page':undefined} key={item}><span className="nav-icon">{navIcons[item]}</span><span>{item}</span><i>›</i></button>)}</div></section>})())}</div><div className="sidebar-footer"><div className="sidebar-status"><span/><div><b>Staff session</b><small>{me?.discord_id?`ID ${me.discord_id}`:'Connecting…'}</small></div></div><a className="return" href="/">← Return to public site</a></div></aside><div className="cc-main"><header className="cc-head"><button className="menu" onClick={()=>setOpen(!open)}>☰</button><div><p className="eyebrow">STAFF SYSTEM</p><h1>{page||'Not found'}</h1></div><div className="sync-tools"><button onClick={reload} disabled={refreshing} title="Refresh live data">{refreshing?'↻':'⟳'}<span>{refreshing?'Syncing':'Refresh'}</span></button><small>{lastSync?`Updated ${lastSync.toLocaleTimeString()}`:'Connecting…'}</small><span className="identity">ID {me?.discord_id||'…'}</span></div></header><div className="cc-content" key={page||path}>{content}</div></div>{profile&&profileId&&<ProfileModal data={profile} close={()=>navigate(`${CC}/members`)} can={can} ranks={data.ranks||[]} onDone={()=>{reloadAfterQueue();const id=profile.member.discord_id;window.setTimeout(()=>api(`/members/${id}`).then(setProfile).catch(()=>{}),7000)}}/>}</div>;
}

function NotFound() { return <main className="not-found"><a className="brand" href="/">PHOENIX <i>ORDER</i></a><div className="not-found-art"><span>404</span><svg viewBox="0 0 160 160" aria-hidden="true"><path d="M80 145c-9-24-8-42 0-60 8 18 9 36 0 60Zm0-60C54 71 38 53 30 25c24 9 41 22 50 43C89 47 106 34 130 25c-8 28-24 46-50 60" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg></div><p className="eyebrow">OFF COURSE, NOT LOST</p><h1>This page has<br/><em>burned away.</em></h1><p>The address may have changed or the page may no longer exist.</p><a className="button" href="/">Return to Phoenix Order</a></main>; }

function App() { const path=usePath(); if(path==='/')return <PublicPage/>; if(path===CC||path.startsWith(`${CC}/`))return <CommandCenter path={path}/>; if(path==='/member'||path.startsWith('/member/'))return <MemberPanel path={path}/>; const wheel=path.match(/^\/wheel(?:\/([\w-]+))?$/); if(wheel)return <WheelPage id={wheel[1]}/>; return <NotFound/>; }
createRoot(document.getElementById('root')!).render(<><App/><UIHost/></>);
