import { warn } from 'firebase-functions/logger';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { browserEvents } from './browserEventTypes';

export const reportBrowserEvent = onCall<{ event?: string; version?: string }>({
  cors: [
    'https://pbdash.pressthe8.com',
    'https://pbdash.pages.dev',
    'https://dev.pbdash.pages.dev',
    'https://dev--pb-dash.netlify.app',
  ],
  maxInstances: 2,
}, request => {
  const { event, version } = request.data ?? {};
  if (!browserEvents.some(allowed => event === allowed) ||
      typeof version !== 'string' || !/^(?:[a-f0-9]{7,40}|\d{1,6}\.\d{1,6}\.\d{1,6})$/.test(version)) {
    throw new HttpsError('invalid-argument', 'Invalid browser event.');
  }
  warn('PB Dash browser event', { event, version });
});
