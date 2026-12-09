import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { concept2TokenRef } from './concept2Tokens';
import { notifyFirstLogbookImport, slackWebhookUrl } from './slackNotifications';
import { info } from 'firebase-functions/logger';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

export function recordFlowEvent(event: 'oauth_failed' | 'connected' | 'reconnected' | 'initial_import_completed' | 'account_link_collision') {
  info('PB Dash flow event', { event });
}

export const reportFlowEvent = onCall<{ event?: string }>({ secrets: [slackWebhookUrl] }, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Restore your PB Dash session first.');
  const event = request.data?.event;
  if (event !== 'initial_import_completed' && event !== 'account_link_collision') {
    throw new HttpsError('invalid-argument', 'Unknown flow event.');
  }
  recordFlowEvent(event);
  if (event !== 'initial_import_completed') return;

  const ref = concept2TokenRef(request.auth.uid);
  const claimed = await getFirestore().runTransaction(async tx => {
    const connection = await tx.get(ref);
    if (!connection.get('connection_id') || connection.get('deleted_at') ||
        connection.get('first_import_alert_claimed_at')) return false;
    tx.update(ref, { first_import_alert_claimed_at: FieldValue.serverTimestamp() });
    return true;
  });
  if (claimed) await notifyFirstLogbookImport(request.rawRequest.ip, request.rawRequest.get('user-agent'));
});
