import { useState, useEffect, useRef, useCallback, createContext, useContext } from 'react';
import {
  type User, EmailAuthProvider, GoogleAuthProvider, linkWithCredential, linkWithPopup,
  onAuthStateChanged, sendPasswordResetEmail, signInAnonymously, signInWithEmailAndPassword,
  signInWithPopup, signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth } from '../config/firebase';
import type { ConnectionStatus } from '../../functions/src/types';
import { reportBrowserEvent } from '../services/browserTelemetry';
import { cloud, needsReconnect } from '../services/cloudFunctions';
import { clearHistory, commitHistory, forgetTemporaryHistory, HistoryChanged, readHistory } from '../services/deviceHistory';
import { fetchHistory, type HistorySnapshot } from '../../functions/src/historySync';
import { clearPreferences, defaultPreferences, loadPreferences, savePreferences, type Preferences } from '../services/preferences';

export const guestEntryEnabled = import.meta.env.VITE_GUEST_ENTRY_ENABLED === 'true';

const disconnected: ConnectionStatus = {
  connected: false, reconnectRequired: false, concept2UserId: null, connectionId: null,
};

interface SyncSummary {
  addedCount: number;
  updatedCount: number;
  removedCount: number;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  guest: boolean;
  connection: ConnectionStatus;
  history: HistorySnapshot | null;
  historyError: string | null;
  temporaryHistory: boolean;
  progress: { done: number; total: number } | null;
  preferences: Preferences;
  updatePreferences: (preferences: Preferences) => Promise<void>;
  connect: () => Promise<void>;
  completeConnection: (code: string, state: string) => Promise<void>;
  refreshHistory: (reconcile?: boolean) => Promise<SyncSummary>;
  clearDeviceHistory: () => Promise<void>;
  disconnect: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  saveAccount: (email?: string, password?: string) => Promise<void>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}

