import { WORKOUT_LOOKUP_LIMIT, type Catalogue, type DeviceWorkout } from './types';

export interface HistorySnapshot {
  owner: number;
  workouts: DeviceWorkout[];
  catalogue: Catalogue;
  cursor: string;
}

interface WorkoutReader {
  readPage(connectionId: string, page: number, updatedAfter?: string): Promise<{
    workouts: DeviceWorkout[];
    totalPages: number;
    total: number;
    catalogue: Catalogue | null;
    serverTime: string;
  }>;
  lookup(connectionId: string, ids: number[]): Promise<{ workouts: DeviceWorkout[]; missing: number[] }>;
}

export async function fetchHistory(
  reader: WorkoutReader, connectionId: string, owner: number, previous: HistorySnapshot | undefined, reconcile: boolean,
  progress: (done: number, total: number) => void, assertCurrent: () => void,
) {
  const incoming = new Map<number, DeviceWorkout>();
  const since = previous && !reconcile
    ? new Date(Date.parse(previous.cursor) - 120_000).toISOString().slice(0, 19).replace('T', ' ')
    : undefined;
  let cursor = '';
  let catalogue: Catalogue | null = null;
  let totalPages = 1;
  let total = 0;
  for (let page = 1; page <= totalPages; page++) {
    assertCurrent();
    const result = await reader.readPage(connectionId, page, since);
    assertCurrent();
    if (page === 1) {
      cursor = result.serverTime;
      catalogue = result.catalogue;
      total = result.total;
      totalPages = result.totalPages;
    }
    if (result.total !== total || result.totalPages !== totalPages) {
      throw new Error('Your Logbook changed during sync. Try again.');
    }
    for (const workout of result.workouts) incoming.set(workout.id, workout);
    progress(page, Math.max(totalPages, 1));
  }
  if (!catalogue || !Number.isFinite(Date.parse(cursor))) throw new Error('Couldn’t finish loading your workout history.');

  const old = new Map(previous?.workouts.map(workout => [workout.id, workout]));
  let removedCount = 0;
  if (reconcile) {
    const missing = [...old.keys()].filter(id => !incoming.has(id));
    for (let offset = 0; offset < missing.length; offset += WORKOUT_LOOKUP_LIMIT) {
      assertCurrent();
      const batch = missing.slice(offset, offset + WORKOUT_LOOKUP_LIMIT);
      const result = await reader.lookup(connectionId, batch);
      assertCurrent();
      for (const workout of result.workouts) incoming.set(workout.id, workout);
      removedCount += result.missing.length;
    }
  }
  if ((!reconcile && incoming.size !== total) || (reconcile && incoming.size < total)) {
    throw new Error('Your Logbook changed during sync. Try again.');
  }
  let addedCount = 0;
  let updatedCount = 0;
  for (const [id, workout] of incoming) {
    const existing = old.get(id);
    if (!existing) addedCount++;
    else if (JSON.stringify(existing) !== JSON.stringify(workout)) updatedCount++;
  }
  const workouts = since ? [...new Map([...old, ...incoming]).values()] : [...incoming.values()];
  const snapshot: HistorySnapshot = { owner, workouts, catalogue, cursor };
  return { snapshot, addedCount, updatedCount, removedCount };
}
