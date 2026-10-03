import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Searchable single and multi selects (Select2 style). The dropdown is portaled to
// <body> with fixed positioning so modals and scroll containers never clip it.
export type Option = { value: string; label: string; hint?: string; color?: string };

const matches = (option: Option, query: string) => `${option.label} ${option.hint || ''}`.toLowerCase().includes(query.trim().toLowerCase());

function useDropdown(onOpen?: () => void) {
  const [open, setOpen] = useState(false), [query, setQuery] = useState(''), [active, setActive] = useState(0);
  const [rect, setRect] = useState<DOMRect>();
  const trigger = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null);
  const place = () => trigger.current && setRect(trigger.current.getBoundingClientRect());
  const show = () => { place(); setQuery(''); setActive(0); setOpen(true); onOpen?.(); };
  const hide = (refocus = false) => { setOpen(false); if (refocus) trigger.current?.focus(); };
  useLayoutEffect(() => { if (open) place(); }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => { const target = e.target as Node; if (!trigger.current?.contains(target) && !panel.current?.contains(target)) hide(); };
    const reposition = (e: Event) => { if (!panel.current?.contains(e.target as Node)) place(); };
    document.addEventListener('mousedown', outside); window.addEventListener('scroll', reposition, true); window.addEventListener('resize', place);
    return () => { document.removeEventListener('mousedown', outside); window.removeEventListener('scroll', reposition, true); window.removeEventListener('resize', place); };
  }, [open]);
  return { open, query, setQuery, active, setActive, rect, trigger, panel, show, hide };
}

function Panel({ dd, options, isSelected, onPick, footer, searchPlaceholder, multi = false, allowCustom = false }: { dd: ReturnType<typeof useDropdown>; options: Option[]; isSelected: (value: string) => boolean; onPick: (option: Option) => void; footer?: React.ReactNode; searchPlaceholder?: string; multi?: boolean; allowCustom?: boolean }) {
  const visible = useMemo(() => {
    const found = options.filter(option => matches(option, dd.query)), typed = dd.query.trim();
    // allowCustom: offer what was typed when nothing matches it exactly (e.g. a member who already left).
    return allowCustom && typed && !options.some(option => option.label.toLowerCase() === typed.toLowerCase()) ? [{ value: typed, label: `Use “${typed}”` }, ...found] : found;
  }, [options, dd.query, allowCustom]);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-index="${dd.active}"]`)?.scrollIntoView({ block: 'nearest' }); }, [dd.active]);
  if (!dd.open || !dd.rect) return null;
  const below = window.innerHeight - dd.rect.bottom > 300 || dd.rect.top < 300;
  const style: React.CSSProperties = { left: dd.rect.left, width: Math.max(dd.rect.width, 220), ...(below ? { top: dd.rect.bottom + 4 } : { bottom: window.innerHeight - dd.rect.top + 4 }) };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); dd.setActive(Math.min(dd.active + 1, visible.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); dd.setActive(Math.max(dd.active - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (visible[dd.active]) onPick(visible[dd.active]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dd.hide(true); }
    else if (e.key === 'Tab') dd.hide();
  };
  return createPortal(<div ref={dd.panel} className={multi ? "select-panel multi-panel" : "select-panel"} style={style} onKeyDown={onKey}>
    <input className="select-search" autoFocus value={dd.query} onChange={e => { dd.setQuery(e.target.value); dd.setActive(0); }} placeholder={searchPlaceholder || 'Search…'} aria-label="Search options"/>
    <ul ref={list} role="listbox">{visible.length ? visible.map((option, index) => <li key={option.value} data-index={index} role="option" aria-selected={isSelected(option.value)} className={`${index === dd.active ? 'active' : ''} ${isSelected(option.value) ? 'selected' : ''}`} onMouseEnter={() => dd.setActive(index)} onMouseDown={e => e.preventDefault()} onClick={() => onPick(option)}>
      <span className="select-check" aria-hidden="true"/>{option.color && <span className="select-dot" style={{ background: option.color }}/>}<span className="select-label">{option.label}</span>{option.hint && <small>{option.hint}</small>}
    </li>) : <li className="select-empty">No matches</li>}</ul>
    {footer}
  </div>, document.body);
}

export function Select({ options, value, onChange, placeholder = 'Select…', required, autoFocus, disabled, onOpen, searchPlaceholder, allowCustom = false, className = '' }: { options: Option[]; value: string; onChange: (value: string) => void; placeholder?: string; required?: boolean; autoFocus?: boolean; disabled?: boolean; onOpen?: () => void; searchPlaceholder?: string; allowCustom?: boolean; className?: string }) {
  const dd = useDropdown(onOpen), selected = options.find(option => option.value === value) || (allowCustom && value ? { value, label: value } as Option : undefined);
  return <span className={`select ${className}`}>
    <button type="button" ref={dd.trigger} className={`select-trigger ${selected ? '' : 'placeholder'}`} autoFocus={autoFocus} disabled={disabled} aria-haspopup="listbox" aria-expanded={dd.open} onClick={() => dd.open ? dd.hide() : dd.show()} onKeyDown={e => { if (e.key === 'ArrowDown' && !dd.open) { e.preventDefault(); dd.show(); } }}>
      {selected?.color && <span className="select-dot" style={{ background: selected.color }}/>}<span className="select-value">{selected ? selected.label : placeholder}</span><i aria-hidden="true">▾</i>
    </button>
    {/* Lets the browser's native "required" validation cover the custom control. */}
    {required && <input className="select-required" tabIndex={-1} aria-hidden="true" required value={value} onChange={() => {}} onFocus={() => dd.trigger.current?.focus()}/>}
    <Panel dd={dd} options={options} allowCustom={allowCustom} isSelected={v => v === value} searchPlaceholder={searchPlaceholder || (allowCustom ? 'Search, or type a new value…' : undefined)} onPick={option => { onChange(option.value); dd.hide(true); }}/>
  </span>;
}

export function MultiSelect({ options, value, onChange, label, placeholder, searchPlaceholder, className = '' }: { options: Option[]; value: string[]; onChange: (value: string[]) => void; label: string; placeholder: string; searchPlaceholder?: string; className?: string }) {
  const dd = useDropdown();
  const chosen = options.filter(option => value.includes(option.value));
  const text = !chosen.length ? placeholder : chosen.length === 1 ? `${label}: ${chosen[0].label}` : `${label}: ${chosen.length} selected`;
  const toggle = (option: Option) => onChange(value.includes(option.value) ? value.filter(v => v !== option.value) : [...value, option.value]);
  return <span className={`select multi ${className}`}>
    <button type="button" ref={dd.trigger} className={`select-trigger ${chosen.length ? 'has-value' : 'placeholder'}`} aria-haspopup="listbox" aria-expanded={dd.open} onClick={() => dd.open ? dd.hide() : dd.show()} onKeyDown={e => { if (e.key === 'ArrowDown' && !dd.open) { e.preventDefault(); dd.show(); } }}>
      <span className="select-value">{text}</span>{chosen.length > 0 && <span className="select-count">{chosen.length}</span>}<i aria-hidden="true">▾</i>
    </button>
    <Panel multi dd={dd} options={options} isSelected={v => value.includes(v)} searchPlaceholder={searchPlaceholder} onPick={toggle}
      footer={<div className="select-footer"><span>{chosen.length ? `${chosen.length} selected` : 'Showing all'}</span><button type="button" className="secondary" disabled={!chosen.length} onClick={() => onChange([])}>Clear</button></div>}/>
  </span>;
}
