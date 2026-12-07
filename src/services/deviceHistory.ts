import type { HistorySnapshot } from '../../functions/src/historySync';

interface HistoryHead {
  uid: string;
  revision: string;
  owner: number | null;
}

interface HistoryRecord {
  revision: string;
  snapshot: HistorySnapshot | null;
}

export class HistoryChanged extends Error {
  constructor() {
    super('Your workout history changed in another tab. Try again.');
  }
}

const heads = 'heads';
const history = 'history';
const temporary = new Map<string, HistoryRecord>();
const saved = new Set<string>();
let database: Promise<IDBDatabase> | undefined;

function openHistory() {
  database ??= new Promise((resolve, reject) => {
    const open = indexedDB.open('pb-dash-device', 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore(heads, { keyPath: 'uid' });
      open.result.createObjectStore(history);
    };
    open.onsuccess = () => {
      open.result.onversionchange = () => {
        open.result.close();
        database = undefined;
      };
      resolve(open.result);
    };
    open.onerror = () => reject(open.error);
  });
  return database;
}

export async function readHistory(uid: string) {
  const active = temporary.get(uid);
  if (active) return { record: active, temporary: true };
  try {
    const db = await openHistory();
    const record = await new Promise<HistoryRecord | undefined>((resolve, reject) => {
      const tx = db.transaction([heads, history]);
      const head = tx.objectStore(heads).get(uid);
      head.onsuccess = () => {
        const entry = head.result as HistoryHead | undefined;
        if (!entry?.owner) resolve(entry && { revision: entry.revision, snapshot: null });
        else {
          const load = tx.objectStore(history).get([uid, entry.owner]);
          load.onsuccess = () => resolve({ revision: entry.revision, snapshot: load.result ?? null });
        }
      };
      tx.onabort = () => reject(tx.error);
    });
    if (record?.snapshot) saved.add(uid);
    return { record, temporary: false };
  } catch {
    return { record: undefined, temporary: true };
  }
}

async function writeHistory(
  uid: string, snapshot: HistorySnapshot | null, expected?: { revision: string | undefined; stillCurrent: () => boolean },
) {
  const record = { revision: crypto.randomUUID(), snapshot };
  const active = temporary.get(uid);
  if (active && expected) {
    if (!expected.stillCurrent() || active.revision !== expected.revision) throw new HistoryChanged();
    temporary.set(uid, record);
    return true;
  }
  try {
    const db = await openHistory();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([heads, history], 'readwrite');
      const headStore = tx.objectStore(heads);
      const snapshotStore = tx.objectStore(history);
      const head = headStore.get(uid);
      let changed = false;
      head.onsuccess = () => {
        const current = head.result as HistoryHead | undefined;
        if (expected && (!expected.stillCurrent() || current?.revision !== expected.revision)) {
          changed = true;
          tx.abort();
          return;
        }
        if (current?.owner) snapshotStore.delete([uid, current.owner]);
        if (snapshot) snapshotStore.put(snapshot, [uid, snapshot.owner]);
        headStore.put({ uid, revision: record.revision, owner: snapshot?.owner ?? null } satisfies HistoryHead);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(changed ? new HistoryChanged() : tx.error);
    });
    if (snapshot) saved.add(uid);
    else saved.delete(uid);
    temporary.delete(uid);
    return false;
  } catch (error) {
    if (error instanceof HistoryChanged || (expected && !expected.stillCurrent())) throw new HistoryChanged();
    if (!snapshot && saved.has(uid)) {
      throw new Error('Couldn’t clear saved workouts. Try clearing this site’s data in your browser.');
    }
    temporary.set(uid, record);
    return true;
  }
}

export function forgetTemporaryHistory(uid: string) {
  temporary.delete(uid);
}

export function clearHistory(uid: string) {
  return writeHistory(uid, null);
}

export function commitHistory(
  uid: string, snapshot: HistorySnapshot, revision: string | undefined, stillCurrent: () => boolean,
) {
  return writeHistory(uid, snapshot, { revision, stillCurrent });
}
