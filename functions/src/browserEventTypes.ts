export const browserEvents = [
  'app_start_failed', 'browser_error', 'unhandled_rejection', 'render_failed',
  'session_restore_failed', 'guest_sign_in_failed', 'connection_start_failed',
  'oauth_session_lost', 'oauth_callback_incomplete', 'oauth_callback_failed',
  'connection_status_failed', 'workout_sync_failed',
] as const;

export type BrowserEvent = typeof browserEvents[number];
