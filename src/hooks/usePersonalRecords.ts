import { useMemo } from 'react';
import { useAuth } from './useAuth';
import { buildPRAttempts, calculatePRScopes } from '../../functions/src/personalBests';
import { seasonEndYear, workoutCalendar } from '../../functions/src/workoutCalendar';
import type { PREvent, PRStats } from '../types/personalRecords';

const empty = { events: [] as PREvent[], stats: [] as PRStats[] };

export function usePersonalRecords() {
  const { user, history } = useAuth();
  const now = new Date();
  const year = now.getFullYear();
  const season = String(seasonEndYear(year, now.getMonth() + 1));
  const uid = user?.uid;

  return useMemo(() => {
    if (!uid || !history) return empty;
    const attempts = buildPRAttempts(uid, history.workouts, history.catalogue.events);
    const scopes = calculatePRScopes(attempts);
    const byActivity = new Map<string, PREvent[]>();
    const events = [...attempts].map(([id, attempt]) => {
      const event = { id, ...attempt, ...scopes.get(id), created_at: '', updated_at: '' };
      const entries = byActivity.get(event.activity_key);
      if (entries) entries.push(event);
      else byActivity.set(event.activity_key, [event]);
      return event;
    });
    const stats = history.catalogue.events.flatMap(type => {
      const entries = byActivity.get(type.activity_key);
      if (!entries?.length) return [];
      return [{
        activity_key: type.activity_key,
        activity_name: type.activity_name,
        all_time_record: entries.find(event => event.pr_scope.includes('all-time')) ?? null,
        current_season_record: entries.find(event => event.pr_scope.includes('season-' + season) &&
          workoutCalendar(event.achieved_at)?.season === season) ?? null,
        current_year_record: entries.find(event => event.pr_scope.includes('year-' + year) &&
          workoutCalendar(event.achieved_at)?.year === String(year)) ?? null,
        total_attempts: entries.length,
        improvement_count: entries.filter(event => event.pr_scope.length).length,
      }];
    });
    return { events, stats };
  }, [uid, history, season, year]);
}