export function useAuthProvider(): AuthContextType {
  const [user, setUser] = useState<User | null>(null);
  const [guest, setGuest] = useState(false);
  const [loading, setLoading] = useState(true);
  const [connection, setConnection] = useState(disconnected);
  const currentConnection = useRef(disconnected);
  const [history, setHistory] = useState<HistorySnapshot | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [temporaryHistory, setTemporaryHistory] = useState(false);
  const [progress, setProgress] = useState<AuthContextType['progress']>(null);
  const [preferences, setPreferences] = useState(defaultPreferences);
  const generation = useRef(0);
  const pending = useRef<Promise<SyncSummary> | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const startingGuest = useRef<ReturnType<typeof signInAnonymously> | null>(null);

  const updateConnection = useCallback((status: ConnectionStatus) => {
    currentConnection.current = status;
    setConnection(status);
  }, []);

  const invalidate = useCallback(() => {
    generation.current++;
    pending.current = null;
    setProgress(null);
  }, []);

  const refreshHistory = useCallback((reconcile = false): Promise<SyncSummary> => {
    if (pending.current) return pending.current;
    const uid = auth.currentUser?.uid;
    const { connectionId, concept2UserId, connected } = currentConnection.current;
    if (!uid || !connected || !connectionId || !concept2UserId) {
      return Promise.reject(new Error('Connect Concept2 before syncing workouts.'));
    }

    const started = generation.current;
    const stillCurrent = () => generation.current === started && auth.currentUser?.uid === uid;
    const assertCurrent = () => { if (!stillCurrent()) throw new HistoryChanged(); };
    setProgress({ done: 0, total: 0 });
    setHistoryError(null);

    const sync = (async () => {
      try {
        const { record } = await readHistory(uid);
        const previous = record?.snapshot?.owner === concept2UserId ? record.snapshot : undefined;
        const result = await fetchHistory(cloud, connectionId, concept2UserId, previous, reconcile, (done, total) => {
          if (stillCurrent()) setProgress({ done, total });
        }, assertCurrent);
        const status = await cloud.connection();
        assertCurrent();
        if (!status.connected || status.connectionId !== connectionId) throw new HistoryChanged();
        const temporary = await commitHistory(uid, result.snapshot, record?.revision, stillCurrent);
        assertCurrent();
        setHistory(result.snapshot);
        setTemporaryHistory(temporary);
        if (!temporary) channel.current?.postMessage({ uid, type: 'snapshot' });
        if (!previous) void cloud.report('initial_import_completed');
        return result;
      } catch (error) {
        if (stillCurrent()) {
          if (!(error instanceof HistoryChanged)) reportBrowserEvent('workout_sync_failed');
          if (error instanceof HistoryChanged || needsReconnect(error)) {
            const status = await cloud.connection().catch(() => null);
            const { record, temporary } = await readHistory(uid);
            if (!stillCurrent()) throw error;
            if (status) {
              updateConnection(needsReconnect(error) && status.connectionId === connectionId
                ? { ...status, connected: false, reconnectRequired: true } : status);
              setHistory(record?.snapshot?.owner === status.concept2UserId ? record.snapshot : null);
              setTemporaryHistory(temporary);
            } else if (needsReconnect(error)) {
              updateConnection({ ...currentConnection.current, connected: false, reconnectRequired: true });
            }
          }
          setHistoryError(needsReconnect(error) ? 'Reconnect Concept2 to refresh your workouts.'
            : error instanceof HistoryChanged ? error.message : 'Couldn’t finish syncing workouts. Try again.');
        }
        throw error;
      } finally {
        if (stillCurrent()) {
          setProgress(null);
          pending.current = null;
        }
      }
    })();
    pending.current = sync;
    return sync;
  }, [updateConnection]);

  useEffect(() => {
    let disposed = false;
    const unsubscribe = onAuthStateChanged(auth, async signedIn => {
      invalidate();
      const started = generation.current;
      const current = () => !disposed && generation.current === started && auth.currentUser?.uid === signedIn?.uid;
      setLoading(true);
      setUser(signedIn);
      setGuest(Boolean(signedIn?.isAnonymous));
      updateConnection(disconnected);
      setHistory(null);
      setTemporaryHistory(false);
      setHistoryError(null);
      setPreferences(defaultPreferences);
      try {
        if (!signedIn) return;
        const uid = signedIn.uid;
        const [status, saved, { record, temporary }] = await Promise.all([
          cloud.connection().catch(() => {
            reportBrowserEvent('connection_status_failed');
            return null;
          }),
          loadPreferences(signedIn).catch(() => defaultPreferences),
          readHistory(uid),
        ]);
        if (!current()) return;
        setPreferences(saved);
        const snapshot = record?.snapshot;
        if (status) updateConnection(status);
        setHistory(snapshot && (!status || snapshot.owner === status.concept2UserId) ? snapshot : null);
        setTemporaryHistory(temporary);
        if (!status) setHistoryError('Couldn’t check your Concept2 connection. Reload to try again.');
        if (status?.connected && window.location.pathname !== '/auth/callback') {
          void refreshHistory().catch(() => {});
        }
      } catch {
        if (current()) setHistoryError('Couldn’t check your Concept2 connection. Reload to try again.');
      } finally {
        if (current()) setLoading(false);
      }
    }, () => {
      if (!disposed) {
        reportBrowserEvent('session_restore_failed');
        setHistoryError('Couldn’t restore your PB Dash session. Reload to try again.');
        setLoading(false);
      }
    });

    const events = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('pb-dash-device');
    channel.current = events;
    if (events) events.onmessage = async ({ data }) => {
      const uid = auth.currentUser?.uid;
      if (!uid || uid !== data?.uid) return;
      if (data.type === 'snapshot' && pending.current) return;
      if (data.type === 'snapshot') forgetTemporaryHistory(uid);
      if (data.type === 'connection' || data.type === 'clear') {
        invalidate();
        forgetTemporaryHistory(uid);
        setHistory(null);
      }
      const started = generation.current;
      const [status, { record, temporary }] = await Promise.all([
        data.type === 'connection' ? cloud.connection().catch(() => disconnected) : Promise.resolve(currentConnection.current),
        readHistory(uid),
      ]);
      if (disposed || started !== generation.current || auth.currentUser?.uid !== uid) return;
      updateConnection(status);
      setHistory(data.type !== 'clear' && record?.snapshot?.owner === status.concept2UserId ? record.snapshot : null);
      setTemporaryHistory(temporary);
      setHistoryError(null);
    };

    return () => {
      disposed = true;
      invalidate();
      unsubscribe();
      events?.close();
      channel.current = null;
    };
  }, [invalidate, refreshHistory, updateConnection]);

  async function clearDeviceHistory(notify = true) {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    invalidate();
    setHistory(null);
    setHistoryError(null);
    const temporary = await clearHistory(uid);
    if (auth.currentUser?.uid === uid) setTemporaryHistory(temporary);
    if (notify) channel.current?.postMessage({ uid, type: 'clear' });
  }

  async function updatePreferences(next: Preferences) {
    const current = auth.currentUser;
    if (!current) return;
    setPreferences(next);
    await savePreferences(current, next);
  }

  return {
    user, loading, guest, connection, history, historyError, temporaryHistory, progress, preferences,
    updatePreferences, clearDeviceHistory, refreshHistory,
    connect: async () => {
      await auth.authStateReady();
      if (!auth.currentUser) {
        if (!guestEntryEnabled) throw new Error('New guest connections are temporarily paused.');
        startingGuest.current ??= signInAnonymously(auth).finally(() => { startingGuest.current = null; });
        try {
          await startingGuest.current;
        } catch (error) {
          reportBrowserEvent('guest_sign_in_failed');
          throw error;
        }
      }
      try {
        const { authorizationUrl } = await cloud.beginConnection();
        window.location.assign(authorizationUrl);
      } catch (error) {
        reportBrowserEvent('connection_start_failed');
        throw error;
      }
    },
    completeConnection: async (code, state) => {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('Your guest session was lost. Start the Concept2 connection again.');
      const status = await cloud.completeConnection(code, state);
      if (auth.currentUser?.uid !== uid) throw new HistoryChanged();
      invalidate();
      const { record } = await readHistory(uid);
      if (auth.currentUser?.uid !== uid) throw new HistoryChanged();
      if (record?.snapshot && record.snapshot.owner !== status.concept2UserId) await clearHistory(uid);
      updateConnection(status);
      setHistory(record?.snapshot?.owner === status.concept2UserId ? record.snapshot : null);
      channel.current?.postMessage({ uid, type: 'connection' });
    },
    disconnect: async () => {
      const uid = auth.currentUser?.uid;
      if (!uid) return;
      invalidate();
      await cloud.disconnect();
      if (auth.currentUser?.uid !== uid) return;
      updateConnection(disconnected);
      try {
        await clearDeviceHistory(false);
      } finally {
        channel.current?.postMessage({ uid, type: 'connection' });
      }
    },
    deleteAccount: async () => {
      const uid = auth.currentUser?.uid;
      if (!uid) return;
      await clearDeviceHistory();
      await cloud.deleteAccount(uid);
      clearPreferences(uid);
      channel.current?.postMessage({ uid, type: 'connection' });
      if (auth.currentUser?.uid === uid) await firebaseSignOut(auth);
    },
    signInWithGoogle: async () => { await signInWithPopup(auth, new GoogleAuthProvider()); },
    signInWithEmail: async (email, password) => { await signInWithEmailAndPassword(auth, email, password); },
    resetPassword: email => sendPasswordResetEmail(auth, email),
    saveAccount: async (email, password) => {
      const current = auth.currentUser;
      if (!current?.isAnonymous) return;
      const result = email && password
        ? await linkWithCredential(current, EmailAuthProvider.credential(email, password))
        : await linkWithPopup(current, new GoogleAuthProvider());
      setGuest(false);
      await result.user.getIdToken(true);
      await Promise.all([cloud.connection(), savePreferences(result.user, preferences)]);
    },
    signOut: async () => {
      const uid = auth.currentUser?.uid;
      invalidate();
      if (uid) forgetTemporaryHistory(uid);
      await firebaseSignOut(auth);
    },
  };
}
