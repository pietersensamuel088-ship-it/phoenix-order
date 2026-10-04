import { useEffect, useState } from 'react';

// Minimal History API router: one URL per page, back/forward, deep links.
// nginx already serves index.html for unknown paths (try_files), so any route can be opened directly.
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(listener => listener());
window.addEventListener('popstate', notify);

export const currentPath = () => location.pathname.replace(/\/+$/, '') || '/';

export function navigate(to: string, { replace = false } = {}) {
  if (to === location.pathname + location.search) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', to);
  notify();
}

export function usePath() {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const listener = () => setPath(currentPath());
    listeners.add(listener);
    // Child effects run before this one, so a child may already have navigated
    // (e.g. /command-center → /command-center/dashboard) before we subscribed.
    listener();
    return () => { listeners.delete(listener); };
  }, []);
  return path;
}

/**
 * Click handler for in-app links: plain clicks navigate, ctrl/cmd/shift/middle clicks open a new tab.
 * On a real <a href> the browser already handles modified clicks, so we leave those alone (no second tab).
 */
export function linkHandler(to: string, after?: () => void) {
  return (event: React.MouseEvent) => {
    if (event.button === 1 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      if (!(event.currentTarget instanceof HTMLAnchorElement)) window.open(to, '_blank');
      return;
    }
    if (event.button !== 0) return;
    event.preventDefault(); navigate(to); after?.();
  };
}
