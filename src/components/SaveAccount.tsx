import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { FirebaseError } from 'firebase/app';
import { UserRound } from 'lucide-react';
import { cloud } from '../services/cloudFunctions';
import { useAuth } from '../hooks/useAuth';

export function SaveAccount() {
  const { guest, preferences, saveAccount, updatePreferences } = useAuth();
  const [showEmail, setShowEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [feedback, setFeedback] = useState('');

  async function link(email?: string, password?: string) {
    setBusy(true);
    setConflict(false);
    setFeedback('');
    try {
      if (guest) await saveAccount(email, password);
      else await updatePreferences(preferences);
      setFeedback('Your account and training settings are saved.');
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

  return (
    <section className="pb-panel pb-settings" aria-labelledby="account-heading">
      <header className="pb-settings-title"><UserRound size={20} aria-hidden="true" /><h2 id="account-heading">{guest ? 'Save my account' : 'Saved account'}</h2></header>
      <div className="pb-setting-row pb-account-link-row">
        <div>
          <p>{guest ? 'Add a sign-in to keep your Concept2 connection and training settings across devices. Saving an account is free.'
            : 'Your Concept2 connection and training settings are available on other devices after you sign in.'}</p>
          {feedback && <p className="pb-feedback" role="status">{feedback}</p>}
          {conflict && <p className="pb-feedback pb-error" role="alert">That sign-in already belongs to a PB Dash account. Signing in opens that account with its own settings and Concept2 connection.</p>}
        </div>
        {conflict ? <div className="pb-account-link-actions">
          <Link to="/login" className="pb-button pb-primary">Sign in to the existing account</Link>
          <button className="pb-button" type="button" onClick={() => setConflict(false)}>Continue as guest</button>
        </div> : guest ? <div className="pb-account-link-actions">
          <button className="pb-button pb-primary" type="button" disabled={busy} onClick={() => void link()}>Link Google</button>
          <button className="pb-button" type="button" disabled={busy} aria-expanded={showEmail} onClick={() => setShowEmail(!showEmail)}>Link email</button>
        </div> : feedback.startsWith('Couldn’t') && <button className="pb-button" type="button" disabled={busy} onClick={() => void link()}>Retry saving settings</button>}
      </div>
      {showEmail && guest && !conflict && <form className="pb-auth-form pb-account-link-form" onSubmit={submit}>
        <div><label htmlFor="link-email">Email address</label><input id="link-email" name="email" autoComplete="email" type="email" required disabled={busy} /></div>
        <div><label htmlFor="link-password">Password</label><input id="link-password" name="password" autoComplete="new-password" type="password" minLength={6} required disabled={busy} /></div>
        <button className="pb-button pb-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save with email'}</button>
      </form>}
    </section>
  );
}
