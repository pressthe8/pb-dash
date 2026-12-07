import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { LoadingSpinner } from './LoadingSpinner';

export function WorkoutPrivacyNotice() {
  return (
    <div className="pb-workout-privacy">
      <h3>Your workout history stays on this device</h3>
      <p>PB Dash fetches your workouts from Concept2 through its server, then saves the workout history and calculates your personal bests in this browser. PB Dash keeps your connection credentials securely on its server so it can refresh your workouts.</p>
    </div>
  );
}

export function ConnectConcept2({ reconnect = false }: { reconnect?: boolean }) {
  const { connect } = useAuth();
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState('');

  async function start() {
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
