import { api } from './api';
import { notify } from '../app/ui';

/** Sends the browser to Discord OAuth; staff and members share the same login. */
export async function startDiscordLogin(target?: string | React.MouseEvent, silent = false) {
  try {
    const targetStr = typeof target === 'string' ? target : undefined;
    const params = new URLSearchParams();
    if (targetStr) params.set('target', targetStr);
    if (silent) params.set('silent', 'true');
    const q = params.toString() ? `?${params.toString()}` : '';
    const { url } = await api(`/auth/login${q}`);
    location.href = url;
  } catch (e: any) {
    notify.error(e.message);
  }
}
