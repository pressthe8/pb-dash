const assert = require('node:assert/strict');
const projectId = 'demo-pb-dash';
const { resolve } = require('node:path');
const { createRequire } = require('node:module');
for (const key of ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST']) {
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env[key] ?? '')) {
    throw new Error('Start this test with the local Firebase Auth and Firestore emulators.');
  }
}
if (process.env.GCLOUD_PROJECT !== projectId) throw new Error('Expected the demo-pb-dash emulator project.');
const root = createRequire(resolve(__dirname, '../../package.json'));
process.env.CONCEPT2_CLIENT_ID = 'test-only';
process.env.CONCEPT2_CLIENT_SECRET = 'test-only';
process.env.GUEST_ENTRY_ENABLED = 'true';
const sdkApp = root('firebase/app');
const authSdk = root('firebase/auth');
const dbSdk = root('firebase/firestore');
const app = sdkApp.initializeApp({ projectId, apiKey: 'test-only' });
const auth = authSdk.getAuth(app);
authSdk.connectAuthEmulator(auth, 'http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST);
const client = dbSdk.getFirestore(app);
const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
dbSdk.connectFirestoreEmulator(client, host, Number(port));
const fn = require('../lib/index');
const fromFunctions = createRequire(resolve(__dirname, '../package.json'));
const { getFirestore, Timestamp } = fromFunctions('firebase-admin/firestore');
const server = getFirestore();
const adminAuth = fromFunctions('firebase-admin/auth').getAuth();
const originalFetch = global.fetch;
const workout = { id: 1, user_id: 42, date: '2026-12-01 10:00:00', type: 'rower', distance: 2000, time: 4000, comments: 'private' };
let logbookOwner = 42;
global.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.host !== 'log-dev.concept2.com') return originalFetch(input, init);
  if (url.pathname === '/oauth/access_token') return Response.json({ access_token: 'test-access', refresh_token: 'test-refresh', expires_in: 3600 });
  if (url.pathname === '/api/users/me') return Response.json({ data: { id: logbookOwner } });
  if (url.pathname === '/api/users/me/results/7') return new Response('', { status: 404 });
  if (url.pathname === '/api/users/me/results') {
    const data = logbookOwner === 42 ? [workout] : [];
    return Response.json({ data, meta: { pagination: { total: data.length, total_pages: data.length, current_page: 1 } } });
  }
  throw Error('Unexpected Concept2 request');
};

async function verify() {
  const guest = (await authSdk.signInAnonymously(auth)).user;
  const uid = guest.uid;
  const request = async data => ({ data, auth: { uid: auth.currentUser.uid, token: await adminAuth.verifyIdToken(await auth.currentUser.getIdToken()) } });
  await assert.rejects(dbSdk.setDoc(dbSdk.doc(client, 'users', uid), { season_view: false }), /permission/i);
  const catalogue = server.collection('pr_types').doc('2k_row');
  await catalogue.set({ activity_key: '2k_row', sport: 'rower', metric_type: 'time', target_distance: 2000, activity_name: '2K Row', is_active: true, display_order: 1 });
  const begin = async () => {
    const response = await fn.beginConcept2Connection.run(await request({ redirectUri: 'http://localhost:5173/auth/callback' }));
    return new URL(response.authorizationUrl).searchParams.get('state');
  };
  const state = await begin();
  const conn = await fn.completeConcept2Connection.run(await request({ code: 'fixture', state }));
  assert.equal(conn.concept2UserId, 42);
  await assert.rejects(fn.completeConcept2Connection.run(await request({ code: 'fixture', state })), /expired/i);
  const page = await fn.readWorkoutPage.run(await request({ connectionId: conn.connectionId, page: 1 }));
  assert.equal('comments' in page.workouts[0], false);
  assert.equal(page.workouts[0].id, 1);
  assert.equal(page.catalogue.events[0].activity_key, '2k_row');
  assert.deepEqual(await fn.lookupWorkouts.run(await request({ connectionId: conn.connectionId, ids: [7] })), { workouts: [], missing: [7] });
  assert.equal((await server.doc('users/' + uid).get()).exists, false);
  assert.deepEqual(await server.doc('users/' + uid).listCollections(), []);

  logbookOwner = 43;
  const replacement = await fn.completeConcept2Connection.run(await request({ code: 'fixture', state: await begin() }));
  assert.equal(replacement.concept2UserId, 43);
  await assert.rejects(fn.readWorkoutPage.run(await request({ connectionId: conn.connectionId, page: 1 })), /reconnect/i);
  const empty = await fn.readWorkoutPage.run(await request({ connectionId: replacement.connectionId, page: 1 }));
  assert.deepEqual(empty.workouts, []);

  const email = 'guest-' + Date.now() + '@example.test';
  const password = 'fixture-password';
  const result = await authSdk.linkWithCredential(guest, authSdk.EmailAuthProvider.credential(email, password));
  assert.equal(result.user.uid, uid);
  await result.user.getIdToken(true);
  await dbSdk.setDoc(dbSdk.doc(client, 'users', uid), { season_view: false, default_sport: 'bike' });
  await assert.rejects(dbSdk.setDoc(dbSdk.doc(client, 'users', uid, 'results', '1'), { distance: 1 }), /permission/i);
  assert.equal((await fn.getConcept2Connection.run(await request())).connectionId, replacement.connectionId);

  await authSdk.signOut(auth);
  const recovered = (await authSdk.signInWithEmailAndPassword(auth, email, password)).user;
  assert.equal(recovered.uid, uid);
  const prefs = await dbSdk.getDoc(dbSdk.doc(client, 'users', uid));
  assert.equal(prefs.data().default_sport, 'bike');
  assert.equal((await fn.getConcept2Connection.run(await request())).concept2UserId, 43);

  await authSdk.signOut(auth);
  const other = (await authSdk.signInAnonymously(auth)).user;
  await assert.rejects(authSdk.linkWithCredential(other, authSdk.EmailAuthProvider.credential(email, password)), /email-already-in-use|credential-already-in-use/);
  assert.equal(auth.currentUser.uid, other.uid);
  const provisioned = await fn.completeConcept2Connection.run(await request({ code: 'fixture', state: await begin() }));
  await server.doc('user_tokens/user_' + other.uid).update({ guest_expires_at: Timestamp.fromMillis(Date.now() - 1000) });
  const expired = await fn.getConcept2Connection.run(await request());
  assert.equal(expired.connected, false);
  assert.equal(expired.reconnectRequired, true);
  assert.equal(expired.connectionId, provisioned.connectionId);
  assert.equal((await server.doc('user_tokens/user_' + other.uid).get()).get('refresh_token'), undefined);

  const mockGoogleId = JSON.stringify({ sub: 'google-fixture', email: 'google@example.test', email_verified: true });
  const linkedGoogle = await authSdk.linkWithCredential(other, authSdk.GoogleAuthProvider.credential(mockGoogleId));
  assert.equal(linkedGoogle.user.uid, other.uid);
  assert.equal(linkedGoogle.user.isAnonymous, false);
  console.log('Emulators verified guest OAuth, owner isolation, empty Logbook, Firestore rules, email and Google linking, recovery, collisions, and expired credentials.');
}
verify().then(() => process.exit(0)).catch(error => { console.error(error); process.exit(1); });
