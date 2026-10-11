import { api } from './api';
import { notify } from '../app/ui';

/** Sends the browser to Discord OAuth; staff and members share the same login. */
export async function startDiscordLogin(target?: string | React.MouseEvent) {
  try {
    const targetStr = typeof target === 'string' ? target : undefined;
    const q = targetStr ? `?target=${encodeURIComponent(targetStr)}` : '';
    const { url } = await api(`/auth/login${q}`);
    location.href = url;
  } catch (e: any) {
    notify.error(e.message);
  }
}
