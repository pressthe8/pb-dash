import { createHash } from 'node:crypto';
import { getFirestore } from 'firebase-admin/firestore';
import { CallableRequest, HttpsError, onCall } from 'firebase-functions/v2/https';
import { accountDeletionRef } from './accountDeletionState';
import { Concept2ApiService, concept2Secrets, reauthRequired } from './concept2ApiService';
import { concept2TokenRef, getConcept2Tokens, refreshConcept2Tokens } from './concept2Tokens';
import { WORKOUT_LOOKUP_LIMIT, type Catalogue, type Concept2Result, type DeviceWorkout } from './types';
import type { PRType } from './personalBests';

const positiveId = (id: unknown): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0;

export function projectWorkout(result: Concept2Result, owner: number): DeviceWorkout {
  if (!positiveId(result?.id) || result.user_id !== owner ||
      !Number.isFinite(result.time) || result.time < 0 || !Number.isFinite(result.distance) || result.distance < 0 ||
      typeof result.date !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(result.date) || typeof result.type !== 'string') {
    throw new HttpsError('unavailable', 'Could not verify the ownership of a Concept2 workout.');
  }
  return {
    id: result.id, date: result.date, type: result.type, distance: result.distance, time: result.time,
    workout_type: typeof result.workout_type === 'string' ? result.workout_type : '',
    rest_time: typeof result.rest_time === 'number' ? result.rest_time : null,
    rest_distance: typeof result.rest_distance === 'number' ? result.rest_distance : null,
    workout: Array.isArray(result.workout?.intervals) && result.workout.intervals.length ? { intervals: [true] } : null,
  };
}

async function openWorkoutSession(request: CallableRequest<{ connectionId: string }>) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Restore your PB Dash session first.');
  const { uid } = request.auth;
  const connectionId = request.data?.connectionId;
  if (typeof connectionId !== 'string' || !connectionId) throw reauthRequired();
  const ref = concept2TokenRef(uid);
  async function readConnection() {
    const [token, deletion] = await getFirestore().getAll(ref, accountDeletionRef(uid));
    if (deletion.exists || token.get('connection_id') !== connectionId ||
        !token.get('refresh_token') || token.get('deleted_at') ||
        (request.auth?.token.firebase.sign_in_provider === 'anonymous' &&
          (token.get('guest_expires_at')?.toMillis() ?? Infinity) <= Date.now())) throw reauthRequired();
    const owner = token.get('concept2_user_id');
    if (!positiveId(owner)) throw reauthRequired();
    return owner;
  }

  const owner = await readConnection();
  const tokens = await getConcept2Tokens(uid, connectionId);
  const api = new Concept2ApiService();
  const session = api.openSession(tokens, previous => refreshConcept2Tokens(uid, previous, api, connectionId));
  return { owner, session, readConnection };
}

async function getCatalogue(): Promise<Catalogue> {
  const snapshot = await getFirestore().collection('pr_types').get();
  const events = snapshot.docs.flatMap(doc => {
    const { activity_key, activity_name, display_order, sport, is_active, metric_type, target_distance, target_time } = doc.data();
    if (!is_active || typeof activity_key !== 'string' || !activity_key || typeof sport !== 'string' ||
        (metric_type !== 'time' && metric_type !== 'distance')) return [];
    return [{
      activity_key, activity_name: typeof activity_name === 'string' ? activity_name : activity_key,
      display_order: typeof display_order === 'number' ? display_order : 0,
      sport, is_active: true, metric_type: metric_type as PRType['metric_type'],
      target_distance: typeof target_distance === 'number' ? target_distance : null,
      target_time: typeof target_time === 'number' ? target_time : null,
    }];
  }).sort((left, right) => left.display_order - right.display_order || left.activity_key.localeCompare(right.activity_key));
  if (!events.length) throw new HttpsError('failed-precondition', 'The PB event catalogue is unavailable.');
  return { version: createHash('sha256').update(JSON.stringify(events)).digest('hex'), events };
}

export const readWorkoutPage = onCall<{ connectionId: string; page: number; updatedAfter?: string }>({
  secrets: concept2Secrets,
}, async request => {
  const { page, updatedAfter } = request.data || {};
  if (!positiveId(page) || (updatedAfter !== undefined &&
    (typeof updatedAfter !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(updatedAfter)))) {
    throw new HttpsError('invalid-argument', 'Invalid workout page request.');
  }
  const { owner, session, readConnection } = await openWorkoutSession(request);
  const [result, catalogue] = await Promise.all([
    session.fetchResultsPage(page, updatedAfter, 100),
    page === 1 ? getCatalogue() : null,
  ]);
  const workouts = result.workouts.map(workout => projectWorkout(workout, owner));
  await readConnection();
  return { workouts, totalPages: result.totalPages, total: result.total, catalogue, serverTime: result.startedAt };
});

export const lookupWorkouts = onCall<{ connectionId: string; ids: number[] }>({
  secrets: concept2Secrets, timeoutSeconds: 120,
}, async request => {
  const { ids } = request.data || {};
  if (!Array.isArray(ids) || !ids.length || ids.length > WORKOUT_LOOKUP_LIMIT || !ids.every(positiveId)) {
    throw new HttpsError('invalid-argument', 'Invalid workout lookup request.');
  }
  const { owner, session, readConnection } = await openWorkoutSession(request);
  const workouts: DeviceWorkout[] = [];
  const missing: number[] = [];
  for (const id of new Set(ids)) {
    const result = await session.getResult(id);
    if (result) workouts.push(projectWorkout(result, owner));
    else missing.push(id);
  }
  await readConnection();
  return { workouts, missing };
});

export const readLogbookFirstName = onCall<{ connectionId: string }>({
  secrets: concept2Secrets,
}, async request => {
  const { owner, session, readConnection } = await openWorkoutSession(request);
  const { id, firstName } = await session.getUser();
  if (id !== owner || await readConnection() !== owner) throw reauthRequired();
  return { firstName };
});
