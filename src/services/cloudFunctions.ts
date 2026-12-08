import { httpsCallable } from 'firebase/functions';
import { functions } from '../config/firebase';
import type { Catalogue, ConnectionStatus, DeviceWorkout } from '../../functions/src/types';

function call<Input, Output>(name: string, data: Input, timeout?: number): Promise<Output> {
  return httpsCallable<Input, Output>(functions, name, timeout ? { timeout } : undefined)(data)
    .then(result => result.data);
}

export const cloud = {
  beginConnection: () => call<{ redirectUri: string }, { authorizationUrl: string }>(
    'beginConcept2Connection', { redirectUri: window.location.origin + '/auth/callback' },
  ),
  completeConnection: (code: string, state: string) =>
    call<{ code: string; state: string }, ConnectionStatus>('completeConcept2Connection', { code, state }),
  connection: () => call<void, ConnectionStatus>('getConcept2Connection', undefined),
  readLogbookFirstName: (connectionId: string) =>
    call<{ connectionId: string }, { firstName: string | null }>('readLogbookFirstName', { connectionId }),
  disconnect: () => call<void, void>('disconnectConcept2', undefined),
  readPage: (connectionId: string, page: number, updatedAfter?: string) =>
    call<{ connectionId: string; page: number; updatedAfter?: string }, {
      workouts: DeviceWorkout[]; totalPages: number; total: number; catalogue: Catalogue | null; serverTime: string;
    }>('readWorkoutPage', { connectionId, page, ...(updatedAfter ? { updatedAfter } : {}) }),
  lookup: (connectionId: string, ids: number[]) =>
    call<{ connectionId: string; ids: number[] }, { workouts: DeviceWorkout[]; missing: number[] }>(
      'lookupWorkouts', { connectionId, ids }, 130_000,
    ),
  report: (event: 'initial_import_completed' | 'account_link_collision') =>
    call<{ event: string }, void>('reportFlowEvent', { event }).catch(() => {}),
  deleteAccount: (userId: string) => call<{ userId: string }, void>('deleteUserAccountFunction', { userId }, 310_000),
};

export function needsReconnect(error: unknown) {
  return typeof error === 'object' && error !== null && 'details' in error &&
    (error.details as { reason?: string } | null)?.reason === 'REAUTH_REQUIRED';
}
