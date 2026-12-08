import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { LoadingSpinner } from './LoadingSpinner';

export function WorkoutPrivacyNotice() {
  return (
    <div className="pb-workout-privacy">
      <h3>Your workout history stays on this device</h3>
      <p>PB Dash fetches your workouts securely from the Concept2 logbook. They then stay in this browser to calculate your personal bests.</p>
      <p>However impressive they are, we don't need to store them too 😊</p>
    </div>
  );
}

export function ConnectConcept2({ reconnect = false, onStart }: { reconnect?: boolean; onStart?: () => void }) {
  const { connect } = useAuth();
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState('');

  async function start() {
    onStart?.();
    setConnecting(true);
    setError('');
    try {
      await connect();
    } catch {
      setError('Couldn’t start the Concept2 connection. Try again.');
      setConnecting(false);
    }
  }

  return (
    <>
      <button type="button" className="pb-button pb-primary" onClick={start} disabled={connecting}>
        {connecting ? 'Connecting…' : reconnect ? 'Reconnect Concept2' : 'Connect Concept2'}
        {connecting ? <LoadingSpinner size="sm" /> : <ArrowRight size={18} aria-hidden="true" />}
      </button>
      {error && <p className="pb-feedback pb-error" role="alert">{error}</p>}
    </>
  );
}
