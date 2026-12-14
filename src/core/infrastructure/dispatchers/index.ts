import { initNotificationDispatcher } from './notification-dispatcher.js';
import { initWebhookDispatcher } from './webhook-dispatcher.js';

export function initDispatchers(): void {
  initNotificationDispatcher();
  initWebhookDispatcher();
}
