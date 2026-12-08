import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import { useAuth } from '../../hooks/useAuth';
import { cloud } from '../../services/cloudFunctions';
import { REVIEW_START, reviewWindow, summarizeReview, type ReviewSummary } from './reviewData';
import { fullRange } from './reviewPresentation';
import { ReviewFrame, ReviewPlayer } from './ReviewPlayer';

const DevProfiles = import.meta.env.DEV ? lazy(() => import('./ReviewDevProfiles')) : null;

function LoadingReview({ controls }: { controls?: ReactNode }) {
  return (
    <ReviewFrame controls={controls}>
      <div className="stage" data-scene="message">
        <div className="scene" data-chapter="message" role="status">
          <LoadingSpinner size="lg" />
          <p className="note">Loading your saved workouts…</p>
        </div>
      </div>
    </ReviewFrame>
  );
}

function ReviewResult({ review, controls, sample, connected, firstName }: {
  review: ReviewSummary; controls?: ReactNode; sample?: string; connected: boolean; firstName?: string | null;
}) {
  if (review.sessions > 0) return <ReviewPlayer review={review} controls={controls} sample={!!sample} firstName={firstName} />;

  return (
    <ReviewFrame controls={controls} sample={!!sample}>
      <section className="stage" data-scene="empty">
        <div className="scene" data-chapter="empty">
          <div className="copy">
            <p className="kicker">RowErg · {fullRange}</p>
            <h2>No rowing sessions yet.</h2>
            <p className="note">There are no saved RowErg workouts with distance in this review period.</p>
            {!sample && <Link to={connected ? '/profile' : '/dashboard'} className="button">
              {connected ? 'Manage workout sync' : 'Connect Concept2 from Dashboard'}
            </Link>}
          </div>
        </div>
      </section>
    </ReviewFrame>
  );
}

function OwnerReview({ controls }: { controls?: ReactNode }) {
  const { history, connection, progress, historyError, temporaryHistory, refreshHistory } = useAuth();
  const review = useMemo(() => {
    if (!history) return null;
    const window = reviewWindow();
    return summarizeReview(history.workouts.filter(workout => workout.date >= REVIEW_START &&
      workout.date < window.endExclusive), window);
  }, [history]);

  const connectionId = connection.connected && review?.sessions ? connection.connectionId : null;
  const [profile, setProfile] = useState<{ connectionId: string; firstName: string | null } | null>(null);
  useEffect(() => {
    if (!connectionId) return;
    let active = true;
    void cloud.readLogbookFirstName(connectionId).then(({ firstName }) => {
      if (active) setProfile({ connectionId, firstName });
    }).catch(() => {});
    return () => { active = false; };
  }, [connectionId]);

  if (review) return <ReviewResult review={review} controls={controls} connected={connection.connected}
    firstName={profile?.connectionId === connectionId ? profile.firstName : null} />;
  if (progress) return <LoadingReview controls={controls} />;
  return (
    <ReviewFrame controls={controls}>
      <section className="stage" data-scene="message">
        <div className="scene" data-chapter="message">
          <div className="copy">
            <h2>Load your workouts to see your review.</h2>
            {historyError && <p className="note" role="alert">{historyError}</p>}
            {temporaryHistory && <p className="note">Your browser can only hold workouts for this session.</p>}
            {connection.connected
              ? <button className="button primary" type="button" onClick={() => {
                void refreshHistory().catch(() => {});
              }}>Load workouts</button>
              : <Link to="/dashboard" className="button primary">Open dashboard</Link>}
          </div>
        </div>
      </section>
    </ReviewFrame>
  );
}

export default function RowingReviewPage() {
  const { user } = useAuth();
  if (!user) return null;
  if (!DevProfiles) return <OwnerReview key={user.uid} />;
  return (
    <Suspense fallback={<LoadingReview />}>
      <DevProfiles key={user.uid} render={(controls, sample) => sample
        ? <ReviewResult key={sample.name} review={sample.review} sample={sample.name} controls={controls} connected={false} />
        : <OwnerReview key={user.uid} controls={controls} />} />
    </Suspense>
  );
}
