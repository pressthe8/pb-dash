import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { FirebaseError } from 'firebase/app';
import { Check, UserRound } from 'lucide-react';
import { cloud } from '../services/cloudFunctions';
import { useAuth } from '../hooks/useAuth';

export function SaveAccount() {
  const { guest, preferences, saveAccount, updatePreferences } = useAuth();
  const [showEmail, setShowEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [savedNow, setSavedNow] = useState(false);

  async function link(email?: string, password?: string) {
    setBusy(true);
    setConflict(false);
    setFeedback('');
    try {
      if (guest) await saveAccount(email, password);
      else await updatePreferences(preferences);
      setSavedNow(true);
    } catch (error) {
      if (error instanceof FirebaseError && ['auth/credential-already-in-use', 'auth/email-already-in-use',
        'auth/account-exists-with-different-credential'].includes(error.code)) {
        setConflict(true);
        void cloud.report('account_link_collision');
      } else {
        setFeedback(error instanceof FirebaseError && error.code === 'auth/weak-password'
          ? 'Choose a stronger password and try again.' : 'Couldn’t finish saving. Try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void link(String(data.get('email')), String(data.get('password')));
  }

  if (!guest) {
    return (
      <section className="pb-panel pb-saved-account" aria-labelledby="account-heading">
        <div className="pb-saved-account-row">
          <span className="pb-saved-account-icon"><Check size={17} aria-hidden="true" /></span>
          <div>
            <h2 id="account-heading">Saved account</h2>
            <p>Sign in on another device to access your connection and settings.</p>
          </div>
        </div>
        <span className="sr-only" role="status">{savedNow ? 'Account and settings saved.' : ''}</span>
        {busy && <p role="status">Saving training settings…</p>}
        {feedback && (
          <div className="pb-account-link-actions">
            <p className="pb-feedback pb-error" role="alert">{feedback}</p>
            <button className="pb-button" type="button" disabled={busy} onClick={() => void link()}>Retry saving settings</button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="pb-panel pb-settings" aria-labelledby="account-heading">
      <header className="pb-settings-title"><UserRound size={20} aria-hidden="true" /><h2 id="account-heading">Save my account</h2></header>
      <div className="pb-setting-row pb-account-link-row">
        <div>
          <p>Add a sign-in to keep your Concept2 connection and training settings across devices. Saving an account is free.</p>
          {feedback && <p className="pb-feedback pb-error" role="alert">{feedback}</p>}
          {conflict && <p className="pb-feedback pb-error" role="alert">That sign-in already belongs to a PB Dash account. Signing in opens that account with its own settings and Concept2 connection.</p>}
        </div>
        {conflict ? <div className="pb-account-link-actions">
          <Link to="/login" className="pb-button pb-primary">Sign in to the existing account</Link>
          <button className="pb-button" type="button" onClick={() => setConflict(false)}>Continue as guest</button>
        </div> : <div className="pb-account-link-actions">
          <button className="pb-button pb-primary" type="button" disabled={busy} onClick={() => void link()}>Link Google</button>
          <button className="pb-button" type="button" disabled={busy} aria-expanded={showEmail} onClick={() => setShowEmail(!showEmail)}>Link email</button>
        </div>}
      </div>
      {showEmail && !conflict && <form className="pb-auth-form pb-account-link-form" onSubmit={submit}>
        <div><label htmlFor="link-email">Email address</label><input id="link-email" name="email" autoComplete="email" type="email" required disabled={busy} /></div>
        <div><label htmlFor="link-password">Password</label><input id="link-password" name="password" autoComplete="new-password" type="password" minLength={6} required disabled={busy} /></div>
        <button className="pb-button pb-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save with email'}</button>
      </form>}
    </section>
  );
}
