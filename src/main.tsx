import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { reportBrowserEvent } from './services/browserTelemetry';
import './index.css';
import './pbDash.css';

window.addEventListener('error', () => reportBrowserEvent('browser_error'));
window.addEventListener('unhandledrejection', () => reportBrowserEvent('unhandled_rejection'));

void import('./App.tsx').then(({ default: App }) => {
  createRoot(document.getElementById('root')!, {
    onUncaughtError: error => {
      console.error(error);
      reportBrowserEvent('render_failed');
    },
  }).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}).catch(() => {
  reportBrowserEvent('app_start_failed');
  document.getElementById('root')!.textContent = 'PB Dash couldn’t start. Reload to try again.';
});
