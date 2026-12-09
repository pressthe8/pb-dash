import { warn } from 'firebase-functions/logger';
import { defineSecret } from 'firebase-functions/params';

export const slackWebhookUrl = defineSecret('SLACK_WEBHOOK_URL');

async function countryName(ip?: string) {
  if (!ip) return undefined;
  try {
    const geo: { lookup(address: string): { country: string } | null } = await import('geoip-country');
    const country = geo.lookup(ip)?.country;
    if (country) return new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' }).of(country);
  } catch {
    // A missing country should never prevent the import alert.
  }
  return undefined;
}

function deviceType(userAgent = '') {
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(userAgent)) return 'Tablet';
  if (/Mobile|iPhone|iPod/i.test(userAgent)) return 'Mobile';
  if (/Windows NT|Macintosh|X11|CrOS/i.test(userAgent)) return 'Desktop';
  return undefined;
}

export async function notifyFirstLogbookImport(ip?: string, userAgent?: string): Promise<void> {
  try {
    const webhook = slackWebhookUrl.value();
    if (!webhook) return;

    const title = '🎉 First Logbook import complete';
    const country = await countryName(ip);
    const details = [country && `${country} (approx.)`, deviceType(userAgent)].filter(Boolean).join(' · ');
    const response = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: details ? `${title} · ${details}` : title,
        blocks: [
          { type: 'header', text: { type: 'plain_text', text: title } },
          ...(details ? [{ type: 'section', text: { type: 'plain_text', text: details } }] : []),
        ],
      }),
      signal: AbortSignal.timeout(3000),
      redirect: 'error',
    });
    if (!response.ok) {
      warn('Slack rejected the Logbook first-import notification', { status: response.status });
    }
  } catch {
    warn('Could not send the Slack Logbook first-import notification');
  }
}
