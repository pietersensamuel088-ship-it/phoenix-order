import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

// App-wide toasts and confirmation dialogs, replacing window.alert / window.confirm.
type ToastKind = 'success' | 'error' | 'info';
type Toast = { id: number; kind: ToastKind; message: string };
type Confirm = { title: string; message?: string; confirmLabel?: string; danger?: boolean; resolve: (ok: boolean) => void };

let toasts: Toast[] = [], pending: Confirm | undefined, nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());

function push(kind: ToastKind, message: string) {
  const id = nextId++;
  toasts = [...toasts, { id, kind, message }].slice(-5);
  emit();
  window.setTimeout(() => dismiss(id), kind === 'error' ? 8000 : 5000);
}
function dismiss(id: number) { toasts = toasts.filter(toast => toast.id !== id); emit(); }

export const notify = {
  success: (message: string) => push('success', message),
  error: (message: string) => push('error', message),
  info: (message: string) => push('info', message),
};

export function confirmAction(options: Omit<Confirm, 'resolve'>): Promise<boolean> {
  pending?.resolve(false);
  return new Promise(resolve => { pending = { ...options, resolve }; emit(); });
}
function settle(ok: boolean) { const current = pending; pending = undefined; emit(); current?.resolve(ok); }

const icons: Record<ToastKind, string> = { success: '✓', error: '!', info: 'i' };

export function UIHost() {
  const [, rerender] = useState(0);
  useEffect(() => { const listener = () => rerender(n => n + 1); listeners.add(listener); return () => { listeners.delete(listener); }; }, []);
  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') settle(false); };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [pending]);
  return createPortal(<>
    <div className="toast-stack" aria-live="polite">{toasts.map(toast => <button key={toast.id} className={`toast ${toast.kind}`} onClick={() => dismiss(toast.id)} title="Dismiss"><span className="toast-icon">{icons[toast.kind]}</span><span className="toast-text">{toast.message}</span></button>)}</div>
    {pending && <div className="modal-backdrop confirm-backdrop" onClick={() => settle(false)}><div className="modal confirm-modal" role="alertdialog" aria-modal="true" aria-label={pending.title} onClick={e => e.stopPropagation()}>
      <h2>{pending.title}</h2>{pending.message && <p>{pending.message}</p>}
      <div className="actions"><button autoFocus className={pending.danger ? 'danger' : ''} onClick={() => settle(true)}>{pending.confirmLabel || 'Confirm'}</button><button className="secondary" onClick={() => settle(false)}>Cancel</button></div>
    </div></div>}
  </>, document.body);
}
