import React, { lazy, Suspense, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { User, RefreshCw, History, Unlink, Trash2, AlertTriangle, Settings, Shield, LogOut } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { usePersonalRecords } from '../hooks/usePersonalRecords';
import { SaveAccount } from '../components/SaveAccount';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { WorkoutPrivacyNotice } from '../components/ConnectConcept2';
import { SPORT_MAPPING } from '../types/personalRecords';
import { asErgSport } from '../../functions/src/workoutSport';

const PRImageGenerator = lazy(() => import('../components/PRImageGenerator').then(module => ({ default: module.PRImageGenerator })));

export function ProfilePage() {
  const {
    user, guest, connection, history, historyError, temporaryHistory, progress, preferences, updatePreferences,
    refreshHistory, clearDeviceHistory, disconnect, deleteAccount, signOut,
  } = useAuth();
  const { events, stats } = usePersonalRecords();
  const [action, setAction] = useState<'sync' | 'reconcile' | 'preferences' | null>(null);
  const [dialog, setDialog] = useState<'clear' | 'disconnect' | 'delete' | null>(null);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const [dialogError, setDialogError] = useState('');
  const selectedSport = preferences.default_sport ?? 'rower';
  const localStats = stats.filter(stat => events.some(event =>
    event.activity_key === stat.activity_key && asErgSport(event.sport) === selectedSport));

  async function sync(reconcile: boolean) {
    setAction(reconcile ? 'reconcile' : 'sync');
    setFeedback(null);
    try {
      const { addedCount, updatedCount, removedCount } = await refreshHistory(reconcile);
      setFeedback({ text: addedCount || updatedCount || removedCount
        ? `Workout history synced. ${addedCount} added, ${updatedCount} updated, ${removedCount} removed.`
        : 'Workout history is up to date.' });
    } catch {
      setFeedback({ text: 'Couldn’t sync your workout history. Try again.', error: true });
    } finally {
      setAction(null);
    }
  }

  async function changePreferences(next: typeof preferences) {
    setAction('preferences');
    setFeedback(null);
    try {
      await updatePreferences(next);
    } catch {
      setFeedback({ text: 'Couldn’t sync your settings. Try saving again.', error: true });
    } finally {
      setAction(null);
    }
  }

  async function confirmAction() {
    setBusy(true);
    setDialogError('');
    try {
      if (dialog === 'clear') await clearDeviceHistory();
      if (dialog === 'disconnect') await disconnect();
      if (dialog === 'delete') await deleteAccount();
      setDialog(null);
      setFeedback({ text: dialog === 'clear' ? 'Workout data was cleared from this device.' : 'Concept2 disconnected.' });
    } catch {
      setDialogError('Couldn’t complete this action. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function openDialog(next: typeof dialog) {
    setDialogError('');
    setConfirm('');
    setDialog(next);
  }

  const syncDisabled = !connection.connected || !!progress || !!action;
  const title = dialog === 'clear' ? 'Clear workout data on this device?'
    : dialog === 'disconnect' ? 'Disconnect Concept2?' : 'Delete PB Dash account?';

  return (
    <div className="pb-profile">
      <section className="pb-profile-hero pb-grid-surface">
        <div>
          <h1>Profile</h1>
          <div className="pb-profile-identity">
            <span className="pb-avatar">{user?.photoURL ? <img src={user.photoURL} alt="" /> : <User size={22} aria-hidden="true" />}</span>
            <div><strong>{guest ? 'Guest' : user?.displayName || 'Athlete'}</strong><p>{user?.email}</p></div>
          </div>
        </div>
        {!guest && <button type="button" className="pb-button" onClick={() => void signOut().catch(() => {
          setFeedback({ text: 'Couldn’t sign out. Try again.', error: true });
        })}><LogOut size={16} aria-hidden="true" /> Sign out</button>}
      </section>

      <section className="pb-panel pb-settings" aria-labelledby="workout-data-heading">
        <header className="pb-settings-title"><RefreshCw size={20} aria-hidden="true" /><h2 id="workout-data-heading">Workout data</h2></header>
        <dl className="pb-profile-facts">
          <div><dt>Concept2 user ID</dt><dd>{connection.concept2UserId ?? '—'}</dd></div>
          <div><dt>Last sync on this device</dt><dd>{history ? new Date(history.cursor).toLocaleString() : 'Never'}</dd></div>
          <div><dt>Storage</dt><dd>{temporaryHistory ? 'This session' : 'This browser'}</dd></div>
        </dl>
        {!connection.connected && <div className="pb-setting-row"><p>{history
          ? 'Your last synced workout history is available on this device.' : 'Connect your Logbook to load workouts.'}</p>
          <Link className="pb-button pb-primary" to="/dashboard">{connection.reconnectRequired ? 'Reconnect Concept2' : 'Connect Concept2'}</Link>
        </div>}
        <div className="pb-setting-row">
          <div><h3>Workout updates</h3><p>Import new and edited workouts from your Logbook.</p></div>
          <button type="button" className="pb-button pb-primary" disabled={syncDisabled} onClick={() => void sync(false)}>
            {action === 'sync' ? <LoadingSpinner size="sm" /> : <RefreshCw size={16} aria-hidden="true" />} Sync workouts
          </button>
        </div>
        <div className="pb-setting-row">
          <div><h3>Edited or deleted workouts</h3><p>Check your entire Logbook and update personal bests after a deletion.</p></div>
          <button type="button" className="pb-button" disabled={syncDisabled} onClick={() => void sync(true)}>
            {action === 'reconcile' ? <LoadingSpinner size="sm" /> : <History size={16} aria-hidden="true" />} Sync edits and deletions
          </button>
        </div>
        {progress && <div className="pb-setting-row" role="status"><p>{progress.total
          ? `Checked ${progress.done} of ${progress.total} pages` : 'Reading your Logbook…'}</p></div>}
        {(feedback || historyError) && <div className="pb-setting-row">
          <p className={feedback?.error || historyError ? 'pb-feedback pb-error' : 'pb-feedback'} role={feedback?.error || historyError ? 'alert' : 'status'}>{feedback?.text ?? historyError}</p>
        </div>}
      </section>

      <section className="pb-panel pb-settings" aria-labelledby="preferences-title">
        <header className="pb-settings-title"><Settings size={20} aria-hidden="true" /><h2 id="preferences-title">Training preferences</h2></header>
        <div className="pb-setting-row">
          <div><h3>Default machine</h3><p>Choose which machine to show when you first open the dashboard.</p></div>
          <div className="pb-switch" role="group" aria-label="Default machine">
            {(['rower', 'bike', 'skierg'] as const).map(sport => (
              <button type="button" key={sport} disabled={action === 'preferences'} aria-pressed={selectedSport === sport}
                onClick={() => void changePreferences({ ...preferences, default_sport: sport })}>{SPORT_MAPPING[sport]}</button>
            ))}
          </div>
        </div>
        <div className="pb-setting-row">
          <div><h3>Record periods</h3><p>Group personal bests by training season or calendar year.</p></div>
          <div className="pb-switch" role="group" aria-label="Record periods">
            <button type="button" disabled={action === 'preferences'} aria-pressed={preferences.season_view} onClick={() => void changePreferences({ ...preferences, season_view: true })}>Season</button>
            <button type="button" disabled={action === 'preferences'} aria-pressed={!preferences.season_view} onClick={() => void changePreferences({ ...preferences, season_view: false })}>Year</button>
          </div>
        </div>
      </section>

      {localStats.length > 0 && <Suspense fallback={<p className="pb-panel pb-records-empty" role="status">Loading image tools…</p>}>
        <PRImageGenerator key={selectedSport} prStats={localStats} selectedSport={selectedSport} userDisplayName={user?.displayName || 'Athlete'} />
      </Suspense>}

      <SaveAccount />

      <section className="pb-panel pb-settings" aria-labelledby="privacy-title">
        <header className="pb-settings-title"><Shield size={20} aria-hidden="true" /><h2 id="privacy-title">Data &amp; privacy</h2></header>
        <div className="pb-setting-row">
          <div>
            <WorkoutPrivacyNotice />
            <p>Concept2 keeps the original workouts. Your browser can remove its copy or you can clear it here. A new device downloads a fresh copy. A saved account carries your training settings and connection across devices.</p>
          </div>
          <button type="button" className="pb-button" onClick={() => openDialog('clear')}>Clear workout data on this device</button>
        </div>
      </section>

      <section className="pb-panel pb-settings pb-risk" aria-labelledby="account-actions-title">
        <header className="pb-settings-title"><AlertTriangle size={20} aria-hidden="true" /><h2 id="account-actions-title">Account actions</h2></header>
        <div className="pb-setting-row">
          <div><h3>Disconnect Concept2</h3><p>Remove PB Dash’s access to your Logbook and clear workouts from this device.</p></div>
          <button type="button" className="pb-button pb-danger" disabled={!connection.connectionId}
            onClick={() => openDialog('disconnect')}><Unlink size={16} aria-hidden="true" /> Disconnect</button>
        </div>
        <div className="pb-setting-row">
          <div><h3>Delete PB Dash account</h3><p>Delete your connection, saved settings, and data on this device.</p></div>
          <button type="button" className="pb-button pb-danger" onClick={() => openDialog('delete')}><Trash2 size={16} aria-hidden="true" /> Delete account</button>
        </div>
      </section>

      {dialog && <ConfirmationDialog title={title} busy={busy} close={() => setDialog(null)}>
        <p>{dialog === 'clear' ? 'You can download your workouts again while Concept2 is connected.'
          : dialog === 'disconnect' ? 'You can reconnect and download your workouts again.'
          : 'This removes your PB Dash account and saved settings.'} Your original workouts stay in Concept2.</p>
        {dialog === 'delete' && <><label htmlFor="delete-confirmation">Type DELETE to confirm</label>
          <input className="pb-input" id="delete-confirmation" value={confirm} onChange={event => setConfirm(event.target.value)} disabled={busy} autoComplete="off" /></>}
        {dialogError && <p className="pb-feedback pb-error" role="alert">{dialogError}</p>}
        <div className="pb-dialog-actions">
          <button type="button" className="pb-button" disabled={busy} onClick={() => setDialog(null)}>Cancel</button>
          <button type="button" className="pb-button pb-danger" disabled={busy || (dialog === 'delete' && confirm !== 'DELETE')}
            onClick={() => void confirmAction()}>{busy ? 'Working…' : dialog === 'clear' ? 'Clear workouts' : dialog === 'disconnect' ? 'Disconnect' : 'Delete account'}</button>
        </div>
      </ConfirmationDialog>}
    </div>
  );
}

function ConfirmationDialog({ title, busy, close, children }: { title: string; busy: boolean; close: () => void; children: React.ReactNode }) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog className="pb-dialog" ref={dialog} aria-labelledby="pb-dialog-title" onCancel={event => {
      event.preventDefault();
      if (!busy) close();
    }}>
      <h2 id="pb-dialog-title">{title}</h2>
      {children}
    </dialog>
  );
}
