import React, { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { Center, Loader } from '@mantine/core';
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import './styles/style.css';
import './styles/phoenix.css';
import './styles/utility.css';
import { AppProviders } from './app/ui';
import { usePath } from './app/router';
import { CC } from './components/command-center/nav';
import { NotFound, PublicPage } from './pages/public';
import { applyPreferences } from './pages/settings';
import { AboutPage } from './pages/about';
import { GuideConsoleLogPage } from './pages/guide-console-log';
import { GuideBrowserPickerPage } from './pages/guide-browser-picker';
import { GuideTrayFileLoadingPage } from './pages/guide-tray-file-loading';

// Auto-recover if Vite fails to load dynamic chunks after a new deployment
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  window.location.reload();
});

function lazyWithRetry<T extends React.ComponentType<any>>(
  componentImport: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    const pageHasBeenForceRefreshed = window.sessionStorage.getItem('chunk_reload_attempt');
    try {
      const component = await componentImport();
      window.sessionStorage.removeItem('chunk_reload_attempt');
      return component;
    } catch (error) {
      if (!pageHasBeenForceRefreshed) {
        window.sessionStorage.setItem('chunk_reload_attempt', '1');
        window.location.reload();
        return { default: (() => null) as unknown as T };
      }
      throw error;
    }
  });
}

// The staff and member areas are loaded on demand, so public visitors only download the landing page.
const CommandCenter = lazyWithRetry(() => import('./pages/command-center').then(m => ({ default: m.CommandCenter })));
const MemberPanel = lazyWithRetry(() => import('./pages/member').then(m => ({ default: m.MemberPanel })));
const WheelPage = lazyWithRetry(() => import('./pages/giveaway').then(m => ({ default: m.WheelPage })));
const MutinyStaffHub = lazyWithRetry(() => import('./pages/mutiny').then(m => ({ default: m.MutinyStaffHub })));

function App() {
  const path = usePath();
  if (path === '/') return <PublicPage />;
  if (path === CC || path.startsWith(`${CC}/`)) return <CommandCenter path={path} />;
  if (path === '/member' || path.startsWith('/member/')) return <MemberPanel path={path} />;
  if (path === '/mutiny' || path.startsWith('/mutiny/')) return <MutinyStaffHub path={path} />;
  if (path === '/about') return <AboutPage />;
  if (path === '/guide/console-log') return <GuideConsoleLogPage />;
  if (path === '/guide/browser-picker') return <GuideBrowserPickerPage />;
  if (path === '/guide/tray-file-loading') return <GuideTrayFileLoadingPage />;
  const wheel = path.match(/^\/wheel(?:\/([\w-]+))?$/);
  if (wheel) return <WheelPage id={wheel[1]} />;
  return <NotFound />;
}

applyPreferences();
createRoot(document.getElementById('root')!).render(
  <AppProviders>
    <Suspense fallback={<Center h="100vh"><Loader /></Center>}><App /></Suspense>
  </AppProviders>,
);
