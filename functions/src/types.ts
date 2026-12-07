import type { PRType } from './personalBests';

// Shared types for Cloud Functions
export interface OAuthTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
  scope: string;
  created_at: number;
  last_sync_at?: string;
}

export interface Concept2Result {
  id: number;
  user_id: number;
  date: string;
  timezone: string | null;
  date_utc: string | null;
  distance: number;
  type: string;
  time: number;
  time_formatted: string;
  workout_type: string;
  rest_time?: number | null;
  rest_distance?: number | null;
  workout?: { intervals?: unknown[] } | null;
  source: string;
  weight_class: string;
  verified: boolean;
  ranked: boolean;
  comments: string | null;
  privacy: string;
}

export interface Concept2ApiResponse {
  data: Concept2Result[];
  meta: {
    pagination: {
      total: number;
      count: number;
      per_page: number;
      current_page: number;
      total_pages: number;
      links?: unknown;
    };
  };
}

export type DeviceWorkout = Pick<Concept2Result,
  'id' | 'date' | 'type' | 'distance' | 'time' | 'workout_type' | 'rest_time' | 'rest_distance' | 'workout'>;

export interface Catalogue {
  version: string;
  events: (PRType & { activity_name: string; display_order: number })[];
}

export interface ConnectionStatus {
  connected: boolean;
  reconnectRequired: boolean;
  connectionId: string | null;
  concept2UserId: number | null;
}

export const WORKOUT_LOOKUP_LIMIT = 8;
