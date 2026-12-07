import { warn } from 'firebase-functions/logger';
import { defineSecret } from 'firebase-functions/params';

export const slackWebhookUrl = defineSecret('SLACK_WEBHOOK_URL');

export async function notifyLogbookConnection(reconnect: boolean): Promise<void> {
  try {
    const webhook = slackWebhookUrl.value();
    if (!webhook) return;

    const title = '🚣 PB Dash';
    const summary = reconnect
      ? 'A Concept2 Logbook reconnected!'
      : 'A new Concept2 Logbook connection!';
    const message = reconnect
      ? '🙌 *Back in the boat!* Someone just reconnected their Concept2 Logbook to PB Dash.'
      : '🎉 *A new Logbook connection!* Someone just connected their Concept2 Logbook to PB Dash.';
    const response = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `${title}: ${summary}`,
        blocks: [
          { type: 'header', text: { type: 'plain_text', text: title } },
          { type: 'section', text: { type: 'mrkdwn', text: message } },
        ],
      }),
      signal: AbortSignal.timeout(3000),
      redirect: 'error',
    });
    if (!response.ok) {
      warn('Slack rejected the Logbook connection notification', { status: response.status });
    }
  } catch {
    warn('Could not send the Slack Logbook connection notification');
  }
}
