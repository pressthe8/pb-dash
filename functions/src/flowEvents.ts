import { info } from 'firebase-functions/logger';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

export function recordFlowEvent(event: 'oauth_failed' | 'connected' | 'reconnected' | 'initial_import_completed' | 'account_link_collision') {
  info('PB Dash flow event', { event });
}

export const reportFlowEvent = onCall<{ event?: string }>(request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Restore your PB Dash session first.');
  const event = request.data?.event;
  if (event !== 'initial_import_completed' && event !== 'account_link_collision') {
    throw new HttpsError('invalid-argument', 'Unknown flow event.');
  }
  recordFlowEvent(event);
});
