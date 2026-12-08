import type { BrowserEvent } from '../../functions/src/browserEventTypes';

const reported = new Set<BrowserEvent>();

export function reportBrowserEvent(event: BrowserEvent) {
  const project = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  if (!import.meta.env.PROD || !project || reported.has(event)) return;

  reported.add(event);
  void fetch(`https://us-central1-${project}.cloudfunctions.net/reportBrowserEvent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true,
    body: JSON.stringify({ data: { event, version: __APP_VERSION__ } }),
  }).catch(() => {});
}
