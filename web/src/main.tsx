import React, {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
type Member={discord_id:number;display_name:string;avatar_url?:string;roles:number[]};
const api=async(path:string, init?:RequestInit)=>{const r=await fetch('/api'+path,{credentials:'include',headers:{'Content-Type':'application/json'},...init});if(!r.ok)throw new Error(await r.text());return r.json()};
function App(){const [members,setMembers]=useState<Member[]>([]),[query,setQuery]=useState(''),[stats,setStats]=useState<any>(),[me,setMe]=useState<any>();
 useEffect(()=>{api('/public/members').then(setMembers).catch(()=>{});api('/me').then(setMe).catch(()=>{});api('/dashboard').then(setStats).catch(()=>{})},[]);
 const login=async()=>location.href=(await api('/auth/login')).url;
 return <main><nav><a className="brand" href="/">PHOENIX <i>ORDER</i></a><div className="links"><a href="#about">About</a><a href="#rules">Rules</a><a href="#members">Members</a>{me?<a href="#dashboard">Dashboard</a>:<button onClick={login}>Discord login</button>}</div></nav>
 <section className="hero"><p className="eyebrow">THE PHOENIX ORDER</p><h1>Rise. Rebuild.<br/><em>Rule the streets.</em></h1><p>A disciplined force forged through loyalty, respect, and decisive action.</p><button onClick={login}>Enter command centre →</button></section>
 <section id="about" className="split"><div><p className="eyebrow">OUR STANDARD</p><h2>Built to endure.</h2></div><p>We are a focused community with a clear chain of command. Every member earns their place; every action is accountable.</p></section>
 <section id="rules" className="rules"><h2>Code of conduct</h2><ol><li>Respect the Order and its chain of command.</li><li>Protect operational information and fellow members.</li><li>Represent Phoenix Order with discipline.</li></ol></section>
 <section id="members"><p className="eyebrow">ROSTER</p><h2>Active members</h2><input aria-label="Search members" placeholder="Search the roster" value={query} onChange={e=>setQuery(e.target.value)}/><div className="grid">{members.filter(m=>m.display_name.toLowerCase().includes(query.toLowerCase())).map(m=><article className="member" key={m.discord_id}>{m.avatar_url&&<img src={m.avatar_url}/>}<span>{m.display_name}</span><small>Discord ID · {m.discord_id}</small></article>)}</div></section>
 {me&&<section id="dashboard" className="dashboard"><p className="eyebrow">STAFF DASHBOARD</p><h2>Command overview</h2><div className="stats">{Object.entries(stats||{}).map(([k,v])=><article key={k}><strong>{String(v)}</strong><span>{k.replace('_',' ')}</span></article>)}</div><p>Your staff permissions are validated by the server on every action. Use the documented API to integrate dedicated member, rank, blacklist, LOA, announcement, and audit views.</p></section>}
 <footer>© Phoenix Order · Discord-powered management platform</footer></main>}; createRoot(document.getElementById('root')!).render(<App/>);
