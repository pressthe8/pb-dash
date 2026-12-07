import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { usePersonalRecords } from '../hooks/usePersonalRecords';
import { ConnectConcept2, WorkoutPrivacyNotice } from '../components/ConnectConcept2';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { TrainingRadar, WakeArt } from '../components/WorkoutArt';
import { PersonalBestsTableView } from '../components/PersonalBestsTableView';
import { type SportType, SPORT_MAPPING } from '../types/personalRecords';
import { formatDuration } from '../utils/timeFormatting';
import { asErgSport } from '../../functions/src/workoutSport';
import { REVIEW_PATH, REVIEW_TITLE } from '../features/rowingReview/reviewConfig';
import { Activity, AlertCircle, ArrowUpRight, Bike, Clock3, Link2, Mountain, Ruler, Waves } from 'lucide-react';

const sportIcons = { rower: Waves, bike: Bike, skierg: Mountain };
const sports = ['rower', 'bike', 'skierg'] as const;
const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

function ReviewCard() {
  return (
    <Link className="pb-review-card" to={REVIEW_PATH}>
      <WakeArt />
      <div className="pb-review-card-copy">
        <span className="pb-label">{REVIEW_TITLE}</span>
        <h2>Your year<br /><em>on the erg.</em></h2>
      </div>
      <span className="pb-review-card-link">Open review <ArrowUpRight size={17} aria-hidden="true" /></span>
    </Link>
  );
}

function measureDistance(meters: number, { roundDown = false } = {}) {
  const useKilometers = meters >= 1000;
  const distance = useKilometers ? meters / 1000 : meters;

  return {
    value: numberFormat.format(roundDown ? Math.floor(distance) : distance),
    unit: useKilometers ? 'km' : 'm',
  };
}

export function DashboardPage() {
  const { connection, history, historyError, temporaryHistory, progress, preferences, refreshHistory } = useAuth();
  const { events, stats } = usePersonalRecords();
  const [sport, setSport] = useState<SportType>();
  const workouts = history?.workouts ?? [];
  const selectedSport = sport ?? preferences.default_sport ??
    sports.reduce((best, option) => workouts.filter(result => asErgSport(result.type) === option).length >
      workouts.filter(result => asErgSport(result.type) === best).length ? option : best, sports[0] as SportType);
  const filteredResults = workouts.filter(workout => asErgSport(workout.type) === selectedSport);
  const filteredPREvents = events.filter(event => asErgSport(event.sport) === selectedSport);
  const activityKeys = new Set(filteredPREvents.map(event => event.activity_key));
  const filteredPRStats = stats.filter(stat => activityKeys.has(stat.activity_key));
  const totalDistance = filteredResults.reduce((total, workout) => total + workout.distance, 0);
  const totalTime = filteredResults.reduce((total, workout) => total + workout.time, 0);
  const metrics = [
    { label: 'Total workouts', icon: Activity, value: numberFormat.format(filteredResults.length), unit: '' },
    { label: 'Total distance', icon: Ruler, ...measureDistance(totalDistance, { roundDown: true }) },
    { label: 'Total time', icon: Clock3, value: formatDuration(totalTime), unit: '' },
    { label: 'Average distance', icon: Ruler, ...measureDistance(filteredResults.length ? totalDistance / filteredResults.length : 0) },
  ];
  const sync = () => { void refreshHistory().catch(() => {}); };
  const connectionUnavailable = !connection.connected && !connection.reconnectRequired && Boolean(historyError);
  const reload = <button type="button" className="pb-button" onClick={() => window.location.reload()}>Retry connection check</button>;

  if (!history) {
    return (
      <div className="pb-dashboard"><div className="pb-dash-grid">
        <section className="pb-connect pb-grid-surface">
          <span className="pb-connect-icon"><Link2 size={24} aria-hidden="true" /></span>
          {connection.connected ? <>
            <h1>{progress ? 'Importing your workouts.' : 'Load your workouts.'}</h1>
            <p>All-time totals and personal bests appear after the full import.</p>
            {progress ? <div role="status"><LoadingSpinner size="sm" /> {progress.total
              ? `Imported ${progress.done} of ${progress.total} pages` : 'Reading your Logbook…'}</div>
              : <button type="button" className="pb-button pb-primary" onClick={sync}>{historyError ? 'Retry import' : 'Import workouts'}</button>}
          </> : <>
            <h1>{connection.reconnectRequired ? 'Reconnect your Logbook.' : 'Connect your Logbook.'}</h1>
            {connectionUnavailable ? reload : <ConnectConcept2 reconnect={connection.reconnectRequired} />}
            <WorkoutPrivacyNotice />
          </>}
          {historyError && <p className="pb-feedback pb-error" role="alert">{historyError}</p>}
          {temporaryHistory && <p>Browser storage is unavailable. Workouts can be viewed for this session.</p>}
        </section>
        <ReviewCard />
      </div></div>
    );
  }

  return (
    <div className="pb-dashboard">
      <div className="pb-dash-grid">
        <section className="pb-training pb-grid-surface">
          <div className="pb-training-copy">
            <h1>Your training.</h1>
            <div className="pb-switch pb-sport" role="group" aria-label="Filter training by machine">
              {sports.map(option => {
                const Icon = sportIcons[option];
                return <button type="button" key={option} aria-pressed={selectedSport === option}
                  onClick={() => setSport(option)}><Icon size={17} aria-hidden="true" /> {SPORT_MAPPING[option]}</button>;
              })}
            </div>
          </div>
          <TrainingRadar results={filteredResults} />
        </section>
        <ReviewCard />
      </div>
      <div className="pb-dash-feedback">
        <p className="pb-label">Last synced {new Date(history.cursor).toLocaleString()}</p>
        {progress && <p role="status">Checking Concept2 for updates…</p>}
        {temporaryHistory && <p role="status">These workouts are available for this session. Your browser couldn’t save a copy.</p>}
        {(historyError || !connection.connected) && <div className="pb-feedback" role="status">
          <AlertCircle size={18} aria-hidden="true" />
          <span>Showing your last complete workout history. {historyError}</span>
          {connection.connected ? <button type="button" className="pb-text-button" onClick={sync} disabled={!!progress}>Retry sync</button>
            : connectionUnavailable ? reload : <ConnectConcept2 reconnect />}
        </div>}
      </div>
      <section className="pb-history" aria-labelledby="pb-history-title">
        <div className="pb-section-heading">
          <h2 id="pb-history-title">All-time totals</h2>
          <span className="pb-label">{SPORT_MAPPING[selectedSport]}</span>
        </div>
        <dl className="pb-metrics">
          {metrics.map(({ label, icon: Icon, value, unit }) => (
            <div className="pb-metric" key={label}>
              <dt><Icon size={16} aria-hidden="true" /> {label}</dt>
              <dd>{value}{unit && <span> {unit}</span>}</dd>
            </div>
          ))}
        </dl>
      </section>
      <PersonalBestsTableView key={selectedSport} prStats={filteredPRStats} loading={false}
        allPREvents={filteredPREvents} selectedSport={selectedSport} seasonView={preferences.season_view} />
    </div>
  );
}
