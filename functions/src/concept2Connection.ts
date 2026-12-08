import { randomBytes, randomUUID } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { defineBoolean } from 'firebase-functions/params';
import { CallableRequest, HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { requireActiveAccount } from './accountDeletionState';
import { Concept2ApiService, concept2AuthorizationUrl, concept2ClientId, concept2Secrets } from './concept2ApiService';
import { concept2TokenRef } from './concept2Tokens';
import { recordFlowEvent } from './flowEvents';
import { notifyLogbookConnection, slackWebhookUrl } from './slackNotifications';
import type { ConnectionStatus } from './types';

const db = getFirestore();
const callbackLifetimeMs = 10 * 60 * 1000;
const day = 86_400_000;
const expiredGuestCredentials = () => ({
  access_token: FieldValue.delete(), refresh_token: FieldValue.delete(), refresh_lease: FieldValue.delete(),
  guest_expires_at: FieldValue.delete(), deleted_at: FieldValue.serverTimestamp(),
});
const guestEntry = defineBoolean('GUEST_ENTRY_ENABLED', { default: false });

function uidFor(request: CallableRequest): string {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Restore your PB Dash session first.');
  return request.auth.uid;
}

function callbackIsAllowed(callback: unknown): callback is string {
  const project = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT;
  const callbacks = project === 'pb-dash'
    ? ['https://pbdash.pressthe8.com/auth/callback']
    : [
      'http://localhost:5173/auth/callback',
      'https://dev--pb-dash.netlify.app/auth/callback',
      'https://pbdash.pages.dev/auth/callback',
      'https://dev.pbdash.pages.dev/auth/callback',
    ];
  return typeof callback === 'string' && callbacks.includes(callback);
}

export function concept2AttemptRef(uid: string) {
  return db.collection('concept2_oauth_states').doc(uid);
}

export function guestAccessRef(uid: string) {
  return db.collection('guest_access').doc(uid);
}

function isGuest(request: CallableRequest) {
  return request.auth?.token.firebase.sign_in_provider === 'anonymous';
}

function connectionStatus(data?: FirebaseFirestore.DocumentData): ConnectionStatus {
  const connectionId = typeof data?.connection_id === 'string' ? data.connection_id : null;
  const concept2UserId = Number.isSafeInteger(data?.concept2_user_id) ? data.concept2_user_id as number : null;
  const connected = Boolean(connectionId && concept2UserId && data?.access_token && data.refresh_token && !data.deleted_at);
  return {
    connected, concept2UserId, connectionId,
    reconnectRequired: !connected && Boolean(data),
  };
}

export const beginConcept2Connection = onCall<{ redirectUri: string }>({ secrets: [concept2ClientId] }, async request => {
  const uid = uidFor(request);
  const redirectUri = request.data?.redirectUri;
  if (!callbackIsAllowed(redirectUri)) {
    throw new HttpsError('invalid-argument', 'This PB Dash address is not registered for Concept2 sign-in.');
  }
  const state = randomBytes(32).toString('base64url');
  const authorizationUrl = concept2AuthorizationUrl(redirectUri, state);
  await db.runTransaction(async tx => {
    await requireActiveAccount(tx, uid);
    const guest = isGuest(request);
    const access = guest ? await tx.get(guestAccessRef(uid)) : null;
    if (guest && !access?.exists && !guestEntry.value()) {
      throw new HttpsError('failed-precondition', 'New guest connections are temporarily paused.');
    }
    if (guest && !access?.exists) tx.set(guestAccessRef(uid), { createdAt: FieldValue.serverTimestamp() });
    tx.set(concept2AttemptRef(uid), { state, redirectUri, expiresAt: Date.now() + callbackLifetimeMs, used: false });
  });
  return { authorizationUrl };
});

async function completeConnection(request: CallableRequest<{ code: string; state: string }>) {
  const uid = uidFor(request);
  const { code, state } = request.data || {};
  if (typeof code !== 'string' || !code.trim() || code.length > 2048 ||
      typeof state !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(state)) {
    throw new HttpsError('invalid-argument', 'Concept2 did not return a valid connection.');
  }

  const ref = concept2AttemptRef(uid);
  const redirectUri = await db.runTransaction(async tx => {
    await requireActiveAccount(tx, uid);
    const attempt = (await tx.get(ref)).data();
    if (!attempt || attempt.state !== state || attempt.used || attempt.expiresAt <= Date.now() ||
        !callbackIsAllowed(attempt.redirectUri)) {
      throw new HttpsError('failed-precondition', 'This Concept2 connection has expired. Start the connection again.');
    }
    tx.update(ref, { used: true });
    return attempt.redirectUri;
  });

  const api = new Concept2ApiService();
  const tokens = await api.exchangeCode(code, redirectUri);
  const concept2UserId = await api.openSession(tokens, () => {
    throw new HttpsError('unavailable', 'Could not verify your new Concept2 connection.');
  }).getUserId();
  const connectionId = randomUUID();

  const reconnect = await db.runTransaction(async tx => {
    await requireActiveAccount(tx, uid);
    const current = (await tx.get(ref)).data();
    if (current?.state !== state) {
      throw new HttpsError('aborted', 'A newer Concept2 connection was started. Use that connection instead.');
    }
    const tokenRef = concept2TokenRef(uid);
    const previous = await tx.get(tokenRef);
    tx.set(tokenRef, {
      ...tokens,
      connection_id: connectionId,
      concept2_user_id: concept2UserId,
      updated_at: FieldValue.serverTimestamp(),
      ...(isGuest(request) ? { guest_expires_at: Timestamp.fromMillis(Date.now() + 90 * day) } : {}),
    });
    tx.delete(ref);
    return previous.exists;
  });
  recordFlowEvent(reconnect ? 'reconnected' : 'connected');
  await notifyLogbookConnection(reconnect);
  return { connected: true, reconnectRequired: false, connectionId, concept2UserId } satisfies ConnectionStatus;
}

export const completeConcept2Connection = onCall<{ code: string; state: string }>({
  secrets: [...concept2Secrets, slackWebhookUrl],
}, async request => {
  try {
    return await completeConnection(request);
  } catch (error) {
    if (request.auth) recordFlowEvent('oauth_failed');
    throw error;
  }
});

export const getConcept2Connection = onCall(async request => {
  const uid = uidFor(request);
  const ref = concept2TokenRef(uid);
  return db.runTransaction(async tx => {
    await requireActiveAccount(tx, uid);
    const data = (await tx.get(ref)).data();
    const status = connectionStatus(data);
    if (status.connected && data?.guest_expires_at) {
      const remaining = data.guest_expires_at.toMillis() - Date.now();
      if (!isGuest(request)) tx.update(ref, { guest_expires_at: FieldValue.delete() });
      else if (remaining <= 0) {
        tx.update(ref, expiredGuestCredentials());
        return { ...status, connected: false, reconnectRequired: true };
      } else if (remaining < 89 * day) {
        tx.update(ref, { guest_expires_at: Timestamp.fromMillis(Date.now() + 90 * day) });
      }
    }
    return status;
  });
});

export const disconnectConcept2 = onCall(async request => {
  const uid = uidFor(request);
  await db.runTransaction(async tx => {
    await requireActiveAccount(tx, uid);
    tx.delete(concept2AttemptRef(uid));
    tx.delete(concept2TokenRef(uid));
  });
});

export const expireGuestConnections = onSchedule('every 24 hours', async () => {
  const cutoff = Timestamp.now();
  const expired = await db.collection('user_tokens').where('guest_expires_at', '<=', cutoff).limit(200).get();
  for (const doc of expired.docs) {
    const uid = doc.id.slice('user_'.length);
    const user = await getAuth().getUser(uid).catch(error => {
      if (error.code !== 'auth/user-not-found') throw error;
      return null;
    });
    await db.runTransaction(async tx => {
      const current = await tx.get(doc.ref);
      const expiry = current.get('guest_expires_at');
      if (!expiry || expiry.toMillis() > cutoff.toMillis()) return;
      if (!user) tx.delete(doc.ref);
      else if (user.providerData.length) tx.update(doc.ref, { guest_expires_at: FieldValue.delete() });
      else tx.update(doc.ref, expiredGuestCredentials());
    });
  }

  const attempts = await db.collection('concept2_oauth_states').where('expiresAt', '<=', cutoff.toMillis()).limit(400).get();
  const batch = db.batch();
  for (const doc of attempts.docs) batch.delete(doc.ref, { lastUpdateTime: doc.updateTime });
  if (attempts.size) await batch.commit();
});
