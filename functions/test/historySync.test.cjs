const assert = require('node:assert/strict');
const test = require('node:test');
const { fetchHistory } = require('../lib/historySync');
require('firebase-admin/app').initializeApp({ projectId: 'demo-pb-dash' });
const { projectWorkout } = require('../lib/deviceWorkouts');
const { buildPRAttempts, calculatePRScopes } = require('../lib/personalBests');

const now = '2026-12-07T09:00:00.000Z';
const twoK = { activity_key: '2k_row', sport: 'rower', metric_type: 'time', target_distance: 2000, is_active: true };
const catalogue = { version: 'fixture', events: [twoK] };

function workout(id, time = 4000) {
  return { id, user_id: 42, date: '2026-12-07 07:00:00', type: 'rower', distance: 2000, time,
    workout_type: 'FixedDistanceSplits' };
}

function page(workouts, totalPages = 1, total = workouts.length) {
  return { workouts, totalPages, total, catalogue, serverTime: now };
}

test('empty and multi-page imports publish only complete snapshots', async () => {
  const seen = [];
  const reader = { readPage: async (_, index) => [page([workout(1)], 2, 2), page([workout(2)], 2, 2)][index - 1] };
  const result = await fetchHistory(reader, 'a', 42, undefined, false, (...status) => seen.push(status), () => {});
  assert.deepEqual(seen, [[1, 2], [2, 2]]);
  assert.deepEqual(result.snapshot.workouts.map(row => row.id), [1, 2]);
  const empty = await fetchHistory({ readPage: async () => page([], 0) }, 'a', 42, undefined, false, () => {}, () => {});
  assert.deepEqual(empty.snapshot.workouts, []);
});

test('incremental history carries an overlapping cursor and replaces edited results', async () => {
  const previous = { owner: 42, catalogue, cursor: now, workouts: [workout(1), workout(2)] };
  const reader = { readPage: async (_, index, cursor) => {
    assert.equal(index, 1);
    assert.equal(cursor, '2026-12-07 08:58:00');
    return page([workout(2, 3999), workout(3)]);
  } };
  const result = await fetchHistory(reader, 'a', 42, previous, false, () => {}, () => {});
  assert.deepEqual(result.snapshot.workouts.map(row => [row.id, row.time]), [[1, 4000], [2, 3999], [3, 4000]]);
  assert.equal(result.addedCount, 1);
  assert.equal(result.updatedCount, 1);
  assert.equal(previous.workouts[1].time, 4000);
});

test('reconciliation keeps a paging omission and removes a confirmed deletion', async () => {
  const previous = { owner: 42, catalogue, cursor: now, workouts: [workout(1), workout(2), workout(3)] };
  const reader = {
    readPage: async () => page([workout(1)], 1, 2),
    lookup: async (_, ids) => {
      assert.deepEqual(ids, [2, 3]);
      return { workouts: [workout(2)], missing: [3] };
    },
  };
  const result = await fetchHistory(reader, 'a', 42, previous, true, () => {}, () => {});
  assert.deepEqual(result.snapshot.workouts.map(row => row.id), [1, 2]);
  assert.equal(result.removedCount, 1);
});

test('an interrupted, cancelled, or unstable import produces no snapshot', async () => {
  const first = page([workout(1)], 2, 2);
  const broken = { readPage: async (_, index) => {
    if (index === 2) throw new Error('offline');
    return first;
  } };
  await assert.rejects(fetchHistory(broken, 'a', 42, undefined, false, () => {}, () => {}), /offline/);
  let cancelled = false;
  await assert.rejects(fetchHistory({ readPage: async () => first }, 'a', 42, undefined, false,
    () => { cancelled = true; }, () => { if (cancelled) throw new Error('connection changed'); }), /connection changed/);
  await assert.rejects(fetchHistory({ readPage: async () => first }, 'a', 42, undefined, false,
    () => {}, () => {}), /Logbook changed/);
});

test('only verified owners and minimal PB fields reach the browser, with ranking parity', () => {
  const history = [workout(1), workout(2, 3900), {
    ...workout(3, 3800), workout: { intervals: [{ distance: 1000 }], notes: 'private' },
    comments: 'private', source: 'ErgData',
  }];
  const reduced = history.map(result => projectWorkout(result, 42));
  assert.throws(() => projectWorkout(history[0], 99), /verify the ownership/);
  assert.equal('comments' in reduced[2], false);
  assert.equal('source' in reduced[2], false);
  assert.deepEqual(reduced[2].workout, { intervals: [true] });
  const records = items => calculatePRScopes(buildPRAttempts('uid', items, [twoK]));
  assert.deepEqual(records(reduced), records(history));
});
