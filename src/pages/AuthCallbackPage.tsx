import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { reportBrowserEvent } from '../services/browserTelemetry';
import { useAuth } from '../hooks/useAuth';
import { AppFooter, Brand } from '../components/Brand';
import { LoadingSpinner } from '../components/LoadingSpinner';

export function AuthCallbackPage() {
  const { user, loading, completeConnection, refreshHistory } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const attempt = useRef<Promise<void> | null>(null);
  const initialParams = useRef(params);

  useEffect(() => {
    window.history.replaceState(window.history.state, '', '/auth/callback');
  }, []);

  useEffect(() => {
    if (loading) return;
    const query = initialParams.current;
    const code = query.get('code');
    const state = query.get('state');
    if (!user) {
      reportBrowserEvent('oauth_session_lost');
      setError('Your PB Dash session was lost. Start the Concept2 connection again.');
      return;
    }
    if (query.has('error') || !code || !state) {
      reportBrowserEvent('oauth_callback_incomplete');
      setError('Concept2 didn’t complete the connection. You can try again from your dashboard.');
      return;
    }
    let current = true;
    attempt.current ??= completeConnection(code, state).then(() => { void refreshHistory().catch(() => {}); });
    attempt.current.then(
      () => { if (current) navigate('/dashboard', { replace: true }); },
      () => {
        if (!current) return;
        reportBrowserEvent('oauth_callback_failed');
        setError('Couldn’t verify your Concept2 connection. Start the connection again.');
      },
    );
    return () => { current = false; };
  }, [user, loading, navigate, completeConnection, refreshHistory]);

  return (
    <div className="pb-app">
      <header className="pb-header"><div className="pb-wrap pb-mast"><Brand to="/" /></div></header>
      <main className="pb-wrap pb-main pb-page-status">
        <div className="pb-status-card pb-concept2-status" role={error ? 'alert' : 'status'}>
          {error ? <AlertTriangle aria-hidden="true" /> : <LoadingSpinner size="lg" />}
          <h1>{error ? 'Couldn’t connect Concept2' : 'Connecting Concept2'}</h1>
          {error && <><p>{error}</p><Link className="pb-button pb-primary" to={user ? '/dashboard' : '/'}>Continue to PB Dash</Link></>}
        </div>
      </main>
      <AppFooter />
    </div>
  );
}
