import { api } from '../api';
import { notify } from '../ui';

/** Sends the browser to Discord OAuth; staff and members share the same login. */
export async function startDiscordLogin() {
  try {
    const { url } = await api('/auth/login');
    location.href = url;
  } catch (e: any) {
    notify.error(e.message);
  }
}
