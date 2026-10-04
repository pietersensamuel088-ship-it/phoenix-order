/// <reference lib="webworker" />
// Reads new lines from console.log off the page's main thread. Chrome slows timers in hidden tabs
// (e.g. behind a fullscreen game) to about once a minute, but not timers in a worker, so alerts stay instant.

type FileHandle = { getFile(): Promise<File> };
export type TailMessage =
  | { type: 'lines'; lines: string[] }
  | { type: 'reset' }
  | { type: 'error' }
  | { type: 'ok' };

const POLL_MS = 400;
let handle: FileHandle | null = null;
let offset = 0;
let pending = '';
let decoder = new TextDecoder();
let timer: ReturnType<typeof setInterval> | null = null;
let reading = false;

const send = (message: TailMessage) => postMessage(message);

async function poll() {
  if (!handle || reading) return;
  reading = true;
  try {
    const file = await handle.getFile();
    if (file.size < offset) {
      // The game truncates console.log when it restarts.
      offset = 0; pending = ''; decoder = new TextDecoder();
      send({ type: 'reset' });
    }
    if (file.size > offset) {
      pending += decoder.decode(await file.slice(offset, file.size).arrayBuffer(), { stream: true });
      offset = file.size;
      const parts = pending.split('\n');
      pending = parts.pop() || '';
      if (parts.length) send({ type: 'lines', lines: parts.map(line => line.replace(/\r$/, '')) });
    }
    send({ type: 'ok' });
  } catch {
    send({ type: 'error' });
  } finally {
    reading = false;
  }
}

onmessage = async (event: MessageEvent<{ type: 'start'; handle: FileHandle } | { type: 'stop' }>) => {
  if (timer) clearInterval(timer);
  timer = null;
  handle = null;
  if (event.data.type !== 'start') return;
  handle = event.data.handle;
  // Start at the end: old lines in the file are history, not new alerts.
  offset = (await handle.getFile()).size;
  pending = ''; decoder = new TextDecoder();
  timer = setInterval(poll, POLL_MS);
};
