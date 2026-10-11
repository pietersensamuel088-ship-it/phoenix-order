import { api } from '../api';
import { notify } from '../ui';

/** Sends the browser to Discord OAuth; staff and members share the same login. */
export async function startDiscordLogin(target?: string) {
  try {
    const q = target ? `?target=${encodeURIComponent(target)}` : '';
    const { url } = await api(`/auth/login${q}`);
    location.href = url;
  } catch (e: any) {
    notify.error(e.message);
  }
}
