/// <reference lib="webworker" />
// Reads console.log off the page's main thread. Chrome slows timers in hidden tabs
// (e.g. behind a fullscreen game) to about once a minute, but not timers in a worker, so alerts stay instant.

type FileHandle = { getFile(): Promise<File> };
/** Where reading stopped: byte offset of a line start, a hash of the 64 bytes before it (same file?), and when. */
export type Cursor = { offset: number; tail: string; at: string };
export type TailMessage =
  | { type: 'history'; lines: string[]; resumed: boolean; modified: number; cursor: Cursor }
  | { type: 'lines'; lines: string[]; cursor: Cursor }
  | { type: 'reset' }
  | { type: 'error' }
  | { type: 'ok' };

const POLL_MS = 400;
let handle: FileHandle | null = null;
let offset = 0;
let pending = '';
let decoder = new TextDecoder();
const encoder = new TextEncoder();
let timer: ReturnType<typeof setInterval> | null = null;
let reading = false;

const send = (message: TailMessage) => postMessage(message);
const splitLines = (text: string) => text.split('\n').map(line => line.replace(/\r$/, ''));

async function tailHash(file: File, end: number) {
  const bytes = await file.slice(Math.max(0, end - 64), end).arrayBuffer();
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
}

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
      const parts = splitLines(pending);
      pending = parts.pop() || '';
      if (parts.length) {
        const lineEnd = offset - encoder.encode(pending).length;
        send({ type: 'lines', lines: parts, cursor: { offset: lineEnd, tail: await tailHash(file, lineEnd), at: new Date().toISOString() } });
      }
    }
    send({ type: 'ok' });
  } catch {
    send({ type: 'error' });
  } finally {
    reading = false;
  }
}

onmessage = async (event: MessageEvent<{ type: 'start'; handle: FileHandle; cursor?: Partial<Cursor> } | { type: 'stop' }>) => {
  if (timer) clearInterval(timer);
  timer = null;
  handle = null;
  if (event.data.type !== 'start') return;
  handle = event.data.handle;
  const saved = event.data.cursor;
  const file = await handle.getFile();
  // Same file as last time (game not restarted): carry on where we stopped. Otherwise read it all.
  const resumed = !!saved?.tail && saved.offset! <= file.size && await tailHash(file, saved.offset!) === saved.tail;
  const from = resumed ? saved!.offset! : 0;
  const bytes = new Uint8Array(await file.slice(from, file.size).arrayBuffer());
  const cut = bytes.lastIndexOf(10) + 1;  // up to the last full line; the partial one is read live
  offset = from + cut;
  pending = ''; decoder = new TextDecoder();
  send({
    type: 'history', resumed, modified: file.lastModified,
    lines: cut ? splitLines(new TextDecoder().decode(bytes.subarray(0, cut))).slice(0, -1) : [],
    cursor: { offset, tail: await tailHash(file, offset), at: new Date(file.lastModified).toISOString() },
  });
  if (handle === event.data.handle) timer = setInterval(poll, POLL_MS);  // unless stopped meanwhile
};
